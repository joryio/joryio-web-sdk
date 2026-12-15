import { JSDOM } from 'jsdom';
import { InAppMessagingManager } from './inapp';

/**
 * A game anywhere in the message (BACKLOG D640): the Drag & drop Game block
 * puts the game where the author drops it - in a column, between other
 * blocks - inside `<div data-jry-game-slot>`. The bootstrap finds the play
 * control by delegation from the document and writes the answer onto the
 * document ROOT, so its place does not matter; the size is measured from
 * the body by a ResizeObserver, so the reveal (taller than the game) is
 * re-measured. Run in a real DOM (jsdom), the bootstrap executing as the
 * SDK ships it.
 */

const logger = { error() {}, warn() {}, info() {}, debug() {} } as any;
const identity = { getUserId: () => null, getAnonymousId: () => 'anon-1', getAttributes: () => ({}) } as any;
const session = { getSessionId: () => 's-1' } as any;
const flush = () => new Promise((r) => setTimeout(r, 0));

// The shape the server renders (game-render.ts), nested in two columns, mid-message.
const MESSAGE =
  '<h1>Spin for a discount</h1>' +
  '<div class="gjs-row" style="display:flex">' +
  '<div class="gjs-cell"><p>Left column text</p></div>' +
  '<div class="gjs-cell"><div id="g1" data-jry-game-slot=""><!--jry-game-->' +
  '<div class="jry-game jry-game-wheel" data-jry-game="spin" data-jry-game-ms="0" role="group">' +
  '<div class="jry-wheel" dir="ltr"><button type="button" class="jry-game-btn jry-wheel-hub" data-jry-game-play><span dir="auto">Spin</span></button></div>' +
  '<div class="jry-game-reveal" role="status"><div class="jry-game-win"><div class="jry-game-h">You won</div>' +
  '<div class="jry-game-codebox"><bdi dir="ltr" class="jry-game-code" data-jry-game-code></bdi></div></div></div>' +
  '</div><!--/jry-game--></div></div>' +
  '</div>' +
  '<p>Text after the game</p>';

function render(host: Record<string, any>) {
  const m = new InAppMessagingManager('https://api.example', 'jry_sdk_test', identity, session, logger) as any;
  const srcdoc: string = m.buildSrcdoc('camp-1', MESSAGE, '', 'modal');
  const observers: Array<{ cb: () => void; targets: any[] }> = [];
  let bodyHeight = 260;
  const dom = new JSDOM(srcdoc, {
    runScripts: 'dangerously',
    beforeParse(window: any) {
      window.__joryioInApp = host;
      window.ResizeObserver = class {
        targets: any[] = [];
        constructor(cb: () => void) {
          observers.push({ cb, targets: this.targets });
        }
        observe(t: any) {
          this.targets.push(t);
        }
        disconnect() {}
      };
      Object.defineProperty(window.HTMLBodyElement.prototype, 'scrollHeight', { configurable: true, get: () => bodyHeight });
    },
  });
  return {
    dom,
    doc: dom.window.document,
    observers,
    setBodyHeight: (h: number) => (bodyHeight = h),
  };
}

describe('a game inside a column, mid-message (D640)', () => {
  it('plays: a tap on the play control (deep in the column) asks the host for the draw and writes the answer onto the root', async () => {
    const playGame = jest.fn(() => Promise.resolve({ ok: true, prizeId: 'p1', segment: 1, win: true, code: 'SPIN15' }));
    const rt = render({ playGame, setSize: jest.fn(), logClick() {} });
    const label = rt.doc.querySelector('[data-jry-game-play] span') as HTMLElement;
    label.dispatchEvent(new rt.dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(playGame).toHaveBeenCalledTimes(1);
    expect((playGame.mock.calls[0] as any).slice(0, 2)).toEqual(['camp-1', 'spin']);
    expect(rt.doc.documentElement.getAttribute('data-jry-game-state')).toBe('playing');
    await flush();
    await flush();
    const root = rt.doc.documentElement;
    expect(root.getAttribute('data-jry-game-result')).toBe('win');
    expect(root.getAttribute('data-jry-game-segment')).toBe('1');
    expect(root.getAttribute('data-jry-game-state')).toBe('done');
    // The code reaches the reveal inside the column.
    expect(rt.doc.querySelector('#g1 [data-jry-game-code]')!.textContent).toBe('SPIN15');
  });

  it('sizes: the body is observed, and the reveal re-reports the taller height to the host', async () => {
    const setSize = jest.fn();
    const playGame = jest.fn(() => Promise.resolve({ ok: true, prizeId: 'p1', segment: 0, win: true, code: 'C' }));
    const rt = render({ playGame, setSize, logClick() {} });
    const observed = rt.observers.flatMap((o) => o.targets);
    expect(observed).toContain(rt.doc.body);
    rt.doc.querySelector<HTMLElement>('[data-jry-game-play]')!.click();
    await flush();
    await flush();
    // The reveal shows: the body grows, and the observer fires.
    rt.setBodyHeight(410);
    for (const o of rt.observers) if (o.targets.includes(rt.doc.body)) o.cb();
    const heights = setSize.mock.calls.map((c: any[]) => c[2]);
    expect(heights[heights.length - 1]).toBe(410);
    expect(setSize.mock.calls.every((c: any[]) => c[0] === 'camp-1')).toBe(true);
  });
});
