# Repository Guardrails

TanStack Start portfolio for loganpritchett.me. `bun run check` runs formatting,
lint, types, tests (including `tools/tests/guardrails.test.ts`), the build, and
the performance budget.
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

## Code Review Rules

- Layout or color changes must hold at 320px, on both sides of the 560px and 900px breakpoints, at short desktop heights such as 1024x600, and in both themes, including hover. Check selector specificity against the existing media-query rules, which often win.
- `/api/resume` stays a 302 redirect to the hosted `/resume.pdf` with `Cache-Control: no-cache`, as `tools/tests/resume.test.mjs` asserts. Don't make it fetch, proxy or bundle a copy of the PDF.
- Use Bun for scripts and tools, never npm or npx. Version pins, hook entries and config paths must point to files that exist in the repo.
