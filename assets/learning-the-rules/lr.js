/* Learning the Rules: replay components.
   Everything shown comes from the exported episode replays (data/episodes/*.json) and the
   offline per-hypothesis predictions (data/predictions/*.json); see hypo/web/SCHEMA.md.
   The page never simulates new outcomes: every view is a function of (episode, agent, step). */
(() => {
  'use strict';
  const ROOT = document.querySelector('.lr');
  if (!ROOT) return;
  const BASE = ROOT.dataset.base;
  const MQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => MQ.matches;
  const SVGNS = 'http://www.w3.org/2000/svg';

  // ------------------------------------------------------------------ data
  const cache = new Map();
  function getJSON(path) {
    if (!cache.has(path)) {
      cache.set(path, fetch(BASE + path).then((r) => {
        if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
        return r.json();
      }));
    }
    return cache.get(path);
  }
  const loadEp = (id) => getJSON(`episodes/${id}.json`);
  const loadPred = (id) => getJSON(`predictions/${id}.json`).catch(() => null);

  // ------------------------------------------------------------------ dom helpers
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    setAttrs(e, attrs);
    append(e, kids);
    return e;
  }
  function s(tag, attrs, ...kids) {
    const e = document.createElementNS(SVGNS, tag);
    setAttrs(e, attrs);
    append(e, kids);
    return e;
  }
  function setAttrs(e, attrs) {
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.setAttribute('class', v);
      else if (k === 'text') e.textContent = v;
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
  const rc = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((c) => c != null && c !== false));
  const pct = (p) => `${Math.round(p * 100)}%`;
  const wpct = (p) => (p >= 0.095 || p === 0 ? `${Math.round(p * 100)}%` : p >= 0.001 ? `${(p * 100).toFixed(1)}%` : '<0.1%');
  const pad2 = (n) => String(n).padStart(2, '0');
  const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ------------------------------------------------------------------ vocabulary
  const AGENTS = [
    ['search_eig_learned', 'EIG + scorer'],
    ['search_eig', 'EIG search'],
    ['oracle', 'Oracle'],
    ['reflection', 'Qwen3-8B reflection'],
    ['policy_opus', 'Claude Opus 5.5 · choice-only'],
  ];
  const AGENT_NAME = Object.fromEntries(AGENTS);
  const SEARCH = new Set(['search_eig_learned', 'search_eig']);
  const EPISODES = [
    ['lamp_gate-0', 'A decisive experiment',
      'A switch controls a lamp, but the door opens only when the agent bumps into it under the right condition. Other objects provide misleading clues.'],
    ['second_press-0', 'Repeated interactions',
      'The first press of S1 only switches it on; the door opens when S1 is pressed again. A plate that toggles a lamp and a second switch are distractors.'],
    ['box_and_switch-1', 'Composed conditions',
      'Pressing S1 opens the door, but only while the pressure plate is held down, so a box has to be pushed onto it first. The other switches are distractors; one of them toggles a lamp.'],
    ['momentary_plate-5', 'Temporal behavior',
      'The door is open only while the pressure plate P1 is pressed and closes when it is released. A second plate toggles a lamp. This family was used in development, not held out.'],
    ['leave_plate-0', 'When the scorer is wrong',
      'The door responds to leaving a plate, but only under a particular condition and after a delay. The learned scorer initially favors the wrong kind of explanation.'],
  ];
  const EP_INTRO = Object.fromEntries(EPISODES.map(([id, , d]) => [id, d]));
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  /** "Every step, if S1.on is true, set D1.open to true." -> "Every step, if S1 is on, open D1." */
  function human(rule) {
    return rule.split('\n').map((r) => r
      .replace(/(\w+)\.on is true/g, '$1 is on').replace(/(\w+)\.on is false/g, '$1 is off')
      .replace(/(\w+)\.open is true/g, '$1 is open').replace(/(\w+)\.open is false/g, '$1 is closed')
      .replace(/set (\w+)\.open to true/g, 'open $1').replace(/set (\w+)\.open to false/g, 'close $1')
      .replace(/set (\w+)\.on to true/g, 'turn $1 on').replace(/set (\w+)\.on to false/g, 'turn $1 off')
      .replace(/toggle (\w+)\.(?:open|on)/g, 'toggle $1')
      .replace(/ after (\d+) steps\.$/, ', $1 steps later.')).join(' ');
  }
  function optName(name) {
    const m = name.match(/^goal plan of a model \((.*)\)$/);
    if (m) return `Goal plan if: ${human(m[1].split(' AND ').join('\n'))}`;
    if (name === 'goal: walk with known physics') return 'Walk to the goal';
    return name.replace(/^interact /, 'Interact ').replace(/^step on and off /, 'Step on and off ')
      .replace(/^bump /, 'Bump ').replace(/^wait /, 'Wait ').replace(/^push /, 'Push ');
  }

  // visible changes between two frames, in the same wording as the traces
  const pyb = (v) => (v === true ? 'True' : v === false ? 'False' : String(v));
  function diffFrames(a, b) {
    if (!a) return [];
    const out = [];
    for (const id of Object.keys(b.objects).sort()) {
      const oa = a.objects[id] || {}, ob = b.objects[id];
      for (const k of Object.keys(ob)) {
        if (k === 'pos') {
          if (!same(oa.pos, ob.pos) && !(oa.pos == null && ob.pos == null)) out.push(ob.pos == null ? `${id} picked up` : `${id} moved`);
        } else if (oa[k] !== ob[k]) out.push(`${id}.${k}: ${pyb(oa[k])} -> ${pyb(ob[k])}`);
      }
    }
    if (b.done && !a.done) out.push('reached the goal');
    return out;
  }
  function changeText(c) {
    let m;
    if (c === 'reached the goal') return 'Goal reached';
    if ((m = c.match(/^(\w+)\.open: False -> True$/))) return `${m[1]} opened`;
    if ((m = c.match(/^(\w+)\.open: True -> False$/))) return `${m[1]} closed`;
    if ((m = c.match(/^(\w+)\.on: False -> True$/))) return `${m[1]} turned on`;
    if ((m = c.match(/^(\w+)\.on: True -> False$/))) return `${m[1]} turned off`;
    return c;
  }
  function objectAt(frame, pos, skip) {
    for (const [id, o] of Object.entries(frame.objects)) if (o.pos && same(o.pos, pos) && id !== skip) return id;
    return null;
  }
  function stepInfo(frames, k) {
    const f = frames[k], p = frames[k - 1];
    if (!p) return { kind: 'start', changes: [] };
    const changes = diffFrames(p, f).filter((c) => !/ moved$/.test(c) || /^B/.test(c));
    const a = f.action;
    if (a === 'reset') return { kind: 'reset', changes };
    if (a === 'wait') return { kind: 'wait', changes };
    if (a === 'interact') return { kind: 'interact', obj: objectAt(p, p.agent), changes };
    if (DIRS[a]) {
      if (!same(f.agent, p.agent)) {
        const pushed = Object.keys(f.objects).find((id) => /^B/.test(id) && !same(f.objects[id].pos, p.objects[id].pos));
        return { kind: 'move', dir: a, pushed, changes: changes.filter((c) => !/^B\d+ moved$/.test(c)) };
      }
      const t = [p.agent[0] + DIRS[a][0], p.agent[1] + DIRS[a][1]];
      return { kind: 'bump', dir: a, obj: objectAt(p, t), changes };
    }
    return { kind: a || 'start', changes };
  }
  function eventText(frames, k) {
    if (k === 0) return 'Initial observation';
    const i = stepInfo(frames, k);
    const ch = i.changes.map(changeText).join('; ');
    switch (i.kind) {
      case 'bump': return ch ? `${ch} after a bump` : `Agent bumped into ${i.obj || 'a wall'}`;
      case 'interact': return ch ? `${ch} after interacting with ${i.obj || 'an empty cell'}` : `Agent interacted with ${i.obj || 'an empty cell'}; nothing visible changed`;
      case 'move': return (i.pushed ? `Agent pushed ${i.pushed} ${i.dir}` : `Agent moved ${i.dir}`) + (ch ? `; ${ch}` : '');
      case 'wait': return ch ? `${ch} while the agent waited` : 'Agent waited';
      case 'reset': return 'World reset to its start state' + (ch ? `; ${ch}` : '');
      default: return ch || 'Agent acted';
    }
  }
  function notable(frames, k) {
    if (k === 0) return false;
    return stepInfo(frames, k).changes.length > 0;
  }
  function obsLine(frames, k) {
    const i = stepInfo(frames, k);
    const parts = i.changes.map(changeText);
    const f = frames[k];
    if (!i.changes.some((c) => c.startsWith('D1.')) && f.objects.D1 && !f.objects.D1.open && !f.done) parts.push('D1 remained closed');
    let how = '';
    if (i.kind === 'bump') how = ' after a bump';
    else if (i.kind === 'interact' && i.obj) how = ` (interacted with ${i.obj})`;
    return parts.join('; ') + how;
  }

  // ------------------------------------------------------------------ tooltip
  const TIP = ROOT.querySelector('[data-tip]');
  function showTip(target, title, lines) {
    if (!TIP) return;
    rc(TIP, h('b', null, title), ...lines.map((l) => h('div', null, l)));
    TIP.hidden = false;
    const r = target.getBoundingClientRect();
    const tw = TIP.offsetWidth, th = TIP.offsetHeight;
    let x = r.right + 8, y = r.top;
    if (x + tw > window.innerWidth - 8) x = r.left - tw - 8;
    if (x < 8) x = clamp(r.left, 8, window.innerWidth - tw - 8);
    if (y + th > window.innerHeight - 8) y = window.innerHeight - th - 8;
    TIP.style.left = `${x}px`;
    TIP.style.top = `${Math.max(8, y)}px`;
  }
  const hideTip = () => { if (TIP) TIP.hidden = true; };
  window.addEventListener('scroll', hideTip, { passive: true });

  // ------------------------------------------------------------------ grid renderer
  /** A world drawn from episode data; show(frames, k) is a pure function of the recorded frame. */
  class Grid {
    constructor(host, ep, opts = {}) {
      this.ep = ep;
      this.w = ep.world;
      this.T = opts.tile || 48;
      this.opts = Object.assign({ labels: true, path: true, visited: false, tips: true }, opts);
      this.dir = 'up';
      this.k = -1;
      const W = this.w.width * this.T, H = this.w.height * this.T;
      this.root = h('div', { class: 'lr-world' });
      this.svg = s('svg', { viewBox: `-2 -2 ${W + 4} ${H + 4}`, width: W + 4, height: H + 4, role: 'group', 'aria-label': `Grid world ${ep.id}, ${this.w.width} by ${this.w.height}` });
      this.root.append(this.svg);
      rc(host, this.root);
      this.build();
      this.setOpts(this.opts);
    }
    setOpts(o) {
      Object.assign(this.opts, o);
      this.root.classList.toggle('nolabels', !this.opts.labels);
      this.root.classList.toggle('nopath', !this.opts.path);
      this.root.classList.toggle('novisited', !this.opts.visited);
    }
    cell(x, y) { return [x * this.T, y * this.T]; }
    build() {
      const T = this.T, w = this.w;
      const walls = new Set(w.walls.map((p) => p.join(',')));
      const floor = s('g');
      for (let y = 0; y < w.height; y++) {
        for (let x = 0; x < w.width; x++) {
          const [px, py] = this.cell(x, y);
          floor.append(s('rect', { x: px, y: py, width: T, height: T, class: walls.has(`${x},${y}`) ? 'wall' : (x + y) % 2 ? 'floor-a' : 'floor-b' }));
        }
      }
      this.visitedG = s('g');
      const statics = s('g');
      const [gx, gy] = this.cell(...w.goal);
      const c = T / 2, r = T * 0.3;
      statics.append(s('path', { class: 'goal', d: `M${gx + c} ${gy + c - r}L${gx + c + r} ${gy + c}L${gx + c} ${gy + c + r}L${gx + c - r} ${gy + c}Z` }),
        s('text', { class: 'goal-t', x: gx + c, y: gy + c + 0.5, text: 'G' }));
      this.pathEl = s('polyline', { class: 'path', points: '' });
      this.objG = s('g');
      this.objs = {};
      const order = { plate: 0, switch: 1, lamp: 1, key: 2, door: 3, box: 4 };
      for (const o of [...w.objects].sort((a, b) => (order[a.type] ?? 1) - (order[b.type] ?? 1))) {
        const g = s('g', { class: `obj ${o.type}`, tabindex: this.opts.tips ? 0 : null, role: 'img' });
        g.append(s('rect', { class: 'hit', x: 1, y: 1, width: T - 2, height: T - 2, rx: 4 }));
        this.drawObj(g, o.type);
        g.append(s('text', { class: 'obj-label', x: 4, y: 11, text: o.id }));
        if (this.opts.tips) {
          const show = () => this.tip(o.id, g);
          g.addEventListener('mouseenter', show);
          g.addEventListener('focus', show);
          g.addEventListener('mouseleave', hideTip);
          g.addEventListener('blur', hideTip);
        }
        this.objG.append(g);
        this.objs[o.id] = { g, type: o.type };
      }
      this.agent = s('g', { class: 'agent' });
      this.agentIn = s('g', { class: 'agent-in' });
      this.agentBody = s('g');
      this.agentBody.append(s('circle', { class: 'agent-c', cx: 0, cy: 0, r: T * 0.27 }), s('path', { class: 'agent-n', d: `M0 ${-T * 0.2}L${T * 0.08} ${-T * 0.07}L${-T * 0.08} ${-T * 0.07}Z` }));
      this.agentIn.append(this.agentBody);
      this.agent.append(this.agentIn);
      this.svg.append(floor, this.visitedG, statics, this.objG, this.pathEl, this.agent);
    }
    drawObj(g, type) {
      const T = this.T, c = T / 2;
      if (type === 'door') {
        g.append(s('rect', { class: 'door-frame', x: 3, y: 3, width: T - 6, height: T - 6, rx: 3 }));
        for (const f of [0.32, 0.5, 0.68]) g.append(s('line', { class: 'door-bar', x1: T * f, y1: T * 0.2, x2: T * f, y2: T * 0.8 }));
      } else if (type === 'switch') {
        g.append(s('rect', { class: 'switch-body', x: c - T * 0.2, y: c - T * 0.2, width: T * 0.4, height: T * 0.4, rx: 3 }),
          s('circle', { class: 'switch-led', cx: c, cy: c, r: T * 0.08 }));
      } else if (type === 'lamp') {
        g.append(s('circle', { class: 'lamp-glow', cx: c, cy: c, r: T * 0.42 }), s('circle', { class: 'lamp-c', cx: c, cy: c, r: T * 0.17 }));
      } else if (type === 'plate') {
        g.append(s('rect', { class: 'plate', x: T * 0.14, y: T * 0.14, width: T * 0.72, height: T * 0.72, rx: 2 }));
      } else if (type === 'box') {
        g.append(s('rect', { class: 'box-b', x: T * 0.16, y: T * 0.16, width: T * 0.68, height: T * 0.68, rx: 3 }),
          s('path', { class: 'box-b', d: `M${T * 0.16} ${T * 0.16}L${T * 0.84} ${T * 0.84}M${T * 0.84} ${T * 0.16}L${T * 0.16} ${T * 0.84}`, fill: 'none' }));
      } else if (type === 'key') {
        g.append(s('circle', { class: 'key-k', cx: c - T * 0.12, cy: c, r: T * 0.1 }),
          s('path', { class: 'key-k', d: `M${c - T * 0.02} ${c}H${c + T * 0.22}M${c + T * 0.14} ${c}V${c + T * 0.08}M${c + T * 0.22} ${c}V${c + T * 0.08}` }));
      }
    }
    /** Show frames[k]. `animate` false jumps without transitions (scrubbing). */
    show(frames, k, animate = true) {
      this.frames = frames;
      const f = frames[k];
      const step = k - this.k;
      const anim = animate && !reduced() && Math.abs(step) === 1;
      this.root.classList.toggle('noanim', !anim);
      const T = this.T;
      for (const [id, o] of Object.entries(this.objs)) {
        const st = f.objects[id];
        if (!st || !st.pos) { o.g.style.display = 'none'; continue; }
        o.g.style.display = '';
        const [x, y] = this.cell(...st.pos);
        o.g.style.transform = `translate(${x}px, ${y}px)`;
        o.g.classList.toggle('open', !!st.open);
        o.g.classList.toggle('on', !!st.on);
        o.g.setAttribute('aria-label', this.label(id, f));
      }
      // agent heading: last move action up to k
      let dir = 'up';
      for (let i = k; i > 0; i--) if (DIRS[frames[i].action]) { dir = frames[i].action; break; }
      const rot = { up: 0, right: 90, down: 180, left: -90 }[dir];
      const [ax, ay] = this.cell(...f.agent);
      this.agent.style.transform = `translate(${ax + T / 2}px, ${ay + T / 2}px)`;
      this.agentBody.setAttribute('transform', `rotate(${rot})`);
      this.agent.setAttribute('aria-label', `Agent at ${f.agent.join(', ')}`);
      // bump: the agent tried to move and stayed put
      this.agentIn.classList.remove('bump-up', 'bump-down', 'bump-left', 'bump-right');
      if (anim && step === 1 && DIRS[f.action] && same(f.agent, frames[k - 1].agent)) {
        void this.agentIn.getBoundingClientRect();
        this.agentIn.classList.add(`bump-${f.action}`);
      }
      // path + visited
      const pts = [];
      const seen = new Set();
      for (let i = 0; i <= k; i++) {
        const p = frames[i].agent;
        pts.push(`${p[0] * T + T / 2},${p[1] * T + T / 2}`);
        seen.add(p.join(','));
      }
      this.pathEl.setAttribute('points', pts.join(' '));
      rc(this.visitedG, ...[...seen].map((key) => {
        const [x, y] = key.split(',').map(Number);
        return s('rect', { class: 'visited', x: x * T, y: y * T, width: T, height: T });
      }));
      this.k = k;
    }
    replayBump() {
      const f = this.frames[this.k];
      if (!DIRS[f.action] || reduced()) return;
      this.agentIn.classList.remove(`bump-${f.action}`);
      void this.agentIn.getBoundingClientRect();
      this.agentIn.classList.add(`bump-${f.action}`);
    }
    label(id, f) {
      const o = f.objects[id], type = this.objs[id].type;
      if (type === 'door') return `${id}, door, ${o.open ? 'open' : 'closed'}`;
      if (type === 'switch' || type === 'lamp') return `${id}, ${type}, ${o.on ? 'on' : 'off'}`;
      if (type === 'plate') return `${id}, pressure plate${this.pressed(id, f) ? ', pressed' : ''}`;
      return `${id}, ${type}`;
    }
    pressed(id, f) {
      const pos = f.objects[id].pos;
      return same(f.agent, pos) || Object.entries(f.objects).some(([oid, o]) => /^B/.test(oid) && same(o.pos, pos));
    }
    lastChange(id, prop) {
      for (let i = this.k; i > 0; i--) if (this.frames[i].objects[id]?.[prop] !== this.frames[i - 1].objects[id]?.[prop]) return `Step ${i}`;
      return 'Not yet';
    }
    tip(id, g) {
      if (!this.frames) return;
      const f = this.frames[this.k], o = f.objects[id], type = this.objs[id].type;
      const L = [];
      if (type === 'door') {
        L.push(`Visible state: ${o.open ? 'Open' : 'Closed'}`, `Blocks movement: ${o.open ? 'No' : 'Yes'}`, `Last changed: ${this.lastChange(id, 'open')}`);
      } else if (type === 'lamp') {
        L.push(`Visible state: ${o.on ? 'On' : 'Off'}`, `Last changed: ${this.lastChange(id, 'on')}`);
      } else if (type === 'switch') {
        let last = 'Not yet';
        for (let i = this.k; i > 0; i--) if (this.frames[i].action === 'interact' && same(this.frames[i - 1].agent, o.pos)) { last = `Step ${i}`; break; }
        L.push(`Visible state: ${o.on ? 'On' : 'Off'}`, `Last interaction: ${last}`);
      } else if (type === 'plate') {
        L.push(`Pressed: ${this.pressed(id, f) ? 'Yes' : 'No'}`);
      } else if (type === 'box') {
        L.push(`Position: (${o.pos.join(', ')})`, 'Pushable');
      } else if (type === 'key') {
        L.push('On the floor');
      }
      showTip(g, `${id} / ${type.toUpperCase()}`, L);
    }
  }

  // ------------------------------------------------------------------ prediction helpers
  function groupText(g, startOpen) {
    if (!g.events.length) return startOpen ? 'Door stays open' : 'Door remains closed';
    return g.events.map((e) => e.changes.map(changeText).join(', ') + ` at step ${e.k}`).join('; ');
  }
  const LETTERS = 'ABCDEFGHIJ';
  function predFor(pred, aid, t) {
    return pred?.agents?.[aid]?.decisions?.find((d) => d.t === t) || null;
  }

  // ------------------------------------------------------------------ hero
  async function hero(el) {
    const gridHost = el.querySelector('[data-hero-grid]');
    const side = el.querySelector('[data-hero-side]');
    const over = el.querySelector('[data-hero-overlay]');
    const dots = [...el.querySelectorAll('[data-hero-dots] i')];
    const foot = el.querySelector('[data-hero-foot]');
    let ep, pred;
    try { [ep, pred] = await Promise.all([loadEp(el.dataset.episode), loadPred(el.dataset.episode)]); } catch (e) { rc(gridHost, h('div', { class: 'lr-err' }, 'Could not load the episode.')); return; }
    const ag = ep.agents[el.dataset.agent];
    const frames = ag.frames;
    const grid = new Grid(gridHost, ep, { tile: 42, tips: true });
    const d0 = ag.decisions[0];
    const p2 = predFor(pred, el.dataset.agent, 2);
    // when the plate rule was contradicted, from the recorded run
    const plateDead = p2?.hypotheses?.find((x) => /occupied P1/.test(x.dsl) && x.contradicted_at)?.contradicted_at;
    const doorStep = frames.findIndex((f, i) => i > 0 && f.objects.D1.open && !frames[i - 1].objects.D1.open);
    const lampStep = frames.findIndex((f, i) => i > 0 && frames[i - 1].action !== undefined && f.action === 'interact' && f.objects.L1?.on && !frames[i - 1].objects.L1?.on);
    const pool = frames[doorStep - 1]?.n_hypotheses ?? d0.n_hypotheses;
    const elim = frames[doorStep]?.eliminated;
    const N = frames.length - 1;
    const rules = [
      { text: 'Door opens if S1 is active', p: d0.hypotheses[0].p },
      { text: 'Door opens if P1 is occupied', p: d0.hypotheses[1].p },
    ];
    let timer = null, token = 0;
    const setDots = (n) => dots.forEach((d, i) => d.classList.toggle('on', i < n));
    const overlay = (big, small, tags) => rc(over, 
      big ? h('div', { class: 'big' }, big) : null,
      small ? h('div', { class: 'small' }, small) : null,
      tags ? h('div', { class: 'tags' }, tags.map(([t, c]) => h('span', { class: `lr-tag ${c}` }, t))) : null);
    const sidePanel = (k) => {
      rc(side, h('div', { class: 'lr-label' }, 'POSSIBLE RULES'),
        ...rules.map((r, i) => {
          const dead = i === 1 && plateDead && k >= plateDead;
          return h('div', { class: `lr-prule${dead ? ' dead' : ''}` }, r.text, h('b', null, dead ? `eliminated at step ${plateDead}` : k > 0 ? `${pct(r.p)} at step 0` : pct(r.p)));
        }),
        h('p', null, plateDead && k >= plateDead ? `Standing on P1 at step ${plateDead} left the door closed, which contradicted the plate rule.` : 'Both explanations are still consistent with the observed history.'));
    };
    const wait = (ms) => new Promise((res) => { timer = setTimeout(res, ms); });
    async function walk(from, to, my, ms = 150) {
      for (let k = from; k <= to; k++) {
        if (my !== token) return false;
        grid.show(frames, k, true);
        if (side.classList.contains('show')) sidePanel(k);
        await wait(ms);
      }
      return my === token;
    }
    function final() {
      grid.show(frames, N, false);
      side.classList.add('show');
      sidePanel(N);
      overlay('WORLD SOLVED', null, [[`${N} ACTIONS`, 'amber'], ['DOOR OPENED AT STEP ' + doorStep, 'mint'], [`${elim} / ${pool} hypotheses eliminated at step ${doorStep}`, 'red']]);
      setDots(5);
      foot.textContent = 'Understanding the mechanism required an experiment, not just a plausible guess.';
    }
    async function play() {
      const my = ++token;
      clearTimeout(timer);
      if (reduced()) { final(); return; }
      side.classList.remove('show');
      grid.show(frames, 0, false);
      setDots(1);
      overlay('THE DOOR IS CLOSED.', 'Its mechanism is unknown.');
      if (!(await wait(2200), my === token)) return;
      side.classList.add('show');
      sidePanel(0);
      setDots(2);
      overlay(null, 'Two of the candidate rules, with the weights the agent gave them at its first decision.');
      await wait(2800);
      if (my !== token) return;
      setDots(3);
      overlay(null, 'Testing a hypothesis…');
      if (!(await walk(1, lampStep, my))) return;
      overlay(null, 'The switch changed the lamp, but the door did not open.', [['L1 ON', 'mint'], ['D1 CLOSED', 'blue']]);
      await wait(2600);
      if (my !== token) return;
      setDots(4);
      overlay(null, 'Walking to the door…');
      if (!(await walk(lampStep + 1, doorStep, my, 160))) return;
      overlay('DOOR OPENED', `Step ${doorStep}: the agent bumped into D1.`, [[`${elim} / ${pool} hypotheses eliminated`, 'red']]);
      await wait(2800);
      if (my !== token) return;
      if (!(await walk(doorStep + 1, N, my, 200))) return;
      final();
    }
    final();
    el.querySelector('[data-hero-replay]').addEventListener('click', play);
    if (!reduced() && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => {
        if (es.some((e) => e.isIntersecting)) { io.disconnect(); play(); }
      }, { threshold: 0.4 });
      io.observe(el);
    }
  }

  // ------------------------------------------------------------------ problem section
  async function problem(el) {
    const state = { ep: el.dataset.episode, agent: el.dataset.agent, di: 0, oi: null, reveal: false };
    const epSel = h('select', { class: 'lr-select', 'aria-label': 'Episode' });
    EPISODES.forEach(([id, name]) => epSel.append(h('option', { value: id }, `${id} — ${name}`)));
    const decSel = h('select', { class: 'lr-select', 'aria-label': 'Decision' });
    const expSel = h('select', { class: 'lr-select', 'aria-label': 'Choose a recorded experiment' });
    const left = h('div'), mid = h('div'), right = h('div');
    rc(el, 
      h('div', { class: 'lr-ctrl-row' },
        h('label', { class: 'lr-field' }, h('span', null, 'Episode'), epSel),
        h('label', { class: 'lr-field' }, h('span', null, 'Decision'), decSel)),
      h('div', { class: 'lr-cmp3' }, left, mid, right));
    let ep, pred, decs;
    async function load() {
      [ep, pred] = await Promise.all([loadEp(state.ep), loadPred(state.ep)]);
      decs = ep.agents[state.agent].decisions.filter((d) => d.options && d.hypotheses);
      rc(decSel, ...decs.map((d, i) => h('option', { value: i }, `Step ${d.t} · agent's ${ordinal(i + 1)} decision`)));
      state.di = 0;
      decSel.value = '0';
      pickDecision();
    }
    function pickDecision() {
      const d = decs[state.di];
      state.oi = d.options.findIndex((o) => o.chosen);
      state.reveal = false;
      render();
    }
    function render() {
      const d = decs[state.di], frames = ep.agents[state.agent].frames;
      const pd = predFor(pred, state.agent, d.t);
      // left: observed history up to t
      const items = [h('li', null, h('b', null, 'START'), 'Agent observes the world')];
      for (let k = 1; k <= d.t; k++) if (notable(frames, k)) items.push(h('li', null, h('b', null, `STEP ${pad2(k)}`), obsLine(frames, k)));
      const shown = items.length > 7 ? [items[0], h('li', null, h('b', null, '…'), `${items.length - 6} earlier observations`), ...items.slice(-5)] : items;
      const door = frames[d.t].objects.D1;
      shown.push(h('li', null, h('b', null, `NOW · STEP ${pad2(d.t)}`), door.open ? 'Door is open' : 'Door remains closed'));
      rc(left, h('div', { class: 'lr-label' }, 'OBSERVED SO FAR'), h('ul', { class: 'lr-hist' }, shown));
      // middle: top three recorded hypotheses
      const hyps = (pd?.hypotheses || d.hypotheses).slice(0, 3);
      rc(mid, h('div', { class: 'lr-label' }, 'CONSISTENT HYPOTHESES'),
        ...hyps.map((x, i) => h('div', { class: 'lr-hcard' },
          h('div', { class: 'lr-hcard-top' }, h('span', null, `RANK ${i + 1}`), h('span', { class: 'w' }, `${wpct(x.p)} weight`)),
          h('code', { class: 'lr-dsl' }, x.dsl || x.rule),
          h('div', { class: 'en' }, human(x.rule)),
          h('div', { class: 'lr-status ok' }, 'Consistent'))),
        h('div', { class: 'lr-small-label' }, 'Consistent does not mean correct.'));
      // right: predictions for a recorded experiment
      rc(expSel, ...d.options.map((o, i) => h('option', { value: i }, `${optName(o.name)}${o.chosen ? ' (chosen)' : ''}`)));
      expSel.value = String(state.oi);
      const o = d.options[state.oi], po = pd?.options?.[state.oi];
      const body = [];
      if (po && po.name === o.name) {
        body.push(h('div', { class: 'lr-pmeta' },
          h('span', null, 'Distinct predictions ', h('b', null, String(po.groups.length))),
          h('span', null, 'Info gain ', h('b', null, `${o.gain.toFixed(2)} bits`)),
          h('span', null, 'Actions ', h('b', null, String(o.cost)))));
        po.groups.forEach((g, gi) => {
          const hit = state.reveal && po.executed ? po.matched.includes(gi) : null;
          body.push(h('div', { class: `lr-pgroup${hit === true ? ' hit' : hit === false ? ' miss' : ''}` },
            h('div', { class: 'lr-pgroup-h' }, h('span', null, `Prediction ${LETTERS[gi]}`), h('span', { class: 'm' }, `${pct(g.mass)} weight`)),
            h('div', { class: 'what' }, groupText(g, door.open)),
            h('div', { class: 'who' }, `Rank ${g.members.map((m) => m + 1).join(', ')}`),
            hit === true ? h('div', { class: 'seen' }, '✓ matches what happened') : hit === false ? h('div', { class: 'seen no' }, '✕ contradicted') : null));
        });
        body.push(h('div', { class: 'lr-small-label' }, 'Weights of the five highest-ranked recorded hypotheses; ranks 4–5 are not listed in the middle column.'));
        if (state.reveal) {
          if (po.executed) {
            const ev = po.actual_events.length ? po.actual_events.map((e) => `${e.changes.map(changeText).join(', ')} at step ${e.k}`).join('; ') : 'No visible change';
            body.push(h('div', { class: 'lr-actual' }, h('b', null, `OBSERVED · STEPS ${d.t + 1}–${d.t + po.actual_steps}`), ev,
              po.interrupted ? h('div', { class: 'lr-note', style: 'margin-top:4px' }, `The agent replanned after ${po.actual_steps} of ${o.cost} steps, when an observation differed from its expectation.`) : null));
          } else {
            body.push(h('div', { class: 'lr-warnline' }, 'This alternative was evaluated by the planner but not executed in this replay.'));
          }
        } else {
          body.push(h('div', { style: 'margin-top:12px' }, h('button', { class: 'lr-btn small', type: 'button', onclick: () => { state.reveal = true; render(); } }, 'Show the Actual Outcome')));
        }
      } else {
        body.push(h('p', { class: 'lr-note' }, `Recorded info gain ${o.gain.toFixed(2)} bits. Per-hypothesis predictions were not exported for this experiment.`));
      }
      rc(right, h('div', { class: 'lr-label' }, 'WHAT WOULD HAPPEN NEXT?'),
        h('label', { class: 'lr-field', style: 'margin-bottom:12px;display:flex;flex-direction:column;align-items:stretch;gap:6px' }, h('span', null, 'Choose a recorded experiment'), expSel),
        ...body);
    }
    epSel.addEventListener('change', () => { state.ep = epSel.value; load(); });
    decSel.addEventListener('change', () => { state.di = +decSel.value; pickDecision(); });
    expSel.addEventListener('change', () => { state.oi = +expSel.value; state.reveal = false; render(); });
    epSel.value = state.ep;
    try { await load(); } catch (e) { rc(el, h('div', { class: 'lr-err' }, 'Could not load the recorded episode.')); }
  }
  const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');

  // ------------------------------------------------------------------ the lab
  class Lab {
    constructor(el) {
      this.el = el;
      this.st = { ep: 'lamp_gate-0', agent: 'search_eig_learned', k: 0, playing: false, speed: 1, reveal: false, path: true, visited: false, labels: true, compare: false, cmpAgent: 'search_eig', hyp: null, opt: null, tab: 'obs' };
      this.msg = '';
      this.timer = null;
      this.build();
      this.load();
    }
    build() {
      const st = this.st;
      this.epSel = h('select', { class: 'lr-select', 'aria-label': 'Episode' }, EPISODES.map(([id, name]) => h('option', { value: id }, `${id} — ${name}`)));
      this.agSel = h('select', { class: 'lr-select', 'aria-label': 'Agent' }, AGENTS.map(([id, name]) => h('option', { value: id }, name)));
      this.cmpBtn = h('button', { class: 'lr-chip', type: 'button', 'aria-pressed': 'false' }, 'Compare Agents');
      this.cmpSel = h('select', { class: 'lr-select', 'aria-label': 'Comparison agent', hidden: true }, AGENTS.map(([id, name]) => h('option', { value: id }, name)));
      this.revBtn = h('button', { class: 'lr-chip', type: 'button', 'aria-pressed': 'false' }, 'Reveal True Rules');
      this.resetBtn = h('button', { class: 'lr-chip', type: 'button' }, 'Reset View');
      this.intro = h('div', { class: 'lr-lab-intro' });
      this.msgEl = h('div', { class: 'lr-lab-msg', hidden: true, role: 'status' });
      const tog = (key, label) => {
        const b = h('button', { class: 'lr-chip', type: 'button', 'aria-pressed': String(st[key]) }, label);
        b.addEventListener('click', () => { st[key] = !st[key]; b.setAttribute('aria-pressed', String(st[key])); this.applyOpts(); });
        return b;
      };
      this.stage = h('div', { class: 'stage' });
      this.hypSec = h('section', { 'aria-label': 'Current hypotheses' });
      this.decSec = h('section', { 'aria-label': 'Decision inspector' });
      // timeline
      this.count = h('div', { class: 'lr-tl-count', 'aria-live': 'polite' });
      this.range = h('input', { type: 'range', min: 0, max: 1, value: 0, step: 1, 'aria-label': 'Replay step' });
      this.marks = h('div', { class: 'lr-marks' });
      this.ev = h('div', { class: 'lr-tl-ev' });
      const B = (label, txt, fn, cls) => h('button', { type: 'button', title: label, 'aria-label': label, class: cls, onclick: fn }, txt);
      this.playBtn = B('Play', '▶ Play', () => this.toggle(), 'play');
      const speed = h('div', { class: 'lr-speed', role: 'group', 'aria-label': 'Playback speed' },
        [0.5, 1, 2, 4].map((v) => h('button', { type: 'button', 'aria-pressed': String(v === 1), 'data-v': v, onclick: (e) => {
          st.speed = v;
          speed.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.v === v)));
          if (st.playing) { this.stop(); this.play(); }
        } }, `${v}×`)));
      const tl = h('div', { class: 'lr-tl' },
        h('div', { class: 'lr-tl-top' },
          h('div', { class: 'lr-pb' },
            B('First', '⏮', () => this.seek(0)), B('Previous Decision', '« Dec', () => this.seekDecision(-1)), B('Previous Step', '◀', () => this.seek(st.k - 1)),
            this.playBtn,
            B('Next Step', '▶', () => this.seek(st.k + 1)), B('Next Decision', 'Dec »', () => this.seekDecision(1)), B('Last', '⏭', () => this.seek(this.N))),
          speed, this.count),
        h('div', { class: 'lr-track' }, this.marks, this.range),
        this.ev,
        h('div', { class: 'lr-legend', 'aria-hidden': 'true' },
          h('span', null, h('i', { class: 't' }), 'Action'), h('span', null, h('i', { class: 'd' }), 'Planner selected a new macro-action'),
          h('span', null, h('i', { class: 'o' }), 'Visible change in the world')));
      // tabs
      this.tabs = [['obs', 'Observations'], ['dec', 'Decisions'], ['pred', 'Predictions'], ['rules', 'Rule Comparison'], ['raw', 'Raw Record']];
      this.tablist = h('div', { class: 'lr-tablist', role: 'tablist', 'aria-label': 'History' },
        this.tabs.map(([id, name]) => h('button', { type: 'button', role: 'tab', id: `lr-tab-${id}`, 'aria-controls': 'lr-tabpanel', 'aria-selected': String(id === st.tab), 'data-tab': id, onclick: () => { st.tab = id; this.renderTabs(); } }, name)));
      this.tabpanel = h('div', { class: 'lr-tabpanel', role: 'tabpanel', id: 'lr-tabpanel' });
      rc(this.el, 
        h('div', { class: 'lr-lab-bar' },
          h('span', { class: 'lr-label' }, 'Interactive Lab'),
          h('label', { class: 'lr-field' }, h('span', null, 'Episode'), this.epSel),
          h('label', { class: 'lr-field' }, h('span', null, 'Agent'), this.agSel),
          h('span', { class: 'grow' }),
          this.cmpBtn, this.cmpSel, this.revBtn, this.resetBtn),
        this.intro, this.msgEl,
        h('div', { class: 'lr-lab-main' },
          h('div', { class: 'lr-lab-world' },
            h('div', { class: 'toggles' }, tog('path', 'Show Path'), tog('visited', 'Show Visited Cells'), tog('labels', 'Show Object Labels')),
            this.stage),
          h('div', { class: 'lr-lab-side' }, this.hypSec, this.decSec)),
        tl,
        h('div', { class: 'lr-tabs' }, this.tablist, this.tabpanel));
      this.epSel.addEventListener('change', () => { st.ep = this.epSel.value; st.k = 0; st.hyp = st.opt = null; this.load(); });
      this.agSel.addEventListener('change', () => { st.agent = this.agSel.value; st.k = 0; st.hyp = st.opt = null; this.msg = ''; this.setup(); });
      this.cmpSel.addEventListener('change', () => { st.cmpAgent = this.cmpSel.value; this.setup(); });
      this.cmpBtn.addEventListener('click', () => { st.compare = !st.compare; this.setup(); });
      this.revBtn.addEventListener('click', () => { st.reveal = !st.reveal; if (st.reveal) st.tab = 'rules'; this.renderAll(false); });
      this.resetBtn.addEventListener('click', () => this.reset());
      this.range.addEventListener('input', () => { this.stop(); this.seek(+this.range.value, false); });
      this.el.addEventListener('keydown', (e) => this.key(e));
    }
    reset() {
      Object.assign(this.st, { k: 0, reveal: false, path: true, visited: false, labels: true, compare: false, hyp: null, opt: null, tab: 'obs' });
      this.el.querySelectorAll('.toggles .lr-chip').forEach((b, i) => b.setAttribute('aria-pressed', String(i !== 1)));
      this.stop();
      this.setup();
    }
    async load() {
      const st = this.st;
      this.epSel.value = st.ep;
      try {
        [this.ep, this.pred] = await Promise.all([loadEp(st.ep), loadPred(st.ep)]);
      } catch (e) {
        rc(this.stage, h('div', { class: 'lr-err' }, 'This episode could not be loaded.'));
        return;
      }
      this.setup();
    }
    open(ep, agent, k) {
      const st = this.st;
      st.agent = agent;
      st.compare = false;
      st.hyp = st.opt = null;
      this.stop();
      if (ep !== st.ep || !this.ep) { st.ep = ep; st.k = k; this.load(); } else { st.k = k; this.setup(); }
    }
    setup() {
      const st = this.st, ep = this.ep;
      if (!ep) return;
      for (const o of this.agSel.options) o.disabled = !ep.agents[o.value];
      for (const o of this.cmpSel.options) o.disabled = !ep.agents[o.value];
      if (!ep.agents[st.agent]) {
        this.msg = `No recorded replay is available for ${AGENT_NAME[st.agent]} and ${ep.id}.`;
        st.agent = 'search_eig_learned';
      }
      if (st.compare && (!ep.agents[st.cmpAgent] || st.cmpAgent === st.agent)) {
        st.cmpAgent = ['search_eig', 'search_eig_learned', 'oracle'].find((a) => a !== st.agent && ep.agents[a]);
      }
      this.agSel.value = st.agent;
      this.cmpSel.value = st.cmpAgent;
      this.cmpSel.hidden = !st.compare;
      this.cmpBtn.setAttribute('aria-pressed', String(st.compare));
      this.A = ep.agents[st.agent];
      this.C = st.compare ? ep.agents[st.cmpAgent] : null;
      this.N = Math.max(this.A.frames.length, this.C ? this.C.frames.length : 0) - 1;
      st.k = clamp(st.k, 0, this.N);
      this.range.max = this.N;
      const n = ep.agents;
      rc(this.intro, h('span', null, EP_INTRO[ep.id] || ep.blurb),
        h('span', { class: 'meta' }, `${ep.held_out ? 'held-out' : 'development family'} · optimal ${ep.optimal_steps} actions · ${AGENT_NAME[st.agent]}: ${this.A.solved ? `solved in ${this.A.steps}` : `not solved in ${this.A.steps}`}`));
      this.msgEl.hidden = !this.msg;
      this.msgEl.textContent = this.msg;
      // grids
      const T = Math.floor(Math.min((st.compare ? 300 : 580) / ep.world.width, (st.compare ? 300 : 470) / ep.world.height));
      this.stage.classList.toggle('two', !!st.compare);
      if (st.compare) {
        const c1 = h('div', { class: 'lr-cmp-col' }), c2 = h('div', { class: 'lr-cmp-col' });
        const g1 = h('div'), g2 = h('div');
        this.out1 = h('div', { class: 'out' });
        this.out2 = h('div', { class: 'out' });
        c1.append(h('div', { class: 'lr-label', style: 'color:var(--amber)' }, AGENT_NAME[st.agent]), g1, this.out1);
        c2.append(h('div', { class: 'lr-label' }, AGENT_NAME[st.cmpAgent]), g2, this.out2);
        rc(this.stage, c1, c2, h('div', { class: 'lr-note', style: 'grid-column:1/-1;text-align:center' }, 'Synchronized by action count. An agent that finishes earlier stays on its final state.'));
        this.g1 = new Grid(g1, ep, { tile: T });
        this.g2 = new Grid(g2, ep, { tile: T });
      } else {
        this.g1 = new Grid(this.stage, ep, { tile: T });
        this.g2 = null;
      }
      this.applyOpts();
      this.renderMarks();
      this.renderAll(false);
      this.msg = '';
    }
    applyOpts() {
      const o = { path: this.st.path, visited: this.st.visited, labels: this.st.labels };
      this.g1?.setOpts(o);
      this.g2?.setOpts(o);
    }
    renderMarks() {
      const fr = this.A.frames, N = this.N;
      const at = (k) => `${(k / Math.max(1, N)) * 100}%`;
      const marks = [];
      if (N <= 120) for (let k = 0; k <= Math.min(N, fr.length - 1); k++) marks.push(h('span', { class: 'lr-mk tick', style: `left:${at(k)}` }));
      for (const d of this.A.decisions) {
        if (d.t > N) continue;
        const m = h('span', { class: 'lr-mk dec', style: `left:${at(d.t)}`, title: `Step ${d.t} — planner chose: ${optName(d.text || '')}` });
        m.addEventListener('click', () => { this.stop(); this.seek(d.t); });
        marks.push(m);
      }
      for (let k = 1; k < fr.length; k++) {
        if (!notable(fr, k)) continue;
        const el = fr[k].eliminated;
        const m = h('span', { class: 'lr-mk obs', style: `left:${at(k)}`, title: `Step ${k} — ${obsLine(fr, k)}.${el ? ` ${el} candidates eliminated.` : ''}` });
        m.addEventListener('click', () => { this.stop(); this.seek(k); });
        marks.push(m);
      }
      rc(this.marks, ...marks);
    }
    decIndex(k) {
      let di = 0;
      this.A.decisions.forEach((d, i) => { if (d.t <= k) di = i; });
      return di;
    }
    seek(k, animate = true) {
      const st = this.st;
      k = clamp(k, 0, this.N);
      if (k === st.k && this.g1.k === k) return;
      const prevDi = this.decIndex(st.k);
      const fwd = k === st.k + 1;
      st.k = k;
      if (this.decIndex(k) !== prevDi) st.opt = null;
      this.renderAll(animate && Math.abs(k - (this.g1.k)) === 1 && st.speed < 4, fwd);
    }
    seekDecision(dir) {
      this.stop();
      const ts = this.A.decisions.map((d) => d.t);
      const k = this.st.k;
      const t = dir > 0 ? ts.find((x) => x > k) : [...ts].reverse().find((x) => x < k);
      if (t != null) this.seek(t); else this.seek(dir > 0 ? this.N : 0);
    }
    toggle() { if (this.st.playing) this.stop(); else this.play(); }
    play() {
      const st = this.st;
      if (st.k >= this.N) this.seek(0, false);
      st.playing = true;
      this.playBtn.textContent = '❚❚ Pause';
      this.playBtn.setAttribute('aria-label', 'Pause');
      this.playBtn.title = 'Pause';
      const ms = 520 / st.speed;
      this.timer = setInterval(() => {
        if (st.k >= this.N) { this.stop(); return; }
        this.seek(st.k + 1, true);
      }, reduced() ? Math.max(ms, 700) : ms);
    }
    stop() {
      this.st.playing = false;
      clearInterval(this.timer);
      this.playBtn.textContent = '▶ Play';
      this.playBtn.setAttribute('aria-label', 'Play');
      this.playBtn.title = 'Play';
    }
    key(e) {
      const t = e.target;
      if (t.tagName === 'SELECT' || t.tagName === 'INPUT') return;
      const k = this.st.k;
      let handled = true;
      if (e.key === 'ArrowRight' && e.shiftKey) this.seekDecision(1);
      else if (e.key === 'ArrowLeft' && e.shiftKey) this.seekDecision(-1);
      else if (e.key === 'ArrowRight') { this.stop(); this.seek(k + 1); }
      else if (e.key === 'ArrowLeft') { this.stop(); this.seek(k - 1); }
      else if (e.key === 'Home') { this.stop(); this.seek(0); }
      else if (e.key === 'End') { this.stop(); this.seek(this.N); }
      else if (e.key === ' ' && t.tagName !== 'BUTTON' && t.tagName !== 'SUMMARY') this.toggle();
      else handled = false;
      if (handled) e.preventDefault();
    }
    renderAll(animate, fwd = false) {
      const st = this.st, k = st.k;
      const fa = this.A.frames, ka = Math.min(k, fa.length - 1);
      this.g1.show(fa, ka, animate);
      if (this.g2) {
        const fc = this.C.frames, kc = Math.min(k, fc.length - 1);
        this.g2.show(fc, kc, animate);
        this.out1.textContent = ka < k ? `Finished: ${this.A.solved ? 'solved' : 'not solved'} in ${this.A.steps}` : `Action ${ka} of ${fa.length - 1}`;
        this.out2.textContent = kc < k ? `Finished: ${this.C.solved ? 'solved' : 'not solved'} in ${this.C.steps}` : `Action ${kc} of ${fc.length - 1}`;
      }
      this.range.value = k;
      this.count.textContent = `ACTION ${pad2(ka)} OF ${pad2(fa.length - 1)}`;
      const evt = ka < k ? `${AGENT_NAME[st.agent]} finished at action ${fa.length - 1}` : eventText(fa, ka);
      rc(this.ev, 'Current event: ', h('b', null, evt));
      this.revBtn.setAttribute('aria-pressed', String(st.reveal));
      this.renderHyps(ka, fwd);
      this.renderDecision(ka);
      this.renderTabs();
    }
    // ---------------- hypotheses
    hypRecords(di) {
      const d = this.A.decisions[di];
      const pd = predFor(this.pred, this.st.agent, d.t);
      return (d.hypotheses || []).map((x, j) => Object.assign({ rule: x.rule, p: x.p }, pd?.hypotheses?.[j] || {}, { j, di, t: d.t }));
    }
    renderHyps(k, fwd) {
      const st = this.st, sec = this.hypSec;
      const head = [h('div', { class: 'lr-label' }, 'CURRENT HYPOTHESES'), h('div', { class: 'sub' }, 'Executable rules still compatible with the observed history.')];
      if (!SEARCH.has(st.agent)) {
        const why = { oracle: 'The oracle is given the true rules and plans the shortest path. It keeps no hypotheses.',
          reflection: 'This agent is Qwen3-8B acting from its own written notes. It keeps no executable hypotheses; its recorded notes are shown under the decision.',
          policy_opus: 'This agent is Claude Opus 5.5 choosing each experiment from the full history. It keeps no executable hypotheses and outputs only its choice.' }[st.agent];
        rc(sec, ...head, h('p', { class: 'lr-note' }, why));
        return;
      }
      const di = this.decIndex(k);
      const d = this.A.decisions[di];
      const f = this.A.frames[k];
      const cur = this.hypRecords(di);
      const scorer = st.agent === 'search_eig_learned';
      const sum = h('div', { class: 'lr-sumrow' },
        h('span', null, 'Candidate pool: ', h('b', null, String(f.n_hypotheses ?? d.n_hypotheses ?? 'Not recorded'))),
        h('span', null, 'Top weight: ', h('b', null, d.hypotheses?.length ? pct(d.hypotheses[0].p) : 'Not recorded')),
        k > 0 && f.eliminated != null ? h('span', null, 'Eliminated this step: ', h('b', null, String(f.eliminated))) : null,
        h('span', null, 'Scorer: ', h('b', null, scorer ? 'Qwen3-8B, ≤10 calls/episode' : 'none (simplicity prior)')));
      const chosen = predFor(this.pred, st.agent, d.t)?.options?.find((o) => o.executed);
      const card = (x, rank, opts = {}) => {
        const dead = x.contradicted_at != null && x.contradicted_at <= k;
        const grp = chosen?.groups?.find((g) => g.members.includes(x.j));
        const startOpen = this.A.frames[x.t].objects.D1.open;
        const c = h('div', { class: `lr-hyp${dead ? ' dead' : ''}${dead && fwd && x.contradicted_at === k ? ' fresh' : ''}${st.hyp === `${x.t}:${x.j}` ? ' sel' : ''}`, tabindex: opts.archive ? null : 0, title: dead ? 'This candidate predicted an observation that did not occur.' : null },
          h('div', { class: 'hd' }, h('span', null, `HYPOTHESIS ${pad2(rank)}`), h('span', { class: 'w' }, dead ? 'ELIMINATED' : `${wpct(x.p)} belief weight`)),
          dead ? null : h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(1, x.p * 100)}%` })),
          h('code', { class: 'lr-dsl' }, x.dsl || x.rule),
          h('div', { class: 'en' }, human(x.rule)),
          dead ? h('div', { class: 'conflict' }, x.conflict) : h('div', { class: 'lr-status ok' }, 'Consistent with observations'),
          opts.archive ? null : h('details', null, h('summary', null, 'Details'),
            h('dl', null,
              h('dt', null, 'Description length'), h('dd', null, x.dl != null ? `${x.dl} symbols` : 'Not recorded'),
              h('dt', null, 'Learned score'), h('dd', null, scorer ? 'Not recorded separately (included in the weight)' : 'None: no scorer'),
              h('dt', null, 'Predicted observations'), h('dd', null, grp ? `For the chosen experiment: ${groupText(grp, startOpen)}` : 'Not recorded'),
              h('dt', null, 'Behavioral status'), h('dd', null, dead ? `Contradicted at step ${x.contradicted_at}` : `Consistent with steps 1–${k}; not checked against the true rule`))));
        if (!opts.archive) {
          const sel = () => { st.hyp = st.hyp === `${x.t}:${x.j}` ? null : `${x.t}:${x.j}`; this.renderHyps(k, false); this.renderDecision(k); };
          c.addEventListener('click', (e) => { if (!e.target.closest('details')) sel(); });
          c.addEventListener('keydown', (e) => { if (e.key === 'Enter') sel(); });
        }
        return c;
      };
      // hypotheses from the previous decision that this very observation contradicted
      const prev = di > 0 && d.t === k ? this.hypRecords(di - 1).filter((x) => x.contradicted_at === k) : [];
      const archive = new Map();
      for (let i = 0; i <= di; i++) for (const x of this.hypRecords(i)) if (x.contradicted_at != null && x.contradicted_at <= k && !archive.has(x.rule)) archive.set(x.rule, x);
      const list = h('div', { class: 'lr-hyps' },
        prev.length ? h('div', { class: 'lr-justgone' }, h('span', { class: 'lr-label' }, `Eliminated by step ${k}`), prev.map((x) => card(x, x.j + 1, { fwd }))) : null,
        cur.length ? cur.map((x, i) => card(x, i + 1)) : h('p', { class: 'lr-note' }, 'Not recorded'),
        archive.size ? h('details', { class: 'lr-archive' }, h('summary', null, `Eliminated hypotheses (${archive.size})`),
          [...archive.values()].map((x) => card(x, x.j + 1, { archive: true }))) : null);
      rc(sec, ...head, sum, list,
        h('p', { class: 'lr-caveat' }, `Showing the five heaviest hypotheses recorded at the decision of step ${d.t}. Weights describe the agent's current preferences over its candidate pool. They are not calibrated probabilities of ground truth.`));
    }
    // ---------------- decision inspector
    renderDecision(k) {
      const st = this.st, sec = this.decSec;
      const di = this.decIndex(k);
      const d = this.A.decisions[di];
      const head = [h('div', { class: 'lr-label' }, 'WHAT SHOULD THE AGENT TRY NEXT?')];
      if (!SEARCH.has(st.agent)) {
        const body = [h('div', { class: 'sub' }, `Decision at step ${d.t}`), h('p', null, h('b', null, 'Recorded choice: '), optName(d.text || ''))];
        if (d.error) body.push(h('p', { class: 'lr-note' }, `The model failed on this step and a heuristic explorer acted instead (${d.error}).`));
        if (d.reflection || d.notes) {
          body.push(h('details', { class: 'lr-why' }, h('summary', null, 'Recorded model output'),
            d.reflection ? h('div', { class: 'lr-llmtext' }, h('b', null, 'Reflection: '), d.reflection) : null,
            d.notes ? h('div', { class: 'lr-llmtext' }, h('b', null, 'Notes: '), d.notes) : null));
        }
        if (st.agent === 'policy_opus') body.push(h('p', { class: 'lr-note' }, 'Opus outputs only its choice; no reasoning was recorded.'));
        rc(sec, ...head, ...body);
        return;
      }
      const pd = predFor(this.pred, st.agent, d.t);
      if (st.opt == null) st.opt = Math.max(0, (d.options || []).findIndex((o) => o.chosen));
      const rows = (d.options || []).map((o, i) => {
        const tr = h('tr', { class: `o${o.chosen ? ' chosen' : ''}${i === st.opt ? ' sel' : ''}`, tabindex: 0, 'aria-selected': String(i === st.opt) },
          h('td', null, optName(o.name), h('span', { class: 'st' }, o.chosen ? 'CHOSEN' : 'ALTERNATIVE')),
          h('td', null, String(o.cost)), h('td', null, o.gain.toFixed(2)), h('td', null, pct(o.p_goal)));
        const pick = () => { st.opt = i; this.renderDecision(k); };
        tr.addEventListener('click', pick);
        tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
        return tr;
      });
      const o = d.options?.[st.opt];
      const po = pd?.options?.[st.opt];
      const detail = h('div', { class: 'lr-detail' });
      if (o && po && po.name === o.name) {
        const startOpen = this.A.frames[d.t].objects.D1.open;
        const selHyp = st.hyp && st.hyp.startsWith(`${d.t}:`) ? +st.hyp.split(':')[1] : null;
        detail.append(h('span', { class: 'lr-label' }, 'PREDICTED OUTCOMES'),
          ...po.groups.map((g, gi) => h('div', { class: 'lr-pgroup', style: selHyp != null && g.members.includes(selHyp) ? 'border-color:var(--blue)' : null },
            h('div', { class: 'lr-pgroup-h' }, h('span', null, `Prediction ${LETTERS[gi]}`), h('span', { class: 'm' }, `Belief mass: ${pct(g.mass)}`)),
            h('div', { class: 'what' }, groupText(g, startOpen)),
            h('div', { class: 'who' }, `Hypotheses ${g.members.map((m) => pad2(m + 1)).join(', ')}`))),
          h('p', { class: 'lr-note' }, 'Mass is summed over the five recorded hypotheses; the planner scored the whole pool.'));
        if (po.executed) {
          detail.append(h('button', { class: 'lr-btn small', type: 'button', onclick: () => { this.stop(); this.seek(d.t + po.actual_steps); } }, 'Play Recorded Outcome'));
        } else {
          detail.append(h('span', { class: 'lr-chip', 'aria-pressed': 'true', style: 'display:inline-block' }, 'Inspect Prediction'),
            h('p', { class: 'lr-warnline' }, 'This alternative was evaluated by the planner but not executed in this replay.'));
        }
      } else if (o) {
        detail.append(h('p', { class: 'lr-note' }, 'Per-hypothesis predictions were not recorded for this option.'));
      }
      const commit = d.options?.find((x) => x.chosen && /^goal/.test(x.name) && x.p_goal >= 0.5);
      rc(sec, ...head,
        h('div', { class: 'sub' }, `The planner simulates candidate experiments under its surviving hypotheses and compares their predicted outcomes. Decision at step ${d.t}.`),
        d.options ? h('table', { class: 'lr-opts' },
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'EXPERIMENT'), h('th', { scope: 'col' }, 'ACTIONS'), h('th', { scope: 'col' }, 'INFO GAIN'), h('th', { scope: 'col' }, 'GOAL CHANCE'))),
          h('tbody', null, rows)) : h('p', { class: 'lr-note' }, `Recorded choice: ${d.text}. Alternatives were not recorded.`),
        detail,
        h('details', { class: 'lr-why' }, h('summary', null, 'Why this experiment?'),
          h('p', null, 'The planner prefers experiments that separate competing predictions, while accounting for the number of actions required and the chance of reaching the goal.'),
          h('p', null, h('code', null, '(Information gain + 2 × goal probability) / action cost')),
          h('p', null, commit ? `Here a goal plan reached the commitment threshold (P(goal) ${pct(commit.p_goal)} ≥ 50%), so the agent chose it directly instead of maximizing the exploration score.` : 'When a goal plan reaches the commitment threshold (P(goal) ≥ 50%), the agent may choose it directly instead of maximizing this exploration score.')));
    }
    // ---------------- history tabs
    renderTabs() {
      const st = this.st;
      this.tablist.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === st.tab)));
      this.tabpanel.setAttribute('aria-labelledby', `lr-tab-${st.tab}`);
      const fr = this.A.frames, k = Math.min(st.k, fr.length - 1);
      const go = (t) => () => { this.stop(); this.seek(t); };
      let body;
      if (st.tab === 'obs') {
        const items = [h('li', { class: k === 0 ? 'cur' : '', onclick: go(0) }, h('span', { class: 's' }, 'STEP 00'), 'Initial observation')];
        let run = [];
        const flush = () => {
          if (!run.length) return;
          const r = run;
          items.push(h('li', { class: 'grp' }, h('details', null, h('summary', null, `${r.length} ordinary action${r.length > 1 ? 's' : ''} (steps ${r[0]}–${r[r.length - 1]})`),
            h('ul', null, r.map((t) => h('li', { class: t === k ? 'cur' : '', onclick: go(t) }, h('span', { class: 's' }, `STEP ${pad2(t)}`), eventText(fr, t)))))));
          run = [];
        };
        for (let t = 1; t < fr.length; t++) {
          if (notable(fr, t)) {
            flush();
            items.push(h('li', { class: t === k ? 'cur' : '', onclick: go(t) }, h('span', { class: 's' }, `STEP ${pad2(t)}`), obsLine(fr, t) + (fr[t].eliminated ? ` · ${fr[t].eliminated} candidates eliminated` : '')));
          } else run.push(t);
        }
        flush();
        body = h('ul', { class: 'lr-log' }, items);
      } else if (st.tab === 'dec') {
        const di = this.decIndex(k);
        body = h('div', null, this.A.decisions.map((d, i) => {
          const ch = d.options?.find((o) => o.chosen);
          const src = SEARCH.has(st.agent) ? 'Symbolic experiment scoring' : st.agent === 'reflection' ? 'Qwen3-8B choice after written reflection (recorded)' : st.agent === 'policy_opus' ? 'Claude Opus 5.5 choice (no reasoning recorded)' : 'Shortest path under the true rules';
          return h('div', { class: `lr-dec${i === di ? ' cur' : ''}`, onclick: go(d.t) }, h('div', { class: 's' }, `STEP ${pad2(d.t)}`),
            h('dl', null, h('dt', null, 'Selected macro'), h('dd', null, optName(ch ? ch.name : d.text || '')),
              d.gain_bits != null ? [h('dt', null, 'Expected information gain'), h('dd', null, `${d.gain_bits.toFixed(2)} bits`)] : null,
              d.p_goal != null ? [h('dt', null, 'Expected goal probability'), h('dd', null, pct(d.p_goal))] : null,
              h('dt', null, 'Reasoning source'), h('dd', null, src)));
        }));
      } else if (st.tab === 'pred') {
        if (!SEARCH.has(st.agent)) body = h('p', { class: 'lr-note' }, 'This agent makes no recorded predictions. Choose EIG + scorer or EIG search.');
        else {
          const rows = [];
          for (const d of this.A.decisions) {
            const pd = predFor(this.pred, st.agent, d.t);
            const po = pd?.options?.find((o) => o.executed);
            if (!po) continue;
            const start = fr[d.t].objects.D1.open;
            const top = po.groups[0];
            const ev = po.actual_events.length ? po.actual_events.map((e) => `${e.changes.map(changeText).join(', ')} at step ${e.k}`).join('; ') : 'No visible change';
            rows.push(h('div', { class: 'lr-pv', onclick: go(d.t) },
              h('div', { class: 's' }, `STEP ${pad2(d.t)}`),
              h('div', null, h('div', { class: 'h' }, `PREDICTED · ${optName(po.name)}`), h('div', { class: 'p' }, `${groupText(top, start)} (${pct(top.mass)} of top-5 weight)`)),
              h('div', null, h('div', { class: 'h' }, `OBSERVED · ${po.actual_steps} step${po.actual_steps > 1 ? 's' : ''}`), h('div', { class: 'a' }, ev)),
              po.interrupted ? h('div', { class: 'viol' }, 'Prediction violated — replanning triggered') : null));
          }
          body = h('div', null, h('p', { class: 'lr-note' }, 'Predicted: the door and goal outcome expected by the heaviest group of recorded hypotheses. Observed: every visible change. The planner replans when any observation differs from its most probable prediction.'), rows);
        }
      } else if (st.tab === 'rules') {
        if (!st.reveal) {
          body = h('div', null, h('p', { class: 'lr-note' }, 'The hidden mechanism stays hidden until you turn on Reveal True Rules.'),
            h('button', { class: 'lr-chip', type: 'button', onclick: () => { st.reveal = true; this.renderAll(false); } }, 'Reveal True Rules'));
        } else {
          const w = this.ep.world;
          const di = this.decIndex(k), d = this.A.decisions[di];
          const pd = predFor(this.pred, st.agent, d.t);
          const fc = this.pred?.agents?.[st.agent]?.final_check;
          const left = h('div', null, h('span', { class: 'lr-label', style: 'color:var(--mint)' }, 'TRUE MECHANISM'),
            w.true_door_rules.map((r) => h('code', null, r)),
            h('div', { class: 'lr-note', style: 'margin-top:10px' }, 'Other hidden rules'),
            w.true_rules.filter((r) => !w.true_door_rules.includes(r)).map((r) => h('code', { class: 'dim' }, r)));
          let right;
          if (SEARCH.has(st.agent) && d.hypotheses?.length) {
            const top = d.hypotheses[0];
            right = h('div', null, h('span', { class: 'lr-label', style: 'color:var(--blue)' }, "AGENT'S SELECTED MODEL"),
              h('code', null, pd?.hypotheses?.[0]?.dsl || top.rule), h('code', { class: 'dim' }, top.rule),
              h('div', { class: 'lr-note', style: 'margin-top:8px' }, `Most heavily weighted door hypothesis at the decision of step ${d.t} (${pct(top.p)}).`),
              fc ? h('p', { class: 'lr-note' }, `At the end of the episode the bounded verifier judged the agent's most probable model ${fc.door_correct ? 'behaviorally equivalent' : 'not equivalent'} to the true door mechanism (probe accuracy ${pct(fc.probe_accuracy)}). Programs can differ in their text and still make the same predictions; that is what the verifier checks.`) : null);
          } else {
            right = h('div', null, h('span', { class: 'lr-label' }, "AGENT'S SELECTED MODEL"), h('p', { class: 'lr-note' }, 'This agent keeps no executable model to compare.'));
          }
          body = h('div', { class: 'lr-rules2' }, left, right);
        }
      } else {
        const di = this.decIndex(k);
        body = h('pre', { class: 'lr-raw' }, JSON.stringify({ frame: fr[k], decision: this.A.decisions[di] }, null, 1));
      }
      rc(this.tabpanel, body);
    }
  }

  // ------------------------------------------------------------------ decision microscope
  async function microscope(el, lab) {
    let ep, pred;
    try { [ep, pred] = await Promise.all([loadEp('lamp_gate-0'), loadPred('lamp_gate-0')]); } catch (e) { rc(el, h('div', { class: 'lr-err' }, 'Could not load the episode.')); return; }
    const aid = 'search_eig_learned';
    const fr = ep.agents[aid].frames;
    const K = fr.findIndex((f, i) => i > 0 && f.objects.D1.open && !fr[i - 1].objects.D1.open); // 18
    const pool = fr[K - 1].n_hypotheses, gone = fr[K].eliminated, kept = pool - gone;
    const decBefore = [...ep.agents[aid].decisions].reverse().find((d) => d.t < K);
    const pdB = predFor(pred, aid, decBefore.t);
    const tops = pdB.hypotheses; // the five heaviest before the bump; their fate is recorded
    const topDead = tops.filter((x) => x.contradicted_at === K).length;
    const W = 240, H = 190, rows = 100;
    function poolSvg(stage) {
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'lr-pool', role: 'img', 'aria-label': stage === 0 ? `${pool} candidate programs` : `${gone} predicted the door stays closed, ${kept} predicted it opens` });
      // order: the survivors first in the "opens" block
      for (let i = 0; i < pool; i++) {
        const survivor = i < kept;
        const isTop = survivor ? i < tops.length - topDead : i - kept < topDead;
        let x, y;
        if (stage === 0) {
          const ii = (i * 37) % pool; // interleave so the eventual groups are mixed before the split
          x = 8 + Math.floor(ii / rows) * 78; y = 8 + (ii % rows) * 1.75;
        } else {
          const j = survivor ? i : i - kept;
          if (survivor) { x = 8 + Math.floor(j / 12) * 38; y = 26 + (j % 12) * 3.6; }
          else { x = 8 + Math.floor(j / 72) * 58; y = 92 + (j % 72) * 1.3; }
        }
        let cls = 'var(--line)';
        if (isTop) cls = 'var(--blue)';
        if (stage >= 3) cls = survivor ? 'var(--blue)' : 'var(--red)';
        const len = stage === 0 ? 70 : survivor ? 32 : 52;
        svg.append(s('line', { x1: x, y1: y, x2: x + len, y2: y, stroke: cls, opacity: stage >= 3 && !survivor ? 0.25 : isTop || stage >= 3 ? 1 : 0.7 }));
      }
      if (stage >= 1) {
        svg.append(s('text', { x: 8, y: 16, text: `predict D1 opens · ${kept}` }), s('text', { x: 8, y: 86, text: `predict D1 stays closed · ${gone}` }));
      }
      return svg;
    }
    const gridHost = h('div');
    const stages = [
      { h: '01 — BEFORE THE EXPERIMENT', vis: () => poolSvg(0), p: `Many programs explain the history. Blue marks the five the agent weighted most at its decision of step ${decBefore.t}.` },
      { h: '02 — PREDICT', vis: () => poolSvg(1), p: `Candidate programs disagree about what a door bump will do. ${topDead} of the five heaviest predicted the door would stay closed.` },
      { h: '03 — OBSERVE', vis: () => gridHost, p: `The door opens at step ${K}.` },
      { h: '04 — UPDATE', vis: () => poolSvg(3), p: 'The remaining explanations are now more tightly constrained by evidence.', big: `${gone} / ${pool} eliminated` },
    ];
    const cards = stages.map((st) => h('div', { class: 'lr-mstage' }, h('h4', null, st.h), h('div', { class: 'vis' }), st.big ? h('div', { class: 'big' }, st.big) : null, h('p', null, st.p)));
    const scrub = h('div', { class: 'lr-scrub', role: 'group', 'aria-label': 'Stage' }, ['Before', 'Predict', 'Observe', 'Update'].map((n, i) => h('button', { type: 'button', onclick: () => go(i) }, n)));
    rc(el, h('div', { class: 'lr-micro-stages' }, cards),
      h('div', { class: 'lr-micro-foot' }, scrub,
        h('button', { class: 'lr-btn', type: 'button', onclick: () => { lab?.open('lamp_gate-0', aid, K); document.getElementById('lab').scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' }); } }, 'Open this moment in the Interactive Lab')),
      h('p', { class: 'lr-note', style: 'margin-top:14px' }, `Counts are recorded: the pool held ${pool} candidates before step ${K} and ${gone} of them mispredicted the door. After each observation the search refills the pool with new candidates consistent with the longer history, up to its cap of 300.`));
    const grid = new Grid(gridHost, ep, { tile: 26, tips: false });
    grid.show(fr, K - 1, false);
    let cur = -1;
    function go(i) {
      cur = i;
      cards.forEach((c, j) => {
        c.classList.toggle('on', j <= i);
        c.classList.toggle('cur', j === i);
        const vis = c.querySelector('.vis');
        if (j <= i && (!vis.firstChild || j !== 2)) rc(vis, stages[j].vis());
        if (j > i && j !== 2) rc(vis, );
      });
      scrub.querySelectorAll('button').forEach((b, j) => { b.classList.toggle('on', j <= i); b.setAttribute('aria-pressed', String(j === i)); });
      if (i >= 2) {
        if (i === 2) { grid.show(fr, K - 1, false); setTimeout(() => grid.show(fr, K, true), 250); } else grid.show(fr, K, false);
      } else grid.show(fr, K - 1, false);
    }
    go(reduced() ? 3 : 0);
    if (!reduced() && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        let i = 0;
        const t = setInterval(() => { if (cur !== i) { clearInterval(t); return; } i += 1; go(i); if (i >= 3) clearInterval(t); }, 1500);
      }, { threshold: 0.5 });
      io.observe(el);
    }
  }

  // ------------------------------------------------------------------ matched failure replay
  async function duo(el) {
    const id = el.dataset.episode;
    let ep;
    try { ep = await loadEp(id); } catch (e) { rc(el, h('div', { class: 'lr-err' }, 'Could not load the episode.')); return; }
    const sides = [
      { aid: 'search_eig_learned', title: 'WITH LEARNED SCORING', cap: 'A concentrated but incorrect prior directs exploration toward misleading explanations.' },
      { aid: 'search_eig', title: 'WITHOUT LEARNED SCORING', cap: 'The simpler prior avoids some of the scorer\'s early commitments.' },
    ];
    const N = Math.max(...sides.map((x) => ep.agents[x.aid].frames.length - 1));
    let k = 0, timer = null, showHyp = false, showPath = true;
    const panels = sides.map((x) => {
      const ag = ep.agents[x.aid];
      x.ag = ag;
      x.host = h('div', { class: 'stage' });
      x.prog = h('div', { class: 'lr-prog', 'aria-hidden': 'true' }, h('span'), h('i'));
      x.stat = h('div', { class: 'stat' });
      x.hy = h('div', { class: 'hy', hidden: true });
      return h('div', { class: 'lr-duo-p' },
        h('div', { class: 'lr-duo-h' }, h('span', { class: 'lr-label', style: 'color:var(--text)' }, x.title), h('span', { class: 'o' }, `${ag.steps} ACTIONS`)),
        h('p', { class: 'cap' }, x.cap), x.host, x.prog, x.stat, x.hy);
    });
    const playB = h('button', { class: 'lr-btn small', type: 'button' }, 'Play Comparison');
    const pauseB = h('button', { class: 'lr-btn small', type: 'button' }, 'Pause');
    const restartB = h('button', { class: 'lr-btn small', type: 'button' }, 'Restart');
    const pathB = h('button', { class: 'lr-chip', type: 'button', 'aria-pressed': 'true' }, 'Show Paths');
    const hypB = h('button', { class: 'lr-chip', type: 'button', 'aria-pressed': 'false' }, 'Show Hypotheses');
    rc(el, h('div', { class: 'lr-duo' }, panels),
      h('div', { class: 'lr-duo-ctrl' }, playB, pauseB, restartB, pathB, hypB,
        h('span', { class: 'lr-note' }, 'Synchronized by action count: both replays advance one recorded action at a time.')));
    const T = Math.floor(Math.min(46, 520 / ep.world.width));
    sides.forEach((x) => { x.grid = new Grid(x.host, ep, { tile: T }); });
    function render(animate) {
      for (const x of sides) {
        const fr = x.ag.frames, kk = Math.min(k, fr.length - 1);
        x.grid.show(fr, kk, animate);
        x.grid.setOpts({ path: showPath });
        const p = (kk / N) * 100;
        x.prog.querySelector('span').style.width = `${p}%`;
        x.prog.querySelector('i').style.left = `${p}%`;
        rc(x.stat, h('span', null, `Action ${kk} of ${fr.length - 1}`), h('span', null, kk < k || kk === fr.length - 1 ? (x.ag.solved ? 'Goal reached' : 'Budget spent') : eventText(fr, kk)));
        x.hy.hidden = !showHyp;
        if (showHyp) {
          let d = x.ag.decisions[0];
          for (const dd of x.ag.decisions) if (dd.t <= kk) d = dd;
          rc(x.hy, h('div', { class: 'lr-label' }, `Top hypotheses at step ${d.t}`),
            ...(d.hypotheses || []).slice(0, 3).map((hh) => h('div', null, h('span', { class: 'w' }, `${wpct(hh.p)} `), human(hh.rule))));
        }
      }
    }
    const stop = () => { clearInterval(timer); timer = null; };
    const play = () => {
      stop();
      if (k >= N) k = 0;
      timer = setInterval(() => { if (k >= N) { stop(); return; } k += 1; render(true); }, reduced() ? 600 : 260);
    };
    playB.addEventListener('click', play);
    pauseB.addEventListener('click', stop);
    restartB.addEventListener('click', () => { stop(); k = 0; render(false); });
    pathB.addEventListener('click', () => { showPath = !showPath; pathB.setAttribute('aria-pressed', String(showPath)); render(false); });
    hypB.addEventListener('click', () => { showHyp = !showHyp; hypB.setAttribute('aria-pressed', String(showHyp)); render(false); });
    render(false);
  }

  // ------------------------------------------------------------------ method pipeline
  async function pipeline(el) {
    let ep, pred;
    try { [ep, pred] = await Promise.all([loadEp('lamp_gate-0'), loadPred('lamp_gate-0')]); } catch (e) { rc(el, h('div', { class: 'lr-err' }, 'Could not load the episode.')); return; }
    const aid = 'search_eig_learned';
    const ag = ep.agents[aid];
    const P = (t) => predFor(pred, aid, t);
    const d0 = ag.decisions[0];
    const f8 = ag.frames[8];
    const mods = [
      ['WORLD + HISTORY', 'What the agent has observed so far.', () => h('div', null,
        h('dl', { class: 'lr-kv' },
          h('dt', null, 'Agent position'), h('dd', null, `(${f8.agent.join(', ')})`),
          h('dt', null, 'Door state'), h('dd', null, f8.objects.D1.open ? 'Open' : 'Closed'),
          h('dt', null, 'Visible objects'), h('dd', null, Object.entries(f8.objects).map(([id, o]) => `${id}${'on' in o ? (o.on ? ' on' : ' off') : ''}`).join(' · ')),
          h('dt', null, 'Action history'), h('dd', null, ag.frames.slice(1, 9).map((f) => f.action).join(', '))),
        h('p', { class: 'lr-note' }, 'lamp_gate-0 after 8 actions, as recorded. Only visible state: no latent properties.'))],
      ['GRAMMAR', 'Defines a language of executable mechanisms.', () => h('div', null,
        h('code', { class: 'lr-dsl', style: 'font-size:14px' }, 'WHEN interact S2 IF L1.on=true THEN set D1.open=true'),
        h('p', { class: 'lr-note' }, 'Example of valid rule syntax, not the hidden rule for the selected episode.'),
        h('pre', { class: 'lr-raw', style: 'margin-top:12px' }, 'rule    := WHEN event [object] [IF cond (AND cond)*] THEN effect (, effect)* [AFTER n]\nevent   := interact | enter | bump | pressed | released | tick\ncond    := X.prop=value | [not] occupied X | [not] holding X\neffect  := set X.prop=value | toggle X.prop | take X | remove X'))],
      ['SYMBOLIC SEARCH', 'Enumerates and filters candidate programs.', () => {
        const pd = P(8);
        return h('div', null,
          h('ul', { class: 'lr-prog-list' }, pd.hypotheses.map((x) => {
            const dead = x.contradicted_at != null;
            return h('li', { class: dead ? 'x' : '' }, h('code', null, x.dsl), h('span', { class: 'st' }, dead ? `Eliminated at step ${x.contradicted_at}` : 'Consistent'));
          })),
          h('p', { class: 'lr-note' }, 'The five heaviest of the 300 candidates at the decision of step 8, and their recorded fate. The search keeps a bounded pool of at most 300 candidates; programs beyond the cap are not retained. It is not an exhaustive list of every consistent program.'));
      }],
      ['LEARNED SCORER', 'Ranks candidates using a fine-tuned Qwen3-8B model.', () => h('div', { class: 'lr-bars2' },
        h('div', { class: 'lr-yesno' }, h('div', null, 'Candidate mechanism'), h('div', { class: 'q' }, 'Is this the true mechanism?'), h('div', null, h('span', { class: 'y' }, 'yes'), ' / ', h('span', { class: 'no' }, 'no'))),
        h('div', null, h('p', null, 'The system compares the next-token log probabilities of "yes" and "no" to obtain a candidate score.'),
          h('p', { class: 'lr-note' }, 'The score is added to a simplicity prior: log weight = −0.3 × description length + score. At most 10 scorer calls per episode.')))],
      ['EXPERIMENT PLANNER', 'Chooses actions that distinguish competing predictions.', () => h('div', null,
        h('table', { class: 'lr-opts', style: 'max-width:620px' },
          h('thead', null, h('tr', null, h('th', null, 'EXPERIMENT'), h('th', null, 'ACTIONS'), h('th', null, 'INFO GAIN'), h('th', null, 'GOAL CHANCE'))),
          h('tbody', null, d0.options.slice(0, 3).map((o) => h('tr', { class: o.chosen ? 'chosen' : '' }, h('td', null, optName(o.name), h('span', { class: 'st' }, o.chosen ? 'CHOSEN' : 'ALTERNATIVE')), h('td', null, String(o.cost)), h('td', null, `${o.gain.toFixed(2)} bits`), h('td', null, pct(o.p_goal)))))),
        h('p', { class: 'lr-note' }, 'Recorded at the first decision of lamp_gate-0 (EIG + scorer).'),
        h('details', { class: 'lr-why' }, h('summary', null, 'View planning rule'),
          h('p', null, h('code', null, 'score = (information gain + 2 × P(goal)) / actions')),
          h('p', null, 'Information gain is the entropy of the predicted outcomes, weighted by belief. Once a goal plan reaches P(goal) ≥ 0.5 the agent follows it. Execution continues while observations match the most probable prediction; a surprise triggers replanning.')))],
      ['OBSERVE + UPDATE', 'Executes the selected action and removes contradicted hypotheses.', () => {
        const a = P(2), b = P(3);
        const bars = (pd, title, markDead) => h('div', null, h('div', { class: 'lr-label', style: 'margin-bottom:8px' }, title),
          pd.hypotheses.map((x) => {
            const dead = markDead && x.contradicted_at != null && x.contradicted_at <= 3;
            return h('div', { class: `row${dead ? ' dead' : ''}` }, h('code', { title: x.dsl }, x.dsl), h('div', { class: 'b' }, h('i', { style: `width:${Math.max(1, x.p * 100)}%` })), h('span', null, dead ? 'out' : pct(x.p)));
          }));
        return h('div', null, h('div', { class: 'lr-bars2' }, bars(a, 'Before · decision at step 2', true), bars(b, 'After · decision at step 3', false)),
          h('p', { class: 'lr-note' }, 'At step 3 the agent stood on P1 and the door stayed closed, which contradicted the plate rules. The weight moved to the switch rule. Recorded top-five weights from lamp_gate-0.'));
      }],
    ];
    const detail = h('div', { class: 'lr-moddetail', 'aria-live': 'polite' });
    const btns = mods.map(([t, d], i) => h('button', { class: 'lr-mod', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'lr-moddetail' },
      h('div', { class: 'n' }, pad2(i + 1)), h('div', { class: 't' }, t), h('div', { class: 'd' }, d)));
    detail.id = 'lr-moddetail';
    const loop = h('div', { class: 'lr-pipe-loop', 'aria-hidden': 'true' });
    loop.innerHTML = '<svg viewBox="0 0 1000 30" preserveAspectRatio="none"><path d="M915 0 V18 H85 V0" fill="none" stroke="#343d47" stroke-width="1.2" vector-effect="non-scaling-stroke"/><text x="500" y="28" fill="#717c87" font-family="IBM Plex Mono, monospace" font-size="11" text-anchor="middle">new observation → history</text></svg>';
    function pick(i) {
      btns.forEach((b, j) => b.setAttribute('aria-expanded', String(i === j)));
      rc(detail, h('span', { class: 'lr-label' }, mods[i][0]), mods[i][2]());
    }
    btns.forEach((b, i) => {
      b.addEventListener('click', () => pick(i));
      const hl = (on) => {
        b.classList.toggle('hl', on);
        b.classList.toggle('hl-out', on);
        if (btns[i - 1]) btns[i - 1].classList.toggle('hl-out', on);
      };
      b.addEventListener('mouseenter', () => hl(true));
      b.addEventListener('mouseleave', () => hl(false));
      b.addEventListener('focus', () => hl(true));
      b.addEventListener('blur', () => hl(false));
    });
    rc(el, h('div', { class: 'lr-pipe' }, btns), loop, detail);
    pick(4);
  }

  // ------------------------------------------------------------------ navigation
  function nav() {
    const bar = ROOT.querySelector('[data-nav]');
    const links = [...bar.querySelectorAll('.lr-links a')];
    const menu = bar.querySelector('[data-menu]');
    const list = bar.querySelector('.lr-links');
    const onScroll = () => bar.classList.toggle('scrolled', window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    menu.addEventListener('click', () => {
      const open = !list.classList.contains('open');
      list.classList.toggle('open', open);
      menu.setAttribute('aria-expanded', String(open));
    });
    links.forEach((a) => a.addEventListener('click', () => { list.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); }));
    // sections that belong to each nav item
    const groups = { overview: ['overview'], problem: ['problem'], lab: ['lab', 'closer', 'counterexample'], method: ['method', 'training'], results: ['results', 'generation', 'formal', 'implementation', 'scope'] };
    const owner = {};
    for (const [k, ids] of Object.entries(groups)) for (const id of ids) owner[id] = k;
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          const k = owner[e.target.id];
          links.forEach((a) => {
            const on = a.getAttribute('href') === `#${k}`;
            a.classList.toggle('active', on);
            if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
          });
        }
      }, { rootMargin: '-45% 0px -50% 0px' });
      Object.keys(owner).forEach((id) => { const sec = document.getElementById(id); if (sec) io.observe(sec); });
    }
  }

  // ------------------------------------------------------------------ boot
  nav();
  const heroEl = ROOT.querySelector('[data-hero]');
  if (heroEl) hero(heroEl);
  const probEl = ROOT.querySelector('[data-problem]');
  if (probEl) problem(probEl);
  const labEl = ROOT.querySelector('[data-lab]');
  const lab = labEl ? new Lab(labEl) : null;
  ROOT.querySelectorAll('[data-open-lab]').forEach((a) => a.addEventListener('click', () => lab?.open('lamp_gate-0', 'search_eig_learned', 0)));
  const microEl = ROOT.querySelector('[data-micro]');
  if (microEl) microscope(microEl, lab);
  const duoEl = ROOT.querySelector('[data-duo]');
  if (duoEl) duo(duoEl);
  const pipeEl = ROOT.querySelector('[data-pipe]');
  if (pipeEl) pipeline(pipeEl);
  window.LR = { getJSON, h, s, pct, reduced, showTip, hideTip };
})();
