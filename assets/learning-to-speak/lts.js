/* Learning to Speak: interactive components.
   - Meaning graphs: the actual EDS graphs the English Resource Grammar assigns to these CHILDES utterances
     (quantifiers kept, top/index omitted). Node positions are hand-placed.
   - Derivations (hero + stepper): simplified SHRG derivations of those graphs, written by hand to show the idea.
     Category labels are coarse (S, NP, VP, V, N), not the induced grammar's fine-grained labels.
   - EM demo: a made-up toy grammar and corpus; EM itself is computed live.
   - Stage explorer: real child utterances from CHILDES, with age in months and whether the ERG parsed them.
   - Charts: numbers from data/results.json (paper Tables 2-4). */
(() => {
  'use strict';
  const ROOT = document.querySelector('.lts');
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
  const f3 = (x) => x.toFixed(3);

  let dataP = null;
  const getData = () => (dataP ||= fetch(BASE + 'results.json').then((r) => {
    if (!r.ok) throw new Error(`results.json: HTTP ${r.status}`);
    return r.json();
  }));
  const fail = (el, err) => { rc(el, h('div', { class: 'lts-err', text: `Could not load this figure (${err.message}).` })); };

  function whenVisible(el, fn) {
    if (!('IntersectionObserver' in window)) { fn(); return; }
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
    }, { rootMargin: '200px' });
    io.observe(el);
  }

  // ================================================================== examples
  // kind: p = predicate, q = quantifier. Edges point from predicate to argument.
  // steps: each lists the sentence after applying `rule`; tokens are open pieces {cat, own:[nodes]}
  // or words {w, own:[nodes]}. A node not owned by any open piece has been expressed.
  const EX = {
    bear: {
      text: 'Bear book.', age: 16, stage: 'Holophrastic', vb: [560, 310],
      nodes: {
        unk: ['unknown', 280, 40, 'p'],
        cmp: ['compound', 280, 125, 'p'],
        bear: ['_bear_n_1', 130, 200, 'p'],
        book: ['_book_n_of', 430, 200, 'p'],
        q2: ['udef_q', 130, 280, 'q'],
        q1: ['udef_q', 430, 280, 'q'],
      },
      edges: [['unk', 'book', 'ARG'], ['cmp', 'book', 'ARG1'], ['cmp', 'bear', 'ARG2'], ['q2', 'bear', 'BV'], ['q1', 'book', 'BV']],
      words: [['Bear', ['bear', 'q2']], ['book', ['book', 'q1']]],
      steps: [
        { rule: null, toks: [{ cat: 'FRAG', own: ['unk', 'cmp', 'bear', 'book', 'q1', 'q2'] }], note: 'A fragment, not a full sentence. The whole meaning starts as one open piece.' },
        { rule: 'FRAG → NP', toks: [{ cat: 'NP', own: ['cmp', 'bear', 'book', 'q1', 'q2'] }], note: 'The "unknown" node only marks the utterance as a fragment. The rule expresses it without adding any words.' },
        { rule: 'NP → N N', toks: [{ cat: 'N', own: ['bear', 'q2'] }, { cat: 'N', own: ['book', 'q1'] }], note: 'Putting two nouns side by side is a construction in its own right. The "compound" node is expressed by this rule, not by either word.' },
        { rule: 'N → bear', toks: [{ w: 'Bear', own: ['bear', 'q2'] }, { cat: 'N', own: ['book', 'q1'] }], note: 'The first noun becomes a word.' },
        { rule: 'N → book', toks: [{ w: 'Bear', own: ['bear', 'q2'] }, { w: 'book.', own: ['book', 'q1'] }], note: 'Every part of the meaning has been expressed: “Bear book.”' },
      ],
    },
    daddy: {
      text: 'Daddy wants it.', age: 20, stage: 'Two-word', vb: [560, 290],
      nodes: {
        want: ['_want_v_1', 280, 50, 'p'],
        daddy: ['named(Daddy)', 110, 160, 'p'],
        it: ['pron', 450, 160, 'p'],
        q1: ['proper_q', 110, 250, 'q'],
        q2: ['pronoun_q', 450, 250, 'q'],
      },
      edges: [['want', 'daddy', 'ARG1'], ['want', 'it', 'ARG2'], ['q1', 'daddy', 'BV'], ['q2', 'it', 'BV']],
      words: [['Daddy', ['daddy', 'q1']], ['wants', ['want']], ['it', ['it', 'q2']]],
      steps: [
        { rule: null, toks: [{ cat: 'S', own: ['want', 'daddy', 'it', 'q1', 'q2'] }], note: 'Start from the meaning the child wants to express. All of it is one open piece, labelled S for sentence.' },
        { rule: 'S → NP VP', toks: [{ cat: 'NP', own: ['daddy', 'q1'] }, { cat: 'VP', own: ['want', 'it', 'q2'] }], note: 'Cut off the subject. The rule also fixes the order: subject first, then the verb phrase. The ARG1 arrow now crosses between the two pieces; that is where they will be glued back together.' },
        { rule: 'NP → Daddy', toks: [{ w: 'Daddy', own: ['daddy', 'q1'] }, { cat: 'VP', own: ['want', 'it', 'q2'] }], note: 'A lexical rule turns the subject piece into a word.' },
        { rule: 'VP → V NP', toks: [{ w: 'Daddy', own: ['daddy', 'q1'] }, { cat: 'V', own: ['want'] }, { cat: 'NP', own: ['it', 'q2'] }], note: 'Split the verb phrase into the verb and its object.' },
        { rule: 'V → wants', toks: [{ w: 'Daddy', own: ['daddy', 'q1'] }, { w: 'wants', own: ['want'] }, { cat: 'NP', own: ['it', 'q2'] }], note: 'The verb gets its word. The ending, "wants" with an s, agrees with the subject.' },
        { rule: 'NP → it', toks: [{ w: 'Daddy', own: ['daddy', 'q1'] }, { w: 'wants', own: ['want'] }, { w: 'it.', own: ['it', 'q2'] }], note: 'Every part of the meaning has been expressed: “Daddy wants it.”' },
      ],
    },
    batman: {
      text: 'I want to be Batman.', age: 30, stage: 'Telegraphic', vb: [560, 300],
      nodes: {
        want: ['_want_v_1', 290, 50, 'p'],
        i: ['pron', 90, 170, 'p'],
        be: ['_be_v_id', 300, 170, 'p'],
        bat: ['named(Batman)', 468, 170, 'p'],
        q1: ['pronoun_q', 90, 260, 'q'],
        q2: ['proper_q', 468, 260, 'q'],
      },
      edges: [['want', 'i', 'ARG1'], ['want', 'be', 'ARG2'], ['be', 'i', 'ARG1'], ['be', 'bat', 'ARG2'], ['q1', 'i', 'BV'], ['q2', 'bat', 'BV']],
      words: [['I', ['i', 'q1']], ['want', ['want']], ['to', []], ['be', ['be']], ['Batman', ['bat', 'q2']]],
      steps: [
        { rule: null, toks: [{ cat: 'S', own: ['want', 'i', 'be', 'bat', 'q1', 'q2'] }], note: 'Notice that "pron" (the child, I) has two arrows coming in: the one who wants, and the one who would be Batman.' },
        { rule: 'S → NP VP', toks: [{ cat: 'NP', own: ['i', 'q1'] }, { cat: 'VP', own: ['want', 'be', 'bat', 'q2'] }], note: 'Cut off the subject. Two arrows now cross between the pieces, both pointing at I.' },
        { rule: 'NP → I', toks: [{ w: 'I', own: ['i', 'q1'] }, { cat: 'VP', own: ['want', 'be', 'bat', 'q2'] }], note: 'The subject becomes a word.' },
        { rule: 'VP → V VP', toks: [{ w: 'I', own: ['i', 'q1'] }, { cat: 'V', own: ['want'] }, { cat: 'VP', own: ['be', 'bat', 'q2'] }], note: 'Split off the verb. The ARG2 arrow from want to be now crosses between the pieces, so be is the glue node. Both pieces also still point at the I that was already said, which is how one word ends up filling two roles.' },
        { rule: 'V → want', toks: [{ w: 'I', own: ['i', 'q1'] }, { w: 'want', own: ['want'] }, { cat: 'VP', own: ['be', 'bat', 'q2'] }], note: 'The verb gets its word.' },
        { rule: 'VP → to be NP', toks: [{ w: 'I', own: ['i', 'q1'] }, { w: 'want', own: ['want'] }, { w: 'to', own: [] }, { w: 'be', own: ['be'] }, { cat: 'NP', own: ['bat', 'q2'] }], note: 'This rule adds "to", a word with no meaning of its own. Nothing in the graph corresponds to it, but the grammar knows English needs it here.' },
        { rule: 'NP → Batman', toks: [{ w: 'I', own: ['i', 'q1'] }, { w: 'want', own: ['want'] }, { w: 'to', own: [] }, { w: 'be', own: ['be'] }, { w: 'Batman.', own: ['bat', 'q2'] }], note: 'Every part of the meaning has been expressed: “I want to be Batman.”' },
      ],
    },
    squirrels: {
      text: 'I saw squirrels.', age: 56, stage: 'Later multi-word', vb: [560, 290],
      nodes: {
        see: ['_see_v_1', 280, 50, 'p'],
        i: ['pron', 110, 160, 'p'],
        sq: ['_squirrel_n_1', 450, 160, 'p'],
        q1: ['pronoun_q', 110, 250, 'q'],
        q2: ['udef_q', 450, 250, 'q'],
      },
      edges: [['see', 'i', 'ARG1'], ['see', 'sq', 'ARG2'], ['q1', 'i', 'BV'], ['q2', 'sq', 'BV']],
      words: [['I', ['i', 'q1']], ['saw', ['see']], ['squirrels', ['sq', 'q2']]],
    },
    big: {
      text: 'This is too big.', age: 61, stage: 'Mature', vb: [560, 290],
      nodes: {
        too: ['_too_x_comp', 380, 45, 'p'],
        big: ['_big_a_1', 380, 150, 'p'],
        ent: ['generic_entity', 150, 150, 'p'],
        q: ['_this_q_dem', 150, 250, 'q'],
      },
      edges: [['too', 'big', 'ARG1'], ['big', 'ent', 'ARG1'], ['q', 'ent', 'BV']],
      words: [['This', ['ent', 'q']], ['is', []], ['too', ['too']], ['big', ['big']]],
    },
  };

  // ================================================================== graph view
  const NH = 28;
  const nodeW = (label, kind) => label.length * (kind === 'q' ? 6.6 : 7.4) + (kind === 'q' ? 16 : 22);

  function clipPt(x0, y0, x1, y1, w, hh) {
    // point where the segment from (x0,y0) toward box centre (x1,y1) meets the box of size w x hh
    const dx = x0 - x1, dy = y0 - y1;
    const t = Math.min(dx ? (w / 2) / Math.abs(dx) : Infinity, dy ? (hh / 2) / Math.abs(dy) : Infinity);
    return [x1 + dx * t, y1 + dy * t];
  }

  let gid = 0;
  function graphView(ex, { labels = true } = {}) {
    const id = `lts-ah-${++gid}`;
    const [W, H] = ex.vb;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Meaning graph of “${ex.text}”` });
    svg.append(s('defs', null,
      s('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
        s('path', { d: 'M0,0 L10,5 L0,10 z', class: 'g-ah' }))));
    const hullG = s('g');
    const edgeG = s('g');
    const nodeG = s('g');
    svg.append(hullG, edgeG, nodeG);
    const N = {};
    for (const [k, [label, x, y, kind]] of Object.entries(ex.nodes)) {
      const w = nodeW(label, kind), hh = kind === 'q' ? 22 : NH;
      const rect = s('rect', { x: x - w / 2, y: y - hh / 2, width: w, height: hh, rx: hh / 2, class: `g-n ${kind}` });
      const ring = s('rect', { x: x - w / 2 - 5, y: y - hh / 2 - 5, width: w + 10, height: hh + 10, rx: hh / 2 + 5, class: 'g-ring' });
      const t = s('text', { x, y: y + 0.5, class: `g-t ${kind}`, text: label });
      const g = s('g', { class: 'g-node' }, ring, rect, t);
      nodeG.append(g);
      N[k] = { x, y, w, h: hh, g };
    }
    const E = ex.edges.map(([a, b, lab]) => {
      const A = N[a], B = N[b];
      const [x0, y0] = clipPt(B.x, B.y, A.x, A.y, A.w + 2, A.h + 2);
      const [x1, y1] = clipPt(A.x, A.y, B.x, B.y, B.w + 8, B.h + 8);
      const line = s('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'g-e', 'marker-end': `url(#${id})` });
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      const lw = lab.length * 6.4 + 8;
      const lg = labels ? s('g', { class: 'g-el' }, s('rect', { x: mx - lw / 2, y: my - 8, width: lw, height: 16, rx: 4 }), s('text', { x: mx, y: my + 0.5, text: lab })) : null;
      const g = s('g', { class: 'g-edge' }, line, lg);
      edgeG.append(g);
      return { a, b, g };
    });

    // state: { open: [{cat, own}], hi: Set|null }
    function update({ open = null, hi = null } = {}) {
      const owner = {};
      if (open) open.forEach((p, i) => p.own.forEach((n) => { owner[n] = i; }));
      // a node is "shared" if it is owned by one open piece and pointed at from another open piece
      const shared = new Set();
      if (open) for (const e of E) {
        const oa = owner[e.a], ob = owner[e.b];
        if (oa != null && ob != null && oa !== ob) shared.add(e.b);
        if (oa != null && ob == null) { /* argument already expressed */ }
      }
      for (const [k, n] of Object.entries(N)) {
        const st = open == null ? 'plain' : owner[k] != null ? 'open' : 'done';
        n.g.setAttribute('class', `g-node ${st}${shared.has(k) ? ' shared' : ''}${hi ? (hi.has(k) ? ' hi' : ' dim') : ''}`);
      }
      for (const e of E) {
        const oa = owner[e.a], ob = owner[e.b];
        let st = 'plain';
        if (open) st = oa == null && ob == null ? 'done' : oa != null && ob != null && oa !== ob ? 'cross' : oa != null ? 'open' : 'done';
        const dim = hi && !(hi.has(e.a) && hi.has(e.b));
        e.g.setAttribute('class', `g-edge ${st}${dim ? ' dim' : ''}`);
      }
      // hulls around open pieces
      const hulls = [];
      if (open) open.forEach((p) => {
        if (!p.own.length) return;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const k of p.own) { const n = N[k]; x0 = Math.min(x0, n.x - n.w / 2); x1 = Math.max(x1, n.x + n.w / 2); y0 = Math.min(y0, n.y - n.h / 2); y1 = Math.max(y1, n.y + n.h / 2); }
        const pad = 14;
        x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
        const lw = p.cat.length * 8 + 14;
        hulls.push(s('g', { class: 'g-hull' },
          s('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 16, class: 'g-hull-r' }),
          s('rect', { x: x0 + 10, y: y0 - 9, width: lw, height: 18, rx: 5, class: 'g-hull-lb' }),
          s('text', { x: x0 + 10 + lw / 2, y: y0 + 0.5, class: 'g-hull-t', text: p.cat })));
      });
      rc(hullG, hulls);
    }
    update();
    return { svg, update };
  }

  function sentenceView(toks, { prevToks = null } = {}) {
    const prevWords = new Set((prevToks || []).filter((t) => t.w != null).map((t) => t.w + t.own.join()));
    return toks.map((t) => t.w != null
      ? h('span', { class: `lts-w${prevToks && !prevWords.has(t.w + t.own.join()) ? ' new' : ''}${t.own.length ? '' : ' empty'}`, text: t.w })
      : h('span', { class: 'lts-nt', text: t.cat }));
  }

  // ================================================================== hero
  function hero() {
    const host = ROOT.querySelector('[data-hero]');
    if (!host) return;
    const stage = host.querySelector('[data-hero-stage]');
    const sent = host.querySelector('[data-hero-sent]');
    const foot = host.querySelector('[data-hero-foot]');
    const title = host.querySelector('[data-hero-title]');
    const pauseB = host.querySelector('[data-hero-pause]');
    const nextB = host.querySelector('[data-hero-next]');
    const order = ['daddy', 'batman', 'bear'];
    let ei = 0, si = 0, view = null, timer = 0, paused = false;

    function load(i) {
      ei = (i + order.length) % order.length; si = 0;
      const ex = EX[order[ei]];
      view = graphView(ex, { labels: true });
      rc(stage, view.svg);
      title.textContent = `CHILD, ${ex.age} MONTHS`;
      draw();
    }
    function draw() {
      const ex = EX[order[ei]];
      const st = ex.steps[si];
      view.update({ open: st.toks.filter((t) => t.cat) });
      rc(sent, h('span', { class: 'lts-rule-chip', text: st.rule || 'meaning' }), h('span', { class: 'lts-sent-ws' }, sentenceView(st.toks, { prevToks: si ? ex.steps[si - 1].toks : null })));
      foot.textContent = si === ex.steps.length - 1 ? `What the child said at ${ex.age} months, rebuilt from its meaning.` : 'Each step splits off one piece of the meaning and decides where its words go.';
    }
    function tick() {
      const ex = EX[order[ei]];
      if (si < ex.steps.length - 1) { si++; draw(); schedule(si === ex.steps.length - 1 ? 3200 : 1500); }
      else { load(ei + 1); schedule(1600); }
    }
    function schedule(ms) { clearTimeout(timer); if (!paused) timer = setTimeout(tick, ms); }
    function setPaused(p) { paused = p; pauseB.textContent = p ? 'Play' : 'Pause'; if (p) clearTimeout(timer); else schedule(900); }
    pauseB.addEventListener('click', () => setPaused(!paused));
    nextB.addEventListener('click', () => { load(ei + 1); if (!paused) schedule(1600); });
    load(0);
    if (reduced()) {
      // show the finished derivation; the user can still step with "Next utterance"
      si = EX[order[0]].steps.length - 1; draw(); setPaused(true);
    } else {
      // pause when off-screen
      if ('IntersectionObserver' in window) {
        new IntersectionObserver((es) => {
          const vis = es.some((e) => e.isIntersecting);
          if (!vis) clearTimeout(timer); else if (!paused) schedule(1200);
        }).observe(host);
      } else schedule(1500);
    }
  }

  // ================================================================== 01 bridge
  function bridge() {
    const host = ROOT.querySelector('[data-bridge]');
    if (!host) return;
    const MODES = {
      comp: { name: 'Comprehension', sub: 'hear words → find the meaning', from: 'utt', note: 'Understanding: the child hears “Daddy wants it” and uses the interface to recover who wants what.' },
      prod: { name: 'Production', sub: 'have a meaning → find the words', from: 'mean', note: 'Speaking: the child has the meaning in mind and uses the same interface to find the words, in the right order.' },
    };
    let mode = 'prod';
    const tabs = Object.entries(MODES).map(([k, m]) => h('button', { class: 'lts-chip', type: 'button', 'aria-pressed': String(k === mode), onclick: () => set(k) }, m.name));
    const flow = h('div', { class: 'lts-bridge-flow' });
    const note = h('p', { class: 'lts-bridge-note' });
    const mini = graphView(EX.daddy, { labels: false });
    mini.svg.classList.add('mini');
    const box = (cls, lab, body, sub) => h('div', { class: `lts-bbox ${cls}` }, h('div', { class: 'lts-label', text: lab }), body, h('div', { class: 'sub', text: sub }));
    const utt = box('utt', '① Utterance', h('div', { class: 'big', text: '“Daddy wants it.”' }), 'what is said');
    const ssi = box('ssi', '② Interface', h('div', { class: 'big mono', text: 'S → NP VP …' }), 'grammar rules pairing meaning with form');
    const mean = box('mean', '③ Meaning', mini.svg, 'what is meant');
    const a1 = h('div', { class: 'lts-arrow' }), a2 = h('div', { class: 'lts-arrow' });
    append(flow, [utt, a1, ssi, a2, mean]);
    function set(k) {
      mode = k;
      tabs.forEach((t, i) => t.setAttribute('aria-pressed', String(Object.keys(MODES)[i] === k)));
      flow.classList.toggle('rev', k === 'prod');
      utt.classList.toggle('src', k === 'comp'); utt.classList.toggle('dst', k === 'prod');
      mean.classList.toggle('src', k === 'prod'); mean.classList.toggle('dst', k === 'comp');
      note.textContent = MODES[k].note;
    }
    const table = h('div', { class: 'lts-given' },
      h('div', { class: 'lts-label', text: 'What the learner is given' }),
      h('div', { class: 'row' }, h('div', { class: 'who', text: 'Most earlier models of acquisition' }), h('div', { class: 'in' }, h('span', { class: 'lts-tag mint', text: 'utterance' }), '+', h('span', { class: 'lts-tag lav', text: 'meaning' })), h('div', { class: 'out' }, '→ ', h('span', { class: 'lts-tag blue', text: 'interface' }))),
      h('div', { class: 'row this' }, h('div', { class: 'who', text: 'This work' }), h('div', { class: 'in' }, h('span', { class: 'lts-tag lav', text: 'meaning only' })), h('div', { class: 'out' }, '→ ', h('span', { class: 'lts-tag blue', text: 'interface' }), ' → ', h('span', { class: 'lts-tag mint', text: 'utterance' }))),
    );
    rc(host, h('div', { class: 'lts-bridge-top' }, h('span', { class: 'lts-label', text: 'Direction' }), tabs), flow, note, table);
    set(mode);
  }

  // ================================================================== 02 stages
  const STAGES = [
    { name: 'Prelinguistic', ages: '0–12 months', what: 'Cooing, babbling and the first word-like sounds. Very little of it is transcribed: the whole dataset has only 464 utterances from this stage. What is there is so simple that the grammar analyses it more often than at any later stage.', ex: [] },
    { name: 'Holophrastic', ages: '12–18 months', what: 'One word stands for a whole thought: “out” can mean “I want to go out”.', ex: [['More.', 17, 1], ['Out.', 16, 1], ['A ball.', 17, 1], ['Uh oh.', 17, 1], ['Suit on.', 17, 1], ['Bear book.', 16, 1]] },
    { name: 'Two-word', ages: '18–24 months', what: 'Words start to combine, often without the small grammatical words adults would use. Invented and non-standard forms make these utterances hard to analyse.', ex: [['Daddy wants it.', 20, 1], ['Mommy digging.', 18, 1], ['Be careful.', 18, 1], ['Got a barbeque.', 21, 1], ['There a penny in there.', 21, 1], ['Write table.', 21, 0]] },
    { name: 'Telegraphic', ages: '24–36 months', what: 'Longer utterances that keep the content words and drop many function words, like a telegram. Sentences grow quickly in length and structure.', ex: [['I want to be Batman.', 30, 1], ['Here’s a book.', 30, 1], ['Go outside.', 29, 1], ['Volley ball.', 30, 1], ['She have new one.', 33, 0], ['This is go to be daddy.', 32, 0]] },
    { name: 'Later multi-word', ages: '3–5 years', what: 'Questions, negation and embedded clauses appear. Speech is rich but still variable, with a mix of adult-like and child-specific forms.', ex: [['I saw squirrels.', 56, 1], ['I’m not a baby?', 39, 1], ['But first I have to go.', 43, 1], ['What is this animal called?', 54, 1], ['I punched someone that had blonde hair like me.', 42, 1], ['That a plug.', 37, 0]] },
    { name: 'Mature', ages: '5 years +', what: 'Grammar is largely adult-like. Children tell stories, explain and argue.', ex: [['This is too big.', 61, 1], ['It’s a tiger!', 62, 1], ['There’s another musical thing.', 62, 1], ['I need it big to go on the floor.', 62, 1], ['Now where’s a part of the ring.', 62, 1]] },
  ];
  function stages() {
    const host = ROOT.querySelector('[data-stages]');
    if (!host) return;
    const panel = h('div', { class: 'lts-stage-panel', role: 'tabpanel', 'aria-live': 'polite' });
    const btns = STAGES.map((st, i) => h('button', { class: 'lts-stage', role: 'tab', type: 'button', 'aria-selected': 'false', onclick: () => sel(i) },
      h('span', { class: 'bar' }), h('b', { text: st.name }), h('span', { text: st.ages })));
    function sel(i) {
      btns.forEach((b, j) => { b.setAttribute('aria-selected', String(i === j)); b.classList.toggle('past', j < i); });
      const st = STAGES[i];
      rc(panel,
        h('div', { class: 'lts-stage-text' }, h('div', { class: 'lts-label', text: `${st.name} · ${st.ages}` }), h('p', { text: st.what })),
        st.ex.length
          ? h('div', { class: 'lts-utts' }, st.ex.map(([t, age, ok]) => h('div', { class: `lts-utt${ok ? '' : ' fail'}` },
            h('span', { class: 'q', text: `“${t}”` }),
            h('span', { class: 'meta' }, h('span', { text: `${age} mo` }), h('span', { class: 'st', text: ok ? 'meaning graph ✓' : 'no full analysis' })))))
          : h('div', { class: 'lts-utts empty', text: 'Too few transcriptions to show representative examples.' }));
    }
    const bar = h('div', { class: 'lts-stage-bar', role: 'tablist', 'aria-label': 'Developmental stages' }, btns);
    bar.addEventListener('keydown', (e) => {
      const i = btns.findIndex((b) => b.getAttribute('aria-selected') === 'true');
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const j = clamp(i + (e.key === 'ArrowRight' ? 1 : -1), 0, btns.length - 1);
        sel(j); btns[j].focus(); e.preventDefault();
      }
    });
    rc(host, bar, panel);
    sel(2);
  }

  // ================================================================== 03 meaning gallery
  function meaning() {
    const host = ROOT.querySelector('[data-meaning]');
    if (!host) return;
    const keys = ['bear', 'daddy', 'batman', 'squirrels', 'big'];
    const tabs = keys.map((k) => h('button', { class: 'lts-chip', type: 'button', 'aria-pressed': 'false', onclick: () => sel(k) }, `${EX[k].age} mo`));
    const stage = h('div', { class: 'lts-meaning-g' });
    const words = h('div', { class: 'lts-meaning-w' });
    const note = h('p', { class: 'lts-meaning-note' });
    function sel(k) {
      tabs.forEach((t, i) => t.setAttribute('aria-pressed', String(keys[i] === k)));
      const ex = EX[k];
      const v = graphView(ex);
      rc(stage, v.svg);
      const defNote = 'Hover or tap a word to see which part of the meaning it expresses.';
      note.textContent = defNote;
      const show = (w, own) => {
        v.update({ hi: new Set(own) });
        note.textContent = own.length ? `“${w}” expresses ${own.map((n) => ex.nodes[n][0]).join(' + ')}.` : `“${w}” carries no meaning of its own. Grammar requires it, but nothing in the graph corresponds to it.`;
      };
      const clear = () => { v.update(); note.textContent = defNote; };
      const covered = new Set(ex.words.flatMap(([, o]) => o));
      const extra = Object.keys(ex.nodes).filter((n) => !covered.has(n));
      rc(words,
        h('div', { class: 'lts-label', text: `Child, ${ex.age} months · ${ex.stage}` }),
        h('div', { class: 'ws' }, ex.words.map(([w, own]) => h('button', {
          type: 'button', class: `lts-wbtn${own.length ? '' : ' empty'}`, text: w,
          onmouseenter: () => show(w, own), onfocus: () => show(w, own), onmouseleave: clear, onblur: clear, onclick: () => show(w, own),
        }))),
        extra.length ? h('button', {
          type: 'button', class: 'lts-wbtn cx', text: 'the construction itself',
          onmouseenter: () => { v.update({ hi: new Set(extra) }); note.textContent = `${extra.map((n) => ex.nodes[n][0]).join(' and ')} come from how the words are put together, not from any single word.`; },
          onfocus: (e) => e.target.dispatchEvent(new Event('mouseenter')), onclick: (e) => e.target.dispatchEvent(new Event('mouseenter')), onmouseleave: clear, onblur: clear,
        }) : null);
    }
    rc(host, h('div', { class: 'lts-meaning-top' }, h('span', { class: 'lts-label', text: 'Utterance' }), tabs), h('div', { class: 'lts-meaning-main' }, stage, h('div', { class: 'lts-meaning-side' }, words, note)));
    sel('batman');
  }

  // ================================================================== 04 stepper
  function stepper() {
    const host = ROOT.querySelector('[data-stepper]');
    if (!host) return;
    const keys = ['daddy', 'batman', 'bear'];
    let key = 'daddy', cur = 0, view = null, playT = 0;
    const tabs = keys.map((k) => h('button', { class: 'lts-chip', type: 'button', 'aria-pressed': 'false', onclick: () => choose(k) }, `“${EX[k].text}”`));
    const gHost = h('div', { class: 'lts-stepper-graph' });
    const sent = h('div', { class: 'lts-sent', 'aria-live': 'polite' });
    const rules = h('div', { class: 'lts-rules' });
    const note = h('div', { class: 'lts-stepper-note' });
    const dots = h('div', { class: 'lts-steps' });
    const cnt = h('span', { class: 'cnt' });
    const prev = h('button', { class: 'lts-btn small', type: 'button', text: 'Back', onclick: () => { stop(); go(cur - 1); } });
    const next = h('button', { class: 'lts-btn small', type: 'button', text: 'Next step', onclick: () => { stop(); go(cur + 1); } });
    const play = h('button', { class: 'lts-btn small primary', type: 'button', text: 'Play', onclick: () => (playT ? stop() : start()) });
    function choose(k) {
      key = k; stop();
      tabs.forEach((t, i) => t.setAttribute('aria-pressed', String(keys[i] === k)));
      view = graphView(EX[k]);
      rc(gHost, view.svg);
      rc(dots, EX[k].steps.map((_, i) => h('i', { onclick: () => { stop(); go(i); } })));
      go(0);
    }
    function go(i) {
      const ex = EX[key];
      cur = clamp(i, 0, ex.steps.length - 1);
      const st = ex.steps[cur];
      view.update({ open: st.toks.filter((t) => t.cat) });
      rc(sent, sentenceView(st.toks, { prevToks: cur ? ex.steps[cur - 1].toks : null }));
      rc(rules, ex.steps.slice(1).map((x, j) => h('div', { class: `lts-rule${j + 1 < cur ? ' used' : j + 1 === cur ? ' now' : ''}` }, h('span', { class: 'k', text: String(j + 1) }), h('code', { text: x.rule }))));
      note.textContent = st.note;
      [...dots.children].forEach((d, j) => d.classList.toggle('on', j <= cur));
      cnt.textContent = `Step ${cur} / ${ex.steps.length - 1}`;
      prev.disabled = cur === 0; next.disabled = cur === ex.steps.length - 1;
    }
    function start() {
      if (cur >= EX[key].steps.length - 1) go(0);
      play.textContent = 'Pause';
      playT = setInterval(() => { if (cur >= EX[key].steps.length - 1) stop(); else go(cur + 1); }, reduced() ? 2200 : 1500);
    }
    function stop() { clearInterval(playT); playT = 0; play.textContent = 'Play'; }
    const legend = h('div', { class: 'lts-g-legend' },
      h('span', null, h('i', { class: 'open' }), 'still to be expressed'),
      h('span', null, h('i', { class: 'done' }), 'expressed'),
      h('span', null, h('i', { class: 'shared' }), 'shared node (glue)'),
      h('span', null, h('i', { class: 'cross' }), 'link between pieces'));
    rc(host,
      h('div', { class: 'lts-stepper-top' }, tabs),
      h('div', { class: 'lts-stepper-main' },
        h('div', { class: 'lts-stepper-gwrap' }, gHost, legend),
        h('div', { class: 'lts-stepper-side' },
          h('div', null, h('div', { class: 'lts-label', text: 'Sentence so far' }), sent),
          h('div', null, h('div', { class: 'lts-label', text: 'Rules applied' }), rules))),
      note,
      h('div', { class: 'lts-stepper-bar' }, prev, play, next, dots, cnt));
    choose('daddy');
  }

  // ================================================================== 05 EM demo
  // Toy grammar. Category S has nine rules: one general rule (subject + verb phrase) usable for
  // every meaning, three verb-specific rules that put the verb first, and five rules that each fit
  // a single meaning and put the object first. VP and the words have one rule each (probability 1),
  // so each meaning has exactly three derivations, one per S rule that fits it.
  const CORPUS = [
    { v: 'want', s: 'Daddy', o: 'it', vf: 'wants' },
    { v: 'want', s: 'I', o: 'juice', vf: 'want' },
    { v: 'see', s: 'I', o: 'doggie', vf: 'see' },
    { v: 'have', s: 'Mommy', o: 'it', vf: 'has' },
    { v: 'see', s: 'Daddy', o: 'doggie', vf: 'sees' },
  ];
  const RULES = [
    { id: 'gen', name: 'S → NP VP', what: 'subject, then verb phrase', fam: 'a' },
    { id: 'v:want', name: 'S → V NP NP', what: 'verb first, only for want', fam: 'b' },
    { id: 'v:see', name: 'S → V NP NP', what: 'verb first, only for see', fam: 'b' },
    { id: 'v:have', name: 'S → V NP NP', what: 'verb first, only for have', fam: 'b' },
    ...CORPUS.map((g, i) => ({ id: `m:${i}`, name: 'S → NP NP V', what: `object first, only for “${g.s} ${g.vf} ${g.o}”`, fam: 'c' })),
  ];
  const derivs = (g, i) => [
    { rule: 'gen', fam: 'a', out: `${g.s} ${g.vf} ${g.o}` },
    { rule: `v:${g.v}`, fam: 'b', out: `${g.vf} ${g.o} ${g.s}` },
    { rule: `m:${i}`, fam: 'c', out: `${g.o} ${g.s} ${g.vf}` },
  ];
  function emDemo() {
    const host = ROOT.querySelector('[data-em]');
    if (!host) return;
    const MAXIT = 12;
    let phi, it, playT = 0;
    const hist = [];
    function reset() {
      phi = Object.fromEntries(RULES.map((r) => [r.id, 1 / RULES.length]));
      it = 0; hist.length = 0; hist.push(stats());
    }
    function posts() {
      return CORPUS.map((g, i) => { const ds = derivs(g, i); const w = ds.map((d) => phi[d.rule]); const z = w.reduce((a, b) => a + b, 0); return { ds, p: w.map((x) => x / z), z }; });
    }
    function stats() {
      const P = posts();
      return { acc: P.reduce((a, x) => a + x.p[0], 0) / P.length, ll: P.reduce((a, x) => a + Math.log(x.z), 0) };
    }
    function stepEM() {
      // E-step: expected count of each rule; M-step: normalise among rules for S (all of RULES)
      const c = Object.fromEntries(RULES.map((r) => [r.id, 0]));
      posts().forEach(({ ds, p }) => ds.forEach((d, j) => { c[d.rule] += p[j]; }));
      const tot = Object.values(c).reduce((a, b) => a + b, 0);
      for (const r of RULES) phi[r.id] = c[r.id] / tot;
      it++; hist.push(stats());
    }

    const iterEl = h('div', { class: 'lts-em-iter' });
    const meanings = h('div', { class: 'lts-em-means' });
    const rulesEl = h('div', { class: 'lts-em-rules' });
    const accEl = h('div', { class: 'lts-em-acc' });
    const spark = s('svg', { viewBox: '0 0 220 54', class: 'lts-em-spark', 'aria-hidden': 'true' });
    const stepB = h('button', { class: 'lts-btn small', type: 'button', text: 'One EM step', onclick: () => { stop(); stepEM(); draw(); } });
    const playB = h('button', { class: 'lts-btn small primary', type: 'button', text: 'Play', onclick: () => (playT ? stop() : start()) });
    const resetB = h('button', { class: 'lts-btn small', type: 'button', text: 'Reset', onclick: () => { stop(); reset(); draw(); } });
    function start() {
      if (it >= MAXIT) { reset(); }
      playB.textContent = 'Pause';
      playT = setInterval(() => { if (it >= MAXIT) stop(); else { stepEM(); draw(); } }, reduced() ? 900 : 650);
    }
    function stop() { clearInterval(playT); playT = 0; playB.textContent = 'Play'; }

    // rows built once, updated in place so bars animate
    const mRows = CORPUS.map((g, i) => {
      const segs = [0, 1, 2].map((j) => h('span', { class: `seg f${'abc'[j]}` }));
      const outs = derivs(g, i).map((d) => h('div', { class: `o f${d.fam}` }, h('i'), h('span', { class: 'txt', text: `“${d.out}”` }), h('span', { class: 'pv' })));
      const row = h('div', { class: 'lts-em-m' },
        h('div', { class: 'gl' }, h('span', { class: 'v', text: g.v }), h('span', { class: 'a', text: `ARG1 ${g.s} · ARG2 ${g.o}` })),
        h('div', { class: 'stack' }, segs),
        h('div', { class: 'outs' }, outs));
      meanings.append(row);
      return { segs, outs };
    });
    const rRows = RULES.map((r) => {
      const fill = h('span', { class: `fill f${r.fam}` });
      const v = h('span', { class: 'v' });
      rulesEl.append(h('div', { class: `lts-em-r f${r.fam}` }, h('div', { class: 'n' }, h('code', { text: r.name }), h('span', { text: r.what })), h('div', { class: 'track' }, fill), v));
      return { fill, v };
    });

    function draw() {
      const P = posts();
      P.forEach(({ p }, i) => {
        mRows[i].segs.forEach((sg, j) => { sg.style.width = pct(p[j], 2); });
        mRows[i].outs.forEach((o, j) => { o.querySelector('.pv').textContent = pct(p[j]); o.classList.toggle('top', p[j] === Math.max(...p)); });
      });
      const mx = Math.max(...Object.values(phi));
      RULES.forEach((r, i) => { rRows[i].fill.style.width = pct(phi[r.id] / Math.max(mx, 0.34), 2); rRows[i].v.textContent = phi[r.id].toFixed(3); });
      rc(iterEl, h('b', { text: `Iteration ${it}` }), h('span', { text: it === 0 ? 'Every rule equally likely: this is the baseline' : it < 4 ? 'Rules that fit many meanings collect more credit' : 'The general rule has taken over' }));
      const st = hist[hist.length - 1];
      rc(accEl, h('div', { class: 'lts-label', text: 'Chance of saying it the child’s way' }), h('div', { class: 'big', text: pct(st.acc) }), spark);
      // sparkline of accuracy over iterations (0..MAXIT)
      const pts = hist.map((x, i) => `${(i / MAXIT) * 216 + 2},${50 - x.acc * 46}`).join(' ');
      rc(spark, s('line', { x1: 2, x2: 218, y1: 4, y2: 4, class: 'ref' }), s('polyline', { points: pts, class: 'ln' }), s('circle', { cx: (it / MAXIT) * 216 + 2, cy: 50 - st.acc * 46, r: 3, class: 'pt' }));
      stepB.disabled = it >= MAXIT;
    }
    rc(host,
      h('div', { class: 'lts-em-top' }, iterEl, h('div', { class: 'btns' }, resetB, stepB, playB)),
      h('div', { class: 'lts-em-main' },
        h('div', { class: 'col' }, h('div', { class: 'lts-label', text: 'Five meanings · what the grammar would say for each' }), meanings),
        h('div', { class: 'col side' }, accEl, h('div', { class: 'lts-label', text: 'Probabilities of the nine rules for S' }), rulesEl)),
      h('div', { class: 'lts-em-key' },
        h('span', null, h('i', { class: 'fa' }), 'general rule: fits all five meanings'),
        h('span', null, h('i', { class: 'fb' }), 'verb-specific rule: fits one or two'),
        h('span', null, h('i', { class: 'fc' }), 'one-off rule: fits a single meaning')));
    reset(); draw();
  }

  // ================================================================== charts
  function chartFrame(host, title, sub) {
    rc(host, h('h3', { class: 'lts-chart-h', text: title }), sub ? h('p', { class: 'lts-chart-sub', text: sub }) : null);
  }
  function toggle(opts, init, onChange) {
    const btns = opts.map(([k, lab]) => h('button', { class: 'lts-chip', type: 'button', 'aria-pressed': String(k === init), onclick: () => { btns.forEach((b, i) => b.setAttribute('aria-pressed', String(opts[i][0] === k))); onChange(k); } }, lab));
    return h('div', { class: 'lts-chart-ctl' }, h('span', { class: 'lts-label', text: 'Metric' }), btns);
  }
  const SER = [['em', 'EM (meanings only)'], ['oracle', 'Oracle (supervised)'], ['baseline', 'Baseline (uniform)']];

  function chartStages(host, D) {
    chartFrame(host, 'Across development', 'Each learner scored at six stages. Accuracy is parsing F1 over meaning constituents; BLEU compares produced sentences with what children said. Axis starts at 0.3.');
    let metric = 'f1';
    const svgWrap = h('div', { class: 'lts-chart-svg' });
    const read = h('div', { class: 'lts-readout' });
    const leg = h('div', { class: 'lts-chart-leg' }, SER.map(([k, n]) => h('span', null, h('i', { class: k }), n)));
    host.append(toggle([['f1', 'Accuracy (F1)'], ['bleu', 'BLEU']], metric, (k) => { metric = k; draw(); }), leg, svgWrap, read);
    const W = 880, H = 340, L = 54, R = 20, T = 18, B = 56;
    const st = D.stages;
    const x = (i) => L + (i + 0.5) * ((W - L - R) / st.length);
    const y0 = 0.3, y1 = 1.0;
    const y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    let hov = st.length - 1;
    function showRead(i) {
      hov = i;
      const v = st[i][metric];
      rc(read, h('b', { text: `${st[i].name} · ${st[i].ages}` }), SER.map(([k, n]) => h('span', { class: k }, h('i'), `${n.split(' ')[0]} ${f3(v[k])}`)));
      svgWrap.querySelectorAll('.col').forEach((c, j) => c.classList.toggle('on', j === i));
    }
    function draw() {
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${metric === 'f1' ? 'Parsing F1' : 'BLEU'} by developmental stage for EM, oracle and baseline` });
      for (let v = 0.3; v <= 1.0001; v += 0.1) {
        svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), s('text', { x: L - 10, y: y(v) + 4, class: 'tk', 'text-anchor': 'end', text: v.toFixed(1) }));
      }
      st.forEach((d, i) => {
        const col = s('rect', { x: x(i) - (W - L - R) / st.length / 2, y: T, width: (W - L - R) / st.length, height: H - T - B, class: 'col', tabindex: 0 });
        col.addEventListener('mouseenter', () => showRead(i));
        col.addEventListener('focus', () => showRead(i));
        svg.append(col);
        svg.append(s('text', { x: x(i), y: H - B + 22, class: 'lab', 'text-anchor': 'middle', text: d.name }), s('text', { x: x(i), y: H - B + 40, class: 'tk', 'text-anchor': 'middle', text: d.ages }));
      });
      for (const [k] of [['baseline'], ['oracle'], ['em']]) {
        const pts = st.map((d, i) => `${x(i)},${y(d[metric][k])}`).join(' ');
        svg.append(s('polyline', { points: pts, class: `ser ${k}` }));
        st.forEach((d, i) => svg.append(s('circle', { cx: x(i), cy: y(d[metric][k]), r: k === 'oracle' ? 7.5 : 4.5, class: `dot ${k}` })));
      }
      rc(svgWrap, svg);
      showRead(hov);
    }
    draw();
  }

  function barRows(rows) {
    return h('div', { class: 'lts-bars' }, rows.map((r) => h('div', { class: 'lts-bar-row' },
      h('div', { class: 'n' }, r.label),
      h('div', { class: 'pair' }, r.bars.map((b) => h('div', { class: `b ${b.k}` }, h('div', { class: 'track' }, h('span', { class: 'fill', style: `width:${pct(b.v, 2)}` })), h('span', { class: 'v', text: f3(b.v) })))))));
  }

  function chartGranularity(host, D) {
    chartFrame(host, 'With coarser grammars', 'Category labels made progressively less specific. EM stays close to the oracle throughout. Averaged over age groups.');
    let metric = 'f1';
    const body = h('div');
    const leg = h('div', { class: 'lts-chart-leg' }, SER.slice(0, 2).map(([k, n]) => h('span', null, h('i', { class: k }), n)));
    host.append(toggle([['f1', 'Accuracy (F1)'], ['bleu', 'BLEU']], metric, (k) => { metric = k; draw(); }), leg, body);
    function draw() {
      rc(body, barRows(D.granularity.map((g) => ({
        label: [h('b', { text: g.name }), h('code', { class: 'cat', text: g.example }), h('span', { class: 'gl', text: g.gloss })],
        bars: [{ k: 'em', v: g[metric].em }, { k: 'oracle', v: g[metric].oracle }],
      }))));
    }
    draw();
  }

  function chartVariants(host, D) {
    chartFrame(host, 'With different ways of learning', 'Four versions of EM. How often the learner updates makes almost no difference. Averaged over age groups.');
    let metric = 'f1';
    const body = h('div');
    const leg = h('div', { class: 'lts-chart-leg' }, h('span', null, h('i', { class: 'em' }), 'EM variant'), h('span', null, h('i', { class: 'oracle' }), `Oracle (${f3(D.variants_oracle.f1)} F1 · ${f3(D.variants_oracle.bleu)} BLEU)`));
    host.append(toggle([['f1', 'Accuracy (F1)'], ['bleu', 'BLEU']], metric, (k) => { metric = k; draw(); }), leg, body);
    function draw() {
      rc(body, barRows(D.variants.map((v) => ({
        label: [h('b', { text: v.name }), h('span', { class: 'gl', text: v.how })],
        bars: [{ k: 'em', v: v[metric] }, { k: 'oracle', v: D.variants_oracle[metric] }],
      }))));
    }
    draw();
  }

  function charts() {
    const map = { stages: chartStages, granularity: chartGranularity, variants: chartVariants };
    ROOT.querySelectorAll('[data-chart]').forEach((host) => {
      const fn = map[host.dataset.chart];
      if (!fn) return;
      whenVisible(host, () => getData().then((D) => { rc(host); fn(host, D); }).catch((e) => fail(host, e)));
    });
  }

  // ================================================================== navigation
  function nav() {
    const bar = ROOT.querySelector('[data-nav]');
    if (!bar) return;
    const menu = bar.querySelector('[data-menu]');
    const links = bar.querySelector('.lts-links');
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
  safe(bridge);
  safe(stages);
  safe(meaning);
  safe(stepper);
  safe(emDemo);
  safe(charts);
})();
