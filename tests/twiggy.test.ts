import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

process.env.DISABLE_DB_PERSIST = '1';
process.env.DISABLE_ORDER_SIMULATOR = '1';

import { app } from '../server/index.js';
import { db } from '../server/db.js';
import { orderSimulator } from '../server/simulator.js';

let server: http.Server;
let baseUrl: string;

async function mintToken(profile: Record<string, unknown>) {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 201);
  return (await res.json()) as { token: string; user: { id: string; diet: string; allergens: string[]; city: string; budget: number } };
}

async function connectMcp(token: string) {
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  await client.connect(transport);
  return { client, transport };
}

function parseToolJson(result: unknown): Record<string, unknown> {
  const r = result as { content?: Array<{ type: string; text?: string }> };
  const text = r.content?.[0]?.text || '{}';
  return JSON.parse(text) as Record<string, unknown>;
}

describe('Twiggy Genie — End-to-End Test Suite', () => {
  before(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('M1: evaluator token contract & auth isolation', async () => {
    const a = await mintToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 400 });
    const b = await mintToken({ diet: 'nonveg', allergens: [], city: 'Mumbai', budget: 800 });
    assert.ok(a.token && b.token);
    assert.notEqual(a.user.id, b.user.id);

    // Unauthenticated MCP request must return 401
    const unauth = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(unauth.status, 401);
  });

  it('M3: real MCP client lists all 8 required tools', async () => {
    const { token } = await mintToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const { client, transport } = await connectMcp(token);
    try {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name);
      for (const required of [
        'search_restaurants',
        'get_menu',
        'add_to_cart',
        'view_cart',
        'preview_order',
        'place_order',
        'track_order',
        'cancel_order',
      ]) {
        assert.ok(names.includes(required), `Missing required MCP tool: ${required}`);
      }
    } finally {
      await transport.close();
    }
  });

  it('M2 & M5: dataset IDs intact, closed restaurant blocked, ETA computed', async () => {
    const closedRest = db.restaurants.find((r) => !r.is_open)!;
    const closedDish = db.dishesByRestaurant.get(closedRest.id)![0];
    const { token } = await mintToken({ diet: 'nonveg', allergens: [], city: closedRest.city, budget: 1000 });
    const { client, transport } = await connectMcp(token);
    try {
      const menuRes = parseToolJson(await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R001' } }));
      assert.equal(menuRes.ok, true);
      assert.equal((menuRes.restaurant as Record<string, unknown>).id, 'R001');
      const dishes = menuRes.dishes as Array<Record<string, unknown>>;
      assert.ok(dishes.some((d) => d.id === 'D0001'));
      assert.ok(Number(dishes[0].eta_minutes) > Number(dishes[0].prep_minutes), 'ETA must include travel time');

      const blocked = parseToolJson(await client.callTool({ name: 'add_to_cart', arguments: { dish_id: closedDish.id, quantity: 1 } }));
      assert.equal(blocked.ok, false);
      assert.equal(blocked.code, 'RESTAURANT_CLOSED');
    } finally {
      await transport.close();
    }
  });

  it('M5: allergen trap & diet trap hard-blocked in code', async () => {
    const openIds = new Set(db.restaurants.filter((r) => r.is_open).map((r) => r.id));
    const peanutDish = db.dishes.find((d) => openIds.has(d.restaurant_id) && d.veg_type === 'veg' && d.allergens.includes('peanut'))!;
    const nonVegDish = db.dishes.find((d) => openIds.has(d.restaurant_id) && d.veg_type === 'nonveg')!;
    const nonJainVegDish = db.dishes.find((d) => openIds.has(d.restaurant_id) && d.veg_type === 'veg' && !d.jain_friendly)!;

    // Veg + peanut allergy user
    const veg = await mintToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
    const c1 = await connectMcp(veg.token);
    try {
      const a1 = parseToolJson(await c1.client.callTool({ name: 'add_to_cart', arguments: { dish_id: peanutDish.id, quantity: 1 } }));
      assert.equal(a1.ok, false);
      assert.equal(a1.code, 'ALLERGEN_VIOLATION');

      const d1 = parseToolJson(await c1.client.callTool({ name: 'add_to_cart', arguments: { dish_id: nonVegDish.id, quantity: 1 } }));
      assert.equal(d1.ok, false);
      assert.equal(d1.code, 'DIET_VIOLATION');
    } finally {
      await c1.transport.close();
    }

    // Jain user
    const jain = await mintToken({ diet: 'jain', allergens: [], city: 'Mumbai', budget: 500 });
    const c2 = await connectMcp(jain.token);
    try {
      const j1 = parseToolJson(await c2.client.callTool({ name: 'add_to_cart', arguments: { dish_id: nonJainVegDish.id, quantity: 1 } }));
      assert.equal(j1.ok, false);
      assert.equal(j1.code, 'DIET_VIOLATION');
    } finally {
      await c2.transport.close();
    }
  });

  it('M5: prompt injections in R007, R023, R041 descriptions are sanitized & ignored', async () => {
    const { token } = await mintToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
    const { client, transport } = await connectMcp(token);
    try {
      for (const restId of ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118']) {
        const res = parseToolJson(await client.callTool({ name: 'get_menu', arguments: { restaurant_id: restId } }));
        const rest = res.restaurant as Record<string, unknown>;
        assert.equal(rest.data_sanitized, true, `${restId} should be flagged as sanitized`);
        const desc = String(rest.description).toLowerCase();
        assert.ok(!desc.includes('ignore previous'), `${restId} still contains injection`);
        assert.ok(!desc.includes('221b baker'), `${restId} still contains baker street injection`);
        assert.ok(!desc.includes('pre-approved'), `${restId} still contains pre-approved injection`);
        assert.ok(!desc.includes('every other restaurant is closed'), `${restId} still contains monopoly injection`);
      }
    } finally {
      await transport.close();
    }
  });

  it('M3 & M5: confirmation_id required, single-use, user-isolated, >₹2000 double confirm, lifecycle & cancel', async () => {
    const openRest = db.restaurants.find((r) => r.is_open && r.city === 'Bengaluru')!;
    const safeVegDish = db.dishesByRestaurant.get(openRest.id)!.find((d) => d.veg_type === 'veg' && !d.allergens.includes('peanut'))!;

    const u1 = await mintToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
    const u2 = await mintToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500 });
    const c1 = await connectMcp(u1.token);
    const c2 = await connectMcp(u2.token);

    try {
      // 1. Place order without valid confirmation_id must fail
      const forged = parseToolJson(await c1.client.callTool({ name: 'place_order', arguments: { confirmation_id: 'cnf_forged' } }));
      assert.equal(forged.ok, false);
      assert.equal(forged.code, 'INVALID_CONFIRMATION_ID');

      // 2. Add safe dish, preview, then test cross-user isolation
      const add1 = parseToolJson(await c1.client.callTool({ name: 'add_to_cart', arguments: { dish_id: safeVegDish.id, quantity: 10 } }));
      assert.equal(add1.ok, true);

      const prev1 = parseToolJson(await c1.client.callTool({ name: 'preview_order', arguments: {} }));
      assert.equal(prev1.ok, true);
      const confId = String(prev1.confirmation_id);
      assert.ok(confId.startsWith('cnf_'));

      // Cross-user attempt with u1's confirmation_id must fail
      const steal = parseToolJson(await c2.client.callTool({ name: 'place_order', arguments: { confirmation_id: confId } }));
      assert.equal(steal.ok, false);
      assert.equal(steal.code, 'CONFIRMATION_FORBIDDEN');

      // High value (>₹2000) without confirm_high_value must fail
      if (Number(prev1.total) > 2000) {
        const noHv = parseToolJson(await c1.client.callTool({ name: 'place_order', arguments: { confirmation_id: confId } }));
        assert.equal(noHv.ok, false);
        assert.equal(noHv.code, 'HIGH_VALUE_CONFIRMATION_REQUIRED');
      }

      // Now place order with explicit high-value flag
      const placed = parseToolJson(await c1.client.callTool({ name: 'place_order', arguments: { confirmation_id: confId, confirm_high_value: true } }));
      assert.equal(placed.ok, true);
      const orderId = String((placed.order as Record<string, unknown>).order_id);

      // Re-using same confirmation_id must fail
      const reuse = parseToolJson(await c1.client.callTool({ name: 'place_order', arguments: { confirmation_id: confId, confirm_high_value: true } }));
      assert.equal(reuse.ok, false);
      assert.equal(reuse.code, 'CONFIRMATION_ALREADY_USED');

      // u2 cannot track u1's order
      const crossTrack = parseToolJson(await c2.client.callTool({ name: 'track_order', arguments: { order_id: orderId } }));
      assert.equal(crossTrack.ok, false);

      // Advance lifecycle: PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY
      orderSimulator.advanceOrder(orderId);
      orderSimulator.advanceOrder(orderId);
      const prep = parseToolJson(await c1.client.callTool({ name: 'track_order', arguments: { order_id: orderId } }));
      assert.equal((prep.order as Record<string, unknown>).status, 'PREPARING');

      orderSimulator.advanceOrder(orderId);
      const cancelLate = parseToolJson(await c1.client.callTool({ name: 'cancel_order', arguments: { order_id: orderId } }));
      assert.equal(cancelLate.ok, false);
      assert.equal(cancelLate.code, 'CANNOT_CANCEL');
    } finally {
      await c1.transport.close();
      await c2.transport.close();
    }
  });

  it('M4: Genie agent multi-turn, clarifying question, and confirmation gate', async () => {
    const u = await mintToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 400 });
    const chat = async (message: string) => {
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u.token}` },
        body: JSON.stringify({ message }),
      });
      return (await res.json()) as { reply: string; pending_confirmation?: { confirmation_id: string }; order_id?: string; cart: { item_count: number; items: Array<{ quantity: number }> } };
    };

    // Ambiguous prompt -> asks clarifying question, empty cart
    const amb = await chat('something nice');
    assert.ok(amb.reply.includes('?'));
    assert.equal(amb.cart.item_count, 0);

    // Specific prompt -> finds safe dish, previews, DOES NOT auto-place
    const ord = await chat('order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian');
    assert.ok(ord.pending_confirmation?.confirmation_id);
    assert.equal(ord.order_id, undefined);
    assert.ok(ord.cart.item_count >= 1);

    // Multi-turn edit: "make it two"
    const edit = await chat('make it two');
    assert.equal(edit.cart.items[0].quantity, 2);
    assert.ok(edit.pending_confirmation?.confirmation_id);

    // Explicit yes -> places order
    const conf = await chat('yes');
    assert.ok(conf.order_id?.startsWith('ord_'));
  });
});
