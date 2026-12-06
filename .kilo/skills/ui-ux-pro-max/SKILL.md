---
name: ui-ux-pro-max
description: Senior product-design review of UI/UX decisions — information architecture, flows, and usability. Use when designing or auditing screens for clarity, task completion, and cognitive load.
---

# UI/UX Pro

Adapted in-repo (provenance: "ui-ux-pro-max" product-design guidance). Judgment; no scripts.

## Start from the task

- Who is the user and what are they trying to finish on this screen? Name the single primary task.
- Every screen has one primary action; secondary actions are visually subordinate.

## Information architecture

- Group by user mental model, not by backend shape. Label with the user's words.
- Progressive disclosure: show essentials first, details on demand (expand, drawer, detail page).
- Navigation is predictable: current location is obvious; admin and customer areas do not bleed.

## Cognitive load

- Fewer choices, clear defaults. Pre-filled where safe; never pre-fill money amounts.
- Chunk forms; validate inline with specific messages.
- Tables: sortable, scannable, paginate long lists, show totals where it matters.

## Feedback & trust

- Confirm destructive actions (delete customer, revoke key) with intent, not a casual click.
- Show consequences of money actions (adjust/refund) before committing.
- Errors say what went wrong and what to do next, in the user's language.

## Audit method

1. Walk the core flows (signup → verify → key → top-up → call → usage).
2. Flag friction: extra steps, ambiguous labels, dead ends, missing states.
3. Rank fixes by impact on task completion.
