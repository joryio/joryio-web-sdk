import { JoryioSDK } from './sdk';
import { installLocalStorage, installFetch, BASE_CONFIG } from './test-harness';

/**
 * The one ecommerce line shape (the server's common/events/order-completed-items.ts):
 * every cart and order event carries items[].product_id, product_ids, itemCount,
 * items_truncated past 50 lines; an order carries coupon_codes / coupon_count.
 * No item_count, no coupon, no items[].productId.
 */
const resetSingleton = () => {
  (JoryioSDK as any).instance = undefined;
};

const queued = (sdk: JoryioSDK) => (sdk as any).queue.getQueuedEvents() as Array<{ type: string; properties: Record<string, any> }>;

describe('ecommerce events: one line shape', () => {
  beforeEach(() => {
    resetSingleton();
    installLocalStorage();
    installFetch();
  });

  const line = (i: number, productId = `p${i}`) => ({ productId, name: `P${i}`, price: 2, quantity: 2, variantId: `v${i}` });

  it('Cart Viewed, Cart Updated, Checkout Started and Order Completed carry the same line keys', () => {
    const sdk = new JoryioSDK({ ...BASE_CONFIG, trackSessionStart: false } as any);
    const e = sdk.ecommerce();
    const items = [line(1), line(2, 'p1')];
    e.cartViewed(items, 8);
    e.updateCart(items, 8);
    e.startCheckout(items, 8);
    e.purchase({ orderId: 'o1', value: 8, items, coupon: '  SUMMER10 ' });
    const events = queued(sdk);
    expect(events.map((ev) => ev.type)).toEqual(['Cart Viewed', 'Cart Updated', 'Checkout Started', 'Order Completed']);
    for (const ev of events) {
      expect(ev.properties.itemCount).toBe(4);
      expect(ev.properties.product_ids).toEqual(['p1']);
      expect(ev.properties.items[0]).toEqual({ product_id: 'p1', name: 'P1', price: 2, quantity: 2, variant_id: 'v1' });
      expect(ev.properties).not.toHaveProperty('item_count');
      expect(ev.properties).not.toHaveProperty('items_truncated');
      for (const item of ev.properties.items) expect(item).not.toHaveProperty('productId');
    }
    const order = events[3].properties;
    expect(order).toEqual(expect.objectContaining({ coupon_codes: ['summer10'], coupon_count: 1 }));
    expect(order).not.toHaveProperty('coupon');
  });

  it('an order without a coupon says so; more than 50 lines keep 50 and say items_truncated', () => {
    const sdk = new JoryioSDK({ ...BASE_CONFIG, trackSessionStart: false } as any);
    const items = Array.from({ length: 60 }, (_, i) => line(i));
    sdk.ecommerce().purchase({ orderId: 'o2', value: 1, items });
    const [ev] = queued(sdk);
    expect(ev.properties.items).toHaveLength(50);
    expect(ev.properties.product_ids).toHaveLength(50);
    expect(ev.properties.itemCount).toBe(120);
    expect(ev.properties.items_truncated).toBe(true);
    expect(ev.properties.coupon_codes).toEqual([]);
    expect(ev.properties.coupon_count).toBe(0);
  });
});
