---
name: practices-ui
description: How this repo does UI and the public docs each convention follows (Tailwind, shadcn and motion). Use before adding or changing shared components, components.json or the global styles in packages/ui, so the change follows the current upstream guide.
---

# UI practices

How this repo does it, and the public guide each choice follows. Each row is a convention, where it lives, and the upstream page that documents it.

- **Read the linked page before you build.** The link is the source of truth, not the row. If upstream has moved on, follow upstream and update the row.
- **Change the row with the code.** Adopting, dropping or changing a convention changes its row in the same commit.
- **No row without a link.** Where upstream is silent, the row says what the choice rests on instead.

| Practice                                                                                                                                                                                                                  | Where                                                                                     | Upstream                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Components live in one shared package in the shadcn monorepo layout (`src/components`, `src/hooks`, `src/lib`, `src/styles`), added with the shadcn CLI.                                                                  | `packages/ui`                                                                             | [shadcn: monorepo](https://ui.shadcn.com/docs/monorepo)                                                                                |
| `components.json` aliases are import paths that resolve: each one has a folder and a `package.json` export. Components import `cn` from the `cn` package; `lib/utils.ts` re-exports it, and `aliases.utils` points there. | `packages/ui/components.json`, `packages/ui/package.json`, `packages/ui/src/lib/utils.ts` | [shadcn: manual installation](https://ui.shadcn.com/docs/installation/manual), [shadcn: monorepo](https://ui.shadcn.com/docs/monorepo) |
| Dark mode is class-driven: `@custom-variant dark (&:where(.dark, .dark *))`.                                                                                                                                              | `packages/ui/src/styles/globals.css`                                                      | [Tailwind: dark mode](https://tailwindcss.com/docs/dark-mode)                                                                          |
| Reduced motion is honoured by one global `prefers-reduced-motion` rule that collapses durations rather than removing animations, so end events still fire.                                                                | `apps/web/src/app/styles/globals.css`                                                     | [MDN: prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion)       |
