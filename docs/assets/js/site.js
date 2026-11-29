/* Site behaviour: theme, navigation, search, progress, on-this-page. */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------------------------------------------------------------- theme */
  var root = document.documentElement;
  function setTheme(t) {
    root.dataset.theme = t;
    try { localStorage.setItem("aic-theme", t); } catch (e) {}
    var b = $("#themeBtn");
    if (b) b.textContent = t === "dark" ? "☀" : "◐";
  }
  var themeBtn = $("#themeBtn");
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      setTheme(root.dataset.theme === "dark" ? "light" : "dark");
    });
    themeBtn.textContent = root.dataset.theme === "dark" ? "☀" : "◐";
  }

  /* ------------------------------------------------------------- side nav */
  var menuBtn = $("#menuBtn");
  if (menuBtn) {
    menuBtn.addEventListener("click", function () {
      var open = document.body.classList.toggle("nav-open");
      menuBtn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", function (e) {
      if (!document.body.classList.contains("nav-open")) return;
      if (e.target.closest("#sidebar") || e.target.closest("#menuBtn")) return;
      document.body.classList.remove("nav-open");
      menuBtn.setAttribute("aria-expanded", "false");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        document.body.classList.remove("nav-open");
        menuBtn.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* --------------------------------------------------------------- search */
  var dlg = $("#searchDialog");
  var input = $("#searchInput");
  var results = $("#searchResults");
  var index = null;
  var sel = -1;
  var flat = [];

  function loadIndex() {
    if (index) return Promise.resolve(index);
    return new Promise(function (res) {
      if (window.SEARCH_INDEX) { index = window.SEARCH_INDEX; return res(index); }
      var s = document.createElement("script");
      s.src = "assets/js/search-data.js";
      s.onload = function () { index = window.SEARCH_INDEX || []; res(index); };
      s.onerror = function () { index = []; res(index); };
      document.head.appendChild(s);
    });
  }

  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }

  function highlight(text, q) {
    var safe = esc(text);
    var words = q.toLowerCase().split(/\s+/).filter(function (w) { return w.length > 1; });
    words.forEach(function (w) {
      var re = new RegExp("(" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig");
      safe = safe.replace(re, "<mark>$1</mark>");
    });
    return safe;
  }

  function snippet(text, q) {
    var low = text.toLowerCase();
    var at = low.indexOf(q.split(/\s+/)[0].toLowerCase());
    var start = Math.max(0, at - 60);
    return (start > 0 ? "…" : "") + text.slice(start, start + 190) + (text.length > start + 190 ? "…" : "");
  }

  function run(q) {
    q = q.trim();
    results.innerHTML = "";
    sel = -1;
    if (!q) {
      results.innerHTML = '<li class="search-empty">Type to search across every chapter and section.</li>';
      flat = [];
      return;
    }
    var words = q.toLowerCase().split(/\s+/).filter(Boolean);
    var hits = [];
    (index || []).forEach(function (rec) {
      var hay = (rec.h + " " + rec.t).toLowerCase();
      var score = 0;
      words.forEach(function (w) {
        if (rec.h.toLowerCase().indexOf(w) >= 0) score += 8;
        var n = hay.split(w).length - 1;
        score += Math.min(n, 6);
      });
      if (score > 0) hits.push({ rec: rec, score: score });
    });
    hits.sort(function (a, b) { return b.score - a.score; });
    hits = hits.slice(0, 24);
    flat = hits;
    if (!hits.length) {
      results.innerHTML = '<li class="search-empty">Nothing matched “' + esc(q) + '”. Try a shorter word, or browse the <a href="curriculum.html">curriculum</a>.</li>';
      return;
    }
    hits.forEach(function (h, i) {
      var li = document.createElement("li");
      var a = document.createElement("a");
      a.href = h.rec.p + ".html#" + h.rec.a;
      a.innerHTML = '<div class="sr-where">' + esc(h.rec.p.replace(/-/g, " ")) + "</div>" +
        '<div class="sr-title">' + highlight(h.rec.h, q) + "</div>" +
        '<div class="sr-snip">' + highlight(snippet(h.rec.t, q), q) + "</div>";
      a.dataset.i = String(i);
      li.appendChild(a);
      results.appendChild(li);
    });
  }

  function openSearch() {
    if (!dlg) return;
    loadIndex().then(function () {
      if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
      input.value = "";
      run("");
      input.focus();
    });
  }
  function closeSearch() {
    if (!dlg) return;
    if (typeof dlg.close === "function") dlg.close(); else dlg.removeAttribute("open");
  }

  ["#searchBtn", "#navSearch"].forEach(function (id) {
    var b = $(id);
    if (b) b.addEventListener("click", openSearch);
  });
  if ($("#searchClose")) $("#searchClose").addEventListener("click", closeSearch);
  if (input) {
    input.addEventListener("input", function () { run(input.value); });
    input.addEventListener("keydown", function (e) {
      var links = $$("#searchResults a");
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!links.length) return;
        sel += e.key === "ArrowDown" ? 1 : -1;
        sel = Math.max(0, Math.min(links.length - 1, sel));
        links.forEach(function (l) { l.classList.remove("sel"); });
        links[sel].classList.add("sel");
        links[sel].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter" && links.length) {
        e.preventDefault();
        (links[Math.max(0, sel)] || links[0]).click();
        closeSearch();
      }
    });
  }
  document.addEventListener("keydown", function (e) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key === "k")) {
      e.preventDefault();
      openSearch();
    }
  });

  /* ------------------------------------------------------------- progress */
  var KEY = "aic-progress";
  function getProgress() {
    try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; }
  }
  function setProgress(p) {
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
  }
  var bar = $("[data-complete]");
  if (bar) {
    var slug = bar.dataset.complete;
    var prog = getProgress();
    var btn = $("[data-mark]", bar);
    var lab = $("[data-mark-label]", bar);
    function paint() {
      var done = !!getProgress()[slug];
      bar.classList.toggle("is-done", done);
      btn.textContent = done ? "Completed — click to undo" : "Mark chapter as complete";
      lab.textContent = done ? "Saved in this browser." : "Progress is stored in this browser only.";
      markNav();
    }
    btn.addEventListener("click", function () {
      var p = getProgress();
      if (p[slug]) delete p[slug]; else p[slug] = 1;
      setProgress(p);
      paint();
    });
    paint();
  }
  function markNav() {
    var p = getProgress();
    $$(".nav-list a").forEach(function (a) {
      var href = a.getAttribute("href") || "";
      var key = href.replace(/\.html$/, "");
      if (p[key]) a.classList.add("nav-done"); else a.classList.remove("nav-done");
    });
  }
  markNav();

  /* --------------------------------------------------------- reading bar */
  var fill = $("#progressFill");
  if (fill) {
    var tick = function () {
      var h = document.documentElement;
      var max = h.scrollHeight - h.clientHeight;
      var pct = max > 0 ? (h.scrollTop / max) * 100 : 0;
      fill.style.width = Math.min(100, Math.max(0, pct)).toFixed(1) + "%";
    };
    document.addEventListener("scroll", tick, { passive: true });
    window.addEventListener("resize", tick);
    tick();
  }

  /* ------------------------------------------------------ on this page nav */
  var rail = $(".toc-rail");
  if (rail) {
    var links = $$("a", rail);
    var targets = links.map(function (a) { return document.getElementById(a.hash.slice(1)); }).filter(Boolean);
    if (targets.length && "IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          links.forEach(function (a) { a.classList.remove("active"); });
          var active = links.filter(function (a) { return a.hash.slice(1) === en.target.id; })[0];
          if (active) active.classList.add("active");
        });
      }, { rootMargin: "-15% 0px -70% 0px" });
      targets.forEach(function (t) { io.observe(t); });
    }
  }

  /* ---------------------------------------------------------- math render */
  document.addEventListener("DOMContentLoaded", function () {
    if (window.renderMathInElement) {
      window.renderMathInElement(document.body, {
        delimiters: [
          { left: "\\[", right: "\\]", display: true },
          { left: "\\(", right: "\\)", display: false }
        ],
        throwOnError: false,
        ignoredClasses: ["pseudo", "viz"]
      });
    }
  });
})();

/* glossary filter */
(function () {
  var input = document.getElementById("glossFilter");
  var table = document.getElementById("glossaryTable");
  if (!input || !table) return;
  var rows = Array.prototype.slice.call(table.querySelectorAll("tbody tr"));
  input.addEventListener("input", function () {
    var q = input.value.trim().toLowerCase();
    var shown = 0;
    rows.forEach(function (r) {
      var hit = !q || r.textContent.toLowerCase().indexOf(q) >= 0;
      r.style.display = hit ? "" : "none";
      if (hit) shown++;
    });
    var note = document.getElementById("glossCount");
    if (!note) {
      note = document.createElement("p");
      note.id = "glossCount";
      note.className = "viz-note";
      input.parentNode.insertBefore(note, input.nextSibling);
    }
    note.textContent = q ? shown + " of " + rows.length + " terms match “" + input.value + "”." : "";
  });
})();
