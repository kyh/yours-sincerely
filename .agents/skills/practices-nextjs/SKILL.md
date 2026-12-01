---
name: practices-nextjs
description: How this repo does Next.js and the public docs each convention follows (typed routes, headers, JSON-LD and content negotiation). Use before changing routes, next.config.ts, the proxy, headers or the Markdown surfaces in apps/web, so the change follows the current upstream guide.
---

# Next.js practices

How this repo does it, and the public guide each choice follows. Each row is a convention, where it lives, and the upstream page that documents it.

- **Read the linked page before you build.** The link is the source of truth, not the row. If upstream has moved on, follow upstream and update the row.
- **Change the row with the code.** Adopting, dropping or changing a convention changes its row in the same commit.
- **No row without a link.** Where upstream is silent, the row says what the choice rests on instead.

| Practice                                                                                                                                                                                     | Where                                                                              | Upstream                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page, layout and route props use the generated globals (`PageProps<"/route">`, `LayoutProps<"/route">`, `RouteContext<"/route">`); `next typegen` writes them before `tsc` runs.             | `apps/web/src/app/**`, `apps/web` `typecheck` script                               | [next CLI: typegen](https://nextjs.org/docs/app/api-reference/cli/next)                                                                                           |
| Baseline security headers go on every path from `headers()`; the smoke test asserts them on a served page.                                                                                   | `apps/web/next.config.ts`, `scripts/smoke.test.ts`                                 | [next.config.js: headers](https://nextjs.org/docs/app/api-reference/config/next-config-js/headers)                                                                |
| The CSP is `frame-ancestors 'none'` only. A `script-src` policy needs a nonce minted per request by a proxy that runs on every page view; the proxy here runs only for Markdown negotiation. | `apps/web/next.config.ts`                                                          | [Content Security Policy](https://nextjs.org/docs/app/guides/content-security-policy)                                                                             |
| JSON-LD is a native inline `<script>` with `<` escaped to `\u003c`.                                                                                                                          | `apps/web/src/components/json-ld.tsx`, `apps/web/src/lib/agent/structured-data.ts` | [Guides: JSON-LD](https://nextjs.org/docs/app/guides/json-ld)                                                                                                     |
| Markdown is negotiated from `Accept` by quality value, HTML being the fallback when nothing this site produces is acceptable; negotiated answers carry `Vary: Accept`.                       | `apps/web/src/proxy.ts`, `apps/web/src/lib/agent/accept.ts`                        | RFC 9110 [§12.5.1 Accept](https://www.rfc-editor.org/rfc/rfc9110.html#section-12.5.1), [§12.5.5 Vary](https://www.rfc-editor.org/rfc/rfc9110.html#section-12.5.5) |
