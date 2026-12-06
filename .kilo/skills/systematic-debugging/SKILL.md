---
name: systematic-debugging
description: Root-cause debugging discipline for hard bugs. Use when a failure is non-obvious, intermittent, or survives a first guess, especially on money/streaming/async paths. Enforces evidence over guessing and a written hypothesis before any fix.
---

# Systematic Debugging

Adapted in-repo (provenance: obra "systematic-debugging" methodology) and reviewed for PijarAI. No scripts, no shell hooks, no network access.

## Rule

Never patch a symptom. A fix without a proven root cause is a guess that will regress.

## Phase 1 — Reproduce

- Make the failure happen on demand. Capture the exact input, environment, and command.
- For intermittent bugs, raise observation first (logging, counters, `--repeat`) before theorising.
- Write the reproduction down: input → observed → expected.

## Phase 2 — Localise

- Bisect the system: which layer? (HTTP handler, service, DB query, queue, UI render).
- Read the actual code path top-to-bottom before editing. Do not assume.
- Use evidence: logs, stack traces, `git log`/`git bisect`, DB state, network tab.
- For async/streaming bugs: check ordering, flushing, and cleanup (locks released, streams ended).

## Phase 3 — Hypothesise and test

- State one hypothesis in a sentence: "X happens because Y."
- Design the smallest experiment that would falsify it.
- Change one variable at a time. Revert experiments that do not confirm.

## Phase 4 — Fix and prove

- Fix the root cause, not the last frame in the stack.
- Add a regression test that fails before the fix and passes after.
- Re-run the original reproduction to confirm.
- Run `verification-before-completion` before declaring done.

## Anti-patterns

- "It works now" after an unrelated change (heisenbug — you have not understood it).
- Adding a try/catch or a null check to silence the symptom.
- Rewriting large areas to "clean up" while debugging.
