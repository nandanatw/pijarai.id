---
name: webapp-testing
description: End-to-end browser testing for the console with Playwright. Use to verify login, playground streaming, admin credit/adjust, and model sync flows against a running app.
---

# Webapp Testing (Playwright)

Adapted in-repo (provenance: Anthropic "webapp-testing"). Documents the flow; does not auto-install browsers or run scripts.

## Setup

- Playwright is not yet a project dependency. Add it explicitly in the app that needs it (`apps/console`) before writing specs; do not install globally.
- Run against a live stack: API on `:3001`, console on `:3002` (`pnpm dev`), with a seeded admin + customer.

## Critical flows (must-have specs)

1. **Login**: valid creds → lands on `/dashboard`; wrong creds → error shown; unverified → resend-verification affordance.
2. **Playground streaming**: send a prompt → assistant bubble fills incrementally; a reasoning-only or empty upstream reply shows the explanatory message, never a blank bubble.
3. **Admin credit/adjust**: Admin → Finance/Customers → adjust tokens (CREDIT/DEBIT) → balance updates; DEBIT beyond balance never produces a negative balance.
4. **Admin model sync**: `POST /admin/models/sync` from the UI → table reflects the WeizeRouter catalog count.

## Method

- Prefer role/text locators (`getByRole`, `getByLabel`) over CSS classes, so Tailwind restyles do not break specs.
- Assert on user-visible outcomes and network responses, not internal state.
- Clean up: each spec creates the state it needs and does not depend on order.
- CI: run headless; capture trace + screenshot on failure.

## Guardrails

- Never point E2E at production with real money movements.
- Do not commit credentials; read from env.
