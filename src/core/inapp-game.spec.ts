import * as vm from 'vm';
import { InAppMessagingManager } from './inapp';
import { IN_APP_GAME_SCRIPT } from './inapp-game-script';
import { installFetch } from './test-harness';

/**
 * Game blocks (BACKLOG D586): the message runtime plays a game block by
 * asking the host for the SERVER's draw, then writes the answer onto the
 * document root for the block's CSS to animate; the host posts the message's
 * delivery token to /v1/in-app/game-play. jsdom is not a dependency of this
 * package, so the DOM is the few calls the bootstrap makes.
 */

const logger = { error() {}, warn() {}, info() {}, debug() {} } as any;
const identity = { getUserId: () => null, getAnonymousId: () => 'anon-1', getAttributes: () => ({}) } as any;
const session = { getSessionId: () => 's-1' } as any;
const flush = () => new Promise((r) => setTimeout(r, 0));

function el(attrs: Record<string, string>, parentNode: any = null): any {
  return {
    attrs,
    parentNode,
    tagName: 'DIV',
    textContent: '',
    getAttribute: (k: string) => (k in attrs ? attrs[k] : null),
    hasAttribute: (k: string) => k in attrs,
    setAttribute: (k: string, v: string) => (attrs[k] = String(v)),
    removeAttribute: (k: string) => delete attrs[k],
  };
}

function runGame(srcdoc: string, host: Record<string, any>) {
  const script = srcdoc.match(/<script nonce="[^"]+">([\s\S]*)<\/script><\/body>/)![1];
  const listeners: Record<string, Array<(e: any) => void>> = {};
  const root = el({});
  const block = el({ 'data-jry-game': 'spin', 'data-jry-game-ms': '0' }, root);
  const play = el({ 'data-jry-game-play': '' }, block);
  play.tagName = 'BUTTON';
  const codes = [el({ 'data-jry-game-code': '' }, block), el({ 'data-jry-game-code': '' }, root)];
  const document: any = {
    readyState: 'complete',
    documentElement: Object.assign(root, { className: '', scrollWidth: 320, scrollHeight: 200 }),
    body: { scrollWidth: 320, scrollHeight: 200 },
    addEventListener: (type: string, fn: (e: any) => void) => (listeners[type] ||= []).push(fn),
    querySelectorAll: (sel: string) => (sel === '[data-jry-game-code]' ? codes : sel === '[data-jry-game-play]' ? [play] : []),
  };
  const window: any = { innerWidth: 320, addEventListener() {} };
  window.parent = { innerWidth: 1280, __joryioInApp: host };
  vm.runInNewContext(script, { window, document, crypto: require('crypto').webcrypto, Uint8Array, setTimeout, parseInt, String, Math });
  return {
    root,
    codes,
    play,
    click() {
      const ev = { target: play, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      for (const fn of listeners.click || []) fn(ev);
      return ev;
    },
  };
}

describe('in-app game blocks (D586)', () => {
  const make = () => new InAppMessagingManager('https://api.example', 'jry_sdk_test', identity, session, logger);
  const srcdoc = () => (make() as any).buildSrcdoc('camp-1', '<div data-jry-game="spin"></div>', '', 'modal') as string;

  it('the sync declares content.game exactly when this build draws HTML messages (the server serves games only then)', () => {
    const m = make() as any;
    m.allowHtmlJsInAppMessages = false;
    expect(m.capabilities()).not.toContain('content.game');
    m.allowHtmlJsInAppMessages = true;
    expect(m.capabilities()).toEqual(expect.arrayContaining(['content.html', 'content.game']));
  });

  it('the bootstrap carries the shared game script, unchanged', () => {
    expect(srcdoc()).toContain(IN_APP_GAME_SCRIPT);
    expect(IN_APP_GAME_SCRIPT).not.toMatch(/[$`\\]/);
    expect(IN_APP_GAME_SCRIPT).not.toContain('\n');
  });

  it('a tap asks the host for the draw (one play id per document) and writes the answer onto the root', async () => {
    const playGame = jest.fn(() => Promise.resolve({ ok: true, playId: 'x', prizeId: 'p15', segment: 3, win: true, code: 'SPIN15' }));
    const rt = runGame(srcdoc(), { playGame, setSize() {}, logClick() {} });
    expect(rt.click().defaultPrevented).toBe(true);
    expect(rt.root.attrs['data-jry-game-state']).toBe('playing');
    rt.click(); // a second tap while playing does nothing
    expect(playGame).toHaveBeenCalledTimes(1);
    const [cid, gameId, playId] = (playGame.mock.calls[0] as unknown) as [string, string, string];
    expect([cid, gameId]).toEqual(['camp-1', 'spin']);
    expect(playId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    await flush();
    await flush();
    expect(rt.root.attrs).toMatchObject({ 'data-jry-game-segment': '3', 'data-jry-game-result': 'win', 'data-jry-game-prize': 'p15', 'data-jry-game-state': 'done' });
    expect(rt.codes.map((c) => c.textContent)).toEqual(['SPIN15', 'SPIN15']);
  });

  it.each(['sold_out', 'expired', 'not_available', 'not_eligible', 'limit_reached'])(
    'a final refusal (%s) ends the game: its own text shows and the play button is disabled - no retry',
    async (reason) => {
      const playGame = jest.fn(() => Promise.resolve({ ok: false, reason }));
      const rt = runGame(srcdoc(), { playGame, setSize() {}, logClick() {} });
      rt.click();
      await flush();
      expect(rt.root.attrs).toMatchObject({ 'data-jry-game-state': 'ended', 'data-jry-game-error': reason });
      expect(rt.play.attrs).toMatchObject({ disabled: '', 'aria-disabled': 'true' });
      rt.click();
      await flush();
      expect(playGame).toHaveBeenCalledTimes(1);
    },
  );

  it('a refusal shows the error state and a retry is the SAME play', async () => {
    const answers = [{ ok: false, reason: 'busy' }, { ok: true, prizeId: 'lose1', segment: 2, win: false }];
    const playGame = jest.fn(() => Promise.resolve(answers.shift()));
    const rt = runGame(srcdoc(), { playGame, setSize() {}, logClick() {} });
    rt.click();
    await flush();
    expect(rt.root.attrs).toMatchObject({ 'data-jry-game-state': 'error', 'data-jry-game-error': 'busy' });
    rt.click();
    await flush();
    await flush();
    expect(rt.root.attrs).toMatchObject({ 'data-jry-game-state': 'done', 'data-jry-game-result': 'lose' });
    expect((playGame.mock.calls[0] as any)[2]).toBe((playGame.mock.calls[1] as any)[2]);
    expect(rt.codes[0].textContent).toBe('');
  });

  it('the host posts the delivery token to /v1/in-app/game-play and returns the answer; a closed message cannot play', async () => {
    (globalThis as any).window = {};
    try {
      const m = make();
      (m as any).installHostBridge();
      (m as any).runtime = { canSend: () => true, requestTimeoutMs: 5000 };
      const answer = { ok: true, playId: 'g123456789', prizeId: 'p10', segment: 0, win: true, code: 'SPIN10' };
      const calls = installFetch(() => ({ status: 200, body: answer }));
      (m as any).displayedMessages.set('camp-1', { campaign: { id: 'camp-1', deliveryToken: 'signed.token' } });
      expect(await (globalThis as any).window.__joryioInApp.playGame('camp-1', 'spin', 'g123456789')).toEqual(answer);
      const post = calls.find((c) => c.path === '/v1/in-app/game-play')!;
      expect(post.init.method).toBe('POST');
      expect(post.body).toEqual({ deliveryToken: 'signed.token', gameId: 'spin', playId: 'g123456789', campaignId: 'camp-1', anonymousId: 'anon-1' });
      expect(await (globalThis as any).window.__joryioInApp.playGame('camp-gone', 'spin', 'g123456789')).toEqual({ ok: false, reason: 'unavailable' });
    } finally {
      delete (globalThis as any).window;
      delete (globalThis as any).fetch;
    }
  });
});
