/**
 * The cart value THIS PAGE knows - for "Cart value" progress bars
 * (progress-bar.ts). The server's value comes with the message (the contact's
 * last known cart); this is the page's own, used when it is fresher.
 *
 * It is a listener on the page's cart events: every event the SDK tracks or
 * RECORDS (`track(name, props, { recorded: true })` - shown on the page, not
 * sent, see sdk.ts) whose properties carry the whole cart. The store plugins
 * mirror their server-side cart events into the page as recorded events
 * (docs/ECOMMERCE_PARITY.md), and the site's own `ecommerce` cart calls
 * track them; both land here. The mapping is the server's
 * (backend modules/ecommerce/last-cart.ts lastCartFromSdkEvent), so the page
 * and the server agree on what "the cart value" of an event is:
 *
 *   Product Added     only with `cart_value` (one line is not the cart)
 *   Cart Viewed /
 *   Cart Updated      `cart_value`, else `subtotal`, else the items' price x quantity
 *   Checkout Started  `cart_value` ?? `value`, else the same
 *   Order Completed   0 (the cart became the order)
 *
 * Each value carries when it was true (`at`); a bar shows the freshest of
 * the page's and the server's.
 */
import type { PageCartValue } from './progress-bar';

type Listener = (cart: PageCartValue) => void;

const CURRENCY = /^[A-Z]{3}$/;

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

function itemsTotal(items: unknown): number | null {
  if (!Array.isArray(items)) return null;
  let sum = 0;
  for (const it of items) {
    const price = num(it?.price);
    if (price === null) return null;
    sum += price * (num(it?.quantity) ?? 1);
  }
  return sum;
}

/** The whole cart an event states, or null when it states none (the server's rule, last-cart.ts). */
export function cartFromEvent(eventName: string, properties: Record<string, any> | null | undefined): { value: number; currency?: string } | null {
  const p = properties || {};
  const cur = typeof p.currency === 'string' ? p.currency : undefined;
  const whole = (v: unknown) => {
    const value = num(v) ?? num(p.subtotal) ?? itemsTotal(p.items);
    return value === null ? null : { value, currency: cur };
  };
  switch (eventName) {
    case 'Order Completed':
      return { value: 0, currency: cur };
    case 'Product Added':
      return num(p.cart_value) === null ? null : { value: num(p.cart_value) as number, currency: cur };
    case 'Cart Viewed':
    case 'Cart Updated':
      return whole(p.cart_value);
    case 'Checkout Started':
      return whole(p.cart_value ?? p.value);
    default:
      return null;
  }
}

class PageCart {
  private current: PageCartValue | null = null;
  private listeners = new Set<Listener>();

  get(): PageCartValue | null {
    return this.current;
  }

  /** Record a whole-cart value the page learned now. Ignores anything that is not a finite amount >= 0. */
  record(value: unknown, currency?: unknown, at = Date.now()): void {
    const n = num(value);
    if (n === null || n < 0) return;
    const c = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
    const next: PageCartValue = { value: Math.round(n * 100) / 100, ...(CURRENCY.test(c) ? { currency: c } : {}), at };
    if (this.current && this.current.at > at) return;
    this.current = next;
    this.listeners.forEach((l) => {
      try {
        l(next);
      } catch {
        /* a listener's failure is its own */
      }
    });
  }

  /** A tracked or recorded event: when it states the whole cart, that is the page's value now. */
  noteEvent(eventName: string, properties: Record<string, any> | null | undefined): void {
    const cart = cartFromEvent(eventName, properties);
    if (cart) this.record(cart.value, cart.currency);
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** Tests: forget everything. */
  reset(): void {
    this.current = null;
    this.listeners.clear();
  }
}

/** The page's cart value (one per page, like the SDK). */
export const pageCart = new PageCart();
