/**
 * @jest-environment jsdom
 */
import { applyPageCart, applyPageCartToDocument, progressBarView } from './progress-bar';
import { pageCart } from './cart-value';

/**
 * "Cart value" progress bars on a web page: the server drew the bar for the
 * person; the SDK re-draws it only with a FRESHER cart value the page knows
 * (a cart event the page tracked or recorded - the store plugins mirror
 * theirs as recorded events).
 */

/** A cart bar as the server serves it (backend progress-bar-block.ts resolveProgressBarBlocks). */
function serverBar(p: { v?: number; cur?: string; at?: number; empty?: 'hide' | 'text'; lang?: string } = {}): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML =
    `<div data-jr-type="progress-bar" data-jry-progress="pb_1" data-jry-pb-src="cart" data-jry-pb-goal="200" data-jry-pb-goal-cur="ILS"` +
    ` data-jry-pb-below="{remaining} away from free shipping" data-jry-pb-reached="You've got free shipping!" data-jry-pb-empty="${p.empty ?? 'text'}"` +
    ` data-jry-pb-empty-text="Free shipping on orders over {goal}" data-jry-pb-label="1"` +
    (p.v !== undefined ? ` data-jry-pb-v="${p.v}"` : '') +
    (p.cur ? ` data-jry-pb-cur="${p.cur}"` : '') +
    (p.at !== undefined ? ` data-jry-pb-at="${p.at}"` : '') +
    ` data-jry-pb-lang="${p.lang ?? 'en'}">` +
    `<div data-jry-pb-box style="padding:8px 0"><div data-jry-pb-tpl style="display:none"><span data-jry-pb-t="below">{remaining} away from free shipping</span><span data-jry-pb-t="reached">You've got free shipping!</span><span data-jry-pb-t="empty">Free shipping on orders over {goal}</span></div>` +
    `<div data-jry-pb-text style="">server text</div><div data-jry-pb-track role="progressbar" style=""><div data-jry-pb-fill style="height:100%;width:10%"></div></div></div></div>`;
  document.body.appendChild(host);
  return host.firstElementChild as HTMLElement;
}
const text = (el: HTMLElement) => el.querySelector('[data-jry-pb-text]')!.textContent;
const width = (el: HTMLElement) => (el.querySelector('[data-jry-pb-fill]') as HTMLElement).style.width;

afterEach(() => {
  document.body.innerHTML = '';
  pageCart.reset();
});

describe('freshest value: page vs server', () => {
  it('a page value newer than the server value wins', () => {
    const el = serverBar({ v: 100, cur: 'ILS', at: 1000 });
    expect(applyPageCart(el, { value: 170, currency: 'ILS', at: 2000 })).toBe(true);
    expect(text(el)).toBe('₪30 away from free shipping');
    expect(width(el)).toBe('85%');
  });

  it('an older page value leaves the server drawing alone', () => {
    const el = serverBar({ v: 100, cur: 'ILS', at: 3000 });
    expect(applyPageCart(el, { value: 170, currency: 'ILS', at: 2000 })).toBe(false);
    expect(text(el)).toBe('server text');
  });

  it('the server had no value (anonymous): the page value is used', () => {
    const el = serverBar({ empty: 'hide' });
    (el.querySelector('[data-jry-pb-box]') as HTMLElement).style.display = 'none';
    applyPageCart(el, { value: 250, at: 1 });
    expect(text(el)).toBe("You've got free shipping!");
    expect((el.querySelector('[data-jry-pb-box]') as HTMLElement).style.display).toBe('');
  });

  it('a page value in another currency than the goal shows the empty state, never a wrong number', () => {
    const el = serverBar({ v: 100, cur: 'ILS', at: 1 });
    applyPageCart(el, { value: 170, currency: 'EUR', at: 5 });
    expect(text(el)).toBe('Free shipping on orders over ₪200');
    expect((el.querySelector('[data-jry-pb-track]') as HTMLElement).style.display).toBe('none');
  });

  it('the translated template spans are the texts used', () => {
    const el = serverBar({ v: 100, cur: 'ILS', at: 1, lang: 'he' });
    el.querySelector('[data-jry-pb-t="below"]')!.textContent = 'עוד {remaining} למשלוח חינם';
    applyPageCart(el, { value: 160, at: 5 });
    expect(text(el)).toMatch(/^עוד .*₪.* למשלוח חינם$/);
  });

  it('only cart bars are touched; the SDK cart calls feed the page value', () => {
    const el = serverBar({ v: 10, cur: 'ILS', at: 1 });
    el.setAttribute('data-jry-pb-src', 'attribute');
    pageCart.record(150, 'ILS');
    expect(applyPageCartToDocument(document, pageCart.get())).toBe(false);
    el.setAttribute('data-jry-pb-src', 'cart');
    expect(applyPageCartToDocument(document, pageCart.get())).toBe(true);
    expect(text(el)).toBe('₪50 away from free shipping');
  });

  it('the view escapes the author text', () => {
    expect(progressBarView({ source: 'fixed', goal: 10, goalCurrency: '', texts: { below: '<img src=x>{value}', reached: '', empty: '' }, empty: 'hide', value: 2 }).html).toBe('&lt;img src=x&gt;<bdi>2</bdi>');
  });
});

describe('page cart value', () => {
  it('keeps the newest value and tells subscribers', () => {
    const seen: number[] = [];
    pageCart.subscribe((c) => seen.push(c.value));
    pageCart.record(10, 'usd', 100);
    pageCart.record(5, 'USD', 50); // older: ignored
    pageCart.record('20', undefined, 200);
    pageCart.record(NaN);
    expect(seen).toEqual([10, 20]);
    expect(pageCart.get()).toEqual({ value: 20, at: 200 });
  });
});
