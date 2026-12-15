/**
 * Countdown blocks (BACKLOG D613): the part of the in-app message bootstrap
 * that runs a countdown block (`[data-jry-countdown]`, written by the
 * editor - backend common/countdown/countdown-block.ts is its markup). Every
 * second it writes the time left into the block's number boxes and shows the
 * block (it is hidden until then, so a renderer without this script shows
 * the message without it, never frozen digits). When the time is up it
 * hides the block, shows its "ended" text, or closes the message
 * (`joryioBridge.closeMessage`; a landing page hides the block's section).
 *
 * The end is a fixed instant (`data-jry-cd-end`, UTC) or evergreen
 * (`data-jry-cd-for` seconds after the person first saw the block). The
 * first-seen time is kept on the device: the bridge's `countdownSeen(key,
 * now)` where the SDK offers one (Android and iOS keep it in the app's own
 * storage, since their message documents have no storage of their own), else
 * the document's localStorage (`jry-cd:<block id>` - on the web, the site's
 * own storage, as the message frame is same-origin), else memory for this
 * showing only.
 *
 * The SAME text, byte for byte, is in the Android (InAppMessageRenderer.kt)
 * and iOS (InAppWebMessageView.swift) bootstraps, the dashboard preview
 * runtime (frontend public/inapp-preview.js) and published landing pages
 * (backend common/countdown/countdown-script.ts); the backend's SDK parity
 * suite compares them between the markers. One line, and no `$`,
 * backslash, backtick or double quote, so it reads the same in a Kotlin raw
 * string, a Swift string and a TypeScript string.
 */
export const IN_APP_COUNTDOWN_SCRIPT =
  "/*jry-countdown*/(function(){var M={},T=null;function seen(k,n){var b=window.joryioBridge,v;try{if(b&&typeof b.countdownSeen==='function'){v=Number(b.countdownSeen(k,n));if(v>0)return v}}catch(x){}try{var s=window.localStorage,i='jry-cd:'+k;v=Number(s.getItem(i));if(v>0)return v;s.setItem(i,String(n));return n}catch(x){}if(!M[k])M[k]=n;return M[k]}function q(e,s){return e.querySelector(s)}function show(e,on){if(e)e.style.display=on?'':'none'}function p2(n){return n<10?'0'+n:String(n)}function endOf(el,now){var e=Date.parse(el.getAttribute('data-jry-cd-end')||'');if(e===e)return e;if(el.hasAttribute('data-jry-cd-end'))return NaN;var d=parseInt(el.getAttribute('data-jry-cd-for'),10);return d>0?seen(el.getAttribute('data-jry-countdown')||'cd',now)+d*1000:NaN}function over(el){el.setAttribute('data-jry-cd-state','ended');var a=el.getAttribute('data-jry-cd-ended'),d=q(el,'[data-jry-cd-done]');show(q(el,'[data-jry-cd-live]'),false);if(a==='text'&&d){show(d,true);return}el.style.display='none';if(a!=='close')return;var b=window.joryioBridge,s=el.closest?el.closest('section'):null;if(b&&typeof b.closeMessage==='function'){try{b.closeMessage()}catch(x){}}else if(s)s.style.display='none'}function draw(el,now){if(el.__jryEnd===undefined)el.__jryEnd=endOf(el,now);var E=el.__jryEnd;if(E!==E)return false;var r=Math.floor((E-now)/1000);if(r<=0){over(el);return false}var u=el.querySelectorAll('[data-jry-cd-unit]'),has={},val={},S={d:86400,h:3600,m:60,s:1},o='dhms',i,k;for(i=0;i<u.length;i++)has[u[i].getAttribute('data-jry-cd-unit')]=1;for(i=0;i<4;i++){k=o.charAt(i);if(has[k]){val[k]=Math.floor(r/S[k]);r-=val[k]*S[k]}}for(i=0;i<u.length;i++){var v=q(u[i],'[data-jry-cd-v]'),t=v&&(q(v,'bdi')||v);if(t)t.textContent=p2(val[u[i].getAttribute('data-jry-cd-unit')]||0)}if(el.getAttribute('data-jry-cd-state')!=='live'){el.setAttribute('data-jry-cd-state','live');show(q(el,'[data-jry-cd-live]'),true)}return true}function tick(){var l=document.querySelectorAll('[data-jry-countdown]'),now=Date.now(),any=false;for(var i=0;i<l.length;i++){if(l[i].getAttribute('data-jry-cd-state')!=='ended'&&draw(l[i],now))any=true}if(!any&&T){clearInterval(T);T=null}return any}function go(){if(tick()&&!T)T=setInterval(tick,1000)}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go()})();/*/jry-countdown*/";
