# Fitting-room assets and avatar preparation

Phase 1 uses a reference human, a rigged T-shirt and rigged jeans. They are template previews, not reconstructions of photographs. The reference is not a user's personal body. Personalised human GLBs must be created externally; no personal avatar is inferred from photos.

## Provenance

Data only from https://github.com/kblood/CharacterCreator at commit
852e48f316b90a0937234886630e4fb4cdfd1f78. No GPL application code was copied.
The author explicitly releases generated body/garment GLBs under CC0-1.0, separately from GPL source code; see the bundled SOURCE-LICENSE.md, “Generated files”. MakeHuman core assets used upstream are CC0. Do not assume other community models have the same licence.

| Local file           | Upstream path              | Bytes   | SHA-256                                                          |
| -------------------- | -------------------------- | ------- | ---------------------------------------------------------------- |
| reference-avatar.glb | output/base_body.glb       | 7234380 | b5b450af89f6fbf8debf387eda8da40cd0a8c3253a2d59871c730ce7e7f46469 |
| tshirt.glb           | output/clothing_tshirt.glb | 388104  | f77eaea89354ad57bcce48a877bec314e82d71de84700810e7c8290b20886063 |
| trousers.glb         | output/clothing_jeans.glb  | 428704  | dac0e90aba219415e895eed0e471c0a9aab6b53f8870be1f8dfd41cd89c25d11 |

Three.js, GLTFLoader and OrbitControls are MIT licensed; see THREE-LICENSE.txt.
The source-clothing.json and SOURCE-LICENSE.md files record upstream asset provenance. No upstream JavaScript/Python/Blender code is used at runtime or copied into the application.

## Export a personal avatar

- One full-body human, neutral reference pose, metre units, +Y up. Embed buffers and PNG/JPEG/WebP textures in one GLB. Height must be 0.5–2.6 m.
- Keep below 15 MiB, 100,000 vertices, 150,000 triangles, 32 meshes, 128 bones, 128 morphs per mesh, 12 textures and 4096px per texture edge and 20 megapixels combined. Prefer 1024px textures on mobile.
- A skinned mesh is required. Optional morphs and imported materials are preserved; there is no appearance/morph editor yet.
- For bundled garment compatibility, retain the reference model's MakeHuman game-engine rig: Root, pelvis, spine_01/02/03, clavicle_l/r, upperarm_l/r, lowerarm_l/r, hand_l/r and all existing leg/hand bones, including hierarchy, names and rest transforms. The uploaded rig is compared before binding.
- The safest starting point is the reference GLB: import it in Blender, personalise the mesh without changing skeleton transforms, and export self-contained glTF 2.0. MakeHuman/MPFB exports using a different rig or rest pose can be viewed but cannot wear these templates. They need offline rig/template preparation; automatic retargeting is not implemented.
- Existing avatar shape morph targets are loaded, but garments are not automatically fitted to changed body shapes. Tagged torso/leg triangles beneath equipped garments are hidden on supported models. No collision correction, cloth physics or accurate garment dimension simulation is present. Do not use the preview to decide clothing size.
- Use uncompressed GLB or built-in KHR_mesh_quantization. Draco/meshopt/KTX2 assets require a later decoder integration and are rejected in Phase 1.

## Additional assets still needed

Before photo-based generation: authored front/back/sleeve UV-region metadata, texture projection masks, fitting morph definitions and validated default dimensions. Before other garment types: corresponding rigged meshes, material/occlusion regions and licence records. Before arbitrary avatar fitting: body/garment calibration and collision proxies. These are not supplied by a clothing photograph.
