import { InAppMessagingManager } from './inapp';
import { installFakeDocument, uninstallFakeDocument, installFetch, installLocalStorage, RecordedRequest, settle, BASE_CONFIG } from './test-harness';
import { JoryioSDK } from './sdk';

/**
 * An HTML in-app message (Drag & drop or HTML) closes from its OWN design -
 * the Close Button block, or any button with "Close this message"
 * (`data-joryio-action="closeMessage"`) - and the SDK adds no ✕ of its own
 * (Joryio BACKLOG D627, 2026-12-06).
 *
 * iOS and Android never added one; the web SDK appended a `.joryio-inapp-close`
 * ✕ to every HTML message unless `displayOptions.closeButton` was false. Once
 * every new design started with a Close Button block, web visitors saw two.
 *
 * Kept as it was: a native (App style) message's ✕, which the campaign's own
 * `closeButton` asks for. `displayOptions.closeButton` is deprecated: accepted,
 * ignored, a warning in debug mode.
 */

const logger = { error() {}, warn() {}, info() {}, debug() {} } as any;
const identity = {
  getUserId: () => null,
  getAnonymousId: () => 'anon-1',
  getAttributes: () => ({}),
  getAttribute: () => undefined,
  pending: { pending: () => ({}) },
} as any;
const session = { getSessionId: () => 's-1', getSessionInfo: () => ({ sessionStart: 0 }) } as any;

const htmlCampaign = (extra: Record<string, unknown> = {}) =>
  ({
    id: 'camp-h',
    name: 'HTML',
    type: 'modal',
    triggers: [{ type: 'immediate' }],
    content: {
      kind: 'html',
      html: '<section><p>Hi</p><button data-joryio-action="closeMessage">&times;</button></section>',
      css: '',
    },
    ...extra,
  }) as any;

const nativeCampaign = (content: Record<string, unknown> = {}) =>
  ({
    id: 'camp-n',
    name: 'Native',
    type: 'modal',
    triggers: [{ type: 'immediate' }],
    content: { kind: 'native', title: 'Hi', body: 'Body', ...content },
  }) as any;

let calls: RecordedRequest[] = [];
let mounted: any[] = [];

beforeEach(() => {
  calls = installFetch(() => ({ status: 200, body: { success: true } }));
  ({ mounted } = installFakeDocument());
});
afterEach(() => {
  uninstallFakeDocument();
  delete (globalThis as any).fetch;
  delete (globalThis as any).window;
});

function make(displayOptions: Record<string, unknown> = {}) {
  (globalThis as any).window = { open: jest.fn(), innerWidth: 1280 };
  const m = new InAppMessagingManager(
    'https://api.example/api',
    'jry_sdk_test',
    identity,
    session,
    logger,
    null,
    { backdropClose: true, ...displayOptions },
    undefined,
    null,
    {},
  );
  m.setAllowHtmlJsInAppMessages(true);
  return m;
}

function findAll(el: any, cls: string, out: any[] = []): any[] {
  if (!el) return out;
  if (String(el.className || '').split(' ').includes(cls)) out.push(el);
  for (const child of el.children || []) findAll(child, cls, out);
  return out;
}
const containerOf = (id: string) => mounted.find((el) => el.id === `joryio-inapp-${id}`);
const closeButtonsOf = (id: string) => findAll(containerOf(id), 'joryio-inapp-close');
const tracks = () => calls.filter((c) => c.path === '/api/v1/in-app/track').map((c) => c.body);

describe('an HTML in-app message has no SDK close button', () => {
  it('renders without an SDK ✕', async () => {
    const m = make();
    await m.displayCampaign(htmlCampaign());
    expect(containerOf('camp-h')).toBeDefined();
    expect(containerOf('camp-h').children.some((c: any) => c.tagName === 'IFRAME')).toBe(true);
    expect(closeButtonsOf('camp-h')).toEqual([]);
    m.destroy();
  });

  it.each([true, false])('displayOptions.closeButton: %s does not add one (deprecated, ignored)', async (closeButton) => {
    const m = make({ closeButton });
    await m.displayCampaign(htmlCampaign());
    expect(containerOf('camp-h')).toBeDefined();
    expect(closeButtonsOf('camp-h')).toEqual([]);
    m.destroy();
  });

  it('closes through its own "Close this message" button: the bridge, reason bridge_close', async () => {
    const m = make();
    const dismiss = jest.spyOn(m, 'dismiss');
    await m.displayCampaign(htmlCampaign());

    // What the frame's bootstrap does for a click on data-joryio-action="closeMessage".
    (globalThis as any).window.__joryioInApp.closeMessage('camp-h');
    await settle(5);

    expect(dismiss).toHaveBeenCalledWith('camp-h', 'bridge_close');
    expect(containerOf('camp-h')).toBeUndefined();
    expect(tracks().some((t) => t.dismissedAt && t.action === 'dismissed')).toBe(true);
    m.destroy();
  });

  it('a modal still closes on a backdrop click', async () => {
    const m = make();
    await m.displayCampaign(htmlCampaign());
    const backdrop = mounted.find((el) => el.id === 'joryio-backdrop-camp-h');
    expect(typeof backdrop?.onclick).toBe('function');
    await backdrop.onclick();
    expect(containerOf('camp-h')).toBeUndefined();
    m.destroy();
  });

  it('with "Tapping outside closes it" off (backdropDismissible: false, D626): no SDK ✕ and the backdrop does not close it', async () => {
    const m = make();
    const c = htmlCampaign();
    c.content.backdropDismissible = false;
    await m.displayCampaign(c);
    expect(closeButtonsOf('camp-h')).toEqual([]);
    const backdrop = mounted.find((el) => el.id === 'joryio-backdrop-camp-h');
    expect(backdrop).toBeDefined();
    if (typeof backdrop.onclick === 'function') await backdrop.onclick();
    expect(containerOf('camp-h')).toBeDefined();
    // Its own close control still works.
    (globalThis as any).window.__joryioInApp.closeMessage('camp-h');
    await settle(5);
    expect(containerOf('camp-h')).toBeUndefined();
    m.destroy();
  });
});

describe('a native (App style) message keeps its ✕', () => {
  it('draws one when the campaign asks for it (the default), and it closes the message', async () => {
    const m = make();
    await m.displayCampaign(nativeCampaign());
    const closes = closeButtonsOf('camp-n');
    expect(closes).toHaveLength(1);
    expect(closes[0].getAttribute('aria-label')).toBe('Close');
    closes[0].on_click();
    await settle(5);
    expect(containerOf('camp-n')).toBeUndefined();
    m.destroy();
  });

  it("draws none when the campaign's closeButton is false", async () => {
    const m = make();
    await m.displayCampaign(nativeCampaign({ closeButton: false }));
    expect(closeButtonsOf('camp-n')).toEqual([]);
    m.destroy();
  });

  it('displayOptions.closeButton: false does not take it away (it only ever applied to HTML)', async () => {
    const m = make({ closeButton: false });
    await m.displayCampaign(nativeCampaign());
    expect(closeButtonsOf('camp-n')).toHaveLength(1);
    m.destroy();
  });
});

describe('inApp.displayOptions.closeButton at init (deprecated)', () => {
  const start = (inApp: Record<string, unknown>) =>
    new JoryioSDK({ ...BASE_CONFIG, trackSessionStart: false, enableDebug: true, inApp: { enabled: false, ...inApp } } as any);
  const deprecations = (warn: jest.SpyInstance) =>
    warn.mock.calls.filter((args) => args.some((a: unknown) => typeof a === 'string' && a.includes('displayOptions.closeButton is deprecated')));

  beforeEach(() => {
    (JoryioSDK as any).instance = null;
    // The full SDK, without a DOM (as the scan 5 specs construct it).
    uninstallFakeDocument();
    installLocalStorage();
  });
  afterEach(async () => {
    const s = JoryioSDK.getInstance();
    if (s) await s.destroy().catch(() => undefined);
    (JoryioSDK as any).instance = null;
    jest.restoreAllMocks();
  });

  it('is accepted, ignored, and says so once in debug mode', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const sdk = start({ displayOptions: { closeButton: false } });
    expect(sdk).toBeDefined();
    expect(deprecations(warn)).toHaveLength(1);
    // Never reaches the renderer's options: the resolved config drops it.
    expect((sdk as any).config.inApp.displayOptions.closeButton).toBeUndefined();
  });

  it('says nothing when it is not set', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    start({});
    expect(deprecations(warn)).toHaveLength(0);
  });
});
