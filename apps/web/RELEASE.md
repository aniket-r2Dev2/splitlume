# Release gates

Run npm ci, npm run lint, npm run typecheck, npm run build, and node --test test/*.test.mjs from apps/web. The CI browser suite runs against a local static server that applies the checked-in Pages headers. This is not proof that a live Cloudflare deployment applies the same headers.

The offline worker uses SHA-256 integrity for every precached asset and rejects mixed releases. New workers wait until existing controlled tabs close. Financial records remain in encrypted IndexedDB, not Cache Storage. Keep independent encrypted backups. A failed installation must leave the active release usable.

The release build enforces a 200 KiB compressed JS budget. The web CI jobs install exact development dependencies using npm ci --ignore-scripts, including Playwright, axe-core and Lighthouse. Browser binaries are installed separately using the locked Playwright CLI. Update the manifest and npm-generated lockfile together; review dependency changes and run all nine checks. Lighthouse cold-navigation tests and automated accessibility audits are not substitutes for real-user performance or manual accessibility validation.

Cloudflare Pages configuration: repository root as build context; build command cd apps/web && npm ci && npm run build; output directory apps/web/dist. Require successful exact-revision CI before production publication. Verify the production domain, TLS, response headers, offline access, update and rollback on a preview first. No secrets belong in the static bundle. DNS, deployment permissions, cross-browser device testing, full accessibility audit, Lighthouse and React/Vite migration remain release gates.
