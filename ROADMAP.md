# Splitlume roadmap

> Planning baseline: 2026-12-04. Splitlume is the new identity for the existing project. No milestone is complete until its acceptance criteria and exact-head checks pass.

## Product direction

Split expenses. Keep life simple. Build an original, local-first, privacy-conscious expense tracker for friends, roommates, families and trips. No required account server, paid API, ads, or arbitrary daily expense cap. Prefer free/open-source dependencies and static hosting; optional paid services must never be necessary for core use. Preserve the legacy implementation until a tested migration/export path exists.

## Architecture decision

- Web: React, TypeScript and Vite, responsive installable PWA with static assets and offline app shell. Mobile: retain React Native/Expo, sharing domain types, pure calculation engine, validation and design tokens.
- Storage boundary: asynchronous repository interface, versioned IndexedDB for web and SQLite for native; transactional writes, migrations, schema validation, and unique operation IDs. Never use localStorage for secrets or financial records.
- Vault: local profile ID and display name; explicit passphrase-based lock/unlock, authenticated encryption using vetted platform crypto (AES-GCM with unique nonces, versioned KDF parameters and random salt; calibrated PBKDF2 or audited Argon2id). Keep decrypted keys in memory while unlocked; native keys protected by platform keystore via SecureStore, optional biometric access. No plaintext passwords, passphrase logs, key exports or homegrown cryptography. Document browser XSS, device compromise and storage eviction limits. Local profile is not remotely authenticated identity.
- Privacy: no required Supabase connection, telemetry, tracking, third-party runtime fonts or remote expense storage. Request persistent browser storage where available; expose quota errors, explicit deletion and backup reminders. CSP, dependency reviews and safe rendering are required. Encryption does not protect an unlocked compromised origin.
- Collaboration: no silent cloud sync. Start with participant IDs and explicit encrypted group snapshots, then authenticated operation bundles with deduplication, conflict handling and explicit trust/recipient checks. A file/link handoff does not imply a shared live account. Optional peer-to-peer sync needs a separate design covering identity, key distribution, revocation, offline conflicts and signaling/relay costs. Never promise automatic cross-device access before validated.
- Ledger: integer minor units, currency-specific precision, exact allocations, balanced journal, settlement inclusion, atomic edits and reversible history. Keep conversion rates explicit and local/manual by default.
- Deployment: target https://splitlume.heyaniket.com via Cloudflare Pages static deployment. Custom DNS/TLS and deployment permissions must be verified; no production deployment before checks and smoke tests.
- Legacy migration: document existing schema and defects, preserve source and user exports, validate imported records, reconcile totals, report rejected records, and never delete the old database or credentials without explicit migration verification.

## Brand and design

Name: **Splitlume**. Meaning: split + light/clarity. Preliminary public name search found no obvious exact app match; trademark clearance remains a release check. Repository slug: splitlume (rename verified). Tagline: Split expenses. Keep life simple.

Use a minimal geometric split mark, wordmark, favicon, PWA icons and native icon variants; use original artwork. Forest #173F35, mint #B5E4C5, ivory #FAFAF9, ink #111816; semantic tokens with tested contrast. Prefer system typography or self-hosted licensed Manrope. System light/dark default with accessible optional override, persisted preferences, reduced motion, visible focus, text scaling, keyboard navigation. Desktop sidebar and mobile bottom navigation: Overview, Groups, Activity, Settings; primary add-expense action. Avoid unnecessary chrome and animation.

## Feature inventory

| Area | Capability | Current status | Target |
| --- | --- | --- | --- |
| Account | Local profile, encrypted vault unlock and lock | Local web profile, lock/unlock implemented; legacy native authentication remains | P0 |
| Account | Profile editing, local reset, recovery from backup, data deletion | Web implemented; native pending | P0/P1 |
| Account | User-controlled encrypted cross-device data transfer | Not implemented | P1/P3 |
| Groups | Create and view multiple groups | Code present | P0 validation |
| Groups | Portable group invitations and participant identity | Not implemented | P1/P3 |
| Groups | Add/remove members, safe exits, member placeholders | Web participant management; invitations and safe exit pending | P1 |
| Groups | Rename, archive, delete, configure groups | Web rename, archive/restore and settled-only deletion with durable undo; additional settings pending | P1 |
| Friends | One-to-one expenses, friend balance and activity | Web local friend ledgers with rename, archive/restore, settlement and durable undo; cross-group identity mapping pending | P1 |
| Expenses | Create expense, choose date/participants, view detail | Code present | P0 validation |
| Expenses | Multiple payers | Code present | P0 validation |
| Expenses | Equal splits | Web equal splits reconcile exact minor units | P0 |
| Expenses | Exact custom amount splits | Code present | P0 validation |
| Expenses | Percentages, shares, adjustment splits | Web percentages, weighted whole-number shares and nonnegative extra adjustments | P1 |
| Expenses | Refunds / reimbursement allocations | Not implemented | P1 |
| Expenses | Edit and delete in live UI | Web edit/delete and undo; legacy native incomplete | P0 |
| Expenses | Undo / restore deletion | Encrypted web undo snapshots | P0 |
| Expenses | Categories and notes | Partial (category database field) | P2 |
| Expenses | Comments, activity history, audit trail | Not implemented | P2 |
| Expenses | Search, sort, filters | Not implemented | P2 |
| Expenses | Recurring expenses and scheduled reminders | Not implemented | P2 |
| Expenses | Unlimited daily entries | No application cap found | Preserve |
| Balances | Group balances and debt simplification | Web ledger includes recorded settlements | P0 |
| Balances | Record external settlement, partial settlement and history | Web settlement recording and history; legacy native incomplete | P0 |
| Balances | Toggle debt simplification for a group | Web direct and simplified modes with encrypted persistence | P1 |
| Balances | Global amount owed and owing | Web per-currency dashboard | P1 |
| Currencies | Per-expense currencies / currency metadata | Not implemented | P2 |
| Currencies | FX conversion, rate provenance, historical rates | Not implemented | P2 |
| Currencies | Currency-aware settlements and reporting | Not implemented | P2 |
| Collaboration | Local reminders; optional consented remote notifications | Not implemented | P2/P4 |
| Collaboration | Share balance summaries and exports | Not implemented | P2 |
| Reports | Spending totals, charts, trends, budgets | Not implemented | P2/P3 |
| Data | Encrypted backup/restore, versioned JSON and CSV export | Web encrypted backup/restore and JSON/CSV exports; native pending | P0/P2 |
| Receipts | Attach receipt images | Not implemented | P3 |
| Receipts | Scan receipts and correct detected items | Not implemented | P3 |
| Receipts | Item-level assignment; tax, tip, discounts | Not implemented | P3 |
| Personalization | Saved default split proportions | Not implemented | P3 |
| Offline | Offline expense capture, queue and conflict-safe sync | Not implemented | P3 |
| Platforms | Responsive installable web app and native clients | Partial (legacy Expo setup) | P0/P4 |
| Platforms | Light/dark/system theme setting | Code present | Maintain, regression-test |
| Platforms | Localization and accessibility | Not implemented | P4 |
| Integrations | External payment handoffs and verification | Not implemented | P4 |
| Integrations | Consented card/bank transaction import | Not implemented | P4 |
| Quality | Automated CI, executable unit/integration tests, release gates | Partial (documentation, shared ledger, vault and local data CI; full app runtime checks pending) | P0 |

The inventory covers the core, collaboration, convenience, and advanced feature families. Specific provider integrations may be geographically restricted, require compliance reviews, or depend on external APIs and pricing; they are **not** launch prerequisites for the free expense tracker.

## P0 — Foundation and local-first web MVP (blocker)

Tracker: #13. Deliver small PRs in this order:
- M0: brand documentation and original SVG logo; rename package/display identity; GitHub repository rename is complete; preserve existing native identifiers until migration compatibility is assessed. Add CI for new workspace and progressively enforce all checks.
- M1: shared pure ledger and deterministic splits, exact rounding, multiple payers, recorded full/partial settlements, edits/deletes and undo. Add real unit/property-style regression tests for conservation, duplicate IDs and malformed input.
- M2: encrypted local vault, profile creation, lock/unlock, auto-lock, recovery guidance, IndexedDB migrations and atomic transactions. Native adapter contract and prototype; no network auth needed. Encrypted backup/restore with version validation, wrong-password/tamper rejection, transactional import and explicit overwrite confirmation. CSV export warns about plaintext.
- M3: responsive web shell and core flows: dashboard, groups, participants, expenses, detail, edit/delete, settle, settings, system theme, offline shell. Replace legacy placeholder flows in new implementation; retain legacy code until verified migration.
- M4: deployment readiness: static build, preview, CSP/security headers, HTTPS, custom domain, rollback and post-deploy smoke checks. No analytics by default.

Acceptance: clean install, lint, typecheck, unit tests, dependency/security audit and production build pass; Playwright tests cover create profile, lock, reload persistence, add/edit/delete expense, partial/full settlement, offline reload and backup restore. No financial records or credentials transmitted during ordinary use. Verify keyboard and screen-reader basics, WCAG 2.2 AA contrast, mobile 320/375/390px, tablet 768px, desktop 1440px, no horizontal overflow. Production deployment only after exact-head checks pass and DNS/TLS is verified.

## P1 — Complete core collaboration

Tracker: #14. Local participants, friends and one-to-one balances; group rename/archive/delete and safe member departure; multiple payers, exact/equal/percent/share/adjustment splits, refunds, simplification toggle, global balances. Portable encrypted group invitations/snapshots and explicit import previews with participant mapping. No centralized login required.

Acceptance: independent browser profiles exchange a group snapshot, see identical ledger totals after import, and reject duplicates, malformed data and unauthorized replacement; all split modes conserve minor units.

## P2 — Daily-use productivity

Tracker: #15. Categories, notes, search, filters, sorting, activity, comments, audit history; recurring expenses with idempotent generation and timezone handling; local reminders with permission and platform limitations; per-currency balances and manual/imported FX rates with date/source; CSV and versioned JSON data portability, summaries, saved quick-add preferences.

Acceptance: repeated launches never duplicate recurring charges, rates and currency units remain explicit, exports reconcile to ledger, reminders require consent, no mandatory external services.

## P3 — Advanced receipts, analytics and collaboration

Tracker: #16. Local receipt attachments with limits and cleanup, optional on-device OCR and manual correction, itemization/tax/tip/discount allocation, spending charts/budgets, saved splits. Authenticated encrypted operation exchange with deterministic conflict rules, tamper detection, replay prevention, and explicit sync status. Optional peer-to-peer transport only after threat model and cost review.

Acceptance: exact receipt reconciliation, bounded attachment storage, no unintended upload, duplicate or conflicting operations handled predictably, no loss after offline/reconnect tests.

## P4 — Native parity, integrations and release

Tracker: #17. Native encrypted SQLite adapter and SecureStore key protection, device-local unlock, migration/backup interoperability, Android/iOS parity, localization, accessibility, optional UPI/payment handoffs and consent-based regional import. External transfer never marked paid without explicit recording or verified confirmation; no mandatory paid banking integration.

Acceptance: native build and device smoke tests, platform-specific security and accessibility tests, web/mobile backup round trip, documented app store fees/constraints, verified deployment and rollback.

## CI/CD and merge policy

- Pull requests: reproducible npm ci, lint, typecheck, unit/integration tests, coverage for shared ledger/security critical code, dependency audit and secret scanning, production build, Playwright Chromium plus Firefox/WebKit for release, accessibility automated checks and manual keyboard/screen reader testing. Add native build and device smoke gates as native workspace becomes supported. Do not use placeholder assertions or suppress failures.
- Performance: target initial web JS <= 200 KiB gzip excluding optional lazy-loaded OCR; Lighthouse mobile performance >= 90 and accessibility >= 95 on controlled CI runs, investigate regressions; field CWV targets LCP <= 2.5s, INP <= 200ms, CLS <= 0.1 when measurable. Test large ledger (10,000 expenses), storage failures and low-memory scenarios.
- Security: dependency review, npm audit high/critical blocking or documented reviewed exception, secret scanning, CSP validation, malformed import and XSS tests, vault lock/tamper tests, no plaintext sensitive persistence. Minimize permissions; pin Actions to reviewed revisions before production deployment.
- Deployment: preview only for PRs; production deployment from protected main following passing checks; least-privilege Cloudflare token stored as GitHub secret if using Actions, or gated Pages integration. Verify exact revision, HTTPS, offline asset cache update and rollback. Never put credentials into client bundle.
- Merge only after all applicable checks are green for the exact current PR head, reviewed diffs and acceptance evidence. No bypass when checks are missing or queued. Record manual validation limitations; do not mark unfinished capabilities done.
- Keep competitor branding out of tracked files, issue/PR text and new commit messages. Preserve historical commits unless separately authorized to rewrite history.

## Next increment

The shared single-currency ledger package now has deterministic splits, multiple payers, settlement-inclusive balances, greedy simplification, snapshot edit/delete helpers and dedicated CI. This is an isolated foundation; the legacy app is not wired to it. The encrypted vault foundation adds Web Crypto encryption, passphrase unlock, atomic IndexedDB compare-and-swap and authenticated backup/restore. The local-data package integrates versioned profiles, groups and validated single-currency ledgers with the encrypted vault, bounded durable undo and idle locking. Browser CI exercises IndexedDB reload, stale writes and backup restore. The initial responsive web shell integrates local onboarding, lock/unlock, group creation, balance summaries, activity, backup download and undo. The first React/Vite increment introduces reusable React branding, navigation and application chrome, with native form workflows isolated in a React-owned host. Vite creates a lightweight entry and a lazy authenticated React shell; the TypeScript compiler emits separate test-only modules. Both production chunks are covered by the offline integrity manifest. The web app now includes participant creation and safe removal, INR expense creation/edit/delete with equal or exact splits and multiple payers, individual balances, settlement recording and suggested repayments. Web settings and onboarding now offer encrypted backup recovery, explicit overwrite confirmation, plaintext JSON/CSV export, profile rename, authenticated local deletion and optional persistent browser storage. The web build now generates an install manifest, PNG icons and a content-addressed static service-worker cache. Offline reload, unlock and settlement are covered by Chromium integration tests; updates wait until previous tabs close. Cloudflare Pages security header configuration is included. Release hardening adds per-asset SHA-256 integrity, a compressed JavaScript budget, static artifact allowlist, local browser tests with Pages security headers, and failed/successful service-worker update lifecycle tests. Accessibility increment adds keyboard focus transitions, contextual action names, busy state, stronger control borders, reduced-motion rules and browser keyboard regression checks. Cross-browser CI adds independent Chromium, Firefox and WebKit smoke tests for profile onboarding, expenses, responsive themes, offline reload, settlements and persistence. Automated quality CI adds axe WCAG A/AA checks across eight application states in both themes and Lighthouse mobile/desktop cold-navigation thresholds of 90 performance and 95 accessibility. Browser and audit tools are now declared as exact development dependencies with an npm-generated integrity-pinned lockfile; all web CI jobs use npm ci. The Overview and Activity views now use reusable React panels and exact monetary display selectors, with semantic activity lists and tests for currency separation, escaped user text, empty states, settlements and offline browser behavior. Group creation, participant management, expense creation and editing, equal/custom splits, repayments and entry deletion now use React forms with reusable fields and repository action callbacks. Exact minor-unit parsing and participant safeguards have dedicated tests. All authenticated screens now use React, including profile rename, undo, encrypted backup and restore, plaintext export, offline status, persistent storage and authenticated deletion. Group and settings forms share accessible field primitives. Authentication now uses a native cold-start screen and switches to React after the first authentication attempt; warm lock, failed unlock and recovery share React controls and the same action handlers. Both renderers share recovery copy and passphrase constraints. Shared brand, message and field components and CSS control, spacing and focus tokens provide a consistent design foundation. Cross-browser tests cover cold and warm authentication, focus, cleared secrets and offline unlock. CI now uses verified commit-pinned Node 24-based GitHub Actions, Ubuntu 24.04 runners, package-specific npm download caching, nonpersistent checkout credentials and superseded PR cancellation. The web job compares two clean production builds by file path, byte count and SHA-256 digest. Release preparation adds canonical Pages root precaching, local canonical redirect coverage, revision-bound SHA-256 manifests, tested CI artifacts and an HTTPS preview smoke checker for public assets and security headers. The release guide documents isolated preview upload, manual accessibility/device evidence, exact-revision deployment approval and rollback. A read-only manual preview verification workflow now requires successful exact-revision main CI and validates the downloaded artifact, hosted bytes, canonical navigation, offline cache integrity, encrypted backup/recovery and settlement persistence in disposable Chromium. The same browser validator runs locally in the existing Chromium gate. Actual Pages preview deployment, hosted verification and manual device/accessibility and rollback evidence remain P0 release blockers. While external deployment access is unavailable, P1 group lifecycle work adds group renaming and deletion of fully settled groups with explicit confirmation and encrypted durable undo. Repository-level validation prevents deletion with any outstanding participant balance. Cross-browser tests cover renaming, blocked deletion, offline deletion and restoration after reload. Group archiving separates active and archived groups, keeps archived expenses and outstanding balances in dashboard, activity and exports, and requires restoration before group edits or settlement. Legacy snapshots without archive metadata remain readable; encrypted backups and undo preserve archive status. Older strict readers cannot open snapshots containing the new archive flag, including in undo history, so rollback to a pre-archive build is not data-compatible after archiving. Percentage and weighted-share splitting now use integer basis points and positive whole-number weights with BigInt largest-remainder allocation. All amounts reconcile exactly and ties use stable participant IDs. The existing stored allocation format is unchanged; editing opens the recorded exact amounts rather than reconstructing percentages or weights. Adjustment splitting assigns nonnegative participant extras first and distributes the remainder equally, with deterministic minor-unit rounding. Invalid or excessive extras are rejected before persistence. Stored allocations remain exact amounts with no schema changes. Negative adjustments and discounts are not supported by this mode. Group-level repayment preferences now default to simplified net-balance suggestions and can switch to direct bilateral netting. Multiple-payer expenses are matched deterministically within each expense; direct mode retains circular obligations and applies recorded settlements to their pair, including overpayment reversals. Neither mode changes net balances or entries. Direct mode blocks deletion while any bilateral obligations remain; simplifying can net a zero-balance cycle. The optional directRepayments flag is validated and stored in encrypted snapshots, backups and undo; older strict readers reject data containing this flag, even in undo history. CSV remains a financial allocation export; JSON and encrypted backups preserve the preference. Local web friends now use a dedicated two-person INR ledger, with local-only identity, a separate active/archived list, per-friend balance, and the existing expense, settlement, rename, archive, settled-only deletion and undo flows. Names must be distinct across friend ledgers (case-insensitive, NFC-normalized); ordinary group participants remain separate identities and are not automatically linked by name. Dashboard totals, activity, JSON/CSV exports and encrypted backup include each ledger exactly once. The JSON snapshot retains the optional friend flag; CSV remains an allocation export. Legacy snapshots remain readable, but older strict readers reject snapshots containing the flag, including undo history, so a pre-friend release is not data-compatible after friend creation. Next P1 increment: safe member departure and portable group snapshots; continue to require P0 release gates before production publication.
