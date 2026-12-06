# Design

Read this before adding a section or redesigning visuals. `src/styles/globals.css`
is the source of truth for values; this file holds the intent the CSS can't state.

## Type and layout

- Space Grotesk for display and body. Courier Prime for navigation, the
  experience toggle, and metadata. `--font-geist-sans` and `--font-geist-mono`
  are legacy variable names for those two faces.
- A fixed horizontal header (`.manual-spine`, a legacy class name), a square
  hero sheet, and content centered at 1160px. Section headings share one scale.

## Colour

- Cobalt means inspection: action, active route, timeline emphasis. It is the
  manual's only accent.
- The portrait sits on a `#063787` cobalt plate. Its red shirt is photographic,
  not a UI accent. Keep its natural colour; never make it monochrome or replace
  it with stock imagery.

## Depth and shape

- Overlap before shadow. Add only the small shadow that makes a real layer
  readable; no large card shadows.
- No rounded "calling card", floating cards, pill navigation, glass, gradient
  blobs, or dashboard chrome.
- Shared components (`ExperienceTabs`, `TechBadge`, `ThemeToggle`) still use the
  rounded Tailwind utilities and `@theme` tokens of the earlier design. The
  manual squares them with scoped overrides under `.manual-*` instead of
  rewriting them, so that boundary is intentional, not a licence to round the
  manual.

## Every addition

Any new surface, text role, rule, or action needs a deliberate light and dark
counterpart, reduced-motion support, and keyboard access.

## Narrow screens

Never hide the route strip, the timeline, the contact path, the theme control,
or source-backed details.
