"use client";
import type { Pose } from "@/lib/outfit-layout";

export function TuckControls({
  pose,
  onChange,
  disabled = false,
}: {
  pose: Pose;
  onChange: (pose: Pose) => void;
  disabled?: boolean;
}) {
  return (
    <div className="tuck-controls">
      <label>
        Partial tuck
        <select
          aria-label="Partial tuck"
          disabled={disabled}
          value={pose.tuck?.side ?? "none"}
          onChange={(event) =>
            onChange({
              ...pose,
              tuck:
                event.target.value === "none"
                  ? undefined
                  : {
                      side: event.target.value as "left" | "right",
                      split: pose.tuck?.split ?? 50,
                    },
            })
          }
        >
          <option value="none">No tuck</option>
          <option value="left">Left side in front</option>
          <option value="right">Right side in front</option>
        </select>
      </label>
      {pose.tuck && (
        <label>
          Divider <output>{Math.round(pose.tuck.split)}%</output>
          <input
            aria-label="Tuck divider"
            type="range"
            min="0"
            max="100"
            value={pose.tuck.split}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                ...pose,
                tuck: { ...pose.tuck!, split: Number(event.target.value) },
              })
            }
          />
        </label>
      )}
    </div>
  );
}
