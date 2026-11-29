/* Interactive visualisations.
   Each block declares its own DOM, state and controls. Nothing here is decorative:
   every control changes the computation that is shown. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var registry = {};
  function reg(id, fn) { registry[id] = fn; }

  function el(tag, cls, html) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }
  function svgEl(tag, attrs) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) e.setAttribute(k, attrs[k]);
    return e;
  }
  function shell(root, title, sub) {
    root.innerHTML = "";
    var head = el("div", "viz-head",
      '<span class="viz-title">' + title + "</span>" +
      (sub ? '<span class="viz-sub">' + sub + "</span>" : ""));
    var body = el("div", "viz-body");
    root.appendChild(head); root.appendChild(body);
    return body;
  }
  function controls(parent) {
    var c = el("div", "viz-controls");
    parent.appendChild(c);
    return c;
  }
  function stage(parent) {
    var s = el("div", "viz-stage");
    parent.appendChild(s);
    return s;
  }
  function readout(parent) {
    var r = el("div", "viz-readout");
    parent.appendChild(r);
    return r;
  }
  function ro(parent, label) {
    var d = el("div", "ro", '<div class="ro-label">' + label + '</div><div class="ro-val"></div>');
    parent.appendChild(d);
    return d.querySelector(".ro-val");
  }
  function logBox(parent) {
    var l = el("div", "viz-log");
    parent.appendChild(l);
    return l;
  }
  function legend(parent, items) {
    var l = el("div", "legend");
    items.forEach(function (it) {
      l.appendChild(el("span", null, '<i style="background:' + it[1] + '"></i>' + it[0]));
    });
    parent.appendChild(l);
    return l;
  }

  /* ======================================================================
     1. SEARCH EXPLORER
     ====================================================================== */
  reg("search-explorer", function (root) {
    var body = shell(root, "Search explorer",
      "One graph, seven strategies. Watch the frontier decide everything.");

    var NODES = {
      S: { x: 60, y: 200 }, A: { x: 200, y: 90 }, B: { x: 200, y: 200 },
      C: { x: 150, y: 320 }, D: { x: 340, y: 140 }, E: { x: 300, y: 320 },
      F: { x: 470, y: 80 }, H: { x: 470, y: 260 }, G: { x: 580, y: 170 }
    };
    var EDGES = [["S", "A", 20], ["S", "B", 20], ["S", "C", 10], ["A", "D", 10],
      ["A", "F", 10], ["B", "D", 10], ["B", "E", 20], ["C", "E", 10],
      ["D", "F", 10], ["D", "H", 30], ["E", "H", 10], ["F", "G", 30], ["H", "G", 10]];
    var HEUR = {
      source: { S: 40, A: 90, B: 60, C: 90, D: 60, E: 80, F: 40, H: 40, G: 0 },
      admissible: { S: 35, A: 30, B: 35, C: 25, D: 35, E: 15, F: 25, H: 5, G: 0 },
      zero: { S: 0, A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, H: 0, G: 0 }
    };
    var ADJ = {};
    Object.keys(NODES).forEach(function (n) { ADJ[n] = []; });
    EDGES.forEach(function (e) {
      ADJ[e[0]].push([e[1], e[2]]);
      ADJ[e[1]].push([e[0], e[2]]);
    });
    Object.keys(ADJ).forEach(function (n) { ADJ[n].sort(function (a, b) { return a[0].localeCompare(b[0]); }); });

    var ctl = controls(body);
    var algo = el("select");
    [["bfs", "Breadth-first (BFS)"], ["ucs", "Uniform-cost (UCS)"], ["dfs", "Depth-first (DFS)"],
     ["dls", "Depth-limited (DLS)"], ["ids", "Iterative deepening (IDS)"],
     ["greedy", "Greedy best-first"], ["astar", "A*"]].forEach(function (o) {
      var op = el("option"); op.value = o[0]; op.textContent = o[1]; algo.appendChild(op);
    });
    ctl.appendChild(el("label", null, "Strategy "));
    ctl.appendChild(algo);

    var hsel = el("select");
    [["admissible", "Admissible heuristic"], ["source", "Deck heuristic (inadmissible)"], ["zero", "h = 0 (uniform-cost)"]]
      .forEach(function (o) { var op = el("option"); op.value = o[0]; op.textContent = o[1]; hsel.appendChild(op); });
    ctl.appendChild(el("label", null, "Heuristic "));
    ctl.appendChild(hsel);

    var dlim = el("input"); dlim.type = "number"; dlim.min = "1"; dlim.max = "6"; dlim.value = "2"; dlim.style.width = "3.4rem";
    var dlimWrap = el("label", null, "Depth limit ");
    dlimWrap.appendChild(dlim);
    ctl.appendChild(dlimWrap);

    var stepBtn = el("button", "btn btn--primary", "Step");
    var runBtn = el("button", "btn", "Run");
    var resetBtn = el("button", "btn", "Reset");
    ctl.appendChild(stepBtn); ctl.appendChild(runBtn); ctl.appendChild(resetBtn);

    var st = stage(body);
    var svg = svgEl("svg", { viewBox: "0 0 640 400", role: "img", "aria-label": "Weighted graph with nine nodes" });
    st.appendChild(svg);
    legend(body, [["unexpanded", "#dfe3ea"], ["in frontier", "#f0c063"],
      ["expanded", "#9aa3b2"], ["current", "#2f6f9e"], ["solution path", "#3f9a63"]]);

    var out = readout(body);
    var vFrontier = ro(out, "Frontier");
    var vExpanded = ro(out, "Expanded");
    var vCost = ro(out, "Path cost g(goal)");
    var vStatus = ro(out, "Status");
    var log = logBox(body);

    var S = null, timer = null;

    function heuristic(n) { return HEUR[hsel.value][n]; }

    function newNode(n, parent, g, depth) {
      return { n: n, parent: parent, g: g, depth: depth, h: heuristic(n),
               f: g + heuristic(n) };
    }

    function init() {
      clearInterval(timer); timer = null; runBtn.textContent = "Run";
      S = {
        algo: algo.value, hkey: hsel.value, limit: parseInt(dlim.value, 10) || 2,
        frontier: [], expanded: [], current: null, done: false, path: null,
        log: [], idsLimit: 0, idsRestart: true, generated: 0
      };
      if (S.algo === "ids") { S.idsLimit = 0; }
      S.frontier = [newNode("S", null, 0, 0)];
      S.generated = 1;
      say("Start: frontier = [S]");
      render();
    }

    function say(t) { S.log.push(t); if (S.log.length > 200) S.log.shift(); }

    function frontierLabel(nd) {
      var base = nd.n + "(g=" + nd.g;
      if (S.algo === "astar") base += ", h=" + nd.h + ", f=" + nd.f;
      else if (S.algo === "greedy") base += ", h=" + nd.h;
      return base + ")";
    }

    function popNext() {
      var f = S.frontier;
      if (!f.length) return null;
      if (S.algo === "dfs" || S.algo === "dls" || S.algo === "ids") return f.pop();
      if (S.algo === "bfs") return f.shift();
      // priority strategies
      var best = 0;
      for (var i = 1; i < f.length; i++) {
        var a = f[i], b = f[best];
        var ka = S.algo === "ucs" ? a.g : S.algo === "greedy" ? a.h : a.f;
        var kb = S.algo === "ucs" ? b.g : S.algo === "greedy" ? b.h : b.f;
        if (ka < kb || (ka === kb && a.n < b.n)) best = i;
      }
      return f.splice(best, 1)[0];
    }

    function inFrontier(n) {
      return S.frontier.some(function (x) { return x.n === n; });
    }

    function expand(nd) {
      var kids = ADJ[nd.n].slice();
      if (S.algo === "dfs" || S.algo === "dls" || S.algo === "ids") {
        // push in reverse so the alphabetically first child is expanded first
        for (var i = kids.length - 1; i >= 0; i--) push(kids[i], nd);
      } else {
        kids.forEach(function (k) { push(k, nd); });
      }
      function push(edge, parent) {
        var child = edge[0], cost = edge[1];
        if (S.algo === "dls" || S.algo === "ids") {
          if (parent.depth + 1 > (S.algo === "ids" ? S.idsLimit : S.limit)) return;
          var anc = parent, loop = false;
          while (anc) { if (anc.n === child) { loop = true; break; } anc = anc.parent; }
          if (loop) return;
        } else {
          if (S.expanded.indexOf(child) >= 0) return;
        }
        S.generated++;
        S.frontier.push(newNode(child, parent, parent.g + cost, parent.depth + 1));
      }
    }

    function reconstruct(nd) {
      var p = [], cur = nd;
      while (cur) { p.unshift(cur.n); cur = cur.parent; }
      return p;
    }

    function step() {
      if (S.done) return;
      var nd = popNext();
      if (!nd) {
        if (S.algo === "ids" && S.idsLimit < 8) {
          S.idsLimit++;
          S.frontier = [newNode("S", null, 0, 0)];
          S.expanded = [];
          S.log.push("— IDS: depth limit " + (S.idsLimit - 1) + " exhausted, restarting with limit " + S.idsLimit + " —");
          return;
        }
        S.done = true; say("Frontier empty. No solution reachable.");
        render(); return;
      }
      S.current = nd.n;
      if (nd.n === "G") {
        S.expanded.push(nd.n);
        S.done = true;
        S.path = reconstruct(nd);
        say("Goal G popped with g = " + nd.g + ". Path: " + S.path.join(" → "));
        render(); return;
      }
      if (S.expanded.indexOf(nd.n) < 0) S.expanded.push(nd.n);
      say("Expand " + frontierLabel(nd) + " → children of " + nd.n + ": " +
        ADJ[nd.n].map(function (k) { return k[0]; }).join(", "));
      expand(nd);
      render();
    }

    function render() {
      var pathSet = {};
      if (S.path) S.path.forEach(function (n) { pathSet[n] = 1; });
      svg.innerHTML = "";
      EDGES.forEach(function (e) {
        var a = NODES[e[0]], b = NODES[e[1]];
        var onPath = pathSet[e[0]] && pathSet[e[1]] &&
          Math.abs(S.path.indexOf(e[0]) - S.path.indexOf(e[1])) === 1;
        var line = svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y,
          stroke: onPath ? "#3f9a63" : "#c9ced8", "stroke-width": onPath ? 4 : 1.6 });
        svg.appendChild(line);
        var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        var t = svgEl("text", { x: mx, y: my - 4, "font-size": 11, fill: "#6b7385",
          "text-anchor": "middle", "font-family": "ui-monospace, monospace" });
        t.textContent = e[2];
        svg.appendChild(t);
      });
      Object.keys(NODES).forEach(function (n) {
        var p = NODES[n];
        var fill = "#dfe3ea", stroke = "#b6bcc7";
        if (S.expanded.indexOf(n) >= 0) { fill = "#9aa3b2"; stroke = "#7d8595"; }
        if (inFrontier(n)) { fill = "#f0c063"; stroke = "#c99a2e"; }
        if (n === S.current) { fill = "#2f6f9e"; stroke = "#1d4f74"; }
        if (pathSet[n]) { fill = "#3f9a63"; stroke = "#2b6b45"; }
        var c = svgEl("circle", { cx: p.x, cy: p.y, r: 19, fill: fill, stroke: stroke, "stroke-width": 2 });
        svg.appendChild(c);
        var lab = svgEl("text", { x: p.x, y: p.y + 5, "text-anchor": "middle", "font-size": 14,
          "font-weight": 600, fill: (n === S.current || pathSet[n]) ? "#fff" : "#2b303b",
          "font-family": "ui-sans-serif, system-ui" });
        lab.textContent = n;
        svg.appendChild(lab);
        if (heuristic(n) > 0) {
          var h = svgEl("text", { x: p.x, y: p.y - 25, "text-anchor": "middle", "font-size": 10,
            fill: "#8a5a12", "font-family": "ui-monospace, monospace" });
          h.textContent = "h=" + heuristic(n);
          svg.appendChild(h);
        }
      });

      vFrontier.textContent = S.frontier.map(frontierLabel).join("  ") || "—";
      vExpanded.textContent = S.expanded.join(" ") || "—";
      vCost.textContent = S.path ? String(S.path.reduce(function (acc, n, i) {
        if (i === 0) return 0;
        var a = S.path[i - 1], b = n, cost = null;
        EDGES.forEach(function (e) {
          if ((e[0] === a && e[1] === b) || (e[1] === a && e[0] === b)) cost = e[2];
        });
        return acc + (cost || 0);
      }, 0)) : "—";
      vStatus.textContent = S.done ? (S.path ? "Solved" : "Exhausted") : "Running";
      log.textContent = S.log.slice(-9).join("\n");
      log.scrollTop = log.scrollHeight;
      stepBtn.disabled = S.done;
      if (S.done) { clearInterval(timer); timer = null; runBtn.textContent = "Run"; }
    }

    algo.addEventListener("change", init);
    hsel.addEventListener("change", init);
    dlim.addEventListener("change", init);
    stepBtn.addEventListener("click", step);
    resetBtn.addEventListener("click", init);
    runBtn.addEventListener("click", function () {
      if (timer) { clearInterval(timer); timer = null; runBtn.textContent = "Run"; return; }
      runBtn.textContent = "Pause";
      timer = setInterval(function () { if (S.done) { clearInterval(timer); timer = null; runBtn.textContent = "Run"; } else step(); }, 620);
    });
    init();
  });

  /* ======================================================================
     2. MINIMAX / ALPHA-BETA
     ====================================================================== */
  reg("games-explorer", function (root) {
    var body = shell(root, "Minimax and alpha–beta explorer",
      "The tree from the in-class assignment. Step through it and watch bounds cut branches.");

    var LEAVES = [3, 8, 4, 6, 2, 9, 5, 7];
    // The assignment's tree does not alternate strictly: MAX, then two levels of MIN, then leaves.
    var TYPE = { root: "max", A: "min", B: "min", a1: "min", a2: "min", b1: "min", b2: "min" };

    var ctl = controls(body);
    var mode = el("select");
    [["minimax", "Minimax (no pruning)"], ["ab", "Alpha–beta pruning"]].forEach(function (o) {
      var op = el("option"); op.value = o[0]; op.textContent = o[1]; mode.appendChild(op);
    });
    ctl.appendChild(el("label", null, "Algorithm "));
    ctl.appendChild(mode);
    var order = el("select");
    [["ltr", "Move order: left to right"], ["promising", "Move order: promising first"], ["worst", "Move order: worst first"]]
      .forEach(function (o) { var op = el("option"); op.value = o[0]; op.textContent = o[1]; order.appendChild(op); });
    ctl.appendChild(order);
    var stepBtn = el("button", "btn btn--primary", "Step");
    var resetBtn = el("button", "btn", "Reset");
    ctl.appendChild(stepBtn); ctl.appendChild(resetBtn);

    var st = stage(body);
    var svg = svgEl("svg", { viewBox: "0 0 660 330", role: "img", "aria-label": "Minimax game tree" });
    st.appendChild(svg);
    legend(body, [["MAX node", "#2f6f9e"], ["MIN node", "#8a4b1f"], ["pruned", "#dcdcdc"], ["evaluated leaf", "#3f9a63"]]);
    var out = readout(body);
    var vAlpha = ro(out, "α / β at root");
    var vPruned = ro(out, "Branches pruned");
    var vDecision = ro(out, "Root value");
    var log = logBox(body);

    var S = null;

    function build() {
      if (order.value === "promising") return [8, 3, 6, 4, 9, 2, 7, 5];
      if (order.value === "worst") return [3, 8, 6, 4, 2, 9, 7, 5];
      return LEAVES.slice();
    }
    function layout() {
      var pos = { root: { x: 330, y: 34 } };
      pos.A = { x: 175, y: 118 }; pos.B = { x: 485, y: 118 };
      pos.a1 = { x: 90, y: 202 }; pos.a2 = { x: 260, y: 202 };
      pos.b1 = { x: 400, y: 202 }; pos.b2 = { x: 570, y: 202 };
      var xs = [50, 130, 220, 300, 360, 440, 530, 610];
      for (var i = 0; i < 8; i++) pos["l" + i] = { x: xs[i], y: 286 };
      return pos;
    }
    var EDGES = [["root", "A"], ["root", "B"], ["A", "a1"], ["A", "a2"],
      ["B", "b1"], ["B", "b2"], ["a1", "l0"], ["a1", "l1"], ["a2", "l2"], ["a2", "l3"],
      ["b1", "l4"], ["b1", "l5"], ["b2", "l6"], ["b2", "l7"]];

    function init() {
      S = { vals: build(), values: {}, events: [], at: -1, pruned: 0, alpha: -Infinity, beta: Infinity, cut: {}, done: false };
      var useAB = mode.value === "ab";
      var shadow = {};

      function rec(id, alpha, beta) {
        S.events.push({ t: "enter", id: id, alpha: alpha, beta: beta });
        if (TYPE[id] === undefined) {                       // leaf
          var v = S.vals[parseInt(id.slice(1), 10)];
          shadow[id] = v;
          S.events.push({ t: "leaf", id: id, v: v });
          return v;
        }
        var kids = EDGES.filter(function (e) { return e[0] === id; }).map(function (e) { return e[1]; });
        var isMax = TYPE[id] === "max";
        var best = isMax ? -Infinity : Infinity;
        for (var i = 0; i < kids.length; i++) {
          var v = rec(kids[i], alpha, beta);
          best = isMax ? Math.max(best, v) : Math.min(best, v);
          if (isMax) alpha = Math.max(alpha, best); else beta = Math.min(beta, best);
          shadow[id] = best;
          S.events.push({ t: "back", id: id, v: best, alpha: alpha, beta: beta });
          if (useAB && beta <= alpha) {
            var rest = kids.slice(i + 1);
            if (rest.length) {
              S.events.push({ t: "prune", ids: rest, at: id });
              rest.forEach(cutSubtree);
            }
            break;
          }
        }
        return best;
      }
      function cutSubtree(id) {
        S.events.push({ t: "cut", id: id });
        EDGES.filter(function (e) { return e[0] === id; }).map(function (e) { return e[1]; }).forEach(cutSubtree);
      }
      rec("root", -Infinity, Infinity);
      S.events.push({ t: "done", v: shadow.root });
      render();
    }

    function apply(ev) {
      if (!ev) return;
      if (ev.t === "leaf" || ev.t === "back") { S.values[ev.id] = ev.v; }
      if (ev.t === "prune") { S.pruned += ev.ids.length; }
      if (ev.t === "cut") { S.cut[ev.id] = 1; }
      if (ev.t === "done") { S.done = true; S.root = ev.v; }
      if (ev.alpha !== undefined) { S.alpha = ev.alpha; S.beta = ev.beta; }
    }
    function step() {
      if (S.at >= S.events.length - 1) return;
      S.at++;
      apply(S.events[S.at]);
      render();
    }

    function render() {
      var pos = layout();
      svg.innerHTML = "";
      EDGES.forEach(function (e) {
        var a = pos[e[0]], b = pos[e[1]];
        var cut = S.cut[e[1]];
        svg.appendChild(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y,
          stroke: cut ? "#dedede" : "#c9ced8", "stroke-width": cut ? 1 : 1.8,
          "stroke-dasharray": cut ? "4 4" : "0" }));
      });
      var seen = {};
      S.events.slice(0, S.at + 1).forEach(function (ev) { seen[ev.id] = 1; });

      Object.keys(pos).forEach(function (id) {
        var p = pos[id];
        var type = TYPE[id];
        var isLeaf = type === undefined;
        var val = S.values[id];
        var cut = S.cut[id];
        var fill = isLeaf ? "#e7e9ee" : (type === "max" ? "#2f6f9e" : "#8a4b1f");
        var stroke = isLeaf ? "#b6bcc7" : fill;
        if (isLeaf && seen[id] && !cut) { fill = "#3f9a63"; stroke = "#2b6b45"; }
        if (cut) { fill = "#e6e6e6"; stroke = "#d2d2d2"; }
        svg.appendChild(svgEl("circle", { cx: p.x, cy: p.y, r: id === "root" ? 22 : 18,
          fill: fill, stroke: stroke, "stroke-width": 2 }));
        var label;
        if (isLeaf) label = String(S.vals[parseInt(id.slice(1), 10)]);
        else if (val !== undefined) label = String(val);
        else label = type === "max" ? "MAX" : "MIN";
        var txt = svgEl("text", { x: p.x, y: p.y + 4, "text-anchor": "middle",
          "font-size": isLeaf ? 12 : (label.length > 2 ? 9 : 12), "font-weight": 700,
          fill: cut ? "#a5a5a5" : (isLeaf && !cut ? "#12301f" : "#fff"),
          "font-family": "ui-sans-serif, system-ui" });
        txt.textContent = label;
        svg.appendChild(txt);
      });

      vAlpha.textContent = fmt(S.alpha) + " / " + fmt(S.beta);
      vPruned.textContent = String(S.pruned);
      vDecision.textContent = S.root !== undefined ? String(S.root) : "—";
      log.textContent = S.events.slice(0, S.at + 1).slice(-9).map(function (ev) {
        if (ev.t === "enter") return "visit " + ev.id + "   (α=" + fmt(ev.alpha) + ", β=" + fmt(ev.beta) + ")";
        if (ev.t === "leaf") return "leaf " + ev.id + " = " + ev.v;
        if (ev.t === "back") return "return " + ev.id + " = " + ev.v;
        if (ev.t === "prune") return "PRUNE " + ev.ids.join(", ") + "   (β ≤ α at " + ev.at + ")";
        if (ev.t === "cut") return "   cut subtree " + ev.id;
        if (ev.t === "done") return "root value = " + ev.v;
        return "";
      }).join("\n");
      log.scrollTop = log.scrollHeight;
      stepBtn.disabled = S.at >= S.events.length - 1;
    }
    function fmt(x) { return x === Infinity ? "+∞" : x === -Infinity ? "−∞" : String(x); }

    mode.addEventListener("change", init);
    order.addEventListener("change", init);
    stepBtn.addEventListener("click", step);
    resetBtn.addEventListener("click", init);
    init();
  });

  /* ======================================================================
     3. LOGIC LAB — truth tables and unification
     ====================================================================== */
  reg("logic-lab", function (root) {
    var body = shell(root, "Logic lab", "Build a truth table, or unify two atomic sentences.");

    var ctl = controls(body);
    ctl.appendChild(el("label", null, "Formula over p, q, r — use &amp; | ~ -&gt; &lt;-&gt; and parentheses"));
    var inp = el("input"); inp.type = "text"; inp.value = "p -> q"; inp.style.minWidth = "16rem";
    ctl.appendChild(inp);

    var tableWrap = el("div");
    body.appendChild(tableWrap);
    var verdict = el("div", "viz-note");
    body.appendChild(verdict);

    function parse(src) {
      var s = src.replace(/\s+/g, "").replace(/<->/g, "↔").replace(/->/g, "→")
        .replace(/&/g, "∧").replace(/\|/g, "∨").replace(/~/g, "¬").replace(/!/g, "¬");
      var i = 0;
      function peek() { return s[i]; }
      function eat(ch) { if (s[i] === ch) { i++; return true; } return false; }
      function atom() {
        var c = peek();
        if (c === "(") { i++; var e = iff(); if (!eat(")")) throw new Error("missing )"); return e; }
        if (c === "¬") { i++; return { op: "not", a: atom() }; }
        if (c && "pqr".indexOf(c) >= 0) { i++; return { op: "var", v: c }; }
        if (c === "1" || c === "0") { i++; return { op: "const", v: c === "1" }; }
        throw new Error("unexpected '" + (c || "end") + "'");
      }
      function and_() { var l = atom(); while (peek() === "∧") { i++; l = { op: "and", a: l, b: atom() }; } return l; }
      function or_() { var l = and_(); while (peek() === "∨") { i++; l = { op: "or", a: l, b: and_() }; } return l; }
      function impl() { var l = or_(); if (peek() === "→") { i++; l = { op: "imp", a: l, b: impl() }; } return l; }
      function iff() { var l = impl(); while (peek() === "↔") { i++; l = { op: "iff", a: l, b: impl() }; } return l; }
      var tree = iff();
      if (i !== s.length) throw new Error("trailing input");
      return tree;
    }
    function evalTree(t, env) {
      switch (t.op) {
        case "var": return env[t.v];
        case "const": return t.v;
        case "not": return !evalTree(t.a, env);
        case "and": return evalTree(t.a, env) && evalTree(t.b, env);
        case "or": return evalTree(t.a, env) || evalTree(t.b, env);
        case "imp": return !evalTree(t.a, env) || evalTree(t.b, env);
        case "iff": return evalTree(t.a, env) === evalTree(t.b, env);
      }
    }
    function varsIn(t, acc) {
      acc = acc || {};
      if (!t) return acc;
      if (t.op === "var") acc[t.v] = 1;
      varsIn(t.a, acc); varsIn(t.b, acc);
      return acc;
    }

    function runTable() {
      tableWrap.innerHTML = "";
      var tree;
      try { tree = parse(inp.value); }
      catch (e) {
        verdict.textContent = "Could not parse: " + e.message + ". Try something like (p & q) -> r.";
        return;
      }
      var vs = Object.keys(varsIn(tree)).sort();
      if (!vs.length) { verdict.textContent = "The formula has no variables, so it has a single row."; }
      var rows = Math.pow(2, vs.length);
      var tbl = el("table");
      var head = "<tr>" + vs.map(function (v) { return "<th>" + v + "</th>"; }).join("") +
        "<th>formula</th></tr>";
      var bodyRows = "";
      var models = 0, allTrue = true, allFalse = true;
      for (var r = 0; r < rows; r++) {
        var env = {};
        vs.forEach(function (v, k) { env[v] = !!((r >> (vs.length - 1 - k)) & 1); });
        var val = evalTree(tree, env);
        if (val) { models++; allFalse = false; } else { allTrue = false; }
        bodyRows += "<tr>" + vs.map(function (v) {
          return '<td class="num">' + (env[v] ? "T" : "F") + "</td>";
        }).join("") + '<td class="' + (val ? "ok" : "no") + '">' + (val ? "T" : "F") + "</td></tr>";
      }
      tbl.innerHTML = "<thead>" + head + "</thead><tbody>" + bodyRows + "</tbody>";
      tableWrap.appendChild(el("div", "table-scroll")).appendChild(tbl);
      var kind = allTrue ? "a tautology (true in every model)" :
        allFalse ? "a contradiction (false in every model)" :
          "contingent — true in " + models + " of " + rows + " models";
      verdict.textContent = "This formula is " + kind + ".";
    }
    inp.addEventListener("input", runTable);
    runTable();

    // ---- unification
    var u = el("div", "box box--plain");
    u.innerHTML = '<span class="box-title">Unification stepper</span>' +
      '<p style="margin:.2rem 0 .6rem">Two atomic sentences; the tool computes the most general unifier.</p>';
    var urow = el("div", "viz-controls");
    var t1 = el("input"); t1.value = "Knows(John, x)"; t1.style.minWidth = "12rem";
    var t2 = el("input"); t2.value = "Knows(y, Mary)"; t2.style.minWidth = "12rem";
    var go = el("button", "btn btn--primary", "Unify");
    urow.appendChild(el("span", null, "A: ")); urow.appendChild(t1);
    urow.appendChild(el("span", null, "B: ")); urow.appendChild(t2);
    urow.appendChild(go);
    u.appendChild(urow);
    var uout = el("div", "viz-log"); uout.style.marginTop = ".6rem";
    u.appendChild(uout);
    body.appendChild(u);

    function tokenize(s) {
      return s.replace(/\s+/g, "").match(/[A-Za-z_][A-Za-z_0-9]*|[(),]/g) || [];
    }
    function parseTerm(toks, pos) {
      var t = toks[pos.i++];
      if (!t) throw new Error("unexpected end");
      if (t === "(" || t === ")" || t === ",") throw new Error("unexpected " + t);
      if (toks[pos.i] === "(") {
        pos.i++;
        var args = [];
        if (toks[pos.i] !== ")") {
          while (true) {
            args.push(parseTerm(toks, pos));
            if (toks[pos.i] === ",") { pos.i++; continue; }
            break;
          }
        }
        if (toks[pos.i] !== ")") throw new Error("missing )");
        pos.i++;
        return { kind: "compound", name: t, args: args };
      }
      if (/^[a-z]/.test(t)) return { kind: "var", name: t };
      return { kind: "const", name: t };
    }
    function show(t) {
      if (t.kind === "compound") return t.name + "(" + t.args.map(show).join(", ") + ")";
      return t.name;
    }
    function occurs(v, t, sub) {
      if (t.kind === "var") {
        if (t.name === v) return true;
        if (sub[t.name]) return occurs(v, sub[t.name], sub);
        return false;
      }
      if (t.kind === "compound") return t.args.some(function (a) { return occurs(v, a, sub); });
      return false;
    }
    function apply(t, sub) {
      if (t.kind === "var") return sub[t.name] ? apply(sub[t.name], sub) : t;
      if (t.kind === "compound") return { kind: "compound", name: t.name, args: t.args.map(function (a) { return apply(a, sub); }) };
      return t;
    }
    function unify(a, b, sub, steps) {
      a = apply(a, sub); b = apply(b, sub);
      if (a.kind === "var" && b.kind === "var" && a.name === b.name) {
        steps.push("both sides are the same variable " + a.name + " — nothing to do");
        return sub;
      }
      if (a.kind === "var") {
        if (occurs(a.name, b, sub)) { steps.push("occurs check fails: " + a.name + " occurs inside " + show(b)); return null; }
        sub[a.name] = b;
        steps.push("bind " + a.name + " ↦ " + show(b));
        return sub;
      }
      if (b.kind === "var") return unify(b, a, sub, steps);
      if (a.kind === "const" || b.kind === "const") {
        if (a.kind === "const" && b.kind === "const" && a.name === b.name) {
          steps.push("constants " + a.name + " and " + b.name + " match");
          return sub;
        }
        steps.push("cannot match " + show(a) + " with " + show(b));
        return null;
      }
      if (a.name !== b.name || a.args.length !== b.args.length) {
        steps.push("predicate or arity mismatch: " + a.name + "/" + a.args.length + " vs " + b.name + "/" + b.args.length);
        return null;
      }
      steps.push("same predicate " + a.name + "/" + a.args.length + ", unify arguments pairwise");
      for (var i = 0; i < a.args.length; i++) {
        var r = unify(a.args[i], b.args[i], sub, steps);
        if (!r) return null;
      }
      return sub;
    }

    go.addEventListener("click", function () {
      var steps = [];
      var out2;
      try {
        var pa = { i: 0 }, pb = { i: 0 };
        var ta = parseTerm(tokenize(t1.value), pa);
        var tb = parseTerm(tokenize(t2.value), pb);
        var sub = unify(ta, tb, {}, steps);
        if (!sub) { out2 = "Unification FAILS.\n\n" + steps.join("\n"); }
        else {
          var keys = Object.keys(sub);
          var mgu = keys.length ? "{" + keys.map(function (k) { return k + " ↦ " + show(apply(sub[k], sub)); }).join(", ") + "}" : "{} (empty substitution)";
          out2 = "Unification SUCCEEDS with MGU θ = " + mgu + "\n\n" + steps.join("\n");
        }
      } catch (e) { out2 = "Parse error: " + e.message; }
      uout.textContent = out2;
    });
    go.click();
  });

  /* ======================================================================
     4. BAYES LAB
     ====================================================================== */
  reg("bayes-lab", function (root) {
    var body = shell(root, "Bayesian network inference",
      "The sprinkler network. Choose a query and evidence; the tool enumerates the joint distribution.");

    var VARS = ["C", "S", "R", "W"];
    var NAMES = { C: "Cloudy", S: "Sprinkler", R: "Rain", W: "Wet grass" };
    // P(node = value | parents). Signature: cp(name, value, parent1, parent2).
    function cp(name, value, p1, p2) {
      var t;                                     // P(node = true | parents)
      if (name === "C") t = 0.5;
      else if (name === "S") t = p1 ? 0.1 : 0.5;
      else if (name === "R") t = p1 ? 0.8 : 0.2;
      else t = (p1 && p2) ? 0.99 : (p1 && !p2) ? 0.90 : (!p1 && p2) ? 0.90 : 0.0;
      return value ? t : 1 - t;
    }
    function prob(a) {
      return cp("C", a.C) * cp("S", a.S, a.C) * cp("R", a.R, a.C) * cp("W", a.W, a.S, a.R);
    }

    var ctl = controls(body);
    var q = el("select");
    VARS.forEach(function (v) { var o = el("option"); o.value = v; o.textContent = NAMES[v]; q.appendChild(o); });
    q.value = "R";
    ctl.appendChild(el("label", null, "Query ")); ctl.appendChild(q);

    var evs = {};
    ["C", "S", "W"].forEach(function (v) {
      var s = el("select");
      [["", "unobserved"], ["1", "true"], ["0", "false"]].forEach(function (o) {
        var op = el("option"); op.value = o[0]; op.textContent = NAMES[v] + " = " + o[1]; s.appendChild(op);
      });
      if (v === "S") s.value = "1";
      evs[v] = s;
      ctl.appendChild(s);
      s.addEventListener("change", run);
    });

    var st = stage(body);
    var svg = svgEl("svg", { viewBox: "0 0 420 230", role: "img", "aria-label": "Sprinkler Bayesian network" });
    st.appendChild(svg);
    var tableWrap = el("div"); body.appendChild(tableWrap);
    var out = readout(body);
    var vP = ro(out, "P(query | evidence)");
    var vT = ro(out, "Terms summed");
    var log = logBox(body);

    var POS = { C: { x: 210, y: 40 }, S: { x: 110, y: 130 }, R: { x: 310, y: 130 }, W: { x: 210, y: 205 } };
    var ARC = [["C", "S"], ["C", "R"], ["S", "W"], ["R", "W"]];

    function drawGraph(ev) {
      svg.innerHTML = "";
      ARC.forEach(function (a) {
        var p = POS[a[0]], c = POS[a[1]];
        svg.appendChild(svgEl("line", { x1: p.x, y1: p.y + 18, x2: c.x, y2: c.y - 18,
          stroke: "#b6bcc7", "stroke-width": 2 }));
      });
      VARS.forEach(function (v) {
        var p = POS[v];
        var e = ev[v];
        var fill = e === "1" ? "#3f9a63" : e === "0" ? "#8b2f2f" : "#dfe3ea";
        var txt = e === "1" ? "#fff" : e === "0" ? "#fff" : "#2b303b";
        svg.appendChild(svgEl("ellipse", { cx: p.x, cy: p.y, rx: 46, ry: 21, fill: fill,
          stroke: "#8b94a4", "stroke-width": 1.5 }));
        var t = svgEl("text", { x: p.x, y: p.y + 4, "text-anchor": "middle", "font-size": 12,
          "font-weight": 600, fill: txt, "font-family": "ui-sans-serif, system-ui" });
        t.textContent = NAMES[v] + (e ? "=" + (e === "1" ? "T" : "F") : "");
        svg.appendChild(t);
      });
    }

    function run() {
      var query = q.value;
      var ev = {};
      Object.keys(evs).forEach(function (k) { if (evs[k].value !== "") ev[k] = evs[k].value === "1"; });
      drawGraph({ C: evs.C.value === "" ? "" : evs.C.value, S: evs.S.value === "" ? "" : evs.S.value,
                  R: "", W: evs.W.value === "" ? "" : evs.W.value });
      var free = VARS.filter(function (v) { return v !== query && !(v in ev); });
      var rows = [], num = 0, den = 0;
      var n = Math.pow(2, free.length);
      for (var m = 0; m < n; m++) {
        var a = {};
        Object.keys(ev).forEach(function (k) { a[k] = ev[k]; });
        free.forEach(function (v, k) { a[v] = !!((m >> (free.length - 1 - k)) & 1); });
        var ptrue = prob(Object.assign({}, a, { [query]: true }));
        var pfalse = prob(Object.assign({}, a, { [query]: false }));
        num += ptrue; den += ptrue + pfalse;
        rows.push([a, ptrue, pfalse]);
      }
      var res = den > 0 ? num / den : NaN;
      vP.textContent = isFinite(res) ? res.toFixed(5) : "undefined";
      vT.textContent = String(rows.length);

      var html = "<table><thead><tr><th>assignment of hidden variables</th><th>" +
        NAMES[query] + "=T term</th><th>" + NAMES[query] + "=F term</th></tr></thead><tbody>";
      rows.forEach(function (r) {
        var desc = free.length ? free.map(function (v) { return v + "=" + (r[0][v] ? "T" : "F"); }).join(", ") : "(none)";
        html += "<tr><td><code>" + desc + "</code></td><td class='num'>" + r[1].toFixed(4) +
          "</td><td class='num'>" + r[2].toFixed(4) + "</td></tr>";
      });
      html += "</tbody></table>";
      tableWrap.innerHTML = "";
      tableWrap.appendChild(el("div", "table-scroll", html));
      log.textContent =
        "P(" + NAMES[query] + " | " + (Object.keys(ev).length ? Object.keys(ev).map(function (k) {
          return NAMES[k] + "=" + (ev[k] ? "T" : "F");
        }).join(", ") : "no evidence") + ")\n" +
        "= " + num.toFixed(5) + " / " + den.toFixed(5) + " = " + (isFinite(res) ? res.toFixed(5) : "—") +
        "\n\nSumming out " + (free.length ? free.map(function (v) { return NAMES[v]; }).join(", ") : "nothing") +
        " over " + rows.length + " term(s).";
    }
    q.addEventListener("change", run);
    run();
  });

  /* ======================================================================
     5. NEURAL LAB
     ====================================================================== */
  reg("neural-lab", function (root) {
    var body = shell(root, "Neuron and gradient-descent lab",
      "Change the activation, then watch gradient descent on a one-dimensional loss.");

    var ctl = controls(body);
    var act = el("select");
    [["sigmoid", "Sigmoid"], ["tanh", "tanh"], ["relu", "ReLU"], ["step", "Step"]].forEach(function (o) {
      var op = el("option"); op.value = o[0]; op.textContent = o[1]; act.appendChild(op);
    });
    ctl.appendChild(el("label", null, "Activation ")); ctl.appendChild(act);
    var wIn = el("input"); wIn.type = "range"; wIn.min = "-3"; wIn.max = "3"; wIn.step = "0.1"; wIn.value = "1";
    var bIn = el("input"); bIn.type = "range"; bIn.min = "-3"; bIn.max = "3"; bIn.step = "0.1"; bIn.value = "0";
    ctl.appendChild(el("label", null, "w ")); ctl.appendChild(wIn);
    ctl.appendChild(el("label", null, "b ")); ctl.appendChild(bIn);

    var st1 = stage(body);
    var svg1 = svgEl("svg", { viewBox: "0 0 520 200", role: "img", "aria-label": "Activation function plot" });
    st1.appendChild(svg1);
    var out1 = readout(body);
    var vz = ro(out1, "z = w·x + b at x = 1");
    var va = ro(out1, "activation(z)");

    function f(t, z) {
      if (t === "sigmoid") return 1 / (1 + Math.exp(-z));
      if (t === "tanh") return Math.tanh(z);
      if (t === "relu") return Math.max(0, z);
      return z >= 0 ? 1 : 0;
    }
    function drawAct() {
      var w = parseFloat(wIn.value), b = parseFloat(bIn.value), t = act.value;
      svg1.innerHTML = "";
      var W = 520, H = 200, pad = 30;
      var x0 = pad, x1 = W - pad, y0 = H - pad, y1 = pad;
      var xs = function (v) { return x0 + (v + 4) / 8 * (x1 - x0); };
      var ys = function (v) { return y0 + (v - (-0.2)) / 1.4 * (y1 - y0); };
      svg1.appendChild(svgEl("line", { x1: x0, y1: ys(0), x2: x1, y2: ys(0), stroke: "#c9ced8", "stroke-width": 1 }));
      svg1.appendChild(svgEl("line", { x1: xs(0), y1: y0, x2: xs(0), y2: y1, stroke: "#c9ced8", "stroke-width": 1 }));
      var d = "";
      for (var i = 0; i <= 160; i++) {
        var xv = -4 + (8 * i) / 160;
        var zv = w * xv + b;
        var yv = f(t, zv);
        d += (i ? "L" : "M") + xs(xv).toFixed(1) + "," + ys(yv).toFixed(1);
      }
      svg1.appendChild(svgEl("path", { d: d, fill: "none", stroke: "#2f6f9e", "stroke-width": 2.4 }));
      var t2 = svgEl("text", { x: xs(-3.9), y: y1 + 4, "font-size": 10, fill: "#6b7385" });
      t2.textContent = "z from −4 to 4";
      svg1.appendChild(t2);
      vz.textContent = (w * 1 + b).toFixed(2);
      va.textContent = f(t, w + b).toFixed(4);
    }
    [act, wIn, bIn].forEach(function (x) { x.addEventListener("input", drawAct); x.addEventListener("change", drawAct); });
    drawAct();

    // gradient descent
    var box = el("div", "box box--plain");
    box.innerHTML = '<span class="box-title">Gradient descent on J(w) = (w − 3)² + 1</span>' +
      '<p style="margin:.2rem 0 .6rem">The gradient is 2(w − 3). Each step does w ← w − η·2(w − 3).</p>';
    var row = el("div", "viz-controls");
    var lr = el("input"); lr.type = "range"; lr.min = "0.01"; lr.max = "1.2"; lr.step = "0.01"; lr.value = "0.1";
    var start = el("input"); start.type = "range"; start.min = "-6"; start.max = "8"; start.step = "0.5"; start.value = "-4";
    var stepB = el("button", "btn btn--primary", "Step"); var runB = el("button", "btn", "Run"); var rstB = el("button", "btn", "Reset");
    row.appendChild(el("label", null, "η ")); row.appendChild(lr);
    row.appendChild(el("label", null, "w₀ ")); row.appendChild(start);
    row.appendChild(stepB); row.appendChild(runB); row.appendChild(rstB);
    box.appendChild(row);
    var st2 = el("div", "viz-stage"); box.appendChild(st2);
    var svg2 = svgEl("svg", { viewBox: "0 0 520 220", role: "img", "aria-label": "Loss curve with descent path" });
    st2.appendChild(svg2);
    var out2 = readout(box);
    var vw = ro(out2, "w"); var vj = ro(out2, "J(w)"); var vit = ro(out2, "iteration"); var vg = ro(out2, "gradient");
    var lg = logBox(box);
    body.appendChild(box);

    var GD = { w: -4, it: 0, hist: [], timer: null };
    function J(w) { return (w - 3) * (w - 3) + 1; }
    function resetGD() {
      clearInterval(GD.timer); GD.timer = null; runB.textContent = "Run";
      GD.w = parseFloat(start.value); GD.it = 0; GD.hist = [{ w: GD.w, j: J(GD.w) }]; drawGD();
    }
    function stepGD() {
      var eta = parseFloat(lr.value);
      var g = 2 * (GD.w - 3);
      GD.w = GD.w - eta * g;
      GD.it++;
      if (Math.abs(GD.w) > 60) GD.w = Math.sign(GD.w) * 60;
      GD.hist.push({ w: GD.w, j: J(GD.w) });
      if (GD.hist.length > 120) GD.hist.shift();
      drawGD();
    }
    function drawGD() {
      svg2.innerHTML = "";
      var W = 520, H = 220, pad = 34;
      var xs = function (w) { return pad + (w + 7) / 16 * (W - 2 * pad); };
      var ys = function (j) { return H - pad - (j / 80) * (H - 2 * pad); };
      svg2.appendChild(svgEl("line", { x1: pad, y1: H - pad, x2: W - pad, y2: H - pad, stroke: "#c9ced8" }));
      svg2.appendChild(svgEl("line", { x1: xs(0), y1: pad, x2: xs(0), y2: H - pad, stroke: "#e6e9ee" }));
      var d = "";
      for (var i = 0; i <= 200; i++) {
        var w = -7 + (14 * i) / 200;
        d += (i ? "L" : "M") + xs(w).toFixed(1) + "," + ys(Math.min(J(w), 80)).toFixed(1);
      }
      svg2.appendChild(svgEl("path", { d: d, fill: "none", stroke: "#8a4b1f", "stroke-width": 2 }));
      GD.hist.forEach(function (h, k) {
        if (k === GD.hist.length - 1) return;
        svg2.appendChild(svgEl("circle", { cx: xs(h.w), cy: ys(Math.min(h.j, 80)), r: 2.4,
          fill: "#2f6f9e", opacity: Math.max(0.15, k / GD.hist.length) }));
      });
      var last = GD.hist[GD.hist.length - 1];
      svg2.appendChild(svgEl("circle", { cx: xs(last.w), cy: ys(Math.min(last.j, 80)), r: 5.5,
        fill: "#2f6f9e", stroke: "#fff", "stroke-width": 1.5 }));
      var lbl = svgEl("text", { x: xs(last.w), y: ys(Math.min(last.j, 80)) - 10, "font-size": 10,
        "text-anchor": "middle", fill: "#2b303b", "font-family": "ui-monospace, monospace" });
      lbl.textContent = "w=" + last.w.toFixed(2);
      svg2.appendChild(lbl);
      vw.textContent = GD.w.toFixed(3);
      vj.textContent = J(GD.w).toFixed(3);
      vit.textContent = String(GD.it);
      vg.textContent = (2 * (GD.w - 3)).toFixed(3);
      lg.textContent = GD.hist.slice(-5).map(function (h, k) {
        return "w=" + h.w.toFixed(3) + "  J=" + h.j.toFixed(3);
      }).join("\n") + (Math.abs(2 * (GD.w - 3)) < 1e-3 ? "\n\nConverged: gradient ≈ 0." : "");
    }
    stepB.addEventListener("click", stepGD);
    rstB.addEventListener("click", resetGD);
    lr.addEventListener("change", resetGD);
    start.addEventListener("change", resetGD);
    runB.addEventListener("click", function () {
      if (GD.timer) { clearInterval(GD.timer); GD.timer = null; runB.textContent = "Run"; return; }
      runB.textContent = "Pause";
      GD.timer = setInterval(function () {
        if (GD.it > 200) { clearInterval(GD.timer); GD.timer = null; runB.textContent = "Run"; return; }
        stepGD();
      }, 260);
    });
    resetGD();
  });

  /* ======================================================================
     boot
     ====================================================================== */
  function boot() {
    var nodes = document.querySelectorAll("[data-viz]");
    Array.prototype.forEach.call(nodes, function (n) {
      var id = n.getAttribute("data-viz");
      var fn = registry[id];
      if (!fn) {
        n.innerHTML = '<div class="viz-body"><div class="viz-note">This visualisation (' + id +
          ") is not available in this build.</div></div>";
        return;
      }
      try { fn(n); } catch (e) {
        n.innerHTML = '<div class="viz-body"><div class="viz-note">Could not start this visualisation: ' +
          (e && e.message ? e.message : e) + "</div></div>";
      }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
