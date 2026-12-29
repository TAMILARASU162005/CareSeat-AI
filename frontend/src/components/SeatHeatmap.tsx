"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

import {
  AisleIcon,
  CompanionIcon,
  GlareIcon,
  LockIcon,
  ReclinerIcon,
  SpeakerIcon,
  WheelchairIcon,
} from "@/components/Icons";
import { UI_COPY } from "@/lib/i18n";
import type {
  HeatmapLayer,
  LayoutSource,
  ScoredSeat,
  UiLanguage,
} from "@/types/careseat";

interface SeatHeatmapProps {
  uiLang: UiLanguage;
  seats: ScoredSeat[];
  maxCols: number;
  aisleAfterCols: number[];
  screenName: string;
  capacity: number;
  capacityVerified: boolean;
  screenWidthFt: number;
  screenHeightFt: number;
  audioSystem: string;
  projectionLabel: string;
  layoutSource: LayoutSource;
  heatmapLayer: HeatmapLayer;
  onChangeHeatmapLayer: (layer: HeatmapLayer) => void;
  loading: boolean;
  inspectedSeatLabel: string | null;
  selectedSeatLabels: string[];
  groupHighlightSeatLabels?: string[];
  onInspectSeat: (seat: ScoredSeat) => void;
}

function getSeatTileClasses(
  seat: ScoredSeat,
  inspected: boolean,
  inGroupHighlight: boolean,
  layer: HeatmapLayer
): string {
  const ring = inspected
    ? "ring-2 ring-blue-400 ring-offset-1 ring-offset-[#06070b] scale-[1.06] z-20"
    : inGroupHighlight
    ? "ring-2 ring-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.65)] z-10"
    : "hover:scale-[1.04]";

  if (layer === "audio") {
    if (seat.audio_zone === "balanced_sweet_spot") {
      return `border-cyan-400/65 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30 ${ring}`;
    }
    if (seat.audio_zone === "front_high_spl") {
      return `border-amber-400/55 bg-amber-500/18 text-amber-100 hover:bg-amber-500/28 ${ring}`;
    }
    if (seat.audio_zone === "side_surround_near") {
      return `border-indigo-400/55 bg-indigo-500/20 text-indigo-100 hover:bg-indigo-500/30 ${ring}`;
    }
    return `border-purple-400/55 bg-purple-500/20 text-purple-100 hover:bg-purple-500/30 ${ring}`;
  }

  if (!seat.eligible) {
    return `border-zinc-800 bg-zinc-900/85 text-zinc-500 ${ring}`;
  }
  if (seat.grade === "best") {
    return `border-emerald-400/55 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30 ${ring}`;
  }
  if (seat.grade === "moderate") {
    return `border-amber-400/55 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30 ${ring}`;
  }
  return `border-rose-500/55 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30 ${ring}`;
}

export function SeatHeatmap({
  uiLang,
  seats,
  maxCols,
  aisleAfterCols,
  screenName,
  capacity,
  capacityVerified,
  screenWidthFt,
  screenHeightFt,
  audioSystem,
  projectionLabel,
  layoutSource,
  heatmapLayer,
  onChangeHeatmapLayer,
  loading,
  inspectedSeatLabel,
  selectedSeatLabels,
  groupHighlightSeatLabels = [],
  onInspectSeat,
}: SeatHeatmapProps) {
  const t = UI_COPY[uiLang];
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [manualScale, setManualScale] = useState<number | null>(null);
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setViewportWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const effectiveMaxCols = Math.max(maxCols || 12, 1);
  const compactMode = effectiveMaxCols > 14;
  const baseTileW = compactMode ? 36 : 44;
  const baseTileH = compactMode ? 40 : 48;

  const fitScale = useMemo(() => {
    if (viewportWidth <= 0) return 1;
    const rowLabelWidth = 44;
    const seatGaps = (effectiveMaxCols - 1) * 4;
    const aisleExtra = aisleAfterCols.length * 14;
    const naturalWidth =
      rowLabelWidth + effectiveMaxCols * baseTileW + seatGaps + aisleExtra + 16;
    const ratio = (viewportWidth - 8) / Math.max(naturalWidth, 1);
    return Math.max(0.45, Math.min(1.0, Number(ratio.toFixed(2))));
  }, [viewportWidth, effectiveMaxCols, baseTileW, aisleAfterCols.length]);

  const activeScale = manualScale ?? fitScale;

  const clampZoom = (val: number) =>
    Math.max(0.45, Math.min(1.75, Number(val.toFixed(2))));

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartRef.current = {
        dist: Math.hypot(dx, dy),
        scale: activeScale,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (pinchStartRef.current.dist > 10) {
        const ratio = dist / pinchStartRef.current.dist;
        setManualScale(clampZoom(pinchStartRef.current.scale * ratio));
      }
    }
  };

  const handleTouchEnd = () => {
    pinchStartRef.current = null;
  };

  const handleResetView = () => {
    setManualScale(null);
    if (viewportRef.current) {
      viewportRef.current.scrollTo({ left: 0, top: 0, behavior: "smooth" });
    }
  };

  const rows = useMemo(() => {
    const grouped = new Map<
      string,
      {
        rowIndex: number;
        seatsByCol: Map<number, ScoredSeat>;
        isReclinerRow: boolean;
        isLevelEntryRow: boolean;
      }
    >();

    for (const seat of seats) {
      let rowBucket = grouped.get(seat.row_label);
      if (!rowBucket) {
        rowBucket = {
          rowIndex: seat.row_index,
          seatsByCol: new Map<number, ScoredSeat>(),
          isReclinerRow: seat.is_recliner,
          isLevelEntryRow: seat.is_level_entry,
        };
        grouped.set(seat.row_label, rowBucket);
      }
      rowBucket.seatsByCol.set(seat.col_index, seat);
      if (seat.is_recliner) rowBucket.isReclinerRow = true;
      if (seat.is_level_entry) rowBucket.isLevelEntryRow = true;
    }

    return Array.from(grouped.entries()).sort(
      (a, b) => a[1].rowIndex - b[1].rowIndex
    );
  }, [seats]);

  const aisleSet = useMemo(() => new Set(aisleAfterCols), [aisleAfterCols]);
  const selectedSet = useMemo(
    () => new Set(selectedSeatLabels),
    [selectedSeatLabels]
  );
  const groupHighlightSet = useMemo(
    () => new Set(groupHighlightSeatLabels),
    [groupHighlightSeatLabels]
  );

  const columns = useMemo(
    () => Array.from({ length: effectiveMaxCols }, (_, i) => i + 1),
    [effectiveMaxCols]
  );

  const tileW = Math.max(20, Math.round(baseTileW * activeScale));
  const tileH = Math.max(26, Math.round(baseTileH * activeScale));
  const gapPx = activeScale < 0.72 ? 2 : 4;
  const aislePx = Math.max(6, Math.round(12 * activeScale));
  const microTight = tileW < 34;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-white sm:text-lg">
              {t.step4Title}
            </h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                layoutSource === "exact_verified"
                  ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                  : "border-amber-400/45 bg-amber-500/10 text-amber-200"
              }`}
            >
              {layoutSource === "exact_verified"
                ? t.layoutExactBadge
                : t.layoutEstimatedBadge}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-400 sm:text-sm">
            {screenName} · {capacityVerified ? "" : "~"}
            {capacity} seats · {screenWidthFt}×{screenHeightFt} ft · {audioSystem} ·{" "}
            {projectionLabel}
          </p>
        </div>

        {/* Layer Switcher + Touch Zoom & Reset Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/15 bg-black/50 p-1 text-xs">
            <button
              type="button"
              onClick={() => onChangeHeatmapLayer("comfort")}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 font-semibold transition ${
                heatmapLayer === "comfort"
                  ? "bg-blue-500 text-white shadow-[0_0_12px_rgba(59,130,246,0.45)]"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              {t.layerComfort}
            </button>
            <button
              type="button"
              onClick={() => onChangeHeatmapLayer("audio")}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                heatmapLayer === "audio"
                  ? "bg-cyan-500 text-zinc-950 shadow-[0_0_12px_rgba(34,211,238,0.45)]"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <SpeakerIcon className="h-3.5 w-3.5" />
              <span>{t.layerAudio}</span>
            </button>
          </div>

          <div
            className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/50 p-1 text-xs"
            aria-label="Seat layout zoom controls"
          >
            <button
              type="button"
              onClick={() => setManualScale(clampZoom(activeScale - 0.18))}
              className="flex h-7 w-7 items-center justify-center rounded-lg font-mono font-bold text-zinc-200 hover:bg-white/15"
              title="Zoom out"
              aria-label="Zoom out seat layout"
            >
              −
            </button>
            <span className="min-w-[42px] px-1 text-center font-mono text-[11px] font-semibold text-zinc-300">
              {Math.round(activeScale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setManualScale(clampZoom(activeScale + 0.18))}
              className="flex h-7 w-7 items-center justify-center rounded-lg font-mono font-bold text-zinc-200 hover:bg-white/15"
              title="Zoom in"
              aria-label="Zoom in seat layout"
            >
              +
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                manualScale === null
                  ? "bg-blue-500/20 text-blue-200"
                  : "text-zinc-300 hover:bg-white/15"
              }`}
              title="Fit entire auditorium into view"
            >
              Reset View
            </button>
          </div>

          {loading && seats.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/40 bg-blue-500/15 px-3 py-1 text-xs font-medium text-blue-200">
              <span className="h-2 w-2 animate-ping rounded-full bg-blue-400" />
              Scoring...
            </span>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-[11px] text-zinc-300">
        {heatmapLayer === "comfort" ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded border border-emerald-400 bg-emerald-500/40" />
              {t.legendBest}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded border border-amber-400 bg-amber-500/40" />
              {t.legendModerate}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded border border-rose-500 bg-rose-500/40" />
              {t.legendAvoid}
            </span>
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <LockIcon className="h-3 w-3 text-zinc-400" />
              {t.legendIneligible}
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded border border-cyan-400 bg-cyan-500/45" />
              Dialogue Sweet Spot
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded border border-amber-400 bg-amber-500/40" />
              High SPL Front
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded border border-indigo-400 bg-indigo-500/40" />
              Side Surround Near
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded border border-purple-400 bg-purple-500/40" />
              Rear Bass Heavy
            </span>
          </>
        )}

        <span className="hidden h-3 w-px bg-white/15 sm:inline-block" />
        <span className="inline-flex items-center gap-1 text-blue-300">
          <WheelchairIcon className="h-3 w-3" />
          Wheelchair
        </span>
        <span className="inline-flex items-center gap-1 text-sky-300">
          <CompanionIcon className="h-3 w-3" />
          Companion
        </span>
        <span className="inline-flex items-center gap-1 text-purple-300">
          <ReclinerIcon className="h-3 w-3" />
          Recliner
        </span>
        <span className="inline-flex items-center gap-1 text-zinc-300">
          <AisleIcon className="h-3 w-3" />
          Aisle
        </span>
        <span className="inline-flex items-center gap-1 text-amber-300">
          <GlareIcon className="h-3 w-3" />
          Glare Risk
        </span>
        {groupHighlightSeatLabels.length > 0 && (
          <span className="inline-flex items-center gap-1 font-semibold text-cyan-300">
            <span className="h-2.5 w-2.5 rounded ring-2 ring-cyan-300" />
            Best Group ({groupHighlightSeatLabels.join(", ")})
          </span>
        )}
      </div>

      <p className="mt-2 text-center text-[10px] text-zinc-500 sm:hidden">
        {t.pinchZoomHint} · Pan horizontally/vertically
      </p>

      {/* BookMyShow-style Bounded Viewport with Centered Screen + Sticky Row Labels */}
      {loading && seats.length === 0 ? (
        <div className="mt-5 space-y-2">
          {Array.from({ length: 10 }).map((_, rIdx) => (
            <div key={rIdx} className="grid grid-cols-12 gap-1.5">
              {Array.from({ length: 12 }).map((__, sIdx) => (
                <div
                  key={sIdx}
                  className="h-10 animate-pulse rounded-lg border border-white/10 bg-white/[0.04]"
                />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div
          ref={viewportRef}
          style={{ WebkitOverflowScrolling: "touch" }}
          className="mt-3 max-h-[62vh] w-full overflow-x-auto overflow-y-auto overscroll-contain rounded-xl border border-white/10 bg-[#070910]/90 p-2.5 touch-pan-x touch-pan-y sm:max-h-[68vh] sm:p-4"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <div className="mx-auto inline-flex min-w-full flex-col items-center">
            <div className="mx-auto flex w-max flex-col space-y-1.5">
              {/* Screen indicator aligned and centered directly relative to the seat rows */}
              <div className="mb-3 flex flex-col items-center pl-10 sm:pl-12">
                <div className="relative h-5 w-[88%] max-w-2xl overflow-hidden">
                  <div className="mx-auto h-10 w-full rounded-[100%] border-t-4 border-blue-400/90 bg-gradient-to-b from-blue-500/25 via-rose-500/10 to-transparent shadow-[0_-6px_28px_rgba(59,130,246,0.55)]" />
                </div>
                <span className="mt-1 text-center text-[10px] font-semibold tracking-[0.2em] text-blue-300/90 sm:text-[11px]">
                  {screenName.toUpperCase()} · {screenWidthFt}×{screenHeightFt} FT
                </span>
              </div>

              {rows.map(([rowLabel, rowData]) => (
                <div
                  key={rowLabel}
                  className={`flex items-center gap-2 rounded-xl pr-1.5 py-0.5 ${
                    rowData.isLevelEntryRow ? "bg-blue-500/[0.07]" : ""
                  }`}
                >
                  {/* Sticky left Row Label (A, B, C...) */}
                  <div className="sticky left-0 z-20 flex w-9 shrink-0 flex-col items-center justify-center rounded-lg border border-white/10 bg-[#090c14]/95 py-1 shadow-[4px_0_12px_rgba(0,0,0,0.65)] backdrop-blur-md sm:w-10">
                    <span className="font-mono text-[11px] font-bold text-zinc-200 sm:text-xs">
                      {rowLabel}
                    </span>
                    {rowData.isLevelEntryRow && (
                      <span className="text-[7px] font-semibold leading-tight text-blue-300 sm:text-[8px]">
                        ENTRY
                      </span>
                    )}
                    {rowData.isReclinerRow && (
                      <span className="text-[7px] font-semibold leading-tight text-purple-300 sm:text-[8px]">
                        RECL
                      </span>
                    )}
                  </div>

                  <div
                    className="flex items-center"
                    style={{ columnGap: gapPx }}
                  >
                    {columns.map((colIdx) => {
                      const seat = rowData.seatsByCol.get(colIdx);
                      const hasAisleAfter = aisleSet.has(colIdx);

                      if (!seat) {
                        return (
                          <React.Fragment key={colIdx}>
                            <div
                              style={{ width: tileW, height: tileH }}
                              className="shrink-0"
                            />
                            {hasAisleAfter && (
                              <div
                                aria-hidden="true"
                                style={{ width: aislePx }}
                                className="mx-0.5 h-6 shrink-0 border-x border-dashed border-white/10"
                              />
                            )}
                          </React.Fragment>
                        );
                      }

                      const inspected = seat.seat_label === inspectedSeatLabel;
                      const selected = selectedSet.has(seat.seat_label);
                      const inGroup = groupHighlightSet.has(seat.seat_label);
                      const metricValue =
                        heatmapLayer === "audio"
                          ? Math.round(seat.audio_score)
                          : Math.round(seat.score);

                      return (
                        <React.Fragment key={seat.seat_label}>
                          <button
                            type="button"
                            onClick={() => onInspectSeat(seat)}
                            style={{ width: tileW, height: tileH }}
                            title={`${seat.seat_label} · Comfort ${seat.score} (${seat.grade}) · Audio ${seat.audio_score}`}
                            className={`relative flex shrink-0 flex-col items-center justify-between rounded-lg border px-0.5 py-0.5 text-center transition sm:px-1 sm:py-1 ${getSeatTileClasses(
                              seat,
                              inspected,
                              inGroup,
                              heatmapLayer
                            )}`}
                          >
                            <div className="flex w-full items-center justify-between gap-0.5">
                              <span
                                className={`font-mono font-bold leading-none ${
                                  microTight
                                    ? "text-[7px]"
                                    : compactMode && activeScale <= 1
                                    ? "text-[8px]"
                                    : "text-[9.5px]"
                                }`}
                              >
                                {seat.seat_label}
                              </span>
                              {!microTight && (
                                <span className="flex items-center gap-0.5">
                                  {!seat.eligible &&
                                    heatmapLayer === "comfort" && (
                                      <LockIcon className="h-2.5 w-2.5 text-zinc-400" />
                                    )}
                                  {seat.is_wheelchair_bay && (
                                    <WheelchairIcon className="h-2.5 w-2.5 text-blue-300" />
                                  )}
                                  {seat.is_companion_seat && (
                                    <CompanionIcon className="h-2.5 w-2.5 text-sky-300" />
                                  )}
                                  {seat.is_recliner &&
                                    seat.eligible &&
                                    (!compactMode || activeScale > 1.05) && (
                                      <ReclinerIcon className="h-2.5 w-2.5 text-purple-300" />
                                    )}
                                </span>
                              )}
                            </div>

                            <div className="flex w-full items-end justify-between">
                              {!microTight ? (
                                <span className="flex items-center gap-0.5">
                                  {seat.has_glare_risk &&
                                    (!compactMode || activeScale > 1.05) && (
                                      <GlareIcon className="h-2.5 w-2.5 text-amber-300" />
                                    )}
                                  {seat.is_aisle &&
                                    !seat.is_wheelchair_bay &&
                                    !seat.is_companion_seat &&
                                    (!compactMode || activeScale > 1.05) && (
                                      <AisleIcon className="h-2.5 w-2.5 opacity-75" />
                                    )}
                                </span>
                              ) : (
                                <span />
                              )}
                              <span
                                className={`font-mono font-semibold leading-none ${
                                  microTight
                                    ? "text-[8.5px]"
                                    : compactMode && activeScale <= 1
                                    ? "text-[9.5px]"
                                    : "text-[11px]"
                                }`}
                              >
                                {metricValue}
                              </span>
                            </div>

                            {selected && (
                              <span
                                aria-label="Selected seat"
                                className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-blue-500 text-[9px] font-bold text-white shadow-[0_0_8px_rgba(59,130,246,0.9)]"
                              >
                                ✓
                              </span>
                            )}
                          </button>

                          {hasAisleAfter && (
                            <div
                              aria-hidden="true"
                              style={{ width: aislePx }}
                              className="mx-0.5 h-7 shrink-0 rounded-full bg-white/[0.04]"
                            />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
