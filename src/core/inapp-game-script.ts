/**
 * Game blocks (BACKLOG D586): the part of the in-app message bootstrap that
 * plays a game block (`[data-jry-game]`, rendered by the backend's
 * common/in-app-games/game-render.ts). A tap on `[data-jry-game-play]` asks
 * the bridge's `playGame(gameId, playId)` for the SERVER's draw - the
 * message never decides a prize - then writes the answer onto the document
 * root (`data-jry-game-state | -segment | -result | -prize`, the code into
 * every `[data-jry-game-code]`), which the block's own CSS animates. One
 * playId per document: a retry after an error is the same play.
 *
 * The SAME text, byte for byte, is in the Android (InAppMessageRenderer.kt)
 * and iOS (InAppWebMessageView.swift) bootstraps; the backend's SDK parity
 * suite compares the three between the markers. One line, and no `$`,
 * backslash or backtick, so it reads the same in a Kotlin raw string, a
 * Swift string and a TypeScript template.
 */
export const IN_APP_GAME_SCRIPT =
  "/*jry-game*/(function(){var R=document.documentElement,PID='';function pid(){if(!PID){var a='',c='abcdefghijklmnopqrstuvwxyz0123456789',i;try{var b=new Uint8Array(24);crypto.getRandomValues(b);for(i=0;i<b.length;i++)a+=c.charAt(b[i]%36)}catch(x){for(i=0;i<24;i++)a+=c.charAt(Math.floor(Math.random()*36))}PID='g'+a}return PID}function up(el,attr){while(el&&el.getAttribute&&!el.hasAttribute(attr))el=el.parentNode;return el&&el.getAttribute?el:null}function fail(why){var end=',sold_out,expired,not_available,not_eligible,limit_reached,'.indexOf(','+why+',')>=0;R.setAttribute('data-jry-game-state',end?'ended':'error');R.setAttribute('data-jry-game-error',why||'error');if(end){var b=document.querySelectorAll('[data-jry-game-play]');for(var k=0;k<b.length;k++){b[k].setAttribute('disabled','');b[k].setAttribute('aria-disabled','true')}}}document.addEventListener('click',function(e){var el=up(e.target,'data-jry-game-play');if(!el)return;var g=up(el,'data-jry-game');if(!g)return;e.preventDefault();var st=R.getAttribute('data-jry-game-state');if(st&&st!=='error')return;var pick=el.getAttribute('data-jry-game-pick');if(pick)R.setAttribute('data-jry-game-pick',pick);R.setAttribute('data-jry-game-state','playing');R.removeAttribute('data-jry-game-error');var ms=parseInt(g.getAttribute('data-jry-game-ms'),10)||0;var b=window.joryioBridge,p=null;try{p=b&&typeof b.playGame==='function'?b.playGame(g.getAttribute('data-jry-game'),pid()):null}catch(x){}if(!p||typeof p.then!=='function'){fail('unavailable');return}p.then(function(r){if(!r||!r.ok){fail(r&&r.reason);return}R.setAttribute('data-jry-game-segment',String(r.segment));R.setAttribute('data-jry-game-result',r.win?'win':'lose');if(r.prizeId)R.setAttribute('data-jry-game-prize',String(r.prizeId));var l=document.querySelectorAll('[data-jry-game-code]');for(var i=0;i<l.length;i++)l[i].textContent=r.code||'';setTimeout(function(){R.setAttribute('data-jry-game-state','done')},ms)},function(){fail('network')})},true)})();/*/jry-game*/";
