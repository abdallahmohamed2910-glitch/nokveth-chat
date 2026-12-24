!function(){"use strict";if(!window.__nokvethSplashLoaded){window.__nokvethSplashLoaded=!0;var e="nokveth.splash.v2",t={ready:function(){},finish:function(){}};try{var n=!1;try{n="1"===localStorage.getItem(e)}catch(l){}if(n)return void(window.NokvethSplash=t);var o=!1;try{o="1"===localStorage.getItem("nokveth.seen")}catch(h){}if(!o)return void(window.NokvethSplash=t);var a=Date.now(),i=null,d=!1,r=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;function s(){if(!d){d=!0;try{localStorage.setItem(e,"1")}catch(e){}i&&(i.classList.add("out"),setTimeout(function(){i&&i.parentNode&&i.parentNode.removeChild(i),i=null},r?80:240))}}function c(){try{if(!document.body)return;document.body&&!i&&(e=document.querySelectorAll("#splash, .splash"),Array.prototype.forEach.call(e,function(e){e&&e.parentNode&&e.parentNode.removeChild(e)}),(i=document.createElement("div")).id="splash",i.className="splash"+(r?" still":""),i.setAttribute("aria-hidden","true"),i.innerHTML='<div class="sp-wrap"><svg class="sp-mark" viewBox="0 0 64 64" fill="none" aria-hidden="true"><path class="sp-n" d="M16 50V14l32 36V14" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="sp-name">Nokveth</div><div class="sp-line"><i></i></div></div>',document.body.appendChild(i)),setTimeout(s,Math.max(300,1200-(Date.now()-a)))}catch(e){try{s()}catch(e){}}var e}t={ready:function(){},finish:s},document.body?c():"loading"===document.readyState?document.addEventListener("DOMContentLoaded",c):c()}catch(u){t={ready:function(){},finish:function(){}}}window.NokvethSplash=t,document.addEventListener("submit",function(e){window.__nokvethWired||e.preventDefault()},!0)}}();
/* ---------- a boot that never finishes has to say so ----------
 * The submit guard above cancels every form submit until the app has finished
 * wiring itself. When wiring never finishes, that guard turns the sign-in form
 * into buttons that do nothing and say nothing: a person presses sign in, gets
 * no answer, and presses again. That is the worst state this page can be in, so
 * after twelve seconds - or the moment a blocked submit happens - the page says
 * it in Arabic and offers the one thing that helps. */
!function () {
  var shown = false;
  function say() {
    if (shown || window.__nokvethWired) return;
    shown = true;
    var el = document.getElementById('bootStuck');
    if (!el) {
      el = document.createElement('div');
      el.id = 'bootStuck';
      el.className = 'boot-stuck';
      el.setAttribute('role', 'alert');
      el.innerHTML = '<p>التطبيق مكملش التحميل. حدّث الصفحة وجرّب تاني.</p>' +
        '<button type="button" id="bootReload">حدّث الصفحة</button>';
      (document.body || document.documentElement).appendChild(el);
      var b = document.getElementById('bootReload');
      if (b) b.addEventListener('click', function () { location.reload(); });
    }
    el.hidden = false;
  }
  window.NokvethBootStuck = say;
  setTimeout(say, 12000);
  document.addEventListener('submit', function () {
    if (window.__nokvethWired) return;
    setTimeout(say, 1500);
  }, true);
}();
