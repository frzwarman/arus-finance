# Progress

- [x] **M1 — Foundations.** Vite + React 19 + TS strict, Tailwind v4 tokens
      (light/dark), vendored UI primitives, TanStack Router/Query, money/date/CSV
      helpers, Supabase client (anon key only).
- [x] **M2 — Data layer.** Migrations: schema → RLS + column grants → RPCs →
      aggregate guards. Derived balances view, single-row transfers, audit
      trail, generated DB types.
- [x] **M3 — Access control.** Allowlist bootstrap, Google sign-in, personal +
      shared workspaces, owner/editor/viewer, hashed single-use invitations,
      last-owner protection, access gate in one place (`Gate()` in
      `src/app/router.tsx`).
- [x] **M4 — Features.** Dashboard, accounts, transactions (CRUD, filters,
      search, sort, pagination, idempotent submit), categories, monthly budgets
      with copy-forward, reports + CSV export, settings.
- [x] **M5 — Hardening.** Unit + component tests, database authorization tests,
      Playwright happy path, demo seed, README (setup, OAuth, bootstrap, deploy,
      free-tier limits, backup/restore).
- [x] **M6 — Interface pass.** Glass surfaces with an opaque fallback, ambient
      background, light/dark, motion route + list transitions (honouring
      `prefers-reduced-motion`), tagline, first-run onboarding, profile
      pictures, and route-level smoke tests that mount every screen.

## Verified on the last pass

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | pass |
| Lint | `npm run lint` | pass (0 errors, 12 warnings) |
| Unit + component + route smoke | `npm run test:unit` | 74 pass |
| Database authorization | `npm run test:rls` | 68 pass |
| Production build | `npm run build` | pass |
| Dialog stacking (real Chromium) | `npx playwright test dialog-stacking` | 4 pass |
| SPA deep links under Workers | `wrangler dev` + direct nav/refresh in Chromium | pass |

## Not verified here

- Playwright E2E happy path — skips without a local Supabase stack; never run
  against a hosted project. `e2e/dialog-stacking.spec.ts` is the exception: it
  only needs the stylesheet, so it runs anywhere.
- Hosted Google OAuth and a real Cloudflare deployment — no cloud credentials
  were used, so production sign-in and persistence are untested. The Workers
  Static Assets config in `wrangler.jsonc` was validated with
  `wrangler deploy --dry-run` and exercised with `wrangler dev` against `dist`,
  not by an actual deploy.
- Browser layout inspection at 360px and desktop widths. Dialog geometry is
  now asserted in Chromium at 390px and 1280px, but the glass blur, the ambient
  wash and every other screen were still only compiled, never looked at.
- Picking a profile photo: `fileToAvatarDataUrl` needs a real canvas, so only
  its crop maths is covered by a test.

## If picking this up again

- The build is one 1.8 MB chunk (~516 kB gzipped). Recharts and Motion are most
  of it; lazy-load the charts first if first paint matters.
- Adding a feature means a migration, its policies **and** a test in
  `tests/db/` — the UI is not where access is decided.
- Custom classes go in `@layer components`, never `@layer utilities`: a custom
  class in the utilities layer is emitted after Tailwind's own and silently
  beats it (this is what hid every dialog). `.pb-safe` is the one exception and
  says why in a comment.
