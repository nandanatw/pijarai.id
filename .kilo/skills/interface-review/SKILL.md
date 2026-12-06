---
name: interface-review
description: Critical visual/interface review of implemented screens. Use after building a page to catch layout, alignment, hierarchy, spacing, and visual-consistency issues against the design system.
---

# Interface Review

Adapted in-repo (provenance: Jakub Krehel "interface-review"). Review pass; no scripts.

## Look at it, don't just read it

- Render the page and inspect at desktop and mobile widths. Screenshot if possible.
- Check the whole screen composition before nitpicking pixels.

## Hierarchy & layout

- Is the most important thing the most prominent? Does the eye land in the right place?
- Alignment: shared left edges, consistent gutters, optical balance of icons vs text.
- Spacing rhythm: consistent scale; no cramped groups or accidental large gaps.
- Cards/panels: consistent radius, border, padding, elevation across the app.

## Type & colour

- Type scale consistent; weights intentional; no orphan headings.
- Colour from tokens; accent used for action; status colours semantically correct.
- Contrast passes on the dark base; muted text still readable.

## States

- Hover/focus/active/disabled/loading/empty/error all present and visually consistent.
- Long text, long emails, big numbers: truncation/wrap handled, no overflow.

## Consistency with the system

- Uses shadcn/Tailwind components and tokens, not one-off styles.
- Same button/card/table/badge looks the same as elsewhere.

## Output

- List concrete issues with location and a suggested fix, prioritised. Approve only when the screen holds together as a whole.
