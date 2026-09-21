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

## Not verified here

- Playwright E2E — skips without a local Supabase stack; never run against a
  hosted project.
- Hosted Google OAuth and a real Cloudflare Pages deployment — no cloud
  credentials were used, so production sign-in and persistence are untested.
- Browser layout inspection at 360px and desktop widths; the glass effects and
  the ambient background were never seen rendered, only compiled.
- Picking a profile photo: `fileToAvatarDataUrl` needs a real canvas, so only
  its crop maths is covered by a test.

## If picking this up again

- The build is one 1.8 MB chunk (~516 kB gzipped). Recharts and Motion are most
  of it; lazy-load the charts first if first paint matters.
- Adding a feature means a migration, its policies **and** a test in
  `tests/db/` — the UI is not where access is decided.
