import {
  InAppMessagingManager,
  buildInAppSrcdoc,
  CUSTOM_CODE_BRIDGE_METHODS,
  IN_APP_CUSTOM_CODE_CSP,
  IN_APP_EMBED_FRAME_SRC,
  IN_APP_FRAME_ALLOW,
} from './inapp';
import { installFakeDocument, uninstallFakeDocument } from './test-harness';

/**
 * Embeds and custom code in in-app messages (BACKLOG D590).
 *
 *  - Every message frame allows the embed allow-list (frame-src) and nothing
 *    else changes: author script stays blocked by the nonce CSP.
 *  - A message the server marked `customCode`, on a site that turned on
 *    allowCustomScriptsInAppMessages, renders in a CROSS-ORIGIN frame (no
 *    allow-same-origin) under the custom-code policy; its bridge goes over
 *    postMessage, accepted only from that frame's window with an opaque origin.
 */

const logger = { error() {}, warn() {}, info() {}, debug() {} } as any;
const identity = { getUserId: () => null, getAnonymousId: () => 'anon-1', getAttributes: () => ({}) } as any;
const session = { getSessionId: () => 's-1' } as any;

const campaign = (customCode?: boolean) => ({
  id: 'c-1',
  name: 'Custom',
  type: 'modal' as const,
  priority: 5,
  evaluationMode: 'session-start-only' as const,
  triggers: [],
  content: { kind: 'html' as const, html: '<p>Hi</p><script>window.x=1</script>', css: '', ...(customCode ? { customCode: true } : {}) },
});

describe('buildInAppSrcdoc: the policy per mode', () => {
  it('strict (every message): the nonce policy with the embed allow-list, bootstrap under the nonce', () => {
    const doc = buildInAppSrcdoc('c-1', '<p>x</p>', '', 'modal');
    expect(doc).toMatch(/content="default-src 'none'; script-src 'nonce-[a-z0-9]+'; style-src 'unsafe-inline'; img-src https: data:; media-src https: data:; font-src https: data:; frame-src https:\/\/www\.youtube\.com /);
    expect(doc).toContain(IN_APP_EMBED_FRAME_SRC);
    expect(doc).not.toContain("'unsafe-inline' https:");
    expect(doc).toContain("connect-src 'none'");
    expect(doc).toMatch(/<script nonce="[a-z0-9]+">/);
    expect(doc).toContain('XO=false');
  });

  it('custom code: the custom-code policy exactly, no nonce, the host origin and viewport baked in', () => {
    const doc = buildInAppSrcdoc('c-1', '<p>x</p>', '', 'modal', '__joryioInApp', { customCode: true, hostOrigin: 'https://shop.example', viewportWidth: 1280 });
    expect(doc).toContain(`content="${IN_APP_CUSTOM_CODE_CSP}"`);
    expect(doc).not.toContain('nonce');
    expect(doc).toContain('<script>(function(){');
    expect(doc).toContain('XO=true,HO="https://shop.example",VPW=1280');
    expect(doc).toContain("window.parent.postMessage({__jry:'call',m:m,args:args||[],id:id},HO)");
  });

  it('the exact texts shared with every SDK and the backend', () => {
    expect(IN_APP_EMBED_FRAME_SRC).toBe(
      'frame-src https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://fast.wistia.net https://fast.wistia.com https://www.loom.com https://open.spotify.com https://www.google.com/maps/ https://maps.google.com',
    );
    expect(IN_APP_CUSTOM_CODE_CSP).toBe(
      "default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src https: data:; media-src https: data:; font-src https: data:; frame-src https:; connect-src https:; form-action 'none'; base-uri 'none'; upgrade-insecure-requests",
    );
  });
});

describe('capabilities', () => {
  const caps = (html: boolean, scripts: boolean) => {
    const m = new InAppMessagingManager('https://api.example', 'jry_sdk_test', identity, session, logger);
    m.setAllowHtmlJsInAppMessages(html);
    m.setAllowCustomScriptsInAppMessages(scripts);
    return (m as any).capabilities() as string[];
  };
  it('content.embed with HTML; content.script only with HTML AND custom scripts', () => {
    expect(caps(false, false)).not.toContain('content.embed');
    expect(caps(false, true)).not.toContain('content.script');
    expect(caps(true, false)).toEqual(expect.arrayContaining(['content.html', 'content.game', 'content.embed']));
    expect(caps(true, false)).not.toContain('content.script');
    expect(caps(true, true)).toContain('content.script');
  });
});

describe('the message frame per mode', () => {
  let listeners: Record<string, Array<(e: any) => void>>;
  let win: any;
  beforeEach(() => {
    installFakeDocument();
    listeners = {};
    win = {
      innerWidth: 1280,
      location: { origin: 'https://shop.example', href: 'https://shop.example/' },
      addEventListener: (t: string, fn: (e: any) => void) => (listeners[t] ||= []).push(fn),
      removeEventListener: (t: string, fn: (e: any) => void) => {
        listeners[t] = (listeners[t] || []).filter((f) => f !== fn);
      },
    };
    (globalThis as any).window = win;
  });
  afterEach(() => {
    uninstallFakeDocument();
    delete (globalThis as any).window;
  });

  const show = (c: any, scripts: boolean) => {
    const m = new InAppMessagingManager('https://api.example', 'jry_sdk_test', identity, session, logger);
    m.setAllowHtmlJsInAppMessages(true);
    m.setAllowCustomScriptsInAppMessages(scripts);
    (m as any).installHostBridge();
    const message = { campaign: c, renderedHtml: c.content.html } as any;
    (m as any).displayedMessages.set(c.id, message);
    (m as any).display(message);
    const iframe = (m as any).iframes.get(c.id);
    return { m, iframe };
  };

  it('a message without the mark stays same-origin under the nonce policy, even with custom scripts on', () => {
    const { iframe } = show(campaign(false), true);
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    expect(iframe.getAttribute('allow')).toBe(IN_APP_FRAME_ALLOW);
    expect(iframe.srcdoc).toMatch(/script-src 'nonce-/);
    expect(listeners.message ?? []).toHaveLength(0);
  });

  it('a marked message on a site without custom scripts renders strict (scripts blocked)', () => {
    const { iframe } = show(campaign(true), false);
    expect(iframe.getAttribute('sandbox')).toContain('allow-same-origin');
    expect(iframe.srcdoc).toMatch(/script-src 'nonce-/);
  });

  it('a marked message with custom scripts on: cross-origin frame (no allow-same-origin), custom policy', () => {
    const { iframe } = show(campaign(true), true);
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-popups allow-popups-to-escape-sandbox');
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe.srcdoc).toContain(IN_APP_CUSTOM_CODE_CSP);
    expect(listeners.message).toHaveLength(1);
  });

  it('the postMessage bridge: only this frame, only the opaque origin, only bridge verbs, the host campaign id', async () => {
    const { m, iframe } = show(campaign(true), true);
    const posted: any[] = [];
    const frameWin = { postMessage: (d: any, o: string) => posted.push({ d, o }) };
    iframe.contentWindow = frameWin;
    const calls: any[] = [];
    win.__joryioInApp.closeMessage = (id: string) => calls.push(['closeMessage', id]);
    win.__joryioInApp.submitForm = (id: string, v: any) => {
      calls.push(['submitForm', id, v]);
      return Promise.resolve({ ok: true, message: 'Thanks' });
    };
    const fire = (e: any) => listeners.message[0](e);
    // Another window (the page itself, another frame): ignored.
    fire({ source: {}, origin: 'null', data: { __jry: 'call', m: 'closeMessage', args: [], id: 1 } });
    // Right window, but a real origin (not a sandboxed frame): ignored.
    fire({ source: frameWin, origin: 'https://evil.example', data: { __jry: 'call', m: 'closeMessage', args: [], id: 2 } });
    // A verb outside the bridge: ignored.
    win.__joryioInApp.installServiceWorker = () => calls.push(['nope']);
    fire({ source: frameWin, origin: 'null', data: { __jry: 'call', m: 'installServiceWorker', args: [], id: 3 } });
    expect(calls).toEqual([]);
    // The frame's own call: run with the HOST's campaign id, whatever the frame says.
    fire({ source: frameWin, origin: 'null', data: { __jry: 'call', m: 'submitForm', args: [{ email: 'a@b.example' }], id: 7, cid: 'other' } });
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual([['submitForm', 'c-1', { email: 'a@b.example' }]]);
    expect(posted).toEqual([{ d: { __jry: 'reply', id: 7, result: { ok: true, message: 'Thanks' } }, o: '*' }]);
    expect([...CUSTOM_CODE_BRIDGE_METHODS].sort()).toEqual(
      ['changeUser', 'closeMessage', 'logClick', 'logConversion', 'logCustomEvent', 'navigate', 'playGame', 'requestPushPermission', 'setCustomUserAttribute', 'setSize', 'submitForm'],
    );
    // Removed with the message.
    await m.dismiss('c-1');
    expect(listeners.message ?? []).toHaveLength(0);
  });

  it('a second load closes a custom-code frame too (it can navigate itself, never stay elsewhere)', async () => {
    const { m, iframe } = show(campaign(true), true);
    const dismiss = jest.spyOn(m as any, 'dismiss');
    iframe.contentWindow = { location: { get href() { throw new Error('cross-origin'); } } };
    iframe.on_load(); // its own document: cross-origin from the start, not a navigation
    expect(dismiss).not.toHaveBeenCalled();
    iframe.on_load();
    expect(dismiss).toHaveBeenCalledWith('c-1', 'navigation_blocked');
  });
});
