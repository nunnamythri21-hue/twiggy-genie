export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface User {
  id: string;
  name: string;
  email: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  budget: number;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  estimated_delivery_minutes: number;
  data_sanitized: boolean;
  matching_dish_count?: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes: number;
  diet_compatible: boolean;
  allergen_safe: boolean;
  blocked_reasons: string[];
}

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  name: string;
  price: number;
  quantity: number;
  line_total: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
}

export interface CartSummary {
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number | null;
  budget: number;
  exceeds_budget: boolean;
  requires_high_value_confirmation: boolean;
  delivery_address: string;
}

export interface PendingConfirmation {
  confirmation_id: string;
  total: number;
  high_value_required: boolean;
  expires_at: string;
  restaurant_name?: string;
}

export interface Order {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  status: OrderStatus;
  eta_minutes: number;
  delivery_address: string;
  timeline: Array<{ status: OrderStatus; timestamp: string; note: string }>;
  created_at: string;
}

export interface ToolTrace {
  tool: string;
  args: Record<string, unknown>;
  result_summary: string;
  ok: boolean;
  duration_ms: number;
  error_code?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  tool_traces?: ToolTrace[];
  pending_confirmation?: PendingConfirmation;
  order_id?: string;
}

export interface GroupCart {
  code: string;
  host_name: string;
  city: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  members: Array<{ name: string; diet: Diet; allergens: string[] }>;
  items: Array<CartItem & { added_by: string }>;
  status: 'OPEN' | 'CHECKED_OUT';
}

export interface UsualPreference {
  restaurant_id: string;
  restaurant_name: string;
  order_count: number;
  favorite_dishes: Array<{ dish_id: string; name: string; price: number; count: number }>;
}
