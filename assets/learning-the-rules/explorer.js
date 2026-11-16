/* Learning the Rules: interactive replay explorer.
   Plain JS, no build step, no dependencies. Everything shown is read from the
   frozen replay bundle exported by hypo/scripts/export_web.py (format:
   hypo/web/SCHEMA.md). Nothing is simulated or generated in the browser; the
   only derived values are arithmetic on recorded numbers (for example the
   macro score (IG + 2 P(goal)) / steps) and facts implied by the recorded
   decision times (a plan that ends early was cut short by a surprise).

   Mount points (see _projects/learning-the-rules.md):
     <div data-lr-hero data-base=".../data/" data-episode="lamp_gate-0" data-agent="search_eig_learned">
     <div data-lr-explorer data-base=".../data/" [data-tour]>
     <div data-lr-compare data-base=".../data/" data-episode="leave_plate-0" data-agents="a,b">
     <div data-lr-firstbelief data-base=".../data/" data-episode="leave_plate-0" data-agents="a,b">
     <div data-lr-motion>  (reduce-motion toggle) */
(function () {
  "use strict";

  var SVGNS = "http://www.w3.org/2000/svg";
  var CELL = 40;
  var BASE_FPS = 3;

  var AGENTS = {
    search_eig_learned: { name: "Search + fine-tuned 8B scorer", kind: "search" },
    search_eig: { name: "Search, no scorer", kind: "search" },
    reflection: { name: "Reflection, Qwen3-8B", kind: "llm" },
    policy_opus: { name: "Claude Opus 5.5 (choice only)", kind: "llm" },
    oracle: { name: "Oracle (knows the rules)", kind: "oracle" },
  };
  var ORDER = ["search_eig_learned", "search_eig", "reflection", "policy_opus", "oracle"];

  // Picker text. Deliberately says nothing about the hidden mechanism.
  var WORLDS = {
    "lamp_gate-0": { title: "World 1", challenge: "Plates and a switch light lamps. Use it to see how learned scoring changes which experiments the agent runs." },
    "second_press-0": { title: "World 2", challenge: "A small world with three switches: repeated interactions and hidden-state discovery." },
    "box_and_switch-1": { title: "World 3", challenge: "Several objects, including a pushable box: multi-object dependencies and planning." },
    "momentary_plate-5": { title: "World 4", challenge: "A plate and a pushable box: physical manipulation and temporary conditions." },
    "leave_plate-0": { title: "World 5", challenge: "Failure analysis: here the learned scorer's first beliefs are confidently wrong." },
  };

  // ---------- small DOM helpers (text always via textContent) ----------
  function setAttrs(e, attrs) {
    if (!attrs) return;
    for (var k in attrs) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === "text") e.textContent = attrs[k];
      else if (k === "on") for (var ev in attrs.on) e.addEventListener(ev, attrs.on[ev]);
      else e.setAttribute(k, attrs[k]);
    }
  }
  function append(e, kids) {
    if (kids == null) return e;
    if (!Array.isArray(kids)) kids = [kids];
    kids.forEach(function (k) {
      if (k == null || k === false) return;
      e.appendChild(typeof k === "string" ? document.createTextNode(k) : k);
    });
    return e;
  }
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    setAttrs(e, attrs);
    return append(e, kids);
  }
  function s(tag, attrs, parent) {
    var e = document.createElementNS(SVGNS, tag);
    setAttrs(e, attrs);
    if (parent) parent.appendChild(e);
    return e;
  }
  function clear(e) {
    while (e.firstChild) e.removeChild(e.firstChild);
  }
  function each(list, fn) {
    Array.prototype.forEach.call(list, fn);
  }

  var cache = {};
  function getJSON(url) {
    if (!cache[url])
      cache[url] = fetch(url).then(function (r) {
        if (!r.ok) throw new Error(r.status + " " + url);
        return r.json();
      });
    return cache[url];
  }
  function loadEpisode(base, id) {
    return getJSON(base + "episodes/" + id + ".json").then(prepare);
  }

  function pct(p) {
    if (p == null) return "–";
    if (p > 0 && p < 0.01) return "<1%";
    if (p < 1 && p > 0.99) return ">99%";
    return Math.round(p * 100) + "%";
  }
  function bits(g) {
    return g == null ? "–" : g.toFixed(2);
  }
  function plural(n, one, many) {
    return n + " " + (n === 1 ? one : many || one + "s");
  }
  function samePos(a, b) {
    return a && b && a[0] === b[0] && a[1] === b[1];
  }

  // ---------- preferences: reduced motion ----------
  var Motion = {
    reduce: false,
    subs: [],
    init: function () {
      var stored = null;
      try {
        stored = window.localStorage.getItem("lr-reduce-motion");
      } catch (e) {}
      if (stored === "1" || stored === "0") this.reduce = stored === "1";
      else this.reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      document.documentElement.classList.toggle("lr-reduce-motion", this.reduce);
    },
    set: function (v) {
      this.reduce = !!v;
      try {
        window.localStorage.setItem("lr-reduce-motion", v ? "1" : "0");
      } catch (e) {}
      document.documentElement.classList.toggle("lr-reduce-motion", this.reduce);
      this.subs.forEach(function (f) { f(v); });
    },
    on: function (f) {
      this.subs.push(f);
    },
  };

  // ---------- reading the recorded data ----------
  // Option names come from the agent's macro menu (hypo/agent/search_agent.py).
  function parseOption(name) {
    var m;
    if ((m = /^goal plan of a model \((.*)\)$/.exec(name || ""))) return { kind: "goal", rule: m[1] };
    if (name === "goal: walk with known physics") return { kind: "walk" };
    if (/^fallback: /.test(name || "")) return { kind: "fallback", label: name.slice(10) };
    if (/^walk to the goal/.test(name || "")) return { kind: "walk" };
    return { kind: "experiment", label: name };
  }
  function friendly(name) {
    var o = parseOption(name),
      m;
    if (o.kind === "goal") return "Try for the goal, assuming: " + o.rule;
    if (o.kind === "walk") return "Walk to the goal: known physics says the way is open";
    if (o.kind === "fallback") return "Built-in explorer: " + o.label;
    if ((m = /^interact (\w+) then (\w+)$/.exec(name))) return "Interact with " + m[1] + ", then with " + m[2];
    if ((m = /^interact (\w+)$/.exec(name))) return "Walk to " + m[1] + " and interact with it";
    if ((m = /^step on and off (\w+)$/.exec(name))) return "Step onto " + m[1] + " and off again";
    if ((m = /^push (\w+) onto (\w+)$/.exec(name))) return "Push " + m[1] + " onto " + m[2];
    if ((m = /^wait (\d+)$/.exec(name))) return "Wait " + plural(+m[1], "step");
    if ((m = /^bump (\w+)$/.exec(name))) return "Walk into the door " + m[1] + " (a bump)";
    return name;
  }
  function score(o) {
    return (o.gain + 2 * o.p_goal) / o.cost;
  }
  function chosenOf(d) {
    return d && d.options ? d.options.filter(function (o) { return o.chosen; })[0] || null : null;
  }

  // English door rules -> structure, for display and description length.
  var RULE_RE = /^(When (?:the agent interacts with|the agent steps onto|the agent bumps into) \w+|When \w+ (?:becomes pressed|is released)|Every step)(?:, if (.+?))?, (set \w+\.\w+ to \w+|toggle \w+\.\w+)(?: after (\d+) steps)?\.$/;
  function parseRules(text) {
    var out = [];
    (text || "").split("\n").forEach(function (line) {
      var m = RULE_RE.exec(line.trim());
      if (!m) {
        out.push({ raw: line, ok: false });
        return;
      }
      var conds = m[2] ? m[2].split(" and ") : [];
      out.push({ raw: line, ok: true, when: m[1], conds: conds, then: m[3], after: m[4] ? +m[4] : 0 });
    });
    return out;
  }
  // Description length as in hypo/dsl/rules.py: Rule.size = 1 + |IF| + |THEN| + (AFTER ? 1 : 0).
  function descLength(rules) {
    var n = 0;
    for (var i = 0; i < rules.length; i++) {
      if (!rules[i].ok) return null;
      n += 1 + rules[i].conds.length + 1 + (rules[i].after ? 1 : 0);
    }
    return n;
  }
  function normRuleSet(text) {
    return (Array.isArray(text) ? text : (text || "").split("\n"))
      .map(function (x) { return x.trim(); })
      .filter(Boolean)
      .sort()
      .join("\n");
  }

  // Precompute macro segments: a decision at t covers frames t+1 .. next decision.
  // The agent keeps executing a macro while each observation equals the most
  // probable predicted one, and decides again on a surprise. So a macro that
  // ends before its planned length was contradicted by the observation at its
  // last frame (hypo/agent/search_agent.py, `expect`).
  function prepare(ep) {
    if (ep._prepared) return ep;
    Object.keys(ep.agents).forEach(function (id) {
      var a = ep.agents[id];
      var meta = AGENTS[id] || { kind: "llm" };
      a.id = id;
      a.kind = meta.kind;
      var last = a.frames.length - 1;
      a.segments = a.decisions.map(function (d, i) {
        var next = a.decisions[i + 1];
        var end = next ? next.t : last;
        var ch = chosenOf(d);
        var planned = ch ? ch.cost : null;
        if (planned == null) {
          var m = /\((\d+) steps?[,)]/.exec(d.text || "");
          if (m) planned = +m[1];
        }
        var kind = parseOption(ch ? ch.name : d.text).kind;
        var tracks = a.kind === "search" && !!ch; // macros scored from the pool carry a prediction
        return {
          i: i,
          d: d,
          start: d.t,
          end: end,
          planned: planned,
          kind: kind,
          tracks: tracks,
          interrupted: !!(tracks && next && planned != null && next.t < d.t + planned),
        };
      });
      // per-frame: cumulative exploration statistics
      var seen = {},
        cells = 0,
        inter = 0,
        resets = 0;
      a.frames.forEach(function (fr) {
        var key = fr.agent.join(",");
        if (!seen[key]) {
          seen[key] = 1;
          cells++;
        }
        if (fr.action === "interact") inter++;
        if (fr.action === "reset") resets++;
        fr._cells = cells;
        fr._inter = inter;
        fr._resets = resets;
      });
    });
    ep.types = {};
    ep.world.objects.forEach(function (o) {
      ep.types[o.id] = o.type;
    });
    ep._prepared = true;
    return ep;
  }
  // The decision in force when looking at frame k (made after observing frame k or earlier).
  function segAt(a, k) {
    var seg = null;
    for (var i = 0; i < a.segments.length; i++) {
      if (a.segments[i].start <= k) seg = a.segments[i];
      else break;
    }
    return seg;
  }
  // The macro whose action produced frame k.
  function execSegAt(a, k) {
    for (var i = 0; i < a.segments.length; i++) {
      var g = a.segments[i];
      if (g.start < k && k <= g.end) return g;
    }
    return null;
  }
  // Did the observation at frame k match what the plan's most probable outcome predicted?
  function observationStatus(a, k) {
    if (k === 0 || a.kind !== "search") return null;
    var g = execSegAt(a, k);
    if (!g || !g.tracks) return null;
    if (g.interrupted && k === g.end) return { kind: "contradicted", seg: g };
    if (k < g.end) return { kind: "matched", seg: g };
    return { kind: "complete", seg: g };
  }

  // ---------- object physics (what the agent is told) ----------
  function physicsText(type, id) {
    switch (type) {
      case "door":
        return "Door " + id + ". Visible: open or closed. While closed it blocks the way; walking into it counts as a bump. What opens it is the hidden mechanism.";
      case "switch":
        return "Switch " + id + ". Visible: on or off. The agent can stand on it and interact. What it does, if anything, is hidden.";
      case "lamp":
        return "Lamp " + id + ". Visible: on or off. The agent can stand on it and interact. What changes it is hidden.";
      case "plate":
        return "Plate " + id + ". Known physics: it is pressed while the agent or a box stands on it. What pressing does is hidden.";
      case "box":
        return "Box " + id + ". Known physics: walking into it pushes it one cell, if the cell behind is free.";
      case "key":
        return "Key " + id + ". Once picked up it leaves the board and is carried. Whether and how it can be picked up is hidden.";
      case "goal":
        return "The goal. Reaching it ends the episode.";
      case "agent":
        return "The agent. It knows the layout and how movement works, but not the rules.";
    }
    return id;
  }

  // ---------- world drawing ----------
  function drawObject(g, type, x, y, st, pressed) {
    var X = x * CELL,
      Y = y * CELL,
      cx = X + CELL / 2,
      cy = Y + CELL / 2;
    if (type === "plate") {
      s("rect", { x: X + 7, y: Y + 7, width: CELL - 14, height: CELL - 14, rx: 4, fill: pressed ? "var(--lr-plate-on)" : "var(--lr-plate)" }, g);
      s("rect", { x: X + 11, y: Y + 11, width: CELL - 22, height: CELL - 22, rx: 2, fill: "none", stroke: pressed ? "var(--lr-plate)" : "var(--lr-plate-on)", "stroke-width": 1, opacity: 0.6 }, g);
    } else if (type === "switch") {
      var on = !!st.on;
      s("rect", { x: cx - 12, y: cy - 7, width: 24, height: 14, rx: 7, fill: on ? "var(--lr-switch-on)" : "var(--lr-switch-track)" }, g);
      s("circle", { cx: on ? cx + 5 : cx - 5, cy: cy, r: 5, fill: "var(--lr-knob)" }, g);
    } else if (type === "lamp") {
      if (st.on) s("circle", { cx: cx, cy: cy, r: 16, fill: "var(--lr-lamp-on)", opacity: 0.25 }, g);
      s("circle", { cx: cx, cy: cy - 2, r: 9, fill: st.on ? "var(--lr-lamp-on)" : "var(--lr-lamp-off)", stroke: "var(--lr-plate-on)", "stroke-width": st.on ? 0 : 1 }, g);
      s("rect", { x: cx - 4, y: cy + 7, width: 8, height: 4, rx: 1, fill: "var(--lr-plate-on)" }, g);
    } else if (type === "door") {
      if (st.open) {
        s("rect", { x: X + 3, y: Y + 3, width: CELL - 6, height: CELL - 6, rx: 3, fill: "var(--lr-door-open)" }, g);
        s("rect", { x: X + 3, y: Y + 3, width: 6, height: CELL - 6, rx: 2, fill: "var(--lr-door)" }, g);
      } else {
        s("rect", { x: X + 3, y: Y + 3, width: CELL - 6, height: CELL - 6, rx: 3, fill: "var(--lr-door)" }, g);
        s("line", { x1: cx, y1: Y + 7, x2: cx, y2: Y + CELL - 7, stroke: "var(--lr-floor)", "stroke-width": 1.5, opacity: 0.5 }, g);
        s("circle", { cx: cx + 7, cy: cy, r: 2.2, fill: "var(--lr-floor)" }, g);
      }
    } else if (type === "box") {
      s("rect", { x: X + 6, y: Y + 6, width: CELL - 12, height: CELL - 12, rx: 3, fill: "var(--lr-box)" }, g);
      s("path", { d: "M" + (X + 9) + " " + (Y + 9) + "L" + (X + CELL - 9) + " " + (Y + CELL - 9) + "M" + (X + CELL - 9) + " " + (Y + 9) + "L" + (X + 9) + " " + (Y + CELL - 9), stroke: "var(--lr-box-line)", "stroke-width": 2, "stroke-linecap": "round" }, g);
    } else if (type === "key") {
      s("circle", { cx: cx - 6, cy: cy, r: 6, fill: "none", stroke: "var(--lr-key)", "stroke-width": 3 }, g);
      s("path", { d: "M" + cx + " " + cy + "H" + (cx + 12) + "M" + (cx + 8) + " " + cy + "v5M" + (cx + 12) + " " + cy + "v4", stroke: "var(--lr-key)", "stroke-width": 3, "stroke-linecap": "round", fill: "none" }, g);
    }
  }
  function drawGoal(g, x, y) {
    var X = x * CELL,
      Y = y * CELL;
    s("rect", { x: X + 2, y: Y + 2, width: CELL - 4, height: CELL - 4, rx: 5, fill: "var(--lr-goal)", opacity: 0.16 }, g);
    s("line", { x1: X + 14, y1: Y + 9, x2: X + 14, y2: Y + 32, stroke: "var(--lr-goal)", "stroke-width": 2.5, "stroke-linecap": "round" }, g);
    s("path", { d: "M" + (X + 15) + " " + (Y + 9) + "L" + (X + 29) + " " + (Y + 14) + "L" + (X + 15) + " " + (Y + 20) + "Z", fill: "var(--lr-goal)" }, g);
  }
  function drawWall(g, x, y) {
    s("rect", { x: x * CELL, y: y * CELL, width: CELL, height: CELL, fill: "var(--lr-wall)" }, g);
  }
  function drawAgent(g, x, y, done) {
    var cx = x * CELL + CELL / 2,
      cy = y * CELL + CELL / 2;
    s("circle", { cx: cx, cy: cy, r: 15, fill: "none", stroke: "var(--lr-agent)", "stroke-width": 1.5, opacity: 0.35 }, g);
    s("circle", { cx: cx, cy: cy, r: 11, fill: "var(--lr-agent)", stroke: "var(--lr-agent-ring)", "stroke-width": 2 }, g);
    if (done) s("path", { d: "M" + (cx - 5) + " " + cy + "l3.5 3.5l6.5 -7", stroke: "#fff", "stroke-width": 2.2, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
    else {
      s("circle", { cx: cx - 3.5, cy: cy - 2, r: 1.6, fill: "#fff" }, g);
      s("circle", { cx: cx + 3.5, cy: cy - 2, r: 1.6, fill: "#fff" }, g);
    }
  }

  // Board: an <svg> plus an object tooltip. opts.path draws the trajectory.
  function Board(parent, opts) {
    this.opts = opts || {};
    this.wrap = h("div", { class: "lr-boardwrap" });
    this.svg = s("svg", { class: "lr-board", role: "img", preserveAspectRatio: "xMidYMid meet" });
    this.tip = h("div", { class: "lr-otip", role: "tooltip", hidden: "hidden" });
    append(this.wrap, [this.svg, this.tip]);
    parent.appendChild(this.wrap);
    var self = this;
    this.wrap.addEventListener("pointerleave", function () { self.hideTip(); });
    document.addEventListener("pointerdown", function (e) {
      if (!self.wrap.contains(e.target)) self.hideTip();
    });
  }
  Board.prototype.hideTip = function () {
    this.tip.setAttribute("hidden", "hidden");
    this._tipFor = null;
  };
  Board.prototype.showTip = function (hit, text) {
    this.tip.textContent = text;
    this.tip.removeAttribute("hidden");
    var wr = this.wrap.getBoundingClientRect(),
      hr = hit.getBoundingClientRect();
    var tw = this.tip.offsetWidth,
      th = this.tip.offsetHeight;
    var x = hr.left - wr.left + hr.width / 2 - tw / 2;
    x = Math.max(0, Math.min(x, wr.width - tw));
    var y = hr.top - wr.top - th - 6;
    if (y < 0) y = hr.bottom - wr.top + 6;
    this.tip.style.left = x + "px";
    this.tip.style.top = y + "px";
  };
  Board.prototype.render = function (ep, frames, k, prevShown, label) {
    var svg = this.svg,
      world = ep.world,
      types = ep.types,
      self = this;
    clear(svg);
    this.hideTip();
    var W = world.width,
      H = world.height;
    svg.setAttribute("viewBox", "0 0 " + W * CELL + " " + H * CELL);
    var fr = frames[k];
    var prev = k > 0 ? frames[k - 1] : null;

    var grid = s("g", { stroke: "var(--lr-gridline)", "stroke-width": 1 }, svg);
    for (var i = 1; i < W; i++) s("line", { x1: i * CELL, y1: 0, x2: i * CELL, y2: H * CELL }, grid);
    for (var j = 1; j < H; j++) s("line", { x1: 0, y1: j * CELL, x2: W * CELL, y2: j * CELL }, grid);

    // explored cells: every cell the agent has stood on so far
    var visited = {};
    for (var t = 0; t <= k; t++) visited[frames[t].agent.join(",")] = 1;
    var vg = s("g", {}, svg);
    Object.keys(visited).forEach(function (kk) {
      var p = kk.split(",").map(Number);
      s("rect", { x: p[0] * CELL + 1, y: p[1] * CELL + 1, width: CELL - 2, height: CELL - 2, rx: 3, fill: "var(--lr-visit)", opacity: 0.13 }, vg);
    });

    var wg = s("g", {}, svg);
    world.walls.forEach(function (p) { drawWall(wg, p[0], p[1]); });
    drawGoal(s("g", {}, svg), world.goal[0], world.goal[1]);

    var boxPos = [];
    Object.keys(fr.objects).forEach(function (id) {
      if (types[id] === "box" && fr.objects[id].pos) boxPos.push(fr.objects[id].pos);
    });
    var og = s("g", {}, svg);
    var order = { plate: 0, switch: 1, lamp: 1, key: 1, door: 2, box: 3 };
    var ids = Object.keys(fr.objects).sort(function (a, b) {
      return (order[types[a]] || 0) - (order[types[b]] || 0);
    });
    ids.forEach(function (id) {
      var st = fr.objects[id];
      if (!st.pos) return;
      var pressed = types[id] === "plate" && (samePos(fr.agent, st.pos) || boxPos.some(function (b) { return samePos(b, st.pos); }));
      drawObject(og, types[id], st.pos[0], st.pos[1], st, pressed);
    });

    // trajectory: the path so far (a reset restarts the line)
    if (this.opts.path && k > 0) {
      var pg = s("g", { fill: "none", stroke: "var(--lr-path)", "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round", opacity: 0.55 }, svg);
      var pts = [];
      var flush = function () {
        if (pts.length > 1) s("polyline", { points: pts.join(" ") }, pg);
        pts = [];
      };
      for (var u = 0; u <= k; u++) {
        if (frames[u].action === "reset") flush();
        pts.push(frames[u].agent[0] * CELL + CELL / 2 + "," + (frames[u].agent[1] * CELL + CELL / 2));
      }
      flush();
    }

    var lg = s("g", { "font-size": 8.5, fill: "var(--lr-cell-label)", "font-weight": 600, stroke: "var(--lr-floor)", "stroke-width": 2.5, "paint-order": "stroke", "stroke-linejoin": "round" }, svg);
    ids.forEach(function (id) {
      var st = fr.objects[id];
      if (st.pos) s("text", { x: st.pos[0] * CELL + 3, y: st.pos[1] * CELL + 10, text: id }, lg);
    });

    // visible state changes caused by this step
    if (prev && prevShown) {
      ids.forEach(function (id) {
        var a = fr.objects[id],
          b = prev.objects[id];
        if (!a || !b || !a.pos) return;
        if (a.on !== b.on || a.open !== b.open)
          s("circle", { class: "lr-pulse", cx: a.pos[0] * CELL + CELL / 2, cy: a.pos[1] * CELL + CELL / 2, r: 17, fill: "none", stroke: "var(--lr-pulse)", "stroke-width": 2.5 }, svg);
      });
    }
    // changed objects keep a static ring, so the change is visible without motion
    if (prev) {
      ids.forEach(function (id) {
        var a = fr.objects[id],
          b = prev.objects[id];
        if (!a || !b || !a.pos) return;
        if (a.on !== b.on || a.open !== b.open)
          s("rect", { x: a.pos[0] * CELL + 1.5, y: a.pos[1] * CELL + 1.5, width: CELL - 3, height: CELL - 3, rx: 5, fill: "none", stroke: "var(--lr-pulse)", "stroke-width": 1.5, "stroke-dasharray": "3 2.5" }, svg);
      });
    }
    drawAgent(s("g", {}, svg), fr.agent[0], fr.agent[1], fr.done);

    // hover / focus / tap targets with the known physics of each thing
    if (!this.opts.noTips) {
      var hg = s("g", {}, svg);
      var target = function (x, y, text, name) {
        var r = s("rect", { class: "lr-ohit", x: x * CELL, y: y * CELL, width: CELL, height: CELL, tabindex: 0, role: "button", "aria-label": name }, hg);
        var show = function () { self.showTip(r, text); };
        r.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") show(); });
        r.addEventListener("click", show);
        r.addEventListener("focus", show);
        r.addEventListener("blur", function () { self.hideTip(); });
      };
      var cellText = {};
      var addText = function (p, text) {
        var key = p.join(",");
        cellText[key] = cellText[key] ? cellText[key] + " " + text : text;
      };
      ids.forEach(function (id) {
        var st = fr.objects[id];
        if (st.pos) addText(st.pos, physicsText(types[id], id));
      });
      addText(world.goal, physicsText("goal"));
      addText(fr.agent, physicsText("agent"));
      Object.keys(cellText).forEach(function (key) {
        var p = key.split(",").map(Number);
        target(p[0], p[1], cellText[key], cellText[key].split(".")[0]);
      });
    }
    var d1 = fr.objects.D1;
    svg.setAttribute("aria-label", (label ? label + ". " : "") + "Step " + fr.t + ". Agent at column " + fr.agent[0] + ", row " + fr.agent[1] + ". Door " + (d1 && d1.open ? "open" : "closed") + "." + (fr.done ? " Goal reached." : ""));
  };

  function describeChanges(fr, prev) {
    var out = [];
    if (!prev) return out;
    Object.keys(fr.objects).forEach(function (id) {
      var a = fr.objects[id],
        b = prev.objects[id];
      if (!b) return;
      if (a.on !== undefined && a.on !== b.on) out.push(id + (a.on ? " turned on" : " turned off"));
      if (a.open !== undefined && a.open !== b.open) out.push(id + (a.open ? " opened" : " closed"));
      if (b.pos && !a.pos) out.push(id + " picked up");
      if (a.pos && b.pos && !samePos(a.pos, b.pos)) out.push(id + " pushed");
    });
    return out;
  }

  // ---------- shared clock ----------
  function Clock(onTick) {
    this.T = 0;
    this.max = 0;
    this.playing = false;
    this.speed = 1;
    this.loop = false;
    this.stopAt = null;
    this.onTick = onTick;
    this.onState = function () {};
    this._timer = null;
  }
  Clock.prototype.set = function (T) {
    this.T = Math.max(0, Math.min(T, this.max));
    this.onTick(this.T);
  };
  Clock.prototype.play = function (stopAt) {
    this.stopAt = stopAt == null ? null : stopAt;
    if (this.T >= (this.stopAt == null ? this.max : this.stopAt)) this.set(this.stopAt == null ? 0 : this.T);
    this.playing = true;
    this._schedule(1000 / (BASE_FPS * this.speed));
    this.onState();
  };
  Clock.prototype.pause = function () {
    this.playing = false;
    clearTimeout(this._timer);
    this.onState();
  };
  Clock.prototype.toggle = function () {
    if (this.playing) this.pause();
    else this.play();
  };
  Clock.prototype._schedule = function (ms) {
    var self = this;
    clearTimeout(this._timer);
    this._timer = setTimeout(function () {
      if (!self.playing) return;
      var end = self.stopAt == null ? self.max : Math.min(self.stopAt, self.max);
      if (self.T >= end) {
        if (self.loop && self.stopAt == null) {
          self.set(0);
          self._schedule(900);
        } else self.pause();
        return;
      }
      self.set(self.T + 1);
      self._schedule(self.T >= end && self.loop ? 2600 : 1000 / (BASE_FPS * self.speed));
    }, ms);
  };

  // ---------- legend ----------
  function legendIcon(fn) {
    var svg = s("svg", { viewBox: "0 0 " + CELL + " " + CELL, "aria-hidden": "true" });
    fn(svg);
    return svg;
  }
  function gridLegend() {
    var items = [
      ["agent", function (g) { drawAgent(g, 0, 0, false); }],
      ["goal", function (g) { drawGoal(g, 0, 0); }],
      ["wall", function (g) { drawWall(g, 0, 0); }],
      ["door closed / open", function (g) { drawObject(g, "door", 0, 0, { open: false }); }, function (g) { drawObject(g, "door", 0, 0, { open: true }); }],
      ["switch off / on", function (g) { drawObject(g, "switch", 0, 0, { on: false }); }, function (g) { drawObject(g, "switch", 0, 0, { on: true }); }],
      ["lamp off / on", function (g) { drawObject(g, "lamp", 0, 0, { on: false }); }, function (g) { drawObject(g, "lamp", 0, 0, { on: true }); }],
      ["plate", function (g) { drawObject(g, "plate", 0, 0, {}, false); }],
      ["box", function (g) { drawObject(g, "box", 0, 0, {}); }],
      ["key", function (g) { drawObject(g, "key", 0, 0, {}); }],
      ["explored cell", function (g) { s("rect", { x: 1, y: 1, width: CELL - 2, height: CELL - 2, rx: 3, fill: "var(--lr-visit)", opacity: 0.2 }, g); }],
      ["changed this step", function (g) { s("rect", { x: 3, y: 3, width: CELL - 6, height: CELL - 6, rx: 5, fill: "none", stroke: "var(--lr-pulse)", "stroke-width": 2.5, "stroke-dasharray": "4 3" }, g); }],
      ["path so far", function (g) { s("path", { d: "M6 30 L20 30 L20 10 L34 10", fill: "none", stroke: "var(--lr-path)", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round" }, g); }],
    ];
    var row = h("div", { class: "lr-legend-grid", role: "list", "aria-label": "Legend" });
    items.forEach(function (it) {
      var span = h("span", { role: "listitem" });
      for (var i = 1; i < it.length; i++) append(span, legendIcon(it[i]));
      append(span, it[0]);
      append(row, span);
    });
    return row;
  }

  // ---------- belief panel ----------
  function beliefPanel(box, ep, a, k, ui) {
    clear(box);
    append(box, h("h4", { class: "lr-ph", text: "What the agent believes" }));
    if (a.kind === "oracle") {
      append(box, h("p", { class: "lr-muted", text: "The oracle is given the true rules and plans the shortest path. It is a lower bound for comparison, not a deployable agent. Its rules are evaluation-only ground truth, shown under “Reveal the mechanism”." }));
      return;
    }
    var seg = segAt(a, k);
    var d = seg ? seg.d : null;
    if (a.kind === "llm") {
      append(box, h("p", { class: "lr-muted", text: "This agent keeps no explicit pool of hypotheses. It reads the same world, history and menu of experiments, and picks one option at each decision." }));
      if (a.id === "reflection" && d) {
        if (d.reflection) {
          append(box, h("div", { class: "lr-sub", text: "Its written reflection at step " + d.t + " (verbatim)" }));
          append(box, h("div", { class: "lr-quote", text: d.reflection }));
        }
        if (d.notes) append(box, h("details", { class: "lr-more" }, [h("summary", { text: "Its notes (rewritten at every decision)" }), h("div", { class: "lr-quote", text: d.notes })]));
      } else if (a.id === "policy_opus") {
        append(box, h("p", { class: "lr-muted", text: "Claude Opus 5.5 ran choice-only: prompts asking it to write out its reasoning were refused, so no reasoning was recorded." }));
      }
      return;
    }
    if (!d || !d.hypotheses) {
      append(box, h("p", { class: "lr-muted", text: "No beliefs recorded yet." }));
      return;
    }
    append(box, h("p", { class: "lr-caveat", text: "These are hypotheses, not facts: candidate door rules that agree with every observation so far, weighted by how plausible the agent finds them." }));
    append(box, h("div", { class: "lr-sub" }, [
      "Top 5 of " + d.n_hypotheses + " consistent candidates · recorded at step " + d.t,
      a.id === "search_eig_learned" ? h("span", { class: "lr-tag", text: "prior × fine-tuned scorer" }) : h("span", { class: "lr-tag", text: "simplicity prior only" }),
    ]));
    var ul = h("ul", { class: "lr-hyps" });
    var truth = normRuleSet(ep.world.true_door_rules);
    d.hypotheses.forEach(function (hy) {
      var sel = ui.selected === hy.rule;
      var btn = h("button", { type: "button", class: "lr-hyp" + (sel ? " lr-sel" : ""), "aria-pressed": sel ? "true" : "false", on: { click: function () { ui.select(sel ? null : hy.rule); } } }, [
        h("span", { class: "lr-pbar", "aria-hidden": "true" }, h("i", { style: "width:" + Math.max(hy.p * 100, 0.8).toFixed(1) + "%" })),
        h("span", { class: "lr-pval", text: pct(hy.p) }),
        h("span", { class: "lr-rule", text: hy.rule.replace(/\n/g, " + ") }),
      ]);
      append(ul, h("li", {}, btn));
    });
    append(box, ul);
    append(box, beliefChart(a, k, ui, box.clientWidth));
    if (ui.selected) append(box, ruleDetail(a, ui.selected, d, ui.revealed ? truth : null));
    else append(box, h("p", { class: "lr-hint", text: "Select a rule to inspect it and follow its probability over time." }));
  }

  function ruleDetail(a, rule, d, truth) {
    var parsed = parseRules(rule);
    var dl = descLength(parsed);
    var box = h("div", { class: "lr-ruledetail" });
    parsed.forEach(function (r) {
      if (!r.ok) {
        append(box, h("div", { class: "lr-rulerow", text: r.raw }));
        return;
      }
      var row = h("div", { class: "lr-rulerow" });
      append(row, [h("span", { class: "lr-kw", text: "WHEN" }), r.when.replace(/^When /, "").replace(/^Every step$/, "every step (tick)")]);
      if (r.conds.length) {
        append(row, h("span", { class: "lr-kw", text: "IF" }));
        r.conds.forEach(function (c, i) {
          if (i) append(row, h("span", { class: "lr-kw lr-kw2", text: "AND" }));
          append(row, c);
        });
      }
      append(row, [h("span", { class: "lr-kw", text: "THEN" }), r.then]);
      if (r.after) append(row, [h("span", { class: "lr-kw", text: "AFTER" }), plural(r.after, "step")]);
      append(box, row);
    });
    var hist = a.decisions.map(function (dd) {
      var hit = (dd.hypotheses || []).filter(function (x) { return x.rule === rule; })[0];
      return hit ? "step " + dd.t + ": " + pct(hit.p) : null;
    }).filter(Boolean);
    append(box, h("ul", { class: "lr-facts" }, [
      h("li", {}, [h("b", { text: "Status: " }), "consistent with every observation up to step " + d.t + " (it is still in the pool)."]),
      dl != null ? h("li", {}, [h("b", { text: "Description length: " }), String(dl) + " (rule parts: trigger, conditions, effect, delay). Shorter rules get a higher prior."]) : null,
      h("li", {}, [h("b", { text: "In the top 5 at: " }), hist.join(" · ")]),
      truth != null
        ? h("li", {}, [h("b", { text: "Ground truth (evaluation only): " }), normRuleSet(rule) === truth ? "this is exactly the true door rule." : "not the same rule text as the true door rule. Rules that read differently can still behave identically here."])
        : h("li", { class: "lr-muted", text: "Whether it is the true rule stays hidden until you reveal the mechanism." }),
    ]));
    return box;
  }

  // Probability of the top guess (and of the selected rule) at each decision, with eliminations per step.
  function beliefChart(a, k, ui, width) {
    var W = Math.max(260, Math.min(640, Math.round((width || 560) - 30))),
      H = 118,
      L = 52,
      R = 6,
      T = 8,
      PH = 64;
    var n = a.frames.length - 1;
    var x = function (t) { return L + (n ? t / n : 0) * (W - L - R); };
    var y = function (p) { return T + (1 - p) * PH; };
    var wrap = h("div", { class: "lr-bchart" });
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Probability of the agent's top guess at each decision, and hypotheses ruled out per step" });
    wrap.appendChild(svg);
    [0, 0.5, 1].forEach(function (p) {
      s("line", { x1: L, x2: W - R, y1: y(p), y2: y(p), stroke: "var(--lr-grid)", "stroke-width": 1 }, svg);
      s("text", { x: L - 4, y: y(p) + 3, "text-anchor": "end", "font-size": 11, fill: "var(--lr-muted)", text: Math.round(p * 100) + "%" }, svg);
    });
    // eliminations per step: band under the plot
    var eb = T + PH + 10,
      ebH = 26;
    s("line", { x1: L, x2: W - R, y1: eb + ebH, y2: eb + ebH, stroke: "var(--lr-axis)", "stroke-width": 1 }, svg);
    var maxE = 0;
    a.frames.forEach(function (fr) { if (fr.eliminated > maxE) maxE = fr.eliminated; });
    var bw = Math.max(1.5, Math.min(8, (W - L - R) / Math.max(n, 1) - 1.5));
    a.frames.forEach(function (fr) {
      if (!fr.eliminated) return;
      var hh = Math.max(1.5, (fr.eliminated / Math.max(maxE, 1)) * ebH);
      s("rect", { x: x(fr.t) - bw / 2, y: eb + ebH - hh, width: bw, height: hh, fill: "var(--lr-pulse)", opacity: fr.t <= k ? 0.8 : 0.25 }, svg);
    });
    s("text", { x: L - 4, y: eb + ebH, "text-anchor": "end", "font-size": 11, fill: "var(--lr-muted)", text: "ruled out" }, svg);
    // step line: probability of the top guess
    var pts = [];
    a.decisions.forEach(function (d, i) {
      var next = a.decisions[i + 1];
      var t1 = next ? next.t : n;
      if (d.best_p == null) return;
      pts.push(x(d.t) + "," + y(d.best_p), x(t1) + "," + y(d.best_p));
    });
    if (pts.length) s("polyline", { points: pts.join(" "), fill: "none", stroke: "var(--lr-s1)", "stroke-width": 2 }, svg);
    a.decisions.forEach(function (d) {
      if (d.best_p != null) s("circle", { cx: x(d.t), cy: y(d.best_p), r: 2.6, fill: "var(--lr-s1)" }, svg);
    });
    if (ui.selected) {
      a.decisions.forEach(function (d, i) {
        var hit = (d.hypotheses || []).filter(function (q) { return q.rule === ui.selected; })[0];
        if (!hit) return;
        var next = a.decisions[i + 1];
        var t1 = next ? next.t : n;
        s("line", { x1: x(d.t), x2: x(t1), y1: y(hit.p), y2: y(hit.p), stroke: "var(--lr-s2)", "stroke-width": 2, "stroke-dasharray": "4 2" }, svg);
        s("circle", { cx: x(d.t), cy: y(hit.p), r: 3, fill: "var(--lr-s2)" }, svg);
      });
    }
    s("line", { x1: x(k), x2: x(k), y1: T - 4, y2: eb + ebH, stroke: "var(--lr-ink)", "stroke-width": 1, opacity: 0.6 }, svg);
    var hit = s("rect", { x: L, y: 0, width: W - L - R, height: H, fill: "transparent", style: "cursor:pointer" }, svg);
    hit.addEventListener("click", function (e) {
      var r = svg.getBoundingClientRect();
      var fx = ((e.clientX - r.left) / r.width) * W;
      ui.seek(Math.round(((fx - L) / (W - L - R)) * n));
    });
    append(wrap, h("div", { class: "lr-bkey" }, [
      h("span", {}, [h("i", { style: "background:var(--lr-s1)" }), "top guess"]),
      ui.selected ? h("span", {}, [h("i", { style: "background:var(--lr-s2)" }), "selected rule (when in top 5)"]) : null,
      h("span", {}, [h("i", { style: "background:var(--lr-pulse)" }), "candidates ruled out per step"]),
    ]));
    return wrap;
  }

  // ---------- decision panel ----------
  function explain(ch, d) {
    var o = parseOption(ch.name);
    var n = d.n_hypotheses;
    if (o.kind === "goal" || o.kind === "walk") {
      if (ch.p_goal >= 0.5)
        return "At least half of the belief (" + pct(ch.p_goal) + ") says this plan reaches the goal, so the agent commits to it. If it fails, the failure is evidence too.";
      return "A goal attempt under one candidate rule. Only " + pct(ch.p_goal) + " of the belief expects it to succeed, but the candidates disagree about what will happen along the way (" + bits(ch.gain) + " bits), so it doubles as an experiment.";
    }
    if (ch.gain >= 1) return "Expected to split the " + n + " candidate mechanisms into several groups that predict different outcomes (" + bits(ch.gain) + " bits).";
    if (ch.gain >= 0.3) return "Expected to distinguish some plausible door mechanisms from others (" + bits(ch.gain) + " bits).";
    if (ch.gain > 0) return "Only weakly informative (" + bits(ch.gain) + " bits): almost all of the belief predicts the same outcome. It was still the best value per step on the menu.";
    return "No candidate disagreement is expected; the option was still the best on the menu.";
  }
  function decisionPanel(box, ep, a, k, ui) {
    clear(box);
    append(box, h("h4", { class: "lr-ph", text: "What the agent decides" }));
    var seg = segAt(a, k);
    var d = seg ? seg.d : null;
    var fin = k >= a.frames.length - 1;

    // latest observation vs prediction
    var st = observationStatus(a, k);
    if (st) {
      var txt = st.kind === "contradicted"
        ? "Step " + k + " contradicted the plan's most likely predicted outcome, so the agent stopped and re-planned."
        : st.kind === "matched"
          ? "Step " + k + " matched the most likely prediction; the plan continues."
          : "The plan from step " + st.seg.start + " has run to its end.";
      append(box, h("div", { class: "lr-obs lr-obs-" + st.kind }, txt));
    }
    var fr = a.frames[k];
    if (a.kind === "search" && k > 0) {
      append(box, h("div", { class: "lr-elim" + (fr.eliminated ? " lr-hot" + (ui.flash ? " lr-flash" : "") : "") }, fr.eliminated ? "This observation ruled out " + plural(fr.eliminated, "candidate") + " (recorded)" : "This observation ruled nothing out"));
    }
    if (!d) {
      append(box, h("p", { class: "lr-muted", text: "No decision recorded yet." }));
      return;
    }
    if (a.kind === "oracle") {
      append(box, h("div", { class: "lr-choice", text: "Follow the shortest plan with the true rules" }));
      append(box, h("p", { class: "lr-muted", text: "Optimal for this world: " + ep.optimal_steps + " steps." }));
      return;
    }
    var ch = chosenOf(d);
    var name = ch ? ch.name : d.text;
    var o = parseOption(name);
    var tag = o.kind === "goal" || o.kind === "walk" ? (ch && ch.p_goal >= 0.5 ? "goal plan, committed" : "goal attempt") : o.kind === "fallback" ? "fallback" : "experiment";
    append(box, h("div", { class: "lr-sub" }, [(fin ? "Last decision, at step " : "Decided at step ") + d.t, h("span", { class: "lr-tag lr-tag-" + tag.split(",")[0].replace(/ /g, "-"), text: tag })]));
    append(box, h("div", { class: "lr-choice", text: friendly(name) }));

    if (a.kind === "llm") {
      if (o.kind === "fallback") append(box, h("p", { class: "lr-muted", text: "No usable model choice at this decision, so the built-in explorer acted." }));
      else if (o.kind === "walk") append(box, h("p", { class: "lr-muted", text: "The way is open under known physics, so every agent walks to the goal automatically." }));
      else append(box, h("p", { class: "lr-muted", text: "Picked from the same menu of experiments the search agent uses. " + (a.id === "reflection" ? "Its reasoning is the reflection text in the beliefs panel." : "No reasoning was recorded (choice only).") }));
      return;
    }
    if (!ch) {
      append(box, h("p", { class: "lr-muted", text: d.text }));
      return;
    }
    if (seg && seg.planned) {
      var done = Math.max(0, Math.min(k - seg.start, seg.end - seg.start));
      append(box, h("div", { class: "lr-progress" }, [
        h("span", { class: "lr-pbar lr-pbar-plan", "aria-hidden": "true" }, h("i", { style: "width:" + Math.round((done / seg.planned) * 100) + "%" })),
        h("span", { text: "action " + done + " of " + seg.planned + " in this macro" + (seg.interrupted && k >= seg.end ? " (cut short at " + (seg.end - seg.start) + ")" : "") }),
      ]));
    }
    append(box, h("p", { class: "lr-why", text: explain(ch, d) }));
    append(box, h("div", { class: "lr-metrics" }, [
      metric("Information gain", bits(ch.gain) + " bits", "Expected reduction in uncertainty about the door rule (predicted)."),
      metric("P(reach goal)", pct(ch.p_goal), "Share of the belief under which this macro reaches the goal (predicted)."),
      metric("Cost", plural(ch.cost, "step"), "Actions in this macro."),
    ]));

    var alts = d.options || [];
    var commit = ch.p_goal >= 0.5 && /^goal/.test(ch.name);
    var tb = h("tbody");
    alts.forEach(function (op) {
      append(tb, h("tr", { class: op.chosen ? "lr-chosen" : null }, [
        h("td", { text: friendly(op.name) }),
        h("td", { text: String(op.cost) }),
        h("td", { text: bits(op.gain) }),
        h("td", { text: pct(op.p_goal) }),
        h("td", { class: "lr-adv", text: score(op).toFixed(2) }),
      ]));
    });
    append(box, h("div", { class: "lr-sub", text: "Alternatives it weighed (top " + alts.length + " of the menu)" }));
    append(box, h("div", { class: "lr-optwrap" }, h("table", { class: "lr-opts" + (ui.advanced ? " lr-show-adv" : "") }, [
      h("thead", {}, h("tr", {}, [h("th", { text: "Option", scope: "col" }), h("th", { text: "Steps", scope: "col" }), h("th", { text: "Bits", scope: "col" }), h("th", { text: "P(goal)", scope: "col" }), h("th", { class: "lr-adv", text: "Score", scope: "col" })])),
      tb,
    ])));
    var adv = h("details", { class: "lr-more", open: ui.advanced ? "open" : null }, [
      h("summary", { text: "Advanced: how the choice is scored" }),
      h("div", { class: "lr-formula", "aria-label": "score equals information gain plus two times P(goal), divided by steps" }, [
        "score = ",
        h("span", { class: "lr-frac" }, [h("span", { text: "IG + 2·P(goal)" }), h("span", { text: "steps" })]),
      ]),
      h("p", { text: commit
        ? "This choice used the commit rule: once some goal plan has P(goal) ≥ 0.5, the agent takes the one with the best P(goal) per step instead of the score."
        : "The agent takes the option with the highest score; the Score column above shows it for each alternative. Once a goal plan reaches P(goal) ≥ 0.5, it commits to that plan instead." }),
      h("p", { text: "Information gain is the entropy of how the candidates' predicted observations split the belief. Probabilities: " + (a.id === "search_eig_learned" ? "a simplicity prior, exp(−0.3 × description length), adjusted by the fine-tuned Qwen3-8B scorer's log-odds." : "a simplicity prior, exp(−0.3 × description length), only.") }),
    ]);
    adv.addEventListener("toggle", function () {
      if (ui.advanced !== adv.open) ui.setAdvanced(adv.open);
    });
    append(box, adv);
  }
  function metric(label, value, title) {
    return h("div", { class: "lr-metric", title: title }, [h("div", { class: "lr-metric-v", text: value }), h("div", { class: "lr-metric-k", text: label })]);
  }

  // ---------- the explorer widget ----------
  function Explorer(root, opts) {
    this.root = root;
    this.opts = opts || {};
    this.base = root.getAttribute("data-base");
    this.mode = this.opts.mode || "inspect";
    this.agentId = "search_eig_learned";
    this.pair = ["search_eig_learned", "search_eig"];
    this.selected = null;
    this.revealed = false;
    this.advanced = false;
    var self = this;
    getJSON(this.base + "episodes/index.json").then(function (index) {
      self.index = index;
      self.build();
      var ep = self.opts.episode || index[0].id;
      self.load(ep, self.opts.agents ? { pair: self.opts.agents } : {});
      if (self.opts.onReady) self.opts.onReady(self);
    }).catch(function (e) {
      root.textContent = "Could not load the replay data (" + e.message + ").";
    });
  }
  Explorer.prototype.build = function () {
    var self = this,
      root = this.root,
      o = this.opts;
    clear(root);
    root.classList.add("lr-ex");
    this.clock = new Clock(function (T) { self.tick(T); });

    // world picker
    if (!o.fixed) {
      this.picker = h("div", { class: "lr-picker", role: "group", "aria-label": "World" });
      this.index.forEach(function (ep) {
        var w = WORLDS[ep.id] || { title: ep.id, challenge: "" };
        append(self.picker, h("button", { class: "lr-chip", type: "button", "aria-pressed": "false", "data-id": ep.id, on: { click: function () { self.load(ep.id); } } }, [
          w.title,
          h("span", { class: "lr-chip-tag", text: ep.held_out ? "held-out" : "training family" }),
        ]));
      });
      append(root, this.picker);
    }
    this.challenge = h("p", { class: "lr-blurb" });
    this.scoreline = h("div", { class: "lr-scoreline" });
    append(root, [this.challenge, this.scoreline]);

    // mode switch
    if (!o.fixed) {
      this.modeBtns = {};
      var tabs = h("div", { class: "lr-tabs", role: "group", "aria-label": "View" });
      [["inspect", "Inspect one agent"], ["compare", "Compare two agents"]].forEach(function (m) {
        var b = h("button", { type: "button", class: "lr-tab", "aria-pressed": "false", text: m[1], on: { click: function () { self.setMode(m[0]); } } });
        self.modeBtns[m[0]] = b;
        append(tabs, b);
      });
      this.agentSel = h("select", { class: "lr-sel", "aria-label": "Agent to inspect", on: { change: function () { self.agentId = self.agentSel.value; self.selected = null; self.refreshLayout(); } } });
      append(root, h("div", { class: "lr-bar" }, [tabs, h("label", { class: "lr-agentpick" }, ["Agent ", this.agentSel])]));
    }

    // inspect view: environment | beliefs + decision
    this.inspect = h("div", { class: "lr-inspect" });
    var envCol = h("section", { class: "lr-col lr-col-env", "aria-label": "The environment" });
    append(envCol, h("h4", { class: "lr-ph", text: "The environment" }));
    this.status = h("div", { class: "lr-status" });
    append(envCol, this.status);
    this.board = new Board(envCol, { path: true });
    this.changes = h("div", { class: "lr-changes", "aria-live": "off" });
    append(envCol, [this.changes, h("p", { class: "lr-hint", text: "Hover over or tap any object to see what the agent knows about it." })]);
    this.beliefBox = h("section", { class: "lr-col lr-col-belief", "aria-label": "What the agent believes" });
    this.decisionBox = h("section", { class: "lr-col lr-col-decision", "aria-label": "What the agent decides" });
    append(this.inspect, [envCol, h("div", { class: "lr-col-right" }, [this.beliefBox, this.decisionBox])]);

    // compare view
    this.compare = h("div", { class: "lr-compare" });
    this.panes = [0, 1].map(function (i) {
      var pane = h("section", { class: "lr-cpane" });
      var sel = h("select", { class: "lr-sel", "aria-label": i ? "Right agent" : "Left agent", on: { change: function () { self.pair[i] = sel.value; self.refreshLayout(); } } });
      var stat = h("div", { class: "lr-status" });
      append(pane, h("div", { class: "lr-cpane-head" }, [sel, stat]));
      var board = new Board(pane, { path: true, noTips: false });
      var line = h("div", { class: "lr-cline" });
      var stats = h("div", { class: "lr-cstats" });
      append(pane, [line, stats]);
      append(self.compare, pane);
      return { root: pane, sel: sel, stat: stat, board: board, line: line, stats: stats };
    });

    append(root, [this.inspect, this.compare]);

    // timeline + controls
    var btn = function (label, text, fn) {
      return h("button", { class: "lr-btn", type: "button", "aria-label": label, title: label, text: text, on: { click: fn } });
    };
    var step = function (dT) { return function () { self.clock.pause(); self.clock.set(self.clock.T + dT); }; };
    this.playBtn = btn("Play", "▶", function () { self.clock.toggle(); });
    this.range = h("input", { class: "lr-range", type: "range", min: 0, max: 0, value: 0, step: 1, "aria-label": "Step", on: { input: function () { self.clock.pause(); self.clock.set(+self.range.value); } } });
    this.tcount = h("span", { class: "lr-tcount" });
    var speed = h("select", { class: "lr-sel lr-speed", "aria-label": "Playback speed", on: { change: function () { self.clock.speed = +speed.value; } } });
    [["0.5", "0.5×"], ["1", "1×"], ["2", "2×"], ["4", "4×"]].forEach(function (x) {
      append(speed, h("option", { value: x[0], text: x[1], selected: x[0] === "1" ? "selected" : null }));
    });
    this.strip = h("div", { class: "lr-strip", "aria-hidden": "true" });
    var controls = h("div", { class: "lr-controls" }, [
      btn("Replay from the beginning", "⏮", function () { self.clock.pause(); self.clock.set(0); if (!Motion.reduce) self.clock.play(); }),
      btn("Previous decision", "⇤", function () { self.jumpDecision(-1); }),
      btn("Previous action", "◀︎", step(-1)),
      this.playBtn,
      btn("Next action", "▶︎", step(1)),
      btn("Next decision", "⇥", function () { self.jumpDecision(1); }),
      h("div", { class: "lr-rangewrap" }, [this.range, this.strip]),
      this.tcount,
      speed,
    ]);
    this.clock.onState = function () {
      self.playBtn.textContent = self.clock.playing ? "❚❚" : "▶";
      self.playBtn.setAttribute("aria-label", self.clock.playing ? "Pause" : "Play");
      self.playBtn.setAttribute("title", self.clock.playing ? "Pause" : "Play");
      self.root.classList.toggle("lr-playing", self.clock.playing);
    };
    this.live = h("div", { class: "lr-sr", "aria-live": "polite" });
    append(root, [controls, h("div", { class: "lr-stripkey" }, [
      "Under the slider, each block is one macro-action, a multi-step plan:",
      h("span", {}, [h("i", { class: "lr-seg-exp" }), "experiment"]),
      h("span", {}, [h("i", { class: "lr-seg-goal" }), "goal attempt"]),
      h("span", {}, [h("i", { class: "lr-seg-exp lr-seg-cut" }), "cut short by a surprise"]),
    ]), this.live]);

    // reveal + legend
    this.revealBtn = h("button", { class: "lr-btn lr-reveal-btn", type: "button", "aria-expanded": "false", text: "Reveal the mechanism", on: { click: function () { self.toggleReveal(); } } });
    this.truth = h("div", { class: "lr-truth", hidden: "hidden" });
    append(root, [h("div", { class: "lr-reveal" }, [this.revealBtn, this.truth]), gridLegend(), h("p", { class: "lr-hint", text: "Keyboard: space plays or pauses; ← → step one action; Shift + ← → jump between decisions." })]);

    root.setAttribute("tabindex", "-1");
    root.addEventListener("keydown", function (e) {
      var tag = (e.target.tagName || "").toLowerCase();
      if (tag === "select" || tag === "input" || tag === "summary" || (tag === "button" && (e.key === " " || e.key === "Enter"))) return;
      if (e.key === " " || e.key === "k") {
        e.preventDefault();
        self.clock.toggle();
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        var dir = e.key === "ArrowRight" ? 1 : -1;
        if (e.shiftKey) self.jumpDecision(dir);
        else {
          self.clock.pause();
          self.clock.set(self.clock.T + dir);
        }
      } else if (e.key === "Home") {
        e.preventDefault();
        self.clock.pause();
        self.clock.set(0);
      }
    });
    Motion.on(function () { self.lastShown = null; self.tick(self.clock.T); });

    this.ui = {
      select: function (rule) { self.selected = rule; self.renderPanels(self.clock.T); },
      seek: function (T) { self.clock.pause(); self.clock.set(T); },
      setAdvanced: function (v) { self.advanced = v; self.renderPanels(self.clock.T); },
    };
  };
  Explorer.prototype.load = function (id, opt) {
    var self = this;
    opt = opt || {};
    this.clock.pause();
    if (this.picker)
      each(this.picker.children, function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-id") === id ? "true" : "false");
      });
    return loadEpisode(this.base, id).then(function (ep) {
      self.ep = ep;
      self.selected = null;
      self.revealed = false;
      var w = WORLDS[id] || {};
      self.challenge.textContent = w.challenge || "";
      clear(self.scoreline);
      append(self.scoreline, "Steps used in this world (budget 100): ");
      ORDER.forEach(function (aid, i) {
        var a = ep.agents[aid];
        if (!a) return;
        if (self.scoreline.childNodes.length > 1) append(self.scoreline, " · ");
        append(self.scoreline, [AGENTS[aid].name + " ", h("b", { text: a.solved ? String(a.steps) : "failed" })]);
      });
      if (!ep.agents.policy_opus) append(self.scoreline, " · Opus ran on seeds 0–2 only, so it has no replay here");
      if (opt.agent) self.agentId = opt.agent;
      if (!ep.agents[self.agentId]) self.agentId = "search_eig_learned";
      if (opt.pair) self.pair = opt.pair.slice();
      self.pair = self.pair.map(function (a, i) { return ep.agents[a] ? a : i ? "search_eig" : "search_eig_learned"; });
      if (self.agentSel) {
        clear(self.agentSel);
        ORDER.forEach(function (aid) {
          if (ep.agents[aid]) append(self.agentSel, h("option", { value: aid, text: AGENTS[aid].name }));
        });
        self.agentSel.value = self.agentId;
      }
      self.panes.forEach(function (p, i) {
        clear(p.sel);
        ORDER.forEach(function (aid) {
          if (ep.agents[aid]) append(p.sel, h("option", { value: aid, text: AGENTS[aid].name }));
        });
        p.sel.value = self.pair[i];
      });
      if (opt.mode) self.mode = opt.mode;
      self.renderTruth();
      self.truth.setAttribute("hidden", "hidden");
      self.revealBtn.setAttribute("aria-expanded", "false");
      self.revealBtn.textContent = "Reveal the mechanism";
      self.refreshLayout(opt.T || 0);
      return self;
    }).catch(function (e) {
      self.challenge.textContent = "Could not load " + id + " (" + e.message + ").";
    });
  };
  Explorer.prototype.setMode = function (m) {
    this.mode = m;
    this.refreshLayout(this.clock.T);
  };
  Explorer.prototype.agentsShown = function () {
    var ep = this.ep;
    if (this.mode === "inspect") return [ep.agents[this.agentId]];
    return this.pair.map(function (a) { return ep.agents[a]; });
  };
  Explorer.prototype.refreshLayout = function (T) {
    if (!this.ep) return;
    var inspect = this.mode === "inspect";
    this.inspect.hidden = !inspect;
    this.compare.hidden = inspect;
    if (this.modeBtns)
      for (var m in this.modeBtns) this.modeBtns[m].setAttribute("aria-pressed", m === this.mode ? "true" : "false");
    if (this.agentSel) this.agentSel.parentNode.hidden = !inspect;
    var agents = this.agentsShown();
    this.clock.max = Math.max.apply(null, agents.map(function (a) { return a.frames.length - 1; }));
    this.range.max = this.clock.max;
    this.lastShown = null;
    this.renderStrip();
    this.clock.set(T == null ? Math.min(this.clock.T, this.clock.max) : T);
  };
  Explorer.prototype.renderStrip = function () {
    var strip = this.strip;
    clear(strip);
    var agents = this.agentsShown();
    var max = Math.max(this.clock.max, 1);
    agents.forEach(function (a) {
      var row = h("div", { class: "lr-strip-row" });
      a.segments.forEach(function (g) {
        var len = Math.max(g.end - g.start, 0);
        if (!len) return;
        var cls = "lr-seg lr-seg-" + (g.kind === "goal" || g.kind === "walk" ? "goal" : g.kind === "fallback" ? "fallback" : "exp") + (g.interrupted ? " lr-seg-cut" : "");
        append(row, h("span", { class: cls, style: "left:" + (g.start / max) * 100 + "%;width:" + (len / max) * 100 + "%" }));
      });
      append(strip, row);
    });
  };
  Explorer.prototype.jumpDecision = function (dir) {
    var T = this.clock.T;
    var times = {};
    this.agentsShown().forEach(function (a) { a.segments.forEach(function (g) { times[g.start] = 1; }); });
    var list = Object.keys(times).map(Number).sort(function (a, b) { return a - b; });
    var target = dir > 0 ? list.filter(function (t) { return t > T; })[0] : list.filter(function (t) { return t < T; }).pop();
    this.clock.pause();
    this.clock.set(target == null ? (dir > 0 ? this.clock.max : 0) : target);
  };
  Explorer.prototype.tick = function (T) {
    if (!this.ep) return;
    var prevShown = this.lastShown === T - 1;
    this.flash = prevShown && !Motion.reduce;
    this.range.value = T;
    this.tcount.textContent = "step " + T + " / " + this.clock.max;
    if (this.mode === "inspect") this.renderInspect(T, prevShown);
    else this.renderCompare(T, prevShown);
    this.lastShown = T;
    if (!this.clock.playing) this.live.textContent = this.mode === "inspect" ? this.status.textContent : "Step " + T;
    if (this.opts.onTick) this.opts.onTick(T);
  };
  Explorer.prototype.statusFor = function (el, a, T) {
    clear(el);
    var k = Math.min(T, a.frames.length - 1);
    var end = k === a.frames.length - 1;
    append(el, "step " + k + " of " + a.steps);
    if (end) append(el, a.solved ? h("span", { class: "lr-badge lr-ok", text: "solved in " + a.steps }) : h("span", { class: "lr-badge lr-fail", text: "failed: out of budget" }));
    return k;
  };
  Explorer.prototype.renderInspect = function (T, prevShown) {
    var a = this.ep.agents[this.agentId];
    var k = this.statusFor(this.status, a, T);
    this.board.render(this.ep, a.frames, k, prevShown && !Motion.reduce, AGENTS[a.id].name);
    clear(this.changes);
    var fr = a.frames[k],
      prev = k > 0 ? a.frames[k - 1] : null;
    if (fr.action) append(this.changes, h("span", { class: "lr-act", text: "action: " + fr.action }));
    describeChanges(fr, prev).forEach(function (c) { append(this.changes, h("span", { class: "lr-chg", text: c })); }, this);
    if (fr.inventory && fr.inventory.length) append(this.changes, h("span", { text: "carrying " + fr.inventory.join(", ") }));
    if (k === 0) append(this.changes, h("span", { class: "lr-act", text: "start: nothing observed yet" }));
    this.k = k;
    this.renderPanels(T);
  };
  Explorer.prototype.renderPanels = function (T) {
    if (this.mode !== "inspect") return;
    var a = this.ep.agents[this.agentId];
    var k = Math.min(T, a.frames.length - 1);
    var ui = { selected: this.selected, revealed: this.revealed, advanced: this.advanced, flash: this.flash, select: this.ui.select, seek: this.ui.seek, setAdvanced: this.ui.setAdvanced };
    beliefPanel(this.beliefBox, this.ep, a, k, ui);
    decisionPanel(this.decisionBox, this.ep, a, k, ui);
  };
  Explorer.prototype.renderCompare = function (T, prevShown) {
    var self = this;
    this.panes.forEach(function (p, i) {
      var a = self.ep.agents[self.pair[i]];
      var k = self.statusFor(p.stat, a, T);
      p.board.render(self.ep, a.frames, k, prevShown && !Motion.reduce && k === T, AGENTS[a.id].name);
      var seg = segAt(a, k);
      clear(p.line);
      if (a.kind === "oracle") append(p.line, "Follows the shortest plan with the true rules.");
      else if (seg) append(p.line, [h("span", { class: "lr-muted", text: "plan from step " + seg.start + ": " }), friendly(chosenOf(seg.d) ? chosenOf(seg.d).name : seg.d.text)]);
      var fr = a.frames[k];
      clear(p.stats);
      var nd = a.segments.filter(function (g) { return g.start <= k; }).length;
      [[k, "step"], [fr._cells, "cell explored", "cells explored"], [fr._inter, "interaction"], [nd, "decision"]]
        .concat(fr._resets ? [[fr._resets, "reset"]] : [])
        .forEach(function (x) { append(p.stats, h("span", {}, [h("b", { text: String(x[0]) }), " " + (x[0] === 1 ? x[1] : x[2] || x[1] + "s")])); });
    });
  };
  Explorer.prototype.renderTruth = function () {
    var ep = this.ep;
    clear(this.truth);
    append(this.truth, h("div", {}, [h("b", { text: "What opens the door" }), h("span", { class: "lr-muted", text: " · evaluation-only ground truth, never shown to the agents" })]));
    var ul = h("ul");
    ep.world.true_door_rules.forEach(function (r) { append(ul, h("li", { text: r })); });
    append(this.truth, ul);
    var others = ep.world.true_rules.filter(function (r) { return ep.world.true_door_rules.indexOf(r) < 0; });
    if (others.length) {
      var ul2 = h("ul");
      others.forEach(function (r) { append(ul2, h("li", { text: r })); });
      append(this.truth, h("details", {}, [h("summary", { text: "The other hidden rules in this world (" + others.length + ")" }), ul2]));
    }
    append(this.truth, h("p", { class: "lr-muted", text: "World " + ep.world.name + " (family " + ep.family + ", seed " + ep.seed + (ep.held_out ? ", held out from development" : ", training family") + "). Shortest solution with these rules known: " + ep.optimal_steps + " steps." }));
  };
  Explorer.prototype.toggleReveal = function () {
    var open = this.truth.hasAttribute("hidden");
    if (open) this.truth.removeAttribute("hidden");
    else this.truth.setAttribute("hidden", "hidden");
    this.revealed = open;
    this.revealBtn.setAttribute("aria-expanded", open ? "true" : "false");
    this.revealBtn.textContent = open ? "Hide the mechanism" : "Reveal the mechanism";
    this.renderPanels(this.clock.T);
  };

  // ---------- guided tour (lamp_gate-0) ----------
  function bestAt(a, t) {
    var d = a.decisions.filter(function (x) { return x.t === t; })[0];
    return d && d.hypotheses ? d.hypotheses[0] : null;
  }
  var TOUR = [
    {
      title: "The unknown world",
      setup: { mode: "inspect", agent: "search_eig_learned", T: 0 },
      text: function (ep) {
        return "Reach the flag. A closed door (D1) is in the way, and the agent is not told what opens it. It knows only the layout and how moving works. Hover over the objects to see what it does know.";
      },
    },
    {
      title: "Competing hypotheses",
      setup: { mode: "inspect", agent: "search_eig_learned", T: 0 },
      text: function (ep) {
        var L = ep.agents.search_eig_learned,
          N = ep.agents.search_eig;
        var bl = bestAt(L, 0),
          bn = bestAt(N, 0);
        return "Symbolic search lists " + L.decisions[0].n_hypotheses + " door rules that fit everything seen so far. Without the scorer they are weighted almost evenly: the top one holds " + pct(bn.p) + ". The fine-tuned scorer reweights the same candidates, and its top guess holds " + pct(bl.p) + ". These are guesses, not facts.";
      },
    },
    {
      title: "Evidence changes beliefs",
      setup: { mode: "inspect", agent: "search_eig_learned", T: 0 },
      play: [0, 8],
      text: function (ep) {
        var L = ep.agents.search_eig_learned;
        var b3 = bestAt(L, 3);
        return "Stepping on plates lights two lamps; the beliefs shift. By step 3 one rule holds " + pct(b3.p) + ": “" + b3.rule + "” At step 8 the agent turns S1 on and the door stays shut, which that rule cannot explain, so it drops out and the belief spreads again.";
      },
    },
    {
      title: "A decisive experiment",
      setup: { mode: "inspect", agent: "search_eig_learned", T: 8 },
      play: [8, 18],
      text: function (ep) {
        var L = ep.agents.search_eig_learned;
        var d8 = L.decisions.filter(function (x) { return x.t === 8; })[0];
        var ch = chosenOf(d8);
        var f18 = L.frames[18];
        return "Next it tries a long shot: a goal plan that only " + pct(ch.p_goal) + " of the belief expects to work, chosen because the candidates disagree about it (" + bits(ch.gain) + " bits). At step 18 it bumps the door and the door opens. That one observation rules out " + f18.eliminated + " candidates in the pool of " + f18.n_hypotheses + ".";
      },
    },
    {
      title: "Reaching the goal",
      setup: { mode: "inspect", agent: "search_eig_learned", T: 18 },
      play: [18, 21],
      text: function (ep) {
        return "With the door open, it walks through: solved in " + ep.agents.search_eig_learned.steps + " steps. The oracle, which is given the true rules, needs " + ep.optimal_steps + ".";
      },
    },
    {
      title: "Compare: no scorer",
      setup: { mode: "compare", pair: ["search_eig_learned", "search_eig"], T: 0 },
      play: [0, null],
      speed: 4,
      text: function (ep) {
        return "Same world, same symbolic search, same experiment menu, but without the learned scorer. Its near-flat beliefs send it on different experiments, and it needs " + ep.agents.search_eig.steps + " steps instead of " + ep.agents.search_eig_learned.steps + ".";
      },
    },
  ];
  function Tour(host, ex) {
    this.ex = ex;
    this.i = -1;
    var self = this;
    this.pills = TOUR.map(function (st, i) {
      return h("button", { type: "button", class: "lr-tpill", "aria-pressed": "false", on: { click: function () { self.go(i); } } }, [h("span", { class: "lr-tn", text: String(i + 1) }), h("span", { class: "lr-tt", text: st.title })]);
    });
    this.title = h("div", { class: "lr-ttitle" });
    this.text = h("p", { class: "lr-ttext", "aria-live": "polite" });
    this.playBtn = h("button", { type: "button", class: "lr-btn", text: "▶ Play this stage", on: { click: function () { self.playStage(); } } });
    this.nextBtn = h("button", { type: "button", class: "lr-btn lr-primary", text: "Start the tour", on: { click: function () { self.go(self.i + 1 < TOUR.length ? self.i + 1 : 0); } } });
    clear(host);
    append(host, [
      h("div", { class: "lr-thead" }, [h("span", { class: "lr-tlabel", text: "Guided tour · about one minute" }), h("div", { class: "lr-tpills" }, this.pills)]),
      this.title,
      this.text,
      h("div", { class: "lr-tbtns" }, [this.nextBtn, this.playBtn]),
    ]);
    this.title.textContent = "Watch the agent figure out a world it has never seen";
    this.text.textContent = "Six short stages on one held-out world. Each stage moves the replay below and explains what is happening, using only the recorded run. You can leave the tour at any point and explore freely.";
    this.playBtn.hidden = true;
  }
  Tour.prototype.go = function (i) {
    var self = this,
      st = TOUR[i];
    this.i = i;
    this.pills.forEach(function (p, j) { p.setAttribute("aria-pressed", j === i ? "true" : "false"); });
    this.ex.clock.pause();
    this.ex.load("lamp_gate-0", st.setup).then(function () {
      self.title.textContent = "Stage " + (i + 1) + " of " + TOUR.length + ": " + st.title;
      self.text.textContent = st.text(self.ex.ep);
      self.nextBtn.textContent = i + 1 < TOUR.length ? "Next stage ›" : "Restart the tour";
      self.playBtn.hidden = !st.play;
      if (st.play && !Motion.reduce) self.playStage();
    });
  };
  Tour.prototype.playStage = function () {
    var st = TOUR[this.i];
    if (!st || !st.play) return;
    var ex = this.ex;
    ex.clock.pause();
    ex.clock.speed = st.speed || 1.5;
    ex.clock.set(st.play[0]);
    ex.clock.play(st.play[1]);
  };

  // ---------- hero: compact, autoplaying preview ----------
  function Hero(root) {
    var base = root.getAttribute("data-base");
    var id = root.getAttribute("data-episode");
    var agentId = root.getAttribute("data-agent") || "search_eig_learned";
    loadEpisode(base, id).then(function (ep) {
      clear(root);
      var a = ep.agents[agentId];
      var head = h("div", { class: "lr-hero-head" });
      var board = new Board(root, { path: true, noTips: true });
      var cap = h("div", { class: "lr-hero-cap" });
      var btn = h("button", { class: "lr-btn", type: "button", "aria-label": "Pause", text: "❚❚" });
      root.insertBefore(head, root.firstChild);
      append(root, h("div", { class: "lr-hero-foot" }, [btn, cap]));
      var lastShown = null;
      var clock = new Clock(function (T) {
        var k = Math.min(T, a.frames.length - 1);
        board.render(ep, a.frames, k, lastShown === k - 1 && !Motion.reduce, "Preview: " + AGENTS[agentId].name);
        lastShown = k;
        clear(head);
        append(head, [h("span", { class: "lr-hero-title", text: AGENTS[agentId].name }), h("span", { class: "lr-status" }, k === a.frames.length - 1 ? [h("span", { class: "lr-badge lr-ok", text: "solved in " + a.steps })] : "step " + k)]);
        var seg = segAt(a, k);
        clear(cap);
        if (seg && seg.d.hypotheses) {
          var hy = seg.d.hypotheses[0];
          append(cap, [h("span", { class: "lr-muted", text: "Top guess " + pct(hy.p) + ": " }), hy.rule]);
        }
      });
      clock.loop = true;
      clock.speed = 1.6;
      clock.max = a.frames.length - 1;
      var userPaused = false;
      clock.onState = function () {
        btn.textContent = clock.playing ? "❚❚" : "▶";
        btn.setAttribute("aria-label", clock.playing ? "Pause the preview" : "Play the preview");
      };
      btn.addEventListener("click", function () {
        userPaused = clock.playing;
        clock.toggle();
      });
      clock.set(0);
      clock.onState();
      var visible = true;
      var maybePlay = function () {
        if (Motion.reduce || userPaused || !visible) clock.pause();
        else if (!clock.playing) clock.play();
      };
      Motion.on(maybePlay);
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (es) {
          es.forEach(function (e) {
            visible = e.isIntersecting;
            maybePlay();
          });
        }).observe(root);
      } else maybePlay();
    }).catch(function (e) {
      root.textContent = "Could not load the preview (" + e.message + ").";
    });
  }

  // ---------- first beliefs, side by side (failure analysis) ----------
  function FirstBelief(root) {
    var base = root.getAttribute("data-base");
    var id = root.getAttribute("data-episode");
    var agents = (root.getAttribute("data-agents") || "search_eig_learned,search_eig").split(",");
    loadEpisode(base, id).then(function (ep) {
      clear(root);
      var grid = h("div", { class: "lr-fb" });
      agents.forEach(function (aid) {
        var a = ep.agents[aid],
          d = a.decisions[0],
          ch = chosenOf(d);
        var col = h("div", { class: "lr-fb-col" }, [h("div", { class: "lr-pane-title", text: AGENTS[aid].name }), h("div", { class: "lr-sub", text: "Beliefs at step 0, top 5 of " + d.n_hypotheses })]);
        var ul = h("ul", { class: "lr-hyps lr-static" });
        d.hypotheses.forEach(function (hy) {
          append(ul, h("li", {}, h("div", { class: "lr-hyp" }, [
            h("span", { class: "lr-pbar", "aria-hidden": "true" }, h("i", { style: "width:" + Math.max(hy.p * 100, 0.8).toFixed(1) + "%" })),
            h("span", { class: "lr-pval", text: pct(hy.p) }),
            h("span", { class: "lr-rule", text: hy.rule.replace(/\n/g, " + ") }),
          ])));
        });
        append(col, ul);
        if (ch) append(col, h("p", { class: "lr-fb-pick" }, [h("b", { text: "First experiment: " }), friendly(ch.name) + " · expected " + bits(ch.gain) + " bits"]));
        append(col, h("p", { class: "lr-fb-pick" }, [h("b", { text: "Result: " }), a.solved ? "solved in " + a.steps + " steps" : "failed"]));
        append(grid, col);
      });
      append(root, grid);
    }).catch(function (e) {
      root.textContent = "Could not load the replay (" + e.message + ").";
    });
  }

  // ---------- reduce-motion toggle ----------
  function MotionToggle(root) {
    var input = h("input", { type: "checkbox" });
    input.checked = Motion.reduce;
    input.addEventListener("change", function () { Motion.set(input.checked); });
    Motion.on(function (v) { input.checked = v; });
    clear(root);
    append(root, h("label", { class: "lr-motion" }, [input, " Reduce motion (no autoplay or pulses)"]));
  }

  function init() {
    Motion.init();
    each(document.querySelectorAll("[data-lr-motion]"), function (el) { MotionToggle(el); });
    each(document.querySelectorAll("[data-lr-hero]"), function (el) { Hero(el); });
    each(document.querySelectorAll("[data-lr-explorer]"), function (el) {
      var tourHost = el.hasAttribute("data-tour") ? document.getElementById(el.getAttribute("data-tour")) : null;
      new Explorer(el, {
        episode: el.getAttribute("data-episode") || "lamp_gate-0",
        onReady: function (ex) { if (tourHost) ex.tour = new Tour(tourHost, ex); },
      });
    });
    each(document.querySelectorAll("[data-lr-compare]"), function (el) {
      new Explorer(el, { fixed: true, mode: "compare", episode: el.getAttribute("data-episode"), agents: (el.getAttribute("data-agents") || "search_eig_learned,search_eig").split(",") });
    });
    each(document.querySelectorAll("[data-lr-firstbelief]"), function (el) { FirstBelief(el); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
