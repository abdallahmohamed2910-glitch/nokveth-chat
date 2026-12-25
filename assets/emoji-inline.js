/* Nokveth - emoji inside a message.
 *
 * A message animates every emoji the site has artwork for, and stays still for
 * the ones it has none for:
 *   - a codepoint with a WebP in assets/emoji-anim (746) is written as an
 *     <img> pointing at that file, so it animates by itself;
 *   - the 8 Nokveth emoji are written as an <img> pointing at their own WebP;
 *   - a codepoint with only a Lottie path (218) is written as the still sprite
 *     tile, which is what the one animator below then swaps for the Lottie
 *     animation when it comes into view, and puts back when it leaves;
 *   - everything else (936) has no artwork and stays a still tile, because the
 *     animator only ever touches emoji that are in one of those three lists.
 */
!function(){"use strict";if(!window.NOK_EMOJIFY){var e={};(window.NOK_EMOJI||[]).forEach(function(t){t.i&&(e[t.u]=t.i)});var t=/(\p{Extended_Pictographic}(?:\uFE0F)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?)*(?:\p{Emoji_Modifier})?)|[\u{1F1E6}-\u{1F1FF}]{2}|[0-9#*]\uFE0F?\u20E3|[\u{E000}-\u{F8FF}]/gu,n="https://fonts.gstatic.com/s/e/notoemoji/latest/",a={};(window.NOK_LOTTIE||[]).forEach(function(e){a[e]=1});var r=0,i=null,o=null,l=[],c=null,u=null;window.NOK_MARK_BIG=A,window.NOK_EMOJIFY_ANIMATE=function(e){u||(u=setTimeout(function(){u=null,function(e){"IntersectionObserver"in window&&(i||(i=new IntersectionObserver(function(e){e.forEach(function(e){e.isIntersecting?function(e){if(!(r>=40)){var t=y(e);if(t&&!e.__live){if(v(t))return e.__live=1,r++,void E(function(n){if(n&&"function"==typeof n.loadAnimation&&n&&"function"==typeof n.loadAnimation&&e.__live&&e.parentNode){var a=document.createElement("span");if(a.className="nkemo-anim",a.setAttribute("data-e",e.getAttribute("data-e")||e.getAttribute("alt")||""),a.style.width=a.style.height="",e.parentNode.replaceChild(a,e),i)try{i.unobserve(e),a.__img=e,i.observe(a)}catch(e){}var r=n.loadAnimation({container:a,renderer:"svg",loop:!0,autoplay:!1,path:h(t)});try{r.setSpeed(1),r.goToAndStop(0,!0)}catch(e){}e.__anim=r,e.__host=a,a.__anim=r}});if(w(t)){var a=w(t);if(!a)return;e.__live=1,r++;var o=new Image;return o.className="nkemo nkemo-apng"+(e.className.indexOf("nkv")>=0?" nkv":""),o.setAttribute("data-e",e.getAttribute("data-e")||e.getAttribute("alt")||""),o.alt=e.getAttribute("alt")||"",o.decoding="async",o.onload=function(){if(e.parentNode&&(e.parentNode.replaceChild(o,e),i))try{i.unobserve(e),o.__img=e,i.observe(o)}catch(e){}},void(o.src=a)}e.__live=1,r++,E(function(a){if(e.__live&&e.parentNode){if(!a||"function"!=typeof a.loadAnimation)return e.__live=0,void(r=Math.max(0,r-1));var o=document.createElement("span");if(o.className="nkemo-anim",o.setAttribute("data-e",e.getAttribute("data-e")||e.getAttribute("alt")||""),o.style.width=o.style.height="",e.parentNode.replaceChild(o,e),i)try{i.unobserve(e),o.__img=e,i.observe(o)}catch(e){}var l=a.loadAnimation({container:o,renderer:"svg",loop:!0,autoplay:!1,path:n+t+"/lottie.json"});try{l.setSpeed(.55),l.goToAndStop(0,!0)}catch(e){}e.__anim=l,e.__host=o,o.__anim=l}})}}}(e.target):function(e){if(e.__img){var t=e.__img;try{e.__anim&&e.__anim.destroy&&e.__anim.destroy()}catch(e){}if(e.parentNode&&e.parentNode.replaceChild(t,e),t.__live=0,t.__anim=null,t.__host=null,r=Math.max(0,r-1),i)try{i.unobserve(e),i.observe(t)}catch(e){}}else{var n=e;if(n.__live){n.__live=0,r=Math.max(0,r-1);try{n.__anim&&n.__anim.destroy&&n.__anim.destroy()}catch(e){}n.__host&&n.__host.parentNode&&n.__host.parentNode.replaceChild(n,n.__host),n.__anim=null,n.__host=null}}}(e.target)})},{rootMargin:"120px 0px"})),e.classList&&e.classList.contains("msg-text")&&A(e),Array.prototype.forEach.call(e.querySelectorAll(".msg-text"),A),Array.prototype.forEach.call(e.querySelectorAll("img.nkemo:not(.nkemo-apng),span.nkemo.nk-spr"),function(e){var t=y(e);!e.__live&&t&&(a[t]||v(t)||w(t))&&i.observe(e)}))}(e||document)},120))},window.NOK_LOTTIE_INTO=function(e,t){return!(!e||!t||!a[t]&&!v(t)||(E(function(a){if(a&&"function"==typeof a.loadAnimation&&e.parentNode){var r=a.loadAnimation({container:e,renderer:"svg",loop:!0,autoplay:!1,path:v(t)?h(t):n+t+"/lottie.json"});try{r.setSpeed(v(t)?1:.55),r.goToAndStop(0,!0)}catch(e){}e.__anim=r}}),0))};var d=/[\u{E000}-\u{F8FF}]/gu,s=/(\p{Extended_Pictographic}(?:\uFE0F)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?)*(?:\p{Emoji_Modifier})?)|[\u{1F1E6}-\u{1F1FF}]{2}|[0-9#*]\uFE0F?\u20E3/gu,f={},p={A:1,CODE:1,PRE:1,TEXTAREA:1,SCRIPT:1,STYLE:1},g=null;document.addEventListener("error",function(e){var t=e.target;if(t&&"IMG"===t.tagName&&t.classList&&t.classList.contains("nkemo")){var n=t.getAttribute("data-e")||t.getAttribute("alt")||"",a=N(n);a&&(f[String(a).replace(/\.png$/i,"")]=1),n&&t.parentNode&&t.parentNode.replaceChild(document.createTextNode(n),t)}},!0),setInterval(function(){var e=0;if(Array.prototype.forEach.call(document.querySelectorAll(".nk-miss"),function(t){var n=t.getAttribute("data-c");if(n){var a=x(n);a&&(t.parentNode.replaceChild(a,t),e++)}}),Array.prototype.forEach.call(document.querySelectorAll(".msg-text,.reply-quote,.reply-text,.reaction,.react-emoji,.search-hit,.sched-text,.watch-toast"),function(t){d.lastIndex=0,d.test(t.textContent||"")&&(e+=function(e){if(!e)return 0;for(var t,n=document.createTreeWalker(e,NodeFilter.SHOW_TEXT,null),a=[];t=n.nextNode();){var r=t.nodeValue;r&&(d.lastIndex=0,d.test(r)&&a.push(t))}var i=0;return a.forEach(function(e){if(e.parentNode){var t,n=e.nodeValue,a=document.createDocumentFragment(),r=0,o=0;for(d.lastIndex=0;null!==(t=d.exec(n));){var l=x(t[0]);l&&(t.index>r&&a.appendChild(document.createTextNode(n.slice(r,t.index))),a.appendChild(l),r=d.lastIndex,o++)}o&&(r<n.length&&a.appendChild(document.createTextNode(n.slice(r))),e.parentNode.replaceChild(a,e),i+=o)}}),i}(t))}),e&&window.NOK_EMOJIFY_ANIMATE)try{window.NOK_EMOJIFY_ANIMATE(document)}catch(e){}},800);try{new MutationObserver(function(e){for(var t=[],n=0;n<e.length;n++)for(var a=e[n].addedNodes,r=0;r<a.length;r++){var i=a[r];if(i&&1===i.nodeType){var o=i.closest?i.closest(".msg-text"):null;if(o)-1===t.indexOf(o)&&t.push(o);else if(i.querySelectorAll)for(var l=i.querySelectorAll(".msg-text"),c=0;c<l.length;c++)-1===t.indexOf(l[c])&&t.push(l[c])}}var u;(u=t)&&u.length&&(u.forEach(function(e){try{!function(e){if(!e||!e.querySelectorAll&&1!==e.nodeType)return 0;for(var t,n=document.createTreeWalker(e,NodeFilter.SHOW_TEXT,null),a=[];t=n.nextNode();){var r=t.parentNode;r&&1===r.nodeType&&(p[r.tagName]||r.classList&&(r.classList.contains("nk-miss")||r.classList.contains("nkemo"))||(s.lastIndex=0,s.test(t.nodeValue||"")&&a.push(t)))}a.forEach(function(e){if(e.parentNode){var t,n=e.nodeValue,a=document.createDocumentFragment(),r=0,i=0;for(s.lastIndex=0;null!==(t=s.exec(n));){var o=k(t[0]);o&&(t.index>r&&a.appendChild(document.createTextNode(n.slice(r,t.index))),a.appendChild(o),r=s.lastIndex,i++)}i&&(r<n.length&&a.appendChild(document.createTextNode(n.slice(r))),e.parentNode.replaceChild(a,e))}})}(e),A(e)}catch(e){}}),window.NOK_EMOJIFY_ANIMATE(document))}).observe(document.documentElement,{childList:!0,subtree:!0})}catch(e){}window.NOK_EMOJIFY=function(e){return e?String(e).replace(t,function(e){var t=N(e);if(!t){var n=1===e.length?e.charCodeAt(0):0;return (n>=57344&&n<=63743)?'<span class="nk-miss" data-c="'+_(e)+'">\u25A2</span>':e}var a=1===e.length?e.charCodeAt(0):0,r=a>=57344&&a<=63743;if(/^(https?:|data:)/i.test(t))return'<img class="nkemo nkv" src="'+_(t)+'" alt="'+_(e)+'" draggable="false" loading="lazy" decoding="async">';var i=w(String(t).replace(/\.png$/i,""));if(i)return'<img class="nkemo nkemo-apng'+(r?" nkv":"")+'" src="'+_(i)+'" alt="'+_(e)+'" draggable="false" loading="lazy" decoding="async">';var o=F(e);return o?'<span class="nkemo nk-spr" data-e="'+_(e)+'" draggable="false" style="background-image:url(assets/emoji-sprite.webp);background-size:4800% auto;background-repeat:no-repeat;background-position:'+o.x+"% "+o.y+'%"></span>':e}):e}}function m(e){var t=window.NokvethEmoji,n=t&&t.list||[];if(!n.length)return null;for(var a=e.charCodeAt(0),r=0;r<n.length;r++)if(n[r].code===a)return n[r];return null}function _(e){return String(null==e?"":e).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}function v(e){return!!(e&&window.NOK_NKV&&window.NOK_NKV[e])}function h(e){return v(e)?window.NOK_NKV[e]:""}function N(t){if(1===t.length&&t.charCodeAt(0)>=57344&&t.charCodeAt(0)<=57599){var n=(window.NOK_NKV_MAP||{})[t];if(n)return n}if(1===t.length&&t.charCodeAt(0)>=57600&&t.charCodeAt(0)<=63743){var a=m(t);if(a)return a.url}var r=e[t];if(r||-1===t.indexOf("️")||(r=e[t.replace(/\uFE0F/g,"")]),!r&&/[\u{1F3FB}-\u{1F3FF}]/u.test(t)){var i=t.replace(/[\u{1F3FB}-\u{1F3FF}]/gu,"").replace(/\uFE0F/g,"");r=e[i]||e[i+"️"]}return r}function E(e){if(o)return e(o);if(window.lottie)return e(o=window.lottie);if(l.push(e),!window.__nokLibLoading){window.__nokLibLoading=!0;var t=document.createElement("script");t.src="assets/lottie_light.min.js";var n=function(e){window.__nokLibLoading=!1,o=e||null;var t=l;l=[],t.forEach(function(e){try{e(o)}catch(e){}})};t.onload=function(){n(window.lottie||null)},t.onerror=function(){n(null)},document.head.appendChild(t)}}function w(e){if(!c){c={};var t=window.NOK_APNG||{};for(var n in t)c[n]=t[n]}return c[e]||c[e.replace(/-fe0f/g,"")]||window.NOK_APNG&&window.NOK_APNG[e]||""}function y(e){if(e&&e.classList&&(e.classList.contains("nkemo-anim")||e.classList.contains("nkemo-apng")))return "";var t=/assets\/emoji\/([^/]+)\.png$/.exec(e.getAttribute("src")||"");if(t)return t[1];var n=String(e.getAttribute("data-e")||"").replace(/\uFE0F/g,""),a=[],i=0,c;for(;i<n.length;i++){c=n.codePointAt(i);a.push(c.toString(16));if(c>65535)i++}return a.join("-")}function A(e){if(e&&e.childNodes){for(var t=0,n=0;n<e.childNodes.length;n++){var a=e.childNodes[n];if(3===a.nodeType){if(""!==a.nodeValue.replace(/\s+/g,""))return b(e)}else if(1===a.nodeType){if(!a.classList||!a.classList.contains("nkemo")&&!a.classList.contains("nkemo-anim")){if("BR"===a.tagName)continue;return b(e)}t++}}b(e),t>=1&&t<=3&&(e.classList.add("nk-big"),e.classList.add("nk-big-"+t))}}function b(e){e.classList.remove("nk-big","nk-big-1","nk-big-2","nk-big-3")}function F(e){var t=function(){if(!g){g={};for(var e=window.NOK_EMOJI||[],t=0;t<e.length;t++)e[t]&&e[t].u&&(g[e[t].u]=t)}return g}(),n=t[e];if(void 0===n){var a=String(e).replace(/\uFE0F/g,"");if(void 0===(n=t[a])){var r=a.replace(/[\u{1F3FB}-\u{1F3FF}]/gu,"");r!==a&&(n=t[r])}}if(void 0===n)return null;var i=n%48,o=Math.floor(n/48);return o>=40?null:{x:i/47*100,y:o/39*100}}function k(e){var t=N(e),n=t?String(t).replace(/\.png$/i,""):"",a=n&&!f[n]?w(n):"";if(a){var r=document.createElement("img");return r.className="nkemo nkemo-apng",r.src=a,r.alt=e,r.setAttribute("data-e",e),r.setAttribute("draggable","false"),r.decoding="async",r}return function(e){var t=F(e);if(!t)return null;var n=document.createElement("span");return n.className="nkemo nk-spr",n.setAttribute("data-e",e),n.setAttribute("draggable","false"),n.style.backgroundImage="url(assets/emoji-sprite.webp)",n.style.backgroundSize="4800% auto",n.style.backgroundRepeat="no-repeat",n.style.backgroundPosition=t.x+"% "+t.y+"%",n}(e)}function x(e){var t=m(e);if(t){var n=document.createElement("img");return n.className="nkemo nkv",n.src=t.url,n.alt=t.name||"",n.setAttribute("data-e",e),n.setAttribute("draggable","false"),n}var a=window.NOK_EMOJIFY?window.NOK_EMOJIFY(e):"";if(!a||a===e)return null;var r=document.createElement("div");r.innerHTML=a;var i=r.firstChild;return i&&1===i.nodeType?i.classList&&i.classList.contains("nk-miss")?null:i:null}}();
/* ---------- an emoji moves when a person asks it to ----------
 * The room ran a Lottie for every animated emoji in view at once. Measured on
 * the live room with fifteen of them on screen: 34 long frames in 55 seconds,
 * 3.3 seconds of blocked main thread, and a keystroke that reached the box in
 * 1.5ms but did not reach the screen for 54ms, because a Lottie frame was in
 * the way. Fifteen is not a busy room, and his phone is slower than the machine
 * that measured it.
 *
 * Two gates now, and a Lottie has to pass both to run:
 *   - it is built at its first frame and left there (autoplay:false,
 *     goToAndStop(0)), so the still is the animation's own first frame and an
 *     emoji never loses its shape;
 *   - it plays only while a pointer is over it or for six seconds after a tap,
 *     and only while it is inside the window: scrolling it out stops it at
 *     once, and the observer that already watches these elements builds it
 *     again when it comes back, so nothing is left dead.
 *
 * Nothing here moves a node, cancels an event or touches the composer: a tap on
 * an emoji keeps the meaning it had - a message still opens, the composer still
 * takes the caret - and the animation is a side effect of the tap, never the
 * thing the tap is for.
 */
(function () {
  'use strict';
  if (window.__nokEngage) return;
  window.__nokEngage = 1;
  var TAP_MS = 6000;
  var active = null;

  /* the element that owns the animation: this file and emoji.js both put the
     instance on the node they created, never on a child */
  function hostOf(node) {
    var el = node && node.nodeType === 1 ? node : (node && node.parentElement);
    if (!el || !el.closest) return null;
    var host = el.closest('.nkemo-anim, .emoji-anim');
    return host && host.__anim ? host : null;
  }

  function onScreen(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) return false;
    var h = window.innerHeight || document.documentElement.clientHeight || 0;
    var w = window.innerWidth || document.documentElement.clientWidth || 0;
    return r.bottom > 0 && r.right > 0 && r.top < h && r.left < w;
  }

  function play(host) {
    if (!host || !host.__anim) return;
    if (!onScreen(host)) return;           /* gate two: off screen never runs */
    try { host.__anim.play(); } catch (e) {}
    active = host;
  }

  function rest(host) {
    if (!host || !host.__anim) return;
    try { host.__anim.pause(); host.__anim.goToAndStop(0, true); } catch (e) {}
    clearTimeout(host.__nokRest);
    if (active === host) active = null;
  }

  /* a mouse asks by pointing at it */
  document.addEventListener('pointerover', function (e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    var host = hostOf(e.target);
    if (host) play(host);
  }, true);

  document.addEventListener('pointerout', function (e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    var host = hostOf(e.target);
    if (host) rest(host);
  }, true);

  /* a finger asks by tapping it, and the tap keeps its old meaning: this
     listener never prevents anything, so a message still opens, the composer
     still takes the caret, and a long press still starts what it started */
  document.addEventListener('pointerdown', function (e) {
    var host = hostOf(e.target);
    if (!host) return;
    play(host);
    clearTimeout(host.__nokRest);
    host.__nokRest = setTimeout(function () { rest(host); }, TAP_MS);
  }, true);

  /* gate two, kept: whatever is playing and has left the window stops at once.
     One listener and one rectangle per scroll frame, and only while something
     is actually playing. */
  var queued = false;
  function checkVisible() {
    queued = false;
    if (active && !onScreen(active)) rest(active);
  }
  function schedule() {
    if (queued || !active) return;
    queued = true;
    requestAnimationFrame(checkVisible);
  }
  window.addEventListener('scroll', schedule, { capture: true, passive: true });
  window.addEventListener('resize', schedule, { passive: true });

  /* a page that is put away keeps nothing running */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'hidden') return;
    if (active) rest(active);
    Array.prototype.forEach.call(document.querySelectorAll('.nkemo-anim, .emoji-anim'), rest);
  });
})();
