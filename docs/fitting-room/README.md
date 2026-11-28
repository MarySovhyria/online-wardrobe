# Phase 1 fitting room

## Setup

Run `supabase/migrations/20261128_fitting_room.sql` once in the Supabase SQL Editor **after** the normal schema (also on fresh installations). This additive migration creates `user_avatars`, owner RLS and the private `avatars` bucket; it does not change 2D images/outfits. It has not been applied to the live project by this change.

Open **Fitting room** in the app. Click **Save avatar** beneath the preview to save the reference character directly to your private account without uploading a file. You can replace it with a personal model later. The shared reference body starts with both example garments equipped. Rotate with touch/mouse, pinch/scroll to zoom, or use front/back/side/reset. Equip/remove templates. Open **My avatar**, choose a self-contained rigged GLB, inspect its preview and save it. Measurements are optional metadata, not fitting inputs yet. Replace/delete avatars through the same section. Avatar bytes are downloaded using the authenticated Supabase Storage client, not public URLs. Each user has one saved avatar; no device-local profile is authoritative.

See [asset preparation and licences](../../public/fitting-room/ASSETS.md). Source: `src/components/fitting-room.tsx`, `fitting-room-viewer.tsx`, `src/lib/fitting-room-model.ts`. The viewer is loaded dynamically only on entering the view. All rendering, parsing and rig checks happen in the browser. No Python, paid inference or server process is used.

## Implemented boundary

Phase 1: avatar management, real skinned GLBs, interactive viewer, same-rig garment attachment, tagged-region body occlusion, equip/remove, responsive controls, template registry, basic file limits, private persistence, 2D navigation and failure recovery. Template previews remain clearly separate from the wardrobe-photo collection.

Not implemented: photo-to-3D generation, garment editing/dimensions, avatar skin/morph editing, collision correction, occlusion for untagged models, calibrated body adaptation, garment layers beyond the two examples, poses, 3D outfit persistence, cloth physics. Existing saved photo outfits open in 2D. No Generate button is shown. These belong to subsequent increments; the full project acceptance criteria are not yet met.

See [local verification evidence](VERIFICATION.md) for executed tests and limits.

## Required live checks

1. Apply the migration to a test project. Confirm the table is RLS-enabled and the bucket private; audit other storage policies because permissive policies are OR-combined.
2. User A uploads the reference GLB as a test personal avatar; save height, reload and open another device. Confirm private bytes and metadata load, and replace it once. Confirm the old file is removed only after the new row commits.
3. User B sees no A profile. With B's authenticated client, attempt SELECT/UPDATE/DELETE of A's avatar ID, inserts with A's user_id, download/upload/delete of `avatars/<A UUID>/...`, and path moves across owners. All must be denied. Repeat unauthenticated. These tests cannot be replaced by mocked browser tests.
4. Test an incompatible rig: it must remain viewable with a compatibility warning and disabled template buttons. Invalid files/external textures/oversized models must fail without changing the saved profile.
5. Simulate database/storage upload/download/delete failures. Existing 2D workflow must continue; cleanup failures must be disclosed. Remove a profile; ensure clothing/outfits remain.
6. On a physical phone and desktop, verify front/back/orbit/zoom, equipment toggles, load/unmount/reopen, context loss/reload and unavailable WebGL. Run the normal 2D signup/photo/outfit/export smoke tests.
7. Deploy to Vercel only after checks. Confirm the build has no inference API functions, models are served as static assets, auth works at the production origin and both accounts can load their own uploaded avatar without a local computer running. No deployment was performed here.

## Operations and limits

No recurring inference cost is introduced. Existing Vercel/Supabase quota and availability constraints still apply; inspect your project dashboard for actual remaining storage/traffic. Free Supabase can pause after inactivity. Template GLBs total about 7.7 MiB and are lazily downloaded. Browser/device memory and rendering support vary.

Model/row updates cannot be one transaction with Storage. Client attempts cleanup on failed row writes and after replacement/deletion; network interruption can still leave an orphan. Deleting an auth account cascades metadata but not Storage objects, matching the existing wardrobe limitation. No cleanup scheduler is introduced.
