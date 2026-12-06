---
name: frontend-design
description: Produce distinctive, production-grade UI that avoids generic AI aesthetics. Use when building new pages, landing sections, or visual components needing strong hierarchy, type, and motion.
---

# Frontend Design

Adapted in-repo (provenance: Anthropic "frontend-design"). Design judgment; no scripts.

## Aim

Confident, intentional UI — the feel of a premium developer tool (Vercel/Linear/Resend), not a bootstrap template.

## Pillars

- **Hierarchy**: one clear focal point per view; scale and weight do the work, not boxes everywhere.
- **Type**: a deliberate scale; tight line-height on headings, comfortable reading measure (~60–75ch) on body.
- **Space**: generous, consistent spacing scale; let content breathe. Density only in data tables.
- **Colour**: a dark base with one accent family. Accent is for action/emphasis, not decoration. Semantic colours (ok/warn/err) reserved for status.
- **Motion**: subtle, fast (120–200ms), purposeful (feedback, reveal). Respect `prefers-reduced-motion`.
- **Detail**: crisp borders on dark, soft elevation, no muddy shadows, aligned optical edges.

## Anti-patterns

- Generic gradients on everything, emoji-heavy headings, three random accent colours.
- Centered everything, uniform card grids with no primary action.
- Placeholder lorem that ships; inconsistent radius/spacing.
- Colour used decoratively so status/meaning gets lost.

## PijarAI direction

- Dark-first, developer-tool premium. Tokens live in `apps/console/src/app/globals.css` `@theme`.
- Warm accent (`#ffb020`) + cool accent (`#5b8cff`) as the brand gradient; use sparingly.
- Explore multiple directions before committing; implement the strongest with the existing token system.
