import fs from 'fs';
import path from 'path';
import cors from 'cors';
import express from 'express';
import { z } from 'zod';
import { runGenieAgent } from './agent.js';
import {
  type AuthenticatedRequest,
  createEvalUser,
  loginUser,
  requireAuth,
  signupUser,
  toPublicUser,
  updateUserProfile,
} from './auth.js';
import {
  addGroupCartItem,
  addToCart,
  cancelOrder,
  clearCart,
  createGroupCart,
  getMenu,
  getUserUsual,
  importGroupCartToHost,
  listOrders,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from './commerce.js';
import { CITY_COORDS, PORT, ROOT_DIR } from './config.js';
import { db } from './db.js';
import { handleMcpRequest } from './mcp.js';
import { orderSimulator } from './simulator.js';
import type { Diet, Order } from './types.js';

db.init();

export const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  const provider = process.env.GEMINI_API_KEY
    ? 'gemini'
    : process.env.GROQ_API_KEY
    ? 'groq'
    : process.env.OPENROUTER_API_KEY
    ? 'openrouter'
    : process.env.OPENAI_API_KEY
    ? 'openai'
    : 'local-genie';
  res.json({
    ok: true,
    service: 'twiggy-genie',
    mcp_endpoint: '/mcp',
    eval_token_endpoint: '/api/eval/token',
    agent_provider: provider,
    cities: Object.keys(CITY_COORDS),
    stats: db.getStats(),
  });
});

/**
 * REQUIRED CONTRACT FOR AUTOMATED EVALUATOR:
 * POST /api/eval/token
 * Body: { diet: "veg" | "jain" | "eggetarian" | "nonveg", allergens: [...], city: "...", budget: 500 }
 * Creates a fresh isolated user and returns { token, user }.
 */
const EvalTokenSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().optional(),
  budget: z.number().positive().optional(),
  address: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  name: z.string().optional(),
});

app.post('/api/eval/token', (req, res) => {
  const parsed = EvalTokenSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_PROFILE', details: parsed.error.flatten() });
    return;
  }
  const result = createEvalUser(parsed.data);
  res.status(201).json(result);
});

/**
 * M1: Auth & Profile
 */
const SignupSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().optional(),
  address: z.string().optional(),
  budget: z.number().positive().optional(),
});

app.post('/api/auth/signup', (req, res) => {
  const parsed = SignupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
    return;
  }
  const result = signupUser(parsed.data);
  if (!result.ok) {
    res.status(409).json({ error: result.code, message: result.message });
    return;
  }
  res.status(201).json({ token: result.token, user: result.user });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Email and password are required.' });
    return;
  }
  const result = loginUser(String(email), String(password));
  if (!result.ok) {
    res.status(401).json({ error: result.code, message: result.message });
    return;
  }
  res.json({ token: result.token, user: result.user });
});

app.get('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const usual = getUserUsual(req.user!);
  res.json({ user: toPublicUser(req.user!), usual });
});

app.patch('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const updated = updateUserProfile(req.user!, req.body || {});
  res.json({ user: updated });
});

/**
 * M2: Commerce API (restaurants, menus, carts, orders, SSE tracking)
 */
app.get('/api/restaurants', requireAuth, (req: AuthenticatedRequest, res) => {
  const q = req.query;
  const result = searchRestaurants(req.user!, {
    query: typeof q.query === 'string' ? q.query : undefined,
    city: typeof q.city === 'string' ? q.city : undefined,
    cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
    veg_only: q.veg_only === 'true',
    jain_only: q.jain_only === 'true',
    max_price: q.max_price ? Number(q.max_price) : undefined,
    min_rating: q.min_rating ? Number(q.min_rating) : undefined,
    max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
    min_spice_level: q.min_spice_level ? Number(q.min_spice_level) : undefined,
    max_spice_level: q.max_spice_level ? Number(q.max_spice_level) : undefined,
    open_only: q.open_only === 'true',
    limit: q.limit ? Number(q.limit) : 30,
  });
  res.json(result);
});

app.get('/api/restaurants/:id/menu', requireAuth, (req: AuthenticatedRequest, res) => {
  const q = req.query;
  const result = getMenu(req.user!, {
    restaurant_id: String(req.params.id),
    query: typeof q.query === 'string' ? q.query : undefined,
    veg_only: q.veg_only === 'true',
    jain_only: q.jain_only === 'true',
    max_price: q.max_price ? Number(q.max_price) : undefined,
    min_spice_level: q.min_spice_level ? Number(q.min_spice_level) : undefined,
    max_spice_level: q.max_spice_level ? Number(q.max_spice_level) : undefined,
    safe_only: q.safe_only === 'true',
  });
  res.status(result.ok ? 200 : 404).json(result);
});

app.get('/api/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ ok: true, ...viewCart(req.user!) });
});

app.post('/api/cart/items', requireAuth, (req: AuthenticatedRequest, res) => {
  const { dish_id, quantity } = req.body || {};
  const result = addToCart(req.user!, String(dish_id || ''), Number(quantity ?? 1));
  res.status(result.ok ? 200 : 400).json(result);
});

app.patch('/api/cart/items/:dishId', requireAuth, (req: AuthenticatedRequest, res) => {
  const result = updateCartItem(req.user!, String(req.params.dishId), Number(req.body?.quantity ?? 0));
  res.status(result.ok ? 200 : 400).json(result);
});

app.delete('/api/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ ok: true, cart: clearCart(req.user!) });
});

app.post('/api/orders/preview', requireAuth, (req: AuthenticatedRequest, res) => {
  const result = previewOrder(req.user!);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  const { confirmation_id, confirm_high_value } = req.body || {};
  const result = placeOrder(req.user!, {
    confirmation_id: String(confirmation_id || ''),
    confirm_high_value: confirm_high_value === true,
  });
  res.status(result.ok ? 201 : 400).json(result);
});

app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ ok: true, orders: listOrders(req.user!) });
});

app.get('/api/orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const result = trackOrder(req.user!, String(req.params.id));
  res.status(result.ok ? 200 : 404).json(result);
});

app.post('/api/orders/:id/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
  const result = cancelOrder(req.user!, String(req.params.id));
  res.status(result.ok ? 200 : 400).json(result);
});

// Simulator fast-forward endpoint for live demo & tests
app.post('/api/orders/:id/advance', requireAuth, (req: AuthenticatedRequest, res) => {
  const check = trackOrder(req.user!, String(req.params.id));
  if (!check.ok) {
    res.status(404).json(check);
    return;
  }
  const advanced = orderSimulator.advanceOrder(check.order.order_id);
  res.json({ ok: true, order: advanced });
});

// G3: Live order tracking via SSE
app.get('/api/orders/:id/stream', requireAuth, (req: AuthenticatedRequest, res) => {
  const check = trackOrder(req.user!, String(req.params.id));
  if (!check.ok) {
    res.status(404).json(check);
    return;
  }
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = (order: Order) => {
    res.write(`data: ${JSON.stringify(order)}\n\n`);
  };
  send(check.order);

  const eventKey = `order:${check.order.order_id}`;
  orderSimulator.on(eventKey, send);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    orderSimulator.off(eventKey, send);
  });
});

/**
 * Bonus: Group Orders (shared cart link)
 */
app.post('/api/group', requireAuth, (req: AuthenticatedRequest, res) => {
  const gc = createGroupCart(req.user!, typeof req.body?.restaurant_id === 'string' ? req.body.restaurant_id : undefined);
  res.status(201).json({ ok: true, groupCart: gc });
});

app.get('/api/group/:code', (req, res) => {
  const gc = db.getGroupCart(String(req.params.code));
  if (!gc) {
    res.status(404).json({ ok: false, code: 'GROUP_NOT_FOUND', message: 'Group order not found.' });
    return;
  }
  res.json({ ok: true, groupCart: gc });
});

app.post('/api/group/:code/items', (req, res) => {
  const { name, diet, allergens, dish_id, quantity } = req.body || {};
  const result = addGroupCartItem(
    String(req.params.code),
    {
      name: String(name || 'Guest'),
      diet: diet as Diet | undefined,
      allergens: Array.isArray(allergens) ? allergens.map(String) : [],
    },
    String(dish_id || ''),
    Number(quantity ?? 1)
  );
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/group/:code/import', requireAuth, (req: AuthenticatedRequest, res) => {
  const result = importGroupCartToHost(req.user!, String(req.params.code));
  res.status(result.ok ? 200 : 400).json(result);
});

// Helper: meal suggestion based on time of day (Bonus)
app.get('/api/suggestions', requireAuth, (req: AuthenticatedRequest, res) => {
  const hour = new Date().getHours();
  const slot = hour < 11 ? 'Breakfast' : hour < 16 ? 'Lunch' : hour < 19 ? 'Evening Snacks' : 'Dinner';
  const usual = getUserUsual(req.user!);
  const prompts =
    slot === 'Breakfast'
      ? ['Light south indian breakfast under ₹250', 'Something mild and quick in 25 mins', 'Order dosa under ₹300']
      : slot === 'Lunch'
      ? ['Order something spicy under ₹300 that arrives in 30 minutes', 'Get me a light Jain lunch', 'Healthy lunch bowl under ₹350']
      : slot === 'Evening Snacks'
      ? ['Street food snacks under ₹250', 'A dessert under ₹150', 'Quick chai-time snack in 25 mins']
      : ['Spicy dinner under ₹350 that arrives in 30 mins', 'Biryani for two', 'Comfort north indian dinner under ₹400'];

  res.json({
    ok: true,
    time_slot: slot,
    prompts,
    usual,
  });
});

/**
 * M4 + G1: Genie Agent chat (streaming SSE with tool-call trace)
 */
app.get('/api/chat/history', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ ok: true, messages: db.getChatHistory(req.user!.id) });
});

app.delete('/api/chat/history', requireAuth, (req: AuthenticatedRequest, res) => {
  db.clearChatHistory(req.user!.id);
  res.json({ ok: true });
});

app.post('/api/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) {
    res.status(400).json({ error: 'EMPTY_MESSAGE', message: 'Message cannot be empty.' });
    return;
  }

  const wantsStream = req.headers.accept?.includes('text/event-stream') || req.body?.stream === true;
  if (!wantsStream) {
    const result = await runGenieAgent(req.user!, message);
    res.json({ ok: true, ...result, cart: viewCart(req.user!) });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  try {
    await runGenieAgent(req.user!, message, (event) => {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);
    });
  } catch (err) {
    res.write(
      `event: error\ndata: ${JSON.stringify({ message: err instanceof Error ? err.message : 'Agent error' })}\n\n`
    );
  } finally {
    res.end();
  }
});

/**
 * M3: Remote MCP server (Streamable HTTP) at /mcp
 */
app.all('/mcp', async (req, res) => {
  await handleMcpRequest(req, res);
});

/**
 * Serve built React frontend in production
 */
const webDist = path.join(ROOT_DIR, 'dist', 'web');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/') || req.path === '/mcp') {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.sendFile(path.join(webDist, 'index.html'));
  });
}

// Start server only when executed directly (not when imported by tests)
const isDirectRun = process.argv[1]?.replace(/\\/g, '/').endsWith('server/index.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('server/index.js');

if (isDirectRun) {
  app.listen(PORT, '0.0.0.0', () => {
    const stats = db.getStats();
    console.log(`
  🧞 Twiggy Genie running at http://localhost:${PORT}
  📦 Catalog: ${stats.restaurants} restaurants (${stats.openRestaurants} open, ${stats.closedRestaurants} closed), ${stats.dishes} dishes
  🔌 MCP endpoint: http://localhost:${PORT}/mcp (Streamable HTTP + Bearer auth)
  🎟️  Eval token: POST http://localhost:${PORT}/api/eval/token
  👤 Demo login: demo@twiggy.app / twiggy123
`);
  });
}
