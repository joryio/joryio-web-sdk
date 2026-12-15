/**
 * Progress bar blocks in a web in-app message: the cart value swap.
 *
 * The server draws every progress bar for the person before it serves the
 * message (backend common/progress-bar/progress-bar-block.ts): the value,
 * the text, the width. A "Cart value" bar carries what the server knew and
 * when (`data-jry-pb-v`, `-cur`, `-at`). On a web page the SDK may know a
 * FRESHER cart value - one the site's own cart calls or the store's cart
 * told it a moment ago (cart-value.ts) - and then it re-draws the bar with
 * that value, with the same rules as the server (progressBarView below is
 * the backend's, line for line; the frontend's progress-bar-align.test.ts
 * runs both on the same inputs).
 *
 * Only the text, the fill width and what is shown change; the author's
 * texts are read from the block's own template spans (a language copy has
 * translated those).
 */

export type ProgressSource = 'cart' | 'attribute' | 'fixed';
export type ProgressEmptyAction = 'hide' | 'text';
export type ProgressState = 'below' | 'reached' | 'empty';
export type ProgressBarTexts = Record<ProgressState, string>;

export interface ProgressViewInput {
  source: ProgressSource;
  goal: number;
  goalCurrency: string;
  texts: ProgressBarTexts;
  empty: ProgressEmptyAction;
  value?: number | null;
  currency?: string | null;
  lang?: string | null;
}

export interface ProgressView {
  state: ProgressState;
  hidden: boolean;
  width: number;
  html: string;
}

const CURRENCY = /^[A-Z]{3}$/;
const LANG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;

const esc = (s: unknown): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const progressCurrency = (v: unknown): string => {
  const c = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return CURRENCY.test(c) ? c : '';
};

function numberFormat(lang: string, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  try {
    return new Intl.NumberFormat(lang, opts);
  } catch {
    return new Intl.NumberFormat('en', opts);
  }
}

export function progressAmount(n: number, currency: string, lang: string): string {
  const whole = Math.abs(n - Math.round(n)) < 1e-9;
  if (currency) {
    try {
      return numberFormat(lang, { style: 'currency', currency, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(n);
    } catch {
      /* an unknown currency: a plain number */
    }
  }
  return numberFormat(lang, { maximumFractionDigits: 2 }).format(n);
}

/** What the block shows for one value - the backend's progressBarView. */
export function progressBarView(input: ProgressViewInput): ProgressView {
  const lang = typeof input.lang === 'string' && LANG.test(input.lang) ? input.lang : 'en';
  const goal = input.goal > 0 ? input.goal : 100;
  const money = input.source === 'cart';
  const goalCur = money ? progressCurrency(input.goalCurrency) : '';
  const valueCur = money ? progressCurrency(input.currency) : '';
  let value = typeof input.value === 'number' && Number.isFinite(input.value) ? Math.max(0, input.value) : null;
  if (value !== null && goalCur && valueCur && goalCur !== valueCur) value = null;
  // The goal's currency when the block names one (a cart in another one has no value by now).
  const cur = goalCur || valueCur;
  const state: ProgressState = value === null ? 'empty' : value >= goal ? 'reached' : 'below';
  const ratio = value === null ? 0 : Math.min(1, value / goal);
  const width = Math.round(ratio * 1000) / 10;
  const amounts: Record<string, string> = {
    goal: progressAmount(goal, cur, lang),
    value: value === null ? '' : progressAmount(value, cur, lang),
    remaining: value === null ? '' : progressAmount(Math.max(0, goal - value), cur, lang),
    percent: value === null ? '' : numberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format(Math.floor(ratio * 100) / 100),
  };
  const template = input.texts[state] ?? '';
  let html = '';
  let last = 0;
  const re = /\{(value|goal|remaining|percent)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template))) {
    html += esc(template.slice(last, m.index)) + `<bdi>${esc(amounts[m[1]])}</bdi>`;
    last = m.index + m[0].length;
  }
  html += esc(template.slice(last));
  return { state, hidden: state === 'empty' && input.empty === 'hide', width, html };
}

/** A cart value the page knows: the amount, its currency (if known), and when it was true (ms). */
export interface PageCartValue {
  value: number;
  currency?: string;
  at: number;
}

const num = (v: string | null): number | null => {
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Every "Cart value" progress bar in a document. */
export function cartProgressBars(doc: Document | null | undefined): HTMLElement[] {
  if (!doc) return [];
  return Array.from(doc.querySelectorAll<HTMLElement>('[data-jry-progress][data-jry-pb-src="cart"]'));
}

/**
 * Re-draw one cart bar with the page's value when it is fresher than the
 * server's (or the server had none). Returns whether it changed anything.
 */
export function applyPageCart(el: HTMLElement, cart: PageCartValue | null): boolean {
  if (!cart || !Number.isFinite(cart.value)) return false;
  const serverAt = num(el.getAttribute('data-jry-pb-at'));
  const serverValue = num(el.getAttribute('data-jry-pb-v'));
  if (serverValue !== null && serverAt !== null && serverAt >= cart.at) return false;
  const texts: ProgressBarTexts = {
    below: el.getAttribute('data-jry-pb-below') ?? '',
    reached: el.getAttribute('data-jry-pb-reached') ?? '',
    empty: el.getAttribute('data-jry-pb-empty-text') ?? '',
  };
  // The template spans (a language copy translated those) win over the attributes.
  el.querySelectorAll('[data-jry-pb-t]').forEach((s) => {
    const k = s.getAttribute('data-jry-pb-t') as ProgressState;
    if (k === 'below' || k === 'reached' || k === 'empty') texts[k] = s.textContent ?? '';
  });
  const view = progressBarView({
    source: 'cart',
    goal: num(el.getAttribute('data-jry-pb-goal')) ?? 100,
    goalCurrency: el.getAttribute('data-jry-pb-goal-cur') ?? '',
    texts,
    empty: el.getAttribute('data-jry-pb-empty') === 'text' ? 'text' : 'hide',
    value: cart.value,
    currency: cart.currency ?? el.getAttribute('data-jry-pb-cur') ?? '',
    lang: el.getAttribute('data-jry-pb-lang'),
  });
  const box = el.querySelector<HTMLElement>('[data-jry-pb-box]');
  const text = el.querySelector<HTMLElement>('[data-jry-pb-text]');
  const track = el.querySelector<HTMLElement>('[data-jry-pb-track]');
  const fill = el.querySelector<HTMLElement>('[data-jry-pb-fill]');
  if (!box || !text || !track || !fill) return false;
  box.style.display = view.hidden ? 'none' : '';
  // view.html is the author's text escaped, with the amounts in <bdi> islands.
  text.innerHTML = view.html;
  text.style.display = el.getAttribute('data-jry-pb-label') !== '0' && view.html !== '' ? '' : 'none';
  track.style.display = view.state === 'empty' ? 'none' : '';
  track.setAttribute('aria-valuenow', String(Math.floor(view.width)));
  fill.style.width = `${view.width}%`;
  return true;
}

/** Apply the page's cart value to every cart bar of a document; true when any changed. */
export function applyPageCartToDocument(doc: Document | null | undefined, cart: PageCartValue | null): boolean {
  let changed = false;
  for (const el of cartProgressBars(doc)) if (applyPageCart(el, cart)) changed = true;
  return changed;
}
