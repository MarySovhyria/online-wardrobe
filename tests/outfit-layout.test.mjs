import { test } from "node:test";
import assert from "node:assert/strict";
import {
  frame,
  poseFor,
  drawOrder,
  boardRatio,
  readLayouts,
  storeLayout,
  itemPose,
  orderedItems,
  moveLayer,
  renderPieces,
  tuckBounds,
  hasOuterwear,
} from "../src/lib/outfit-layout.ts";

test("arranges a look from top to bottom, with the jacket beside the top", () => {
  for (const jacket of [false, true]) {
    assert.ok(frame("top", jacket).y < frame("bottom", jacket).y);
    assert.ok(frame("bottom", jacket).y < frame("shoes", jacket).y);
  }
  assert.ok(frame("jacket", true).x < frame("top", true).x);
});
test("rotation and resizing stay within the exported sheet", () => {
  for (const slot of drawOrder)
    for (const rotation of [-180, -90, -45, 0, 35, 90, 180]) {
      const f = frame(slot, true);
      const p = poseFor(slot, true, { x: -50, y: 250, rotation, scale: 1.6 });
      const r = (rotation * Math.PI) / 180;
      const halfW =
        ((Math.abs(Math.cos(r)) * f.width +
          Math.abs(Math.sin(r)) * f.height * boardRatio) *
          p.scale) /
        2;
      const halfH =
        (((Math.abs(Math.sin(r)) * f.width) / boardRatio +
          Math.abs(Math.cos(r)) * f.height) *
          p.scale) /
        2;
      assert.ok(p.x - halfW >= -1e-8 && p.x + halfW <= 100 + 1e-8);
      assert.ok(p.y - halfH >= -1e-8 && p.y + halfH <= 100 + 1e-8);
    }
});
test("normalizes corrupt local values rather than breaking the board", () => {
  const p = poseFor("top", false, {
    x: NaN,
    y: Infinity,
    rotation: 9999,
    scale: -30,
    flip: "yes",
  });
  assert.ok(
    Object.values(p).every(
      (value) => typeof value === "boolean" || Number.isFinite(value),
    ),
  );
  assert.equal(p.flip, false);
  assert.equal(p.rotation, 180);
  assert.equal(p.scale, 0.4);
});
test("saved layouts are separated by account and recover from invalid storage", () => {
  const memory = new Map();
  const original = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) => memory.get(key),
    setItem: (key, value) => memory.set(key, value),
  };
  try {
    const layout = { top: poseFor("top", false, { rotation: 25 }) };
    storeLayout("alice", "outfit", layout);
    assert.deepEqual(readLayouts("alice").outfit, layout);
    assert.deepEqual(readLayouts("bob"), {});
    memory.set("wardrobe-layouts:alice", "{invalid");
    assert.deepEqual(readLayouts("alice"), {});
  } finally {
    if (original === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = original;
  }
});

test("all items survive layering, including repeated categories and accessories", () => {
  const items = [
    { id: "necklace", category: "jewelry" },
    { id: "shirt-a", category: "top" },
    { id: "hat", category: "hat" },
    { id: "shirt-b", category: "top" },
    { id: "cardigan", category: "cardigan" },
    { id: "ring", category: "jewelry" },
  ];
  const ordered = orderedItems(items);
  assert.equal(ordered.length, items.length);
  assert.equal(new Set(ordered.map((item) => item.id)).size, items.length);
  assert.deepEqual(
    ordered.filter((item) => item.category === "top").map((item) => item.id),
    ["shirt-a", "shirt-b"],
  );
  assert.equal(hasOuterwear(items), true);
  assert.notDeepEqual(
    itemPose(items[1], items, {}),
    itemPose(items[3], items, {}),
  );
  assert.notDeepEqual(
    itemPose(items[0], items, {}),
    itemPose(items[5], items, {}),
  );
});
test("item poses edit independently and preserve legacy layouts without stacking new pieces", () => {
  const items = [
    { id: "a", category: "top" },
    { id: "b", category: "top" },
  ];
  const legacy = poseFor("top", false, { rotation: 30, x: 40, y: 35 });
  const layout = { top: legacy };
  assert.deepEqual(itemPose(items[0], items, layout), legacy);
  assert.notDeepEqual(itemPose(items[1], items, layout), legacy);
  const secondBefore = itemPose(items[1], items, layout);
  const updated = { ...layout, a: { ...legacy, rotation: -20 } };
  assert.equal(itemPose(items[0], items, updated).rotation, -20);
  assert.deepEqual(itemPose(items[1], items, updated), secondBefore);
});
test("repeat placement is deterministic and remains within the board for every category", () => {
  for (const category of drawOrder) {
    const items = Array.from({ length: 6 }, (_, i) => ({
      id: `${category}-${i}`,
      category,
    }));
    const positions = items.map((item) => itemPose(item, items, {}));
    assert.equal(
      new Set(positions.map(({ x, y }) => `${x}:${y}`)).size,
      items.length,
    );
    assert.deepEqual(
      items.map((item) => itemPose(item, items, {})),
      positions,
    );
    const box = frame(category, hasOuterwear(items));
    for (const pose of positions) {
      assert.ok(pose.x - (box.width * pose.scale) / 2 >= 0);
      assert.ok(pose.x + (box.width * pose.scale) / 2 <= 100);
      assert.ok(pose.y - (box.height * pose.scale) / 2 >= 0);
      assert.ok(pose.y + (box.height * pose.scale) / 2 <= 100);
    }
  }
});

test("layer controls swap exactly one neighbor and retain geometry through save and edits", () => {
  const items = [
    { id: "coat", category: "jacket" },
    { id: "pants", category: "bottom" },
    { id: "shirt", category: "top" },
    { id: "ring", category: "jewelry" },
  ];
  const original = {
    shirt: poseFor("top", true, { rotation: 25, flip: true }),
  };
  const behind = moveLayer(items, original, "shirt", -1);
  assert.deepEqual(
    orderedItems(items, behind).map((item) => item.id),
    ["coat", "shirt", "pants", "ring"],
  );
  assert.equal(itemPose(items[2], items, behind).rotation, 25);
  assert.equal(itemPose(items[2], items, behind).flip, true);
  const restored = JSON.parse(JSON.stringify(behind));
  restored.shirt = poseFor("top", true, { ...restored.shirt, x: 60 });
  assert.deepEqual(
    orderedItems(items, restored).map((item) => item.id),
    ["coat", "shirt", "pants", "ring"],
  );
  assert.deepEqual(
    orderedItems(items, moveLayer(items, behind, "shirt", 1)).map(
      (item) => item.id,
    ),
    ["coat", "pants", "shirt", "ring"],
  );
  assert.equal(moveLayer(items, behind, "coat", -1), behind);
  assert.equal(moveLayer(items, behind, "ring", 1), behind);
});

test("partial tuck renders one linked back copy and a clipped front above other pieces", () => {
  const items = [
    { id: "shirt", category: "top" },
    { id: "jumper", category: "cardigan" },
  ];
  const layout = {
    shirt: poseFor("top", true, {
      rotation: 45,
      flip: true,
      tuck: { side: "left", split: 35 },
    }),
  };
  assert.deepEqual(
    renderPieces(items, layout).map(({ item, front }) => [item.id, front]),
    [
      ["shirt", false],
      ["jumper", false],
      ["shirt", true],
    ],
  );
  assert.deepEqual(tuckBounds(layout.shirt.tuck), [0, 35]);
  assert.deepEqual(tuckBounds({ side: "right", split: 35 }), [35, 100]);
  const restored = JSON.parse(JSON.stringify(layout));
  assert.deepEqual(itemPose(items[0], items, restored).tuck, {
    side: "left",
    split: 35,
  });
  const moved = poseFor("top", true, {
    ...restored.shirt,
    x: 60,
    rotation: -30,
  });
  assert.deepEqual(moved.tuck, layout.shirt.tuck);
  assert.equal(moved.flip, true);
  assert.equal(
    poseFor("top", true, { tuck: { side: "right", split: 500 } }).tuck.split,
    100,
  );
  assert.equal(
    poseFor("top", true, { tuck: { side: "left", split: NaN } }).tuck.split,
    50,
  );
  assert.equal(
    poseFor("top", true, { tuck: { side: "invalid", split: 30 } }).tuck,
    undefined,
  );
  assert.equal(renderPieces(items, {}).length, 2);
});
