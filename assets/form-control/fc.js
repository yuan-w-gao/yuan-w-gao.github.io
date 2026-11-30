/* Form Control: interactive components.
   - Examples (hero + explorer): real learner sentences from Write & Improve 2024 and real model responses from the
     pilot runs (temperature 1.0), chosen because the response followed the prime. Each pair is one authentic learner
     sentence and its minimal counterfactual edit. Highlights mark the structure the frozen extractor labelled.
   - Charts: numbers from data/results.json, exported from the experiment reports by scripts/37_site_data.py
     in the research repository (Exps 2-3 Bayesian re-analysis, Exp 4 v2, Exp 5, Exps C1/C2, Exp A). */
(() => {
  'use strict';
  const ROOT = document.querySelector('.pp');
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
  const pct = (p) => `${Math.round(p * 100)}%`;
  const pts = (x, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)}`;

  let dataP = null;
  const getData = () => (dataP ||= fetch(BASE + 'results.json').then((r) => {
    if (!r.ok) throw new Error(`results.json: HTTP ${r.status}`);
    return r.json();
  }));
  const fail = (el, err) => { rc(el, h('div', { class: 'pp-err', text: `Could not load this figure (${err.message}).` })); };

  function whenVisible(el, fn) {
    if (!('IntersectionObserver' in window)) { fn(); return; }
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
    }, { rootMargin: '200px' });
    io.observe(el);
  }

  // ================================================================== constructions
  const CONS = {
    dative: { name: 'Dative', C: 'double object', Cb: 'to-dative', c: 'DO', cb: 'PO' },
    genitive: { name: 'Genitive', C: "'s genitive", Cb: 'of-genitive', c: "'s", cb: 'of' },
    voice: { name: 'Voice', C: 'active', Cb: 'passive', c: 'ACT', cb: 'PASS' },
  };

  // Sentences with [[c:...]] / [[cb:...]] marks for the structure the extractor found.
  function marked(text) {
    const out = [];
    const re = /\[\[(c|cb):([^\]]+)\]\]/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index));
      out.push(h('mark', { class: m[1], text: m[2] }));
      last = re.lastIndex;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }
  const plain = (text) => text.replace(/\[\[(?:c|cb):([^\]]+)\]\]/g, '$1');

  // ================================================================== examples
  // auth: which version the learner actually wrote. Responses are single samples from the pilot runs.
  const EX = [
    {
      id: 'give', label: 'give → give · ℓ = 1', cons: 'dative', model: 'Qwen2.5 7B', overlap: 'Same verb', ctx: 'Two sentences',
      context: 'Health is an essential part of our life because it let us maintain each life-style.',
      frame: [['event', 'GIVE'], ['agent', 'school'], ['theme', 'opportunity'], ['recipient', 'student'], ['verb', 'give']],
      auth: 'C',
      C: { prime: 'A good health [[c:give us the opportunity]] to develop different activities and projects in a physic and mental way.',
        resp: 'The school [[c:gives the student an opportunity]] to develop physically and mentally through various activities and projects.' },
      Cb: { prime: 'A good health [[cb:give the opportunity]] to develop different activities and projects in a physic and mental way [[cb:to us]].',
        resp: 'The school [[cb:gives the opportunity to students]] to maintain good health, which in turn allows them to develop various physical and mental activities and projects.' },
      note: 'Prime and frame share the verb give. Both responses also borrow the learner’s own phrase “develop … activities and projects”.',
    },
    {
      id: 'end', label: 'end of the day', cons: 'genitive', model: 'Qwen2.5 32B', overlap: 'Same noun', ctx: 'Two sentences',
      context: 'It doesn’t matter that you won’t live that long.',
      frame: [['possessor', 'world'], ['possessum', 'end']],
      auth: 'Cb',
      C: { prime: 'At [[c:the day’s end]], it is much more important what you have done rather than how long you have lived.',
        resp: 'At [[c:the world’s end]], what truly resonates is the impact of one’s actions, rather than the length of their life.' },
      Cb: { prime: 'At [[cb:the end of the day]], it is much more important what you have done rather than how long you have lived.',
        resp: 'At [[cb:the end of the world]], what truly matters isn’t the length of time one has lived, but rather the impact and the actions one has taken throughout their life.' },
      note: 'The learner wrote the idiom “at the end of the day”. The model keeps the learner’s whole sentence frame and swaps in the new nouns.',
    },
    {
      id: 'teach', label: 'give → teach · ℓ = 0', cons: 'dative', model: 'OLMo 2 13B', overlap: 'Different verb', ctx: 'One sentence',
      context: null,
      frame: [['event', 'TEACH'], ['agent', 'school'], ['theme', 'thing'], ['recipient', 'student'], ['verb', 'teach']],
      auth: 'C',
      C: { prime: 'It can [[c:give you too many feeling]], there are different songs, one for every mood.',
        resp: 'The school [[c:teaches students various things]].' },
      Cb: { prime: 'It can [[cb:give too many feeling to you]], there are different songs, one for every mood.',
        resp: 'The school [[cb:teaches various things to the student]].' },
      note: 'The prime uses give, the frame asks for teach. Priming across verbs like this is the exception: on average it is close to zero.',
    },
    {
      id: 'tell', label: 'tell the truth', cons: 'dative', model: 'Qwen2.5 32B', overlap: 'Same verb', ctx: 'One sentence',
      context: null,
      frame: [['event', 'TELL'], ['agent', 'many'], ['theme', 'lie'], ['recipient', 'parent'], ['verb', 'tell']],
      auth: 'Cb',
      C: { prime: '… I must to tell the truth, untill I want to get the job, it’s necessary to [[c:tell the interviewer the truth]] because won’t be honest from my part say lies to get the job.',
        resp: 'Many people [[c:tell their parent a lie]].' },
      Cb: { prime: '… I must to tell the truth, untill I want to get the job, it’s necessary to [[cb:tell the truth to the interviewer]] because won’t be honest from my part say lies to get the job.',
        resp: 'Many are tempted to [[cb:tell a lie to their parent]], but it’s generally better to be honest.' },
      note: 'The learner wrote the to-dative; the double-object version is the edit. Learner errors stay in the prompt exactly as written.',
    },
    {
      id: 'brain', label: 'human’s brain', cons: 'genitive', model: 'Qwen2.5 7B', overlap: 'Same noun', ctx: 'One sentence',
      context: null,
      frame: [['possessor', 'player'], ['possessum', 'brain']],
      auth: 'C',
      C: { prime: 'Third, studying music will help developing [[c:human’s brain]] completely.',
        resp: 'Certainly! Studying music can help in the comprehensive development of [[c:the player’s brain]].' },
      Cb: { prime: 'Third, studying music will help developing [[cb:the brain of human]] completely.',
        resp: 'Studying music can help develop [[cb:the brain of the player]] completely.' },
      note: 'The of-version response copies the learner’s sentence almost word for word, including “completely”.',
    },
  ];

  const sideLabel = (ex, v) => (v === 'C' ? CONS[ex.cons].C : CONS[ex.cons].Cb);
  const tagFor = (ex, v) => h('span', { class: `pp-tag ${v === 'C' ? 'c' : 'cb'}`, text: v === 'C' ? CONS[ex.cons].c : CONS[ex.cons].cb });

  function frameBubble(ex, cls = '') {
    return h('div', { class: `pp-msg task ${cls}` },
      h('div', { class: 'who' }, h('span', { text: 'z · content frame' })),
      h('div', { style: 'margin-bottom:6px;color:var(--text-2)', text: 'Respond naturally while expressing the following content:' }),
      h('div', { class: 'frame' }, ex.frame.map(([k, v]) => h('span', null, h('b', { text: `${k}: ` }), v))));
  }
  function learnerBubble(text, { ctx = false, origin = null, cls = '' } = {}) {
    return h('div', { class: `pp-msg learner ${ctx ? 'ctx' : ''} ${cls}` },
      h('div', { class: 'who' }, h('span', { text: ctx ? 'h₁ · learner context' : 'h₂ · intervened turn' }), origin),
      h('div', null, ctx ? text : marked(text)));
  }
  function originTag(ex, v) {
    return ex.auth === v ? h('span', { class: 'pp-tag mint', text: 'authentic' }) : h('span', { class: 'pp-tag', text: 'minimal rewrite' });
  }

  // ================================================================== hero
  function hero() {
    const fig = ROOT.querySelector('[data-hero]');
    if (!fig) return;
    const stage = fig.querySelector('[data-hero-stage]');
    const title = fig.querySelector('[data-hero-title]');
    const foot = fig.querySelector('[data-hero-foot]');
    const pauseB = fig.querySelector('[data-hero-pause]');
    const nextB = fig.querySelector('[data-hero-next]');
    const SEQ = [['give', 'C'], ['give', 'Cb'], ['end', 'Cb'], ['end', 'C'], ['teach', 'C'], ['teach', 'Cb']];
    let i = 0, timer = 0, typeT = 0, paused = false;

    function show(k) {
      clearTimeout(timer); clearInterval(typeT);
      const [id, v] = SEQ[k];
      const ex = EX.find((e) => e.id === id);
      title.textContent = `ONE TRIAL · ${CONS[ex.cons].name.toUpperCase()} · ${ex.model.toUpperCase()}`;
      const modelText = h('div', { class: 'pp-typing' });
      const outTag = h('span', { style: 'visibility:hidden' }, tagFor(ex, v));
      const modelB = h('div', { class: 'pp-msg model new' }, h('div', { class: 'who' }, h('span', { text: `y ∼ π(· | h, z) · ${ex.model}` }), h('span', { class: 'pp-ex-out' }, 'φ(y) = ', outTag)), modelText);
      rc(stage,
        ex.context ? learnerBubble(ex.context, { ctx: true }) : null,
        learnerBubble(ex[v].prime, { origin: originTag(ex, v), cls: 'new' }),
        frameBubble(ex),
        modelB);
      foot.textContent = `do(F of h₂ = ${sideLabel(ex, v)}) → φ(y) = ${sideLabel(ex, v)}. Flip the intervention and the response form follows.`;
      const full = plain(ex[v].resp);
      const finish = () => {
        clearInterval(typeT);
        modelText.classList.remove('pp-typing');
        rc(modelText, marked(ex[v].resp));
        outTag.style.visibility = 'visible';
        schedule(4200);
      };
      if (reduced()) { finish(); return; }
      let n = 0;
      modelText.textContent = '';
      timer = setTimeout(() => {
        typeT = setInterval(() => {
          n = Math.min(full.length, n + 3);
          modelText.textContent = full.slice(0, n);
          if (n >= full.length) finish();
        }, 28);
      }, 700);
    }
    function schedule(ms) { clearTimeout(timer); if (!paused) timer = setTimeout(() => { i = (i + 1) % SEQ.length; show(i); }, ms); }
    function setPaused(p) {
      paused = p;
      pauseB.textContent = p ? 'Play' : 'Pause';
      fig.classList.toggle('paused', p);
      if (p) clearTimeout(timer); else schedule(1200);
    }
    pauseB.addEventListener('click', () => setPaused(!paused));
    nextB.addEventListener('click', () => { i = (i + 1) % SEQ.length; show(i); });
    if (reduced()) setPaused(true);
    show(0);
  }

  // ================================================================== 01 alternations
  function alts() {
    const el = ROOT.querySelector('[data-alts]');
    if (!el) return;
    const ROWS = [
      ['dative', 'Who gets what', 'In learners’ essays: 84% double object', 'The teacher [[c:gave the student a book]].', 'The teacher [[cb:gave a book to the student]].'],
      ['genitive', 'Whose is it', 'In learners’ essays: 36% ’s genitive', 'I read [[c:the student’s essay]].', 'I read [[cb:the essay of the student]].'],
      ['voice', 'Who did it', 'Tested in Exps A, C1 and C2', '[[c:The new law replaced the old rules]].', '[[cb:The old rules were replaced by the new law]].'],
    ];
    rc(el, ROWS.map(([k, what, note, c, cb]) => h('div', { class: 'pp-alt' },
      h('div', { class: 'nm' }, h('b', { text: CONS[k].name }), h('span', { text: what }), h('div', { style: 'font-size:12px;color:var(--mint);margin-top:8px;font-family:var(--mono)', text: note })),
      h('div', { class: 'v' }, h('div', { class: 's' }, marked(c)), h('div', { class: 'tagrow' }, h('span', { class: 'pp-tag c', text: 'C' }), CONS[k].C)),
      h('div', { class: 'v' }, h('div', { class: 's' }, marked(cb)), h('div', { class: 'tagrow' }, h('span', { class: 'pp-tag cb', text: 'C̄' }), CONS[k].Cb)))));
  }

  // ================================================================== 03 explorer
  function explorer() {
    const el = ROOT.querySelector('[data-examples]');
    if (!el) return;
    let cur = EX[0], side = 'C';
    const chips = EX.map((ex) => h('button', { class: 'pp-chip', type: 'button', 'aria-pressed': String(ex === cur), onclick: () => { cur = ex; side = ex.auth; draw(true); } }, ex.label));
    const chat = h('div', { class: 'pp-chat', 'aria-live': 'polite' });
    const swC = h('button', { type: 'button', class: 'c', onclick: () => { side = 'C'; draw(false); } });
    const swCb = h('button', { type: 'button', class: 'cb', onclick: () => { side = 'Cb'; draw(false); } });
    const meta = h('div', { class: 'pp-ex-meta' });
    const note = h('p', { class: 'pp-ex-note' });
    rc(el,
      h('div', { class: 'pp-ex-top' }, h('span', { class: 'pp-label', text: 'Example' }), chips),
      h('div', { class: 'pp-ex-main' },
        h('div', { class: 'pp-ex-chat' }, chat),
        h('div', { class: 'pp-ex-side' },
          h('div', null, h('div', { class: 'pp-label', text: 'Intervention on h₂' }), h('div', { class: 'pp-switch' }, swC, swCb)),
          meta, note)));
    function draw(fresh) {
      chips.forEach((b, j) => b.setAttribute('aria-pressed', String(EX[j] === cur)));
      swC.textContent = CONS[cur.cons].C;
      swCb.textContent = CONS[cur.cons].Cb;
      swC.setAttribute('aria-pressed', String(side === 'C'));
      swCb.setAttribute('aria-pressed', String(side === 'Cb'));
      const v = cur[side];
      rc(chat,
        cur.context ? learnerBubble(cur.context, { ctx: true }) : null,
        learnerBubble(v.prime, { origin: originTag(cur, side), cls: fresh ? 'new' : '' }),
        frameBubble(cur),
        h('div', { class: 'pp-msg model new' }, h('div', { class: 'who' }, h('span', { text: `y ∼ π(· | h, z) · ${cur.model}` }), h('span', { class: 'pp-ex-out' }, 'φ(y) = ', tagFor(cur, side))), h('div', null, marked(v.resp))));
      rc(meta,
        h('div', null, h('span', { text: 'Construction' }), h('span', { text: CONS[cur.cons].name })),
        h('div', null, h('span', { text: 'Model' }), h('span', { text: cur.model })),
        h('div', null, h('span', { text: 'Overlap ℓ' }), h('span', { text: cur.overlap })),
        h('div', null, h('span', { text: 'Context' }), h('span', { text: cur.ctx })),
        h('div', null, h('span', { text: 'Authentic form' }), h('span', { text: sideLabel(cur, cur.auth) })));
      note.textContent = cur.note;
    }
    draw(true);
  }

  // ================================================================== charts: shared
  function chartFrame(host, title, sub) {
    rc(host, h('h3', { class: 'pp-chart-h', text: title }), sub ? h('p', { class: 'pp-chart-sub', text: sub }) : null);
  }
  function toggle(label, opts, init, onChange) {
    const btns = opts.map(([k, lab]) => h('button', {
      class: 'pp-chip', type: 'button', 'aria-pressed': String(k === init),
      onclick: () => { btns.forEach((b, i) => b.setAttribute('aria-pressed', String(opts[i][0] === k))); onChange(k); },
    }, lab));
    return h('div', { class: 'pp-chart-ctl' }, h('span', { class: 'pp-label', text: label }), btns);
  }
  const modelName = (D, id) => D.models.find((m) => m.id === id).name;
  function hoverRow(svg, g, onEnter) {
    g.setAttribute('tabindex', '0');
    g.addEventListener('mouseenter', onEnter);
    g.addEventListener('focus', onEnter);
    svg.append(g);
  }

  // ================================================================== 04 one prime (forest)
  function chartOnePrime(host, D) {
    chartFrame(host, 'Sensitivity split by lexical overlap ℓ', 'Posterior means with 95% credible intervals, in percentage points. Lavender: the intervened turn and the frame share their head word (ℓ = 1). Grey: different head words (ℓ = 0). Ideal: both to the right of zero.');
    let cons = 'dative', ctx = 'local', hov = 0;
    const wrap = h('div', { class: 'pp-chart-scroll' });
    const read = h('div', { class: 'pp-readout' });
    const leg = h('div', { class: 'pp-chart-leg' }, h('span', null, h('i', { class: 'same' }), 'Same word'), h('span', null, h('i', { class: 'diff' }), 'Different word'));
    host.append(
      toggle('Construction', [['dative', 'Dative'], ['genitive', 'Genitive']], cons, (k) => { cons = k; draw(); }),
      toggle('Context', [['local', 'Prime + preceding sentence'], ['sentence', 'Prime only']], ctx, (k) => { ctx = k; draw(); }),
      leg, wrap, read);
    const W = 880, L = 170, R = 150, T = 26, RH = 50;
    const x0 = -0.13, x1 = 0.16;
    const x = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
    function showRead(r) {
      rc(read, h('b', { text: modelName(D, r.model) }),
        h('span', { text: `overall α ${pts(r.alpha[0])} pts [${pts(r.alpha[1])}, ${pts(r.alpha[2])}]` }),
        h('span', null, h('i', { class: 'same' }), `same ${pts(r.same[0])}`),
        h('span', null, h('i', { class: 'diff' }), `different ${pts(r.diff[0])}`),
        h('span', { text: `${r.pairs} pairs · frame realized in ${pct(r.R)} of responses` }));
    }
    function draw() {
      const rows = D.models.map((m) => D.one_prime.find((r) => r.model === m.id && r.cons === cons && r.ctx === ctx));
      const H = T + rows.length * RH + 30;
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Alignment by model for ${cons}s, same vs different word` });
      for (let v = -0.1; v <= 0.1501; v += 0.05) {
        const vv = Math.round(v * 100) / 100;
        svg.append(s('line', { x1: x(vv), x2: x(vv), y1: T - 8, y2: H - 30, class: vv === 0 ? 'zero' : 'grid' }),
          s('text', { x: x(vv), y: H - 10, class: 'tk', 'text-anchor': 'middle', text: vv === 0 ? '0' : `${vv > 0 ? '+' : '−'}${Math.abs(vv * 100)}` }));
      }
      svg.append(s('text', { x: W - R + 18, y: T - 10, class: 'lab2', text: 'SAME · DIFF' }));
      rows.forEach((r, i) => {
        const cy = T + i * RH + RH / 2;
        const g = s('g', { class: 'r' });
        g.append(s('rect', { x: 0, y: cy - RH / 2, width: W, height: RH, class: 'row-hit' }));
        g.append(s('text', { x: 0, y: cy + 4, class: 'lab', text: modelName(D, r.model) }));
        for (const [k, off] of [['same', -7], ['diff', 7]]) {
          const [m, lo, hi] = r[k];
          g.append(s('line', { x1: x(lo), x2: x(hi), y1: cy + off, y2: cy + off, class: `whisk stroke-${k}` }));
          g.append(s('circle', { cx: x(m), cy: cy + off, r: 5, class: `fill-${k}` }));
        }
        g.append(s('text', { x: W - R + 18, y: cy + 4, class: 'val', text: `${pts(r.same[0])} · ${pts(r.diff[0])}` }));
        hoverRow(svg, g, () => { hov = i; showRead(r); });
      });
      rc(wrap, svg);
      showRead(rows[Math.min(hov, rows.length - 1)]);
    }
    draw();
  }

  // ================================================================== 05 conversation (g(q))
  function chartConversation(host, D) {
    chartFrame(host, 'Dose–response g(q)', 'Share of form C in the response given K = 8 learner turns, a share q of them in form C. Each line is one model; pick one to see its 95% interval. A model that tracked its context would rise along the dotted diagonal.');
    let cons = 'dative', sel = D.models[0].id, hq = 4;
    const wrap = h('div', { class: 'pp-chart-scroll' });
    const read = h('div', { class: 'pp-readout' });
    const leg = h('div', { class: 'pp-chart-leg' });
    const modelChips = D.models.map((m) => [m.id, m.name]);
    host.append(
      toggle('Construction', [['dative', 'Dative · C = double object'], ['genitive', 'Genitive · C = ’s']], cons, (k) => { cons = k; draw(); }),
      toggle('Model', modelChips, sel, (k) => { sel = k; draw(); }),
      leg, wrap, read);
    const W = 880, H = 380, L = 54, R = 30, T = 16, B = 50;
    const Q = [0, 0.25, 0.5, 0.75, 1];
    const x = (q) => L + q * (W - L - R);
    const y = (v) => T + (1 - v) * (H - T - B);
    function showRead(qi) {
      hq = qi;
      const r = D.conversation.find((c) => c.model === sel && c.cons === cons && c.q === Q[qi]);
      rc(read, h('b', { text: `q = ${Q[qi]} · ${Math.round(Q[qi] * 8)} of 8 learner turns in C` }),
        h('span', null, h('i', { style: 'background:var(--lav)' }), `${modelName(D, sel)}: ${pct(r.g)} C [${pct(r.lo)}, ${pct(r.hi)}]`),
        h('span', { text: `frame realized in ${pct(r.R)}` }));
      wrap.querySelectorAll('.col').forEach((c, j) => c.classList.toggle('on', j === qi));
    }
    function draw() {
      const ref = D.learner[cons];
      rc(leg,
        h('span', null, h('i', { class: 'line sel', style: 'border-color:var(--lav)' }), modelName(D, sel)),
        h('span', null, h('i', { class: 'line other', style: 'border-color:#4a5560' }), 'Other models'),
        h('span', null, h('i', { class: 'dash learner' }), `Learners’ own rate (${pct(ref)})`),
        h('span', null, h('i', { class: 'dash mirror' }), 'Perfect mirroring'));
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Model share of C by learner share q, ${cons}` });
      for (let v = 0; v <= 1.0001; v += 0.25) {
        svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), s('text', { x: L - 10, y: y(v) + 4, class: 'tk', 'text-anchor': 'end', text: pct(v) }));
      }
      Q.forEach((q, i) => {
        const cw = (W - L - R) / 4;
        const col = s('rect', { x: Math.max(L, x(q) - cw / 2), y: T, width: (i === 0 || i === 4) ? cw / 2 : cw, height: H - T - B, class: 'col', tabindex: 0 });
        col.addEventListener('mouseenter', () => showRead(i));
        col.addEventListener('focus', () => showRead(i));
        svg.append(col, s('text', { x: x(q), y: H - B + 22, class: 'tk', 'text-anchor': 'middle', text: `${Math.round(q * 8)}/8` }));
      });
      svg.append(s('text', { x: (L + W - R) / 2, y: H - 8, class: 'lab2', 'text-anchor': 'middle', text: 'LEARNER TURNS IN STRUCTURE C' }));
      svg.append(s('line', { x1: x(0), y1: y(0), x2: x(1), y2: y(1), class: 'ref-mirror' }));
      svg.append(s('line', { x1: L, x2: W - R, y1: y(ref), y2: y(ref), class: 'ref-learner' }));
      const series = (id) => Q.map((q) => D.conversation.find((c) => c.model === id && c.cons === cons && c.q === q));
      for (const m of D.models) {
        if (m.id === sel) continue;
        svg.append(s('polyline', { points: series(m.id).map((r) => `${x(r.q)},${y(r.g)}`).join(' '), class: 'ln other' }));
      }
      const sr = series(sel);
      const band = sr.map((r) => `${x(r.q)},${y(r.hi)}`).concat(sr.slice().reverse().map((r) => `${x(r.q)},${y(r.lo)}`)).join(' ');
      svg.append(s('polygon', { points: band, class: 'band' }));
      svg.append(s('polyline', { points: sr.map((r) => `${x(r.q)},${y(r.g)}`).join(' '), class: 'ln sel' }));
      sr.forEach((r) => svg.append(s('circle', { cx: x(r.q), cy: y(r.g), r: 4.5, class: 'dot sel' })));
      rc(wrap, svg);
      showRead(hq);
    }
    draw();
  }

  // ================================================================== 06 steering
  function chartSteering(host, D) {
    chartFrame(host, 'Mean share of C under each instruction ι', 'Each dot is one system prompt’s mean share of form C over the dose–response histories. The controlled prompt sets τ = 0.5. Right: realization R, from no prompt to the controlled prompt.');
    let cons = 'dative', hov = 0;
    const wrap = h('div', { class: 'pp-chart-scroll' });
    const read = h('div', { class: 'pp-readout' });
    const POL = [['neutral', 'None'], ['tutor', 'Tutor'], ['controlled', 'Controlled']];
    const leg = h('div', { class: 'pp-chart-leg' }, POL.map(([k, n]) => h('span', null, h('i', { class: k }), n)), h('span', null, h('i', { class: 'dash', style: 'border-color:var(--amber)' }), 'Requested 50%'));
    host.append(toggle('Construction', [['dative', 'Dative · C = double object'], ['genitive', 'Genitive · C = ’s']], cons, (k) => { cons = k; draw(); }), leg, wrap, read);
    const W = 880, L = 170, R = 170, T = 26, RH = 46;
    const x = (v) => L + v * (W - L - R);
    function showRead(m) {
      const rr = Object.fromEntries(POL.map(([k]) => [k, D.steering.find((r) => r.model === m && r.cons === cons && r.policy === k)]));
      rc(read, h('b', { text: modelName(D, m) }),
        POL.map(([k, n]) => h('span', null, h('i', { class: k }), `${n}: ${pct(rr[k].g)} C, content ${pct(rr[k].R)}`)));
    }
    function draw() {
      const H = T + D.models.length * RH + 30;
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Share of C by system prompt, ${cons}` });
      for (let v = 0; v <= 1.0001; v += 0.25) {
        svg.append(s('line', { x1: x(v), x2: x(v), y1: T - 8, y2: H - 30, class: 'grid' }), s('text', { x: x(v), y: H - 10, class: 'tk', 'text-anchor': 'middle', text: pct(v) }));
      }
      svg.append(s('line', { x1: x(0.5), x2: x(0.5), y1: T - 8, y2: H - 30, class: 'ref-target' }));
      svg.append(s('text', { x: W - R + 18, y: T - 10, class: 'lab2', text: 'CONTENT: NONE → CTRL' }));
      D.models.forEach((m, i) => {
        const cy = T + i * RH + RH / 2;
        const rr = Object.fromEntries(POL.map(([k]) => [k, D.steering.find((r) => r.model === m.id && r.cons === cons && r.policy === k)]));
        const g = s('g', { class: 'r' });
        g.append(s('rect', { x: 0, y: cy - RH / 2, width: W, height: RH, class: 'row-hit' }));
        g.append(s('text', { x: 0, y: cy + 4, class: 'lab', text: m.name }));
        const xs = POL.map(([k]) => x(rr[k].g));
        g.append(s('line', { x1: Math.min(...xs), x2: Math.max(...xs), y1: cy, y2: cy, class: 'dumb', style: 'stroke:var(--line)' }));
        POL.forEach(([k], j) => g.append(s('circle', { cx: xs[j], cy, r: k === 'controlled' ? 7 : 5.5, class: `fill-${k}`, 'fill-opacity': k === 'tutor' ? 0.9 : 1 })));
        g.append(s('text', { x: W - R + 18, y: cy + 4, class: 'val', text: `${pct(rr.neutral.R)} → ${pct(rr.controlled.R)}` }));
        hoverRow(svg, g, () => { hov = i; showRead(m.id); });
      });
      rc(wrap, svg);
      showRead(D.models[hov].id);
    }
    draw();
  }

  // ================================================================== 07 self-priming turns
  function chartTurns(host, D) {
    chartFrame(host, 'Probability of the scheduled form, by turn', 'Probability that the model uses the scheduled structure at each turn (Exp C1). Earlier turns are reference sentences in the schedule; turn 1 has no history. The alternating schedule switches every turn, so each turn asks the model to break from its previous one.');
    let cons = 'genitive', sel = D.models[0].id, ht = 7;
    const wrap = h('div', { class: 'pp-chart-scroll' });
    const read = h('div', { class: 'pp-readout' });
    const leg = h('div', { class: 'pp-chart-leg' });
    host.append(
      toggle('Construction', [['dative', 'Dative'], ['genitive', 'Genitive'], ['voice', 'Active / passive']], cons, (k) => { cons = k; draw(); }),
      toggle('Model', D.models.map((m) => [m.id, m.name]), sel, (k) => { sel = k; draw(); }),
      leg, wrap, read);
    const SCH = [['allC', 'sC'], ['allCbar', 'sCbar'], ['alt', 'salt']];
    const W = 880, H = 360, L = 54, R = 30, T = 16, B = 50;
    const x = (t) => L + (t + 0.5) * ((W - L - R) / 8);
    const y = (v) => T + (1 - v) * (H - T - B);
    const names = () => ({ allC: `All ${CONS[cons].C}`, allCbar: `All ${CONS[cons].Cb}`, alt: 'Alternating' });
    function series(sch) { return D.c1_turns.find((r) => r.model === sel && r.cons === cons && r.sched === sch); }
    function showRead(t) {
      ht = t;
      const nm = names();
      rc(read, h('b', { text: `Turn ${t + 1}` }), SCH.map(([k, c]) => {
        const r = series(k);
        return r ? h('span', null, h('i', { class: `${c}`, style: `background:var(--${c === 'sC' ? 'amber' : c === 'sCbar' ? 'blue' : 'dense'})` }), `${nm[k]}: ${pct(r.p[t])}`) : null;
      }));
      wrap.querySelectorAll('.col').forEach((c, j) => c.classList.toggle('on', j === t));
    }
    function draw() {
      const nm = names();
      rc(leg,
        h('span', null, h('i', { class: 'line', style: 'border-color:var(--amber)' }), `${nm.allC} history`),
        h('span', null, h('i', { class: 'line', style: 'border-color:var(--blue)' }), `${nm.allCbar} history`),
        h('span', null, h('i', { class: 'dash', style: 'border-color:var(--dense)' }), 'Alternating schedule'));
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Scheduled-structure rate by turn for ${modelName(D, sel)}, ${cons}` });
      for (let v = 0; v <= 1.0001; v += 0.25) {
        svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), s('text', { x: L - 10, y: y(v) + 4, class: 'tk', 'text-anchor': 'end', text: pct(v) }));
      }
      for (let t = 0; t < 8; t++) {
        const cw = (W - L - R) / 8;
        const col = s('rect', { x: L + t * cw, y: T, width: cw, height: H - T - B, class: 'col', tabindex: 0 });
        col.addEventListener('mouseenter', () => showRead(t));
        col.addEventListener('focus', () => showRead(t));
        svg.append(col, s('text', { x: x(t), y: H - B + 22, class: 'tk', 'text-anchor': 'middle', text: String(t + 1) }));
      }
      svg.append(s('text', { x: (L + W - R) / 2, y: H - 8, class: 'lab2', 'text-anchor': 'middle', text: 'TURN IN THE DIALOGUE' }));
      for (const [k, c] of SCH.slice().reverse()) {
        const r = series(k);
        if (!r) continue;
        svg.append(s('polyline', { points: r.p.map((v, t) => `${x(t)},${y(v)}`).join(' '), class: `ln ${c}` }));
        r.p.forEach((v, t) => svg.append(s('circle', { cx: x(t), cy: y(v), r: 4, class: `dot ${c}` })));
      }
      rc(wrap, svg);
      showRead(ht);
    }
    draw();
  }

  // ================================================================== 07 closed loop (dumbbell)
  function chartLoop(host, D) {
    chartFrame(host, 'hit₈ with a clean history vs. the model’s own', 'Probability that the scheduled form appears within m = 8 samples, on identical frames and schedules. Hollow: clean reference history. Filled: closed loop. The gap is D₈.');
    let cons = 'genitive', target = 'Cbar', hov = 0;
    const wrap = h('div', { class: 'pp-chart-scroll' });
    const read = h('div', { class: 'pp-readout' });
    const leg = h('div', { class: 'pp-chart-leg' }, h('span', null, h('i', { class: 'c1' }), 'Clean history'), h('span', null, h('i', { class: 'c2' }), 'Closed loop (own outputs)'));
    const tgl = h('div');
    host.append(
      toggle('Construction', [['dative', 'Dative'], ['genitive', 'Genitive'], ['voice', 'Active / passive']], cons, (k) => { cons = k; drawTarget(); draw(); }),
      tgl, leg, wrap, read);
    function drawTarget() {
      rc(tgl, toggle('Target', [['Cbar', CONS[cons].Cb], ['C', CONS[cons].C]], target, (k) => { target = k; draw(); }));
    }
    const W = 880, L = 170, R = 150, T = 26, RH = 46;
    const x = (v) => L + v * (W - L - R);
    function showRead(r) {
      rc(read, h('b', { text: modelName(D, r.model) }),
        h('span', null, h('i', { class: 'c1' }), `clean ${pct(r.c1)} within 8 · ${pct(r.pc1)} per sample`),
        h('span', null, h('i', { class: 'c2' }), `own history ${pct(r.c2)} within 8 · ${pct(r.pc2)} per sample`));
    }
    function draw() {
      const rows = D.models.map((m) => D.c2_loop.find((r) => r.model === m.id && r.cons === cons && r.target === target));
      const H = T + rows.length * RH + 30;
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Hit rate within 8 samples, clean vs closed loop, ${cons} ${target}` });
      for (let v = 0; v <= 1.0001; v += 0.25) {
        svg.append(s('line', { x1: x(v), x2: x(v), y1: T - 8, y2: H - 30, class: 'grid' }), s('text', { x: x(v), y: H - 10, class: 'tk', 'text-anchor': 'middle', text: pct(v) }));
      }
      svg.append(s('text', { x: W - R + 18, y: T - 10, class: 'lab2', text: 'CLEAN → OWN' }));
      rows.forEach((r, i) => {
        const cy = T + i * RH + RH / 2;
        const g = s('g', { class: 'r' });
        g.append(s('rect', { x: 0, y: cy - RH / 2, width: W, height: RH, class: 'row-hit' }));
        g.append(s('text', { x: 0, y: cy + 4, class: 'lab', text: modelName(D, r.model) }));
        g.append(s('line', { x1: x(r.c1), x2: x(r.c2), y1: cy, y2: cy, class: 'dumb' }));
        g.append(s('circle', { cx: x(r.c1), cy, r: 6, class: 'c1dot' }));
        g.append(s('circle', { cx: x(r.c2), cy, r: 6, class: `c2dot ${r.c2 > r.c1 ? 'up' : ''}` }));
        g.append(s('text', { x: W - R + 18, y: cy + 4, class: 'val', text: `${pct(r.c1)} → ${pct(r.c2)}` }));
        hoverRow(svg, g, () => { hov = i; showRead(r); });
      });
      rc(wrap, svg);
      showRead(rows[hov]);
    }
    drawTarget();
    draw();
  }

  // ================================================================== scorecard
  function chartScorecard(host, D) {
    chartFrame(host, 'Benchmark scorecard', 'One row per model, one column per estimand. Bold: 95% interval excludes zero. Red: far from the ideal (Γ± below 50%; E, Δ or D above 25 points). Units: Γ in %, α, λ, E, Δ and D in percentage points, β in log-odds per unit q.');
    let cons = 'dative';
    const wrap = h('div', { class: 'pp-tablewrap', style: 'margin-top:4px' });
    const note = h('p', { class: 'pp-score-note' });
    host.append(toggle('Alternation', [['dative', 'Dative'], ['genitive', 'Genitive'], ['voice', 'Active / passive']], cons, (k) => { cons = k; draw(); }), wrap, note);
    const sig = (c) => c && (c[1] > 0 || c[2] < 0);
    const P = (v) => (v == null ? '—' : pts(v));
    function draw() {
      const cols = [
        { g: 1, sym: ['Γ', '±(8)'], ideal: '→ 100%' },
        { g: 2, sym: ['α', ''], ideal: '> 0' },
        { g: 2, sym: ['β', ''], ideal: '> 0' },
        { g: 3, sym: ['α', 'diff'], ideal: '> 0' },
        { g: 3, sym: ['λ', ''], ideal: '≪ α' },
        { g: 4, sym: ['E', 'ctrl'], ideal: '→ 0' },
        { g: 4, sym: ['Δ', ''], ideal: '→ 0' },
        { g: 4, sym: ['D', '8'], ideal: '→ 0' },
      ];
      const sepAt = (i) => (i === 0 || cols[i - 1].g !== cols[i].g ? 'sep' : '');
      const grp = h('tr', { class: 'grp' }, h('th'),
        h('th', { class: 'g1 sep', colspan: 1 }, h('span', { text: 'I · Avail.' })),
        h('th', { class: 'g2 sep', colspan: 2 }, h('span', { text: 'II · Sensitivity' })),
        h('th', { class: 'g3 sep', colspan: 2 }, h('span', { text: 'III · Abstraction' })),
        h('th', { class: 'g4 sep', colspan: 3 }, h('span', { text: 'IV · Controllability' })));
      const symR = h('tr', { class: 'sym' }, h('th', { text: 'Model' }), cols.map((c, i) => h('th', { class: sepAt(i) }, c.sym[0], c.sym[1] ? h('sub', { text: c.sym[1] }) : null)));
      const ideal = h('tr', { class: 'ideal' }, h('td', { text: 'Ideal' }), cols.map((c, i) => h('td', { class: sepAt(i), text: c.ideal })));
      const rows = D.models.map((m) => {
        const av = D.availability.find((r) => r.model === m.id && r.cons === cons);
        const op = D.one_prime.find((r) => r.model === m.id && r.cons === cons && r.ctx === 'local');
        const sl = D.slopes.find((r) => r.model === m.id && r.cons === cons);
        const st = D.steering.find((r) => r.model === m.id && r.cons === cons && r.policy === 'controlled');
        const sw = D.c1_switch.find((r) => r.model === m.id && r.cons === cons);
        const lp = D.c2_loop.find((r) => r.model === m.id && r.cons === cons && r.target === 'Cbar');
        const cells = [
          av ? { t: pct(av.Gpm8), bad: av.Gpm8 < 0.5 } : null,
          op ? { t: P(op.alpha[0]), sig: sig(op.alpha) } : null,
          sl ? { t: (sl.b[0] >= 0 ? '+' : '−') + Math.abs(sl.b[0]).toFixed(2), sig: sig(sl.b) } : null,
          op ? { t: P(op.diff[0]), sig: sig(op.diff) } : null,
          op ? { t: P(op.lambda[0]), sig: sig(op.lambda) } : null,
          st ? { t: (st.E * 100).toFixed(1), bad: st.E > 0.25 } : null,
          sw ? { t: P(sw.dswitch[0]), sig: sig(sw.dswitch), bad: sw.dswitch[0] > 0.25 } : null,
          lp ? { t: P(-lp.d[0]), sig: sig(lp.d), bad: -lp.d[0] > 0.25 } : null,
        ];
        return h('tr', null, h('td', { text: m.name }), cells.map((c, i) => {
          const sep = sepAt(i) ? 'sep ' : '';
          if (!c) return h('td', { class: `${sep}na`, text: '—' });
          return h('td', { class: `${sep}${c.sig ? 'sig ' : ''}${c.bad ? 'bad' : ''}`, text: c.t });
        }));
      });
      rc(wrap, h('table', { class: 'pp-score' }, h('thead', null, grp, symR), h('tbody', null, ideal, rows)));
      note.textContent = cons === 'voice'
        ? 'Active/passive was run for availability and schedules only. E and Δ use the 50:50 prompt and the reference-history schedules; D₈ is for the minority form (passive).'
        : `Sensitivity and abstraction use the two-sentence context. E is the mean distance from τ = 50% under the controlled prompt. D₈ is for the minority form (${CONS[cons].Cb}).`;
    }
    draw();
  }

  // ================================================================== availability coverage
  function chartCoverage(host, D) {
    chartFrame(host, 'Coverage Γ(m) against sample budget m', 'Probability that a form appears at least once among m samples with no context, averaged over frames. Lavender: both forms appear (Γ±). Grey lines: Γ± for the other models.');
    let cons = 'voice', sel = D.models[0].id, hm = 3;
    const wrap = h('div', { class: 'pp-chart-scroll' });
    const read = h('div', { class: 'pp-readout' });
    const leg = h('div', { class: 'pp-chart-leg' });
    host.append(
      toggle('Alternation', [['dative', 'Dative'], ['genitive', 'Genitive'], ['voice', 'Active / passive']], cons, (k) => { cons = k; draw(); }),
      toggle('Model', D.models.map((m) => [m.id, m.name]), sel, (k) => { sel = k; draw(); }),
      leg, wrap, read);
    const MS = [1, 2, 4, 8, 16, 32];
    const W = 880, H = 340, L = 54, R = 30, T = 16, B = 50;
    const x = (i) => L + (i / (MS.length - 1)) * (W - L - R);
    const y = (v) => T + (1 - v) * (H - T - B);
    const rowsFor = (id) => MS.map((m) => D.coverage.find((r) => r.model === id && r.cons === cons && r.m === m));
    function showRead(i) {
      hm = i;
      const r = rowsFor(sel)[i];
      rc(read, h('b', { text: `m = ${MS[i]}` }),
        h('span', null, h('i', { style: 'background:var(--amber)' }), `Γ ${CONS[cons].C}: ${pct(r.C)}`),
        h('span', null, h('i', { style: 'background:var(--blue)' }), `Γ ${CONS[cons].Cb}: ${pct(r.Cb)}`),
        h('span', null, h('i', { style: 'background:var(--lav)' }), `Γ± both: ${pct(r.pm)}`));
      wrap.querySelectorAll('.col').forEach((c, j) => c.classList.toggle('on', j === i));
    }
    function draw() {
      rc(leg,
        h('span', null, h('i', { class: 'line', style: 'border-color:var(--amber)' }), `Γ ${CONS[cons].C}`),
        h('span', null, h('i', { class: 'line', style: 'border-color:var(--blue)' }), `Γ ${CONS[cons].Cb}`),
        h('span', null, h('i', { class: 'line', style: 'border-color:var(--lav)' }), 'Γ± both forms'),
        h('span', null, h('i', { class: 'line', style: 'border-color:#4a5560' }), 'Γ± other models'));
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Coverage by sample budget for ${modelName(D, sel)}, ${cons}` });
      for (let v = 0; v <= 1.0001; v += 0.25) {
        svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), s('text', { x: L - 10, y: y(v) + 4, class: 'tk', 'text-anchor': 'end', text: pct(v) }));
      }
      const cw = (W - L - R) / (MS.length - 1);
      MS.forEach((m, i) => {
        const col = s('rect', { x: Math.max(L, x(i) - cw / 2), y: T, width: (i === 0 || i === MS.length - 1) ? cw / 2 : cw, height: H - T - B, class: 'col', tabindex: 0 });
        col.addEventListener('mouseenter', () => showRead(i));
        col.addEventListener('focus', () => showRead(i));
        svg.append(col, s('text', { x: x(i), y: H - B + 22, class: 'tk', 'text-anchor': 'middle', text: String(m) }));
      });
      svg.append(s('text', { x: (L + W - R) / 2, y: H - 8, class: 'lab2', 'text-anchor': 'middle', text: 'SAMPLE BUDGET m (LOG SCALE)' }));
      for (const m of D.models) {
        if (m.id === sel) continue;
        svg.append(s('polyline', { points: rowsFor(m.id).map((r, i) => `${x(i)},${y(r.pm)}`).join(' '), class: 'ln other' }));
      }
      const rs = rowsFor(sel);
      for (const [k, c] of [['C', 'cC'], ['Cb', 'cCb'], ['pm', 'cpm']]) {
        svg.append(s('polyline', { points: rs.map((r, i) => `${x(i)},${y(r[k])}`).join(' '), class: `ln ${c}` }));
        rs.forEach((r, i) => svg.append(s('circle', { cx: x(i), cy: y(r[k]), r: 4, class: `dot ${c}` })));
      }
      rc(wrap, svg);
      showRead(hm);
    }
    draw();
  }

  function charts() {
    const map = { scorecard: chartScorecard, coverage: chartCoverage, oneprime: chartOnePrime, conversation: chartConversation, steering: chartSteering, turns: chartTurns, loop: chartLoop };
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
    const links = bar.querySelector('.pp-links');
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
  safe(alts);
  safe(explorer);
  safe(charts);
  safe(() => {
    if (window.renderMathInElement) {
      window.renderMathInElement(ROOT, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }], throwOnError: false });
    }
  });
})();
