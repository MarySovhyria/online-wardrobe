# Browser fitting room plan

Scope: implement Phase 1 first, without team orchestration as requested. Preserve 2D studio and photo editing. No paid services or runtime desktop dependencies.

## Inspected infrastructure

- `src/app/page.tsx`: authenticated view navigation, wardrobe, outfits and 2D editor. Add a separate lazy fitting-room view.
- `src/lib/supabase.ts`: existing browser client and clothing/outfit types. Reuse session; do not create another auth system.
- `supabase/schema.sql`: owner RLS, private clothing image bucket, atomic outfit saves. Add an optional migration for private avatars; do not widen the image bucket MIME allowlist.
- `src/components/photo-preparation.tsx`: existing browser photo pipeline, reusable in Phase 2. Clothing currently stores name/category/color/image only, not original images/brand/measurements.
- No existing GLB files, 3D dependencies, avatar profile or 3D garment configuration.

## Phase 1 implementation

1. Add Three.js and its built-in GLTFLoader/OrbitControls (SkeletonUtils is unnecessary until model cloning/instancing is added); direct React lifecycle integration avoids additional React renderer dependencies.
2. Bundle pinned CC0 reference avatar/T-shirt/jeans from CharacterCreator, derived from MakeHuman core assets. Import data only, never upstream GPL application code. Preserve source licence notes, hashes, provenance and the Three.js MIT notice.
3. Validate self-contained GLB uploads before parsing (no remote resource URIs), cap files at 15 MiB, meshes/triangles/textures, require skinned full-body geometry in metre scale.
4. Create `user_avatars` with owner RLS and a private `avatars` bucket. One current avatar/account, optional measurements, skeleton metadata. Upload/replace/delete through existing Supabase client; explicitly report missing migration. Upload preview before saving.
5. Implement `src/components/fitting-room.tsx` and `fitting-room-viewer.tsx`: lazy client renderer, orbit/zoom/front/back/side/reset, WebGL fallback, mobile pixel-ratio cap, cleanup, upload/error states, equip/remove T-shirt/trousers.
6. Match skeleton names, hierarchy and rest transforms before binding template meshes to avatar bones. Incompatible uploaded avatars remain viewable but garment equip is disabled with a clear reason. Do not claim arbitrary rigs fit.
7. Connect wardrobe category filters and existing outfit loading as context; explain that Phase 1 templates are not conversions of wardrobe photographs. Do not provide fake Generate 3D buttons.
8. Validate binary parsing/ownership rules, UI smoke tests with mocked backend, build/typecheck/format and existing tests. Actual Vercel deployment and two real accounts need live credentials/user-run verification.

## Following increments

Phase 2 needs region-authored UV metadata and front/back masks for these templates before meaningful photo projection; a whole-photo wrap is excluded. Store template configurations and optimised generated textures linked to owned clothing rows. Then add garment morphs, preview/save, and 3D outfit configs. Phase 3 requires body-shape calibration, fit warnings, collision proxies/occlusion and layering tests; these are not implied by a rigged mesh viewer.

## Assets and limits

Reference assets source: https://github.com/kblood/CharacterCreator at commit 852e48f316b90a0937234886630e4fb4cdfd1f78, `output/base_body.glb`, `clothing_tshirt.glb`, `clothing_jeans.glb`. Upstream explicitly releases these generated data as CC0; its code is GPL and is not integrated. MakeHuman core/export assets are CC0; third-party assets require individual checks. Personalised avatars must be exported externally with a matching rig/rest pose; the reference is not a personalised body.

Three.js MIT: https://github.com/mrdoob/three.js/blob/dev/LICENSE
MakeHuman asset licence: https://www.makehumancommunity.org/about/license.html
Source generated asset licence: https://github.com/kblood/CharacterCreator/blob/852e48f316b90a0937234886630e4fb4cdfd1f78/LICENSE-NOTES.md

Checked public limits: Supabase Free includes 1 GB storage, 5 GB egress and 5 GB cached egress; projects may pause after inactivity. Vercel Hobby CLI source upload limit is 100 MB. Actual account usage is not accessible here. Cap personal avatars at 15 MiB, preserve source textures (no new generation in Phase 1), bundle only two small garment meshes and one reference body, and load none until fitting-room navigation. No guarantee of continuous service independent of provider free-tier availability.

Sources: https://supabase.com/pricing ; https://supabase.com/docs/guides/storage/pricing ; https://vercel.com/docs/limits . Recheck provider quotas before deployment.
