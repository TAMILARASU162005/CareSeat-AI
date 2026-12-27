"use client";

import React, { useMemo } from "react";

import { CheckIcon } from "@/components/Icons";
import { UI_COPY } from "@/lib/i18n";
import type { ScoredSeat, UiLanguage } from "@/types/careseat";

interface RecommendationsStripProps {
  uiLang: UiLanguage;
  top3: ScoredSeat[];
  backupSeats: ScoredSeat[];
  selectedSeatLabels: string[];
  onToggleSelect: (seatLabel: string) => void;
  onInspectSeat: (seat: ScoredSeat) => void;
  onAutoPickTop2: () => void;
  onClearSelection: () => void;
}

export function RecommendationsStrip({
  uiLang,
  top3,
  backupSeats,
  selectedSeatLabels,
  onToggleSelect,
  onInspectSeat,
  onAutoPickTop2,
  onClearSelection,
}: RecommendationsStripProps) {
  const t = UI_COPY[uiLang];
  const selectedSet = useMemo(
    () => new Set(selectedSeatLabels),
    [selectedSeatLabels]
  );

  const renderCard = (seat: ScoredSeat, badge: string, isBackup = false) => {
    const selected = selectedSet.has(seat.seat_label);

    return (
      <div
        key={seat.seat_label}
        className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
          selected
            ? "border-blue-400 bg-blue-500/15 shadow-[0_0_20px_rgba(59,130,246,0.28)]"
            : isBackup
            ? "border-white/10 bg-black/30 hover:border-white/25"
            : "border-emerald-400/35 bg-emerald-500/[0.07] hover:border-emerald-400/60"
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                isBackup
                  ? "bg-white/10 text-zinc-300"
                  : "bg-emerald-500/20 text-emerald-200"
              }`}
            >
              {badge}
            </span>
            <span className="font-mono text-sm font-bold text-white">
              {seat.score.toFixed(1)}
            </span>
          </div>

          <div className="mt-2 flex items-baseline justify-between">
            <button
              type="button"
              onClick={() => onInspectSeat(seat)}
              className="font-mono text-xl font-bold text-white underline-offset-4 hover:text-blue-300 hover:underline"
            >
              {seat.seat_label}
            </button>
            <span className="text-[11px] text-zinc-400">
              {seat.legroom_cm} cm · {seat.vertical_angle_deg.toFixed(0)}°
            </span>
          </div>

          {seat.reasons_ta[0] && (
            <p className="mt-1.5 line-clamp-2 text-xs text-zinc-300">
              {seat.reasons_ta[0]}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => onToggleSelect(seat.seat_label)}
          className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
            selected
              ? "border-blue-400 bg-blue-500 text-white"
              : "border-white/15 bg-white/[0.06] text-zinc-200 hover:bg-white/15"
          }`}
        >
          {selected && <CheckIcon className="h-3.5 w-3.5" />}
          <span>{selected ? "Selected" : "Toggle Select"}</span>
        </button>
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-white">
            {t.top3Label} & {t.backupLabel}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAutoPickTop2}
            disabled={top3.length === 0}
            className="rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/15 disabled:opacity-40"
          >
            {t.autoPickTop2}
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            disabled={selectedSeatLabels.length === 0}
            className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:text-white disabled:opacity-40"
          >
            {t.clearSelection}
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-emerald-300">
            {t.top3Label}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {top3.map((seat, idx) => renderCard(seat, `#${idx + 1} Best Pick`))}
          </div>
        </div>

        <div className="lg:col-span-5">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
            {t.backupLabel}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {backupSeats.map((seat, idx) =>
              renderCard(seat, `Backup #${idx + 4}`, true)
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
