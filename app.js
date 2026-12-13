/**
 * Volmean Studio website (v4, single page). Plain JS, no build step.
 * Reads site-config.js for version, prices, checkout and installer links.
 */
(function () {
  "use strict";

  var cfg = window.VOLMEAN_SITE_CONFIG || {};
  var links = cfg.links || {};
  var pricing = cfg.pricing || {};
  var installer = cfg.installer || {};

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

  var EULA_FALLBACK = [
    "VOLMEAN STUDIO (COMMERCIAL EDITION) - END-USER LICENSE AGREEMENT",
    "Seller: Volmean Studio | volmean@gmail.com | Republic of Turkey",
    "",
    "1. One-time purchase of a numbered Studio Version, on one Windows PC at a time (movable).",
    "2. Key check at start and once a day; up to 7 days of offline use between checks.",
    "3. Every update of your Studio Version until the next one comes out, then maintenance updates.",
    "4. AI weights download from their official repositories; Marigold carries CreativeML OpenRAIL++-M terms.",
    "5. FFmpeg runs as a separate LGPLv3 executable. Your exported passes, meshes and renders are yours.",
    "",
    "Open EULA.txt next to this page for the full text."
  ].join("\n");

  function $(id) { return document.getElementById(id); }
  function safeUrl(raw, httpsOnly) {
    var s = String(raw || "").trim();
    if (!s) return "";
    if (/^https:\/\//i.test(s)) return s;
    if (!httpsOnly && (/^\.\//.test(s) || /^#[A-Za-z0-9_-]+$/.test(s))) return s;
    return "";
  }
  function verTag() {
    var s = String(cfg.version || "").trim();
    return s ? (s.charAt(0).toLowerCase() === "v" ? s : "v" + s) : "";
  }
  function plan() {
    return {
      product: pricing.product || "Volmean Studio", amount: pricing.amount || "", period: pricing.period || "",
      badge: pricing.badge || "", note: pricing.note || "", buyUrl: pricing.buyUrl || ""
    };
  }
  function setText(id, txt) { var el = $(id); if (el && txt) el.textContent = txt; }

  /* ---------- config ---------- */
  function applyPrice() {
    var p = plan();
    if (pricing.showPrice === false) {
      if ($("priceRow")) $("priceRow").style.display = "none";
      if ($("heroPriceSpan")) $("heroPriceSpan").textContent = "";
    } else {
      setText("priceAmount", p.amount);
      if ($("pricePeriod")) $("pricePeriod").textContent = p.period || "";
      var badge = $("priceBadge");
      if (badge) { badge.hidden = !p.badge; if (p.badge) badge.textContent = p.badge; }
      setText("heroPriceSpan", p.amount);
    }
    setText("priceLabel", p.note);
    bindLinks();
  }

  function hydrate() {
    var v = verTag();
    ["headerVerBadge", "heroVersionTag", "installerVersion", "footerVersion"].forEach(function (id) { setText(id, v); });
    setText("installerDate", cfg.released);
    setText("installerFilename", installer.filename);
    setText("licenseSeats", pricing.seats);
    setText("licenseUpdates", pricing.updates);
    setText("licenseGrace", pricing.offlineGrace);

    var sha = String(installer.sha256 || "").trim();
    var ok = /^[0-9a-f]{64}$/i.test(sha);
    if ($("shaBox")) $("shaBox").hidden = !ok;
    if (ok) setText("installerSha", sha);

    var blUrl = safeUrl(links.blenderPluginUrl, false);
    if ($("downloadBlenderBtn") && blUrl) $("downloadBlenderBtn").href = blUrl;
    var aeUrl = safeUrl(links.afterEffectsPluginUrl, false);
    if ($("downloadAeBtn") && aeUrl) $("downloadAeBtn").href = aeUrl;
    var mail = links.supportEmail || "volmean@gmail.com";
    if ($("footerSupportLink")) $("footerSupportLink").href = "mailto:" + mail;
    applyPrice();
  }

  function notice(kind) {
    var mail = links.supportEmail || "volmean@gmail.com";
    var p = plan();
    var desc = p.product + (p.amount ? " (" + p.amount + ")" : "");
    var subject;
    if (kind === "buy") {
      setText("noticeTitle", "Sales open soon");
      setText("noticeBody", "Checkout for " + desc + " isn't live yet. Leave your email and we'll write the day it opens.");
      subject = p.product + " " + verTag() + " early access";
    } else {
      setText("noticeTitle", "Not released yet");
      setText("noticeBody", "Volmean Studio isn't out yet, so there is nothing to download for now. Leave your email and we'll write the day it's released, or email us with any questions.");
      subject = "Volmean Studio " + verTag() + " installer";
    }
    if ($("noticeMailBtn")) $("noticeMailBtn").href = "mailto:" + mail + "?subject=" + encodeURIComponent(subject);
    notifySubject = subject;
    resetNotify();
    openModal($("linkNoticeModal"), $("notifyEmail") || $("closeNoticeBtn"));
  }

  // Launch list: the address goes to FormSubmit's AJAX endpoint, which mails it to the support address.
  var notifySubject = "Volmean Studio launch";
  function resetNotify() {
    var f = $("notifyForm");
    if (!f) return;
    f.hidden = false;
    $("notifyEmail").value = "";
    $("notifyEmail").removeAttribute("aria-invalid");
    $("notifyError").hidden = true;
    setText("notifyStatus", "");
    $("notifySubmit").disabled = false;
    setText("notifySubmit", "Notify me");
  }
  function initNotify() {
    var f = $("notifyForm");
    if (!f) return;
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var input = $("notifyEmail"), err = $("notifyError"), btn = $("notifySubmit");
      var email = String(input.value || "").trim();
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
      var mail = links.supportEmail || "volmean@gmail.com";
      fetch("https://formsubmit.co/ajax/" + encodeURIComponent(mail), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ email: email, interest: notifySubject, _subject: notifySubject, _template: "table" })
      })
        .then(function (r) { return r.json().then(function (j) { return r.ok && String(j.success) === "true"; }); })
        .then(function (ok) {
          if (!ok) throw new Error("not sent");
          f.hidden = true;
          setText("notifyStatus", "Thanks. We'll email " + email + " when it opens.");
        })
        .catch(function () {
          btn.disabled = false;
          setText("notifySubmit", "Notify me");
          err.textContent = "Couldn't send it. Check your connection and try again, or email us directly.";
          err.hidden = false;
        });
    });
  }

  function wire(ids, url, kind, fallbackHash) {
    var cleanUrl = safeUrl(url, false);
    ids.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      // Before checkout exists, buy buttons say "Get notified" instead of promising a purchase
      var label = el.querySelector(".buy-label");
      if (label) {
        if (!label.hasAttribute("data-live")) label.setAttribute("data-live", label.textContent);
        label.textContent = cleanUrl ? label.getAttribute("data-live") : label.getAttribute("data-soon");
      }
      if (cleanUrl) {
        el.href = cleanUrl; el.target = "_blank"; el.rel = "noopener noreferrer"; el.onclick = null;
      } else {
        el.removeAttribute("target"); el.removeAttribute("rel"); el.href = fallbackHash;
        el.onclick = function (e) { e.preventDefault(); notice(kind); };
      }
    });
  }

  function bindLinks() {
    var buyUrl = safeUrl(plan().buyUrl || links.buyUrl || "", true);
    wire(["navBuyBtn", "heroBuyBtn", "buyLicenseBtn", "ctaBuyBtn"], buyUrl, "buy", "#pricing");
    // "Opening soon" notes show only while nothing can be bought
    var live = !!buyUrl;
    document.querySelectorAll(".soon-only").forEach(function (n) { n.hidden = live; });
    var dlUrl = safeUrl(links.downloadInstallerUrl || "", true);
    wire(["heroDownloadBtn", "downloadInstallerBtn", "ctaDownloadBtn"], dlUrl, "download", "#pricing");
    // Until the installer is out, nothing promises a file: no download buttons beside the main action, no file
    // name or changelog; the installer card offers a launch email instead
    document.querySelectorAll(".dl-only").forEach(function (n) { n.hidden = !dlUrl; });
    document.querySelectorAll(".pre-dl").forEach(function (n) { n.hidden = !!dlUrl; });
  }

  function syncManifest() {
    var url = safeUrl(links.manifestUrl || "", true);
    if (!url || !window.fetch) return;
    fetch(url, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || typeof d !== "object") return;
        if (d.version) cfg.version = d.version;
        if (d.released) cfg.released = d.released;
        if (d.installer_sha256) installer.sha256 = d.installer_sha256;
        var instUrl = safeUrl(d.installer_url, true);
        if (instUrl && !links.downloadInstallerUrl) links.downloadInstallerUrl = instUrl;
        hydrate();
      })
      .catch(function () {});
  }

  /* ---------- pass player ---------- */
  // Two sample clips. Each lists its folder, the file used for the "Footage" tab and the passes it has.
  var CLIPS = {
    anime: { dir: "./assets/demo/", v: "?v=8", footage: "keyed", footageLabel: "KEYED FOOTAGE", noPass: { "roughness": 1 } },
    live: { dir: "./assets/demo/live/", v: "?v=7", footage: "keyed", footageLabel: "KEYED FOOTAGE", noPass: { "line-art": 1 } }
  };

  // One control pauses every looping video on the page (WCAG 2.2.2). With reduced motion the page starts paused.
  var motion = {
    paused: !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches),
    players: [],  // functions (paused) => void, one per video group
    set: function (p) {
      motion.paused = p;
      var b = $("motionBtn");
      if (b) { b.textContent = p ? "Play videos" : "Pause videos"; b.setAttribute("aria-pressed", p ? "true" : "false"); }
      motion.players.forEach(function (fn) { fn(p); });
    }
  };

  function initTabFade() {
    var t = document.querySelector(".player-tabs");
    if (!t) return;
    function upd() {
      t.classList.toggle("more-right", t.scrollLeft + t.clientWidth < t.scrollWidth - 2);
      t.classList.toggle("more-left", t.scrollLeft > 2);
    }
    t.addEventListener("scroll", upd, { passive: true });
    window.addEventListener("resize", upd);
    upd();
  }

  function initPlayer() {
    var video = $("passPlayer");
    var label = $("playerLabel");
    var tabs = Array.prototype.slice.call(document.querySelectorAll(".ptab[data-pass]"));
    var clipBtns = Array.prototype.slice.call(document.querySelectorAll(".clip-btn[data-clip]"));
    var caps = Array.prototype.slice.call(document.querySelectorAll(".player-cap[data-clip]"));
    if (!video || !tabs.length) return;
    var clip = "anime";
    var current = tabs[0];

    function visibleTabs() { return tabs.filter(function (t) { return !t.hidden; }); }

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

    function load(keepTime) {
      var c = CLIPS[clip];
      var key = current.getAttribute("data-pass");
      var file = key === "keyed" ? c.footage : key;
      if (label) label.textContent = key === "keyed" ? c.footageLabel : (PASS_LABELS[key] || key.toUpperCase());
      var id = ++loadId;
      var next = back;
      var wasPaused = front.paused && front.readyState > 0;
      next.pause();
      next.src = c.dir + file + ".mp4" + (c.v || "");
      next.addEventListener("loadeddata", function onData() {
        next.removeEventListener("loadeddata", onData);
        if (id !== loadId) return;
        // aim a little ahead while the old pass keeps playing, so the cut lands on the same moment
        var t = keepTime ? (front.currentTime || 0) + (wasPaused ? 0 : 0.08) : 0;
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
        try { next.currentTime = t; } catch (e) { next.dispatchEvent(new Event("seeked")); }
      });
    }

    function select(tab, focus) {
      current = tab;
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
      });
      if (focus) tab.focus();
      load(true);
    }

    function setClip(name) {
      if (!CLIPS[name] || name === clip) return;
      clip = name;
      clipBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-clip") === name ? "true" : "false"); });
      caps.forEach(function (c) { c.hidden = c.getAttribute("data-clip") !== name; });
      var no = CLIPS[name].noPass;
      tabs.forEach(function (t) { t.hidden = !!no[t.getAttribute("data-pass")]; });
      if (current.hidden) current = tabs[0];
      select(current, false);
    }

    clipBtns.forEach(function (b) {
      b.addEventListener("click", function () { setClip(b.getAttribute("data-clip")); });
    });

    tabs.forEach(function (tab) {
      tab.tabIndex = tab.getAttribute("aria-selected") === "true" ? 0 : -1;
      tab.addEventListener("click", function () { select(tab, false); });
      tab.addEventListener("keydown", function (e) {
        var vis = visibleTabs();
        var i = vis.indexOf(tab);
        var j = null;
        if (e.key === "ArrowRight") j = (i + 1) % vis.length;
        else if (e.key === "ArrowLeft") j = (i - 1 + vis.length) % vis.length;
        else if (e.key === "Home") j = 0;
        else if (e.key === "End") j = vis.length - 1;
        if (j !== null) { e.preventDefault(); select(vis[j], true); }
      });
    });

    motion.players.push(function (p) { if (p) front.pause(); else playQuiet(front); });
    if (motion.paused) {
      video.removeAttribute("autoplay");
      video.pause();
    }

    // click the picture, or the Pause videos button, to pause / play everything
    [video, back].forEach(function (v) {
      v.addEventListener("click", function () { motion.set(!motion.paused); });
    });
    var mb = $("motionBtn");
    if (mb) mb.addEventListener("click", function () { motion.set(!motion.paused); });
    motion.set(motion.paused);
  }

  /* ---------- gallery: load + play tiles only while visible ---------- */
  function initGallery() {
    var vids = Array.prototype.slice.call(document.querySelectorAll(".pass-card video[data-src]"));
    if (!vids.length) return;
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
    if (!("IntersectionObserver" in window)) { vids.forEach(function (v) { v.dataset.visible = "1"; load(v); if (!motion.paused) play(v); }); return; }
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
    if (!m) return;
    modals().forEach(function (x) { if (x && x !== m && x.open) x.close(); });
    if (!m.open) m.showModal();
    document.body.classList.add("modal-open");
    if (focusEl) focusEl.focus();
  }
  function closeModals() {
    modals().forEach(function (x) { if (x && x.open) x.close(); });
  }

  function initModals() {
    var eulaLoaded = false;
    var panels = { changelog: $("infoPanelChangelog"), privacy: $("infoPanelPrivacy"), refund: $("infoPanelRefund") };
    var mtabs = document.querySelectorAll(".mtab[data-info-tab]");

    function infoTab(key) {
      if (!panels[key]) key = "changelog";
      if (key === "changelog" && !String(links.downloadInstallerUrl || "").trim()) key = "privacy";  // no changelog before launch
      mtabs.forEach(function (t) { t.setAttribute("aria-selected", t.getAttribute("data-info-tab") === key ? "true" : "false"); });
      Object.keys(panels).forEach(function (k) { if (panels[k]) panels[k].hidden = k !== key; });
    }
    function openEula() {
      openModal($("eulaModal"), $("closeEulaBtn"));
      if (eulaLoaded || !$("eulaBody")) return;
      fetch("./EULA.txt")
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(function (t) { $("eulaBody").textContent = t; eulaLoaded = true; })
        .catch(function () { $("eulaBody").textContent = EULA_FALLBACK; });
    }

    ["openEulaBtn", "footerEulaBtn"].forEach(function (id) { if ($(id)) $(id).addEventListener("click", openEula); });
    document.querySelectorAll("[data-open-info]").forEach(function (b) {
      b.addEventListener("click", function () { infoTab(b.getAttribute("data-open-info")); openModal($("infoModal"), $("closeInfoBtn")); });
    });
    mtabs.forEach(function (t) { t.addEventListener("click", function () { infoTab(t.getAttribute("data-info-tab")); }); });
    ["closeEulaBtn", "closeInfoBtn", "closeNoticeBtn", "noticeDismissBtn"].forEach(function (id) { if ($(id)) $(id).addEventListener("click", closeModals); });
    modals().forEach(function (m) {
      if (!m) return;
      m.addEventListener("click", function (e) { if (e.target === m) closeModals(); });
      m.addEventListener("close", function () {
        if (!modals().some(function (x) { return x && x.open; })) document.body.classList.remove("modal-open");
      });
    });
  }

  /* ---------- small bits ---------- */
  function copy(text, btn) {
    var idle = btn.textContent;
    function done() { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = idle; }, 1500); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {});
    }
  }
  function initCopy() {
    document.querySelectorAll("[data-copy-target]").forEach(function (b) {
      b.addEventListener("click", function () { var el = $(b.getAttribute("data-copy-target")); if (el) copy(el.textContent.trim(), b); });
    });
    if ($("copyShaBtn")) $("copyShaBtn").addEventListener("click", function () { copy($("installerSha").textContent.trim(), $("copyShaBtn")); });
  }

  function initNav() {
    var toggle = $("navMenuBtn"), nav = $("siteNav"), header = $("siteHeader");
    if (!toggle || !nav) return;
    function close() { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); }
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      // the links sit before the button in the page, so move keyboard focus into the menu
      if (open) { var first = nav.querySelector("a"); if (first) first.focus(); }
    });
    nav.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { close(); toggle.focus(); }
    });
    nav.querySelectorAll("a").forEach(function (a) { a.addEventListener("click", close); });
    document.addEventListener("click", function (e) { if (nav.classList.contains("open") && header && !header.contains(e.target)) close(); });
  }

  function boot() {
    hydrate();
    initPlayer();
    initTabFade();
    initNotify();
    initGallery();
    initModals();
    initCopy();
    initNav();
    syncManifest();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
