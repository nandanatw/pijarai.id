---
name: shadcn
description: Working with shadcn/ui in this repo — adding components, theming with tokens, and client/server boundaries in Next 14. Use when adding or editing shadcn components under src/components/ui.
---

# shadcn/ui in PijarAI

Adapted in-repo (provenance: shadcn guidance) and tailored to this Next 14.2 + Tailwind v4 setup. No installers run automatically.

## Model

- shadcn components are **copied into the repo** at `apps/console/src/components/ui/*` — you own and can edit them. There is no package dependency to upgrade.
- `components.json` records aliases and style. `cn()` helper combines `clsx` + `tailwind-merge`.

## Adding a component

- Prefer the CLI when available: `pnpm dlx shadcn@latest add <name>` run inside `apps/console`.
- Otherwise copy the component source, adjust imports to `@/lib/utils` and `@/components/ui/...`, and confirm it compiles.
- Primitives (Radix) are dependencies in `apps/console/package.json`; approve any native build scripts in `pnpm-workspace.yaml` if install fails.

## Theming

- Dark-only. Semantic CSS variables are defined in `apps/console/src/app/globals.css` under `@theme` / `:root`, and mapped to Tailwind utilities.
- Components consume semantic tokens (`bg-card`, `text-muted-foreground`, `border-border`), never raw hex.
- Do not invert to light; the palette is locked dark for this phase.

## Client/server

- Components using hooks, Radix state, or event handlers need `"use client"`.
- Data still flows through `@/lib/api`; do not add server actions that bypass the existing auth/token model.

## Guardrails

- Do not hand-edit generated component internals unless fixing a real bug; keep them close to upstream so future re-adds merge cleanly.
- Keyboard access and focus management come from Radix — do not strip it.
