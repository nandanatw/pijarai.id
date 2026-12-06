# Skill vetting record

All skills in this directory are **in-repo copies** of vetted, adapted guidance. None are installed by running an external installer; none declare shell hooks, pre-read hooks, or executable templates at load time. Each `SKILL.md` is plain markdown instructions the agent may follow.

Provenance: external skill methodologies (obra, Sentry, Anthropic, Vercel, Trail of Bits, OpenAI, Addy Osmani, Emil Kowalski, Paul Bakaus, Jakub Krehel, shadcn) adapted for this repository. The original sources distribute skills as documentation; we reviewed and rewrote them to name this repo's real commands, files, and invariants, and to remove anything that would auto-execute code or weaken the repo's validation gates.

## Review surface per skill

| Skill | Kind | Shell | File writes | Network | Hooks | Notes |
|---|---|---|---|---|---|---|
| systematic-debugging | method | no | no | no | no | guidance only |
| verification-before-completion | method | runs the repo's own gates when followed | no | no | no | no auto-run |
| find-bugs | analysis | no | no | no | no | read-only |
| static-analysis | method | documents `pnpm`/`semgrep`/`codeql`; does not run them | no | no | no | no cloud upload without approval |
| webapp-testing | method | documents Playwright; does not install browsers | may add specs when asked | local app only | no | run headless in CI |
| gh-fix-ci | method | documents `gh`; user-invoked | no | no | no | no history rewrite |
| test-driven-development | method | no | tests when asked | no | no | — |
| code-review | analysis | no | no | no | no | read-only |
| agent-skills | meta | no | no | no | no | authoring guidance |
| react-best-practices | guidance | no | no | no | no | — |
| frontend-design | guidance | no | no | no | no | — |
| emil-design-engineering | guidance | no | no | no | no | — |
| web-design-guidelines | checklist | no | no | no | no | — |
| ui-ux-pro-max | guidance | no | no | no | no | — |
| interface-review | review | no | no | no | no | — |
| impeccable | guidance | no | no | no | no | — |
| shadcn | guidance | documents `pnpm dlx shadcn add`; does not run it | copies components when asked | no | no | — |
| find-skills | meta | no | no | no | no | — |
| pijarai-conventions | project | runs documented repo gates when followed | no | no | no | repo invariants |

## Policy

- Adding an external skill requires reading it end-to-end and updating this table before committing.
- Prefer copy-into-repo over `npx skills add` running installer scripts blindly.
- If a future skill requests shell/edit permissions or pre-read hooks, record exactly what it requests here and get explicit approval before enabling.
