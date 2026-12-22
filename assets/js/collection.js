/*
  Collection (card-collecting) section. Loaded only on /collection/ pages.

  - Shows owned cards, empty slots and progress counts.
  - Packs: one new pack every 10 minutes, up to 10 stored (the timer pauses while full),
    5 cards a pack, at least one of them Rare or better. New visitors start with 10 packs.
  - Points: every pack opened gives points, and duplicates turn into points automatically.
    Points buy any missing card (click an empty slot).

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
  // % per card in a pack. Rare, Epic and Legendary are deliberately scarcer than their share of all
  // cards, so pulling one feels special. If the first four cards of a pack are all Common, the last one is
  // drawn from Rare, Epic and Legendary only (same proportions), so Legendary is about one every 15 packs.
  var ODDS = { common: 81, rare: 12.5, epic: 5.5, legendary: 1 };
  var DUPLICATE_POINTS = { common: 5, rare: 15, epic: 40, legendary: 100 };
  var BUY_COST = { common: 20, rare: 50, epic: 120, legendary: 300 };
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
      var empty = slot.querySelector(".cc-slot__empty");
      if (empty) {
        if (has) { empty.removeAttribute("tabindex"); empty.removeAttribute("role"); }
        else { empty.setAttribute("tabindex", "0"); empty.setAttribute("role", "button"); }
      }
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

  function renderToolbar() {
    if (!toolbar) return;
    toolbar.querySelector("[data-cc-packs]").textContent = state.packs;
    toolbar.querySelector("[data-cc-points]").textContent = state.points.toLocaleString("en-CA");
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

  // rareOrBetter: leave Common out of the roll.
  function rollRarity(rareOrBetter) {
    var available = RARITY_ORDER.filter(function (r) { return pool.byRarity[r].length && !(rareOrBetter && r === "common"); });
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
      // Every pack has at least one Rare or better: the last card makes up for it if needed.
      var needsRare = n === CARDS_PER_PACK - 1 && cards.every(function (c) { return c.r === "common"; });
      var list = pool.byRarity[rollRarity(needsRare)];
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
      state.points += PACK_POINTS + dupPoints;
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
          '<a class="cc-reveal__code" href="' + esc(r.card.u) + '"><img class="cc-code-dot" src="' + esc(dotSrc(r.card.r)) +
          '" alt="' + esc(r.card.r.charAt(0).toUpperCase() + r.card.r.slice(1)) + '" width="7" height="8">' + esc(r.card.c) + "</a></div></div>";
      }).join("");

      openDialog(
        '<h2 class="cc-visually-hidden" id="cc-dialog-title">Pack opened</h2>' +
        '<div class="cc-reveal">' + items + "</div>" +
        '<p class="cc-dialog__points">+' + PACK_POINTS + " points for the pack" +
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

  /* ---------- Buying a missing card ---------- */

  function slotInfo(id) {
    var slot = document.querySelector('.cc-slot[data-card="' + id + '"]');
    if (!slot) return null;
    var card = slot.querySelector(".cc-card");
    var rarity = RARITY_ORDER.filter(function (r) { return card.classList.contains("cc-card--" + r); })[0];
    var name = slot.querySelector(".cc-slot__name");
    return {
      slot: slot,
      rarity: rarity,
      code: slot.querySelector(".cc-slot__label").textContent,
      name: name ? name.textContent : "",
      type: slot.querySelector(".cc-slot__type").textContent
    };
  }

  function askToBuy(id) {
    var info = slotInfo(id);
    if (!info || ownedSet()[id]) return;
    var cost = BUY_COST[info.rarity];
    var canBuy = state.points >= cost;
    openDialog(
      '<h2 class="cc-dialog__title" id="cc-dialog-title">Buy this card?</h2>' +
      '<div class="cc-buy">' +
        '<p class="cc-buy__code">' + esc(info.code) + "</p>" +
        (info.name ? '<p class="cc-buy__name">' + esc(info.name) + "</p>" : "") +
        '<p class="cc-buy__type">' + esc(info.type) + " · " + title(info.rarity) + "</p>" +
        '<p class="cc-buy__cost">' + cost + " points</p>" +
        '<p class="cc-buy__balance">You have ' + state.points.toLocaleString("en-CA") + " points" +
          (canBuy ? "" : ". Open packs to earn " + (cost - state.points) + " more.") + "</p>" +
      "</div>" +
      '<div class="cc-dialog__actions">' +
        '<button type="button" class="cc-btn cc-btn--primary" data-cc-buy="' + esc(id) + '"' + (canBuy ? "" : " disabled") + ">Buy for " + cost + " points</button>" +
        '<button type="button" class="cc-btn" data-cc-close>Cancel</button>' +
      "</div>"
    );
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
    var cardEl = info.slot.querySelector(".cc-card");
    openDialog(
      '<h2 class="cc-dialog__title" id="cc-dialog-title">Added to your collection</h2>' +
      '<div class="cc-buy__card"><div class="cc-fit">' + cardEl.outerHTML + "</div></div>" +
      '<p class="cc-dialog__points">−' + cost + " points · " + state.points.toLocaleString("en-CA") + " left</p>" +
      '<div class="cc-dialog__actions"><button type="button" class="cc-btn cc-btn--primary" data-cc-close>Done</button></div>'
    );
  }

  document.addEventListener("click", function (e) {
    var empty = e.target.closest(".cc-slot:not(.is-owned) .cc-slot__empty");
    if (empty) askToBuy(empty.closest(".cc-slot").dataset.card);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var empty = e.target.closest && e.target.closest(".cc-slot:not(.is-owned) .cc-slot__empty");
    if (empty) { e.preventDefault(); askToBuy(empty.closest(".cc-slot").dataset.card); }
  });

  /* ---------- Pack bar buttons ---------- */

  if (toolbar) {
    toolbar.addEventListener("click", function (e) {
      if (e.target.closest("[data-cc-open]")) openPack();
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

  window.CC = { STORAGE_KEY: STORAGE_KEY, state: function () { return state; }, render: render };
})();
