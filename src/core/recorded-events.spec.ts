import { JoryioSDK } from './sdk';
import { inAppTriggerFilterMatches, inAppConditionHolds } from './inapp';
import { pageCart, cartFromEvent } from './cart-value';
import { installLocalStorage, installFetch, BASE_CONFIG, settle } from './test-harness';

/**
 * Recorded events: `track(name, props, { recorded: true })`. A store plugin
 * already recorded the event server-side; the page copy fires the in-app /
 * on-site triggers (with their property conditions), the page listeners and
 * the page's cart value - and never reaches the network.
 */
const resetSingleton = () => {
  (JoryioSDK as any).instance = null;
};
beforeEach(() => {
  resetSingleton();
  installLocalStorage();
  pageCart.reset();
});
afterEach(async () => {
  const s = JoryioSDK.getInstance();
  if (s) await s.destroy().catch(() => undefined);
  resetSingleton();
  delete (globalThis as any).fetch;
});

const sentEvents = (calls: { path: string; body: any }[]) => calls.filter((c) => c.path.endsWith('/v1/track/batch') || c.path.endsWith('/v1/track')).flatMap((c) => c.body?.events ?? [c.body]);

describe('recorded events', () => {
  it('fire the event triggers and the cart value, and never hit the network', async () => {
    const calls = installFetch(() => ({ status: 200, body: { success: true, campaigns: [] } }));
    const sdk = new JoryioSDK({ ...BASE_CONFIG, trackSessionStart: false, inApp: { enabled: true } } as any);
    await settle(20);
    const fired: Array<[string, any]> = [];
    (sdk as any).inapp.onEventTracked = (n: string, p: any) => fired.push([n, p]);

    sdk.track('Product Added', { event_id: 'wc-1', cart_value: 160, currency: 'ils' }, { recorded: true });
    await sdk.flush();
    await settle(20);

    expect(sdk.recordedEvents).toBe(true);
    expect(fired).toEqual([['Product Added', { event_id: 'wc-1', cart_value: 160, currency: 'ils' }]]);
    expect(pageCart.get()).toMatchObject({ value: 160, currency: 'ILS' });
    expect(sentEvents(calls).filter((e) => e?.type === 'Product Added')).toEqual([]);
  });

  it('a tracked event is still sent, and updates the cart value too', async () => {
    const calls = installFetch(() => ({ status: 200, body: { success: true, campaigns: [] } }));
    const sdk = new JoryioSDK({ ...BASE_CONFIG, trackSessionStart: false } as any);
    sdk.track('Cart Updated', { cart_value: '42.5' });
    await sdk.flush();
    await settle(20);
    expect(pageCart.get()?.value).toBe(42.5);
    expect(sentEvents(calls).some((e) => e?.type === 'Cart Updated')).toBe(true);
  });

  it('an opted-out page does nothing with a recorded event either', async () => {
    installFetch(() => ({ status: 200, body: { success: true } }));
    const sdk = new JoryioSDK({ ...BASE_CONFIG, trackSessionStart: false } as any);
    sdk.optOut();
    sdk.track('Cart Updated', { cart_value: 10 }, { recorded: true });
    expect(pageCart.get()).toBeNull();
  });
});

describe('the cart an event states (the server rule, last-cart.ts)', () => {
  it.each([
    ['Product Added', { price: 10 }, null],
    ['Product Added', { cart_value: 99 }, 99],
    ['Cart Viewed', { subtotal: 50 }, 50],
    ['Cart Updated', { items: [{ price: 10, quantity: 2 }, { price: 5 }] }, 25],
    ['Checkout Started', { value: 70 }, 70],
    ['Order Completed', { total: 70 }, 0],
    ['Page Viewed', { cart_value: 1 }, null],
  ])('%s %j -> %s', (name, props, value) => {
    expect(cartFromEvent(name, props)?.value ?? null).toBe(value);
  });
});

describe('event trigger property conditions', () => {
  const trigger = { type: 'event' as const, event: 'Product Added', conditions: [{ property: 'cart_value', operator: 'gte', value: 150 }] };

  it('all conditions must hold ("when Product Added and cart_value >= 150")', () => {
    expect(inAppTriggerFilterMatches(trigger, { cart_value: 150 })).toBe(true);
    expect(inAppTriggerFilterMatches(trigger, { cart_value: '199.5' })).toBe(true);
    expect(inAppTriggerFilterMatches(trigger, { cart_value: 149.99 })).toBe(false);
    expect(inAppTriggerFilterMatches(trigger, {})).toBe(false);
    const two = { ...trigger, conditions: [...trigger.conditions, { property: 'currency', operator: 'eq', value: 'ILS' }] };
    expect(inAppTriggerFilterMatches(two, { cart_value: 200, currency: 'ILS' })).toBe(true);
    expect(inAppTriggerFilterMatches(two, { cart_value: 200, currency: 'EUR' })).toBe(false);
    expect(inAppTriggerFilterMatches({ type: 'event', conditions: [{ property: 'cart.total', operator: 'gt', value: 1 }] }, { cart: { total: 2 } })).toBe(true);
  });

  it('operators, and an unknown one fails closed', () => {
    expect(inAppConditionHolds('lte', 3, '3')).toBe(true);
    expect(inAppConditionHolds('eq', 150, '150')).toBe(true);
    expect(inAppConditionHolds('not_contains', 'abc', 'x')).toBe(true);
    expect(inAppConditionHolds('not_exists', undefined, undefined)).toBe(true);
    expect(inAppConditionHolds('gt', undefined, 1)).toBe(false);
    expect(inAppConditionHolds('between', 1, 1)).toBe(false);
    expect(inAppTriggerFilterMatches({ type: 'event' }, { x: 1 })).toBe(true);
  });

  it('a recorded event through the in-app manager shows the message only when the condition holds', () => {
    const { InAppMessagingManager } = jest.requireActual('./inapp');
    const m: any = Object.create(InAppMessagingManager.prototype);
    const shown: string[] = [];
    m.campaigns = new Map([['c1', { id: 'c1', triggers: [trigger] }]]);
    m.displayCampaign = async (c: any) => shown.push(c.id);
    m.logger = { error() {} };
    m.onEventTracked('Product Added', { cart_value: 100 });
    expect(shown).toEqual([]);
    m.onEventTracked('Product Added', { cart_value: 180 });
    expect(shown).toEqual(['c1']);
  });
});
