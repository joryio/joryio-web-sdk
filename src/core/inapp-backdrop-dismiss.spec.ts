import { InAppMessagingManager } from './inapp';
import { installFakeDocument, uninstallFakeDocument } from './test-harness';

/**
 * "Tapping outside closes it" (`content.backdropDismissible`) applies to HTML
 * (Drag & drop / HTML) messages as well as native ones (2026-12-06). Before,
 * the web SDK always closed an HTML modal on a backdrop click. Absent = on;
 * only modal and fullscreen have a backdrop; the host's
 * displayOptions.backdropClose still turns it off for every message.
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

const campaign = (id: string, kind: 'html' | 'native', backdropDismissible?: boolean, type = 'modal') =>
  ({
    id,
    name: 'Offer',
    type,
    triggers: [],
    content: {
      ...(kind === 'html' ? { kind, html: '<p>Hi</p>', css: '' } : { kind, title: 'Hi', body: 'Body' }),
      ...(backdropDismissible !== undefined ? { backdropDismissible } : {}),
    },
  }) as any;

let mounted: any[] = [];

function make(backdropClose = true) {
  (globalThis as any).window = { open: jest.fn() };
  (globalThis as any).fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true }), text: async () => '{}' }));
  const m = new InAppMessagingManager(
    'https://api.example/api',
    'jry_sdk_test',
    identity,
    session,
    logger,
    null,
    { closeButton: true, backdropClose },
    undefined,
    null,
    {},
  );
  // HTML messages are opt-in (allowHtmlJsInAppMessages), as in inapp-empty-content.spec.ts.
  (m as any).allowHtmlJsInAppMessages = true;
  return m;
}

const backdropOf = (id: string) => mounted.find((e: any) => e.id === `joryio-backdrop-${id}`);

async function show(m: InAppMessagingManager, c: any) {
  (m as any).campaigns.set(c.id, c);
  await m.displayCampaign(c);
}

beforeEach(() => {
  ({ mounted } = installFakeDocument());
});
afterEach(() => {
  uninstallFakeDocument();
  delete (globalThis as any).fetch;
  delete (globalThis as any).window;
});

describe('backdrop click and "Tapping outside closes it"', () => {
  it.each(['html', 'native'] as const)('%s: on by default - the backdrop closes the message with reason "backdrop"', async (kind) => {
    const m = make();
    const dismiss = jest.spyOn(m, 'dismiss').mockResolvedValue(undefined);
    await show(m, campaign(`c-${kind}`, kind));
    const backdrop = backdropOf(`c-${kind}`);
    expect(backdrop).toBeDefined();
    expect(typeof backdrop.onclick).toBe('function');
    await backdrop.onclick();
    expect(dismiss).toHaveBeenCalledWith(`c-${kind}`, 'backdrop');
    m.destroy();
  });

  it.each(['html', 'native'] as const)('%s: switched off - a click outside does nothing', async (kind) => {
    const m = make();
    await show(m, campaign(`off-${kind}`, kind, false));
    const backdrop = backdropOf(`off-${kind}`);
    expect(backdrop).toBeDefined();
    expect(backdrop.onclick).toBeFalsy();
    m.destroy();
  });

  it("the host's backdropClose: false still wins", async () => {
    const m = make(false);
    await show(m, campaign('host-off', 'html', true));
    expect(backdropOf('host-off').onclick).toBeFalsy();
    m.destroy();
  });

  it('a banner has no backdrop', async () => {
    const m = make();
    await show(m, campaign('banner', 'html', true, 'banner'));
    expect(backdropOf('banner')).toBeUndefined();
    m.destroy();
  });
});
