export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
export type Allergen =
  | 'gluten'
  | 'tree_nut'
  | 'peanut'
  | 'soy'
  | 'dairy'
  | 'egg'
  | 'shellfish';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface UserProfile {
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
}

export interface User extends UserProfile {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  isEvalUser?: boolean;
  createdAt: string;
}

export type PublicUser = Omit<User, 'passwordHash'>;

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface RestaurantWithMeta extends Restaurant {
  description: string;
  distance_km: number;
  estimated_delivery_minutes: number;
  data_sanitized: boolean;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface DishWithMeta extends Dish {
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
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
}

export interface Cart {
  user_id: string;
  restaurant_id: string | null;
  items: CartItem[];
  updated_at: string;
}

export interface CartSummary {
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: Array<CartItem & { line_total: number }>;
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

export interface OrderConfirmation {
  confirmation_id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: Array<CartItem & { line_total: number }>;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  cart_hash: string;
  high_value_required: boolean;
  used: boolean;
  created_at: string;
  expires_at: string;
}

export interface OrderTimelineEntry {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface Order {
  order_id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: Array<CartItem & { line_total: number }>;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  status: OrderStatus;
  eta_minutes: number;
  delivery_address: string;
  confirmation_id: string;
  timeline: OrderTimelineEntry[];
  created_at: string;
  updated_at: string;
}

export interface GroupCartMember {
  name: string;
  diet: Diet;
  allergens: string[];
  joined_at: string;
}

export interface GroupCartItem extends CartItem {
  added_by: string;
  line_total: number;
}

export interface GroupCart {
  code: string;
  host_user_id: string;
  host_name: string;
  city: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  members: GroupCartMember[];
  items: GroupCartItem[];
  status: 'OPEN' | 'CHECKED_OUT';
  created_at: string;
  updated_at: string;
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
  pending_confirmation?: {
    confirmation_id: string;
    total: number;
    high_value_required: boolean;
    expires_at: string;
  };
  order_id?: string;
}
