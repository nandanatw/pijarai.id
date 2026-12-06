---
name: emil-design-engineering
description: Interaction and motion craft for web UI — micro-interactions, transitions, and feel. Use when polishing components, animations, hover/focus feedback, and perceived performance.
---

# Design Engineering (Interaction & Motion)

Adapted in-repo (provenance: Emil Kowalski design engineering). No scripts.

## Motion principles

- **Purposeful**: animate to explain change (where something came from, that an action happened), never to decorate.
- **Fast**: 120–200ms for UI feedback; 200–300ms for larger transitions. Easing: `ease-out` for enter, `ease-in` for exit.
- **Subtle distance**: small translate (2–8px), slight scale (0.98–1.02). Big slides feel cheap.
- **One thing at a time**: stagger only to establish order, never for show.

## Feedback

- Press/hover/focus states are mandatory and instant. Focus-visible rings for keyboard users; do not remove outlines without a replacement.
- Optimistic UI for fast actions; show a busy state and disable to prevent double-submit (see playground `busyRef`).
- Copy buttons give a quick "Tersalin" confirmation.

## Perceived performance

- Skeletons or spinners over blank space; reserve layout to avoid shift.
- Stream results (SSE) rather than waiting for a full response.
- Disable-then-enable around awaits; never leave a control stuck disabled on error.

## Accessibility

- Respect `prefers-reduced-motion: reduce` — drop transforms/animations, keep instant state changes.
- Never rely on motion alone to convey meaning.

## Restraint

- If a transition can be removed with no loss, remove it. Polish is felt, not noticed.
