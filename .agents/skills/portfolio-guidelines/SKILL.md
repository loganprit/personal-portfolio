---
name: portfolio-guidelines
description: Use for personal portfolio frontend, content, and review work in this TanStack Start repository.
---

# Portfolio Guidelines

Use this skill when changing or reviewing the personal portfolio. Keep changes
small, polished, and consistent with the existing TanStack Start, TypeScript,
Tailwind, and theme patterns.

## Review The Context

Before editing or reviewing, inspect the files relevant to the change:

- `AGENTS.md` for project rules, architecture notes, and gotchas
- `package.json` for supported commands
- `src/routes/` for file routes, the document shell (`__root.tsx`), and API
  handlers
- `src/components/` for reusable UI and theme components
- `src/data/` for portfolio content
- `src/styles/globals.css` for global styles
- `src/lib/theme-script.ts` before touching theme boot behavior

## TanStack Start And TypeScript

- Use the TanStack Router file-route conventions already present in
  `src/routes/`.
- Keep React components as typed function components.
- Preserve TypeScript strictness; avoid `any` unless the surrounding code already
  requires it and the reason is explicit.
- Keep content models in `src/data/types.ts` aligned with the data files that
  consume them.

## Styling And UI

- Follow `DESIGN.md` for the visual language (square manual surfaces, cobalt as
  the only accent, overlap before shadow) and the existing theme-aware Tailwind
  utilities for spacing and color.
- Keep component files focused and avoid unrelated refactors.
- Use existing shared components before adding new ones.
- Make compact UI text fit on mobile and desktop; avoid overlapping controls,
  clipped content, or layout shifts.
- Use `lucide-react` icons when adding common action icons.

## Theme And Rendering Safety

- Treat `src/lib/theme-script.ts`, `src/components/theme/ThemeProvider.tsx`, and
  `src/routes/__root.tsx` as sensitive theme boot code.
- Do not remove the pre-hydration theme scripts or `suppressHydrationWarning`
  without replacing the no-FOUC behavior.
- Test theme changes with a hard refresh in light, dark, and system modes.
- Preserve the viewport height handling for mobile and iPad layouts.

## Content And Accessibility

- Keep portfolio content centralized in `src/data/` unless the surrounding route
  already owns the content.
- Verify external links, resume behavior, dates, titles, and company names when
  content changes.
- Preserve semantic headings, readable link text, keyboard-reachable controls,
  and visible focus states.
- Use image alt text that describes the image's purpose in context.

## Verification

Before completion, use the local `verify` skill. For UI changes, also perform a
manual visual pass at mobile and desktop widths. For theme changes, hard refresh
before and after toggling themes to check for flashes or hydration issues.
