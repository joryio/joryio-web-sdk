import { InAppMessagingManager } from './inapp';
import { automatedBrowserSignal } from './automation';
import { resolveConfig } from './config';

/**
 * In-app messages are not shown to automated browsers (automation.ts):
 * every in-app message is an overlay, and an overlay blocks an AI agent or a
 * test script and counts impressions nobody read. Inline content
 * (placements, page edits, cards) never passes through the in-app gate.
 *
 * Drives the real displayCampaign() path with display and tracking stubbed,
 * so these assert what reaches the screen and what is reported.
 */
const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
// A phone brand whose model name ends in "bot" - must not read as a crawler.
const CUBOT_PHONE =
  'Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';

const AUTOMATED_UAS: Array<[string, string]> = [
  ['headless Chrome', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36'],
  ['PhantomJS', 'Mozilla/5.0 (Unknown; Linux x86_64) AppleWebKit/538.1 (KHTML, like Gecko) PhantomJS/2.1.1 Safari/538.1'],
  ['Googlebot (renders scripts)', 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'],
  ['an AI assistant browser', `${CHROME} Claude-Agent/1.0`],
  ['ChatGPT-User', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot'],
  ['Lighthouse', `${CHROME} Chrome-Lighthouse`],
];

describe('automatedBrowserSignal', () => {
  it('navigator.webdriver === true is automation, whatever the User-Agent', () => {
    expect(automatedBrowserSignal({ webdriver: true, userAgent: CHROME })).toBe('webdriver');
  });

  it.each(AUTOMATED_UAS)('%s is automation by its User-Agent', (_label, ua) => {
    expect(automatedBrowserSignal({ webdriver: false, userAgent: ua })).toBe('user_agent');
  });

  it.each([
    ['Chrome', CHROME],
    ['Safari on iPhone', SAFARI_IPHONE],
    ['Firefox', FIREFOX],
    ['a Cubot phone', CUBOT_PHONE],
  ])('%s in a person\'s hands is not', (_label, ua) => {
    expect(automatedBrowserSignal({ webdriver: false, userAgent: ua })).toBeNull();
    expect(automatedBrowserSignal({ userAgent: ua })).toBeNull();
  });

  it('a throwing getter is not evidence', () => {
    const nav = {
      get webdriver(): boolean {
        throw new Error('blocked');
      },
      userAgent: CHROME,
    };
    expect(automatedBrowserSignal(nav)).toBeNull();
  });
});

describe('in-app messages and automated browsers', () => {
  const stubLogger = { error() {}, warn() {}, info() {}, debug() {} } as any;
  function setNavigator(webdriver: boolean, userAgent: string) {
    (globalThis as any).navigator = { webdriver, userAgent };
  }

  afterEach(() => {
    delete (globalThis as any).navigator;
  });

  const TYPES = ['modal', 'banner', 'slideup', 'fullscreen', 'custom'] as const;
  const campaign = (type: string) =>
    ({
      id: `camp-${type}`,
      name: type,
      type,
      triggers: [{ type: 'immediate' }],
      content: { kind: 'native', title: 'Hello', body: 'World' },
    }) as any;

  function make(showToAutomatedBrowsers = false) {
    const m = new InAppMessagingManager('https://api.example', 'jry_sdk_test', {} as any, {} as any, stubLogger);
    const tracked: string[] = [];
    (m as any).trackImpression = async (_id: string, event: string) => {
      tracked.push(event);
    };
    const displayed: string[] = [];
    (m as any).display = (msg: any) => {
      displayed.push(msg.campaign.id);
    };
    (m as any).checkFrequencyCap = () => true;
    (m as any).whenPageSettled = async () => true;
    m.setShowToAutomatedBrowsers(showToAutomatedBrowsers);
    return { m, tracked, displayed };
  }

  it.each(TYPES)('a %s message is not shown when navigator.webdriver is true - no impression, no cap', async (type) => {
    setNavigator(true, CHROME);
    const { m, tracked, displayed } = make();
    await m.displayCampaign(campaign(type));
    expect(displayed).toEqual([]);
    expect(tracked).toEqual([]);
    expect((m as any).impressionTimestamps.get(`camp-${type}`)).toBeUndefined();
  });

  it('a message is not shown to a headless User-Agent', async () => {
    setNavigator(false, AUTOMATED_UAS[0][1]);
    const { m, displayed } = make();
    await m.displayCampaign(campaign('modal'));
    expect(displayed).toEqual([]);
  });

  it('records the skip reason automated_browser', async () => {
    setNavigator(true, CHROME);
    const warnings: string[] = [];
    const m = new InAppMessagingManager('https://api.example', 'jry_sdk_test', {} as any, {} as any, {
      ...stubLogger,
      warn: (msg: string) => warnings.push(msg),
    } as any);
    (m as any).display = () => {
      throw new Error('must not display');
    };
    (m as any).checkFrequencyCap = () => true;
    await m.displayCampaign(campaign('modal'));
    expect(warnings.join('\n')).toMatch(/automated_browser \(webdriver; inApp\.showToAutomatedBrowsers shows it\)/);
  });

  it.each([
    ['Chrome', CHROME],
    ['Safari on iPhone', SAFARI_IPHONE],
  ])('a real %s browser still sees the message', async (_label, ua) => {
    setNavigator(false, ua);
    const { m, displayed } = make();
    await m.displayCampaign(campaign('modal'));
    expect(displayed).toEqual(['camp-modal']);
  });

  it('inApp.showToAutomatedBrowsers: true shows messages in the site\'s own end-to-end tests', async () => {
    setNavigator(true, CHROME);
    const { m, displayed } = make(true);
    await m.displayCampaign(campaign('modal'));
    expect(displayed).toEqual(['camp-modal']);
  });

  it('the init option is read from inApp, off by default', () => {
    expect(resolveConfig({ sdkKey: 'k' }).inApp.showToAutomatedBrowsers).toBe(false);
    expect(resolveConfig({ sdkKey: 'k', inApp: { showToAutomatedBrowsers: true } }).inApp.showToAutomatedBrowsers).toBe(true);
  });
});
