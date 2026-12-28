/*
  Collection (card-collecting) section. Loaded only on /collection/ pages.

  - Shows owned cards, empty slots and progress counts.
  - Packs: one new pack every 10 minutes, up to 10 stored (the timer pauses while full),
    5 cards a pack. New visitors start with 10 packs.
  - Points: every pack opened gives points, and duplicates turn into points automatically.
    Points buy any missing card (click an empty slot).
  - Clicking a slot opens the card: the card itself when it is owned, or its empty slot with the price.
    Every card has its own address, e.g. /collection/locomotive/2024/#locomotive-2024-7 (the card ID),
    which opens it straight away. Player pages link to their cards this way.

  Saved data (localStorage, this browser only):
    { v: 1, owned: ["locomotive-2024", ...], points: 0, packs: 10, nextAt: null | ms timestamp }

  TUNING: all the numbers that shape the game are in the SETTINGS block below.
*/
(function () {
  "use strict";

  /* ---------- SETTINGS (tune here) ---------- */
  var MAX_PACKS = 10;                 // packs that can be stored
  var START_PACKS = 10;               // packs a new visitor starts with
  var PACK_INTERVAL = 10 * 60 * 1000; // one new pack every 10 minutes
  var CARDS_PER_PACK = 5;
  // % per card (5 cards a pack). Chosen so that about 10% of packs have an Epic and 2% a Legendary;
  // about half have a Rare. No guaranteed Rare: tried on 2026-12-21 and removed, too many Epics.
  var ODDS = { common: 85, rare: 12.5, epic: 2.1, legendary: 0.4 };
  var DUPLICATE_POINTS = { common: 5, rare: 15, epic: 40, legendary: 100 };
  var BUY_COST = { common: 40, rare: 100, epic: 250, legendary: 600 };
  var PACK_POINTS = 20;               // points for every pack opened
  var RARITY_ORDER = ["common", "rare", "epic", "legendary"];
  /* ------------------------------------------ */

  var STORAGE_KEY = "laligue-collection";
  var toolbar = document.getElementById("cc-toolbar");
  var dialog = document.getElementById("cc-dialog");
  var dialogBody = dialog && dialog.querySelector("[data-cc-dialog-body]");

  function $all(sel, root) { return [].slice.call((root || document).querySelectorAll(sel)); }
  // Rarity dot image, in the same folder as the card back (data-back on the toolbar).
  function dotSrc(rarity) {
    var back = document.getElementById("cc-toolbar").dataset.back;
    return back.replace(/card-back\.svg$/, "rarity-dot-" + rarity + ".svg");
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function title(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ---------- Saved state ---------- */

  function fresh() {
    return { v: 1, owned: [], points: 0, packs: START_PACKS, nextAt: null };
  }

  function readSaved() {
    try {
      var d = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (d && d.v === 1 && Array.isArray(d.owned)) {
        var s = fresh();
        s.owned = d.owned.filter(function (id) { return typeof id === "string"; });
        if (typeof d.points === "number" && d.points >= 0) s.points = Math.floor(d.points);
        if (typeof d.packs === "number") s.packs = Math.max(0, Math.min(MAX_PACKS, Math.floor(d.packs)));
        if (typeof d.nextAt === "number") s.nextAt = d.nextAt;
        return s;
      }
    } catch (e) { /* unreadable: start fresh */ }
    return fresh();
  }

  // Local testing only (hugo server): ?preview=all or ?preview=some shows cards as owned. Nothing is saved.
  var previewMode = window.CC_DEV ? new URLSearchParams(location.search).get("preview") : null;
  if (previewMode !== "all" && previewMode !== "some") previewMode = null;

  function previewState() {
    var all = $all("[data-card]").map(function (el) { return el.dataset.card; });
    $all("[data-progress]").forEach(function (el) { all = all.concat(el.dataset.progress.split(" ")); });
    var s = fresh();
    s.owned = previewMode === "all" ? all : all.filter(function (id, i) { return (i * 7) % 10 < 4; });
    return s;
  }

  var state = previewMode ? previewState() : readSaved();

  // Add the packs that arrived while away. The timer pauses while the stock is full.
  function tick(s, now) {
    if (s.packs >= MAX_PACKS) { s.packs = MAX_PACKS; s.nextAt = null; return; }
    if (!s.nextAt || s.nextAt - now > PACK_INTERVAL) s.nextAt = now + PACK_INTERVAL; // missing, or clock moved back
    while (s.packs < MAX_PACKS && now >= s.nextAt) {
      s.packs++;
      s.nextAt += PACK_INTERVAL;
    }
    if (s.packs >= MAX_PACKS) s.nextAt = null;
  }

  var askedToPersist = false;
  function save() {
    if (previewMode) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) { /* storage full or blocked: progress lasts until the page closes */ }
    // Ask the browser to keep the data (helps with browsers that clear storage after a while).
    if (!askedToPersist && navigator.storage && navigator.storage.persist) {
      askedToPersist = true;
      navigator.storage.persist().catch(function () {});
    }
  }

  tick(state, Date.now());
  save();

  /* ---------- Page: owned slots, progress, pack bar ---------- */

  function ownedSet() {
    var set = {};
    state.owned.forEach(function (id) { set[id] = true; });
    return set;
  }

  function render() {
    var owned = ownedSet();

    $all(".cc-slot[data-card]").forEach(function (slot) {
      var has = !!owned[slot.dataset.card];
      slot.classList.toggle("is-owned", has);
      // The side that shows (the empty slot or the card) is a button that opens the card.
      var name = slot.querySelector(".cc-card__name").textContent;
      [[".cc-slot__empty", !has, name + ", missing card"], [".cc-slot__card", has, name]].forEach(function (side) {
        var el = slot.querySelector(side[0]);
        if (side[1]) {
          el.setAttribute("tabindex", "0");
          el.setAttribute("role", "button");
          el.setAttribute("aria-label", side[2]);
          el.removeAttribute("aria-hidden");
        } else {
          el.removeAttribute("tabindex");
          el.removeAttribute("role");
          el.setAttribute("aria-hidden", "true");
        }
      });
    });

    function count(list) {
      var ids = list.split(" "), n = 0;
      ids.forEach(function (id) { if (owned[id]) n++; });
      return { n: n, total: ids.length };
    }
    $all("[data-progress]").forEach(function (el) {
      var out = el.querySelector("[data-owned]");
      if (out) out.textContent = count(el.dataset.progress).n;
    });
    $all("[data-progress-bar]").forEach(function (el) {
      var c = count(el.dataset.progressBar);
      el.style.width = (c.total ? (100 * c.n) / c.total : 0) + "%";
    });

    renderToolbar();
    fitCards();
  }

  function formatWait(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(total / 60), s = total % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  // Points from the pack being revealed: kept out of the pack bar until its last card has turned.
  var heldPoints = 0;

  function renderToolbar() {
    if (!toolbar) return;
    toolbar.querySelector("[data-cc-packs]").textContent = state.packs;
    toolbar.querySelector("[data-cc-points]").textContent = (state.points - heldPoints).toLocaleString("en-CA");
    toolbar.querySelector("[data-cc-next]").textContent =
      state.nextAt ? formatWait(state.nextAt - Date.now()) : "Full";
    toolbar.querySelector("[data-cc-open]").disabled = state.packs < 1;
  }

  // Cards are designed at 320 x 500; scale each to the width of its frame.
  function fitCards() {
    $all(".cc-slot__frame, .cc-fit").forEach(function (frame) {
      if (frame.clientWidth) frame.style.setProperty("--cc-scale", (frame.clientWidth / 320).toFixed(4));
    });
  }

  // Countdown, and packs that arrive while the page is open.
  setInterval(function () {
    var before = state.packs;
    tick(state, Date.now());
    if (state.packs !== before) save();
    renderToolbar();
  }, 1000);

  // Another tab changed the collection: pick it up.
  window.addEventListener("storage", function (e) {
    if (e.key === STORAGE_KEY && !previewMode) { state = readSaved(); tick(state, Date.now()); render(); }
  });

  /* ---------- Card pool (every card in the game) ---------- */

  var pool = null, poolLoading = null;
  function loadPool() {
    if (pool) return Promise.resolve(pool);
    if (!poolLoading) {
      poolLoading = fetch(toolbar.dataset.cards)
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) {
          pool = { byId: {}, byRarity: { common: [], rare: [], epic: [], legendary: [] } };
          d.cards.forEach(function (c) {
            pool.byId[c.i] = c;
            if (pool.byRarity[c.r]) pool.byRarity[c.r].push(c);
          });
          return pool;
        })
        .catch(function (e) { poolLoading = null; throw e; });
    }
    return poolLoading;
  }

  function rollRarity() {
    var available = RARITY_ORDER.filter(function (r) { return pool.byRarity[r].length; });
    var total = available.reduce(function (sum, r) { return sum + ODDS[r]; }, 0);
    var roll = Math.random() * total;
    for (var i = 0; i < available.length; i++) {
      roll -= ODDS[available[i]];
      if (roll < 0) return available[i];
    }
    return available[available.length - 1];
  }

  function drawPack() {
    var picked = {}, cards = [];
    for (var n = 0; n < CARDS_PER_PACK; n++) {
      var list = pool.byRarity[rollRarity()];
      var card, tries = 0;
      do { card = list[Math.floor(Math.random() * list.length)]; } while (picked[card.i] && ++tries < 20);
      picked[card.i] = true;
      cards.push(card);
    }
    return cards;
  }

  /* ---------- Dialog ---------- */

  var revealTimers = [];
  function stopReveal() {
    revealTimers.forEach(clearTimeout);
    revealTimers = [];
  }

  function openDialog(html) {
    stopReveal();
    dialogBody.innerHTML = html;
    if (!dialog.open) dialog.showModal();
    fitCards();
  }
  function closeDialog() { stopReveal(); if (dialog.open) dialog.close(); }

  if (dialog) {
    dialog.addEventListener("close", function () { stopReveal(); showPoints(); cardClosed(); }); // also with Esc
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog || e.target.closest("[data-cc-close]")) closeDialog();
      if (e.target.closest(".cc-reveal")) flipAll(); // a click skips the animation
      if (e.target.closest("[data-cc-again]")) openPack();
      var buy = e.target.closest("[data-cc-buy]");
      if (buy) buyCard(buy.dataset.ccBuy);
    });
  }

  /* ---------- Pack reveal motion ----------
     Cards are dealt face down (70 ms apart), then flip one by one (220 ms apart), best card last.
     Epic and Legendary cards glow as they turn (CSS). A click anywhere on the cards flips them all.
     Motion is on for everyone, including visitors with reduced motion turned on (decided 21 December 2026). */
  var DEAL_GAP = 70, FLIP_START = 650, FLIP_GAP = 220;

  function flipCardHTML(c, i) {
    return '<div class="cc-flip is-dealt-in" style="animation-delay:' + i * DEAL_GAP + 'ms">' +
      '<div class="cc-flip__inner">' +
        '<div class="cc-flip__face cc-flip__back"><img src="' + esc(toolbar.dataset.back) + '" alt="" width="320" height="500"></div>' +
        '<div class="cc-flip__face cc-flip__front cc-fit">' + c.h + "</div>" +
      "</div></div>";
  }

  // A card that has finished turning drops its 3D transform, so the text isn't drawn blurry.
  function settle(el) {
    el.classList.remove("is-dealt-in");
    el.classList.add("is-flipped", "is-settled");
    if (!dialogBody.querySelector(".cc-flip:not(.is-settled)")) showPoints();
  }

  // The points message (and the total in the pack bar) waits for the last card, so it doesn't
  // give away the duplicates.
  function showPoints() {
    heldPoints = 0;
    renderToolbar();
    var message = dialogBody.querySelector(".cc-dialog__points.is-waiting");
    if (message) message.classList.remove("is-waiting");
  }

  function flipAll() {
    stopReveal();
    $all(".cc-flip", dialogBody).forEach(settle);
  }

  function playReveal() {
    var flips = $all(".cc-flip", dialogBody);
    flips.forEach(function (el, i) {
      revealTimers.push(setTimeout(function () { el.classList.add("is-flipped"); }, FLIP_START + i * FLIP_GAP));
      el.querySelector(".cc-flip__inner").addEventListener("transitionend", function (e) {
        if (e.propertyName === "transform" && el.classList.contains("is-flipped")) settle(el);
      });
    });
    // In case the browser skips a turn (e.g. the tab was in the background).
    revealTimers.push(setTimeout(flipAll, FLIP_START + flips.length * FLIP_GAP + 800));
  }

  /* ---------- Opening a pack ---------- */

  function openPack() {
    tick(state, Date.now());
    if (state.packs < 1) return;
    loadPool().then(function () {
      if (state.packs < 1) return;
      var cards = drawPack();
      var owned = ownedSet();
      var dupPoints = 0;
      var results = cards.map(function (c) {
        var isNew = !owned[c.i];
        if (isNew) { state.owned.push(c.i); owned[c.i] = true; }
        else dupPoints += DUPLICATE_POINTS[c.r];
        return { card: c, isNew: isNew };
      });
      state.packs--;
      tick(state, Date.now());
      heldPoints = PACK_POINTS + dupPoints;
      state.points += heldPoints;
      save();
      render();

      // Best cards last.
      results.sort(function (a, b) { return RARITY_ORDER.indexOf(a.card.r) - RARITY_ORDER.indexOf(b.card.r); });

      var items = results.map(function (r, i) {
        var tag = r.isNew
          ? '<span class="cc-tag cc-tag--new">New</span>'
          : '<span class="cc-tag">Duplicate +' + DUPLICATE_POINTS[r.card.r] + "</span>";
        return '<div class="cc-reveal__item' + (r.isNew ? "" : " is-duplicate") + '">' + flipCardHTML(r.card, i) +
          '<div class="cc-reveal__meta">' + tag +
          '<a class="cc-reveal__code" href="' + esc(r.card.u + "#" + r.card.i) + '"><img class="cc-code-dot" src="' + esc(dotSrc(r.card.r)) +
          '" alt="' + esc(r.card.r.charAt(0).toUpperCase() + r.card.r.slice(1)) + '" width="7" height="8">' + esc(r.card.c) + "</a></div></div>";
      }).join("");

      openDialog(
        '<h2 class="cc-visually-hidden" id="cc-dialog-title">Pack opened</h2>' +
        '<div class="cc-reveal">' + items + "</div>" +
        '<p class="cc-dialog__points is-waiting" role="status">+' + PACK_POINTS + " points for the pack" +
          (dupPoints ? ", +" + dupPoints + " for duplicates" : "") + "</p>" +
        '<div class="cc-dialog__actions">' +
          (state.packs > 0 ? '<button type="button" class="cc-btn cc-btn--primary" data-cc-again>Open another (' + state.packs + ")</button>" : "") +
          '<button type="button" class="cc-btn" data-cc-close>Done</button>' +
        "</div>"
      );
      playReveal();
    }).catch(function () {
      openDialog('<h2 class="cc-dialog__title" id="cc-dialog-title">The cards couldn’t be loaded</h2>' +
        '<p>Check your connection and try again. Your pack hasn’t been used.</p>' +
        '<div class="cc-dialog__actions"><button type="button" class="cc-btn" data-cc-close>Close</button></div>');
    });
  }

  /* ---------- How points work (the info button in the pack bar) ---------- */

  function showPointsInfo() {
    var rows = RARITY_ORDER.map(function (r) {
      return '<tr><th scope="row"><img class="cc-code-dot" src="' + esc(dotSrc(r)) + '" alt="" width="7" height="8">' + title(r) + "</th>" +
        "<td>+" + DUPLICATE_POINTS[r] + "</td><td>" + BUY_COST[r] + "</td></tr>";
    }).join("");
    openDialog(
      '<h2 class="cc-dialog__title" id="cc-dialog-title">How points work</h2>' +
      '<div class="cc-info">' +
        "<p>Use points to buy cards you’re missing: select any empty slot in the collection.</p>" +
        "<p>You get <strong>" + PACK_POINTS + " points</strong> for every pack you open, plus more for each duplicate.</p>" +
        '<table class="cc-info__table"><thead><tr><th scope="col">Rarity</th><th scope="col">Duplicate gives</th><th scope="col">Card costs</th></tr></thead>' +
        "<tbody>" + rows + "</tbody></table>" +
      "</div>" +
      '<div class="cc-dialog__actions"><button type="button" class="cc-btn" data-cc-close>Close</button></div>'
    );
  }

  /* ---------- Toasts ----------
     BoardUI's Toast (https://www.boardui.com/components/toast), rebuilt without React: same card, motion,
     5 s countdown bar, and at most 3 at once. The countdown waits while the pointer or keyboard focus is on them.
     BoardUI is MIT licensed, Copyright (c) 2026 Mertcan Dundar Esmergul (BoardUI). */
  var TOAST_TIME = 5000, TOAST_LIMIT = 3;
  var toasts = [], toastHover = false, toastFocus = false, toastRegion = null;

  if (toolbar) {
    toastRegion = document.createElement("div");
    toastRegion.className = "cc-toasts";
    toastRegion.setAttribute("role", "region");
    toastRegion.setAttribute("aria-label", "Notifications");
    toastRegion.setAttribute("aria-live", "polite");
    document.body.appendChild(toastRegion);
    toastRegion.addEventListener("pointerenter", function () { toastHover = true; holdToasts(); });
    toastRegion.addEventListener("pointerleave", function () { toastHover = false; holdToasts(); });
    toastRegion.addEventListener("focusin", function () { toastFocus = true; holdToasts(); });
    toastRegion.addEventListener("focusout", function (e) {
      if (!toastRegion.contains(e.relatedTarget)) { toastFocus = false; holdToasts(); }
    });
  }

  function holdToasts() {
    toasts.forEach(function (t) {
      if (toastHover || toastFocus) stopToastTimer(t); else startToastTimer(t);
    });
  }
  function startToastTimer(t) {
    if (t.timer) return;
    t.startedAt = Date.now();
    t.timer = setTimeout(function () { dismissToast(t); }, t.left);
    t.bar.play();
  }
  function stopToastTimer(t) {
    if (!t.timer) return;
    clearTimeout(t.timer);
    t.timer = null;
    t.left = Math.max(0, t.left - (Date.now() - t.startedAt));
    t.bar.pause();
  }

  // Runs a change to the stack, then slides the other toasts from where they were to their new place.
  function moveToasts(change) {
    var before = toasts.map(function (t) { return { el: t.el, top: t.el.offsetTop + toastRegion.offsetTop }; });
    change();
    before.forEach(function (b) {
      var by = b.top - (b.el.offsetTop + toastRegion.offsetTop);
      if (by && b.el.isConnected && !b.el.classList.contains("is-leaving")) {
        b.el.animate([{ translate: "0 " + by + "px" }, { translate: "0 0" }], { duration: 300, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
      }
    });
  }

  function dismissToast(t) {
    var i = toasts.indexOf(t);
    if (i < 0) return;
    moveToasts(function () {
      toasts.splice(i, 1);
      stopToastTimer(t);
      // Out of the stack at once, so the others can close the gap while it fades.
      var top = t.el.offsetTop, height = toastRegion.offsetHeight;
      t.el.style.bottom = height - top - t.el.offsetHeight + "px";
      t.el.classList.add("is-leaving");
    });
    setTimeout(function () { t.el.remove(); }, 180);
    // A toast removed from under the pointer or focus sends no leave event.
    if (!toasts.length) toastHover = toastFocus = false;
  }

  function showToast(titleText, text) {
    var el = document.createElement("div");
    el.className = "cc-toast";
    el.innerHTML =
      '<span class="cc-toast__icon"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22ZM17.4571 9.45711L11 15.9142L6.79289 11.7071L8.20711 10.2929L11 13.0858L16.0429 8.04289L17.4571 9.45711Z"/></svg></span>' +
      '<div class="cc-toast__content"><p class="cc-toast__title">' + esc(titleText) + '</p><p class="cc-toast__text">' + esc(text) + "</p></div>" +
      '<button type="button" class="cc-toast__close" aria-label="Dismiss notification"><svg viewBox="0 0 10.8 10.8" width="10.8" height="10.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 2L8.8 8.8M8.8 2L2 8.8"/></svg></button>' +
      '<span class="cc-toast__bar" aria-hidden="true"></span>';
    toastRegion.style.setProperty("--cc-toolbar-height", toolbar.offsetHeight + "px"); // sits above the pack bar
    var t = { el: el, left: TOAST_TIME, timer: null };
    moveToasts(function () { toastRegion.appendChild(el); });
    t.bar = el.querySelector(".cc-toast__bar").animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: TOAST_TIME, fill: "forwards" });
    t.bar.pause(); // holdToasts() starts it together with the timer
    el.querySelector(".cc-toast__close").addEventListener("click", function () { dismissToast(t); });
    toasts.push(t);
    while (toasts.length > TOAST_LIMIT) dismissToast(toasts[0]);
    holdToasts();
  }

  /* ---------- The opened card (owned, or missing with its price) ---------- */

  var openedId = null; // the card that is open

  function slotInfo(id) {
    var slot = $all(".cc-slot[data-card]").filter(function (el) { return el.dataset.card === id; })[0];
    if (!slot) return null;
    var card = slot.querySelector(".cc-card");
    return {
      slot: slot,
      card: card,
      rarity: RARITY_ORDER.filter(function (r) { return card.classList.contains("cc-card--" + r); })[0],
      code: slot.querySelector(".cc-slot__label").textContent,
      name: card.querySelector(".cc-card__name").textContent,
      page: slot.dataset.page,
      pageLabel: slot.dataset.pageLabel
    };
  }

  // justBought: the card is dealt face down and turns over, like in a pack.
  function openCard(id, justBought) {
    var info = slotInfo(id);
    if (!info) return;
    var owned = !!ownedSet()[id];
    var cost = BUY_COST[info.rarity];
    var canBuy = state.points >= cost;
    var face;
    if (justBought) {
      face = flipCardHTML({ h: info.card.outerHTML }, 0);
    } else if (owned) {
      face = '<div class="cc-fit">' + info.card.outerHTML + "</div>";
    } else {
      face = '<div class="cc-open__missing">' +
        // Club and kit slots only say "Club" or "Home kit".
        (info.slot.querySelector(".cc-slot__name") ? "" : '<span class="cc-slot__name">' + esc(info.name) + "</span>") +
        info.slot.querySelector(".cc-slot__empty").innerHTML +
        '<p class="cc-open__cost">' + cost + " points</p>" +
        '<p class="cc-open__balance">You have ' + state.points.toLocaleString("en-CA") + "." +
          (canBuy ? "" : "<br>Open packs to earn " + (cost - state.points).toLocaleString("en-CA") + " more.") + "</p></div>";
    }
    openDialog(
      '<h2 class="cc-visually-hidden" id="cc-dialog-title">' + esc(info.name) + (owned ? "" : ", missing card") + "</h2>" +
      '<div class="cc-open">' + face +
        '<p class="cc-open__code"><img class="cc-code-dot" src="' + esc(dotSrc(info.rarity)) + '" alt="" width="7" height="8">' +
          esc(info.code) + " · " + title(info.rarity) + "</p>" +
        '<div class="cc-dialog__actions">' +
          (owned ? "" : '<button type="button" class="cc-btn cc-btn--primary cc-open__buy" data-cc-buy="' + esc(id) + '"' + (canBuy ? "" : " disabled") + ">Buy for " + cost + " points</button>") +
          (info.page ? '<a class="cc-btn" href="' + esc(info.page) + '">' + esc(info.pageLabel) + "</a>" : "") +
          '<button type="button" class="cc-btn" data-cc-close>Close</button>' +
        "</div></div>"
    );
    openedId = id;
    // The address of the open card, without adding a step to the Back button.
    history.replaceState(null, "", "#" + id);
    if (justBought) {
      playReveal();
      dialogBody.querySelector("[data-cc-close]").focus();
    }
  }

  function cardClosed() {
    if (toastRegion && toastRegion.parentNode === dialog) {
      toastRegion.classList.add("is-moved"); // no second entrance
      document.body.appendChild(toastRegion);
    }
    if (!openedId) return;
    var info = slotInfo(openedId);
    openedId = null;
    history.replaceState(null, "", location.pathname + location.search);
    if (info) info.slot.querySelector('[role="button"]').focus({ preventScroll: true });
  }

  function buyCard(id) {
    var info = slotInfo(id);
    if (!info || ownedSet()[id]) return;
    var cost = BUY_COST[info.rarity];
    if (state.points < cost) return;
    state.points -= cost;
    state.owned.push(id);
    save();
    render();
    openCard(id, true);
    // Only what is inside an open dialog can be seen and clicked: the toasts go along until it closes.
    toastRegion.classList.remove("is-moved");
    dialog.appendChild(toastRegion);
    showToast(
      info.name + " added to your collection",
      "−" + cost + " points · " + state.points.toLocaleString("en-CA") + " left"
    );
  }

  function clickedCard(target) {
    var side = target.closest && target.closest('.cc-slot [role="button"]');
    return side && side.closest(".cc-slot").dataset.card;
  }
  document.addEventListener("click", function (e) {
    var id = clickedCard(e.target);
    if (id) openCard(id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var id = clickedCard(e.target);
    if (id) { e.preventDefault(); openCard(id); }
  });

  // Opens the card in the address, with its slot in view behind it.
  function openFromAddress() {
    var id = decodeURIComponent(location.hash.slice(1));
    var info = id && slotInfo(id);
    if (!info) return;
    info.slot.scrollIntoView({ block: "center" });
    openCard(id);
  }

  /* ---------- Pack bar buttons ---------- */

  if (toolbar) {
    toolbar.addEventListener("click", function (e) {
      if (e.target.closest("[data-cc-open]")) openPack();
      if (e.target.closest("[data-cc-info]")) showPointsInfo();
      var dev = e.target.closest("[data-cc-dev]");
      if (dev && window.CC_DEV) {
        var what = dev.dataset.ccDev;
        if (what === "packs") { state.packs = MAX_PACKS; state.nextAt = null; }
        if (what === "points") state.points += 500;
        if (what === "reset") { localStorage.removeItem(STORAGE_KEY); state = fresh(); }
        tick(state, Date.now());
        save();
        render();
      }
    });
    // Load the card list in the background so the first pack opens instantly.
    setTimeout(function () { loadPool().catch(function () {}); }, 800);
  }

  /* ---------- Start ---------- */

  render();
  if (window.ResizeObserver) {
    var page = document.querySelector(".cc-page");
    if (page) new ResizeObserver(fitCards).observe(page);
  }
  window.addEventListener("resize", fitCards);
  if (dialog) {
    window.addEventListener("hashchange", openFromAddress);
    openFromAddress();
  }

  window.CC = { STORAGE_KEY: STORAGE_KEY, state: function () { return state; }, render: render };
})();
