# Phase 1 local verification — 2026-11-28

This records a first working increment, not completion of the full 3D proposal or a production release. Work was performed directly, without team-role delegation, as requested.

## Executed

- All 30 Node tests passed. Pinned model SHA-256, self-contained/rigged GLB budgets, invalid files, external URI rejection, unsupported decoder rejection, excessive geometry/texture rejection, measurements and conservative occlusion tests are in `tests/fitting-room.test.mjs`. Existing 2D/photo/layout tests retained.
- Production webpack build and TypeScript/Prettier checks passed. Static routes remain `/` and `/_not-found`; no Python/inference routes or server worker added.
- Real Chrome and Playwright WebKit at a 390px mobile viewport rendered the GLBs and passed lazy model loading, equipment, camera controls, unmount and horizontal-overflow checks. Screenshots visually inspected. Tagged occlusion reduces torso/leg clipping but residual ankle/body intersections can remain; this is not calibrated fitting.
- Both engines passed avatar preview, save, reload, optional measurements, replacement cleanup, invalid-file rejection and deletion through mocked Supabase account/database/storage endpoints. The mock accounts are synthetic, and models are the public reference assets. The fixture handles the installed Supabase client's multipart upload and authenticated `/object/avatars/...` download endpoints.
- Both engines passed simulated unavailable-WebGL fallback and return to the existing 2D studio, including restoration of a saved outfit’s rotation and copy name. Chrome passed a modified-bone-name avatar: model remained viewable, template equip was disabled, and discarding the preview recovered the reference.
- Isolated PostgreSQL 16 migration checks passed own-user CRUD, separate profiles, foreign read/update/delete/insert denial, foreign storage paths/moves denial, anonymous denial and private bucket settings. Auth/storage schemas were local test stubs; actual Supabase services were not called. Disposable database stopped afterward.

Temporary browser fixtures/screenshots were written under `/private/tmp/wardrobe-outfit-check/` (`fitting-check.mjs`, `fitting-profile-check.mjs`, `fitting-fallback-check.mjs`, `fitting-compat-check.mjs`). Disposable SQL harness under `/private/tmp/wardrobe-fitting-*`. These are local evidence, not a committed browser-test dependency. Reproducible live smoke scenarios are in README.md in this directory.

## Limits and remaining work

No actual Vercel deployment, live Supabase migration, real two-account integration or physical-device testing was performed. The migration must be applied manually before saving avatars. Uploaded avatar files are private; the bundled reference assets are intentionally public. Custom avatar generation/export is external and infrequent. Matching skeleton transforms are required, and changed body shapes are not automatically fitted.

Phase 2 requires authored UV-region projection masks and garment parameters before photo textures can be mapped honestly. Phase 3 fitting/collisions and Phase 4 3D outfit persistence/performance work remain. No fake generation controls or 3D outfit saves are presented.

`npm audit --omit=dev` found existing advisories in Next.js 16.3.7 (critical) and source-map-js 1.2.1 (high), both already present in HEAD before this work; the added Three.js dependency has no reported advisory. These existing dependencies were not silently upgraded during this feature. Review/update them before a production release. Full per-advisory applicability was not audited here.

## Save-reference follow-up

Save avatar now appears below the preview and can save the reference character without a GLB upload. It uploads a private copy under the signed-in user’s storage folder and saves the account row/measurements through the existing path. Chrome and WebKit passed reference save, reload, measurements, replacement and deletion with mocked Supabase. Typecheck, production build, formatting and diff checks passed. No live migration or deployment performed.
