# Release gates

Run npm ci, npm run lint, npm run typecheck, npm run build, and node --test test/*.test.mjs from apps/web. The CI browser suite runs against a local static server that applies the checked-in Pages headers and negotiated gzip for compressible assets. The production host must be independently verified. Offline preparation starts after initial screen rendering and page load, with bounded idle scheduling; every release asset is still integrity-verified before activation. This is not proof that a live Cloudflare deployment applies the same headers.

The offline worker uses SHA-256 integrity for every precached asset and rejects mixed releases. New workers wait until existing controlled tabs close. Financial records remain in encrypted IndexedDB, not Cache Storage. Keep independent encrypted backups. A failed installation must leave the active release usable.

Vite bundles the existing financial workflows into the initial entry and loads the React application shell on authentication. Both entry and lazy chunks are integrity-checked and precached for offline use. TypeScript test modules are emitted outside dist. The static asset integrity manifest is generated after bundling; the release build enforces a 200 KiB compressed JS budget. The web CI jobs install exact development dependencies using npm ci --ignore-scripts, including Playwright, axe-core and Lighthouse. Browser binaries are installed separately using the locked Playwright CLI. Update the manifest and npm-generated lockfile together; review dependency changes and run all nine checks. Lighthouse cold-navigation tests and automated accessibility audits are not substitutes for real-user performance or manual accessibility validation.

CI pins the action commits and Ubuntu 24.04 runner image family, retains Node 22 for application builds, caches npm downloads by lockfile and always runs npm ci --ignore-scripts. The web job runs node scripts/reproducible.mjs after the initial build and tests to verify a clean rebuild has identical file paths, sizes and SHA-256 hashes. This proves reproducibility within one CI environment, not across different operating systems or future Node patch versions.


## Preview and release procedure

Use a Cloudflare Pages Direct Upload project for deploying the already tested static bytes. Do not enable automatic production builds from Git pushes. If the project already uses Git integration, review its configuration and disable automatic deployment before proceeding; Direct Upload and Git integration have different project constraints. The project name and account must be confirmed before uploading anything.

1. Select the exact merged main commit with all five workflows and all nine checks successful. In the Web application run, download the splitlume-web artifact with that revision and run attempt in its name. Artifacts are retained for 30 days. A PR artifact is a candidate only; never use it for production. The manifest revision is the actual tested checkout SHA (a synthetic merge commit for PR events).
2. Extract the archive so dist/ and release-manifest.json are siblings. From that directory, use the repository's scripts/release-manifest.mjs at the same revision to run verify with the expected 40-character SHA. Verify the file allowlist, complete contents and hashes before deployment. Do not rebuild the downloaded artifact.
3. Upload only dist/ to an isolated Pages preview deployment, not the manifest or source tree. Use the Cloudflare dashboard Direct Upload preview option or an independently verified Wrangler installation. Confirm the target branch is not the production branch. No deploy command runs automatically from CI.
4. From the trusted checkout of the same revision, run node apps/web/scripts/preview-smoke.mjs https://YOUR-PREVIEW.pages.dev/ /path/to/release-manifest.json. This checks HTTPS, canonical root routing, all public file hashes, response security headers and worker HTTP cache policy. A preview must serve exactly the uploaded bytes.
5. Complete the manual checklist below using disposable test profiles, never real financial data. Record device, OS, browser, build SHA, preview URL, result and any defects. Do not mark unperformed items as passed.
6. Only after all checks and manual review pass, upload the same verified dist/ to the production deployment. Attach splitlume.heyaniket.com and verify DNS/TLS, then run the same smoke script against the live origin. Do not upload until the production release is explicitly approved.
7. Record the successful deployment ID, revision and artifact manifest. Retain the previous known-good production artifact independently of the CI retention period. For a failed production release, use the Pages production rollback control to select that earlier successful production deployment; preview deployments cannot be rollback targets. Re-run the smoke check against the earlier manifest. Close all controlled tabs and verify that the service worker updates to the restored release and that the vault unlocks with existing data. Static rollback is not a data rollback; make encrypted backups and do not clear real user storage.

Cloudflare reference: [Serving Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/), [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/), [Rollbacks](https://developers.cloudflare.com/pages/configuration/rollbacks/).

## Manual accessibility and device checklist (pending)

- iPhone Safari and installed home-screen app: onboarding, lock/unlock, touch targets, rotation, airplane-mode reload, expense and settlement persistence, encrypted backup download/restore, and app update after closing tabs.
- Android Chrome and installed PWA: same workflows, file picker, downloads, and offline launch.
- Desktop Safari, Firefox and Chrome: keyboard-only navigation, visible focus, skip link, error focus, modal confirmations, screen-reader names and announcements, light/dark themes, browser zoom to 200%, narrow viewport at 320 CSS pixels and reduced motion.
- VoiceOver and TalkBack: meaningful headings, field labels, reading order, split controls, validation messages and status announcements.
- Preview update and rollback with a disposable profile: test failed update retains the active release, successful update waits for old tabs, and restored release preserves data. Confirm downloaded encrypted backups are independently recoverable.

Actual hardware, assistive technology, live Pages headers, TLS, deployment and rollback remain unverified until recorded against a real preview. The local server models canonical Pages routing and headers; it is not Cloudflare itself.
