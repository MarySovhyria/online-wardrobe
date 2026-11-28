import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  inspectAvatarGLB,
  visibleBodyIndices,
  validateMeasurements,
  MAX_AVATAR_BYTES,
  templates,
} from "../src/lib/fitting-room-model.ts";
const buffer = (bytes) =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const paths = [
  [
    "reference-avatar.glb",
    "b5b450af89f6fbf8debf387eda8da40cd0a8c3253a2d59871c730ce7e7f46469",
  ],
  [
    "tshirt.glb",
    "f77eaea89354ad57bcce48a877bec314e82d71de84700810e7c8290b20886063",
  ],
  [
    "trousers.glb",
    "dac0e90aba219415e895eed0e471c0a9aab6b53f8870be1f8dfd41cd89c25d11",
  ],
];
function mutate(bytes, change) {
  const length = bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.subarray(20, 20 + length));
  change(doc);
  let text = JSON.stringify(doc);
  text += " ".repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const chunk = Buffer.from(text),
    bin = bytes.subarray(20 + length);
  const output = Buffer.alloc(20 + chunk.length + bin.length);
  bytes.copy(output, 0, 0, 20);
  output.writeUInt32LE(output.length, 8);
  output.writeUInt32LE(chunk.length, 12);
  chunk.copy(output, 20);
  bin.copy(output, 20 + chunk.length);
  return buffer(output);
}
test("pinned CC0 assets are self-contained, rigged, quantized and inside browser budgets", async () => {
  for (const [name, hash] of paths) {
    const bytes = await readFile(
      new URL(`../public/fitting-room/${name}`, import.meta.url),
    );
    assert.equal(createHash("sha256").update(bytes).digest("hex"), hash);
    const stats = inspectAvatarGLB(buffer(bytes));
    assert.ok(stats.bones > 10);
    assert.ok(stats.triangles > 1000);
  }
  assert.equal(templates.length, 2);
});
test("GLB validation rejects broken files, remote dependencies, expensive meshes and unsupported decoders", async () => {
  const bytes = await readFile(
    new URL("../public/fitting-room/tshirt.glb", import.meta.url),
  );
  assert.throws(() => inspectAvatarGLB(new ArrayBuffer(10)), /complete GLB/);
  assert.throws(
    () => inspectAvatarGLB(new ArrayBuffer(MAX_AVATAR_BYTES + 1)),
    /15 MiB/,
  );
  assert.throws(
    () =>
      inspectAvatarGLB(
        mutate(bytes, (doc) => {
          doc.images[0].uri = "https://example.invalid/private";
        }),
      ),
    /Embed/,
  );
  assert.throws(
    () =>
      inspectAvatarGLB(
        mutate(bytes, (doc) => {
          doc.buffers[0].uri = "secret.bin";
        }),
      ),
    /Embed/,
  );
  assert.throws(
    () =>
      inspectAvatarGLB(
        mutate(bytes, (doc) => {
          doc.extensionsRequired = ["KHR_draco_mesh_compression"];
        }),
      ),
    /extensions/,
  );
  assert.throws(
    () =>
      inspectAvatarGLB(
        mutate(bytes, (doc) => {
          doc.skins = [];
        }),
      ),
    /rigged/,
  );
  assert.throws(
    () =>
      inspectAvatarGLB(
        mutate(bytes, (doc) => {
          doc.accessors[doc.meshes[0].primitives[0].attributes.POSITION].count =
            1_000_000;
        }),
      ),
    /vertices/,
  );
  assert.throws(
    () =>
      inspectAvatarGLB(
        mutate(bytes, (doc) => {
          doc.bufferViews[0].byteLength = 100_000_000;
        }),
      ),
    /buffer range/,
  );
});
test("texture headers are checked before browser image decoding", async () => {
  const bytes = await readFile(
    new URL("../public/fitting-room/tshirt.glb", import.meta.url),
  );
  const jsonLength = bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.subarray(20, 20 + jsonLength));
  const range = doc.bufferViews[doc.images[0].bufferView];
  const offset = 28 + jsonLength + (range.byteOffset ?? 0);
  const oversized = Buffer.from(bytes);
  oversized.writeUInt32BE(0x89504e47, offset);
  oversized.writeUInt32BE(5000, offset + 16);
  oversized.writeUInt32BE(5000, offset + 20);
  assert.throws(
    () =>
      inspectAvatarGLB(
        mutate(oversized, (doc) => {
          doc.images[0].mimeType = "image/png";
        }),
      ),
    /4096/,
  );
  oversized.writeUInt32BE(4096, offset + 16);
  oversized.writeUInt32BE(4096, offset + 20);
  assert.throws(
    () =>
      inspectAvatarGLB(
        mutate(oversized, (doc) => {
          doc.images[0].mimeType = "image/png";
          doc.images.push({ ...doc.images[0] });
        }),
      ),
    /20 megapixels/,
  );
});
test("body measurements are optional and validated independently from garment dimensions", () => {
  assert.deepEqual(validateMeasurements({}), {});
  assert.deepEqual(
    validateMeasurements({ height: 170, weight: 65, waist: 70 }),
    { height: 170, weight: 65, waist: 70 },
  );
  assert.throws(() => validateMeasurements({ height: NaN }), /Height/);
  assert.throws(() => validateMeasurements({ waist: -2 }), /Waist/);
});

test("occlusion removes covered triangles but preserves exposed boundary and untagged skin", () => {
  const triangles = [0, 1, 2, 2, 3, 4, 3, 4, 5];
  const zones = [8, 8, 8, 0, 2, 2];
  assert.deepEqual(visibleBodyIndices(triangles, zones, 8), [2, 3, 4, 3, 4, 5]);
  assert.deepEqual(visibleBodyIndices(triangles, zones, 0), triangles);
});
