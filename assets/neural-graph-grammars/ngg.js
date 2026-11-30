/* Neural Graph Grammars: interactive components.
   - Hero + contrast: a toy hyperedge-replacement grammar for molecules, sampled live in the browser.
     It is an illustration of the formalism, not the trained ZINC grammar.
   - Stepper: a hand-written synchronous grammar for one sentence (illustrative).
   - Forest: the inside algorithm on a three-derivation forest, computed live.
   - Charts and domain panels: numbers from data/results.json (paper tables and logged experiment outputs). */
(() => {
  'use strict';
  const ROOT = document.querySelector('.ngg');
  if (!ROOT) return;
  const BASE = ROOT.dataset.base;
  const MQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => MQ.matches;
  const SVGNS = 'http://www.w3.org/2000/svg';

  // ------------------------------------------------------------------ dom helpers
  function setAttrs(e, attrs) {
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.setAttribute('class', v);
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
  }
  function append(e, kids) {
    for (const c of kids.flat(Infinity)) {
      if (c == null || c === false) continue;
      e.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
  }
  function h(tag, attrs, ...kids) { const e = document.createElement(tag); setAttrs(e, attrs); append(e, kids); return e; }
  function s(tag, attrs, ...kids) { const e = document.createElementNS(SVGNS, tag); setAttrs(e, attrs); append(e, kids); return e; }
  const rc = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((c) => c != null && c !== false));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const pct = (p, d = 0) => `${(p * 100).toFixed(d)}%`;
  const fmt = (n) => n.toLocaleString('en-US');

  let dataP = null;
  const getData = () => (dataP ||= fetch(BASE + 'results.json').then((r) => {
    if (!r.ok) throw new Error(`results.json: HTTP ${r.status}`);
    return r.json();
  }));
  const fail = (el, err) => { rc(el, h('div', { class: 'ngg-err', text: `Could not load this figure (${err.message}).` })); };

  // Run fn when el first comes near the viewport.
  function whenVisible(el, fn) {
    if (!('IntersectionObserver' in window)) { fn(); return; }
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
    }, { rootMargin: '200px' });
    io.observe(el);
  }

  // ================================================================== toy molecule HRG
  // One nonterminal R of arity 1: "a substituent hanging off this atom". Every rule spends exactly
  // the valence it creates, so no derivation can exceed an atom's valence.
  const VAL = { C: 4, N: 3, O: 2, Cl: 1 };
  const L = 34; // bond length (svg units)
  let uid = 0;

  function newMol() { return { atoms: [], bonds: [], slots: [], rings: [], steps: 0 }; }
  const byId = (m, id) => m.atoms.find((a) => a.id === id);
  function addAtom(m, el, x, y) { const a = { id: ++uid, el, x, y, vx: 0, vy: 0, fresh: 2 }; m.atoms.push(a); return a; }
  function addBond(m, a, b, o = 1) { m.bonds.push({ a: a.id, b: b.id, o, fresh: 2 }); }
  function addSlot(m, atom, ang, dist = L * 0.95) {
    m.slots.push({ id: ++uid, at: atom.id, x: atom.x + Math.cos(ang) * dist, y: atom.y + Math.sin(ang) * dist, vx: 0, vy: 0 });
  }
  const jitter = () => (Math.random() - 0.5) * 0.9;

  // Place a new atom at the slot, bonded to the slot's atom. Returns [atom, direction angle].
  function grow(m, slot, el) {
    const p = byId(m, slot.at);
    const ang = Math.atan2(slot.y - p.y, slot.x - p.x);
    const a = addAtom(m, el, slot.x, slot.y);
    addBond(m, p, a, 1);
    return [a, ang];
  }
  function ring(m, a0, ang, paraSlot, metaSlot) {
    // regular hexagon continuing in direction ang from a0; alternating bond orders keep every
    // ring carbon at valence 4 including the bond to its parent and any substituent slot
    const cx = a0.x + Math.cos(ang) * L, cy = a0.y + Math.sin(ang) * L;
    const at = [a0];
    for (let i = 1; i < 6; i++) {
      const t = ang + Math.PI + (i * Math.PI) / 3;
      at.push(addAtom(m, 'C', cx + Math.cos(t) * L, cy + Math.sin(t) * L));
    }
    for (let i = 0; i < 6; i++) addBond(m, at[i], at[(i + 1) % 6], i % 2 === 0 ? 2 : 1);
    m.rings.push(at.map((a) => a.id));
    if (paraSlot) addSlot(m, at[3], ang);
    if (metaSlot) addSlot(m, at[2], ang + Math.PI / 3);
    return at;
  }

  const RULES = [
    { key: 'methyl', show: 'R → –CH₃', w: 0.20, grow: false, apply: (m, sl) => { grow(m, sl, 'C'); } },
    { key: 'chain', show: 'R → –CH₂–R', w: 0.24, grow: true, apply: (m, sl) => { const [a, g] = grow(m, sl, 'C'); addSlot(m, a, g + (Math.random() < 0.5 ? 1 : -1) * 0.95); } },
    { key: 'branch', show: 'R → –CH(R)–R', w: 0.10, grow: true, apply: (m, sl) => { const [a, g] = grow(m, sl, 'C'); addSlot(m, a, g + 1.05); addSlot(m, a, g - 1.05); } },
    { key: 'amine', show: 'R → –NH–R', w: 0.09, grow: true, apply: (m, sl) => { const [a, g] = grow(m, sl, 'N'); addSlot(m, a, g + jitter()); } },
    { key: 'hydroxyl', show: 'R → –OH', w: 0.10, grow: false, apply: (m, sl) => { grow(m, sl, 'O'); } },
    { key: 'ether', show: 'R → –O–R', w: 0.06, grow: true, apply: (m, sl) => { const [a, g] = grow(m, sl, 'O'); addSlot(m, a, g + jitter()); } },
    { key: 'chloro', show: 'R → –Cl', w: 0.05, grow: false, apply: (m, sl) => { grow(m, sl, 'Cl'); } },
    { key: 'carbonyl', show: 'R → –C(=O)–R', w: 0.10, grow: true, apply: (m, sl) => {
      const [a, g] = grow(m, sl, 'C');
      const o = addAtom(m, 'O', a.x + Math.cos(g + 1.05) * L, a.y + Math.sin(g + 1.05) * L);
      addBond(m, a, o, 2); addSlot(m, a, g - 1.05);
    } },
    { key: 'phenylR', show: 'R → –C₆H₄–R', w: 0.07, grow: true, apply: (m, sl) => { const [a, g] = grow(m, sl, 'C'); ring(m, a, g, true, false); } },
    { key: 'phenyl', show: 'R → –C₆H₅', w: 0.05, grow: false, apply: (m, sl) => { const [a, g] = grow(m, sl, 'C'); ring(m, a, g, false, false); } },
  ];
  const START = [
    { key: 's-chain', show: 'S → R–CH₂–R', apply: (m) => { const c = addAtom(m, 'C', 0, 0); addSlot(m, c, Math.PI * 0.85); addSlot(m, c, Math.PI * 0.15 - 0.1); } },
    { key: 's-ring', show: 'S → R–C₆H₄–R', apply: (m) => {
      const a0 = addAtom(m, 'C', -L, 0);
      ring(m, a0, 0, true, false);
      addSlot(m, a0, Math.PI);
    } },
  ];

  function choices(m) {
    const size = m.atoms.length + 2 * m.slots.length;
    const g = m.atoms.length > 26 ? 0 : size < 14 ? 1 : Math.max(0.03, Math.exp(-(size - 14) / 6));
    const ws = RULES.map((r) => (r.grow ? r.w * g : r.w));
    const z = ws.reduce((a, b) => a + b, 0);
    return ws.map((w) => w / z);
  }
  function pick(ps) { let u = Math.random(); for (let i = 0; i < ps.length; i++) { u -= ps[i]; if (u <= 0) return i; } return ps.length - 1; }

  // One derivation step. Returns {show, p} describing the rule applied, or null if complete.
  function step(m) {
    if (m.steps === 0) {
      const r = START[Math.random() < 0.55 ? 0 : 1];
      r.apply(m); m.steps++;
      return { show: r.show, p: null, lhs: 'S' };
    }
    if (!m.slots.length) return null;
    const sl = m.slots.shift(); // breadth-first
    const ps = choices(m);
    const i = pick(ps);
    RULES[i].apply(m, sl); m.steps++;
    return { show: RULES[i].show, p: ps[i], lhs: 'R' };
  }
  function sampleFull() { const m = newMol(); while (step(m)); relax(m, 260); return m; }

  // Unconstrained toy baseline: same atoms, bonds added edge by edge with no valence check.
  function sampleUnconstrained(ref) {
    const m = newMol();
    const els = ref.atoms.map((a) => a.el).sort(() => Math.random() - 0.5);
    const at = els.map((el, i) => addAtom(m, el, Math.cos(i * 2.4) * 20 * Math.sqrt(i + 1), Math.sin(i * 2.4) * 20 * Math.sqrt(i + 1)));
    for (let i = 1; i < at.length; i++) addBond(m, at[(Math.random() * i) | 0], at[i], Math.random() < 0.14 ? 2 : 1);
    for (let k = 0; k < ref.rings.length; k++) {
      const a = at[(Math.random() * at.length) | 0], b = at[(Math.random() * at.length) | 0];
      if (a !== b && !m.bonds.some((x) => (x.a === a.id && x.b === b.id) || (x.a === b.id && x.b === a.id))) addBond(m, a, b, 1);
    }
    relax(m, 300);
    return m;
  }
  function violations(m) {
    const used = new Map();
    for (const b of m.bonds) { used.set(b.a, (used.get(b.a) || 0) + b.o); used.set(b.b, (used.get(b.b) || 0) + b.o); }
    const bad = new Set();
    for (const a of m.atoms) if ((used.get(a.id) || 0) > VAL[a.el]) bad.add(a.id);
    return bad;
  }

  // ------------------------------------------------------------------ force layout
  function relax(m, iters = 1) {
    const nodes = [...m.atoms, ...m.slots];
    const id = new Map(nodes.map((n) => [n.id, n]));
    const springs = [];
    for (const b of m.bonds) springs.push([id.get(b.a), id.get(b.b), L, 0.12]);
    for (const sl of m.slots) springs.push([sl, id.get(sl.at), L * 0.95, 0.12]);
    const adj = new Map();
    for (const b of m.bonds) { (adj.get(b.a) || adj.set(b.a, []).get(b.a)).push(b.b); (adj.get(b.b) || adj.set(b.b, []).get(b.b)).push(b.a); }
    for (const [c, ns] of adj) for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) springs.push([id.get(ns[i]), id.get(ns[j]), L * 1.72, 0.03]);
    for (const r of m.rings) for (let i = 0; i < 6; i++) {
      springs.push([id.get(r[i]), id.get(r[(i + 2) % 6]), L * 1.732, 0.1]);
      if (i < 3) springs.push([id.get(r[i]), id.get(r[i + 3]), L * 2, 0.1]);
    }
    for (let it = 0; it < iters; it++) {
      for (const n of nodes) { n.fx = 0; n.fy = 0; }
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y; let d2 = dx * dx + dy * dy;
        if (d2 > 16 * L * L) continue;
        if (d2 < 0.01) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 0.5; }
        const f = 700 / d2, d = Math.sqrt(d2);
        a.fx += (dx / d) * f; a.fy += (dy / d) * f; b.fx -= (dx / d) * f; b.fy -= (dy / d) * f;
      }
      for (const [a, b, len, k] of springs) {
        if (!a || !b) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
        const f = (d - len) * k;
        a.fx += (dx / d) * f; a.fy += (dy / d) * f; b.fx -= (dx / d) * f; b.fy -= (dy / d) * f;
      }
      for (const n of nodes) {
        n.vx = (n.vx + n.fx) * 0.55; n.vy = (n.vy + n.fy) * 0.55;
        const sp = Math.hypot(n.vx, n.vy); if (sp > 6) { n.vx *= 6 / sp; n.vy *= 6 / sp; }
        n.x += n.vx; n.y += n.vy;
      }
    }
  }

  // ------------------------------------------------------------------ molecule renderer (keyed)
  function molView(host, opts = {}) {
    const svg = s('svg', { viewBox: '-150 -110 300 220', role: 'img', 'aria-label': opts.label || 'Molecule graph' });
    const gB = s('g'), gS = s('g'), gA = s('g');
    svg.append(gB, gS, gA);
    rc(host, svg);
    let vb = null;
    const els = new Map();
    function el(key, make) { let e = els.get(key); if (!e) { e = make(); els.set(key, e); } e.__seen = true; return e; }
    function draw(m, { bad = new Set(), animateVB = true } = {}) {
      for (const e of els.values()) e.__seen = false;
      const id = new Map(m.atoms.map((a) => [a.id, a]));
      m.bonds.forEach((b, i) => {
        const a = id.get(b.a), c = id.get(b.b);
        const g = el(`b${b.a}-${b.b}-${i}`, () => { const g = s('g', { class: reduced() ? '' : 'g-enter' }); gB.append(g); return g; });
        const cls = `g-edge${b.o === 2 ? ' double' : ''}${b.fresh > 0 ? ' new' : ''}${bad.has(b.a) && bad.has(b.b) ? ' bad' : ''}`;
        if (b.o === 2) {
          const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy) || 1, ox = (-dy / d) * 2.6, oy = (dx / d) * 2.6;
          rc(g, s('line', { class: cls, x1: a.x + ox, y1: a.y + oy, x2: c.x + ox, y2: c.y + oy }), s('line', { class: cls, x1: a.x - ox, y1: a.y - oy, x2: c.x - ox, y2: c.y - oy }));
        } else rc(g, s('line', { class: cls, x1: a.x, y1: a.y, x2: c.x, y2: c.y }));
      });
      for (const sl of m.slots) {
        const a = id.get(sl.at);
        const g = el(`s${sl.id}`, () => { const g = s('g', { class: reduced() ? '' : 'g-enter' }); gS.append(g); return g; });
        rc(g,
          s('line', { class: 'g-tent', x1: a.x, y1: a.y, x2: sl.x, y2: sl.y }),
          s('circle', { class: 'g-halo', cx: a.x, cy: a.y, r: 11 }),
          s('rect', { class: 'g-nt', x: sl.x - 10, y: sl.y - 9, width: 20, height: 18, rx: 5 }),
          s('text', { class: 'g-nt-t', x: sl.x, y: sl.y, text: 'R' }));
      }
      for (const a of m.atoms) {
        const g = el(`a${a.id}`, () => { const g = s('g', { class: reduced() ? '' : 'g-enter' }); gA.append(g); return g; });
        const hetero = a.el !== 'C';
        const cls = `g-node ${a.el}${bad.has(a.id) ? ' bad' : ''}${a.fresh > 0 ? ' new' : ''}`;
        rc(g, s('circle', { class: cls, cx: a.x, cy: a.y, r: hetero ? 10 : 5.5 }), hetero ? s('text', { class: 'g-node-t', x: a.x, y: a.y + 0.5, text: a.el }) : null);
      }
      for (const [k, e] of els) if (!e.__seen) { e.remove(); els.delete(k); }
      // fit view box
      const pts = [...m.atoms, ...m.slots];
      if (!pts.length) return;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      const pad = 26, ar = opts.aspect || 300 / 220;
      let w = Math.max(x1 - x0 + 2 * pad, 220), hh = Math.max(y1 - y0 + 2 * pad, 220 / ar);
      if (w / hh > ar) hh = w / ar; else w = hh * ar;
      const tgt = [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - hh / 2, w, hh];
      if (!vb || !animateVB) vb = tgt; else vb = vb.map((v, i) => v + (tgt[i] - v) * 0.12);
      svg.setAttribute('viewBox', vb.map((v) => v.toFixed(1)).join(' '));
    }
    return { draw, reset() { for (const e of els.values()) e.remove(); els.clear(); vb = null; } };
  }
  function ageFresh(m) { for (const a of m.atoms) a.fresh = Math.max(0, a.fresh - 1); for (const b of m.bonds) b.fresh = Math.max(0, b.fresh - 1); }
  function settle(m) { for (const a of m.atoms) a.fresh = 0; for (const b of m.bonds) b.fresh = 0; }

  // ------------------------------------------------------------------ hero: live derivation
  function hero() {
    const fig = ROOT.querySelector('[data-hero]');
    if (!fig) return;
    const stage = fig.querySelector('[data-hero-stage]');
    const ruleBox = fig.querySelector('[data-hero-rule]');
    const foot = fig.querySelector('[data-hero-foot]');
    const pauseBtn = fig.querySelector('[data-hero-pause]');
    const view = molView(stage, { label: 'A molecule being derived by a graph grammar' });
    let m, timer = 0, raf = 0, paused = false, visible = true, done = false, doneAt = 0;
    const STEP_MS = 900;

    function showRule(r) {
      if (!r) {
        const bad = violations(m).size;
        rc(ruleBox, h('span', { class: 'ngg-tag mint', text: `Complete · ${m.atoms.length} atoms · ${m.steps} rule applications` }), h('span', { class: `ngg-tag ${bad ? 'red' : 'mint'}`, text: `valence violations: ${bad}` }));
        return;
      }
      rc(ruleBox,
        h('span', { class: 'ngg-tag blue', text: r.show }),
        r.p != null ? h('span', { class: 'ngg-tag amber', text: `p = ${r.p.toFixed(2)}` }) : h('span', { class: 'ngg-tag amber', text: 'start rule' }),
        h('span', { text: `${m.slots.length} open slot${m.slots.length === 1 ? '' : 's'}` }));
    }
    function restart() {
      m = newMol(); view.reset(); done = false;
      const r = step(m); relax(m, 60); view.draw(m, { animateVB: false }); showRule(r);
    }
    function tick(now) {
      raf = 0;
      if (!visible) return;
      if (!paused) {
        if (!done && now - timer > STEP_MS) {
          timer = now; ageFresh(m);
          const r = step(m);
          if (!r) { done = true; doneAt = now; settle(m); }
          showRule(r);
        } else if (done && now - doneAt > 3200) { restart(); timer = now; }
      }
      relax(m, 2);
      view.draw(m);
      raf = requestAnimationFrame(tick);
    }
    const loop = () => { if (!raf) raf = requestAnimationFrame(tick); };

    if (reduced()) {
      m = sampleFull(); settle(m); view.draw(m, { animateVB: false }); showRule(null);
      pauseBtn.hidden = true;
      foot.textContent = 'A complete sample. Press “New molecule” to draw another.';
      fig.querySelector('[data-hero-new]').addEventListener('click', () => { m = sampleFull(); settle(m); view.reset(); view.draw(m, { animateVB: false }); showRule(null); });
      return;
    }
    restart();
    fig.querySelector('[data-hero-new]').addEventListener('click', () => { restart(); timer = performance.now(); loop(); });
    pauseBtn.addEventListener('click', () => { paused = !paused; pauseBtn.textContent = paused ? 'Resume' : 'Pause'; });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); if (visible) loop(); }).observe(fig);
    }
    document.addEventListener('visibilitychange', () => { visible = !document.hidden; if (visible) loop(); });
    loop();
  }

  // ------------------------------------------------------------------ 01: contrast
  function contrast() {
    const host = ROOT.querySelector('[data-contrast]');
    if (!host) return;
    const L1 = h('div', { class: 'stage' }), R1 = h('div', { class: 'stage' });
    const tL = h('b', { class: 'bad', text: '0 / 0' }), tR = h('b', { class: 'ok', text: '0 / 0' });
    const vL = molView(L1, { label: 'Molecule from an unconstrained edge-by-edge sampler' });
    const vR = molView(R1, { label: 'Molecule from the grammar' });
    let n = 0, badL = 0, badR = 0;
    function one() {
      const g = sampleFull(); settle(g);
      const u = sampleUnconstrained(g); settle(u);
      const bu = violations(u), bg = violations(g);
      n++; if (bu.size) badL++; if (bg.size) badR++;
      return { g, u, bu, bg };
    }
    function show(r) {
      vL.reset(); vR.reset();
      vL.draw(r.u, { bad: r.bu, animateVB: false }); vR.draw(r.g, { bad: r.bg, animateVB: false });
      tL.textContent = `${badL} / ${n}`; tR.textContent = `${badR} / ${n}`;
    }
    rc(host,
      h('div', {},
        h('h4', { text: 'Edge-by-edge generator (toy)' }),
        h('p', { class: 'sub', text: 'Adds bonds between the same atoms, one at a time, with no notion of valence.' }),
        L1, h('div', { class: 'tally' }, h('span', { text: 'samples with a valence violation' }), tL)),
      h('div', {},
        h('h4', { text: 'Graph grammar' }),
        h('p', { class: 'sub', text: 'May only apply rules, and every rule respects valence.' }),
        R1, h('div', { class: 'tally' }, h('span', { text: 'samples with a valence violation' }), tR)),
      h('div', { class: 'ngg-contrast-bar' },
        h('button', { class: 'ngg-btn small', type: 'button', text: 'Sample again', onclick: () => show(one()) }),
        h('button', { class: 'ngg-btn small', type: 'button', text: 'Sample 100 more', onclick: () => { let r; for (let i = 0; i < 100; i++) r = one(); show(r); } }),
        h('span', { class: 'grow', text: 'The grammar column stays at zero, not because it was trained well but because a violation cannot be expressed.' })));
    let first; for (let i = 0; i < 20; i++) first = one();
    show(first);
  }

  // ================================================================== 02: synchronous derivation stepper
  const SG_NODES = {
    e: { x: 320, y: 62, label: '_chase_v' },
    x: { x: 190, y: 196, v: 'x' },
    y: { x: 450, y: 196, v: 'y' },
    the: { x: 64, y: 118, label: '_the_q' },
    hun: { x: 92, y: 300, label: '_hungry_a' },
    a: { x: 576, y: 118, label: '_a_q' },
    red: { x: 552, y: 300, label: '_red_a' },
  };
  const SG_EDGES = [
    { from: 'e', to: 'x', role: 'ARG1', step: 1 }, { from: 'e', to: 'y', role: 'ARG2', step: 1 },
    { from: 'the', to: 'x', role: 'BV', step: 2 }, { from: 'hun', to: 'x', role: 'ARG1', step: 3 },
    { from: 'a', to: 'y', role: 'BV', step: 5 }, { from: 'red', to: 'y', role: 'ARG1', step: 6 },
  ];
  const SG_BORN = { e: 1, x: 1, y: 1, the: 2, hun: 3, a: 5, red: 6 };
  const SG_LABEL = { x: [4, '_dog_n'], y: [7, '_ball_n'] };
  const SG_RULES = [
    { k: 1, g: 'S → _chase_v(ARG1: NP₁, ARG2: NP₂)', w: '“NP₁ chased NP₂”' },
    { k: 2, g: 'NP → _the_q ⟶ N', w: '“the N”' },
    { k: 3, g: 'NP → _a_q ⟶ N', w: '“a N”' },
    { k: 4, g: 'N → _hungry_a ⟶ N', w: '“hungry N”' },
    { k: 5, g: 'N → _dog_n', w: '“dog”' },
    { k: 6, g: 'N → _red_a ⟶ N', w: '“red N”' },
    { k: 7, g: 'N → _ball_n', w: '“ball”' },
  ];
  const NT = (l, at, x, y) => ({ l, at, x, y });
  const SG_STEPS = [
    { rule: null, nts: [NT('S', null, 320, 190)], words: [{ nt: 'S' }],
      note: 'Start from a single nonterminal S. Nothing else exists yet.' },
    { rule: 1, nts: [NT('NP₁', 'x', 262, 292), NT('NP₂', 'y', 380, 292)], words: [{ nt: 'NP₁' }, 'chased', { nt: 'NP₂' }],
      note: 'Rule 1 creates the event, its two argument nodes, and two NP slots attached to them. The string side writes “NP₁ chased NP₂”: subscripts tie each graph slot to its place in the sentence.' },
    { rule: 2, nts: [NT('N₁', 'x', 262, 292), NT('NP₂', 'y', 380, 292)], words: ['the', { nt: 'N₁' }, 'chased', { nt: 'NP₂' }],
      note: 'NP₁ is replaced. Its fragment adds a quantifier bound to x and leaves an N slot on the same node, so x is the interface.' },
    { rule: 4, nts: [NT('N₁', 'x', 262, 292), NT('NP₂', 'y', 380, 292)], words: ['the', 'hungry', { nt: 'N₁' }, 'chased', { nt: 'NP₂' }],
      note: 'N → hungry N is recursive: the adjective attaches to x and puts an N slot back. The same rule could apply again.' },
    { rule: 5, nts: [NT('NP₂', 'y', 380, 292)], words: ['the', 'hungry', 'dog', 'chased', { nt: 'NP₂' }],
      note: 'A terminal rule labels x as _dog_n. The left noun phrase is finished, and nothing outside its interface was touched.' },
    { rule: 3, nts: [NT('N₂', 'y', 380, 292)], words: ['the', 'hungry', 'dog', 'chased', 'a', { nt: 'N₂' }],
      note: 'The right noun phrase is derived independently. This independence is what makes the dynamic programming in the next section exact.' },
    { rule: 6, nts: [NT('N₂', 'y', 380, 292)], words: ['the', 'hungry', 'dog', 'chased', 'a', 'red', { nt: 'N₂' }],
      note: 'The same recursive pattern as before, with a different adjective.' },
    { rule: 7, nts: [], words: ['the', 'hungry', 'dog', 'chased', 'a', 'red', 'ball'],
      note: 'No nonterminals remain. The graph is complete and the sentence was generated alongside it, which is how the model turns meaning graphs into text.' },
  ];

  function stepper() {
    const host = ROOT.querySelector('[data-stepper]');
    if (!host) return;
    let cur = 0, playT = 0;
    const svg = s('svg', { viewBox: '0 0 640 340', role: 'img', 'aria-label': 'Semantic graph under construction' });
    const sent = h('div', { class: 'ngg-sent', 'aria-live': 'polite' });
    const rules = h('div', { class: 'ngg-rules' });
    const note = h('div', { class: 'ngg-stepper-note', 'aria-live': 'polite' });
    const dots = h('div', { class: 'ngg-steps' });
    const cnt = h('span', { class: 'cnt' });
    const prev = h('button', { class: 'ngg-btn small', type: 'button', text: '← Back' });
    const next = h('button', { class: 'ngg-btn small primary', type: 'button', text: 'Apply next rule →' });
    const play = h('button', { class: 'ngg-btn small', type: 'button', text: 'Play' });
    const ruleRows = SG_RULES.map((r) => h('div', { class: 'ngg-rule' }, h('span', { class: 'k', text: r.k }), h('div', {}, h('code', { text: r.g }), h('div', { text: r.w }))));
    rc(rules, ruleRows);
    SG_STEPS.forEach((_, i) => dots.append(h('i', { title: `Step ${i}`, onclick: () => go(i) })));

    const boxW = (t) => t.length * 7.4 + 18;
    function draw() {
      const st = SG_STEPS[cur];
      const g = [];
      for (const e of SG_EDGES) {
        if (e.step > cur) continue;
        const a = SG_NODES[e.from], b = SG_NODES[e.to], nw = e.step === cur;
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        g.push(s('line', { class: `sg-arc${nw ? ' new' : ''}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }),
          s('rect', { x: mx - 17, y: my - 8, width: 34, height: 14, rx: 3, fill: '#191e24' }),
          s('text', { class: 'sg-arc-t', x: mx, y: my + 3, text: e.role }));
      }
      for (const n of st.nts) if (n.at) {
        const a = SG_NODES[n.at];
        g.push(s('line', { class: 'g-tent', x1: a.x, y1: a.y, x2: n.x, y2: n.y }));
      }
      for (const [k, n] of Object.entries(SG_NODES)) {
        if (SG_BORN[k] > cur) continue;
        const nw = SG_BORN[k] === cur;
        const lab = n.label || (SG_LABEL[k] && SG_LABEL[k][0] <= cur ? SG_LABEL[k][1] : null);
        const labNew = SG_LABEL[k] && SG_LABEL[k][0] === cur;
        const ext = st.nts.some((t) => t.at === k);
        if (lab) {
          const w = boxW(lab);
          g.push(s('rect', { class: `sg-pred${nw || labNew ? ' new' : ''}`, x: n.x - w / 2, y: n.y - 14, width: w, height: 28, rx: 7 }),
            s('text', { class: 'sg-pred-t', x: n.x, y: n.y + 1, text: lab }));
          if (ext) g.push(s('rect', { class: 'g-halo', x: n.x - w / 2 - 5, y: n.y - 19, width: w + 10, height: 38, rx: 10 }));
        } else {
          g.push(s('circle', { class: `sg-node${nw ? ' new' : ''}`, cx: n.x, cy: n.y, r: 13 }), s('text', { class: 'sg-var', x: n.x, y: n.y + 1, text: n.v }));
          if (ext) g.push(s('circle', { class: 'g-halo', cx: n.x, cy: n.y, r: 19 }));
        }
      }
      for (const n of st.nts) {
        const w = Math.max(40, n.l.length * 9 + 18);
        g.push(s('rect', { class: 'g-nt', x: n.x - w / 2, y: n.y - 15, width: w, height: 30, rx: 8 }), s('text', { class: 'g-nt-t', x: n.x, y: n.y + 1, text: n.l, style: 'font-size:13px' }));
      }
      rc(svg, g);
      const prevWords = cur > 0 ? SG_STEPS[cur - 1].words.filter((w) => typeof w === 'string') : [];
      const used = new Map(); for (const w of prevWords) used.set(w, (used.get(w) || 0) + 1);
      rc(sent, st.words.map((w) => {
        if (typeof w !== 'string') return [h('span', { class: 'nt', text: w.nt }), ' '];
        const old = used.get(w) > 0; if (old) used.set(w, used.get(w) - 1);
        return [h('span', { class: `w${old ? '' : ' new'}`, text: w }), ' '];
      }));
      const usedRules = new Set(SG_STEPS.slice(1, cur + 1).map((x) => x.rule));
      ruleRows.forEach((r, i) => { const k = i + 1; r.className = `ngg-rule${k === st.rule ? ' now' : usedRules.has(k) ? ' used' : ''}`; });
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i <= cur));
      cnt.textContent = `step ${cur} / ${SG_STEPS.length - 1}`;
      note.textContent = st.note;
      prev.disabled = cur === 0; next.disabled = cur === SG_STEPS.length - 1;
    }
    function go(i) { cur = clamp(i, 0, SG_STEPS.length - 1); draw(); }
    function stop() { clearInterval(playT); playT = 0; play.textContent = 'Play'; }
    prev.addEventListener('click', () => { stop(); go(cur - 1); });
    next.addEventListener('click', () => { stop(); go(cur + 1); });
    play.addEventListener('click', () => {
      if (playT) { stop(); return; }
      if (cur === SG_STEPS.length - 1) go(0);
      play.textContent = 'Pause';
      playT = setInterval(() => { if (cur >= SG_STEPS.length - 1) stop(); else go(cur + 1); }, 1700);
    });
    host.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { stop(); go(cur + 1); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { stop(); go(cur - 1); e.preventDefault(); }
    });
    host.tabIndex = 0;
    rc(host,
      h('div', { class: 'ngg-stepper-main' },
        h('div', { class: 'ngg-stepper-graph' }, h('div', { class: 'ngg-label', text: 'Meaning graph' }), svg),
        h('div', { class: 'ngg-stepper-side' },
          h('div', {}, h('div', { class: 'ngg-label', text: 'Sentence (string side)' }), sent),
          h('div', {}, h('div', { class: 'ngg-label', text: 'Synchronous rules', style: 'margin-bottom:8px' }), rules))),
      note,
      h('div', { class: 'ngg-stepper-bar' }, prev, next, play, dots, cnt));
    draw();
  }

  // ================================================================== 03: explosion + inside algorithm
  const sup = (n) => String(n).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'['0123456789'.indexOf(c)]).join('');
  const big = (x) => (x < 1e6 ? fmt(Math.round(x)) : `${(x / 10 ** Math.floor(Math.log10(x))).toFixed(1)} × 10${sup(Math.floor(Math.log10(x)))}`);
  function dur(sec) {
    if (sec < 1e-3) return `${(sec * 1e6).toFixed(sec < 1e-5 ? 2 : 0)} µs`;
    if (sec < 1) return `${(sec * 1e3).toFixed(0)} ms`;
    if (sec < 120) return `${sec.toFixed(0)} s`;
    if (sec < 7200) return `${(sec / 60).toFixed(0)} min`;
    if (sec < 172800) return `${(sec / 3600).toFixed(0)} h`;
    if (sec < 3.15e7 * 2) return `${(sec / 86400).toFixed(0)} days`;
    return `${big(sec / 3.15e7)} years`;
  }
  function explode() {
    const host = ROOT.querySelector('[data-explode]');
    if (!host) return;
    const KMAX = 30;
    const inp = h('input', { type: 'range', min: 1, max: KMAX, value: 8, 'aria-label': 'Number of ambiguous noun phrases' });
    const out = h('output', {});
    const row = (name, color) => {
      const fill = h('div', { class: 'fill', style: `background:${color}` });
      const v = h('div', { class: 'v' });
      return { el: h('div', { class: 'ngg-xrow' }, h('div', { class: 'n', text: name }), h('div', { class: 'track' }, fill), v), fill, v };
    };
    const rD = row('Derivations', 'var(--red)'), rF = row('Forest nodes', 'var(--blue)');
    const tD = row('Enumerate (10⁹ / s)', 'rgba(228,135,135,0.45)'), tF = row('Inside pass (10⁹ / s)', 'rgba(145,187,243,0.45)');
    const scale = Math.log10(3 ** KMAX);
    function upd() {
      const k = +inp.value; out.value = k;
      const D = 3 ** k, F = 8 * k + 2;
      rD.fill.style.width = `${(Math.log10(D + 1) / scale) * 100}%`; rD.v.textContent = big(D);
      rF.fill.style.width = `${Math.max(0.6, (Math.log10(F + 1) / scale) * 100)}%`; rF.v.textContent = fmt(F);
      tD.fill.style.width = `${(Math.log10(D * 6 + 1) / Math.log10(3 ** KMAX * 6)) * 100}%`; tD.v.textContent = dur((D * (3 * k + 2)) / 1e9);
      tF.fill.style.width = `${Math.max(0.6, (Math.log10(F + 1) / Math.log10(3 ** KMAX * 6)) * 100)}%`; tF.v.textContent = dur(F / 1e9);
    }
    inp.addEventListener('input', upd);
    rc(host,
      h('div', { class: 'ngg-explode-top' }, h('label', { text: 'Ambiguous noun phrases like “the hungry dog”' }), inp, out),
      h('div', { class: 'ngg-explode-rows' }, rD.el, rF.el, tD.el, tF.el),
      h('div', { class: 'ngg-explode-note', text: 'Each noun phrase can be derived three ways (next figure), so k of them give 3ᵏ derivations, while the forest grows by eight nodes per phrase. Bars use a logarithmic scale.' }));
    upd();
  }

  // Forest: or-nodes NP{the,hungry,dog}, N{hungry,dog}, N{dog}; three derivations sharing N{dog}.
  const FR = {
    groups: {
      NP: [{ k: 'a', name: 'NP → the N', s: 0.6 }, { k: 'd', name: 'NP → the hungry N', s: -0.4 }, { k: 'oNP', name: 'NP → a N', s: 0.4, fixed: true }],
      N: [{ k: 'b', name: 'N → hungry N', s: 0.2 }, { k: 'e', name: 'N → hungry dog', s: -0.8 }, { k: 'c', name: 'N → dog', s: 1.0 },
        { k: 'oN1', name: 'N → red N', s: 0.2, fixed: true }, { k: 'oN2', name: 'N → ball', s: 0.8, fixed: true }],
    },
    or: { R: { x: 260, y: 34, t: 'NP · the hungry dog' }, H: { x: 140, y: 190, t: 'N · hungry dog' }, D: { x: 340, y: 340, t: 'N · dog' } },
    and: { a: { x: 140, y: 112, t: 'the ⊕ N', p: 'R', ch: ['H'] }, d: { x: 400, y: 112, t: 'the hungry ⊕ N', p: 'R', ch: ['D'] },
      b: { x: 70, y: 268, t: 'hungry ⊕ N', p: 'H', ch: ['D'] }, e: { x: 230, y: 268, t: 'hungry dog', p: 'H', ch: [] },
      c: { x: 340, y: 408, t: 'dog', p: 'D', ch: [] } },
    derivs: [{ name: 'the·hungry·dog', and: ['a', 'b', 'c'] }, { name: 'the·(hungry dog)', and: ['a', 'e'] }, { name: '(the hungry)·dog', and: ['d', 'c'] }],
  };
  function forest() {
    const host = ROOT.querySelector('[data-forest]');
    if (!host) return;
    const score = {};
    for (const g of Object.values(FR.groups)) for (const r of g) score[r.k] = r.s;
    const svg = s('svg', { viewBox: '0 0 520 440', role: 'img', 'aria-label': 'Packed derivation forest with inside values' });
    const sliders = h('div', { class: 'ngg-sliders' });
    const derivs = h('div', { class: 'ngg-derivs' });
    const pg = h('div', { class: 'ngg-pg' });
    const pOut = {};
    for (const [lhs, g] of Object.entries(FR.groups)) for (const r of g) {
      if (r.fixed) continue;
      const p = h('span', { class: 'p' });
      pOut[r.k] = p;
      const inp = h('input', { type: 'range', min: -3, max: 3, step: 0.1, value: r.s, 'aria-label': `Neural score for ${r.name}` });
      inp.addEventListener('input', () => { score[r.k] = +inp.value; upd(); });
      sliders.append(h('label', { class: 'ngg-slider' }, h('span', { class: 'name', text: r.name }), p, inp));
    }
    let hot = null;
    const dRows = FR.derivs.map((d, i) => {
      const bar = h('i'), pv = h('span', { class: 'pv' });
      const row = h('div', { class: 'ngg-deriv', tabindex: 0 }, h('span', { text: d.name }), h('span', { class: 'bar' }, bar), pv);
      const on = () => { hot = i; upd(); }, off = () => { hot = null; upd(); };
      row.addEventListener('mouseenter', on); row.addEventListener('mouseleave', off); row.addEventListener('focus', on); row.addEventListener('blur', off);
      return { row, bar, pv };
    });
    rc(derivs, h('div', { class: 'ngg-label', text: 'Posterior over derivations · hover to trace', style: 'margin-bottom:6px' }), dRows.map((r) => r.row));
    function probs() {
      const p = {};
      for (const g of Object.values(FR.groups)) {
        const z = g.reduce((a, r) => a + Math.exp(score[r.k]), 0);
        for (const r of g) p[r.k] = Math.exp(score[r.k]) / z;
      }
      return p;
    }
    function upd() {
      const p = probs();
      const al = {};
      al.D = p.c;
      al.H = p.b * al.D + p.e;
      al.R = p.a * al.H + p.d * al.D;
      for (const k of Object.keys(pOut)) pOut[k].textContent = `p=${p[k].toFixed(2)}`;
      const dp = FR.derivs.map((d) => d.and.reduce((x, k) => x * p[k], 1));
      dRows.forEach((r, i) => { r.bar.style.width = pct(dp[i] / al.R, 1); r.pv.textContent = pct(dp[i] / al.R); });
      rc(pg, h('span', { text: 'Exact marginal p(G) = α(root)' }), h('b', { text: al.R.toFixed(4) }));
      const hotSet = hot == null ? new Set() : new Set(FR.derivs[hot].and);
      const g = [];
      for (const [k, a] of Object.entries(FR.and)) {
        const par = FR.or[a.p];
        g.push(s('path', { class: `f-link${hotSet.has(k) ? ' hot' : ''}`, d: `M${par.x},${par.y + 16} L${a.x},${a.y - 13}` }));
        for (const c of a.ch) { const o = FR.or[c]; g.push(s('path', { class: `f-link${hotSet.has(k) ? ' hot' : ''}`, d: `M${a.x},${a.y + 13} L${o.x},${o.y - 16}` })); }
      }
      for (const [k, a] of Object.entries(FR.and)) {
        const w = a.t.length * 7 + 22;
        g.push(s('rect', { class: 'f-and', x: a.x - w / 2, y: a.y - 13, width: w, height: 26, rx: 6, style: hotSet.has(k) ? 'stroke:var(--amber);stroke-dasharray:none' : null }),
          s('text', { class: 'f-and-t', x: a.x, y: a.y + 1, text: a.t }),
          s('text', { class: 'f-p', x: a.x + w / 2 + 6, y: a.y + 4, text: `p=${p[k].toFixed(2)}` }));
      }
      for (const [k, o] of Object.entries(FR.or)) {
        const w = o.t.length * 7.4 + 26;
        g.push(s('rect', { class: 'f-or', x: o.x - w / 2, y: o.y - 16, width: w, height: 32, rx: 9 }),
          s('text', { class: 'f-or-t', x: o.x, y: o.y + 1, text: o.t }),
          s('text', { class: 'f-alpha', x: o.x + w / 2 + 8, y: o.y + 4, text: `α = ${al[k].toFixed(3)}` }));
      }
      rc(svg, g);
    }
    rc(host, h('div', { class: 'ngg-label', text: 'Packed forest · or-nodes solid, and-nodes dashed', style: 'margin-bottom:10px' }), svg, pg, h('div', { class: 'ngg-label', text: 'Neural rule scores → softmax per left-hand side', style: 'margin-top:16px' }), sliders, derivs);
    upd();
  }

  // ================================================================== charts
  function chartFrame(host, title, sub) {
    rc(host, h('h3', { class: 'ngg-chart-h', text: title }), sub ? h('p', { class: 'ngg-chart-sub', text: sub }) : null);
  }
  function chartTransfer(host, D) {
    const T = D.transfer;
    chartFrame(host, 'KL divergence on rules hidden during training', 'Lower is better. 714 rules, 214 hidden during training; synthetic grammar with known ground truth, five seeds. Logarithmic axis.');
    const COL = { s_gd: '#6f7b88', n_lookup: 'var(--blue)', n_struct: 'var(--amber)' };
    let ni = 3;
    const ctl = h('div', { class: 'ngg-chart-ctl' }, h('span', { class: 'ngg-label', text: 'Training graphs' }));
    const chips = T.N.map((n, i) => h('button', { class: 'ngg-chip', type: 'button', 'aria-pressed': String(i === ni), text: fmt(n), onclick: () => { ni = i; chips.forEach((c, j) => c.setAttribute('aria-pressed', String(j === ni))); draw(); } }));
    ctl.append(...chips);
    const svg = s('svg', { viewBox: '0 0 1240 190', role: 'img' });
    const W = 1240, X0 = 300, X1 = 1150, lo = Math.log10(0.005), hi = Math.log10(3);
    const xs = (v) => X0 + ((Math.log10(v) - lo) / (hi - lo)) * (X1 - X0);
    function draw() {
      const g = [];
      for (const t of [0.01, 0.03, 0.1, 0.3, 1, 3]) g.push(s('line', { class: 'grid', x1: xs(t), x2: xs(t), y1: 10, y2: 160 }), s('text', { class: 'tk', x: xs(t), y: 180, 'text-anchor': 'middle', text: t }));
      T.methods.forEach((m, i) => {
        const y = 22 + i * 48, v = m.held[ni];
        g.push(s('g', { class: 'r' }, s('rect', { class: 'row-hit', x: 0, y: y - 8, width: W, height: 40 }),
          s('text', { class: 'lab', x: 0, y: y + 14, text: m.name }),
          s('rect', { x: X0, y: y + 2, width: Math.max(2, xs(v) - X0), height: 20, rx: 4, fill: COL[m.key] }),
          s('text', { class: 'val', x: xs(v) + 8, y: y + 16, text: v.toFixed(3) })));
      });
      rc(svg, g);
      const st = T.methods[2].held[ni], best = Math.min(T.methods[0].held[ni], T.methods[1].held[ni]);
      note.textContent = `At ${fmt(T.N[ni])} graphs the structural encoder's held-out KL is ${(best / st).toFixed(0)}× lower than the best model without structure.`;
    }
    const note = h('p', { class: 'ngg-caption' });
    const tbl = h('table', { class: 'ngg-dtable' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Method' }), T.N.map((n) => h('th', { text: `N=${fmt(n)} seen / held-out` })))),
      h('tbody', {}, T.methods.map((m) => h('tr', {}, h('td', { text: m.name }), m.seen.map((sv, i) => h('td', { class: 'n', text: `${sv.toFixed(3)} / ${m.held[i].toFixed(3)}` }))))));
    host.append(ctl, svg, note, h('details', {}, h('summary', { text: 'Data table (seen / held-out KL, as reported)' }), h('div', { class: 'ngg-tablewrap' }, tbl)));
    draw();
  }
  function chartCompound(host, D) {
    const C = D.compound;
    chartFrame(host, 'Per-graph latents on Redwoods', 'Regenerating sentences from 2,919 semantic graphs. 47% of the rules needed at test time are unseen in training.');
    const COL = { s_em: '#6f7b88', n_lookup: 'var(--blue)', n_struct: 'var(--amber)', c_mlp: 'var(--lav)', c_lstm: 'var(--lav)' };
    const X0 = 200, X1 = 520, lo = 0.53, hi = 0.63, xs = (v) => X0 + ((v - lo) / (hi - lo)) * (X1 - X0);
    const g = [];
    for (const t of [0.54, 0.56, 0.58, 0.60, 0.62]) g.push(s('line', { class: 'grid', x1: xs(t), x2: xs(t), y1: 6, y2: 196 }), s('text', { class: 'tk', x: xs(t), y: 214, 'text-anchor': 'middle', text: t.toFixed(2) }));
    C.forEach((m, i) => {
      const y = 20 + i * 38;
      g.push(s('g', { class: 'r' }, s('rect', { class: 'row-hit', x: 0, y: y - 14, width: 580, height: 32 }),
        s('text', { class: 'lab', x: 0, y: y + 5, text: m.name }),
        s('line', { x1: X0, x2: xs(m.bleu), y1: y, y2: y, stroke: 'var(--line)', 'stroke-width': 2 }),
        s('circle', { cx: xs(m.bleu), cy: y, r: 7, fill: COL[m.key] }),
        s('text', { class: 'val', x: xs(m.bleu) + 13, y: y + 4, text: m.bleu.toFixed(3) })));
    });
    host.append(h('div', { class: 'ngg-label', text: 'BLEU (axis does not start at zero)', style: 'margin-bottom:6px' }), s('svg', { viewBox: '0 0 580 222', role: 'img' }, g));
    const zz = C.filter((m) => m.zero != null);
    host.append(h('div', { class: 'ngg-vbars' }, h('div', { class: 'ngg-label', text: 'Test graphs assigned zero probability' }),
      zz.map((m) => h('div', { class: 'ngg-vbar' }, h('span', { text: m.name }), h('span', { class: 'track' }, h('i', { style: `width:${m.zero * 100}%;background:${COL[m.key]}` })), h('span', { class: 'v', text: pct(m.zero, m.zero < 0.1 ? 1 : 0) })))));
    host.append(h('p', { class: 'ngg-caption', text: 'A single rule distribution cannot cover the variety of Redwoods; letting rule preferences depend on each graph removes most zero-probability failures.' }));
  }
  function chartRecovery(host, D) {
    const R = D.recovery;
    chartFrame(host, 'Recovering a hidden grammar', 'Graphs are sampled from a grammar with known rule probabilities; the learner sees only the graphs. Correlation between true and learned rule probabilities, five seeds.');
    const X0 = 40, X1 = 540, Y0 = 200, Y1 = 16, lo = Math.log10(200), hi = Math.log10(6000), ylo = 0.85, yhi = 1.0;
    const xs = (n) => X0 + ((Math.log10(n) - lo) / (hi - lo)) * (X1 - X0);
    const ys = (v) => Y0 + ((v - ylo) / (yhi - ylo)) * (Y1 - Y0);
    const g = [];
    for (const t of [0.85, 0.9, 0.95, 1.0]) g.push(s('line', { class: 'grid', x1: X0, x2: X1, y1: ys(t), y2: ys(t) }), s('text', { class: 'tk', x: X0 - 8, y: ys(t) + 4, 'text-anchor': 'end', text: t.toFixed(2) }));
    R.N.forEach((n) => g.push(s('text', { class: 'tk', x: xs(n), y: Y0 + 20, 'text-anchor': 'middle', text: fmt(n) })));
    g.push(s('polyline', { points: R.N.map((n, i) => `${xs(n)},${ys(R.rho[i])}`).join(' '), fill: 'none', stroke: 'var(--mint)', 'stroke-width': 2 }));
    R.N.forEach((n, i) => g.push(s('circle', { cx: xs(n), cy: ys(R.rho[i]), r: 4.5, fill: 'var(--mint)' }), s('text', { class: 'val', x: xs(n), y: ys(R.rho[i]) - 10, 'text-anchor': 'middle', text: R.rho[i].toFixed(3) })));
    host.append(s('svg', { viewBox: '0 0 560 230', role: 'img' }, g),
      h('div', { class: 'ngg-label', text: 'Training graphs (log scale)', style: 'text-align:center' }),
      h('details', {}, h('summary', { text: 'KL divergence at each size' }),
        h('table', { class: 'ngg-dtable' }, h('tbody', {}, R.N.map((n, i) => h('tr', {}, h('td', { text: `N = ${fmt(n)}` }), h('td', { class: 'n', text: R.kl[i].toFixed(3) })))))));
  }
  function charts() {
    const map = { transfer: chartTransfer, compound: chartCompound, recovery: chartRecovery };
    ROOT.querySelectorAll('[data-chart]').forEach((host) => {
      const fn = map[host.dataset.chart];
      if (!fn) return;
      whenVisible(host, () => getData().then((D) => { rc(host); fn(host, D); }).catch((e) => fail(host, e)));
    });
  }

  // ================================================================== 06: domains
  function codeBlock(src, { bad = [] } = {}) {
    const pre = h('pre');
    const seen = new Set();
    const parts = src.split(/(\bv\d+\b)/g);
    const spans = [];
    for (const p of parts) {
      if (/^v\d+$/.test(p)) {
        const first = !seen.has(p); seen.add(p);
        const isBad = bad.includes(p);
        const sp = h('span', { class: `v${first && !isBad ? ' bind' : ''}${isBad ? ' bad' : ''}`, 'data-v': p, text: p, title: isBad ? `${p}: used without a valid binding` : first ? `${p}: binding site` : p });
        spans.push(sp); pre.append(sp);
      } else pre.append(p);
    }
    const hl = (v) => spans.forEach((x) => x.classList.toggle('hl', v != null && x.dataset.v === v));
    pre.addEventListener('mouseover', (e) => { const v = e.target.dataset && e.target.dataset.v; hl(v || null); });
    pre.addEventListener('mouseleave', () => hl(null));
    return pre;
  }
  function langPanel(D) {
    const rows = D.childes.map((c) => h('div', { class: 'ngg-vbar' },
      h('span', {}, c.stage, h('span', { style: 'color:var(--text-3)', text: ` · ${fmt(c.graphs)}` })),
      h('span', { class: 'track' }, h('i', { style: `width:${c.bleu * 100}%;background:var(--blue)` })),
      h('span', { class: 'v', text: c.bleu.toFixed(3) })));
    return [
      h('div', { class: 'ngg-panel-l' },
        h('h3', { text: 'Meaning graphs → sentences' }),
        h('div', { class: 'ngg-prose' },
          h('p', { text: 'Sentences from child-directed speech (CHILDES) and the Redwoods treebank are paired with semantic graphs in which nodes are predicates and entities and edges are their argument roles.' }),
          h('p', { text: 'A synchronous grammar learns how graph fragments correspond to words. Generating from a graph means choosing a derivation and reading off its string side, as in section 02.' })),
        h('div', { class: 'ngg-kv' },
          h('div', {}, h('b', { text: '497k' }), h('span', { text: 'CHILDES graphs across six developmental stages' })),
          h('div', {}, h('b', { text: '0.616' }), h('span', { text: 'Redwoods BLEU, compound model (EM 0.556)' })))),
      h('div', {},
        h('div', { class: 'ngg-label', text: 'Regeneration BLEU by developmental stage (EM) · graphs per stage', style: 'margin-bottom:10px' }),
        h('div', { class: 'ngg-vbars', style: 'margin-top:0' }, rows),
        h('p', { class: 'ngg-panel-note', text: 'Regeneration is near perfect for the earliest speech and gets harder from the telegraphic stage on, as derivational entropy, a measure of structural ambiguity, rises from 0.03 to above 1.2 nats.' })),
    ];
  }
  function molPanel(D) {
    const M = D.molecules;
    const stage = h('div', { class: 'ngg-preview-stage', style: 'min-height:260px' });
    const view = molView(stage, { label: 'A molecule sampled from the toy grammar' });
    const draw = () => { const m = sampleFull(); settle(m); view.reset(); view.draw(m, { animateVB: false }); };
    setTimeout(draw, 0);
    return [
      h('div', { class: 'ngg-panel-l' },
        h('h3', { text: 'Molecules with valence by construction' }),
        h('div', { class: 'ngg-prose' },
          h('p', { text: 'Atoms are nodes and bonds are edges. Nonterminal labels record how much valence each boundary atom still owes, so a rule can only form bonds an atom has room for.' }),
          h('p', { text: 'Trained by EM on ZINC-250k, the grammar is sampled directly: nothing is filtered or repaired afterwards.' })),
        h('div', { class: 'ngg-kv' },
          h('div', {}, h('b', { class: 'ok', text: '100%' }), h('span', { text: `valid · ${fmt(M.valid)} of ${fmt(M.samples)}` })),
          h('div', {}, h('b', { class: 'ok', text: '100%' }), h('span', { text: `novel against ${fmt(M.train_size)} training molecules` })),
          h('div', {}, h('b', { text: pct(M.unique, 1) }), h('span', { text: 'unique' })),
          h('div', {}, h('b', { text: M.mean_heavy_atoms.toFixed(1) }), h('span', { text: 'heavy atoms on average' })))),
      h('div', {},
        h('div', { class: 'ngg-code' },
          h('div', { class: 'ngg-code-h' }, h('span', { text: 'Toy grammar sample' }), h('button', { class: 'ngg-btn small', type: 'button', text: 'Sample', onclick: draw })),
          stage),
        h('p', { class: 'ngg-panel-note', text: 'Validity is not realism. The ZINC grammar also produces strained structures, such as allenes, that a chemist would not mistake for drug-like molecules. The guarantee covers how parts compose, not which compositions are chemically sensible.' })),
    ];
  }
  function progPanel(D) {
    const P = D.programs;
    let gi = 0;
    const gHost = h('div', {});
    const gPick = h('div', { class: 'ngg-code-pick' });
    const gBtns = P.grammar_examples.map((_, i) => h('button', { type: 'button', 'aria-pressed': String(i === gi), text: `#${i + 1}`, onclick: () => { gi = i; gBtns.forEach((b, j) => b.setAttribute('aria-pressed', String(j === gi))); showG(); } }));
    gPick.append(...gBtns);
    const gWhy = h('div', { class: 'why' });
    const WHY = [
      'Compiles; every variable is bound before use. Hover a variable to see its occurrences; underlines mark binding sites.',
      'Also compiles and is well scoped, but calling the string \'s\' would fail at run time. The grammar guarantees syntax and scope, not meaning.',
    ];
    const showG = () => { rc(gHost, codeBlock(P.grammar_examples[gi])); gWhy.textContent = WHY[gi]; };
    let li = 0;
    const lHost = h('div', {});
    const lWhy = h('div', { class: 'why' });
    const lPick = h('div', { class: 'ngg-code-pick' });
    const lBtns = P.lstm_examples.map((_, i) => h('button', { type: 'button', 'aria-pressed': String(i === li), text: `#${i + 1}`, onclick: () => { li = i; lBtns.forEach((b, j) => b.setAttribute('aria-pressed', String(j === li))); showL(); } }));
    lPick.append(...lBtns);
    const showL = () => { const ex = P.lstm_examples[li]; rc(lHost, codeBlock(ex.src, { bad: ex.bad })); lWhy.textContent = ex.why; };
    showG(); showL();
    const bars = [
      ['Graph grammar', P.grammar_valid, 'var(--mint)'],
      ['LSTM, temperature 0.8', P.lstm_valid_T08, 'var(--amber)'],
      ['LSTM, temperature 1.0', P.lstm_valid_T10, 'var(--amber)'],
      ['Grammar without variable nodes', P.no_var_node_valid, 'var(--red)'],
    ];
    return [
      h('div', { class: 'ngg-panel-l' },
        h('h3', { text: 'Python as a graph grammar' }),
        h('div', { class: 'ngg-prose' },
          h('p', { text: 'Each function becomes a graph: AST nodes plus one node per local variable, linked to every place it is bound or read.' }),
          h('p', { text: 'A nonterminal’s external nodes are exactly the variables a region of code shares with the rest of the function, so every derived program is well scoped by construction. A token-level model has to learn binding from data.' })),
        h('div', { class: 'ngg-vbars' }, h('div', { class: 'ngg-label', text: 'Samples that compile with every name bound' }),
          bars.map(([n, v, c]) => h('div', { class: 'ngg-vbar' }, h('span', { text: n }), h('span', { class: 'track' }, h('i', { style: `width:${v * 100}%;background:${c}` })), h('span', { class: 'v', text: pct(v, v < 1 ? 1 : 0) })))),
        h('p', { class: 'ngg-panel-note', text: `${fmt(P.grammar_samples)} grammar samples over three seeds. ${pct(P.lstm_binding_share, 1)} of the LSTM’s failures are binding errors. Removing only the shared variable node drops grammar validity to ${pct(P.no_var_node_valid, 1)}: binding is what does the work.` })),
      h('div', { class: 'ngg-code2' },
        h('div', { class: 'ngg-code' }, h('div', { class: 'ngg-code-h' }, h('span', { text: 'Grammar sample' }), gPick), gHost, gWhy),
        h('div', { class: 'ngg-code' }, h('div', { class: 'ngg-code-h' }, h('span', { text: 'LSTM sample' }), lPick), lHost, lWhy)),
    ];
  }
  function domains() {
    const host = ROOT.querySelector('[data-domains]');
    if (!host) return;
    const TABS = [
      ['lang', 'Language', 'semantic graphs → text', langPanel],
      ['mol', 'Molecules', 'valence by construction', molPanel],
      ['prog', 'Programs', 'scope by construction', progPanel],
    ];
    getData().then((D) => {
      const panel = h('div', { class: 'ngg-panel', role: 'tabpanel' });
      const tabs = TABS.map(([k, n, sub, fn], i) => h('button', {
        class: 'ngg-tab', role: 'tab', type: 'button', id: `ngg-tab-${k}`, 'aria-selected': String(i === 0),
        onclick: () => sel(i),
      }, h('b', { text: n }), h('span', { text: sub })));
      function sel(i) {
        tabs.forEach((t, j) => t.setAttribute('aria-selected', String(i === j)));
        panel.setAttribute('aria-labelledby', tabs[i].id);
        rc(panel, TABS[i][3](D));
      }
      const bar = h('div', { class: 'ngg-tabs', role: 'tablist' }, tabs);
      bar.addEventListener('keydown', (e) => {
        const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          const j = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
          sel(j); tabs[j].focus(); e.preventDefault();
        }
      });
      rc(host, bar, panel);
      const want = TABS.findIndex(([k]) => location.hash === `#domain-${k}`);
      sel(want >= 0 ? want : 0);
    }).catch((e) => fail(host, e));
  }

  // ================================================================== navigation
  function nav() {
    const bar = ROOT.querySelector('[data-nav]');
    if (!bar) return;
    const menu = bar.querySelector('[data-menu]');
    const links = bar.querySelector('.ngg-links');
    const onScroll = () => bar.classList.toggle('scrolled', window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    menu.addEventListener('click', () => {
      const open = links.classList.toggle('open');
      menu.setAttribute('aria-expanded', String(open));
    });
    links.addEventListener('click', (e) => { if (e.target.tagName === 'A') { links.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); } });
    const items = [...links.querySelectorAll('a')];
    const secs = items.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) {
        items.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${e.target.id}`));
      }
    }, { rootMargin: '-45% 0px -50% 0px' });
    secs.forEach((x) => io.observe(x));
  }

  // ================================================================== boot
  function safe(fn) { try { fn(); } catch (e) { console.error(e); } }
  safe(nav);
  safe(hero);
  safe(contrast);
  safe(stepper);
  safe(explode);
  safe(forest);
  safe(charts);
  safe(domains);
})();
