/**
 * Utilitaires UI globaux : animations au défilement, compteurs animés,
 * menu mobile, toasts, état Auth dans la navbar et installation PWA.
 */
(function () {
  "use strict";

  var deferredInstallPrompt = null;

  function initMobileNav() {
    var btn = document.getElementById("mobile-menu-btn");
    var nav = document.getElementById("mobile-nav");
    if (!btn || !nav) return;

    btn.addEventListener("click", function () {
      var isHidden = nav.classList.toggle("hidden");
      btn.setAttribute("aria-expanded", String(!isHidden));
    });

    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        nav.classList.add("hidden");
        btn.setAttribute("aria-expanded", "false");
      });
    });
  }

  function initScrollReveal() {
    var targets = document.querySelectorAll(".reveal-on-scroll");
    if (!targets.length) return;

    if (!("IntersectionObserver" in window)) {
      targets.forEach(function (el) { el.classList.add("is-visible"); });
      return;
    }

    var obs = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -30px 0px" }
    );

    targets.forEach(function (el) { obs.observe(el); });
  }

  function initAnimatedCounters() {
    var counters = document.querySelectorAll("[data-counter]");
    if (!counters.length) return;

    var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function runCounter(el) {
      var target = parseInt(el.getAttribute("data-counter"), 10) || 0;
      var suffix = el.getAttribute("data-suffix") || "";
      if (reducedMotion) {
        el.textContent = target + suffix;
        return;
      }
      var duration = 850;
      var start = performance.now();
      function frame(now) {
        var progress = Math.min(1, (now - start) / duration);
        var eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.round(target * eased) + suffix;
        if (progress < 1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }

    if (!("IntersectionObserver" in window)) {
      counters.forEach(runCounter);
      return;
    }

    var obs = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            runCounter(entry.target);
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.3 }
    );

    counters.forEach(function (c) { obs.observe(c); });
  }

  function showToast(message, variant) {
    var root = document.getElementById("eno-toast-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "eno-toast-root";
      root.className = "fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none";
      document.body.appendChild(root);
    }

    var bg =
      variant === "error"
        ? "bg-red-700 text-white border-red-800"
        : variant === "warning"
        ? "bg-amber-600 text-white border-amber-700"
        : "bg-[#10243B] text-white border-slate-700";

    var toast = document.createElement("div");
    toast.className = "pointer-events-auto rounded-xl border px-4 py-3 text-sm font-medium shadow-xl flex items-center justify-between gap-3 page-enter " + bg;
    toast.setAttribute("role", "status");

    var txt = document.createElement("span");
    txt.textContent = message;
    toast.appendChild(txt);

    var close = document.createElement("button");
    close.type = "button";
    close.className = "text-white/80 hover:text-white text-xs font-bold";
    close.textContent = "✕";
    close.onclick = function () { toast.remove(); };
    toast.appendChild(close);

    root.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) toast.remove();
    }, 4500);
  }

  async function syncNavbarAuthState() {
    if (!window.EnoSupabase) return;
    try {
      var ctx = await window.EnoSupabase.getSessionContext();
      var guestBtns = document.querySelectorAll("[data-auth-guest]");
      var userBtns = document.querySelectorAll("[data-auth-user]");
      var nameEls = document.querySelectorAll("[data-auth-name]");

      if (ctx.user) {
        guestBtns.forEach(function (el) { el.classList.add("hidden"); });
        userBtns.forEach(function (el) { el.classList.remove("hidden"); });
        var displayName = (ctx.profile && ctx.profile.full_name) || ctx.user.email || "Mon espace";
        nameEls.forEach(function (el) { el.textContent = displayName; });
      } else {
        guestBtns.forEach(function (el) { el.classList.remove("hidden"); });
        userBtns.forEach(function (el) { el.classList.add("hidden"); });
      }
    } catch (e) {
      // Silencieux sur les pages publiques
    }
  }

  /* -------------------- PWA : Service Worker & Bannière d'installation -------------------- */
  function showInstallBanner(isIos) {
    if (sessionStorage.getItem("eno_pwa_dismissed") === "1") return;
    if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return;
    if (document.getElementById("eno-pwa-banner")) return;

    var banner = document.createElement("div");
    banner.id = "eno-pwa-banner";
    banner.className = "fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-sm z-50 bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 flex items-center gap-3 page-enter";

    var icon = document.createElement("img");
    icon.src = "/assets/img/icon-192.png";
    icon.alt = "Icône ENO CONNECT";
    icon.className = "w-11 h-11 rounded-xl border border-slate-200 shrink-0";
    banner.appendChild(icon);

    var textWrap = document.createElement("div");
    textWrap.className = "flex-1 min-w-0";
    var title = document.createElement("p");
    title.className = "text-xs font-extrabold text-[#10243B]";
    title.textContent = "Installer l'application ENO CONNECT";
    var sub = document.createElement("p");
    sub.className = "text-[11px] text-[#64748B] leading-snug";
    sub.textContent = isIos
      ? "Sur iPhone/iPad : touchez Partager puis « Sur l'écran d'accueil »."
      : "Accès direct depuis votre écran d'accueil, même sur connexion faible.";
    textWrap.appendChild(title);
    textWrap.appendChild(sub);
    banner.appendChild(textWrap);

    if (!isIos && deferredInstallPrompt) {
      var installBtn = document.createElement("button");
      installBtn.type = "button";
      installBtn.className = "shrink-0 px-3 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold";
      installBtn.textContent = "Installer";
      installBtn.onclick = async function () {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        banner.remove();
      };
      banner.appendChild(installBtn);
    }

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "shrink-0 p-1 text-slate-400 hover:text-slate-700 text-xs font-bold";
    closeBtn.setAttribute("aria-label", "Fermer la suggestion d'installation");
    closeBtn.textContent = "✕";
    closeBtn.onclick = function () {
      sessionStorage.setItem("eno_pwa_dismissed", "1");
      banner.remove();
    };
    banner.appendChild(closeBtn);

    document.body.appendChild(banner);
  }

  function initPWA() {
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", function () {
        navigator.serviceWorker.register("/service-worker.js").catch(function () {});
      });
    }

    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      deferredInstallPrompt = e;
      showInstallBanner(false);
    });

    var isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone;
    if (isIos) {
      setTimeout(function () {
        showInstallBanner(true);
      }, 2500);
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    initMobileNav();
    initScrollReveal();
    initAnimatedCounters();
    syncNavbarAuthState();
    initPWA();
  });

  window.EnoUI = {
    showToast: showToast,
    syncNavbarAuthState: syncNavbarAuthState
  };
})();
