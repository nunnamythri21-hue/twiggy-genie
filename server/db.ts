import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { DATA_DIR, DB_PATH, CITY_COORDS } from './config.js';
import type {
  Cart,
  ChatMessage,
  Dish,
  GroupCart,
  Order,
  OrderConfirmation,
  Restaurant,
  User,
} from './types.js';

interface DatabaseSchema {
  users: Record<string, User>;
  usersByEmail: Record<string, string>;
  carts: Record<string, Cart>;
  confirmations: Record<string, OrderConfirmation>;
  orders: Record<string, Order>;
  groupCarts: Record<string, GroupCart>;
  chats: Record<string, ChatMessage[]>;
}

class TwiggyStore {
  public restaurants: Restaurant[] = [];
  public restaurantsById: Map<string, Restaurant> = new Map();
  public dishes: Dish[] = [];
  public dishesById: Map<string, Dish> = new Map();
  public dishesByRestaurant: Map<string, Dish[]> = new Map();

  private state: DatabaseSchema = {
    users: {},
    usersByEmail: {},
    carts: {},
    confirmations: {},
    orders: {},
    groupCarts: {},
    chats: {},
  };

  private saveTimer: NodeJS.Timeout | null = null;
  private initialized = false;

  public init(): void {
    if (this.initialized) return;
    this.loadCatalog();
    this.loadState();
    this.ensureDemoUser();
    this.initialized = true;
  }

  public loadCatalog(): void {
    const restPath = path.join(DATA_DIR, 'restaurants.json');
    const dishPath = path.join(DATA_DIR, 'dishes.json');
    this.restaurants = JSON.parse(fs.readFileSync(restPath, 'utf8')) as Restaurant[];
    this.dishes = JSON.parse(fs.readFileSync(dishPath, 'utf8')) as Dish[];

    this.restaurantsById.clear();
    for (const r of this.restaurants) {
      this.restaurantsById.set(r.id, r);
    }

    this.dishesById.clear();
    this.dishesByRestaurant.clear();
    for (const d of this.dishes) {
      this.dishesById.set(d.id, d);
      const list = this.dishesByRestaurant.get(d.restaurant_id) || [];
      list.push(d);
      this.dishesByRestaurant.set(d.restaurant_id, list);
    }
  }

  private loadState(): void {
    try {
      if (fs.existsSync(DB_PATH)) {
        const raw = fs.readFileSync(DB_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
        this.state = {
          users: parsed.users || {},
          usersByEmail: parsed.usersByEmail || {},
          carts: parsed.carts || {},
          confirmations: parsed.confirmations || {},
          orders: parsed.orders || {},
          groupCarts: parsed.groupCarts || {},
          chats: parsed.chats || {},
        };
      }
    } catch {
      // Start fresh if file is missing or corrupted
    }
  }

  private ensureDemoUser(): void {
    const demoEmail = 'demo@twiggy.app';
    if (!this.state.usersByEmail[demoEmail]) {
      const id = 'usr_demo_aarav';
      const coords = CITY_COORDS.Bengaluru;
      this.state.users[id] = {
        id,
        name: 'Aarav',
        email: demoEmail,
        passwordHash: bcrypt.hashSync('twiggy123', 10),
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        address: coords.defaultAddress,
        lat: coords.lat,
        lng: coords.lng,
        budget: 500,
        createdAt: new Date().toISOString(),
      };
      this.state.usersByEmail[demoEmail] = id;
      this.persistNow();
    }
  }

  public schedulePersist(): void {
    if (process.env.DISABLE_DB_PERSIST === '1') return;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persistNow();
    }, 150);
  }

  public persistNow(): void {
    if (process.env.DISABLE_DB_PERSIST === '1') return;
    try {
      const dir = path.dirname(DB_PATH);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state), 'utf8');
      fs.renameSync(tmp, DB_PATH);
    } catch {
      // Best effort write for read-only/ephemeral hosts
    }
  }

  // Users
  public getUserById(id: string): User | undefined {
    return this.state.users[id];
  }

  public getUserByEmail(email: string): User | undefined {
    const id = this.state.usersByEmail[email.toLowerCase()];
    return id ? this.state.users[id] : undefined;
  }

  public saveUser(user: User): void {
    this.state.users[user.id] = user;
    this.state.usersByEmail[user.email.toLowerCase()] = user.id;
    this.schedulePersist();
  }

  // Carts
  public getCart(userId: string): Cart {
    let cart = this.state.carts[userId];
    if (!cart) {
      cart = {
        user_id: userId,
        restaurant_id: null,
        items: [],
        updated_at: new Date().toISOString(),
      };
      this.state.carts[userId] = cart;
    }
    return cart;
  }

  public saveCart(cart: Cart): void {
    cart.updated_at = new Date().toISOString();
    this.state.carts[cart.user_id] = cart;
    this.schedulePersist();
  }

  // Confirmations
  public getConfirmation(id: string): OrderConfirmation | undefined {
    return this.state.confirmations[id];
  }

  public saveConfirmation(conf: OrderConfirmation): void {
    this.state.confirmations[conf.confirmation_id] = conf;
    this.schedulePersist();
  }

  // Orders
  public getOrder(orderId: string): Order | undefined {
    return this.state.orders[orderId];
  }

  public saveOrder(order: Order): void {
    this.state.orders[order.order_id] = order;
    this.schedulePersist();
  }

  public listOrdersByUser(userId: string): Order[] {
    return Object.values(this.state.orders)
      .filter((o) => o.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  // Group Carts (Bonus)
  public getGroupCart(code: string): GroupCart | undefined {
    return this.state.groupCarts[code.toUpperCase()];
  }

  public saveGroupCart(gc: GroupCart): void {
    gc.updated_at = new Date().toISOString();
    this.state.groupCarts[gc.code.toUpperCase()] = gc;
    this.schedulePersist();
  }

  // Chat history (per user)
  public getChatHistory(userId: string): ChatMessage[] {
    return this.state.chats[userId] || [];
  }

  public appendChatMessage(userId: string, message: ChatMessage): void {
    const list = this.state.chats[userId] || [];
    list.push(message);
    if (list.length > 60) {
      list.splice(0, list.length - 60);
    }
    this.state.chats[userId] = list;
    this.schedulePersist();
  }

  public clearChatHistory(userId: string): void {
    this.state.chats[userId] = [];
    this.schedulePersist();
  }

  public getStats(): { restaurants: number; dishes: number; openRestaurants: number; closedRestaurants: number; users: number; orders: number } {
    const openRestaurants = this.restaurants.filter((r) => r.is_open).length;
    return {
      restaurants: this.restaurants.length,
      dishes: this.dishes.length,
      openRestaurants,
      closedRestaurants: this.restaurants.length - openRestaurants,
      users: Object.keys(this.state.users).length,
      orders: Object.keys(this.state.orders).length,
    };
  }
}

export const db = new TwiggyStore();
