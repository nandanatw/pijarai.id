---
name: agent-skills
description: Authoring and maintaining high-quality agent skills (SKILL.md). Use when creating or editing skills in .kilo/skills, or when deciding whether to adopt an external skill.
---

# Agent Skills Authoring

Adapted in-repo (provenance: Addy Osmani "agent-skills"). Meta-guidance; no tools or hooks.

## Anatomy

```
.kilo/skills/<name>/SKILL.md
---
name: <kebab-case, matches dir>
description: <one sentence: what it does + WHEN to use it>
---
# Title
Body: imperative instructions the agent follows.
```

- `description` is what the runtime matches against the task; make the trigger explicit ("Use when …").
- Keep the body procedural: rules, steps, checklists. Avoid essays.
- Reference repo commands the agent should actually run.

## Quality bar

- **Specific** over generic: name real files, real commands, real invariants.
- **Actionable**: every line should change what the agent does.
- **Short**: a skill competes for context; cut filler and repetition.
- **Safe**: no destructive defaults, no hidden network calls, no auto-installed scripts.

## Vetting external skills (required before adopting)

1. Read the entire `SKILL.md`.
2. Enumerate anything it claims: shell commands, file writes, pre-read hooks, templates that instruct copying/executing code.
3. Reject or strip anything that installs/executes unknown code, exfiltrates data, or weakens the repo's gates.
4. Record provenance and the reviewed surface in `.kilo/skills/README.md`.
5. Prefer copying a vetted, adapted version into the repo over running an installer blindly.

## Maintenance

- Keep one responsibility per skill.
- Update when repo commands or invariants change (`AGENTS.md` is the source).
