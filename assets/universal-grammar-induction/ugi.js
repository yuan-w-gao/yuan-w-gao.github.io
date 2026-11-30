/* Universal-Guided Grammar Induction: project page script.
   No dependencies. Sections: helpers, nav, trees, hero, spectrum, principles,
   rule-space explorer, derivation stepper, charts. */
(function () {
  'use strict';
  var root = document.querySelector('.ugi');
  if (!root) return;
  var BASE = root.getAttribute('data-base') || '';
  var NS = 'http://www.w3.org/2000/svg';
  var REDUCE = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------ helpers */
  function $(sel, ctx) { return (ctx || root).querySelector(sel); }
  function $all(sel, ctx) { return Array.prototype.slice.call((ctx || root).querySelectorAll(sel)); }
  function h(tag, attrs, parent, html) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  function s(tag, attrs, parent, text) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function svgRoot(w, hgt, label) {
    return s('svg', { viewBox: '0 0 ' + w + ' ' + hgt, role: 'img', 'aria-label': label || null });
  }
  function fmt(v, d) { return v.toFixed(d == null ? 2 : d); }
  function num(n) { return n.toLocaleString('en-GB'); }

  /* tooltip */
  var tipEl = $('[data-tip]');
  function tipShow(evt, html) {
    if (!tipEl) return;
    tipEl.innerHTML = html; tipEl.hidden = false;
    var r = tipEl.getBoundingClientRect();
    var x = evt.clientX + 14, y = evt.clientY + 14;
    if (x + r.width > window.innerWidth - 8) x = evt.clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 8) y = evt.clientY - r.height - 14;
    tipEl.style.left = Math.max(8, x) + 'px'; tipEl.style.top = Math.max(8, y) + 'px';
  }
  function tipHide() { if (tipEl) tipEl.hidden = true; }

  /* ------------------------------------------------------------------ nav */
  (function nav() {
    var bar = $('[data-nav]');
    var menu = $('[data-menu]');
    var links = $('#ugi-links');
    function onScroll() { if (bar) bar.classList.toggle('scrolled', window.scrollY > 12); }
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    if (menu && links) {
      menu.addEventListener('click', function () {
        var open = links.classList.toggle('open');
        menu.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      $all('a', links).forEach(function (a) {
        a.addEventListener('click', function () { links.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); });
      });
    }
    if ('IntersectionObserver' in window && links) {
      var map = {};
      $all('a', links).forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting && map[en.target.id]) {
            $all('a', links).forEach(function (a) { a.classList.remove('active'); });
            map[en.target.id].classList.add('active');
          }
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      Object.keys(map).forEach(function (id) { var sec = document.getElementById(id); if (sec) io.observe(sec); });
    }
  })();

  /* ------------------------------------------------------------------ trees
     A tree spec is a nested array: [label, child, child, ...].
     A bare string child is a word; a one-element array [label] is a childless node. */
  function kindOf(label, opt) {
    if (opt && opt.kind) return opt.kind(label);
    if (label === 'ROOT') return 'root';
    var m = /^([RPM])\d/.exec(label);
    if (m) return m[1];
    if (/^(NT|PT)\d/.test(label)) return 'G';
    return 'X';
  }
  function drawLabel(parent, x, y, label, cls) {
    var t = s('text', { x: x, y: y, 'class': 't-lab ' + cls }, parent);
    var m = /^([A-Z]+)(\d+)(P?)$/.exec(label);
    if (m) {
      s('tspan', null, t, m[1]);
      s('tspan', { dy: 4, 'font-size': '9.5' }, t, m[2]);
      if (m[3]) s('tspan', { dy: -4 }, t, m[3]);
    } else {
      t.textContent = label;
    }
    return t;
  }
  function labelWidth(label) {
    var m = /^([A-Z]+)(\d+)(P?)$/.exec(label);
    var n = m ? m[1].length + m[2].length * 0.8 + m[3].length : label.length;
    return Math.max(30, Math.round(n * 8.2 + 18));
  }

  /* Lay out a spec. Words share a bottom row; internal x = mean of children. */
  function layout(spec, o) {
    o = o || {};
    var gapX = o.gapX || 84, gapY = o.gapY || 52;
    var nodes = [], words = [], id = 0, maxDepth = 0;
    function walk(sp, depth, parent) {
      var n = { id: id++, label: sp[0], depth: depth, parent: parent, kids: [], word: null };
      nodes.push(n);
      maxDepth = Math.max(maxDepth, depth);
      for (var i = 1; i < sp.length; i++) {
        var c = sp[i];
        if (typeof c === 'string') {
          var w = { id: id++, text: c, parent: n, isWord: true };
          n.word = w; words.push(w);
        } else {
          n.kids.push(walk(c, depth + 1, n));
        }
      }
      return n;
    }
    var rootN = walk(spec, 0, null);
    // assign x to leaves in order (words, or childless nodes)
    var leafIdx = 0;
    function place(n) {
      if (n.kids.length === 0) {
        n.x = leafIdx * gapX; leafIdx++;
      } else {
        n.kids.forEach(place);
        n.x = n.kids.reduce(function (a, k) { return a + k.x; }, 0) / n.kids.length;
      }
      n.y = n.depth * gapY;
      if (n.word) { n.word.x = n.x; }
    }
    place(rootN);
    var wordY = (maxDepth + 1) * gapY - (o.wordLift || 8);
    words.forEach(function (w) { w.y = wordY; });
    var width = (leafIdx - 1) * gapX;
    return { root: rootN, nodes: nodes, words: words, width: width, height: words.length ? wordY + 22 : maxDepth * gapY + 14, gapX: gapX };
  }

  /* Render into an SVG group. vis(n) → visible?, cls(n) → extra classes, wordCls(w) */
  function renderTree(g, L, o) {
    o = o || {};
    var vis = o.vis || function () { return true; };
    var extra = o.cls || function () { return ''; };
    var wvis = o.wordVis || function () { return true; };
    var wcls = o.wordCls || function () { return ''; };
    var links = s('g', null, g), nodesG = s('g', null, g), wordsG = s('g', null, g);
    L.nodes.forEach(function (n) {
      if (!vis(n)) return;
      if (n.parent && vis(n.parent)) {
        s('path', { 'class': 't-link' + (o.hotLink && o.hotLink(n) ? ' hot' : ''), d: 'M' + n.parent.x + ' ' + (n.parent.y + 12) + ' L' + n.x + ' ' + (n.y - 12) }, links);
      }
      var k = kindOf(n.label, o);
      var w = labelWidth(n.label);
      var ng = s('g', { 'class': (o.enter && o.enter(n)) ? 't-enter' : null }, nodesG);
      s('rect', { x: n.x - w / 2, y: n.y - 12, width: w, height: 24, rx: 7, 'class': 't-node ' + k + ' ' + extra(n) }, ng);
      drawLabel(ng, n.x, n.y + 0.5, n.label, k);
      if (n.word && wvis(n.word)) {
        s('path', { 'class': 't-link', d: 'M' + n.x + ' ' + (n.y + 12) + ' L' + n.x + ' ' + (n.word.y - 4), 'stroke-dasharray': '2 3' }, links);
        var wt = s('text', { x: n.x, y: n.word.y, 'class': 't-word ' + wcls(n.word) + ((o.enterWord && o.enterWord(n.word)) ? ' t-enter' : '') }, wordsG, n.word.text);
        if (o.wordItalic) wt.setAttribute('font-style', 'italic');
      }
    });
    return g;
  }
  function treeSVG(spec, o) {
    o = o || {};
    var L = layout(spec, o);
    var padX = o.padX == null ? 46 : o.padX, padY = o.padY == null ? 18 : o.padY;
    var svg = svgRoot(L.width + padX * 2, L.height + padY * 2, o.label);
    var g = s('g', { transform: 'translate(' + padX + ',' + padY + ')' }, svg);
    renderTree(g, L, o);
    return svg;
  }

  /* ------------------------------------------------------------------ derivation data
     The clause "the dog s chase ed", exactly as derived by the generator's emitted rules
     (see docs/example_grammar.md in the research repo). */
  var DERIV_SPEC = ['ROOT',
    ['R2P', ['R2', 'the'], ['R1P', ['R0P', ['R0', 'dog']], ['R1', 's']]],
    ['P1P', ['P0P', ['P0', 'chase']], ['P1', 'ed']]];
  // steps: which node labels get expanded (by path of labels), rule text, tags, note
  var DERIV_STEPS = [
    { at: 'ROOT', rule: 'ROOT → R2P P1P', tags: ['Cross-domain'],
      note: 'The start rule combines a <b>referential</b> phrase (the subject) with a <b>predicative</b> one. Both are open nonterminals, drawn dashed.' },
    { at: 'R2P', rule: 'R2P → R2 R1P', tags: ['Extended projection', 'FOFC'],
      note: 'The top of the referential spine. Above the FOFC split point the spine is <b>head-initial</b>: the functional head R2 comes first.' },
    { at: 'R1P', rule: 'R1P → R0P R1', tags: ['Extended projection', 'FOFC'],
      note: 'Below the split the spine is <b>head-final</b>: R1 follows its complement. This is initial-over-final, which FOFC allows. Its mirror image would not be.' },
    { at: 'R0P', rule: 'R0P → R0', tags: ['Prototype theory'],
      note: 'The lexical base of the referential domain: the content word will sit here.' },
    { at: 'P1P', rule: 'P1P → P0P P1', tags: ['Extended projection'],
      note: 'The predicative spine: a functional head P1 stacks on the verb phrase, head-final.' },
    { at: 'P0P', rule: 'P0P → P0', tags: ['Prototype theory'],
      note: 'The lexical base of the predicative domain.' },
    { at: '*', rule: 'Dᵢ → w  for every word w', tags: ['Learned'],
      note: 'The schema lets <b>any word fill any slot</b>. That <em>the</em> is R2, <em>s</em> is R1 and <em>ed</em> is P1 is not built in. It is what the <b>neural estimator</b> learns from data.' }
  ];
  var PRUNED = [
    { rule: 'R1P → R1 R0P', why: 'head-initial below the split' },
    { rule: 'R2P → R1P R2', why: 'head-final above the split' }
  ];

  function derivationState(L, step) {
    // returns sets of expanded node ids and visible ids for step (0 = only ROOT)
    var expanded = {}, nowIds = {};
    for (var i = 0; i < step; i++) {
      var st = DERIV_STEPS[i];
      L.nodes.forEach(function (n) {
        var hit = st.at === '*' ? (n.word != null) : (n.label === st.at);
        if (hit) { expanded[n.id] = true; if (i === step - 1) nowIds[n.id] = true; }
      });
    }
    function vis(n) { return !n.parent || expanded[n.parent.id]; }
    return { expanded: expanded, now: nowIds, vis: vis };
  }
  function drawDerivation(holder, L, step, prevStep, label) {
    holder.innerHTML = '';
    var padX = 50, padY = 18;
    var svg = svgRoot(L.width + padX * 2, L.height + padY * 2, label);
    var g = s('g', { transform: 'translate(' + padX + ',' + padY + ')' }, svg);
    var st = derivationState(L, step), prev = derivationState(L, prevStep == null ? step : prevStep);
    var lexical = step >= DERIV_STEPS.length;
    renderTree(g, L, {
      vis: st.vis,
      cls: function (n) {
        var c = '';
        var open = !st.expanded[n.id] && (n.kids.length || n.word);
        if (open) c += ' open';
        if (st.now[n.id]) c += ' now';
        return c;
      },
      hotLink: function (n) { return n.parent && st.now[n.parent.id]; },
      enter: function (n) { return !REDUCE && st.vis(n) && !prev.vis(n); },
      wordVis: function () { return lexical; },
      wordCls: function () { return 'new'; },
      enterWord: function () { return !REDUCE && prevStep != null && prevStep < step; }
    });
    holder.appendChild(svg);
  }
  function ruleHTML(r) {
    return '<span class="ugi-rule-line">' + r.replace('→', '<span class="arr">→</span>') + '</span>';
  }
  function tagHTML(t) {
    var cls = t === 'Learned' ? 'amber' : 'blue';
    return '<span class="ugi-tag ' + cls + '">' + t + '</span>';
  }

  /* ------------------------------------------------------------------ hero */
  (function hero() {
    var box = $('[data-hero]'); if (!box) return;
    var stage = $('[data-hero-stage]', box), ruleEl = $('[data-hero-rule]', box);
    var pauseBtn = $('[data-hero-pause]', box), replayBtn = $('[data-hero-replay]', box);
    var L = layout(DERIV_SPEC, { gapX: 92, gapY: 54 });
    var step = 0, timer = null, paused = REDUCE;
    function show(next) {
      var prev = step; step = next;
      drawDerivation(stage, L, step, prev, 'Derivation of the dog s chase ed');
      if (step === 0) ruleEl.innerHTML = '<span class="ugi-tag">start</span> <span class="ugi-rule-line">ROOT</span>';
      else {
        var st = DERIV_STEPS[step - 1];
        ruleEl.innerHTML = st.tags.map(tagHTML).join(' ') + ' ' + ruleHTML(st.rule);
      }
    }
    function tick() {
      if (paused) return;
      show(step >= DERIV_STEPS.length ? 0 : step + 1);
      timer = setTimeout(tick, step === DERIV_STEPS.length ? 3600 : step === 0 ? 900 : 1500);
    }
    function start() { clearTimeout(timer); timer = setTimeout(tick, 900); }
    pauseBtn.addEventListener('click', function () {
      paused = !paused; pauseBtn.textContent = paused ? 'Play' : 'Pause';
      if (!paused) start(); else clearTimeout(timer);
    });
    replayBtn.addEventListener('click', function () {
      show(0); if (paused) { paused = false; pauseBtn.textContent = 'Pause'; } start();
    });
    if (REDUCE) { show(DERIV_STEPS.length); pauseBtn.textContent = 'Play'; }
    else { show(0); start(); }
    // pause when off-screen
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        if (!en[0].isIntersecting) clearTimeout(timer);
        else if (!paused) start();
      }).observe(box);
    }
  })();

  /* ------------------------------------------------------------------ 01 spectrum */
  (function spectrum() {
    var box = $('[data-spectrum]'); if (!box) return;
    box.innerHTML = '';
    var cols = [
      { cls: '', title: 'Dense rule space', sub: 'Neural PCFGs: any symbol may combine with any other.',
        spec: ['NT1', ['PT2', 'that'], ['NT4', ['PT7', 'one'], ['NT5', ['PT3', 'glass of'], ['PT6', 'water']]]],
        rows: [['Rules', 'every combination'], ['Symbols', 'meaningless until trained'], ['Learns', 'structure and weights']] },
      { cls: 'ours', title: 'Universal-guided superset (ours)', sub: 'Universals license a typed superset. Learning picks the weights.',
        spec: ['R3P', ['R3', 'that'], ['R2P', ['R2', 'one'], ['R1P', ['R1', 'glass of'], ['R0P', ['R0', 'water']]]]],
        rows: [['Rules', 'licensed by theory'], ['Symbols', 'domain + level'], ['Learns', 'weights within the space']] },
      { cls: '', title: 'Exact hand-written grammar', sub: 'Symbolic grammars: fixed categories, nothing to learn.',
        spec: ['DP', ['D', 'that'], ['NP', ['Num', 'one'], ['NP', ['N', 'glass of'], ['N', 'water']]]],
        rows: [['Rules', 'exactly the author’s'], ['Symbols', 'fixed categories'], ['Learns', 'nothing']] }
    ];
    cols.forEach(function (c) {
      var col = h('div', { 'class': 'ugi-spec ' + c.cls }, box);
      h('h4', null, col, c.title);
      h('p', { 'class': 'sub' }, col, c.sub);
      var st = h('div', { 'class': 'stage' }, col);
      st.appendChild(treeSVG(c.spec, { gapX: 78, gapY: 46, label: c.title, wordItalic: true }));
      var m = h('div', { 'class': 'meter' }, col);
      c.rows.forEach(function (r) {
        h('div', { 'class': 'meter-row' }, m, '<span>' + r[0].toUpperCase() + '</span><span style="color:var(--text-2);font-family:var(--sans);font-size:13.5px">' + r[1] + '</span>');
      });
    });
  })();

  /* ------------------------------------------------------------------ 02 principles */
  (function principles() {
    var pt = $('[data-pviz="pt"]');
    if (pt) {
      pt.innerHTML = '<div class="ugi-dom3">' +
        '<div class="ugi-dom R"><b>R</b><div class="fn">refer</div><div class="ex">the dog-s<br>water<br>you</div></div>' +
        '<div class="ugi-dom P"><b>P</b><div class="fn">predicate</div><div class="ex">chase-ed<br>is go-ing<br>want</div></div>' +
        '<div class="ugi-dom M"><b>M</b><div class="fn">modify</div><div class="ex">small<br>very<br>on the mat</div></div>' +
        '</div>';
    }
    var ep = $('[data-pviz="ep"]');
    if (ep) {
      ep.appendChild(treeSVG(['R3P', ['R3', 'these'], ['R2P', ['R2', 'three'], ['R1P', ['R0P', ['R0', 'dog']], ['R1', 's']]]],
        { gapX: 72, gapY: 40, label: 'Extended projection of these three dog s', wordItalic: true }));
    }
    var fo = $('[data-pviz="fofc"]');
    if (fo) {
      var heads = { 'α': 1, 'β': 1 };
      var trees = [
        { cap: '(a) final', spec: ["β'", ['αP', ['γP'], ['α']], ['β']] },
        { cap: '(b) initial', spec: ["β'", ['β'], ['αP', ['α'], ['γP']]] },
        { cap: '(c) initial / final', spec: ["β'", ['β'], ['αP', ['γP'], ['α']]] },
        { cap: '(d) final / initial', spec: ["β'", ['αP', ['α'], ['γP']], ['β']], bad: true }
      ];
      var cw = 150, ch = 158;
      var svg = svgRoot(cw * 2, ch * 2, 'The four FOFC configurations; the fourth is banned');
      trees.forEach(function (t, i) {
        var L = layout(t.spec, { gapX: 44, gapY: 36 });
        var ox = (i % 2) * cw + (cw - L.width) / 2, oy = Math.floor(i / 2) * ch + 18;
        var g = s('g', { transform: 'translate(' + ox + ',' + oy + ')', opacity: t.bad ? 0.75 : 1 }, svg);
        renderTree(g, L, {
          kind: function (l) { return heads[l] ? 'H' : 'X'; }
        });
        s('text', { x: (i % 2) * cw + cw / 2, y: Math.floor(i / 2) * ch + 120, 'class': 't-cap' + (t.bad ? ' bad' : '') }, svg, t.cap);
        if (t.bad) {
          var cx = (i % 2) * cw + cw / 2, cy = Math.floor(i / 2) * ch + 52;
          s('path', { 'class': 't-x', d: 'M' + (cx - 30) + ' ' + (cy - 30) + ' L' + (cx + 30) + ' ' + (cy + 30) + ' M' + (cx + 30) + ' ' + (cy - 30) + ' L' + (cx - 30) + ' ' + (cy + 30) }, svg);
        }
      });
      fo.appendChild(svg);
    }
  })();

  /* ------------------------------------------------------------------ 03 rule-space explorer
     Mirrors cfg_parser/src/schema/schematic_grammar.cpp (classic mode):
       bottom       D0P → D0
       projection   for i in 1..d_D, j in [max(0,i-k), i-1]:
                      head-final   DiP → DjP Di     (FOFC: levels i <  split)
                      head-initial DiP → Di DjP     (FOFC: levels i >= split)
       saturation   P0P → P0 R_top P  |  R_top P P0
       modifier     XiP → XiP M_top P |  M_top P XiP   for X in {R, P}, every level
       root         ROOT → XiP (X in {R,P}) and the two SVO root rules            */
  function generate(cfg) {
    var D = ['R', 'P', 'M'], depth = { R: cfg.R, P: cfg.P, M: cfg.M };
    var axis = [], phrases = [], pre = [];
    D.forEach(function (d) {
      for (var i = 0; i <= depth[d]; i++) { axis.push({ sym: d + i, dom: d, phrase: false }); pre.push(d + i); }
      for (var j = 0; j <= depth[d]; j++) { axis.push({ sym: d + j + 'P', dom: d, phrase: true }); phrases.push({ sym: d + j + 'P', dom: d }); }
    });
    var binary = {}; // key "A|B|C" -> {type, dir}
    var pruned = {};
    function add(A, B, C, info) { binary[A + '|' + B + '|' + C] = info; }
    D.forEach(function (d) {
      for (var i = 1; i <= depth[d]; i++) {
        var hf = true, hi = true;
        if (cfg.fofc) { hf = i < cfg.split; hi = i >= cfg.split; }
        for (var j = Math.max(0, i - cfg.k); j < i; j++) {
          var A = d + i + 'P', comp = d + j + 'P', head = d + i;
          var skip = i - j > 1 ? ' (skips ' + (i - j - 1) + ' level' + (i - j > 2 ? 's' : '') + ')' : '';
          if (hf) add(A, comp, head, { type: 'Extended projection', dir: 'head-final' + skip });
          else pruned[A + '|' + comp + '|' + head] = 'head-final at or above the split';
          if (hi) add(A, head, comp, { type: 'Extended projection', dir: 'head-initial' + skip });
          else pruned[A + '|' + head + '|' + comp] = 'head-initial below the split';
        }
      }
    });
    var rTop = 'R' + depth.R + 'P';
    if (cfg.sat) {
      add('P0P', 'P0', rTop, { type: 'Predicative saturation', dir: 'verb before argument' });
      add('P0P', rTop, 'P0', { type: 'Predicative saturation', dir: 'argument before verb' });
    }
    var mTop = 'M' + depth.M + 'P', modCount = 0;
    if (cfg.mod) {
      ['R', 'P'].forEach(function (x) {
        for (var i = 0; i <= depth[x]; i++) {
          var X = x + i + 'P';
          add(X, X, mTop, { type: 'Modifier attachment', dir: 'modifier follows' });
          add(X, mTop, X, { type: 'Modifier attachment', dir: 'modifier precedes' });
          modCount += 2;
        }
      });
    }
    var Lc = phrases.length, Nc = pre.length, S = Lc + Nc;
    var nBinary = Object.keys(binary).length;
    var unary = 3;
    var rootRules = (depth.R + 1) + (depth.P + 1) + 2;
    return {
      axis: axis, phrases: phrases, binary: binary, pruned: pruned,
      nBinary: nBinary, nPruned: Object.keys(pruned).length,
      dense: Lc * S * S, L: Lc, N: Nc, S: S, unary: unary, root: rootRules, slots: Nc
    };
  }

  (function explorer() {
    var box = $('[data-explorer]'); if (!box) return;
    var DEF = { R: 2, P: 1, M: 0, k: 1, split: 2, fofc: true, sat: true, mod: true };
    var cfg = JSON.parse(JSON.stringify(DEF));
    box.innerHTML =
      '<div class="ugi-ex-main">' +
        '<div class="ugi-ex-ctl">' +
          '<div class="grp"><span class="ugi-label">Projection depth</span>' +
            '<label class="ugi-range R"><span><span class="dR">R</span> referential</span><output data-o="R"></output><input type="range" min="0" max="5" data-k="R"></label>' +
            '<label class="ugi-range P"><span><span class="dP">P</span> predicative</span><output data-o="P"></output><input type="range" min="0" max="5" data-k="P"></label>' +
            '<label class="ugi-range M"><span><span class="dM">M</span> modifying</span><output data-o="M"></output><input type="range" min="0" max="3" data-k="M"></label>' +
          '</div>' +
          '<div class="grp"><span class="ugi-label">Spine shape</span>' +
            '<label class="ugi-range"><span>Skip window <em>k</em></span><output data-o="k"></output><input type="range" min="1" max="4" data-k="k"></label>' +
            '<label class="ugi-range"><span>FOFC split level</span><output data-o="split"></output><input type="range" min="1" max="5" data-k="split"></label>' +
          '</div>' +
          '<div class="grp"><span class="ugi-label">Principles</span>' +
            '<label class="ugi-toggle"><input type="checkbox" data-c="fofc"><span><b>Final-over-Final</b><small>Off: both head directions at every level</small></span></label>' +
            '<label class="ugi-toggle" style="margin-top:10px"><input type="checkbox" data-c="sat"><span><b>Predicative saturation</b><small>Verbs take a referential argument</small></span></label>' +
            '<label class="ugi-toggle" style="margin-top:10px"><input type="checkbox" data-c="mod"><span><b>Modifier attachment</b><small>M phrases attach to R and P phrases</small></span></label>' +
          '</div>' +
          '<div class="ugi-presets"><button class="ugi-chip" type="button" data-reset>Reset to paper example</button></div>' +
        '</div>' +
        '<div class="ugi-ex-view">' +
          '<div class="ugi-ex-stats">' +
            '<div><b class="blue" data-s="schema"></b><span>binary rules licensed by the schema</span></div>' +
            '<div><b class="dense" data-s="dense"></b><span>binary rules a dense PCFG allows with the same symbols</span></div>' +
            '<div><b data-s="pct"></b><span data-s="pctk">of the dense space survives</span></div>' +
          '</div>' +
          '<div class="ugi-ex-canvas"><canvas data-cv aria-label="Grid of every possible binary rule, one panel per left-hand side"></canvas></div>' +
        '</div>' +
      '</div>' +
      '<div class="ugi-ex-foot">' +
        '<div class="ugi-legend"><span><i class="sq" style="background:var(--blue)"></i>licensed by the schema</span><span><i class="sq" style="background:var(--red)"></i>removed by FOFC</span><span><i class="sq" style="background:#2c343e"></i>allowed only in a dense PCFG</span></div>' +
        '<span class="note" data-s="extra"></span>' +
      '</div>';

    var cv = $('[data-cv]', box), ctx = cv.getContext('2d');
    var geom = null, G = null;
    var COL = {
      empty: '#2c343e', blue: '#91bbf3', red: '#e48787',
      R: '#82d7b1', P: '#c4acf5', M: '#ee9fc4', text: '#a6afb8'
    };

    function syncInputs() {
      $all('input[type=range]', box).forEach(function (inp) {
        var k = inp.getAttribute('data-k'); inp.value = cfg[k];
        $('[data-o="' + k + '"]', box).textContent = cfg[k];
      });
      $all('input[type=checkbox]', box).forEach(function (inp) { inp.checked = !!cfg[inp.getAttribute('data-c')]; });
      $('input[data-k="split"]', box).disabled = !cfg.fofc;
    }
    $all('input[type=range]', box).forEach(function (inp) {
      inp.addEventListener('input', function () { cfg[inp.getAttribute('data-k')] = +inp.value; update(); });
    });
    $all('input[type=checkbox]', box).forEach(function (inp) {
      inp.addEventListener('change', function () { cfg[inp.getAttribute('data-c')] = inp.checked; update(); });
    });
    $('[data-reset]', box).addEventListener('click', function () { cfg = JSON.parse(JSON.stringify(DEF)); update(); });

    function update() {
      syncInputs();
      G = generate(cfg);
      $('[data-s="schema"]', box).textContent = num(G.nBinary);
      $('[data-s="dense"]', box).textContent = num(G.dense);
      var pct = 100 * G.nBinary / G.dense;
      $('[data-s="pct"]', box).textContent = (pct < 1 ? pct.toFixed(2) : pct.toFixed(1)) + '%';
      $('[data-s="extra"]', box).textContent =
        G.L + ' phrase + ' + G.N + ' word-level symbols · plus ' + G.unary + ' unary and ' + G.root +
        ' ROOT rules · each word may fill any of ' + G.slots + ' slots' +
        (cfg.fofc ? ' · FOFC removed ' + G.nPruned : '');
      draw();
    }

    function draw() {
      var W = cv.parentNode.clientWidth;
      if (!W) return;
      var L = G.phrases.length, S = G.S;
      var gap = 14, labH = 22, band = 3;
      // fewest columns (largest cells) that still fit all panels in about two rows,
      // capped so a panel never exceeds ~300px and cells never drop below 3px
      function cellFor(nc) { return Math.floor(((W - gap * (nc - 1)) / nc - band - 2) / S); }
      var ncols = Math.min(L, Math.max(1, Math.ceil(L / 2)));
      while (ncols < L && cellFor(ncols) * S > 300) ncols++;
      while (ncols > 1 && cellFor(ncols) < 3) ncols--;
      var cell = Math.max(2, Math.min(cellFor(ncols), Math.floor(300 / S)));
      var pw = cell * S + band + 2;
      var rows = Math.ceil(L / ncols);
      var Ht = rows * (pw + labH + gap);
      var dpr = window.devicePixelRatio || 1;
      cv.width = W * dpr; cv.height = Ht * dpr; cv.style.height = Ht + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, Ht);
      var used = ncols * pw + (ncols - 1) * gap, x0 = Math.max(0, (W - used) / 2);
      geom = { x0: x0, pw: pw, gap: gap, labH: labH, band: band, cell: cell, ncols: ncols, S: S };
      var inset = cell >= 5 ? 1 : 0;
      G.phrases.forEach(function (A, ai) {
        var px = x0 + (ai % ncols) * (pw + gap), py = Math.floor(ai / ncols) * (pw + labH + gap);
        ctx.font = '500 12px "IBM Plex Mono", monospace';
        ctx.fillStyle = COL[A.dom]; ctx.textBaseline = 'top';
        ctx.fillText(A.sym + ' →', px, py + 2);
        var gx = px + band + 2, gy = py + labH;
        // domain bands along the axes
        G.axis.forEach(function (ax, i) {
          ctx.fillStyle = COL[ax.dom]; ctx.globalAlpha = ax.phrase ? 0.9 : 0.45;
          ctx.fillRect(gx + i * cell, gy - band - 1, cell - inset, band);
          ctx.fillRect(px, gy + i * cell, band, cell - inset);
        });
        ctx.globalAlpha = 1;
        for (var r = 0; r < S; r++) {
          for (var c = 0; c < S; c++) {
            var key = A.sym + '|' + G.axis[r].sym + '|' + G.axis[c].sym;
            ctx.fillStyle = G.binary[key] ? COL.blue : (G.pruned[key] ? COL.red : COL.empty);
            ctx.fillRect(gx + c * cell, gy + r * cell, cell - inset, cell - inset);
          }
        }
      });
    }

    cv.addEventListener('mousemove', function (e) {
      if (!geom) return;
      var rect = cv.getBoundingClientRect();
      var x = e.clientX - rect.left, y = e.clientY - rect.top;
      var col = Math.floor((x - geom.x0) / (geom.pw + geom.gap));
      var row = Math.floor(y / (geom.pw + geom.labH + geom.gap));
      if (col < 0 || col >= geom.ncols) return tipHide();
      var ai = row * geom.ncols + col; if (ai < 0 || ai >= G.phrases.length) return tipHide();
      var px = geom.x0 + col * (geom.pw + geom.gap) + geom.band + 2;
      var py = row * (geom.pw + geom.labH + geom.gap) + geom.labH;
      var cc = Math.floor((x - px) / geom.cell), rr = Math.floor((y - py) / geom.cell);
      if (cc < 0 || rr < 0 || cc >= geom.S || rr >= geom.S) return tipHide();
      var A = G.phrases[ai].sym, B = G.axis[rr].sym, C = G.axis[cc].sym, key = A + '|' + B + '|' + C;
      var info = G.binary[key], pr = G.pruned[key];
      var body = info ? '<span style="color:var(--blue)">Licensed</span> · ' + info.type + ', ' + info.dir
        : pr ? '<span style="color:var(--red)">Removed by FOFC</span> · ' + pr
        : 'Allowed only in a dense PCFG. No universal licenses it.';
      tipShow(e, '<b>' + A + ' → ' + B + ' ' + C + '</b>' + body);
    });
    cv.addEventListener('mouseleave', tipHide);
    var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(draw, 120); });
    update();
  })();

  /* ------------------------------------------------------------------ 04 stepper */
  (function stepper() {
    var box = $('[data-stepper]'); if (!box) return;
    var L = layout(DERIV_SPEC, { gapX: 104, gapY: 56 });
    var N = DERIV_STEPS.length;
    box.innerHTML =
      '<div class="ugi-stepper-main">' +
        '<div class="ugi-stepper-graph" data-g></div>' +
        '<div class="ugi-stepper-side">' +
          '<div><div class="ugi-label" style="margin-bottom:8px">Sentence</div><div class="ugi-sent" data-sent></div></div>' +
          '<div><div class="ugi-label" style="margin-bottom:8px">Rules applied</div><div class="ugi-rules" data-rules></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="ugi-stepper-note" data-note></div>' +
      '<div class="ugi-stepper-bar">' +
        '<button class="ugi-btn small" type="button" data-prev>← Back</button>' +
        '<button class="ugi-btn small primary" type="button" data-next>Next rule →</button>' +
        '<div class="ugi-steps" data-steps></div>' +
        '<span class="cnt" data-cnt></span>' +
      '</div>';
    var gEl = $('[data-g]', box), sent = $('[data-sent]', box), rules = $('[data-rules]', box);
    var note = $('[data-note]', box), stepsEl = $('[data-steps]', box), cnt = $('[data-cnt]', box);
    var prevB = $('[data-prev]', box), nextB = $('[data-next]', box);
    var ruleEls = DERIV_STEPS.map(function (st, i) {
      var tags = st.tags.map(function (t) { return '<span class="tag' + (t === 'Learned' ? ' neu' : '') + '">' + t + '</span>'; }).join('');
      return h('div', { 'class': 'ugi-rule' }, rules, '<span class="k">' + (i + 1) + '</span><span><code>' + st.rule + '</code>' + tags + '</span>');
    });
    var prunedEls = PRUNED.map(function (p) {
      return h('div', { 'class': 'ugi-rule pruned', title: 'Pruned by FOFC: ' + p.why }, rules, '<span class="k">✕</span><span><code>' + p.rule + '</code><span class="tag">pruned by FOFC</span></span>');
    });
    for (var i = 0; i <= N; i++) {
      (function (i) { var d = h('i', { title: 'Step ' + i }, stepsEl); d.addEventListener('click', function () { go(i); }); })(i);
    }
    var cur = 0;
    function go(n) {
      var prev = cur; cur = Math.max(0, Math.min(N, n));
      drawDerivation(gEl, L, cur, prev, 'Step ' + cur + ' of the derivation');
      ruleEls.forEach(function (el, i) { el.className = 'ugi-rule' + (i < cur - 1 ? ' used' : i === cur - 1 ? ' now' : ''); });
      prunedEls.forEach(function (el) { el.style.opacity = (cur === 2 || cur === 3) ? '1' : ''; });
      var words = ['the', 'dog', 's', 'chase', 'ed'];
      var st = derivationState(L, cur);
      if (cur >= N) sent.innerHTML = words.map(function (w) { return '<span class="w slot">' + w + '</span>'; }).join(' ');
      else {
        // frontier: open nonterminals and pending preterminals, left to right
        var front = [];
        (function walk(n) {
          if (!st.vis(n)) return;
          if (!st.expanded[n.id]) { front.push(n.label); return; }
          if (n.word) { front.push(n.label); return; }
          n.kids.forEach(walk);
        })(L.root);
        sent.innerHTML = front.map(function (l) { return '<span class="nt">' + l + '</span>'; }).join(' ');
      }
      note.innerHTML = cur === 0 ? 'Start from the single symbol <b>ROOT</b>. Each step rewrites one open nonterminal using a rule the schema emitted.' : DERIV_STEPS[cur - 1].note;
      $all('i', stepsEl).forEach(function (d, i) { d.classList.toggle('on', i <= cur); });
      cnt.textContent = cur + ' / ' + N;
      prevB.disabled = cur === 0; nextB.disabled = cur === N;
      nextB.textContent = cur === N - 1 ? 'Fill in the words →' : 'Next rule →';
    }
    prevB.addEventListener('click', function () { go(cur - 1); });
    nextB.addEventListener('click', function () { go(cur + 1); });
    box.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { go(cur + 1); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { go(cur - 1); e.preventDefault(); }
    });
    go(0);
  })();

  /* ------------------------------------------------------------------ charts */
  var FAM_COL = { schema: '#91bbf3', cpcfg: '#a6afb8', tn: '#6f7b88' };
  function chartHead(box, title, sub) {
    box.innerHTML = '';
    h('h3', { 'class': 'ugi-chart-h' }, box, title);
    if (sub) h('p', { 'class': 'ugi-chart-sub' }, box, sub);
  }
  function chips(box, items, onPick, label) {
    var bar = h('div', { 'class': 'ugi-chart-ctl', role: 'tablist', 'aria-label': label || 'Metric' }, box);
    var els = items.map(function (it, i) {
      var b = h('button', { 'class': 'ugi-chip', type: 'button', role: 'tab', 'aria-selected': i === 0 ? 'true' : 'false' }, bar, it);
      b.addEventListener('click', function () {
        els.forEach(function (e) { e.setAttribute('aria-selected', 'false'); });
        b.setAttribute('aria-selected', 'true'); onPick(i);
      });
      return b;
    });
    return bar;
  }

  function capacityChart(box, D) {
    chartHead(box, 'Bracketing F1 against grammar size',
      'Each point is a trained model; the x-axis is its number of nonterminals (log scale). Hover a point.');
    var W = 1000, H = 420, m = { l: 56, r: 24, t: 18, b: 46 };
    var svg = svgRoot(W, H, 'F1 by number of nonterminals for three model families');
    var x0 = Math.log10(20), x1 = Math.log10(3000), y0 = 0.3, y1 = 0.9;
    function X(v) { return m.l + (Math.log10(v) - x0) / (x1 - x0) * (W - m.l - m.r); }
    function Y(v) { return H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b); }
    [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].forEach(function (v) {
      s('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), 'class': 'grid' }, svg);
      s('text', { x: m.l - 10, y: Y(v) + 4, 'text-anchor': 'end', 'class': 'tk' }, svg, v.toFixed(1));
    });
    [30, 100, 300, 1000, 3000].forEach(function (v) {
      s('text', { x: X(v), y: H - m.b + 20, 'text-anchor': 'middle', 'class': 'tk' }, svg, num(v));
    });
    s('text', { x: (m.l + W - m.r) / 2, y: H - 6, 'text-anchor': 'middle', 'class': 'tk' }, svg, 'NONTERMINALS (LOG SCALE)');
    s('text', { x: 14, y: (m.t + H - m.b) / 2, 'text-anchor': 'middle', 'class': 'tk', transform: 'rotate(-90 14 ' + (m.t + H - m.b) / 2 + ')' }, svg, 'UNLABELLED F1');
    [['ceiling', D.ceiling, 'binary ceiling ' + D.ceiling], ['floor', D.floor, 'right-branching floor ' + D.floor]].forEach(function (r) {
      s('line', { x1: m.l, x2: W - m.r, y1: Y(r[1]), y2: Y(r[1]), 'class': 'ref' }, svg);
      s('text', { x: W - m.r, y: Y(r[1]) - 7, 'text-anchor': 'end', 'class': 'ref-t' }, svg, r[2]);
    });
    D.capacity.forEach(function (f) {
      var col = FAM_COL[f.key], isS = f.key === 'schema';
      var d = f.pts.map(function (p, i) { return (i ? 'L' : 'M') + X(p[0]) + ' ' + Y(p[1]); }).join(' ');
      s('path', { d: d, fill: 'none', stroke: col, 'stroke-width': isS ? 3 : 2, 'stroke-dasharray': f.key === 'tn' ? '6 5' : null }, svg);
      f.pts.forEach(function (p) {
        var g = s('g', { tabindex: 0, 'aria-label': f.name + ', ' + p[0] + ' nonterminals, F1 ' + p[1] }, svg);
        var cx = X(p[0]), cy = Y(p[1]);
        if (f.key === 'cpcfg') s('rect', { x: cx - 6, y: cy - 6, width: 12, height: 12, fill: col, rx: 2 }, g);
        else if (f.key === 'tn') s('path', { d: 'M' + cx + ' ' + (cy - 8) + ' L' + (cx + 7.5) + ' ' + (cy + 5.5) + ' L' + (cx - 7.5) + ' ' + (cy + 5.5) + 'Z', fill: col }, g);
        else s('circle', { cx: cx, cy: cy, r: 7, fill: col, stroke: '#101317', 'stroke-width': 2 }, g);
        s('circle', { cx: cx, cy: cy, r: 16, fill: 'transparent' }, g);
        g.addEventListener('mousemove', function (e) { tipShow(e, '<b>' + f.name + '</b>' + p[0] + ' nonterminals · F1 ' + fmt(p[1])); });
        g.addEventListener('mouseleave', tipHide);
      });
      var last = f.pts[f.pts.length - 1];
      s('text', { x: X(last[0]) + 12, y: Y(last[1]) + (f.key === 'cpcfg' ? 22 : 4), fill: col, 'class': 'pt-lab' }, svg, f.name);
    });
    // annotate the headline point
    s('text', { x: X(91), y: Y(0.74) - 16, 'text-anchor': 'middle', fill: FAM_COL.schema, 'class': 'pt-lab' }, svg, '0.74 at 91 NT');
    box.appendChild(svg);
    var dl = h('details', null, box);
    h('summary', null, dl, 'Data table');
    var rows = [];
    D.capacity.forEach(function (f) { f.pts.forEach(function (p) { rows.push('<tr><td>' + f.name + '</td><td class="n">' + p[0] + '</td><td class="n">' + fmt(p[1]) + '</td></tr>'); }); });
    h('div', { 'class': 'ugi-tablewrap' }, dl, '<table class="ugi-dtable"><thead><tr><th>Family</th><th>Nonterminals</th><th>F1</th></tr></thead><tbody>' + rows.join('') + '</tbody></table><p>Schema recall at 91 NT: 0.84 (binary ceiling 1.00). Mean of three seeds.</p>');
  }

  function hbars(svg, W, rows, o) {
    // rows: [{name, v, col, sub}] horizontal bars 0..1
    var lab = o.lab || 170, rh = o.rh || 44, top = o.top || 4;
    var x0 = lab, x1 = W - 60;
    rows.forEach(function (r, i) {
      var y = top + i * rh;
      var g = s('g', { 'class': 'r' }, svg);
      s('rect', { x: 0, y: y, width: W, height: rh - 6, 'class': 'row-hit' }, g);
      s('text', { x: 0, y: y + rh / 2 - 3, 'class': 'lab', 'dominant-baseline': 'central', fill: r.labCol || null }, g, r.name);
      s('rect', { x: x0, y: y + 8, width: x1 - x0, height: rh - 22, rx: 5, 'class': 'bar-bg' }, g);
      var bw = (x1 - x0) * r.v;
      var bar = s('rect', { x: x0, y: y + 8, width: bw, height: rh - 22, rx: 5, fill: r.col }, g);
      if (!REDUCE) { bar.style.transition = 'width 350ms ease'; }
      s('text', { x: x1 + 10, y: y + rh / 2 - 3, 'class': 'val', 'dominant-baseline': 'central' }, g, fmt(r.v));
      if (r.delta != null) s('text', { x: x0 + bw + 8, y: y + rh / 2 - 3, 'class': 'val', 'dominant-baseline': 'central', fill: r.delta < 0 ? '#e48787' : '#82d7b1', style: 'font-size:11px' }, g, (r.delta > 0 ? '+' : '') + fmt(r.delta));
    });
  }

  function categoryChart(box, D) {
    chartHead(box, 'What the learned grammar gets right', null);
    var C = D.categories;
    var holder = h('div', null, null), noteEl = h('p', { 'class': 'ugi-chart-note' });
    chips(box, C.metrics.map(function (m) { return m.name; }), render, 'Category metric');
    box.appendChild(holder); box.appendChild(noteEl);
    function render(mi) {
      var m = C.metrics[mi];
      holder.innerHTML = '';
      var W = 560, svg = svgRoot(W, 3 * 46 + 4, m.name + ' by model family');
      svg.style.maxWidth = '100%';
      hbars(svg, W, C.families.map(function (f, i) {
        return { name: f.name, v: m.v[i], col: FAM_COL[f.key], labCol: f.key === 'schema' ? '#91bbf3' : null };
      }), { lab: 150, rh: 46 });
      holder.appendChild(svg);
      noteEl.innerHTML = m.note;
    }
    render(0);
  }

  function ablationChart(box, D) {
    chartHead(box, 'Each universal does a different job',
      'Switch one principle off at a time. Deltas are relative to the full schema.');
    var A = D.ablation;
    var holder = h('div');
    chips(box, A.metrics.map(function (m) { return m.name; }), render, 'Ablation metric');
    box.appendChild(holder);
    function render(mi) {
      var m = A.metrics[mi];
      holder.innerHTML = '';
      var W = 560, svg = svgRoot(W, A.conditions.length * 44 + 4, 'Ablation: ' + m.name);
      hbars(svg, W, A.conditions.map(function (c, i) {
        return { name: c.name, v: m.v[i], col: i === 0 ? '#91bbf3' : '#6f7b88', delta: i === 0 ? null : m.v[i] - m.v[0], labCol: i === 0 ? '#91bbf3' : null };
      }), { lab: 196, rh: 44 });
      holder.appendChild(svg);
    }
    render(0);
    h('p', { 'class': 'ugi-chart-note' }, box, 'Ablations share their own base configuration, so the full model scores 0.71 F1 here rather than the headline 0.74.');
  }

  function curveChart(box, D) {
    chartHead(box, 'Function words are learned first',
      'How consistently words of each class map to one induced category, over training.');
    var c = D.curve;
    var W = 560, H = 300, m = { l: 46, r: 20, t: 14, b: 40 };
    var svg = svgRoot(W, H, 'Category concentration over training epochs');
    function X(v) { return m.l + (v - 1) / 45 * (W - m.l - m.r); }
    function Y(v) { return H - m.b - (v - 0.15) / 0.6 * (H - m.t - m.b); }
    [0.2, 0.3, 0.4, 0.5, 0.6, 0.7].forEach(function (v) {
      s('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), 'class': 'grid' }, svg);
      s('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end', 'class': 'tk' }, svg, v.toFixed(1));
    });
    c.epochs.forEach(function (e) { s('text', { x: X(e), y: H - m.b + 18, 'text-anchor': 'middle', 'class': 'tk' }, svg, e); });
    s('text', { x: (m.l + W - m.r) / 2, y: H - 4, 'text-anchor': 'middle', 'class': 'tk' }, svg, 'TRAINING EPOCH');
    [['closed', 'Closed class (function words)', '#91bbf3'], ['open', 'Open class (content words)', '#a6afb8']].forEach(function (sr) {
      var d = c[sr[0]].map(function (v, i) { return (i ? 'L' : 'M') + X(c.epochs[i]) + ' ' + Y(v); }).join(' ');
      s('path', { d: d, fill: 'none', stroke: sr[2], 'stroke-width': 2.5 }, svg);
      c[sr[0]].forEach(function (v, i) {
        var g = s('g', null, svg);
        s('circle', { cx: X(c.epochs[i]), cy: Y(v), r: 4.5, fill: sr[2] }, g);
        s('circle', { cx: X(c.epochs[i]), cy: Y(v), r: 12, fill: 'transparent' }, g);
        g.addEventListener('mousemove', function (e) { tipShow(e, '<b>' + sr[1] + '</b>Epoch ' + c.epochs[i] + ' · ' + fmt(v, 3)); });
        g.addEventListener('mouseleave', tipHide);
      });
      var lv = c[sr[0]][c[sr[0]].length - 1];
      s('text', { x: W - m.r, y: Y(lv) + (sr[0] === 'closed' ? -12 : 20), 'text-anchor': 'end', fill: sr[2], 'class': 'pt-lab' }, svg, sr[0] === 'closed' ? 'closed class' : 'open class');
    });
    box.appendChild(svg);
    h('p', { 'class': 'ugi-chart-note' }, box, 'The schema cannot build any tree without functional heads, so the learner has to find them first. It is not solving general part-of-speech induction; it prioritises the markers parsing needs.');
  }

  var chartBoxes = $all('[data-chart]');
  if (chartBoxes.length) {
    fetch(BASE + 'results.json').then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (D) {
      chartBoxes.forEach(function (b) {
        var k = b.getAttribute('data-chart');
        try {
          if (k === 'capacity') capacityChart(b, D);
          else if (k === 'categories') categoryChart(b, D);
          else if (k === 'ablation') ablationChart(b, D);
          else if (k === 'curve') curveChart(b, D);
        } catch (err) { b.innerHTML = '<div class="ugi-err">Chart failed to render.</div>'; if (window.console) console.error(err); }
      });
    }).catch(function () {
      chartBoxes.forEach(function (b) { b.innerHTML = '<div class="ugi-err">Could not load the results data.</div>'; });
    });
  }
})();
