/** Limits for self-contained, browser-loaded avatar files. No external resources. */
export const MAX_AVATAR_BYTES = 15 * 1024 * 1024;
export const templates = [
  {
    id: "mh-tshirt-v1",
    name: "T-shirt",
    category: "top",
    asset: "/fitting-room/tshirt.glb",
    layer: 2,
    occlusionMask: 8,
    skeleton: "makehuman-game-engine-v1",
    version: 1,
  },
  {
    id: "mh-trousers-v1",
    name: "Trousers",
    category: "bottom",
    asset: "/fitting-room/trousers.glb",
    layer: 3,
    occlusionMask: 2,
    skeleton: "makehuman-game-engine-v1",
    version: 1,
  },
] as const;
export type TemplateId = (typeof templates)[number]["id"];
export const measurementFields = [
  ["height", "Height", "cm", 50, 250],
  ["weight", "Weight", "kg", 10, 350],
  ["chest", "Chest / bust", "cm", 30, 250],
  ["waist", "Waist", "cm", 25, 250],
  ["hips", "Hips", "cm", 30, 250],
  ["shoulders", "Shoulder width", "cm", 10, 100],
  ["arm", "Arm length", "cm", 10, 120],
  ["inseam", "Inside leg", "cm", 10, 130],
] as const;
export type Measurements = Partial<
  Record<(typeof measurementFields)[number][0], number>
>;
export function validateMeasurements(values: Measurements): Measurements {
  const result: Measurements = {};
  for (const [key, label, , min, max] of measurementFields) {
    const value = values[key];
    if (value === undefined) continue;
    if (!Number.isFinite(value) || value < min || value > max)
      throw new Error(`${label} must be between ${min} and ${max}.`);
    result[key] = value;
  }
  return result;
}

type Document = {
  asset?: { version?: string };
  buffers?: { uri?: string; byteLength: number }[];
  bufferViews?: { byteLength: number; byteOffset?: number; buffer?: number }[];
  images?: { uri?: string; bufferView?: number; mimeType?: string }[];
  accessors?: {
    count: number;
    type?: string;
    min?: number[];
    max?: number[];
  }[];
  meshes?: {
    primitives: {
      attributes: Record<string, number>;
      indices?: number;
      mode?: number;
      targets?: unknown[];
    }[];
  }[];
  skins?: { joints: number[] }[];
  nodes?: { name?: string; mesh?: number; skin?: number }[];
  extensionsRequired?: string[];
};
function imageDimensions(bytes: Uint8Array, mime: string): [number, number] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    mime === "image/png" &&
    bytes.length >= 24 &&
    view.getUint32(0) === 0x89504e47
  )
    return [view.getUint32(16), view.getUint32(20)];
  if (
    mime === "image/webp" &&
    bytes.length >= 30 &&
    view.getUint32(0) === 0x52494646 &&
    view.getUint32(8) === 0x57454250
  ) {
    const tag = new TextDecoder().decode(bytes.subarray(12, 16));
    if (tag === "VP8X")
      return [
        1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16),
        1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16),
      ];
    if (tag === "VP8 ")
      return [
        view.getUint16(26, true) & 0x3fff,
        view.getUint16(28, true) & 0x3fff,
      ];
    if (tag === "VP8L") {
      const bits = view.getUint32(21, true);
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
    }
  }
  if (
    mime === "image/jpeg" &&
    bytes.length >= 4 &&
    view.getUint16(0) === 0xffd8
  ) {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 0xff) break;
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xda || marker === 0xd9) break;
      const length = view.getUint16(offset);
      if (length < 2 || offset + length > bytes.length) break;
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker) &&
        length >= 7
      )
        return [view.getUint16(offset + 5), view.getUint16(offset + 3)];
      offset += length;
    }
  }
  throw new Error("A texture has an unsupported or invalid image header.");
}
export function inspectAvatarGLB(data: ArrayBuffer): {
  vertices: number;
  triangles: number;
  bones: number;
} {
  if (data.byteLength > MAX_AVATAR_BYTES)
    throw new Error("Choose a GLB smaller than 15 MiB.");
  if (data.byteLength < 28) throw new Error("This file is not a complete GLB.");
  const view = new DataView(data);
  if (
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== data.byteLength
  )
    throw new Error("Choose a valid glTF 2.0 binary (.glb) file.");
  const jsonLength = view.getUint32(12, true);
  if (
    view.getUint32(16, true) !== 0x4e4f534a ||
    jsonLength > 4 * 1024 * 1024 ||
    jsonLength + 20 > data.byteLength
  )
    throw new Error("Invalid or oversized GLB metadata.");
  const doc: Document = JSON.parse(
    new TextDecoder().decode(new Uint8Array(data, 20, jsonLength)),
  );
  if (doc.asset?.version !== "2.0")
    throw new Error("Only glTF 2.0 models are supported.");
  if (
    doc.buffers?.some((buffer) => buffer.uri) ||
    doc.images?.some((image) => image.uri)
  )
    throw new Error(
      "Embed all textures and buffers in the GLB; external resources are unsupported.",
    );
  if (
    doc.extensionsRequired?.some(
      (extension) =>
        ![
          "KHR_mesh_quantization",
          "KHR_materials_unlit",
          "KHR_texture_transform",
        ].includes(extension),
    )
  )
    throw new Error(
      "Export without Draco, meshopt or other required extensions for this first release.",
    );
  const binOffset = 20 + jsonLength;
  if (
    binOffset + 8 > data.byteLength ||
    view.getUint32(binOffset + 4, true) !== 0x004e4942 ||
    binOffset + 8 + view.getUint32(binOffset, true) !== data.byteLength
  )
    throw new Error("GLB must contain one embedded binary buffer.");
  const binaryLength = view.getUint32(binOffset, true);
  if (doc.buffers?.length !== 1 || doc.buffers[0].byteLength > binaryLength)
    throw new Error("Invalid embedded buffer.");
  if (
    doc.bufferViews?.some(
      (buffer) =>
        (buffer.buffer !== undefined && buffer.buffer !== 0) ||
        (buffer.byteOffset ?? 0) < 0 ||
        buffer.byteLength < 0 ||
        (buffer.byteOffset ?? 0) + buffer.byteLength > binaryLength,
    )
  )
    throw new Error("Invalid buffer range.");
  if (
    (doc.images?.length ?? 0) > 12 ||
    doc.images?.some(
      (image) =>
        image.bufferView === undefined ||
        !["image/png", "image/jpeg", "image/webp"].includes(
          image.mimeType ?? "",
        ),
    )
  )
    throw new Error("Use at most 12 embedded PNG, JPEG or WebP textures.");
  let texturePixels = 0;
  for (const image of doc.images ?? []) {
    const range = doc.bufferViews?.[image.bufferView!];
    if (!range) throw new Error("A texture buffer is missing.");
    const bytes = new Uint8Array(
      data,
      binOffset + 8 + (range.byteOffset ?? 0),
      range.byteLength,
    );
    const [width, height] = imageDimensions(bytes, image.mimeType!);
    if (!width || !height || width > 4096 || height > 4096)
      throw new Error("Use textures no larger than 4096 pixels per edge.");
    texturePixels += width * height;
  }
  if (texturePixels > 20_000_000)
    throw new Error(
      "Reduce combined texture resolution below 20 megapixels for browser memory limits.",
    );
  if ((doc.nodes?.length ?? 0) > 256 || (doc.meshes?.length ?? 0) > 32)
    throw new Error("Simplify the avatar to at most 32 meshes and 256 nodes.");
  let vertices = 0,
    triangles = 0;
  for (const mesh of doc.meshes ?? [])
    for (const primitive of mesh.primitives) {
      const position = doc.accessors?.[primitive.attributes.POSITION];
      if (
        !position ||
        !Number.isSafeInteger(position.count) ||
        position.count < 0 ||
        (primitive.mode ?? 4) !== 4
      )
        throw new Error("Use triangle meshes with valid positions.");
      if ((primitive.targets?.length ?? 0) > 128)
        throw new Error("Use at most 128 morph targets per mesh.");
      vertices += position.count;
      triangles +=
        (primitive.indices === undefined
          ? position.count
          : (doc.accessors?.[primitive.indices]?.count ?? Infinity)) / 3;
    }
  if (!vertices || vertices > 100_000 || triangles > 150_000)
    throw new Error(
      "Use an avatar with at most 100,000 vertices and 150,000 triangles.",
    );
  const bones = Math.max(
    0,
    ...(doc.skins ?? []).map((skin) => skin.joints.length),
  );
  if (
    bones < 10 ||
    bones > 128 ||
    !doc.nodes?.some(
      (node) => node.mesh !== undefined && node.skin !== undefined,
    )
  )
    throw new Error("Upload a rigged full-body human with 10–128 bones.");
  return { vertices, triangles: Math.ceil(triangles), bones };
}

/** Hide only complete tagged triangles beneath opaque, equipped garments. */
export function visibleBodyIndices(
  indices: readonly number[],
  zones: readonly number[],
  mask: number,
) {
  const visible: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i + 3);
    if (!triangle.every((index) => (zones[index] & mask) !== 0))
      visible.push(...triangle);
  }
  return visible;
}
