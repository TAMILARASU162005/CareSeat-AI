"use client";

import React from "react";

import {
  CheckIcon,
  GlareIcon,
  LockIcon,
  ReclinerIcon,
  ScaleIcon,
  SpeakerIcon,
  WheelchairIcon,
} from "@/components/Icons";
import { SeatPovPreview } from "@/components/SeatPovPreview";
import { UI_COPY } from "@/lib/i18n";
import type {
  AudioZoneType,
  ScoredSeat,
  SubScores,
  UiLanguage,
} from "@/types/careseat";

interface SeatInspectorProps {
  uiLang: UiLanguage;
  seat: ScoredSeat | null;
  selected: boolean;
  pinnedForCompare: boolean;
  screenName: string;
  screenWidthFt: number;
  screenHeightFt: number;
  projectionLabel: string;
  onToggleSelect: (seatLabel: string) => void;
  onToggleCompare: (seat: ScoredSeat) => void;
}

const SUB_SCORE_ITEMS: { key: keyof SubScores; label: string }[] = [
  { key: "neck", label: "Neck Ergonomics" },
  { key: "eye", label: "Eye FOV" },
  { key: "posture", label: "Posture & Legroom" },
  { key: "mobility", label: "Mobility & Aisle" },
  { key: "dark_comfort", label: "Dark / Glare Comfort" },
  { key: "accessibility", label: "Accessibility" },
];

const AUDIO_ZONE_LABELS: Record<AudioZoneType, string> = {
  balanced_sweet_spot: "Balanced Dialogue Sweet Spot",
  front_high_spl: "Front High SPL Zone",
  side_surround_near: "Side Surround Speaker Near",
  rear_bass_heavy: "Rear Bass / Back Wall Zone",
};

function barColorClass(value: number): string {
  if (value >= 80) return "bg-emerald-400";
  if (value >= 58) return "bg-amber-400";
  return "bg-rose-500";
}

function gradeBadgeClasses(grade: ScoredSeat["grade"], eligible: boolean): string {
  if (!eligible) {
    return "border-zinc-700 bg-zinc-800/80 text-zinc-300";
  }
  if (grade === "best") {
    return "border-emerald-400/50 bg-emerald-500/20 text-emerald-200";
  }
  if (grade === "moderate") {
    return "border-amber-400/50 bg-amber-500/20 text-amber-200";
  }
  return "border-rose-500/50 bg-rose-500/20 text-rose-200";
}

export function SeatInspector({
  uiLang,
  seat,
  selected,
  pinnedForCompare,
  screenName,
  screenWidthFt,
  screenHeightFt,
  projectionLabel,
  onToggleSelect,
  onToggleCompare,
}: SeatInspectorProps) {
  const t = UI_COPY[uiLang];

  if (!seat) {
    return (
      <aside className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-zinc-400 backdrop-blur-xl lg:sticky lg:top-24">
        {t.inspectorEmpty}
      </aside>
    );
  }

  return (
    <aside className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-xl lg:sticky lg:top-24">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-2xl font-bold text-white">
              {seat.seat_label}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${gradeBadgeClasses(
                seat.grade,
                seat.eligible
              )}`}
            >
              {seat.grade}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-400">
            Row {seat.row_label} · Seat {seat.seat_number} ·{" "}
            {seat.dist_to_screen_m.toFixed(1)}m from screen
          </p>
        </div>

        <div className="text-right">
          <p className="font-mono text-3xl font-bold text-white">
            {seat.score.toFixed(1)}
          </p>
          <p className="text-[11px] text-zinc-400">/ 100</p>
        </div>
      </div>

      {!seat.eligible && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-zinc-700 bg-zinc-900/90 p-3 text-xs text-zinc-300">
          <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
          <span>{t.ineligibleNotice}</span>
        </div>
      )}

      {/* Feature + Acoustic Tags */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {seat.is_wheelchair_bay && (
          <span className="inline-flex items-center gap-1 rounded-full border border-blue-400/40 bg-blue-500/15 px-2.5 py-0.5 text-[11px] text-blue-200">
            <WheelchairIcon className="h-3 w-3" />
            Wheelchair Bay
          </span>
        )}
        {seat.is_companion_seat && (
          <span className="rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-0.5 text-[11px] text-sky-200">
            Companion Seat
          </span>
        )}
        {seat.is_recliner && (
          <span className="inline-flex items-center gap-1 rounded-full border border-purple-400/40 bg-purple-500/15 px-2.5 py-0.5 text-[11px] text-purple-200">
            <ReclinerIcon className="h-3 w-3" />
            Recliner
          </span>
        )}
        {seat.is_level_entry && (
          <span className="rounded-full border border-blue-400/30 bg-blue-500/10 px-2.5 py-0.5 text-[11px] text-blue-200">
            Level Entry (Row {seat.row_label})
          </span>
        )}
        {seat.is_aisle && (
          <span className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[11px] text-zinc-200">
            Aisle
          </span>
        )}
        {seat.has_glare_risk && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] text-amber-200">
            <GlareIcon className="h-3 w-3" />
            Exit LED Glare Risk
          </span>
        )}
        <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] text-cyan-200">
          <SpeakerIcon className="h-3 w-3" />
          {AUDIO_ZONE_LABELS[seat.audio_zone]} ({seat.audio_score.toFixed(0)})
        </span>
      </div>

      {/* Feature #1: Simulated 3D POV Preview */}
      <SeatPovPreview
        uiLang={uiLang}
        seat={seat}
        screenName={screenName}
        screenWidthFt={screenWidthFt}
        screenHeightFt={screenHeightFt}
        projectionLabel={projectionLabel}
      />

      {/* Viewing Angles & Legroom */}
      <div className="mt-4">
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
          {t.anglesLabel}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-white/10 bg-black/35 p-2.5">
            <p className="text-[11px] text-zinc-400">Vertical Angle</p>
            <p className="font-mono text-sm font-semibold text-white">
              {seat.vertical_angle_deg.toFixed(1)}°
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/35 p-2.5">
            <p className="text-[11px] text-zinc-400">Horizontal FOV</p>
            <p className="font-mono text-sm font-semibold text-white">
              {seat.horizontal_fov_deg.toFixed(1)}°
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/35 p-2.5">
            <p className="text-[11px] text-zinc-400">Off-Axis Turn</p>
            <p className="font-mono text-sm font-semibold text-white">
              {seat.off_axis_turn_deg.toFixed(1)}°
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/35 p-2.5">
            <p className="text-[11px] text-zinc-400">Legroom</p>
            <p className="font-mono text-sm font-semibold text-white">
              {seat.legroom_cm} cm
            </p>
          </div>
        </div>
      </div>

      {/* 6 Sub-Score Bars */}
      <div className="mt-4">
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
          {t.subScoresLabel}
        </p>
        <div className="space-y-2">
          {SUB_SCORE_ITEMS.map(({ key, label }) => {
            const val = seat.sub_scores[key];
            return (
              <div key={key}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="text-zinc-300">{label}</span>
                  <span className="font-mono font-semibold text-white">
                    {val.toFixed(1)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColorClass(
                      val
                    )}`}
                    style={{ width: `${Math.max(0, Math.min(100, val))}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tamil Comfort Reasons */}
      <div className="mt-4">
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
          {t.reasonsTaLabel}
        </p>
        <ul className="space-y-1.5">
          {seat.reasons_ta.map((reason, idx) => (
            <li
              key={idx}
              className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs leading-relaxed text-zinc-200"
            >
              • {reason}
            </li>
          ))}
        </ul>
      </div>

      {/* Action Buttons: Select + Pin for A/B Comparison */}
      <div className="mt-5 flex flex-col gap-2">
        <button
          type="button"
          disabled={!seat.eligible}
          onClick={() => onToggleSelect(seat.seat_label)}
          className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            !seat.eligible
              ? "cursor-not-allowed border border-zinc-800 bg-zinc-900 text-zinc-500"
              : selected
              ? "border border-emerald-400/60 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30"
              : "bg-blue-500 text-white shadow-[0_0_20px_rgba(59,130,246,0.4)] hover:bg-blue-400"
          }`}
        >
          {selected && <CheckIcon className="h-4 w-4" />}
          <span>{selected ? t.selectedSeat : t.selectSeat}</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleCompare(seat)}
          className={`flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition ${
            pinnedForCompare
              ? "border-indigo-400/70 bg-indigo-500/20 text-indigo-100"
              : "border-white/15 bg-white/[0.05] text-zinc-200 hover:bg-white/15"
          }`}
        >
          <ScaleIcon className="h-3.5 w-3.5" />
          <span>{pinnedForCompare ? t.comparePinnedBtn : t.comparePinBtn}</span>
        </button>
      </div>
    </aside>
  );
}
