import { QueueManager, QueuedEvent, QUEUE_KEY, INFLIGHT_KEY } from './queue';

/**
 * Scan 9, finding 5: two tabs of one site share the stored event queue.
 *
 * Each tab used to write its in-memory queue over the shared key, so a second
 * tab's unsent events vanished from storage (lost when that tab closed before
 * sending them), and a newly opened tab loaded - and sent again - the events
 * another live tab was still sending.
 *
 * Two QueueManagers over one storage are two tabs.
 */

const ev = (id: string, i = 0): QueuedEvent => ({
  eventId: id,
  type: 'track',
  properties: {},
  timestamp: 1_700_000_000_000 + i,
  anonymousId: 'anon-1',
});

function makeStorage() {
  const data = new Map<string, any>();
  return {
    data,
    set: (k: string, v: any) => data.set(k, JSON.parse(JSON.stringify(v))),
    get: (k: string) => data.get(k),
    remove: (k: string) => data.delete(k),
  };
}

const logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };
const tab = (storage: any) => new QueueManager(storage, logger as any, 10_000, 5_000, true);
const storedIds = (s: ReturnType<typeof makeStorage>) =>
  [...(s.data.get(INFLIGHT_KEY) || []), ...(s.data.get(QUEUE_KEY) || [])].map((e: QueuedEvent) => e.eventId).sort();
const ids = (q: QueueManager) => q.getQueuedEvents().map((e) => e.eventId).sort();

describe('two tabs share the stored queue', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("one tab's write keeps the other tab's unsent events in storage", () => {
    const storage = makeStorage();
    const a = tab(storage);
    const b = tab(storage);
    b.enqueue(ev('b1'));
    b.persistNow();
    a.enqueue(ev('a1'));
    a.persistNow(); // used to overwrite the key with ['a1']
    expect(storedIds(storage)).toEqual(['a1', 'b1']);
  });

  it("a tab closed before sending leaves its events for the next page (none lost to the other tab's write)", () => {
    const storage = makeStorage();
    const a = tab(storage);
    const b = tab(storage);
    b.enqueue(ev('b1'));
    b.releaseClaim(); // tab B closes (pagehide) before sending
    a.enqueue(ev('a1'));
    a.persistNow();
    const next = tab(storage);
    expect(ids(next)).toEqual(['b1']); // a1 is still tab A's, which is open
  });

  it('a new tab does not take over the events a live tab is still sending', async () => {
    const storage = makeStorage();
    const sent: string[] = [];
    const a = tab(storage);
    a.setFlushCallback(async (events) => {
      sent.push(...events.map((e) => e.eventId));
    });
    a.enqueue(ev('a1'));
    a.persistNow();

    const b = tab(storage); // opened while A is alive
    const bSent: string[] = [];
    b.setFlushCallback(async (events) => {
      bSent.push(...events.map((e) => e.eventId));
    });
    expect(b.getQueuedEvents()).toHaveLength(0);
    await b.flush(false, true);
    await a.flush(false, true);
    expect(sent).toEqual(['a1']);
    expect(bSent).toEqual([]); // used to send a1 a second time
    // Sent by A: gone from storage too.
    expect(storedIds(storage)).toEqual([]);
  });

  it("a sent event leaves storage without taking another tab's with it", async () => {
    const storage = makeStorage();
    const a = tab(storage);
    const b = tab(storage);
    a.setFlushCallback(async () => undefined);
    b.enqueue(ev('b1'));
    b.persistNow();
    a.enqueue(ev('a1'));
    await a.flush(false, true);
    expect(storedIds(storage)).toEqual(['b1']);
  });

  it("a tab that died without pagehide is taken over once its claim expires", () => {
    const storage = makeStorage();
    const a = tab(storage);
    a.enqueue(ev('a1'));
    a.persistNow(); // then the tab is killed: no pagehide, no release

    const b = tab(storage);
    b.start();
    expect(b.getQueuedEvents()).toHaveLength(0);
    // The claim is not refreshed (A is gone); after the lease B adopts.
    jest.advanceTimersByTime(3 * 60 * 1000 + 10_000);
    expect(ids(b)).toEqual(['a1']);
    b.stop();
  });

  it('a live tab refreshes its claim, so a background tab keeps its events', () => {
    const storage = makeStorage();
    const a = tab(storage);
    a.start();
    a.setPaused(true); // nothing sends; the events just wait
    a.enqueue(ev('a1'));
    a.persistNow();
    const b = tab(storage);
    b.start();
    jest.advanceTimersByTime(10 * 60 * 1000);
    expect(b.getQueuedEvents()).toHaveLength(0);
    expect(ids(a)).toEqual(['a1']);
    a.stop();
    b.stop();
  });

  it("an in-flight record of one tab survives the other tab's send", async () => {
    const storage = makeStorage();
    const a = tab(storage);
    const b = tab(storage);
    let release!: () => void;
    b.setFlushCallback(() => new Promise<void>((r) => (release = r)));
    b.enqueue(ev('b1'));
    const bFlush = b.flush(false, true); // b1 in flight
    a.setFlushCallback(async () => undefined);
    a.enqueue(ev('a1'));
    await a.flush(false, true); // used to remove the shared in-flight key
    expect((storage.data.get(INFLIGHT_KEY) || []).map((e: QueuedEvent) => e.eventId)).toEqual(['b1']);
    release();
    await bFlush;
    expect(storedIds(storage)).toEqual([]);
  });
});
