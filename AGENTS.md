# Repository Guardrails

TanStack Start portfolio for loganpritchett.me. `bun run check` runs formatting,
lint, types, tests (including `tools/tests/guardrails.test.ts`), and the build.
It must pass before you finish source changes; instruction-only edits need only
relevant checks. Report anything you couldn't verify.

## Local Development

- Use Bun only: `bun install --frozen-lockfile`. If Bun or dependencies are
  unavailable, report it to the orchestrator, who owns dependency setup.
- Reuse a dev server only after confirming it serves this worktree; otherwise
  start `bun dev --host 0.0.0.0`. Validate in a browser at the reachable Tailnet
  URL and report that URL to Logan. Prefer the `agent-browser` skill; otherwise
  use T3 Code's `preview_*` tools before declaring browser checks unavailable.
- `tmp/` is scratch or vendor material, not production source.
- Read `PRODUCT.md` before writing or revising site copy or sections, and
  `DESIGN.md` before adding a section or redesigning visuals.

## Ticket Work and Review

- Verify the base branch and work in an isolated worktree. Before choosing a
  ticket, check related PRs and base history, including PRs merged into
  non-default branches, for existing work.
- Preserve unrelated edits. Carry instruction changes forward when updating an
  active branch, and re-read them after switching worktrees.
- For UI changes, inspect affected desktop and mobile sizes, both themes, and
  interaction states after a fresh reload; an error page or stale preview is not
  a pass. For visual PRs, attach comparison screenshots with the
  `before-and-after` skill. If it's missing, install it with
  `npx skills add vercel-labs/before-and-after --skill before-and-after --agent codex --yes`.
- Reviewers are read-only: leave source, lockfiles, and shared dependencies
  alone.
- For code reviews, including final review of delegated work, follow
  `~/.agents/skills/sol-loop/SKILL.md`.
- Merge only when Logan has authorized it (an existing explicit instruction
  counts), after confirming the PR base, passing required checks, resolved
  review threads, and approval of the current head.

## Keep going

Before you stop, ask yourself: "Is there a next step the user would want me to take?" If so, keep going until the requested work is complete. Stay within the user's authorized scope and pause when required approval or missing information blocks the next step.
