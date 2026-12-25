/**
 * Volmean website: plain JS, no build step. Version, price and links come from site-config.js.
 * index.html already shows the page as it is before launch; hydrate() changes it once there is a link to buy or download.
 */
(function () {
  "use strict";

  var cfg = window.VOLMEAN_SITE_CONFIG;
  var links = cfg.links;
  var pricing = cfg.pricing;
  var installer = cfg.installer;

  // Open at the top: no restored scroll position on reload, and in-page links leave no #section in the address,
  // so reopening the page doesn't jump down. A link that arrives with a #section still goes there.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  window.addEventListener("hashchange", function () {
    history.replaceState(null, "", location.pathname + location.search);
  });
  // Safari and back/forward cache restores skip scrollRestoration, so reset on every show.
  window.addEventListener("pageshow", function () {
    if (!location.hash) window.scrollTo(0, 0);
  });

  var PASS_LABELS = {
    "keyed": "KEYED FOOTAGE",
    "base-color": "BASE COLOR",
    "shading": "SHADING",
    "normal": "NORMAL",
    "depth": "DEPTH",
    "line-art": "LINE ART",
    "curvature": "CURVATURE",
    "ao": "AMBIENT OCCLUSION",
    "roughness": "ROUGHNESS",
    "position": "POSITION",
    "edge-matte": "EDGE MATTE",
    "alpha": "ALPHA"
  };

  function $(id) { return document.getElementById(id); }
  function httpsUrl(raw) { return /^https:\/\//i.test(raw) ? raw : ""; }
  function verTag() { return "v" + cfg.version; }
  function setText(id, txt) { $(id).textContent = txt; }

  /* ---------- config ---------- */
  function hydrate() {
    ["headerVerBadge", "heroVersionTag", "installerVersion", "footerVersion"].forEach(function (id) { setText(id, verTag()); });
    setText("priceAmount", pricing.amount);
    setText("pricePeriod", pricing.period);
    setText("priceBadge", pricing.badge);
    setText("priceLabel", pricing.note);
    setText("installerDate", cfg.released);
    setText("installerFilename", installer.filename);
    setText("licenseSeats", pricing.seats);
    setText("licenseUpdates", pricing.updates);
    setText("licenseGrace", pricing.offlineGrace);

    var ok = /^[0-9a-f]{64}$/i.test(installer.sha256);
    $("shaBox").hidden = !ok;
    if (ok) setText("installerSha", installer.sha256);

    $("downloadBlenderBtn").href = links.blenderPluginUrl;
    $("downloadAeBtn").href = links.afterEffectsPluginUrl;
    $("footerSupportLink").href = "mailto:" + links.supportEmail;
    bindLinks();
  }

  function notice(kind) {
    var subject;
    if (kind === "buy") {
      setText("noticeTitle", "Sales open soon");
      setText("noticeBody", "Checkout for " + pricing.product + " isn't live yet. Leave your email and we'll write the day it opens.");
      subject = pricing.product + " " + verTag() + " early access";
    } else {
      setText("noticeTitle", "Not released yet");
      setText("noticeBody", "Volmean isn't out yet, so there is nothing to download for now. Leave your email and we'll write the day it's released, or email us with any questions.");
      subject = "Volmean " + verTag() + " installer";
    }
    $("noticeMailBtn").href = "mailto:" + links.supportEmail + "?subject=" + encodeURIComponent(subject);
    notifySubject = subject;
    resetNotify();
    openModal($("linkNoticeModal"), $("notifyEmail"));
  }

  // Launch list: the address goes to FormSubmit's AJAX endpoint, which mails it to the support address.
  var notifySubject = "Volmean launch";
  function resetNotify() {
    $("notifyForm").hidden = false;
    $("notifyEmail").value = "";
    $("notifyEmail").removeAttribute("aria-invalid");
    $("notifyError").hidden = true;
    setText("notifyStatus", "");
    $("notifySubmit").disabled = false;
    setText("notifySubmit", "Notify me");
  }
  function initNotify() {
    var f = $("notifyForm");
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var input = $("notifyEmail"), err = $("notifyError"), btn = $("notifySubmit");
      var email = input.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        input.setAttribute("aria-invalid", "true");
        err.textContent = "Enter an email address like name@example.com.";
        err.hidden = false;
        input.focus();
        return;
      }
      input.removeAttribute("aria-invalid");
      err.hidden = true;
      if (f.querySelector(".notify-honey").value) return;
      btn.disabled = true;
      setText("notifySubmit", "Sending…");
      fetch("https://formsubmit.co/ajax/" + encodeURIComponent(links.supportEmail), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ email: email, interest: notifySubject, _subject: notifySubject, _template: "table" })
      })
        .then(function (r) { return r.json().then(function (j) { return r.ok && String(j.success) === "true"; }); })
        .then(function (ok) {
          if (!ok) throw new Error("not sent");
          f.hidden = true;
          setText("notifyStatus", "Thanks. We'll email " + email + " when it opens.");
          $("noticeDismissBtn").focus();  // the button that had the focus is gone with the form
        })
        .catch(function () {
          btn.disabled = false;
          setText("notifySubmit", "Notify me");
          err.textContent = "Couldn't send it. Check your connection and try again, or email us directly.";
          err.hidden = false;
        });
    });
  }

  function wire(ids, url, kind) {
    ids.forEach(function (id) {
      var el = $(id);
      // Before checkout exists, buy buttons say "Get notified" instead of promising a purchase
      var label = el.querySelector(".buy-label");
      if (label) label.textContent = label.getAttribute(url ? "data-live" : "data-soon");
      if (url) {
        el.href = url; el.target = "_blank"; el.rel = "noopener noreferrer"; el.onclick = null;
      } else {
        el.onclick = function (e) { e.preventDefault(); notice(kind); };
      }
    });
  }

  function bindLinks() {
    var buyUrl = httpsUrl(pricing.buyUrl);
    wire(["navBuyBtn", "heroBuyBtn", "buyLicenseBtn", "ctaBuyBtn"], buyUrl, "buy");
    // "Opening soon" notes show only while nothing can be bought
    var live = !!buyUrl;
    document.querySelectorAll(".soon-only").forEach(function (n) { n.hidden = live; });
    var dlUrl = httpsUrl(links.downloadInstallerUrl);
    wire(["heroDownloadBtn", "downloadInstallerBtn", "ctaDownloadBtn"], dlUrl, "download");
    // Until the installer is out, nothing promises a file: no download buttons beside the main action, no file
    // name or changelog; the installer card offers a launch email instead
    document.querySelectorAll(".dl-only").forEach(function (n) { n.hidden = !dlUrl; });
    document.querySelectorAll(".pre-dl").forEach(function (n) { n.hidden = !!dlUrl; });
  }

  function syncManifest() {
    var url = httpsUrl(links.manifestUrl);
    if (!url) return;
    fetch(url, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || typeof d !== "object") return;
        if (d.version) cfg.version = d.version;
        if (d.released) cfg.released = d.released;
        if (d.installer_sha256) installer.sha256 = d.installer_sha256;
        var instUrl = httpsUrl(d.installer_url);
        if (instUrl && !links.downloadInstallerUrl) links.downloadInstallerUrl = instUrl;
        hydrate();
      })
      .catch(function () {});
  }

  /* ---------- pass player ---------- */
  // Two sample clips: folder, cache tag, and the tab each one has no file for
  var CLIPS = {
    anime: { dir: "./assets/demo/", v: "?v=14", noPass: "roughness" },
    live: { dir: "./assets/demo/live/", v: "?v=15", noPass: "line-art" }
  };

  // One control pauses every looping video on the page (WCAG 2.2.2). With reduced motion the page starts paused.
  var motion = {
    paused: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    players: [],  // functions (paused) => void, one per video group
    set: function (p) {
      motion.paused = p;
      setText("motionBtn", p ? "Play videos" : "Pause videos");
      motion.players.forEach(function (fn) { fn(p); });
    }
  };

  function initTabFade() {
    var t = document.querySelector(".player-tabs");
    function upd() {
      t.classList.toggle("more-right", t.scrollLeft + t.clientWidth < t.scrollWidth - 2);
      t.classList.toggle("more-left", t.scrollLeft > 2);
    }
    t.addEventListener("scroll", upd, { passive: true });
    window.addEventListener("resize", upd);
    upd();
  }

  // Arrow keys, Home and End along a row of tabs; choose(tab) selects one
  function tabKeys(tabs, choose) {
    tabs.forEach(function (tab) {
      tab.addEventListener("keydown", function (e) {
        var vis = tabs.filter(function (t) { return !t.hidden; });
        var i = vis.indexOf(tab);
        var j = { ArrowRight: (i + 1) % vis.length, ArrowLeft: (i - 1 + vis.length) % vis.length, Home: 0, End: vis.length - 1 }[e.key];
        if (j === undefined) return;
        e.preventDefault();
        choose(vis[j]);
        vis[j].focus();
      });
    });
  }
  function markTab(tabs, tab) {
    tabs.forEach(function (t) {
      t.setAttribute("aria-selected", String(t === tab));
      t.tabIndex = t === tab ? 0 : -1;
    });
  }

  function initPlayer() {
    var video = $("passPlayer");
    var tabs = Array.prototype.slice.call(document.querySelectorAll(".ptab[data-pass]"));
    var clipBtns = Array.prototype.slice.call(document.querySelectorAll(".clip-btn[data-clip]"));
    var caps = Array.prototype.slice.call(document.querySelectorAll(".player-cap[data-clip]"));
    var clip = "anime";
    var current = tabs[0];

    // Two stacked videos: the next pass loads and seeks in the hidden one, and the two swap only once its frame at
    // the current time is ready, so switching never flashes the first frame or a black picture.
    var back = video.cloneNode(false);
    back.removeAttribute("id");
    back.removeAttribute("autoplay");
    back.removeAttribute("poster");
    back.removeAttribute("src");
    back.classList.add("is-back");
    back.setAttribute("aria-hidden", "true");
    video.parentNode.insertBefore(back, video.nextSibling);
    var front = video;
    var loadId = 0;

    function playQuiet(v) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }

    function whenFrameShown(v, cb) {
      if (v.requestVideoFrameCallback) {
        var done = false;
        v.requestVideoFrameCallback(function () { if (!done) { done = true; cb(); } });
        setTimeout(function () { if (!done) { done = true; cb(); } }, 250);  // paused videos may not report a frame
      } else {
        cb();
      }
    }

    function load() {
      var c = CLIPS[clip];
      var key = current.getAttribute("data-pass");
      setText("playerLabel", PASS_LABELS[key]);
      var id = ++loadId;
      var next = back;
      var wasPaused = front.paused && front.readyState > 0;
      next.pause();
      next.src = c.dir + key + ".mp4" + c.v;
      next.addEventListener("loadeddata", function onData() {
        next.removeEventListener("loadeddata", onData);
        if (id !== loadId) return;
        // aim a little ahead while the old pass keeps playing, so the cut lands on the same moment
        var t = front.currentTime + (wasPaused ? 0 : 0.08);
        if (next.duration) t = t % next.duration;
        next.addEventListener("seeked", function onSeek() {
          next.removeEventListener("seeked", onSeek);
          if (id !== loadId) return;
          if (!wasPaused) playQuiet(next);
          whenFrameShown(next, function () {
            if (id !== loadId) return;
            next.classList.remove("is-back");
            next.removeAttribute("aria-hidden");
            front.classList.add("is-back");
            front.setAttribute("aria-hidden", "true");
            front.pause();
            back = front;
            front = next;
          });
        });
        next.currentTime = t;
      });
    }

    function select(tab) {
      current = tab;
      markTab(tabs, tab);
      $("passPanel").setAttribute("aria-labelledby", tab.id);
      load();
    }

    function setClip(name) {
      if (name === clip) return;
      clip = name;
      clipBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-clip") === name ? "true" : "false"); });
      caps.forEach(function (c) { c.hidden = c.getAttribute("data-clip") !== name; });
      tabs.forEach(function (t) { t.hidden = t.getAttribute("data-pass") === CLIPS[name].noPass; });
      select(current.hidden ? tabs[0] : current);
    }

    clipBtns.forEach(function (b) {
      b.addEventListener("click", function () { setClip(b.getAttribute("data-clip")); });
    });

    markTab(tabs, current);
    tabs.forEach(function (tab) { tab.addEventListener("click", function () { select(tab); }); });
    tabKeys(tabs, select);

    motion.players.push(function (p) { if (p) front.pause(); else playQuiet(front); });
    if (motion.paused) {
      video.removeAttribute("autoplay");
      video.pause();
    }

    // click the picture, or the Pause videos button, to pause / play everything
    [video, back].forEach(function (v) {
      v.addEventListener("click", function () { motion.set(!motion.paused); });
    });
    $("motionBtn").addEventListener("click", function () { motion.set(!motion.paused); });
    motion.set(motion.paused);
  }

  /* ---------- gallery: load + play tiles only while visible ---------- */
  function initGallery() {
    var vids = Array.prototype.slice.call(document.querySelectorAll(".pass-card video[data-src]"));
    function load(v) {
      if (!v.getAttribute("src")) { v.preload = "auto"; v.src = v.getAttribute("data-src"); v.load(); }
    }
    function play(v) {
      // a play() issued while the new source is still loading can be rejected; retry once it has data
      var pr = v.play();
      if (pr && pr.catch) pr.catch(function () {
        v.addEventListener("loadeddata", function once() {
          v.removeEventListener("loadeddata", once);
          if (v.dataset.visible === "1") { var p2 = v.play(); if (p2 && p2.catch) p2.catch(function () {}); }
        });
      });
    }
    motion.players.push(function (p) {
      vids.forEach(function (v) {
        if (p) v.pause();
        else if (v.dataset.visible === "1") { load(v); play(v); }
      });
    });
    // with reduced motion nothing autoplays; a click on a tile plays / pauses it
    vids.forEach(function (v) {
      v.addEventListener("click", function () {
        load(v);
        if (v.paused) play(v); else v.pause();
      });
    });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var v = en.target;
        v.dataset.visible = en.isIntersecting ? "1" : "0";
        if (en.isIntersecting) {
          load(v);
          if (!motion.paused) play(v);
        } else if (!v.paused) {
          v.pause();
        }
      });
    }, { rootMargin: "200px 0px", threshold: 0.15 });
    vids.forEach(function (v) { io.observe(v); });
  }

  /* ---------- modals ---------- */
  // Native <dialog> + showModal(): the page behind is inert, Escape closes, focus returns to the opener.
  function modals() { return [$("eulaModal"), $("infoModal"), $("linkNoticeModal")]; }
  function openModal(m, focusEl) {
    m.showModal();
    document.body.classList.add("modal-open");
    focusEl.focus();
  }
  function closeModals() {
    modals().forEach(function (x) { if (x.open) x.close(); });
  }

  function initModals() {
    var eulaLoaded = false;
    var panels = { changelog: $("infoPanelChangelog"), privacy: $("infoPanelPrivacy"), refund: $("infoPanelRefund") };
    var mtabs = Array.prototype.slice.call(document.querySelectorAll(".mtab"));

    function infoTab(key) {
      markTab(mtabs, $("info-" + key));
      Object.keys(panels).forEach(function (k) { panels[k].hidden = k !== key; });
    }
    function chooseTab(t) { infoTab(t.getAttribute("data-info-tab")); }
    function openEula() {
      openModal($("eulaModal"), $("closeEulaBtn"));
      if (eulaLoaded) return;
      fetch("./EULA.txt")
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(function (t) { $("eulaBody").textContent = t; eulaLoaded = true; })
        .catch(function () {
          var link = document.createElement("a");
          link.href = "./EULA.txt";
          link.textContent = "Open it as a text file";
          $("eulaBody").replaceChildren("The text could not be loaded. ", link);
        });
    }

    ["openEulaBtn", "footerEulaBtn"].forEach(function (id) { $(id).addEventListener("click", openEula); });
    document.querySelectorAll("[data-open-info]").forEach(function (b) {
      b.addEventListener("click", function () { infoTab(b.getAttribute("data-open-info")); openModal($("infoModal"), $("closeInfoBtn")); });
    });
    mtabs.forEach(function (t) { t.addEventListener("click", function () { chooseTab(t); }); });
    tabKeys(mtabs, chooseTab);
    ["closeEulaBtn", "closeInfoBtn", "closeNoticeBtn", "noticeDismissBtn"].forEach(function (id) { $(id).addEventListener("click", closeModals); });
    modals().forEach(function (m) {
      m.addEventListener("click", function (e) { if (e.target === m) closeModals(); });
      m.addEventListener("close", function () { document.body.classList.remove("modal-open"); });
    });
  }

  /* ---------- small bits ---------- */
  function initCopy() {
    var btn = $("copyShaBtn");
    btn.addEventListener("click", function () {
      navigator.clipboard.writeText($("installerSha").textContent).then(function () {
        btn.textContent = "Copied";
        setTimeout(function () { btn.textContent = "Copy"; }, 1500);
      }, function () {});
    });
  }

  function initNav() {
    var toggle = $("navMenuBtn"), nav = $("siteNav"), header = $("siteHeader");
    function close() { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); }
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      // the links sit before the button in the page, so move keyboard focus into the menu
      if (open) nav.querySelector("a").focus();
    });
    nav.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { close(); toggle.focus(); }
    });
    nav.querySelectorAll("a").forEach(function (a) { a.addEventListener("click", close); });
    document.addEventListener("click", function (e) { if (!header.contains(e.target)) close(); });
  }

  hydrate();
  initPlayer();
  initTabFade();
  initNotify();
  initGallery();
  initModals();
  initCopy();
  initNav();
  syncManifest();
})();
