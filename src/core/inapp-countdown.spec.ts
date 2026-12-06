import { InAppMessagingManager } from './inapp';
import { IN_APP_COUNTDOWN_SCRIPT } from './inapp-countdown-script';

/**
 * Countdown blocks (BACKLOG D613): the message and placement documents carry
 * the shared countdown runtime, unchanged. Its behaviour (fixed end,
 * evergreen first-seen, the ended states, right to left) is tested in a real
 * DOM by the frontend's countdown-runtime.test.ts, on this same text (the
 * backend parity suite pins every copy to this one).
 */
const logger = { error() {}, warn() {}, info() {}, debug() {} } as any;
const identity = { getUserId: () => null, getAnonymousId: () => 'anon-1', getAttributes: () => ({}) } as any;
const session = { getSessionId: () => 's-1' } as any;

describe('in-app countdown blocks (D613)', () => {
  const make = () => new InAppMessagingManager('https://api.example', 'jry_sdk_test', identity, session, logger);

  it.each(['modal', 'placement'])('the %s document carries the shared countdown script, unchanged', (type) => {
    const srcdoc = (make() as any).buildSrcdoc('camp-1', '<div data-jry-countdown="cd_a" data-jry-cd-for="60"></div>', '', type) as string;
    expect(srcdoc).toContain(IN_APP_COUNTDOWN_SCRIPT);
  });

  it('is one line a Kotlin raw string and a Swift string carry as written', () => {
    expect(IN_APP_COUNTDOWN_SCRIPT).not.toMatch(/[$`\\"\n]/);
    expect(IN_APP_COUNTDOWN_SCRIPT.startsWith('/*jry-countdown*/')).toBe(true);
    expect(IN_APP_COUNTDOWN_SCRIPT.endsWith('/*/jry-countdown*/')).toBe(true);
  });

  it('parses as JavaScript', () => {
    expect(() => new Function(IN_APP_COUNTDOWN_SCRIPT)).not.toThrow();
  });
});
