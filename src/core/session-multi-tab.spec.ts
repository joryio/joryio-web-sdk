import { SessionManager } from './session';

/**
 * Scan 9, finding 6: after both tabs sat idle past the timeout, tab A tracks
 * first and starts S2 (storing a fresh activity stamp). Tab B then tracked,
 * read that fresh stamp, decided its own S1 was alive and kept reporting S1.
 *
 * Two SessionManagers over one storage are two tabs.
 */

const logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };

function makeStorage() {
  const data = new Map<string, any>();
  return {
    set: (k: string, v: any) => data.set(k, v),
    get: (k: string) => data.get(k),
    remove: (k: string) => data.delete(k),
  };
}

const TIMEOUT = 30 * 60 * 1000;

describe('a second tab after idle', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('takes over the session the first tab started, without a second Session Start', () => {
    const storage = makeStorage();
    const a = new SessionManager(storage as any, logger as any);
    const b = new SessionManager(storage as any, logger as any);
    const s1 = a.getSessionId();
    expect(b.getSessionId()).toBe(s1);

    jest.advanceTimersByTime(TIMEOUT + 60_000); // both idle

    const aStarts = jest.fn();
    const bStarts = jest.fn();
    a.onNewSession(aStarts);
    b.onNewSession(bStarts);

    expect(a.refreshIfExpired()).toBe(true); // A tracks first: S2
    const s2 = a.getSessionId();
    expect(s2).not.toBe(s1);

    b.refreshIfExpired(); // B tracks next
    expect(b.getSessionId()).toBe(s2); // used to stay on the expired S1
    expect(bStarts).not.toHaveBeenCalled();
    expect(aStarts).toHaveBeenCalledTimes(1);
  });

  it('does not take over a stored session that is itself expired', () => {
    const storage = makeStorage();
    const a = new SessionManager(storage as any, logger as any);
    const b = new SessionManager(storage as any, logger as any);
    // B's own session is replaced in storage by one nobody touched for long.
    storage.set('session_id', 'stale');
    storage.set('last_activity', Date.now() - TIMEOUT - 1);
    jest.advanceTimersByTime(TIMEOUT + 1);
    expect(b.refreshIfExpired()).toBe(true);
    expect(b.getSessionId()).not.toBe('stale');
    a.destroy();
    b.destroy();
  });
});
