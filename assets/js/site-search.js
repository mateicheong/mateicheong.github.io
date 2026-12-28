/* Search box in the header. The list of names (layouts/_partials/search/index.html) is loaded the first time it is needed. */
(function () {
  var dialog = document.getElementById("site-search");
  var openButton = document.getElementById("site-search-open");
  if (!dialog || !openButton || !dialog.showModal) return;
  var input = document.getElementById("site-search-input");
  var results = document.getElementById("site-search-results");
  var note = document.getElementById("site-search-note");
  var HINT = "Players, coaches, clubs, seasons and competitions";
  var MOST = 30;
  var list = null, logos = [], loading = null, active = -1;

  /* "Miloš Veličković" -> "milos velickovic", so accents, capitals and punctuation don't matter. */
  function plain(text) {
    return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/ł/g, "l").replace(/ø/g, "o").replace(/đ/g, "d").replace(/ß/g, "ss").replace(/æ/g, "ae").replace(/œ/g, "oe")
      .replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }

  function load() {
    if (!loading) {
      loading = fetch(dialog.dataset.list).then(function (response) {
        if (!response.ok) throw new Error(response.status);
        return response.json();
      }).then(function (data) {
        logos = data.logos;
        list = data.list.map(function (e) {
          var name = plain(e.n);
          return { name: e.n, about: e.d, url: e.u, logo: logos[e.l], rank: e.r, plain: name, words: name.split(" "), more: plain(e.d).split(" ") };
        });
      }).catch(function (error) { loading = null; throw error; });
    }
    return loading;
  }

  /* Can the start of the word be typed with at most `most` mistakes (wrong, missing, extra or swapped letters)? */
  function near(typed, word, most) {
    var before, row = [], last = [], i, j;
    for (j = 0; j <= word.length; j++) last[j] = j;
    for (i = 1; i <= typed.length; i++) {
      row = [i];
      for (j = 1; j <= word.length; j++) {
        row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (typed[i - 1] === word[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      }
      before = last; last = row;
    }
    return Math.min.apply(null, last) <= most;
  }

  /* How well one typed word fits an entry; 0 is best, null is not at all. */
  function fit(word, entry, typos) {
    if (entry.words.indexOf(word) >= 0) return 0;
    if (entry.words.some(function (w) { return w.indexOf(word) === 0; })) return 1;
    if (word.length > 2 && entry.plain.indexOf(word) >= 0) return 4;
    if (entry.more.some(function (w) { return w.indexOf(word) === 0; })) return 6;
    if (typos && word.length > 3 && !/\d/.test(word)) {
      var most = word.length > 6 ? 2 : 1;
      if (entry.words.some(function (w) { return w[0] === word[0] && near(word, w, most); })) return 9;
      if (entry.words.some(function (w) { return near(word, w, 1); })) return 11;
    }
    return null;
  }

  function find(text) {
    var words = plain(text).split(" ").filter(Boolean), whole = words.join(" ");
    function search(typos) {
      var found = [];
      list.forEach(function (entry) {
        var score = 0;
        for (var i = 0; i < words.length; i++) {
          var one = fit(words[i], entry, typos);
          if (one === null) return;
          score += one;
        }
        if (entry.plain === whole) score -= 3;
        else if (entry.plain.indexOf(whole) === 0) score -= 1;
        found.push({ entry: entry, score: score });
      });
      return found.sort(function (a, b) {
        return a.score - b.score || a.entry.rank - b.entry.rank ||
          (/^\d{4} /.test(a.entry.name) && /^\d{4} /.test(b.entry.name) ? b.entry.name.slice(0, 4) - a.entry.name.slice(0, 4) : 0) ||
          a.entry.name.localeCompare(b.entry.name, "fr");
      });
    }
    var found = search(false);
    return found.length ? found : search(true);
  }

  function choose(index) {
    var links = results.children;
    if (links[active]) links[active].setAttribute("aria-selected", "false");
    active = index;
    if (links[active]) {
      links[active].setAttribute("aria-selected", "true");
      links[active].scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", links[active].id);
    } else input.removeAttribute("aria-activedescendant");
  }

  function show() {
    var text = input.value;
    results.textContent = "";
    choose(-1);
    input.setAttribute("aria-expanded", "false");
    if (!plain(text)) { note.textContent = HINT; return; }
    if (!list) { note.textContent = "Loading…"; return; }
    var found = find(text);
    if (!found.length) { note.textContent = "Nothing found for “" + text.trim() + "”"; return; }
    note.textContent = found.length > MOST ? "First " + MOST + " of " + found.length + " results" : found.length + (found.length === 1 ? " result" : " results");
    found.slice(0, MOST).forEach(function (one, index) {
      var link = document.createElement("a");
      link.className = "site-search__result";
      link.href = one.entry.url;
      link.id = "site-search-result-" + index;
      link.tabIndex = -1;
      link.setAttribute("role", "option");
      link.setAttribute("aria-selected", "false");
      var logo = document.createElement("span");
      logo.className = "site-search__logo";
      if (one.entry.logo) {
        var image = document.createElement("img");
        image.src = one.entry.logo;
        image.alt = "";
        logo.appendChild(image);
      }
      var words = document.createElement("span");
      words.className = "site-search__words";
      [["name", one.entry.name], ["about", one.entry.about]].forEach(function (part) {
        var line = document.createElement("span");
        line.className = "site-search__" + part[0];
        line.textContent = part[1];
        words.appendChild(line);
      });
      link.append(logo, words);
      results.appendChild(link);
    });
    results.scrollTop = 0;
    input.setAttribute("aria-expanded", "true");
    choose(0);
  }

  function open() {
    if (dialog.open) return;
    dialog.showModal();
    document.documentElement.classList.add("site-search-is-open");
    input.focus();
    input.select();
    show();
    load().then(show, function () { note.textContent = "The search couldn't load. Check your connection and try again."; });
  }

  openButton.addEventListener("click", open);
  openButton.addEventListener("pointerenter", function () { load().catch(function () {}); });
  document.getElementById("site-search-close").addEventListener("click", function () { dialog.close(); });
  dialog.addEventListener("click", function (event) { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", function () { document.documentElement.classList.remove("site-search-is-open"); });
  results.addEventListener("click", function (event) {
    /* A link to a place on the page you're already on doesn't load a new page. */
    if (event.target.closest("a") && !event.ctrlKey && !event.metaKey && !event.shiftKey) dialog.close();
  });
  input.addEventListener("input", show);
  input.addEventListener("keydown", function (event) {
    var count = results.children.length;
    if (event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (count) choose((active + (event.key === "ArrowDown" ? 1 : -1) + count) % count);
    } else if (event.key === "Enter" && results.children[active]) {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) window.open(results.children[active].href, "_blank", "noopener");
      else results.children[active].click();
    }
  });
  document.addEventListener("keydown", function (event) {
    var slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey;
    var k = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k";
    if (!slash && !k) return;
    if (document.querySelector("dialog[open]") || (slash && event.target.closest && event.target.closest("input, textarea, select, [contenteditable]"))) return;
    event.preventDefault();
    open();
  });
})();
