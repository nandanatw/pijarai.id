---
name: web-design-guidelines
description: Baseline web interface quality checklist — accessibility, responsive layout, states, and semantics. Use as a final pass on any page or component.
---

# Web Design Guidelines

Adapted in-repo (provenance: Vercel web-design-guidelines). Checklist; no scripts.

## Accessibility

- Every interactive element is keyboard reachable and operable.
- Inputs have associated `<label>` (via `htmlFor`/`id` or wrapping label).
- Images/icons conveying meaning have accessible names; decorative ones are `aria-hidden`.
- Colour contrast meets WCAG AA on the dark palette (body ≥ 4.5:1, large text ≥ 3:1).
- Focus is always visible (`:focus-visible` ring), never suppressed without replacement.
- Dialogs: focus trap, `Esc` closes, restore focus on close, `role="dialog"` + label.

## Responsive

- Works from 360px to wide desktop. No horizontal scroll on small screens.
- Sidebars collapse or scroll on mobile; tables scroll horizontally with a wrapper, not the page.
- Tap targets ≥ 44px.

## States (all required)

- **Loading**: skeleton/spinner, layout reserved.
- **Empty**: helpful message + primary action, not a bare blank.
- **Error**: human message + retry; never expose raw stack traces.
- **Partial**: show what loaded, degrade gracefully.

## Semantics & content

- One `<h1>` per page; headings in order.
- Buttons do actions, links navigate.
- Text is real, localised (via `t()` here), no lorem shipped.
- Dates/numbers formatted for `id-ID`.

## Consistency

- Use the design tokens, not raw hex, for colour/spacing/radius.
- Same component looks the same everywhere (buttons, cards, badges, tables).
