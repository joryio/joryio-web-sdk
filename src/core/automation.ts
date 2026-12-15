/**
 * Is this page being driven by a machine rather than read by a person?
 *
 * Used for ONE decision: in-app messages (every one is an overlay - modal,
 * banner, slide-up, full screen, custom, all drawn `position: fixed` over
 * the page) are not shown to automated browsers (2026-12-13).
 * A popup blocks an AI agent or a test script mid-task, covers the page a
 * crawler is rendering, and its impressions and dismissals are not a
 * person's. Inline content - placements, page edits, content cards - is
 * drawn inside the page and is unaffected.
 *
 * Conservative on purpose: a person must never lose a message on a guess,
 * so only signals a real browser in a person's hands does not send count.
 *
 *  1. `navigator.webdriver === true`. The W3C WebDriver spec sets it while a
 *     browser is under automation: Selenium, Playwright, Puppeteer, Cypress'
 *     Chrome launcher and headless Chrome via ChromeDriver all set it. This
 *     is the signal the server cannot see - an automated Chrome sends an
 *     ordinary Chrome User-Agent.
 *  2. A User-Agent token only automation sends: headless and automation
 *     builds (HeadlessChrome, PhantomJS ...), crawlers that run scripts
 *     (Googlebot and friends, `...bot/<version>`), and the AI assistants'
 *     fetchers and hosted browsers - the same tokens as the backend's
 *     ai-assistant.util AI_ASSISTANTS (pinned by
 *     backend src/modules/tracking/sdk-automated-browser-parity.spec.ts).
 *     The server already returns no in-app messages to a User-Agent its bot
 *     list matches (BotDetectionService.detectSdkBot); this is the same
 *     answer on the device, for messages it already holds.
 *
 * Always on; only the init option `inApp.showToAutomatedBrowsers` turns it
 * off (a per-workspace switch is BACKLOG D769).
 *
 * Not used, because a person's browser can show them: no plugins, no
 * languages, a small window, a missing `chrome` object, an extension that
 * drives the page for its user.
 */
export const AUTOMATION_UA =
  /headless|phantomjs|slimerjs|htmlunit|selenium|webdriver|puppeteer|playwright|lighthouse|bot\/|spider|crawler|facebookexternalhit|chatgpt-user|oai-searchbot|claude-(user|searchbot|agent|web)|perplexity|google-(agent|gemininotebook|notebooklm)|meta-(externalfetcher|webindexer)|mistralai-|duckassistbot|amzn-user/i;

/** Which signal says this browser is automated (`webdriver` / `user_agent`), else null. */
export function automatedBrowserSignal(nav: { webdriver?: boolean; userAgent?: string } | undefined = typeof navigator !== 'undefined' ? navigator : undefined): 'webdriver' | 'user_agent' | null {
  if (!nav) return null;
  try {
    if (nav.webdriver === true) return 'webdriver';
    if (AUTOMATION_UA.test(nav.userAgent || '')) return 'user_agent';
  } catch {
    // A getter a page or extension replaced may throw - that is not evidence.
  }
  return null;
}
