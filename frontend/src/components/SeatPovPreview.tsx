"use client";

import React, { useEffect, useState } from "react";

import { EyeIcon, GlareIcon, XIcon } from "@/components/Icons";
import type { ScoredSeat, UiLanguage } from "@/types/careseat";

interface SeatPovPreviewProps {
  uiLang: UiLanguage;
  seat: ScoredSeat;
  screenName: string;
  screenWidthFt: number;
  screenHeightFt: number;
  projectionLabel: string;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function PovStage({
  seat,
  screenName,
  screenWidthFt,
  screenHeightFt,
  projectionLabel,
  large = false,
}: Omit<SeatPovPreviewProps, "uiLang"> & { large?: boolean }) {
  const aspectRatio = clamp(screenWidthFt / Math.max(1, screenHeightFt), 1.4, 2.45);
  // FOV drives apparent size of screen in camera viewport
  const fovWidthPct = clamp((seat.horizontal_fov_deg / 58) * 62, 30, 92);
  // Positive vertical_angle_deg means looking upward -> tilt screen backwards (positive rotateX)
  const tiltXDeg = clamp((seat.vertical_angle_deg - 15) * 0.65, -4, 24);
  // Side seat looking toward center creates trapezoidal perspective yaw
  const sideSign = seat.lateral_offset_m >= 0 ? -1 : 1;
  const yawYDeg = sideSign * clamp(seat.off_axis_turn_deg * 0.72, 0, 22);
  const horizontalShiftPx = -clamp(seat.lateral_offset_m * 3.8, -32, 32);

  const exitOnRight = seat.lateral_offset_m >= 0;

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-white/15 bg-gradient-to-b from-[#04060b] via-[#090d18] to-[#121626] ${
        large ? "h-72 sm:h-96" : "h-44"
      }`}
    >
      {/* Subtle overhead projector beam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-blue-500/15 to-transparent"
      />

      {/* Simulated floor grid receding to the screen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 opacity-40"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(59,130,246,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(59,130,246,0.16) 1px, transparent 1px)",
          backgroundSize: "24px 20px",
          transform: "perspective(360px) rotateX(68deg)",
          transformOrigin: "bottom center",
        }}
      />

      {/* Exit LED glare glow on nearest wall if edge front-mid seat */}
      {seat.has_glare_risk && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-4 w-16 blur-xl ${
            exitOnRight ? "right-0 bg-emerald-400/35" : "left-0 bg-emerald-400/35"
          }`}
        />
      )}
      {seat.has_glare_risk && (
        <div
          className={`absolute bottom-10 z-20 flex items-center gap-1 rounded border border-emerald-400/60 bg-emerald-500/25 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-emerald-200 ${
            exitOnRight ? "right-2" : "left-2"
          }`}
        >
          <GlareIcon className="h-2.5 w-2.5" />
          EXIT LED
        </div>
      )}

      {/* 3D Perspective Viewport */}
      <div
        className="relative z-10 flex h-full w-full items-center justify-center px-4 pb-5"
        style={{ perspective: large ? "880px" : "560px" }}
      >
        <div
          className="relative flex flex-col items-center justify-center rounded-md border-2 border-blue-300/75 bg-gradient-to-br from-sky-900/55 via-indigo-950/85 to-rose-950/45 shadow-[0_0_32px_rgba(59,130,246,0.45)] transition-all duration-300"
          style={{
            width: `${fovWidthPct}%`,
            aspectRatio: `${aspectRatio}`,
            maxHeight: large ? "72%" : "68%",
            transform: `translateX(${horizontalShiftPx}px) rotateX(${tiltXDeg.toFixed(
              1
            )}deg) rotateY(${yawYDeg.toFixed(1)}deg)`,
          }}
        >
          {/* Cinema frame crosshair */}
          <div className="absolute inset-2 rounded border border-white/15" />
          <p className="px-2 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-blue-100/95">
            {screenName}
          </p>
          <p className="mt-0.5 font-mono text-[9px] text-zinc-300/90">
            {screenWidthFt}×{screenHeightFt} ft · {projectionLabel}
          </p>
        </div>
      </div>

      {/* Silhouette foreground heads / armrests cue */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center justify-between border-t border-white/10 bg-black/75 px-3 py-1.5 text-[10px] text-zinc-300">
        <span>
          Seat <strong className="font-mono text-white">{seat.seat_label}</strong> ·{" "}
          {seat.dist_to_screen_m.toFixed(1)}m away
        </span>
        <span className="font-mono text-blue-300">
          FOV {seat.horizontal_fov_deg.toFixed(0)}° · Tilt {seat.vertical_angle_deg.toFixed(0)}°
        </span>
      </div>
    </div>
  );
}

export function SeatPovPreview({
  uiLang,
  seat,
  screenName,
  screenWidthFt,
  screenHeightFt,
  projectionLabel,
}: SeatPovPreviewProps) {
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  const neckBadge =
    seat.vertical_angle_deg <= 20
      ? {
          text: uiLang === "ta" ? "சிறந்த கழுத்து கோணம்" : "Ideal Neck Angle",
          cls: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
        }
      : seat.vertical_angle_deg <= 35
      ? {
          text: uiLang === "ta" ? "சிறிது மேல் பார்வை" : "Mild Upward Tilt",
          cls: "border-amber-400/40 bg-amber-500/15 text-amber-200",
        }
      : {
          text: uiLang === "ta" ? "கழுத்து அழுத்தம் (>35°)" : "Look-Up Strain (>35°)",
          cls: "border-rose-400/40 bg-rose-500/15 text-rose-200",
        };

  const turnBadge =
    seat.off_axis_turn_deg <= 12
      ? {
          text: uiLang === "ta" ? "நேர் பார்வை" : "Centered Sightline",
          cls: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
        }
      : {
          text:
            uiLang === "ta"
              ? `பக்க திருப்பம் ${seat.off_axis_turn_deg.toFixed(0)}°`
              : `Side Turn ${seat.off_axis_turn_deg.toFixed(0)}°`,
          cls:
            seat.off_axis_turn_deg > 24
              ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
              : "border-amber-400/40 bg-amber-500/15 text-amber-200",
        };

  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-zinc-400">
          <EyeIcon className="h-3.5 w-3.5 text-blue-400" />
          <span>View From Your Seat (3D POV)</span>
        </p>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="rounded-md border border-blue-400/40 bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-200 transition hover:bg-blue-500/25"
        >
          Expand 3D POV
        </button>
      </div>

      <PovStage
        seat={seat}
        screenName={screenName}
        screenWidthFt={screenWidthFt}
        screenHeightFt={screenHeightFt}
        projectionLabel={projectionLabel}
      />

      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${neckBadge.cls}`}>
          {neckBadge.text}
        </span>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${turnBadge.cls}`}>
          {turnBadge.text}
        </span>
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl border border-white/15 bg-[#0a0d15] p-5 shadow-[0_0_50px_rgba(59,130,246,0.3)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h4 className="text-base font-bold text-white">
                  Simulated View From Seat {seat.seat_label} · {screenName}
                </h4>
                <p className="text-xs text-zinc-400">
                  Scaled from {screenWidthFt}×{screenHeightFt} ft screen geometry
                  ({seat.dist_to_screen_m.toFixed(1)}m sightline)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-white/10 bg-white/[0.06] p-1.5 text-zinc-300 hover:text-white"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>

            <PovStage
              seat={seat}
              screenName={screenName}
              screenWidthFt={screenWidthFt}
              screenHeightFt={screenHeightFt}
              projectionLabel={projectionLabel}
              large
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
              <div className="flex flex-wrap gap-2">
                <span className={`rounded-full border px-2.5 py-0.5 font-medium ${neckBadge.cls}`}>
                  {neckBadge.text} ({seat.vertical_angle_deg.toFixed(1)}°)
                </span>
                <span className={`rounded-full border px-2.5 py-0.5 font-medium ${turnBadge.cls}`}>
                  {turnBadge.text}
                </span>
                {seat.has_glare_risk && (
                  <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-200">
                    Edge Exit LED Glare Zone
                  </span>
                )}
              </div>
              <span className="text-[11px] text-zinc-500">
                Simulated optical estimate — real seat row elevation may vary
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
