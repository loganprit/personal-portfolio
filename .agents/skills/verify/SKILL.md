---
name: verify
description: Run the personal portfolio verification suite before claiming source or content changes are complete.
---

# Verify

Run the personal portfolio verification suite. Every applicable automated check
should pass before the work is treated as complete.

For manual browser checks, reuse a running dev server only after confirming it
serves this worktree; otherwise start `bun dev --host 0.0.0.0`, as `AGENTS.md`
describes.

## Automated Checks

Run the full suite, which checks formatting, lint, and types, runs the tests and
the production build, and enforces the performance budget:

```bash
bun run check
```

## Manual Checks

Perform the checks that match the files changed:

- Homepage `/`: content renders, section navigation works, and no obvious layout
  regressions appear.
- Theme toggle: light, dark, and system modes apply correctly without a flash of
  unstyled content on hard refresh.
- Resume: when resume behavior changed, `/resume.pdf` still serves the PDF and
  `/api/resume` still redirects to it.
- Responsive layout: mobile and desktop widths remain readable, controls do not
  overlap, and content is not clipped.
- Data/content changes: visible portfolio copy, dates, titles, links, and social
  links match the updated source data.

Report automated results clearly. If any automated check fails, show the
relevant failure output and do not claim the work is complete. If manual checks
could not be completed, say exactly which checks remain and why.
