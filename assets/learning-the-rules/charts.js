/* Learning the Rules: result charts and static diagrams.
   Numbers come from data/results.json (exported from hypo/results) and data/extra.json
   (paired differences computed from hypo/results/agents.jsonl). Nothing here is hand-typed
   except the labels. */
(() => {
  'use strict';
  const LR = window.LR;
  const ROOT = document.querySelector('.lr');
  if (!LR || !ROOT) return;
  const { getJSON, h, s, pct, showTip, hideTip } = LR;

  const C = { oracle: '#8a939c', sym: '#7f95ad', full: '#f2b66d', llm: '#c4acf5', blue: '#91bbf3', mint: '#82d7b1', red: '#e48787' };

  function rowFocus(g, title, lines) {
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'listitem');
    g.setAttribute('aria-label', `${title}. ${lines.join('. ')}`);
    const on = () => { g.classList.add('hl'); showTip(g, title, lines); };
    const off = () => { g.classList.remove('hl'); hideTip(); };
    g.addEventListener('mouseenter', on);
    g.addEventListener('mouseleave', off);
    g.addEventListener('focus', on);
    g.addEventListener('blur', off);
  }
  function dataTable(head, rows) {
    return h('details', null, h('summary', null, 'Show data table'),
      h('div', { class: 'lr-tablewrap' }, h('table', { class: 'lr-dtable' },
        h('thead', null, h('tr', null, head.map((x, i) => h('th', { scope: 'col', class: i ? 'n' : null }, x)))),
        h('tbody', null, rows.map((r) => h('tr', null, r.map((x, i) => h('td', { class: i ? 'n' : null }, x))))))));
  }
  const ci = (c) => `${c[0].toFixed(1)}–${c[1].toFixed(1)}`;
  const sgn = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(1);

  // ---------------------------------------------------------------- A: held-out dot + interval
  function heldout(el, R) {
    const spec = [
      ['oracle', 'Oracle', C.oracle, 'Oracle (knows the true rules)'],
      ['search_eig_learned', 'EIG + scorer', C.full, 'EIG + fine-tuned scorer'],
      ['reflection_haiku', 'Claude Haiku reflection', C.llm, 'Claude Haiku 5.5 reflection'],
      ['search_eig', 'EIG search', C.sym, 'EIG search, no scorer'],
      ['search_map', 'Follow best model', C.sym, 'Search, follow the best model'],
      ['reflection', 'Qwen3-8B reflection', C.llm, 'Qwen3-8B reflection'],
      ['search_random', 'Random experiments', C.sym, 'Search, random experiments'],
      ['explore_ctx', 'Model-free explorer', C.sym, 'Model-free explorer'],
    ].map(([id, label, color, long]) => ({ id, label, color, long, ...R.summary[id]['held-out'] }))
      .sort((a, b) => a.mean - b.mean);
    const W = 1000, L = 210, P0 = 230, P1 = 850, rowH = 40, top = 10;
    const H = top + spec.length * rowH + 40;
    const x = (v) => P0 + (v / R.budget) * (P1 - P0);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'list', 'aria-label': 'Mean actions on 50 held-out episodes, with 95% confidence intervals' });
    for (let v = 0; v <= 100; v += 20) {
      svg.append(s('line', { class: 'grid', x1: x(v), x2: x(v), y1: top - 4, y2: top + spec.length * rowH }),
        s('text', { class: 'tk', x: x(v), y: top + spec.length * rowH + 18, 'text-anchor': 'middle', text: String(v) }));
    }
    svg.append(s('text', { class: 'tk', x: (P0 + P1) / 2, y: H - 2, 'text-anchor': 'middle', text: 'actions per episode (failures count as 100)' }));
    spec.forEach((r, i) => {
      const y = top + i * rowH + rowH / 2;
      const g = s('g', { class: 'r' });
      g.append(s('rect', { class: 'row-hit', x: 0, y: y - rowH / 2, width: W, height: rowH }),
        s('text', { class: 'lab', x: L, y: y + 4, 'text-anchor': 'end', text: r.label }),
        s('line', { x1: x(r.ci[0]), x2: x(r.ci[1]), y1: y, y2: y, stroke: r.color, 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.85 }),
        s('circle', { cx: x(r.mean), cy: y, r: r.id === 'search_eig_learned' ? 6.5 : 5, fill: r.color }),
        s('text', { class: 'val', x: P1 + 16, y: y + 4, text: `${r.mean.toFixed(1)} · ${r.solved}/${r.n}` }));
      rowFocus(g, r.long, [`Mean cost: ${r.mean.toFixed(1)} actions`, `95% bootstrap CI: ${ci(r.ci)}`, `Solved: ${r.solved} of ${r.n} episodes`, 'Failures count as 100 actions.']);
      svg.append(g);
    });
    el.replaceChildren(
      h('h3', { class: 'lr-chart-h' }, 'Solving unseen mechanisms'),
      h('p', { class: 'lr-chart-sub' }, 'Mean action cost across 50 held-out episodes. Lower is better; failures are assigned the full 100-action budget.'),
      svg,
      h('div', { class: 'lr-legend2' },
        h('span', null, h('i', { style: `background:${C.full}` }), 'Full neuro-symbolic agent'),
        h('span', null, h('i', { style: `background:${C.sym}` }), 'Symbolic-only agents'),
        h('span', null, h('i', { style: `background:${C.llm}` }), 'Direct language-model agents'),
        h('span', null, h('i', { style: `background:${C.oracle}` }), 'Oracle')),
      h('p', { class: 'lr-caption' }, 'Active experimentation accounts for much of the success rate; learned hypothesis ranking primarily improves efficiency.'),
      dataTable(['Agent', 'Mean actions', '95% CI', 'Solved'], spec.map((r) => [r.label, r.mean.toFixed(1), ci(r.ci), `${r.solved}/${r.n}`])));
  }

  // ---------------------------------------------------------------- B: paired ablations
  function ablation(el, X) {
    const find = (a, b) => X.paired_heldout.find((p) => p.a === a && p.b === b);
    const rows = [
      { label: 'EIG search − follow-best-model', ...find('search_eig', 'search_map') },
      { label: 'EIG + scorer − EIG search', ...find('search_eig_learned', 'search_eig') },
    ];
    const W = 600, L = 0, P0 = 20, P1 = 580, top = 30, rowH = 58;
    const lo = -30, hi = 10;
    const H = top + rows.length * rowH + 44;
    const x = (v) => P0 + ((v - lo) / (hi - lo)) * (P1 - P0);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'list', 'aria-label': 'Paired differences in mean actions' });
    for (let v = lo; v <= hi; v += 10) {
      svg.append(s('line', { class: 'grid', x1: x(v), x2: x(v), y1: top - 10, y2: top + rows.length * rowH }),
        s('text', { class: 'tk', x: x(v), y: top + rows.length * rowH + 18, 'text-anchor': 'middle', text: v > 0 ? `+${v}` : String(v).replace('-', '−') }));
    }
    svg.append(s('line', { class: 'zero', x1: x(0), x2: x(0), y1: top - 16, y2: top + rows.length * rowH }),
      s('text', { class: 'tk', x: x(0) + 6, y: top - 18, text: '0 — No difference' }),
      s('text', { class: 'tk', x: (P0 + P1) / 2, y: H - 2, 'text-anchor': 'middle', text: 'Difference in mean actions' }));
    rows.forEach((r, i) => {
      const y = top + i * rowH + rowH / 2 + 6;
      const g = s('g', { class: 'r' });
      g.append(s('rect', { class: 'row-hit', x: 0, y: y - rowH / 2, width: W, height: rowH }),
        s('text', { class: 'lab', x: P0, y: y - 12, text: r.label }),
        s('line', { x1: x(r.ci[0]), x2: x(r.ci[1]), y1: y, y2: y, stroke: i ? C.full : C.sym, 'stroke-width': 2.2, 'stroke-linecap': 'round' }),
        s('circle', { cx: x(r.mean), cy: y, r: 5.5, fill: i ? C.full : C.sym }),
        s('text', { class: 'val', x: P1, y: y - 12, 'text-anchor': 'end', text: `${sgn(r.mean)} [${sgn(r.ci[0])}, ${sgn(r.ci[1])}]` }));
      rowFocus(g, r.label, [`Difference: ${sgn(r.mean)} actions`, `95% CI: ${sgn(r.ci[0])} to ${sgn(r.ci[1])}`, `${r.n} paired held-out episodes`, 'Negative differences mean the first agent used fewer actions.']);
      svg.append(g);
    });
    el.replaceChildren(
      h('h3', { class: 'lr-chart-h' }, 'Which component changes the outcome?'),
      h('p', { class: 'lr-chart-sub' }, 'The agent can perform grammar-constrained search without a language model. This makes it possible to separate the effect of maintaining multiple candidate explanations from the effect of choosing informative experiments and the effect of learned ranking.'),
      svg,
      h('p', { class: 'lr-note' }, 'Each row is the first agent minus the second, on the same 50 held-out episodes. Negative differences mean the first agent used fewer actions.'),
      h('p', { class: 'lr-caption' }, 'Finding plausible explanations is not enough. The agent benefits from retaining alternatives, testing their disagreements, and using learned scores to prioritize them.'),
      dataTable(['Comparison', 'Difference', '95% CI'], rows.map((r) => [r.label, sgn(r.mean), `${sgn(r.ci[0])} to ${sgn(r.ci[1])}`])));
  }

  // ---------------------------------------------------------------- C: matched frontier comparison
  function frontier(el, R, X) {
    const a = R.paired_heldout_15.search_eig_learned, b = R.paired_heldout_15.policy_opus;
    const d = X.paired_heldout.find((p) => p.a === 'policy_opus' && p.b === 'search_eig_learned');
    const W = 600, P0 = 20, P1 = 580, lo = -12, hi = 12;
    const x = (v) => P0 + ((v - lo) / (hi - lo)) * (P1 - P0);
    const svg = s('svg', { viewBox: `0 0 ${W} 74`, role: 'img', 'aria-label': `Paired difference ${sgn(d.mean)} actions, 95% CI ${sgn(d.ci[0])} to ${sgn(d.ci[1])}; the interval crosses zero` });
    for (let v = lo; v <= hi; v += 4) svg.append(s('text', { class: 'tk', x: x(v), y: 70, 'text-anchor': 'middle', text: v > 0 ? `+${v}` : String(v).replace('-', '−') }));
    svg.append(s('line', { class: 'axis', x1: P0, x2: P1, y1: 52, y2: 52 }),
      s('line', { class: 'zero', x1: x(0), x2: x(0), y1: 8, y2: 52 }),
      s('line', { x1: x(d.ci[0]), x2: x(d.ci[1]), y1: 30, y2: 30, stroke: C.llm, 'stroke-width': 2.2, 'stroke-linecap': 'round' }),
      s('circle', { cx: x(d.mean), cy: 30, r: 5.5, fill: C.llm }));
    el.replaceChildren(
      h('h3', { class: 'lr-chart-h' }, 'A smaller model in a structured system'),
      h('p', { class: 'lr-chart-sub' }, `On a smaller set of ${a.n} matched held-out episodes, the neuro-symbolic agent performs competitively with Claude Opus 5.5 selecting actions directly. The comparison is not evidence of equal general reasoning ability, and the confidence interval does not establish equivalence.`),
      h('div', { class: 'lr-frontier' },
        h('div', { class: 'row' }, h('span', { class: 'n', style: `color:${C.full}` }, 'EIG + fine-tuned Qwen3-8B scorer'), h('span', { class: 'v' }, `${a.mean.toFixed(1)} actions`), h('span', { class: 's' }, `${a.solved}/${a.n} solved`)),
        h('div', { class: 'row' }, h('span', { class: 'n', style: `color:${C.llm}` }, 'Claude Opus 5.5 · choice-only'), h('span', { class: 'v' }, `${b.mean.toFixed(1)} actions`), h('span', { class: 's' }, `${b.solved}/${b.n} solved`)),
        h('div', { class: 'diff' }, `Paired difference, Opus minus neuro-symbolic agent: ${sgn(d.mean)} actions`, h('br'), `95% CI: ${sgn(d.ci[0])} to ${sgn(d.ci[1])}`),
        svg),
      h('p', { class: 'lr-footnote' }, `Matched evaluation: ${a.n} episodes, not the full 50-episode held-out benchmark. The interval is compatible with an advantage for either agent.`),
      h('p', { class: 'lr-caption' }, 'A specialized model embedded in explicit search and planning can be competitive with a larger model acting directly, within this benchmark.'));
  }

  // ---------------------------------------------------------------- rule generation
  function proposers(el, R) {
    const spec = [
      ['qwen8b_sft_families', 'SFT · development families'],
      ['qwen8b_grpo_families_step100', 'SFT + GRPO · development families'],
      ['qwen8b_sft_mixed', 'SFT · expanded dataset'],
      ['qwen8b_grpo_mixed_step125', 'SFT + GRPO · expanded dataset'],
      ['claude_haiku_5_5', 'Claude Haiku 5.5 · zero-shot'],
      ['claude_opus_5_5', 'Claude Opus 5.5 · zero-shot'],
    ].map(([id, label]) => ({ id, label, ...R.proposers[id]['held-out (tier 5)'] }));
    const W = 1000, L = 250, A0 = 270, A1 = 600, B0 = 650, B1 = 980, top = 34, rowH = 38;
    const H = top + spec.length * rowH + 30;
    const xa = (v) => A0 + v * (A1 - A0), xb = (v) => B0 + v * (B1 - B0);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'list', 'aria-label': 'History consistency and behavioral correctness on 100 held-out snapshots' });
    svg.append(s('text', { class: 'tk', x: A0, y: 14, text: 'CONSISTENT WITH THE HISTORY', fill: C.blue }),
      s('text', { class: 'tk', x: B0, y: 14, text: 'BEHAVIORALLY CORRECT', fill: C.mint }));
    for (const [x0, x] of [[A0, xa], [B0, xb]]) {
      for (const v of [0, 0.5, 1]) {
        svg.append(s('line', { class: 'grid', x1: x(v), x2: x(v), y1: top - 8, y2: top + spec.length * rowH }),
          s('text', { class: 'tk', x: x(v), y: top + spec.length * rowH + 16, 'text-anchor': 'middle', text: `${v * 100}%` }));
      }
    }
    spec.forEach((r, i) => {
      const y = top + i * rowH + rowH / 2;
      const g = s('g', { class: 'r' });
      g.append(s('rect', { class: 'row-hit', x: 0, y: y - rowH / 2, width: W, height: rowH }),
        s('text', { class: 'lab', x: L, y: y + 4, 'text-anchor': 'end', text: r.label }),
        s('rect', { x: A0, y: y - 7, width: Math.max(1, xa(r.consistent) - A0), height: 14, rx: 2, fill: C.blue, opacity: 0.85 }),
        s('rect', { x: B0, y: y - 7, width: Math.max(1.5, xb(r.correct) - B0), height: 14, rx: 2, fill: C.mint, opacity: 0.9 }),
        s('line', { x1: xa(r.consistent), x2: xb(r.correct), y1: y, y2: y, stroke: '#a6afb8', 'stroke-dasharray': '2 4', opacity: 0.35 }),
        s('text', { class: 'val', x: xa(r.consistent) - 6, y: y + 4, 'text-anchor': 'end', fill: '#101317', style: 'fill:#101317', text: pct(r.consistent) }),
        s('text', { class: 'val', x: xb(r.correct) + 6, y: y + 4, text: pct(r.correct) }));
      rowFocus(g, r.label, [`History consistent: ${pct(r.consistent)}`, `Behaviorally correct: ${pct(r.correct)}`, `${r.n} held-out snapshots`, 'A correct program is also consistent with the history.']);
      svg.append(g);
    });
    el.replaceChildren(svg,
      h('p', { class: 'lr-note' }, 'Held-out mechanisms, 100 snapshots per model, greedy decoding. Zero-shot Qwen3-8B is not plotted: its outputs failed to parse, so its history consistency was not meaningfully measured. The two measures are not exclusive; a behaviorally correct program is also consistent with the history.'),
      dataTable(['Model', 'History consistent', 'Behaviorally correct'], spec.map((r) => [r.label, pct(r.consistent), pct(r.correct)])));
  }

  // ---------------------------------------------------------------- formal: distinguishing sequence (illustrative models)
  function fsm(el) {
    const ACTS = ['press S1', 'step on P1', 'wait'];
    // two small illustrative models; each state: obs + transitions per action
    const A = { name: 'Model A', desc: 'The door opens when P1 is stepped on after S1 has been pressed.',
      s: { a0: { o: 'closed', t: { 'press S1': 'a1', 'step on P1': 'a0', wait: 'a0' } },
           a1: { o: 'closed', t: { 'press S1': 'a1', 'step on P1': 'a2', wait: 'a1' } },
           a2: { o: 'open', t: { 'press S1': 'a2', 'step on P1': 'a2', wait: 'a2' } } }, init: 'a0' };
    const B = { name: 'Model B', desc: 'The door opens on the second press of S1.',
      s: { b0: { o: 'closed', t: { 'press S1': 'b1', 'step on P1': 'b0', wait: 'b0' } },
           b1: { o: 'closed', t: { 'press S1': 'b2', 'step on P1': 'b1', wait: 'b1' } },
           b2: { o: 'open', t: { 'press S1': 'b2', 'step on P1': 'b2', wait: 'b2' } } }, init: 'b0' };
    const abbr = { 'press S1': 'press', 'step on P1': 'step', wait: 'wait' };
    function draw(M) {
      const ids = Object.keys(M.s);
      const X = (i) => 70 + i * 150, Y = 92;
      const svg = s('svg', { viewBox: '0 0 440 150', role: 'img', 'aria-label': `${M.name}: ${M.desc}` });
      const mid = `arr-${M.init}`;
      svg.append(s('defs', null, s('marker', { id: mid, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0L10 5L0 10z', fill: '#5a6570' }))));
      const nodes = {};
      ids.forEach((id, i) => {
        const st = M.s[id];
        // forward edges
        for (const [a, to] of Object.entries(st.t)) {
          const j = ids.indexOf(to);
          if (j === i + 1) {
            svg.append(s('path', { class: 'edge', d: `M${X(i) + 24} ${Y}H${X(j) - 26}`, 'marker-end': `url(#${mid})` }),
              s('text', { class: 'elab', x: (X(i) + X(j)) / 2, y: Y - 8, text: abbr[a] }));
          }
        }
        const loops = Object.entries(st.t).filter(([, to]) => to === id).map(([a]) => abbr[a]);
        if (loops.length) {
          svg.append(s('path', { class: 'edge', d: `M${X(i) - 10} ${Y - 21}C${X(i) - 30} ${Y - 62} ${X(i) + 30} ${Y - 62} ${X(i) + 10} ${Y - 21}`, 'marker-end': `url(#${mid})` }),
            s('text', { class: 'elab', x: X(i), y: Y - 56, text: loops.length === 3 ? 'any' : loops.join(', ') }));
        }
        const c = s('circle', { class: `node${st.o === 'open' ? ' open' : ''}`, cx: X(i), cy: Y, r: 22 });
        nodes[id] = c;
        svg.append(c, s('text', { class: 'nlab', x: X(i), y: Y, text: id }), s('text', { class: 'olab', x: X(i), y: Y + 40, text: `D1 ${st.o}` }));
      });
      svg.append(s('path', { d: `M${X(0) - 58} ${Y}H${X(0) - 26}`, stroke: '#f2b66d', 'stroke-width': 1.6, fill: 'none', 'marker-end': `url(#${mid})` }));
      return { svg, nodes };
    }
    const da = draw(A), db = draw(B);
    const tokens = h('div', { class: 'lr-tokens', 'aria-live': 'polite' });
    const traces = h('div', { class: 'lr-traces' });
    const log = h('div', { class: 'lr-bfslog', 'aria-live': 'polite' });
    const btn = h('button', { class: 'lr-btn primary small', type: 'button' }, 'Find a Distinguishing Sequence');
    el.replaceChildren(
      h('div', { class: 'lr-fsm-top' }, h('div', null, h('div', { class: 'lr-label', style: 'color:var(--text)' }, 'TWO CANDIDATE WORLD MODELS'), h('div', { class: 'lr-note' }, 'Illustrative finite-state models')), btn),
      h('div', { class: 'lr-fsm-grid' },
        h('div', null, h('div', { class: 'lr-label' }, A.name), h('div', { class: 'desc' }, A.desc), da.svg),
        h('div', null, h('div', { class: 'lr-label' }, B.name), h('div', { class: 'desc' }, B.desc), db.svg)),
      tokens, traces, log);
    function idle() {
      tokens.replaceChildren(...['ACTION 1', '→', 'ACTION 2', '→', 'ACTION 3'].map((t) => (t === '→' ? t : h('span', { class: 'tok' }, t))));
      traces.replaceChildren(h('span', null, 'Model A'), h('span', null, '—'), h('span', null, 'Model B'), h('span', null, '—'));
      log.textContent = 'Both models agree on the history "press S1 once; the door stayed closed". Breadth-first search over pairs of states finds the shortest action sequence on which they disagree.';
    }
    // real breadth-first search over the product of the two models
    function bfs() {
      const start = [A.init, B.init];
      const key = (p) => p.join('|');
      const parent = new Map([[key(start), null]]);
      const order = [];
      const q = [start];
      while (q.length) {
        const p = q.shift();
        order.push({ pair: p });
        if (A.s[p[0]].o !== B.s[p[1]].o) return { order, found: p, parent };
        for (const a of ACTS) {
          const n = [A.s[p[0]].t[a], B.s[p[1]].t[a]];
          if (!parent.has(key(n))) { parent.set(key(n), { p, a }); q.push(n); }
        }
      }
      return { order, found: null, parent };
    }
    let timer = null;
    btn.addEventListener('click', () => {
      clearTimeout(timer);
      const res = bfs();
      const seq = [];
      for (let k = res.found && res.found.join('|'), e = res.parent.get(k); e; k = e.p.join('|'), e = res.parent.get(k)) seq.unshift(e.a);
      const nodesA = da.nodes, nodesB = db.nodes;
      const clear = () => [...Object.values(nodesA), ...Object.values(nodesB)].forEach((n) => n.classList.remove('cur', 'seen', 'diverge'));
      clear();
      const lines = [];
      let i = 0;
      const delay = LR.reduced() ? 0 : 750;
      const stepFn = () => {
        if (i < res.order.length) {
          const [pa, pb] = res.order[i].pair;
          Object.values(nodesA).forEach((n) => n.classList.contains('cur') && n.classList.replace('cur', 'seen'));
          Object.values(nodesB).forEach((n) => n.classList.contains('cur') && n.classList.replace('cur', 'seen'));
          nodesA[pa].classList.add('cur');
          nodesB[pb].classList.add('cur');
          const oa = A.s[pa].o, ob = B.s[pb].o;
          lines.push(`visit (${pa}, ${pb}): ${oa} / ${ob}${oa !== ob ? '  ← observations differ' : ''}`);
          log.replaceChildren(...lines.slice(-4).map((l) => h('div', null, l)));
          i += 1;
          timer = setTimeout(stepFn, delay);
          return;
        }
        // show the sequence and both traces
        nodesA[res.found[0]].classList.add('diverge');
        nodesB[res.found[1]].classList.add('diverge');
        tokens.replaceChildren(...seq.flatMap((a, j) => [j ? '→' : null, h('span', { class: 'tok on' }, `ACTION ${j + 1}: ${a}`)]).filter(Boolean));
        const trace = (M) => { let st = M.init; return seq.map((a) => { st = M.s[st].t[a]; return M.s[st].o; }); };
        const ta = trace(A), tb = trace(B);
        const first = ta.findIndex((o, j) => o !== tb[j]);
        const row = (t) => h('span', null, t.map((o, j) => h('span', { class: `o${j === first ? ' div' : ''}` }, `${j + 1}: D1 ${o}`)));
        traces.replaceChildren(h('span', null, 'Model A'), row(ta), h('span', null, 'Model B'), row(tb));
        lines.push(`shortest distinguishing sequence: ${seq.join(' → ')} (${seq.length} actions; they first disagree after action ${first + 1})`);
        log.replaceChildren(...lines.slice(-5).map((l) => h('div', null, l)));
      };
      stepFn();
    });
    idle();
  }

  // ---------------------------------------------------------------- implementation diagram
  function arch(el) {
    const W = 1000, bw = 150, bh = 44, xs = [20, 215, 410, 605, 800], yOn = 60, yOff = 230;
    const on = ['Observe world', 'Search hypotheses', 'Score candidates', 'Plan experiment', 'Act'];
    const off = ['Recorded histories', 'Behavioral verifier', 'Labeled candidates', 'LoRA training', 'Scorer'];
    const svg = s('svg', { viewBox: `0 0 ${W} 310`, role: 'img', 'aria-label': 'Online loop: observe world, search hypotheses, score candidates, plan experiment, act, then observe again. Offline: recorded histories, behavioral verifier, labeled candidates, LoRA training, scorer; the trained scorer is deployed into the online loop.' });
    const mk = (id, color) => s('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0L10 5L0 10z', fill: color }));
    svg.append(s('defs', null, mk('lr-a1', '#717c87'), mk('lr-a2', '#f2b66d')));
    svg.append(s('text', { class: 'cap', x: 20, y: 30, text: 'ONLINE · during each episode' }), s('text', { class: 'cap', x: 20, y: yOff - 22, text: 'OFFLINE · training and deployment' }));
    on.forEach((t, i) => {
      svg.append(s('rect', { class: `bx${i === 4 ? ' act' : ''}`, x: xs[i], y: yOn, width: bw, height: bh, rx: 8 }), s('text', { class: 'bt', x: xs[i] + bw / 2, y: yOn + bh / 2, text: t }));
      if (i < 4) svg.append(s('path', { class: 'ln', d: `M${xs[i] + bw + 2} ${yOn + bh / 2}H${xs[i + 1] - 4}`, 'marker-end': 'url(#lr-a1)' }));
    });
    svg.append(s('path', { class: 'ln em', d: `M${xs[4] + bw / 2} ${yOn + bh + 2}V${yOn + bh + 42}H${xs[0] + bw / 2}V${yOn + bh + 6}`, 'marker-end': 'url(#lr-a2)' }),
      s('text', { class: 'cap', x: 300, y: yOn + bh + 36, text: 'new observation', fill: '#f2b66d', style: 'fill:#f2b66d' }));
    off.forEach((t, i) => {
      svg.append(s('rect', { class: 'bx off', x: xs[i], y: yOff, width: bw, height: bh, rx: 8 }), s('text', { class: 'bt', x: xs[i] + bw / 2, y: yOff + bh / 2, text: t }));
      if (i < 4) svg.append(s('path', { class: 'ln dot', d: `M${xs[i] + bw + 2} ${yOff + bh / 2}H${xs[i + 1] - 4}`, 'marker-end': 'url(#lr-a1)' }));
    });
    svg.append(s('path', { class: 'ln dot', d: `M${xs[4] + bw / 2} ${yOff - 2}V${yOff - 40}H${xs[2] + bw / 2}V${yOn + bh + 4}`, 'marker-end': 'url(#lr-a1)' }),
      s('text', { class: 'cap', x: xs[2] + bw / 2 + 10, y: yOff - 46, text: 'deploy (vLLM)' }));
    svg.append(s('line', { class: 'ln', x1: 620, x2: 660, y1: 300, y2: 300 }), s('text', { class: 'cap', x: 668, y: 304, text: 'online execution' }),
      s('line', { class: 'ln dot', x1: 800, x2: 840, y1: 300, y2: 300 }), s('text', { class: 'cap', x: 848, y: 304, text: 'offline training' }));
    el.replaceChildren(svg);
  }

  // ---------------------------------------------------------------- boot
  const need = ROOT.querySelector('[data-chart]');
  if (need) {
    Promise.all([getJSON('results.json'), getJSON('extra.json')]).then(([R, X]) => {
      const q = (n) => ROOT.querySelector(`[data-chart="${n}"]`);
      if (q('heldout')) heldout(q('heldout'), R);
      if (q('ablation')) ablation(q('ablation'), X);
      if (q('frontier')) frontier(q('frontier'), R, X);
      if (q('proposers')) proposers(q('proposers'), R);
    }).catch(() => {
      ROOT.querySelectorAll('[data-chart]').forEach((el) => el.replaceChildren(h('div', { class: 'lr-err' }, 'Could not load the results data.')));
    });
  }
  const f = ROOT.querySelector('[data-fsm]');
  if (f) fsm(f);
  const a = ROOT.querySelector('[data-arch]');
  if (a) arch(a);
})();
