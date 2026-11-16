---
layout: page
title: Learning the Rules
description: An LLM-powered agent that discovers hidden world mechanics through experimentation, combining fine-tuned language models with symbolic reasoning.
img: assets/img/learning-the-rules/card.png
importance: 1
category: work
# Links. Leave a value empty to hide its button.
report_url: /assets/pdf/learning-the-rules.pdf
code_url: https://github.com/yuan-w-gao/hypo
weights_url:
---

{% assign lr = '/assets/learning-the-rules/' | relative_url %}
{% assign lr_data = '/assets/learning-the-rules/data/' | relative_url %}
{% assign report = page.report_url | relative_url %}

<link rel="stylesheet" href="{{ lr }}lr.css">

<div class="lr" markdown="1">

<div class="lr-herogrid">
  <div>
    <p class="lr-lede">The agent is dropped into a small world without knowing its rules. Symbolic search writes candidate explanations as small programs and checks each against everything observed. A fine-tuned Qwen3-8B judges which of them are plausible, and the agent runs the experiment that best tells them apart.</p>
    <div class="lr-stats">
      <div class="lr-stat"><div class="lr-stat-v">48/50</div><div class="lr-stat-k">held-out worlds solved, from mechanism families never used during development</div></div>
      <div class="lr-stat"><div class="lr-stat-v">21%</div><div class="lr-stat-k">fewer steps on average with the fine-tuned scorer than with symbolic search alone (37.4 vs 47.5, held-out)</div></div>
      <div class="lr-stat"><div class="lr-stat-v">30.1 vs 31.3</div><div class="lr-stat-k">steps against Claude Opus 5.5: competitive on 15 matched held-out episodes (difference +1.2, 95% CI −7.1 to +9.3)</div></div>
    </div>
    <div class="lr-cta">
      <a class="lr-primary" href="#explore">Explore the agent ↓</a>
      {% if page.report_url %}<a href="{{ report }}">Read technical report</a>{% endif %}
    </div>
    <div class="lr-cta-sub">
      {% if page.code_url %}<a href="{{ page.code_url }}">Code on GitHub</a>{% endif %}
      <span data-lr-motion></span>
    </div>
  </div>
  <div class="lr-hero" data-lr-hero data-base="{{ lr_data }}" data-episode="lamp_gate-0" data-agent="search_eig_learned" aria-label="Animated preview: the agent solving a held-out world">
    <noscript><img src="{{ '/assets/img/learning-the-rules/heldout_paired.png' | relative_url }}" alt="Held-out results"></noscript>
  </div>
</div>

<nav class="lr-toc" aria-label="On this page">
  <a href="#explore">Explore the agent</a>
  <a href="#how">Where the LLM is used</a>
  <a href="#results">Results</a>
  <a href="#grammar">Why a grammar?</a>
  <a href="#failure">When the scorer hurts</a>
  <a href="#details">Report, code, model</a>
</nav>

## Explore the agent {#explore}

Each world is a small grid with a goal behind a closed door. Some hidden mechanism opens the door: perhaps a switch, perhaps a lamp that the door checks, perhaps a plate that has to be released. The agent knows the layout and how movement works, but not what any object does. It has 100 steps, and every step counts.

The guided tour walks through one held-out world in about a minute. After it, or instead of it, pick any world and agent. The **environment** shows what was actually observed. The **beliefs** and **decision** panels show what the agent predicted at the time, and the **mechanism** stays hidden until you reveal it. Everything is a replay of recorded evaluation runs: no model runs in your browser, and every explanation is generated from the recorded numbers.

<div id="lr-tour" class="lr-tour lr-wide" aria-label="Guided tour"></div>

<div class="lr-wide" data-lr-explorer data-base="{{ lr_data }}" data-tour="lr-tour" data-episode="lamp_gate-0">
  <noscript>The interactive explorer needs JavaScript. The results below are also available as images and tables.</noscript>
</div>

**Comparing agents.** Switch to *Compare two agents* to replay any two agents side by side on the same world, with their paths and how much they explored. Five agents have replays:
- the search agent with the fine-tuned scorer;
- the same search without the scorer;
- a Reflexion-style agent on the same Qwen3-8B;
- Claude Opus 5.5, choosing directly from the same menu of experiments (seeds 0–2 only);
- an oracle that is given the true rules.

The oracle is a lower bound, not a realistic agent. The *random experiments* and *follow the best model* ablations were evaluated on every world but not exported as replays; they appear under [Results](#results).

## Where exactly is the LLM used? {#how}

In one place: judging candidates. Everything else is symbolic and exact.

<ol class="lr-pipe">
  <li><span class="lr-kind">symbolic</span><b>Grammar</b>A typed rule language: <code>WHEN event [IF conditions] THEN effects [AFTER k]</code>. Every hypothesis is a program.</li>
  <li><span class="lr-kind">symbolic</span><b>Candidate generation</b>Enumerate door rules in order of length: any trigger, up to two conditions, delays, up to three rules.</li>
  <li><span class="lr-kind">symbolic, exact</span><b>Consistency checking</b>An interpreter replays each candidate on the whole history. The first 300 that reproduce every observation form the pool.</li>
  <li class="lr-learned"><span class="lr-kind">learned</span><b>Fine-tuned LLM scoring</b>Qwen3-8B reads the world, the history and one candidate, and scores how likely it is to be the true mechanism.</li>
  <li><span class="lr-kind">symbolic</span><b>Experiment planning</b>Every candidate simulates every experiment. The agent picks the best information gain and chance of reaching the goal per step.</li>
  <li><span class="lr-kind">environment</span><b>Interaction</b>Run the plan while observations match the most likely prediction. Re-plan on a surprise, then repeat from step 3.</li>
</ol>

<div class="lr-split">
  <div class="lr-card">
    <h4>Symbolic components</h4>
    <ul>
      <li><b>Typed rule grammar</b> over events (interact, enter, bump, pressed, released, tick), conditions and effects.</li>
      <li><b>Program interpreter</b>: one deterministic step function runs both the real world and every hypothesis.</li>
      <li><b>Candidate enumeration</b> in order of description length, the number of rule parts.</li>
      <li><b>Executable verification</b>: a candidate survives only if it reproduces every observation exactly.</li>
      <li><b>Planning and information gain</b>: macro-experiments are scored by how they split the candidates' predictions.</li>
    </ul>
  </div>
  <div class="lr-card lr-card-learned">
    <h4>Learned component</h4>
    <ul>
      <li><b>Model:</b> Qwen3-8B with a rank-16 LoRA adapter, trained on one A100.</li>
      <li><b>Input:</b> the world description (ASCII map and object list), the interaction history, and one candidate rule in English.</li>
      <li><b>Output:</b> log P(“yes”) − log P(“no”) to “Is this the true mechanism?”, from one forward pass. It adjusts a prior that favours shorter rules.</li>
      <li><b>Training labels cost nothing:</b> a verifier checked candidates against the true rules on 3,427 snapshots from training worlds. That gave 16k examples, and validation accuracy rose from 0.29 to 0.97.</li>
      <li><b>Inference:</b> served with vLLM. Everything before the candidate is shared, so prefix caching scores a pool of 300 for little more than the cost of one prompt.</li>
    </ul>
  </div>
</div>

**Why judge candidates instead of writing them?** The first version asked an LLM (Qwen3-8B, later 32B) to write rule sets directly. On 58 frozen histories it wrote the right door mechanism only 2–4 times. A plain symbolic search contained it in 57 of the 58. Later, models fine-tuned to write rules (SFT, then GRPO) and Claude zero-shot were consistent with the history most of the time, but correct on only 6–10% of held-out snapshots. A short history usually fits many rules, so a rule that fits is not necessarily the right one. The search reliably finds the right mechanism among its candidates; the hard part is choosing among them and picking experiments that separate them. That judgment is what the small model learns. Details are in the [technical report]({{ report }}).

## Results {#results}

All agents ran on identical worlds with a budget of 100 steps, and a failure counts as 100. The five held-out families were written after development finished and used for no tuning.

<div class="lr-claim">
  <div class="lr-claim-n">Claim 1 · <span class="lr-scope">50 held-out episodes</span></div>
  <h3>The learned scorer makes the search more efficient</h3>
  <p>With the scorer, the same search needs 37.4 steps instead of 47.5. The paired difference is −10.1 steps, 95% CI [−17.5, −2.4]: the scorer version is better on 32 episodes and worse on 14. Solved: 48/50 vs 47/50.</p>
  <div data-lr-chart="claim-scorer" data-base="{{ lr_data }}"></div>
</div>

<div class="lr-claim">
  <div class="lr-claim-n">Claim 2 · <span class="lr-scope">50 held-out episodes</span></div>
  <h3>Neuro-symbolic beats direct reasoning with the same 8B model</h3>
  <p>Inside the search, Qwen3-8B needs 37.4 steps and solves 48/50. Acting directly as a Reflexion-style agent, the same model needs 70.2 and solves 28/50. The paired difference is −32.7 steps, 95% CI [−42.3, −23.5]: the search agent is better on 41 episodes and worse on 8.</p>
  <div data-lr-chart="claim-reflection" data-base="{{ lr_data }}"></div>
</div>

<div class="lr-claim">
  <div class="lr-claim-n">Claim 3 · <span class="lr-scope">15 matched held-out episodes only</span></div>
  <h3>Competitive with a much larger frontier model</h3>
  <p>Claude Opus 5.5 ran on 15 of the 50 held-out episodes: five families × seeds 0–2, choice-only. On those 15, the 8B search agent needs 30.1 steps and Opus 31.3. The difference is +1.2 steps for Opus, 95% CI [−7.1, +9.3]; Opus is better on 8 episodes and the 8B agent on 7. The interval is wide: this shows the two are <i>competitive</i>, not equivalent.</p>
  <div data-lr-chart="claim-opus" data-base="{{ lr_data }}"></div>
</div>

<details class="lr-advanced">
<summary>Advanced: every agent, per-tier and per-family breakdowns, rule writers, cost</summary>

<div class="lr-chart-title">All agents on the 15 matched held-out episodes</div>
<div class="lr-chart-sub">5 held-out families × seeds 0–2, the episodes Claude Opus 5.5 also ran.</div>
<div data-lr-chart="heldout" data-base="{{ lr_data }}"></div>

<div class="lr-chart-title">By tier, across all 17 families</div>
<div class="lr-chart-sub">10 seeds per family. Whiskers are 95% bootstrap CIs.</div>
<div data-lr-chart="tiers" data-base="{{ lr_data }}"></div>

<div class="lr-chart-title">Per held-out family</div>
<div class="lr-chart-sub">10 seeds per family. The scorer helps on four families and hurts on two keys. Opus ran 3 seeds per family, so it appears only in the table.</div>
<div data-lr-chart="families" data-base="{{ lr_data }}"></div>

<div class="lr-chart-title">Judging transfers; writing does not</div>
<div class="lr-chart-sub">One-shot rule writing on the same 314 test snapshots, 100 of them held-out. Opus's training-family score uses 48 snapshots.</div>
<div data-lr-chart="proposers" data-base="{{ lr_data }}"></div>

<div class="lr-chart-title">Cost</div>
<div data-lr-chart="tiles" data-base="{{ lr_data }}"></div>

</details>

## Why a grammar? {#grammar}

A grammar gives the agent a structured language for describing how a world might work. Every hypothesis it generates is an executable program, and the program determines how the world responds to each action.

<div class="lr-chain" aria-label="Grammar, then rule program, then simulated world, then observable action sequences">
  <div><b>Grammar</b><code>WHEN event [IF …] THEN effect [AFTER k]</code></div><span aria-hidden="true">→</span>
  <div><b>Rule program</b><code>WHEN interact S1 IF occupied P1 THEN set D1.open=true</code></div><span aria-hidden="true">→</span>
  <div><b>Simulated world</b>The interpreter runs the program step by step.</div><span aria-hidden="true">→</span>
  <div><b>Observable action sequences</b>Which sequences of actions reach the goal, and what the agent sees on the way.</div>
</div>

Each bounded world has finitely many states, so the action sequences that succeed in it form a regular language. Learning the rules means discovering which behavioural model governs the world, and the agent does it with experiments chosen to tell the candidate models apart.

Two rules can look different and still behave identically. At step 18 of the guided tour, the agent's two top candidates hold 29.1% each:

<div class="lr-equiv">
  <div><code>WHEN bump D1 IF D1.open=false AND S1.on=true THEN set D1.open=true</code></div>
  <div><code>WHEN bump D1 IF D1.open=false AND S1.on=true THEN toggle D1.open</code></div>
</div>

When the door is closed, setting it open and toggling it are the same thing, so no experiment can separate these two rules. The agent doesn't need to: it plans with whichever explanations remain. Reveal the mechanism of World 1 in the explorer to see a third rule that reads differently again but behaves the same way there. The [report]({{ report }}#page=2) defines the rule language and the step semantics.

## When the scorer hurts {#failure}

The scorer doesn't always help. In the held-out world `leave_plate`, seed 0, the agent needs **55 steps with the scorer and 33 without it**. Its first beliefs explain why:

<div data-lr-firstbelief data-base="{{ lr_data }}" data-episode="leave_plate-0" data-agents="search_eig_learned,search_eig"></div>

The fine-tuned scorer starts out putting almost all of its belief on two switch rules, neither of which is the true mechanism. Information gain is computed under the agent's own beliefs. So the first experiment, interacting with the plate, looks informative under the near-flat prior (1.05 bits) but almost worthless to the confident agent (0.02 bits). With its belief concentrated on switches, the agent keeps testing them: at step 12 it still gives the first switch rule 32% and walks to S1. Replay both side by side:

<div class="lr-wide" data-lr-compare data-base="{{ lr_data }}" data-episode="leave_plate-0" data-agents="search_eig_learned,search_eig"></div>

<p class="lr-callout"><i>Neural priors can improve reasoning, but overconfident incorrect beliefs can also make active learning less effective.</i></p>

## Limitations

- **Small frontier sample.** Opus ran 15 episodes at a fixed medium effort, choice-only. Prompts that asked it to write out its reasoning were refused, and that run is excluded, not hidden.
- **Same grammar.** The held-out mechanisms are new structures, but they come from the grammar the search covers. Mechanisms outside it would need a larger search space.
- **Small, generated worlds.** Absolute step counts don't carry over to other domains. What carries over is the comparison between agents on identical worlds.

## Report, code and model {#details}

<div class="lr-links">
{% if page.report_url %}<a href="{{ report }}">Technical report (PDF)</a>{% endif %}
{% if page.code_url %}<a href="{{ page.code_url }}">Code and benchmark (GitHub)</a>{% endif %}
{% if page.weights_url %}<a href="{{ page.weights_url }}">Model weights (LoRA adapters)</a>{% endif %}
</div>

The benchmark, the agents and the full evaluation, every episode behind these charts, are in the code repository, with reproduction commands. The trained components are LoRA adapters (rank 16, all projections) on Qwen3-8B, trained on a single A100 and served with vLLM. The project's total Claude API spend was $6.95. This page needs no GPU or API key: it replays the recorded runs.

</div>

<script defer src="{{ lr }}explorer.js"></script>
<script defer src="{{ lr }}charts.js"></script>
