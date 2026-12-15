/**
 * SDK Configuration Types and Defaults
 */

export const SDK_VERSION = '1.5.0-beta.4'; // keep in sync with package.json (sdk-version-parity.spec.ts pins it)

/**
 * Sent on EVERY request to the API, so the dashboard can show which SDK
 * version each app runs and when a newer one is out (D427). Same wire names
 * on all five SDKs: `X-Joryio-SDK` is the platform (the header the backend's
 * SDK-key guard and bot detection already read), `X-Joryio-SDK-Version` this
 * build's version. The web SDK has no bridge, so it never sends
 * `X-Joryio-SDK-Wrapper`. The public SDK routes allow these in CORS.
 */
export const SDK_PLATFORM_HEADER = 'X-Joryio-SDK';
export const SDK_VERSION_HEADER = 'X-Joryio-SDK-Version';
export const SDK_PLATFORM = 'web';

export function sdkIdentityHeaders(): Record<string, string> {
  return { [SDK_PLATFORM_HEADER]: SDK_PLATFORM, [SDK_VERSION_HEADER]: SDK_VERSION };
}
export const DEFAULT_API_ENDPOINT = 'https://api-eu1.joryio.com/api';

/**
 * The API base every request is built on (`<base>/v1/track/batch`).
 *
 * Accepts what customers actually write: a bare host ("api-eu1.joryio.com"),
 * a host with scheme, or the full base with "/api". The backend mounts the
 * SDK routes under its global "api" prefix, so a base with NO path gets
 * "/api" appended - the bare-host form used to produce
 * `https://api-eu1.joryio.com/v1/track/batch`, a 404 on production, and the
 * built-in default was that very form (SDK audit, 2026-09-26). The same rule
 * lives in the iOS and Android SDKs; keep the three identical.
 */
export function normalizeApiEndpoint(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_API_ENDPOINT;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const noSlash = withScheme.replace(/\/+$/, '');
  try {
    const url = new URL(noSlash);
    if (url.pathname === '' || url.pathname === '/') return `${noSlash}/api`;
  } catch {
    // Not a parseable URL: hand it back untouched and let the request fail loudly.
  }
  return noSlash;
}
export const DEFAULT_BATCH_SIZE = 50;
export const DEFAULT_FLUSH_INTERVAL = 5000; // 5 seconds
/**
 * The shortest `batchFlushInterval` honoured. A smaller value (a typo such as
 * `batchFlushInterval: 5` meaning seconds) would poll the API every few
 * milliseconds; it is raised to this instead (contract item 35).
 */
export const MIN_FLUSH_INTERVAL = 1000;
export const DEFAULT_MAX_QUEUE_SIZE = 1000;
export const DEFAULT_MAX_RETRIES = 3;
export const DEFAULT_RETRY_BACKOFF_MS = 1000;
export const DEFAULT_REQUEST_TIMEOUT = 10000; // 10 seconds
/** In-app periodic re-sync is off unless `inApp.syncInterval` is set; when set, never faster than this. */
export const MIN_INAPP_SYNC_INTERVAL = 30000; // 30 seconds
export const DEFAULT_SESSION_TIMEOUT = 30 * 60 * 1000; // 30 minutes

export interface InAppDisplayOptions {
  /** Where a `custom`-type message sits (other types have their own placement). Default `'center'`. */
  defaultPosition?: 'top' | 'center' | 'bottom';
  /** How messages enter. Default `'fade'`; skipped under `prefers-reduced-motion`. */
  defaultAnimation?: 'fade' | 'slide' | 'none';
  /** Colour of the dim layer behind modal and full-screen messages. Default `'rgba(0, 0, 0, 0.5)'`. */
  backdropColor?: string;
  /**
   * Colour of the ✕ on a native (App style) message. Default: the message's
   * own text colour. An HTML message (Drag & drop or HTML) has no SDK ✕ - its
   * close control is part of its design - so this does not apply to it.
   */
  closeButtonColor?: string;
  /**
   * @deprecated Accepted and ignored since 1.5.0-beta.3. The SDK adds no close
   * button to HTML in-app messages any more (as on iOS and Android): their
   * close control is part of the design - the Close Button block, or a button
   * with `data-joryio-action="closeMessage"`. Logs a warning in debug mode.
   */
  closeButton?: boolean;
  /** Stacking order of messages (the backdrop sits one below). Default `999999`. */
  zIndex?: number;
}

export interface InAppOptions {
  // Enable/disable in-app messaging
  enabled?: boolean;

  /**
   * When the SDK asks the server which campaigns this visitor may see.
   *
   * - `differential-sync` (default): on init, on identify()/reset(), on a new
   *   session, when a watched attribute changes, and every `syncInterval` ms
   *   if that is set.
   * - `session-start-only`: on init, on identify()/reset() and on a new
   *   session only - no attribute-change or periodic re-sync.
   */
  evaluationMode?: 'differential-sync' | 'session-start-only';

  /**
   * Periodic re-sync in `differential-sync` mode, in milliseconds. Off (0) by
   * default; any value below 30000 is raised to 30000. Paused while the tab is
   * hidden.
   */
  syncInterval?: number;

  // Display customization
  displayOptions?: InAppDisplayOptions;

  /**
   * Allow HTML in-app messages. OFF by default.
   *
   * What actually happens, because the name alone cannot carry it:
   *
   * - The server keeps the authored HTML as written (only `<base>` and
   *   `<meta http-equiv="refresh">` are removed), so `<script>` and `on*`
   *   handlers reach the browser - and do NOT run: the frame carries a fresh
   *   nonce Content-Security-Policy per message, and only the SDK's bootstrap
   *   has the nonce. Buttons and forms work through that bootstrap
   *   (`data-joryio-action`, `data-jry-form`), not through author script.
   * - The message is rendered in an iframe with `allow-scripts
   *   allow-same-origin`, because the bootstrap runs there (height
   *   reporting, click logging, the host bridge). That frame therefore CAN
   *   execute script, at your page's origin.
   * - So the residual risk is a gap in the CSP (a browser that does not
   *   enforce it): author script would then run with your origin's
   *   privileges. That is why this is opt-in and why the name keeps `Js` -
   *   `allowHtmlInAppMessages` alone would read like a formatting preference.
   *
   * Leaving it off does not disable in-app messaging: NATIVE messages still
   * display, because they are data rendered into DOM text nodes with no
   * interpreter involved. Only HTML campaigns are skipped - and they are
   * skipped without consuming their frequency cap or reporting an impression.
   */
  allowHtmlJsInAppMessages?: boolean;

  /**
   * Run the author's own code in an in-app message the server marked as
   * custom code (BACKLOG D590). Off by default, and effective only together
   * with `allowHtmlJsInAppMessages` and the workspace setting "Allow custom
   * code in in-app messages". Such a message renders in a CROSS-ORIGIN frame
   * (sandbox without allow-same-origin): its scripts run, it may use the
   * network (https) and embed any https frame, and it reaches the SDK only
   * through the same bridge - it cannot read this page, its cookies or its
   * storage. Every other message keeps the nonce CSP (no author script).
   */
  allowCustomScriptsInAppMessages?: boolean;

  /**
   * Show in-app messages to automated browsers too. Off by default: a
   * browser under automation (`navigator.webdriver`, a headless build), a
   * crawler or an AI assistant's browser gets no in-app message - every one
   * is an overlay that would block it, and its impressions would not be a
   * person's. Set it in your own end-to-end tests (Playwright, Selenium,
   * Puppeteer, Cypress) to see messages there. Placements, page edits and
   * content cards are shown to automated browsers either way.
   */
  showToAutomatedBrowsers?: boolean;

  /**
   * Fill every `<div data-joryio-placement="key">` on the page (and those added
   * later) with its placement. On by default; off = only insertPlacement()
   * draws. Placements work whether or not overlays (`enabled`) are on.
   */
  autoMountPlacements?: boolean;

  // Callback hooks
  onMessageDisplay?: (message: any) => void;
  onMessageClick?: (message: any, action: string) => void;
  /** `action`: how it was dismissed (`close_button`, `backdrop`, `dismiss`, ...). */
  onMessageDismiss?: (message: any, action: string) => void;
}

export interface InitConfig {
  // Required
  sdkKey: string;

  /**
   * Page context for targeting (D444 Phase 4): what the SDK may report about
   * the page besides its URL (origin + path, never the query string). Nothing
   * is read that is not listed here. Set the page's own variables with
   * `setPageVariables()`.
   */
  pageContext?: {
    /** Global variables to report, by name (`pageType`, `shop.page.type`). */
    pageVariables?: string[];
    /** dataLayer keys to report (`pageType`, `ecommerce.value`): the latest pushed value of each. */
    dataLayerVariables?: string[];
    /** The dataLayer array's global name. Default `dataLayer`. */
    dataLayerName?: string;
  };

  /**
   * Page edits on this site (D444 Phase 4). Default on: the SDK applies the
   * page edits Joryio sends and opens the point-and-click editor when the
   * dashboard asks. `false`: it never applies a page edit, never holds an
   * element back and never loads the editor - whatever the server says.
   * (Workspace-wide: Settings -> Placements -> Allow page edits on this website.)
   */
  pageEdits?: boolean;

  /**
   * Where the point-and-click editor's file is loaded from. Default: the
   * folder `joryio.min.js` itself was loaded from (a beta at
   * `sdk.joryio.com/web/1.4.0-beta.4/`, the npm package's `dist/` on a CDN),
   * then the SDK host (`https://sdk.joryio.com/web/<version>/joryio-editor.min.js`,
   * then `/web/<major>/`). Set it only when you host the SDK files yourself.
   */
  editorScriptUrl?: string;

  /**
   * Where the default card feed's file (`mountCardFeed`) is loaded from.
   * Default: the folder `joryio.min.js` itself was loaded from, then the SDK
   * host (`https://sdk.joryio.com/web/<version>/joryio-cards-ui.min.js`, then
   * `/web/<major>/`), the first time the page mounts a feed. Set it only when
   * you host the SDK files yourself.
   */
  cardsUiScriptUrl?: string;

  // API Configuration
  apiEndpoint?: string;

  // User Identification
  userId?: string;
  anonymousId?: string;

  // Batching & Performance
  batchSize?: number;
  batchFlushInterval?: number;
  sendImmediately?: boolean;
  maxQueueSize?: number;

  // Session Management
  sessionTimeout?: number; // Session timeout in milliseconds (default: 30 minutes)
  trackSessionStart?: boolean; // Automatically track "Session Start" event on new sessions (default: true)
  trackPageViews?: boolean; // Automatically track "Page Viewed" on page load (default: false)

  // UTM Tracking
  captureUTM?: boolean; // Automatically capture UTM parameters from URL (default: true)
  resetSessionOnNewCampaign?: boolean; // Start new session when campaign changes (default: false)
  trackPageProperties?: boolean; // Include referrer and landing page in events (default: true)
  trackDeviceProperties?: boolean; // Include device info in events (default: true)

  // In-App Messaging
  inApp?: InAppOptions;

  /**
   * Does this site use Joryio web push? Decides whether the SDK reports the
   * `push_permission` profile attribute on page load.
   *
   * - `true`: reported on page load (only when it changed since the server
   *   last acknowledged it), so a segment can find visitors who have not
   *   been asked yet (`not_determined`).
   * - unset (default): reported only once this browser has used Joryio web
   *   push - `push.subscribe()` was called or `push.prepare()` succeeded,
   *   here or on an earlier page view, or the browser was registered for
   *   push by an earlier SDK version.
   * - `false`: never reported on page load. A `push.subscribe()` call (or a
   *   successful `push.prepare()`) on the page still reports its outcome.
   *
   * A site that does not use web push sends nothing about it: the attribute
   * used to be written for every new visitor, one request each and, for an
   * anonymous visitor the SDK sends nothing else for, a profile of its own.
   */
  webPush?: boolean;

  // Storage
  persistQueue?: boolean;

  // Network & Retry
  maxRetries?: number;
  retryBackoffMs?: number;
  requestTimeout?: number;

  // Privacy & GDPR
  respectDoNotTrack?: boolean;
  /**
   * `true` opts this visitor out (persisted, exactly like `optOut()`).
   * `false` or absent leaves a stored opt-out in place - only `optIn()` lifts it.
   */
  optOut?: boolean;
  /**
   * The consent banner's answer. Leave it UNSET when your site has no banner:
   * with nothing stored the SDK then behaves as `granted`, and a `denied`
   * stored by an earlier `updateConsent('denied')` stays in force.
   *
   * - `granted`: an explicit grant - lifts a stored `denied`.
   * - `denied`: stored, and in force on later page views until a grant.
   * - `pending`: this page view only, and never overrides a stored `denied`.
   */
  trackingConsent?: 'granted' | 'denied' | 'pending';

  // SDK Authentication (optional, JWT-based).
  // When enabled the host app supplies a customer-minted JWT which the SDK
  // attaches as `X-Joryio-Auth` to every ingest request and refreshes on a
  // 401 `sdk_authentication_error`. Opt-in — when disabled behaviour is unchanged.
  enableSdkAuthentication?: boolean;
  sdkAuthenticationToken?: string;

  /**
   * Storefront identity token (store plugins, D383): a token JORYIO minted
   * for a signed-in store customer's browser, bound to one anonymous id (its
   * `vid`). Attached as `X-Joryio-Auth` to ANONYMOUS requests only, and only
   * while that anonymous id is this SDK's. Independent of
   * `enableSdkAuthentication`. Not for sites with their own backend: those
   * use SDK authentication.
   */
  storefrontIdentityToken?: string;
  /**
   * Called for a fresh storefront identity token when the one held is about
   * to expire or the API refused it as expired. Resolve the new token, or
   * null for none.
   */
  storefrontIdentityTokenProvider?: () => string | null | undefined | Promise<string | null | undefined>;

  // Debugging
  /** Log everything (`logLevel: 'debug'`) - unless `logLevel` is set too, which then wins. */
  enableDebug?: boolean;
  /**
   * Console logging threshold. Nothing is logged unless this or `enableDebug`
   * is set.
   */
  logLevel?: 'error' | 'warn' | 'info' | 'debug';

  // Plugins (web only)
  plugins?: Array<Plugin>;
}

export interface ResolvedConfig extends Required<Omit<InitConfig, 'userId' | 'plugins' | 'inApp' | 'pageContext' | 'sdkAuthenticationToken' | 'trackingConsent' | 'webPush' | 'storefrontIdentityToken' | 'storefrontIdentityTokenProvider' | 'editorScriptUrl' | 'cardsUiScriptUrl'>> {
  userId?: string;
  /** Undefined = the SDK host (see InitConfig.editorScriptUrl). */
  editorScriptUrl?: string;
  /** Undefined = the SDK host (see InitConfig.cardsUiScriptUrl). */
  cardsUiScriptUrl?: string;
  /** Undefined = not set by the app (see InitConfig.webPush). */
  webPush?: boolean;
  /** Undefined = not set by the app (see InitConfig.trackingConsent). */
  trackingConsent?: 'granted' | 'denied' | 'pending';
  plugins: Array<Plugin>;
  inApp: Required<InAppOptions>;
  pageContext: { pageVariables: string[]; dataLayerVariables: string[]; dataLayerName: string };
  // Optional — absent until the host app supplies a token.
  sdkAuthenticationToken?: string;
  storefrontIdentityToken?: string;
  storefrontIdentityTokenProvider?: InitConfig['storefrontIdentityTokenProvider'];
  /** Whether the logger prints at all: `enableDebug` or an explicit `logLevel`. */
  loggingEnabled: boolean;
}

export interface Plugin {
  name: string;
  version: string;
  load(sdk: any): void | Promise<void>;
  unload(): void | Promise<void>;
  beforeTrack?(event: any): any | null;
  afterTrack?(event: any): void;
}

export interface TrackOptions {
  timestamp?: Date | number;
  sessionId?: string;
  sendImmediately?: boolean;
}

export interface PageProperties {
  path?: string;
  title?: string;
  url?: string;
  referrer?: string;
  search?: string;
  [key: string]: any;
}

export interface EventProperties {
  [key: string]: string | number | boolean | Date | null | undefined;
}

export interface UserTraits {
  email?: string;
  firstName?: string;
  lastName?: string;
  name?: string;
  phone?: string;
  [key: string]: any;
}

/**
 * Keys that belong inside a nested group, listed so a misplaced one can be
 * NAMED rather than ignored.
 *
 * A config key in the wrong place is the worst kind of SDK bug: everything
 * initialises, no error is thrown, and the feature simply never happens. This
 * cost a real integration - `allowHtmlJsInAppMessages: true` was set at the top
 * level on a live site, silently dropped, and every HTML in-app campaign there
 * displayed to nobody. It was only caught because the SDK started reporting its
 * capabilities and the report said `content.native` alone.
 *
 * Warn, never guess. Silently promoting the key into `inApp` would be worse: it
 * would make the working config and the broken one indistinguishable, so the
 * snippet stays wrong everywhere it was copied to.
 */
const NESTED_CONFIG_KEYS: Record<string, string> = {
  allowHtmlJsInAppMessages: 'inApp',
  allowCustomScriptsInAppMessages: 'inApp',
  showToAutomatedBrowsers: 'inApp',
  evaluationMode: 'inApp',
  syncInterval: 'inApp',
  displayOptions: 'inApp',
};

function warnAboutMisplacedKeys(config: InitConfig): void {
  const raw = config as unknown as Record<string, unknown>;
  for (const [key, group] of Object.entries(NESTED_CONFIG_KEYS)) {
    if (raw[key] === undefined) continue;
    // eslint-disable-next-line no-console
    console.warn(
      `[Joryio] \`${key}\` must be nested under \`${group}\`, not passed at the ` +
        `top level - as written it is IGNORED. Use: ` +
        `{ ${group}: { ${key}: ${JSON.stringify(raw[key])} } }`,
    );
  }
  // Removed in 1.3.0 because it never did anything; said out loud rather than
  // left to look like it works.
  if (raw.disablePlugins !== undefined) {
    // eslint-disable-next-line no-console
    console.warn(
      '[Joryio] `disablePlugins` was removed in 1.3.0 and is ignored - leave a plugin out of `plugins` instead.',
    );
  }
}

export function resolveConfig(config: InitConfig): ResolvedConfig {
  warnAboutMisplacedKeys(config);

  // Resolve in-app options with defaults
  const inAppOptions: Required<InAppOptions> = {
    enabled: config.inApp?.enabled !== false,
    // Defaults to differential-sync, not the removed `client-side`.
    //
    // The old default meant any integration that did not set this explicitly
    // got the one mode that could not personalise - and, after the SDK Liquid
    // engines were dropped, rendered nothing at all.
    evaluationMode:
      config.inApp?.evaluationMode === 'session-start-only' ? 'session-start-only' : 'differential-sync',
    // 0 = no periodic re-sync. A positive value is clamped to the minimum so a
    // typo (`syncInterval: 60` meaning seconds) cannot poll the API every 60 ms.
    syncInterval:
      config.inApp?.syncInterval && config.inApp.syncInterval > 0
        ? Math.max(MIN_INAPP_SYNC_INTERVAL, config.inApp.syncInterval)
        : 0,
    displayOptions: {
      defaultPosition: config.inApp?.displayOptions?.defaultPosition || 'center',
      defaultAnimation: config.inApp?.displayOptions?.defaultAnimation || 'fade',
      backdropColor: config.inApp?.displayOptions?.backdropColor || 'rgba(0, 0, 0, 0.5)',
      // Unset = the close button takes the message's own text colour.
      closeButtonColor: config.inApp?.displayOptions?.closeButtonColor || undefined,
      zIndex: config.inApp?.displayOptions?.zIndex || 999999,
    },
    allowHtmlJsInAppMessages: config.inApp?.allowHtmlJsInAppMessages === true,
    allowCustomScriptsInAppMessages: config.inApp?.allowCustomScriptsInAppMessages === true,
    showToAutomatedBrowsers: config.inApp?.showToAutomatedBrowsers === true,
    autoMountPlacements: config.inApp?.autoMountPlacements !== false,
    onMessageDisplay: config.inApp?.onMessageDisplay || (() => {}),
    onMessageClick: config.inApp?.onMessageClick || (() => {}),
    onMessageDismiss: config.inApp?.onMessageDismiss || (() => {}),
  };

  return {
    sdkKey: config.sdkKey,
    apiEndpoint: normalizeApiEndpoint(config.apiEndpoint),
    userId: config.userId,
    anonymousId: config.anonymousId || '',
    batchSize: config.batchSize || DEFAULT_BATCH_SIZE,
    batchFlushInterval:
      typeof config.batchFlushInterval === 'number' && config.batchFlushInterval > 0
        ? Math.max(MIN_FLUSH_INTERVAL, config.batchFlushInterval)
        : DEFAULT_FLUSH_INTERVAL,
    sendImmediately: config.sendImmediately || false,
    maxQueueSize: config.maxQueueSize || DEFAULT_MAX_QUEUE_SIZE,
    sessionTimeout: config.sessionTimeout || DEFAULT_SESSION_TIMEOUT,
    trackSessionStart: config.trackSessionStart !== false,
    trackPageViews: config.trackPageViews === true,
    captureUTM: config.captureUTM !== false,
    resetSessionOnNewCampaign: config.resetSessionOnNewCampaign || false,
    trackPageProperties: config.trackPageProperties !== false,
    trackDeviceProperties: config.trackDeviceProperties !== false,
    inApp: inAppOptions,
    pageContext: {
      pageVariables: Array.isArray(config.pageContext?.pageVariables) ? config.pageContext!.pageVariables.filter((v) => typeof v === 'string') : [],
      dataLayerVariables: Array.isArray(config.pageContext?.dataLayerVariables)
        ? config.pageContext!.dataLayerVariables.filter((v) => typeof v === 'string')
        : [],
      dataLayerName:
        typeof config.pageContext?.dataLayerName === 'string' && /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(config.pageContext.dataLayerName)
          ? config.pageContext.dataLayerName
          : 'dataLayer',
    },
    pageEdits: config.pageEdits !== false,
    editorScriptUrl: typeof config.editorScriptUrl === 'string' && /^https:\/\//i.test(config.editorScriptUrl) ? config.editorScriptUrl : undefined,
    cardsUiScriptUrl: typeof config.cardsUiScriptUrl === 'string' && /^https:\/\//i.test(config.cardsUiScriptUrl) ? config.cardsUiScriptUrl : undefined,
    // Tri-state on purpose: unset ("decide from this browser") is not `false`.
    webPush: config.webPush === true ? true : config.webPush === false ? false : undefined,
    persistQueue: config.persistQueue !== false,
    // 0 is a real value ("no immediate retries"), so not `||`.
    maxRetries:
      typeof config.maxRetries === 'number' && config.maxRetries >= 0 ? Math.floor(config.maxRetries) : DEFAULT_MAX_RETRIES,
    retryBackoffMs: config.retryBackoffMs || DEFAULT_RETRY_BACKOFF_MS,
    requestTimeout:
      config.requestTimeout && config.requestTimeout > 0 ? config.requestTimeout : DEFAULT_REQUEST_TIMEOUT,
    respectDoNotTrack: config.respectDoNotTrack !== false,
    optOut: config.optOut === true,
    // NOT defaulted to 'granted': "unset" must stay distinguishable from an
    // explicit grant, because only an explicit grant lifts a stored denial.
    trackingConsent:
      config.trackingConsent === 'granted' || config.trackingConsent === 'denied' || config.trackingConsent === 'pending'
        ? config.trackingConsent
        : undefined,
    enableSdkAuthentication: config.enableSdkAuthentication === true,
    sdkAuthenticationToken: config.sdkAuthenticationToken,
    storefrontIdentityToken: typeof config.storefrontIdentityToken === 'string' && config.storefrontIdentityToken ? config.storefrontIdentityToken : undefined,
    storefrontIdentityTokenProvider:
      typeof config.storefrontIdentityTokenProvider === 'function' ? config.storefrontIdentityTokenProvider : undefined,
    enableDebug: config.enableDebug || false,
    // `enableDebug: true` alone means debug; an explicit `logLevel` wins (rule 58).
    logLevel: config.logLevel || (config.enableDebug ? 'debug' : 'error'),
    loggingEnabled: config.enableDebug === true || !!config.logLevel,
    plugins: config.plugins || [],
  };
}
