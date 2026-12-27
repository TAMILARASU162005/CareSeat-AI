"use client";

import React from "react";

import { ScaleIcon, XIcon } from "@/components/Icons";
import type { ScoredSeat, SubScores, UiLanguage } from "@/types/careseat";

interface SeatComparatorProps {
  uiLang: UiLanguage;
  compareSeats: ScoredSeat[];
  topBestSeat: ScoredSeat | null;
  onPinTopBest: () => void;
  onRemoveSeat: (seatLabel: string) => void;
  onClearAll: () => void;
  onInspectSeat: (seat: ScoredSeat) => void;
}

const FACTOR_LABELS: { key: keyof SubScores; label: string }[] = [
  { key: "neck", label: "Neck" },
  { key: "eye", label: "Eye FOV" },
  { key: "posture", label: "Posture" },
  { key: "mobility", label: "Mobility" },
  { key: "dark_comfort", label: "Dark / Glare" },
  { key: "accessibility", label: "Access" },
];

export function SeatComparator({
  uiLang,
  compareSeats,
  topBestSeat,
  onPinTopBest,
  onRemoveSeat,
  onClearAll,
  onInspectSeat,
}: SeatComparatorProps) {
  if (compareSeats.length === 0) {
    return null;
  }

  const [seatA, seatB] = compareSeats;

  return (
    <section className="rounded-2xl border border-indigo-400/35 bg-gradient-to-br from-indigo-500/[0.08] via-black/45 to-blue-500/[0.05] p-5 backdrop-blur-xl sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ScaleIcon className="h-5 w-5 text-indigo-300" />
          <div>
            <h3 className="text-base font-bold text-white">
              {uiLang === "ta"
                ? "இருக்கை ஒப்பீடு (Seat A vs B)"
                : "Side-by-Side Seat Comparator (Seat A vs B)"}
            </h3>
            <p className="text-xs text-zinc-400">
              Compare viewing angles, legroom, audio score, and ergonomic deltas
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {compareSeats.length === 1 &&
            topBestSeat &&
            topBestSeat.seat_label !== seatA.seat_label && (
              <button
                type="button"
                onClick={onPinTopBest}
                className="rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
              >
                Compare vs #1 ({topBestSeat.seat_label})
              </button>
            )}
          <button
            type="button"
            onClick={onClearAll}
            className="rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white"
          >
            Clear
          </button>
        </div>
      </div>

      {!seatB ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/40 p-4 text-xs text-zinc-300">
          <span>
            Seat A pinned:{" "}
            <strong className="font-mono text-white">{seatA.seat_label}</strong>{" "}
            ({seatA.score.toFixed(1)}/100). Select any second seat and click{" "}
            <em>Compare (Pin A/B)</em> in the inspector!
          </span>
          <button
            type="button"
            onClick={() => onRemoveSeat(seatA.seat_label)}
            className="rounded-lg border border-white/10 px-2.5 py-1 text-zinc-400 hover:text-white"
          >
            Unpin {seatA.seat_label}
          </button>
        </div>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {[seatA, seatB].map((seat, idx) => {
            const other = idx === 0 ? seatB : seatA;
            const delta = seat.score - other.score;
            const isBetter = delta > 0.05;

            return (
              <div
                key={seat.seat_label}
                className={`rounded-xl border p-4 ${
                  isBetter
                    ? "border-emerald-400/50 bg-emerald-500/[0.07]"
                    : "border-white/10 bg-black/45"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectSeat(seat)}
                      className="font-mono text-xl font-bold text-white hover:text-blue-300 hover:underline"
                    >
                      {seat.seat_label}
                    </button>
                    <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-200">
                      Seat {idx === 0 ? "A" : "B"}
                    </span>
                    {Math.abs(delta) >= 0.1 && (
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                          delta > 0
                            ? "bg-emerald-500/25 text-emerald-200"
                            : "bg-rose-500/20 text-rose-200"
                        }`}
                      >
                        {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-2xl font-bold text-white">
                      {seat.score.toFixed(1)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveSeat(seat.seat_label)}
                      className="rounded-md border border-white/10 bg-white/[0.05] p-1 text-zinc-400 hover:text-white"
                      aria-label={`Remove ${seat.seat_label}`}
                    >
                      <XIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-lg border border-white/10 bg-black/40 p-2">
                    <p className="text-[10px] text-zinc-400">Neck Tilt</p>
                    <p className="font-mono text-xs font-bold text-white">
                      {seat.vertical_angle_deg.toFixed(1)}°
                    </p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/40 p-2">
                    <p className="text-[10px] text-zinc-400">Side Turn</p>
                    <p className="font-mono text-xs font-bold text-white">
                      {seat.off_axis_turn_deg.toFixed(1)}°
                    </p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/40 p-2">
                    <p className="text-[10px] text-zinc-400">Legroom</p>
                    <p className="font-mono text-xs font-bold text-white">
                      {seat.legroom_cm} cm
                    </p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/40 p-2">
                    <p className="text-[10px] text-zinc-400">Audio</p>
                    <p className="font-mono text-xs font-bold text-cyan-200">
                      {seat.audio_score.toFixed(0)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {FACTOR_LABELS.map(({ key, label }) => {
                    const val = seat.sub_scores[key];
                    const diff = val - other.sub_scores[key];
                    return (
                      <div key={key} className="text-[11px]">
                        <div className="flex items-center justify-between text-zinc-300">
                          <span>{label}</span>
                          <span className="font-mono font-semibold text-white">
                            {val.toFixed(0)}
                            {Math.abs(diff) >= 1 && (
                              <span
                                className={`ml-1 text-[10px] ${
                                  diff > 0 ? "text-emerald-300" : "text-rose-300"
                                }`}
                              >
                                ({diff > 0 ? "+" : ""}
                                {diff.toFixed(0)})
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
