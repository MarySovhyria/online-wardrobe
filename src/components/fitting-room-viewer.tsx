"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  inspectAvatarGLB,
  visibleBodyIndices,
  templates,
  type TemplateId,
} from "@/lib/fitting-room-model";

export type ViewerReport = {
  ready: boolean;
  compatible: boolean;
  message: string;
};
type Props = {
  avatar?: ArrayBuffer;
  equipped: TemplateId[];
  camera: { angle: number; revision: number };
  onReport: (report: ViewerReport) => void;
};

function dispose(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material)
      ? object.material
      : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material))
        if (value instanceof THREE.Texture) textures.add(value);
    }
    if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) {
    texture.dispose();
    if (
      typeof ImageBitmap !== "undefined" &&
      texture.image instanceof ImageBitmap
    )
      texture.image.close();
  }
  for (const skeleton of skeletons) skeleton.dispose();
}
function rig(root: THREE.Object3D) {
  let skeleton: THREE.Skeleton | undefined;
  root.traverse((object) => {
    if (!skeleton && object instanceof THREE.SkinnedMesh)
      skeleton = object.skeleton;
  });
  return skeleton;
}
function compatibleRig(source: THREE.Skeleton, target: THREE.Skeleton) {
  const names = new Map(target.bones.map((bone) => [bone.name, bone]));
  if (
    names.size !== target.bones.length ||
    source.bones.length !== target.bones.length
  )
    return false;
  return source.bones.every((bone) => {
    const match = names.get(bone.name);
    return (
      match &&
      (bone.parent instanceof THREE.Bone ? bone.parent.name : "") ===
        (match.parent instanceof THREE.Bone ? match.parent.name : "") &&
      bone.matrixWorld.elements.every(
        (value, index) =>
          Math.abs(value - match.matrixWorld.elements[index]) < 0.002,
      )
    );
  });
}
export default function FittingRoomViewer({
  avatar,
  equipped,
  camera,
  onReport,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const cameraAction = useRef<(angle: number) => void>(() => {});
  const initialAngle = useRef(camera.angle);
  initialAngle.current = camera.angle;
  const equipmentKey = equipped.join("|");
  const equipment = useRef(equipped);
  equipment.current = equipped;
  const equipmentAction = useRef<(ids: TemplateId[]) => void>(() => {});
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      onReport({
        ready: false,
        compatible: false,
        message:
          "WebGL 2 is unavailable. Your wardrobe and 2D studio still work; try a newer browser or device.",
      });
      return;
    }
    let cancelled = false;
    let needsRender = true;
    const abort = new AbortController();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#efede5");
    const models = new THREE.Group();
    scene.add(models);
    const perspective = new THREE.PerspectiveCamera(35, 1, 0.01, 50);
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, window.innerWidth <= 760 ? 1.25 : 2),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    element.appendChild(renderer.domElement);
    renderer.domElement.setAttribute(
      "aria-label",
      "3D avatar. Drag to rotate; pinch or scroll to zoom.",
    );
    renderer.domElement.setAttribute("role", "img");
    const controls = new OrbitControls(perspective, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 0.6;
    controls.maxDistance = 6;
    controls.maxPolarAngle = Math.PI * 0.95;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6f7563, 2.5));
    const keyLight = new THREE.DirectionalLight(0xfff8eb, 3);
    keyLight.position.set(3, 4, 4);
    scene.add(keyLight);
    const fill = new THREE.DirectionalLight(0xffffff, 1);
    fill.position.set(-3, 2, -3);
    scene.add(fill);
    const resize = new ResizeObserver(() => {
      const width = element.clientWidth,
        height = element.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height);
      perspective.aspect = width / height;
      perspective.updateProjectionMatrix();
      needsRender = true;
    });
    resize.observe(element);
    const frame = () => {
      const changed = controls.update();
      if (changed || needsRender) {
        renderer.render(scene, perspective);
        needsRender = false;
      }
    };
    renderer.setAnimationLoop(frame);
    const contextLost = (event: Event) => {
      event.preventDefault();
      renderer.setAnimationLoop(null);
      onReport({
        ready: false,
        compatible: false,
        message:
          "The 3D graphics context was lost. Use Reload 3D to recover, or return to 2D.",
      });
    };
    renderer.domElement.addEventListener("webglcontextlost", contextLost);
    const loader = new GLTFLoader();
    const load = async (data: ArrayBuffer) => {
      inspectAvatarGLB(data);
      const result = await loader.parseAsync(data.slice(0), "");
      if (cancelled) {
        dispose(result.scene);
        throw new Error("Cancelled");
      }
      result.scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          for (const material of Array.isArray(object.material)
            ? object.material
            : [object.material]) {
            for (const value of Object.values(material))
              if (value instanceof THREE.Texture) {
                const image = value.image;
                if (image && (image.width > 4096 || image.height > 4096)) {
                  dispose(result.scene);
                  throw new Error(
                    "Use textures no larger than 4096 pixels per edge.",
                  );
                }
                value.anisotropy = Math.min(
                  4,
                  renderer.capabilities.getMaxAnisotropy(),
                );
              }
          }
        }
      });
      models.add(result.scene);
      result.scene.updateMatrixWorld(true);
      return result.scene;
    };
    const fetchModel = async (url: string) => {
      const response = await fetch(url, {
        signal: abort.signal,
        cache: "force-cache",
      });
      if (!response.ok)
        throw new Error(
          "A 3D template could not load. Check your connection and try Reload 3D.",
        );
      return response.arrayBuffer();
    };
    onReport({
      ready: false,
      compatible: false,
      message: "Loading 3D models…",
    });
    void (async () => {
      const body = await load(
        avatar ?? (await fetchModel("/fitting-room/reference-avatar.glb")),
      );
      const bounds = new THREE.Box3().setFromObject(body);
      const size = bounds.getSize(new THREE.Vector3());
      if (
        !Number.isFinite(size.y) ||
        size.y < 0.5 ||
        size.y > 2.6 ||
        size.x > 3 ||
        size.z > 2
      )
        throw new Error(
          "Export a full-body avatar in metres, Y up, with height between 0.5 and 2.6 metres.",
        );
      const bodyRig = rig(body);
      if (!bodyRig) throw new Error("This avatar has no usable skeleton.");
      // Always inspect one template so incompatible avatars cannot silently equip.
      const shirt = await load(await fetchModel(templates[0].asset));
      const templateRig = rig(shirt);
      const compatible = !!templateRig && compatibleRig(templateRig, bodyRig);
      shirt.visible = false;
      const garments = new Map<TemplateId, THREE.Object3D>();
      if (compatible) {
        const names = new Map(bodyRig.bones.map((bone) => [bone.name, bone]));
        const attach = (garment: THREE.Object3D) =>
          garment.traverse((object) => {
            if (!(object instanceof THREE.SkinnedMesh)) return;
            const old = object.skeleton;
            object.bind(
              new THREE.Skeleton(
                old.bones.map((bone) => names.get(bone.name)!),
                old.boneInverses.map((matrix) => matrix.clone()),
              ),
              object.bindMatrix.clone(),
            );
            old.dispose();
            object.frustumCulled = false;
          });
        for (const template of templates) {
          const garment =
            template.id === templates[0].id
              ? shirt
              : await load(await fetchModel(template.asset));
          if (!rig(garment) || !compatibleRig(rig(garment)!, bodyRig))
            throw new Error("A garment does not match the avatar rig.");
          attach(garment);
          garments.set(template.id, garment);
        }
      }
      const coveredMeshes: {
        geometry: THREE.BufferGeometry;
        indices: number[];
        zones: number[];
      }[] = [];
      if (compatible)
        body.traverse((object) => {
          if (!(object instanceof THREE.Mesh) || Array.isArray(object.material))
            return;
          const zones = object.geometry.getAttribute("_cczone"),
            indices = object.geometry.getIndex();
          if (zones && indices)
            coveredMeshes.push({
              geometry: object.geometry,
              indices: Array.from({ length: indices.count }, (_, i) =>
                indices.getX(i),
              ),
              zones: Array.from({ length: zones.count }, (_, i) =>
                zones.getX(i),
              ),
            });
        });
      equipmentAction.current = (ids) => {
        for (const [id, garment] of garments)
          garment.visible = ids.includes(id);
        const mask = templates
          .filter((template) => ids.includes(template.id))
          .reduce((mask, template) => mask | template.occlusionMask, 0);
        for (const mesh of coveredMeshes)
          mesh.geometry.setIndex(
            visibleBodyIndices(mesh.indices, mesh.zones, mask),
          );
        needsRender = true;
      };
      equipmentAction.current(equipment.current);
      const center = bounds.getCenter(new THREE.Vector3());
      models.position.set(-center.x, -bounds.min.y, -center.z);
      controls.target.set(0, size.y * 0.52, 0);
      const distance = Math.max(2.7, size.y * 1.9);
      cameraAction.current = (angle: number) => {
        perspective.position.set(
          Math.sin(angle) * distance,
          size.y * 0.58,
          Math.cos(angle) * distance,
        );
        controls.update();
        needsRender = true;
      };
      cameraAction.current(initialAngle.current);
      if (!cancelled)
        onReport({
          ready: true,
          compatible,
          message: compatible
            ? "Template preview — approximate fit, not a size recommendation."
            : "Avatar loaded. These templates require the same MakeHuman game-engine skeleton and rest shape. Your avatar can be viewed, but cannot wear these templates.",
        });
    })().catch((error: unknown) => {
      if (!cancelled) {
        models.visible = false;
        onReport({
          ready: false,
          compatible: false,
          message:
            error instanceof Error
              ? error.message
              : "Unable to load the 3D view.",
        });
      }
    });
    return () => {
      cancelled = true;
      abort.abort();
      resize.disconnect();
      renderer.setAnimationLoop(null);
      cameraAction.current = () => {};
      equipmentAction.current = () => {};
      controls.dispose();
      renderer.domElement.removeEventListener("webglcontextlost", contextLost);
      dispose(models);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [avatar, onReport]);
  useEffect(() => {
    equipmentAction.current(equipment.current);
  }, [equipmentKey]);
  useEffect(() => {
    cameraAction.current(camera.angle);
  }, [camera]);
  return <div ref={host} className="fitting-canvas" />;
}
