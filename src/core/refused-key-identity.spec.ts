import { JoryioSDK } from './sdk';
import { installLocalStorage, installFetch, BASE_CONFIG, settle } from './test-harness';

/**
 * BACKLOG D619: the id getters of an instance whose SDK key was refused.
 *
 * iOS answers `getAnonymousId()` '' and `getUserId()` nil until its SDK has
 * started, and a refused key never starts it; React Native and Unity answer
 * the same. The web's inert instance used to generate an anonymous id, write
 * it (and a device id and a session) to localStorage under the placeholder
 * key's namespace, and return it - one state, two answers.
 */

const resetSingleton = () => {
  (JoryioSDK as any).instance = null;
};

let store: Map<string, string>;
beforeEach(() => {
  resetSingleton();
  store = installLocalStorage();
});
afterEach(async () => {
  const s = JoryioSDK.getInstance();
  if (s) await s.destroy().catch(() => undefined);
  resetSingleton();
  delete (globalThis as any).fetch;
  jest.restoreAllMocks();
});

const REFUSED_KEYS: Array<[string, string | undefined]> = [
  ['a mobile app key', 'jry_sdk_ios_abc'],
  ['a malformed key', 'not-a-key'],
  ['no key', undefined],
];

describe('D619: a refused SDK key', () => {
  it.each(REFUSED_KEYS)('%s: getAnonymousId() is "", getUserId() null, and nothing is written to localStorage', async (_label, sdkKey) => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const calls = installFetch();
    const inert = new JoryioSDK({ ...BASE_CONFIG, sdkKey, userId: 'u-1', anonymousId: 'anon-supplied' } as any);
    inert.track('X');
    inert.identify('u-2');
    await inert.flush();
    await settle();

    expect(inert.getAnonymousId()).toBe('');
    expect(inert.getUserId()).toBeNull();
    expect(inert.getIdentity()).toEqual({ userId: null, anonymousId: '', attributes: {} });
    expect(inert.getSessionInfo().sessionId).toBe('');
    expect(Array.from(store.keys())).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('a later instance with a valid key starts exactly as a first one', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const calls = installFetch();
    const inert = new JoryioSDK({ ...BASE_CONFIG, sdkKey: 'jry_sdk_android_abc', trackSessionStart: false } as any);
    expect(inert.getAnonymousId()).toBe('');
    expect(JoryioSDK.getInstance()).toBeNull();

    const sdk = new JoryioSDK({ ...BASE_CONFIG, trackSessionStart: false } as any);
    expect(sdk).not.toBe(inert);
    expect(JoryioSDK.getInstance()).toBe(sdk);
    const anon = sdk.getAnonymousId();
    expect(anon).toMatch(/[0-9a-f-]{36}/);
    // Stored under the valid key's namespace only: every key written belongs to it.
    const written = Array.from(store.keys());
    expect(written.length).toBeGreaterThan(0);
    expect(written.some((k) => k.endsWith('_anonymous_id') && store.get(k)!.includes(anon))).toBe(true);
    const prefixes = new Set(written.map((k) => k.split('_').slice(0, 2).join('_')));
    expect(prefixes.size).toBe(1);

    sdk.track('After');
    await sdk.flush();
    const batch = calls.filter((c) => c.path.endsWith('/v1/track/batch')).flatMap((c) => c.body.events);
    expect(batch.map((e: any) => e.type)).toEqual(['After']);
    expect(batch[0].anonymousId).toBe(anon);
  });

  describe('a privacy decision made on a refused instance is never lost', () => {
    it('refused, optOut(), then a valid instance: still opted out, nothing sent', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const calls = installFetch();
      const inert = new JoryioSDK({ ...BASE_CONFIG, sdkKey: 'jry_sdk_ios_abc' } as any);
      inert.optOut();
      expect(inert.isUserOptedOut()).toBe(true);

      const sdk = new JoryioSDK({ ...BASE_CONFIG } as any);
      expect(sdk.isUserOptedOut()).toBe(true);
      sdk.track('Opted Out');
      await sdk.flush();
      await settle();
      const sent = calls.filter((c) => c.path.endsWith('/v1/track/batch')).flatMap((c) => c.body.events);
      expect(sent).toEqual([]);
      // Applied once, then forgotten: the key-independent entry is gone.
      expect(store.has('jry_refused_privacy_decisions')).toBe(false);
    });

    it("refused, updateConsent('denied'), then a valid instance: consent denied", () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      installFetch();
      const inert = new JoryioSDK({ ...BASE_CONFIG, sdkKey: 'bad' } as any);
      inert.updateConsent('denied');
      const sdk = new JoryioSDK({ ...BASE_CONFIG } as any);
      expect(sdk.getTrackingConsent()).toBe('denied');
    });

    it('survives a page load: a valid instance on the next page applies it', () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      installFetch();
      const inert = new JoryioSDK({ ...BASE_CONFIG, sdkKey: 'jry_sdk_android_abc' } as any);
      inert.optOut();
      expect(store.has('jry_refused_privacy_decisions')).toBe(true);
      jest.isolateModules(() => {
        // A fresh module: nothing in memory, only what the page left in localStorage.
        const { JoryioSDK: NextPage } = require('./sdk');
        const sdk = new NextPage({ ...BASE_CONFIG } as any);
        expect(sdk.isUserOptedOut()).toBe(true);
        sdk.destroy().catch(() => undefined);
      });
    });
  });
});
