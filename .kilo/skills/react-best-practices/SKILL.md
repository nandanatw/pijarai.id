---
name: react-best-practices
description: React and Next.js App Router correctness and performance guidance. Use when writing or reviewing client components, hooks, data fetching, and effects in the console (React 18.3, Next 14.2).
---

# React / Next.js Best Practices

Adapted in-repo (provenance: Vercel React best practices). No scripts.

## Server vs client

- Default to Server Components. Add `"use client"` only where you need state, effects, event handlers, or browser APIs.
- Here, all pages are client components because they read `localStorage` tokens via `api.*` and use `useAuth`. Keep that; do not half-convert a page.
- Never leak secrets or token values into Server Component props/render.

## Effects

- Every effect has a correct dependency array; do not disable the lint rule to hide a bug.
- Guard against stale closures with refs only when necessary; prefer correct deps.
- Cleanup subscriptions, timers, listeners, AbortControllers, and refs on unmount.
- Do not set state after unmount in async handlers without a guard (or use an abort flag).

## Data fetching

- Go through `@/lib/api` (`api.*`, `api.authFetch`, `downloadFile`). Do not call `fetch` directly for app data — you lose 401 refresh + bearer injection.
- Handle loading, empty, and error states explicitly. Never render a blank region on failure (see: empty AI bubble bug).

## Performance

- `useMemo`/`useCallback` only where there is measurable rebuilt work or referential stability matters (effect deps). Do not sprinkle.
- Memoise expensive list rendering; virtualise very long lists.
- Keep client bundles small: no heavy libs for trivial needs.

## Safety

- `dangerouslySetInnerHTML` only with escaped content (see `@/lib/markdown`). Never inject raw upstream/model text unescaped.
- Keys must be stable ids, not array index for reorderable lists.

## Accessibility

- Use semantic elements and labels; buttons are `<button>`, links are `<a>`/`<Link>`.
- Dialogs trap focus and are keyboard-dismissable.
