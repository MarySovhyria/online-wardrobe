"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import {
  supabase,
  labels,
  type Clothing,
  type Outfit,
  type Category,
} from "@/lib/supabase";
import {
  inspectAvatarGLB,
  MAX_AVATAR_BYTES,
  measurementFields,
  validateMeasurements,
  templates,
  type Measurements,
  type TemplateId,
} from "@/lib/fitting-room-model";
import type { ViewerReport } from "./fitting-room-viewer";
const Viewer = dynamic(() => import("./fitting-room-viewer"), {
  ssr: false,
  loading: () => <p role="status">Starting 3D viewer…</p>,
});

type Avatar = {
  id: string;
  user_id: string;
  model_path: string;
  measurements: Measurements;
  skeleton_version: string;
};
const initialReport: ViewerReport = {
  ready: false,
  compatible: false,
  message: "Starting 3D viewer…",
};
export default function FittingRoom({
  userId,
  items,
  outfits,
  on2D,
}: {
  userId: string;
  items: Clothing[];
  outfits: Outfit[];
  on2D: (ids?: string[], outfitId?: string) => void;
}) {
  const [record, setRecord] = useState<Avatar | null>(null);
  const [avatar, setAvatar] = useState<ArrayBuffer>();
  const [candidate, setCandidate] = useState<File>();
  const [measurements, setMeasurements] = useState<Measurements>({});
  const [equipment, setEquipment] = useState<TemplateId[]>(
    templates.map((template) => template.id),
  );
  const [camera, setCamera] = useState({ angle: 0, revision: 0 });
  const [report, setReport] = useState(initialReport);
  const [loading, setLoading] = useState(true);
  const [databaseReady, setDatabaseReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<Category | "all">("all");
  const [retry, setRetry] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const savedBuffer = useRef<ArrayBuffer | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase!
        .from("user_avatars")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (error)
        throw new Error(
          `Avatar storage is unavailable. Apply supabase/migrations/20261128_fitting_room.sql if it has not been installed. ${error.message}`,
        );
      if (cancelled) return;
      setDatabaseReady(true);
      if (data) {
        const profile = data as Avatar;
        setRecord(profile);
        setMeasurements(profile.measurements);
        const { data: model, error: downloadError } = await supabase!.storage
          .from("avatars")
          .download(profile.model_path);
        if (downloadError) throw downloadError;
        const buffer = await model.arrayBuffer();
        inspectAvatarGLB(buffer);
        if (cancelled) return;
        savedBuffer.current = buffer;
        setAvatar(buffer);
      }
    })()
      .catch((error: unknown) => {
        if (!cancelled)
          setError(
            error instanceof Error
              ? error.message
              : "Your avatar could not load.",
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      savedBuffer.current = undefined;
    };
  }, [userId]);

  async function choose(file?: File) {
    if (!file) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (
        !file.name.toLowerCase().endsWith(".glb") ||
        file.size > MAX_AVATAR_BYTES
      )
        throw new Error("Choose a self-contained .glb file up to 15 MiB.");
      const buffer = await file.arrayBuffer();
      inspectAvatarGLB(buffer);
      setReport(initialReport);
      setCandidate(file);
      setAvatar(buffer);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to read the model.",
      );
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function save() {
    setBusy(true);
    setError("");
    setNotice("");
    let uploaded: string | undefined;
    let committed = false;
    try {
      const values = validateMeasurements(measurements);
      let model: Blob | undefined = candidate;
      let buffer = avatar;
      if (!record && !candidate) {
        const response = await fetch("/fitting-room/reference-avatar.glb", {
          cache: "force-cache",
        });
        if (!response.ok)
          throw new Error("The reference avatar could not load. Try again.");
        buffer = await response.arrayBuffer();
        inspectAvatarGLB(buffer);
        model = new Blob([buffer], { type: "model/gltf-binary" });
      }
      const path = model
        ? `${userId}/${crypto.randomUUID()}.glb`
        : record?.model_path;
      if (!path) throw new Error("Choose an avatar first.");
      if (model) {
        const { error } = await supabase!.storage
          .from("avatars")
          .upload(path, model, {
            contentType: "model/gltf-binary",
            upsert: false,
            cacheControl: "3600",
          });
        if (error) throw error;
        uploaded = path;
      }
      const { data, error } = await supabase!
        .from("user_avatars")
        .upsert(
          {
            user_id: userId,
            model_path: path,
            measurements: values,
            skeleton_version: report.compatible
              ? "makehuman-game-engine-v1"
              : "custom",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        )
        .select()
        .single();
      if (error) throw error;
      committed = true;
      const oldPath = record?.model_path;
      setRecord(data as Avatar);
      savedBuffer.current = buffer;
      setAvatar(buffer);
      setCandidate(undefined);
      setNotice("Avatar saved to your account.");
      if (oldPath && oldPath !== path) {
        const { error: cleanupError } = await supabase!.storage
          .from("avatars")
          .remove([oldPath]);
        if (cleanupError)
          setNotice(
            "Avatar saved, but its previous file could not be removed. Remove that unused file from the private avatars bucket when possible.",
          );
      }
    } catch (error) {
      let cleanup = "";
      if (uploaded && !committed) {
        const { error } = await supabase!.storage
          .from("avatars")
          .remove([uploaded]);
        if (error)
          cleanup =
            " The unused upload could not be removed from your private avatar storage.";
      }
      setError(
        (error instanceof Error
          ? error.message
          : "Avatar could not be saved.") + cleanup,
      );
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (
      !record ||
      !window.confirm(
        "Remove your saved avatar? Your clothing and outfits will remain.",
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error } = await supabase!
        .from("user_avatars")
        .delete()
        .eq("id", record.id)
        .eq("user_id", userId);
      if (error) throw error;
      const old = record.model_path;
      setRecord(null);
      setAvatar(undefined);
      setCandidate(undefined);
      setMeasurements({});
      savedBuffer.current = undefined;
      const { error: cleanup } = await supabase!.storage
        .from("avatars")
        .remove([old]);
      setNotice(
        cleanup
          ? "Avatar removed from your profile, but its file could not be deleted. Remove the unused private file in Supabase Storage."
          : "Avatar removed. Showing the shared reference model.",
      );
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not remove the avatar.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="fitting-room">
      <div className="fitting-intro">
        <p>
          Browser-only fitting room · Phase 1. These are reusable T-shirt and
          trouser templates, not reconstructions of your wardrobe photos.
          Measurements are saved for future fitting; they do not yet change the
          mesh.
        </p>
        <button className="button secondary" onClick={() => on2D()}>
          Open 2D outfit studio
        </button>
      </div>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice success" role="status">
          {notice}
        </div>
      )}
      <div className="fitting-layout">
        <div className="fitting-stage">
          <p className="eyebrow">
            {candidate
              ? "UNSAVED AVATAR PREVIEW"
              : record
                ? "YOUR AVATAR"
                : "SHARED REFERENCE · NOT YOUR BODY"}
          </p>
          {!loading && (!record || avatar) && (
            <Viewer
              key={retry}
              avatar={avatar}
              equipped={equipment}
              camera={camera}
              onReport={setReport}
            />
          )}
          <p role="status">
            {loading
              ? "Loading your avatar profile…"
              : record && !avatar
                ? "Your saved model could not load. Upload a replacement or remove the saved avatar to use the reference."
                : report.message}
          </p>
          <div className="form-row">
            <button
              type="button"
              className="button primary"
              disabled={busy || loading || !databaseReady || !report.ready}
              onClick={() => void save()}
            >
              {busy ? "Working…" : "Save avatar"}
            </button>
          </div>
          {!record && !candidate && (
            <p className="subtitle">
              Save this reference character as your avatar, or upload a personal
              model below. Saving does not customise its body shape.
            </p>
          )}
          <div className="fitting-camera" aria-label="Camera views">
            {[
              ["Front", 0],
              ["Right", Math.PI / 2],
              ["Back", Math.PI],
              ["Left", -Math.PI / 2],
            ].map(([label, angle]) => (
              <button
                key={label}
                className="button secondary"
                type="button"
                onClick={() =>
                  setCamera((previous) => ({
                    angle: Number(angle),
                    revision: previous.revision + 1,
                  }))
                }
              >
                {label}
              </button>
            ))}
            <button
              className="button secondary"
              onClick={() => {
                setCamera((previous) => ({
                  angle: 0,
                  revision: previous.revision + 1,
                }));
                setEquipment(templates.map((template) => template.id));
              }}
            >
              Reset view
            </button>
            <button
              className="button secondary"
              onClick={() => setRetry((previous) => previous + 1)}
            >
              Reload 3D
            </button>
          </div>
          <p className="subtitle">
            Drag to rotate 360°. Pinch or scroll to zoom. Fit is approximate;
            body-shape adaptation and collision correction are not implemented
            yet. Supported models hide tagged skin beneath opaque garments.
          </p>
        </div>
        <div className="fitting-panel">
          <section>
            <h2>Try the templates</h2>
            <p>
              Equipped pieces follow the compatible avatar skeleton. Different
              body shapes may clip; this is not a fit or sizing prediction.
            </p>
            <div className="fitting-equipment">
              {templates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  className="button secondary"
                  disabled={!report.ready || !report.compatible}
                  aria-pressed={equipment.includes(template.id)}
                  onClick={() =>
                    setEquipment((previous) =>
                      previous.includes(template.id)
                        ? previous.filter((id) => id !== template.id)
                        : [...previous, template.id],
                    )
                  }
                >
                  {equipment.includes(template.id) ? "Remove" : "Equip"}{" "}
                  {template.name}
                </button>
              ))}
            </div>
          </section>
          <details className="avatar-settings" open={!record}>
            <summary>My avatar · {record ? "saved" : "set up"}</summary>
            <p>
              Upload a full-body rigged GLB in metres, Y up, neutral pose, with
              embedded textures (15 MiB maximum). Personal models can be created
              once in MakeHuman/MPFB or Blender.{" "}
              <a
                href="/fitting-room/ASSETS.md"
                target="_blank"
                rel="noreferrer"
              >
                Model compatibility guide
              </a>
              .
            </p>
            <label className="field">
              Choose avatar GLB
              <input
                ref={fileInput}
                type="file"
                accept=".glb,model/gltf-binary"
                disabled={busy || loading}
                onChange={(event) => void choose(event.target.files?.[0])}
              />
            </label>
            {candidate && (
              <p>
                Previewing {candidate.name}. Review it before saving.{" "}
                <button
                  className="inline-link"
                  disabled={busy}
                  onClick={() => {
                    setCandidate(undefined);
                    setAvatar(savedBuffer.current);
                    setReport(initialReport);
                  }}
                >
                  Discard preview
                </button>
              </p>
            )}
            <details>
              <summary>Optional body measurements</summary>
              <p>
                Measurements are entered manually, not estimated from photos.
              </p>
              <div className="avatar-measurements">
                {measurementFields.map(([key, label, unit, min, max]) => (
                  <label className="field" key={key}>
                    {label} ({unit})
                    <input
                      type="number"
                      min={min}
                      max={max}
                      step="0.1"
                      disabled={busy}
                      value={measurements[key] ?? ""}
                      onChange={(event) =>
                        setMeasurements((previous) => ({
                          ...previous,
                          [key]:
                            event.target.value === ""
                              ? undefined
                              : Number(event.target.value),
                        }))
                      }
                    />
                  </label>
                ))}
              </div>
            </details>
            <div className="form-row">
              {record && (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy || loading}
                  onClick={() => void remove()}
                >
                  Remove saved avatar
                </button>
              )}
            </div>
          </details>
          <details>
            <summary>Your wardrobe · 2D</summary>
            <p>
              Photo-to-template generation is not available in Phase 1. Your
              original clothing remains fully usable in 2D.
            </p>
            <label className="field">
              Clothing category
              <select
                value={filter}
                onChange={(event) =>
                  setFilter(event.target.value as Category | "all")
                }
              >
                <option value="all">All categories</option>
                {Object.entries(labels).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div className="fitting-wardrobe">
              {items
                .filter((item) => filter === "all" || item.category === filter)
                .map((item) => (
                  <button
                    className="button secondary"
                    key={item.id}
                    onClick={() => on2D([item.id])}
                  >
                    {item.name} · Open in 2D
                  </button>
                ))}
              {!items.length && (
                <p>
                  Your wardrobe is empty. Add clothing from the main navigation.
                </p>
              )}
            </div>
          </details>
          {!!outfits.length && (
            <details>
              <summary>Saved outfits · 2D</summary>
              <p>
                These outfits contain photographs, not generated meshes. Open
                them in the 2D studio.
              </p>
              {outfits.map((outfit) => (
                <button
                  className="button secondary"
                  key={outfit.id}
                  onClick={() =>
                    on2D(
                      outfit.outfit_items.map((item) => item.clothing_item_id),
                      outfit.id,
                    )
                  }
                >
                  {outfit.name} · 2D
                </button>
              ))}
            </details>
          )}
        </div>
      </div>
    </section>
  );
}
