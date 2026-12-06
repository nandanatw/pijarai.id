---
name: find-skills
description: Discover and evaluate additional agent skills. Use when a recurring task lacks a skill, to decide whether to adopt an external skill, and to route work to a matching skill.
---

# Find Skills

Adapted in-repo (provenance: Vercel "find-skills"). Discovery guidance; no scripts.

## When to look

- A task recurs and no current skill covers it.
- You are about to solve a specialised problem (security review, E2E, design audit) and a skill may already encode the method.

## Where to look

1. This repo: `.kilo/skills/*/SKILL.md` (read the `description` for triggers).
2. Global: `~/.config/kilo/skills/`.
3. External sources: curated skill repos (e.g. Anthropic, Sentry, Vercel, obra). Adopt only after the vetting in `agent-skills`.

## Evaluating a candidate

- Does the `description` clearly state when to use it, and does that match a real recurring need here?
- What does the body request access to (shell, file writes, network, "run this installer")? Reject anything opaque or destructive.
- Is it generic enough to be reusable, or a one-off better written as repo-local guidance?

## Adopting

- Copy a vetted, adapted `SKILL.md` into `.kilo/skills/<name>/`.
- Record provenance and reviewed surface in `.kilo/skills/README.md`.
- Keep it short and specific to this repo's commands and invariants.
