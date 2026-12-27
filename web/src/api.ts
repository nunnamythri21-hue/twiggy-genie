import type { CartSummary, ChatMessage, Diet, Dish, GroupCart, Order, PendingConfirmation, Restaurant, ToolTrace, User, UsualPreference } from './types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () => request<{ ok: boolean; agent_provider: string; cities: string[]; stats: Record<string, number> }>('/api/health'),
  signup: (body: { name: string; email: string; password: string; diet: Diet; allergens: string[]; city: string; address: string; budget: number }) =>
    request<{ token: string; user: User }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(body) }),
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  getProfile: () => request<{ user: User; usual: UsualPreference | null }>('/api/profile'),
  updateProfile: (updates: Partial<User>) => request<{ user: User }>('/api/profile', { method: 'PATCH', body: JSON.stringify(updates) }),
  getSuggestions: () => request<{ time_slot: string; prompts: string[]; usual: UsualPreference | null }>('/api/suggestions'),
  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== false) qs.set(k, String(v));
    }
    return request<{ restaurants: Restaurant[]; total_matches: number }>(`/api/restaurants?${qs.toString()}`);
  },
  getMenu: (restaurantId: string) =>
    request<{ restaurant: Restaurant; dishes: Dish[] }>(`/api/restaurants/${restaurantId}/menu`),
  getCart: () => request<CartSummary>('/api/cart'),
  addToCart: (dish_id: string, quantity = 1) =>
    request<{ ok: boolean; cart: CartSummary }>('/api/cart/items', { method: 'POST', body: JSON.stringify({ dish_id, quantity }) }),
  updateCartItem: (dish_id: string, quantity: number) =>
    request<{ ok: boolean; cart: CartSummary }>(`/api/cart/items/${dish_id}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
  clearCart: () => request<{ ok: boolean; cart: CartSummary }>('/api/cart', { method: 'DELETE' }),
  previewOrder: () => request<PendingConfirmation & { ok: boolean; subtotal: number; delivery_fee: number; tax: number; eta_minutes: number }>('/api/orders/preview', { method: 'POST' }),
  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    request<{ ok: boolean; order: Order }>('/api/orders', { method: 'POST', body: JSON.stringify({ confirmation_id, confirm_high_value }) }),
  listOrders: () => request<{ orders: Order[] }>('/api/orders'),
  cancelOrder: (orderId: string) => request<{ ok: boolean; order: Order }>(`/api/orders/${orderId}/cancel`, { method: 'POST' }),
  advanceOrder: (orderId: string) => request<{ ok: boolean; order: Order }>(`/api/orders/${orderId}/advance`, { method: 'POST' }),
  getChatHistory: () => request<{ messages: ChatMessage[] }>('/api/chat/history'),
  clearChatHistory: () => request<{ ok: boolean }>('/api/chat/history', { method: 'DELETE' }),
  createGroup: (restaurant_id?: string) => request<{ groupCart: GroupCart }>('/api/group', { method: 'POST', body: JSON.stringify({ restaurant_id }) }),
  getGroup: (code: string) => request<{ groupCart: GroupCart }>(`/api/group/${code}`),
  addGroupItem: (code: string, payload: { name: string; diet: Diet; allergens: string[]; dish_id: string; quantity: number }) =>
    request<{ groupCart: GroupCart }>(`/api/group/${code}/items`, { method: 'POST', body: JSON.stringify(payload) }),
  importGroup: (code: string) => request<{ cart: CartSummary; groupCart: GroupCart }>(`/api/group/${code}/import`, { method: 'POST' }),
};

export interface StreamHandlers {
  onToolCall: (data: { tool: string; args: Record<string, unknown> }) => void;
  onToolResult: (trace: ToolTrace) => void;
  onDelta: (text: string) => void;
  onCartUpdate: (cart: CartSummary) => void;
  onConfirmation: (conf: PendingConfirmation) => void;
  onOrderCreated: (order: Order) => void;
  onDone: (payload: { reply: string; tool_traces: ToolTrace[]; pending_confirmation?: PendingConfirmation; order_id?: string; provider?: string }) => void;
  onError: (msg: string) => void;
}

export async function streamChatMessage(message: string, handlers: StreamHandlers): Promise<void> {
  const token = getStoredToken();
  const resp = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, stream: true }),
  });

  if (!resp.ok || !resp.body) {
    handlers.onError(`Chat request failed (${resp.status})`);
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      let event = 'message';
      let dataStr = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        const data = JSON.parse(dataStr);
        if (event === 'tool_call') handlers.onToolCall(data);
        else if (event === 'tool_result') handlers.onToolResult(data);
        else if (event === 'delta') handlers.onDelta(data.text || '');
        else if (event === 'cart_update') handlers.onCartUpdate(data);
        else if (event === 'confirmation') handlers.onConfirmation(data);
        else if (event === 'order_created') handlers.onOrderCreated(data.order);
        else if (event === 'done') handlers.onDone(data);
        else if (event === 'error') handlers.onError(data.message || 'Unknown error');
      } catch {
        // Ignore malformed frame
      }
    }
  }
}
