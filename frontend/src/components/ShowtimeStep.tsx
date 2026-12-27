"use client";

import React, { useEffect, useMemo, useState } from "react";

import {
  ArrowLeftIcon,
  CalendarIcon,
  ClockIcon,
  ExternalLinkIcon,
  MapPinIcon,
  ReclinerIcon,
  SpeakerIcon,
} from "@/components/Icons";
import { fetchCinemaScreens } from "@/lib/api";
import { UI_COPY } from "@/lib/i18n";
import type {
  CinemaScreen,
  CinemaShowtimes,
  DateOption,
  Movie,
  ShowtimeSlot,
  UiLanguage,
} from "@/types/careseat";

interface ShowtimeStepProps {
  uiLang: UiLanguage;
  movie: Movie;
  cinema: CinemaShowtimes;
  selectedDate: string;
  availableDates: DateOption[];
  loading: boolean;
  selectedScreenId: string | null;
  selectedSlotKey: string | null;
  onChangeDate: (date: string) => void;
  onSelectScreen: (screen: CinemaScreen) => void;
  onSelectSlot: (slot: ShowtimeSlot) => void;
  onSkipToBookMyShow: () => void;
  onBack: () => void;
}

export function ShowtimeStep({
  uiLang,
  movie,
  cinema,
  selectedDate,
  availableDates,
  loading,
  selectedScreenId,
  selectedSlotKey,
  onChangeDate,
  onSelectScreen,
  onSelectSlot,
  onSkipToBookMyShow,
  onBack,
}: ShowtimeStepProps) {
  const t = UI_COPY[uiLang];
  const [fetchedScreens, setFetchedScreens] = useState<CinemaScreen[] | null>(
    null
  );
  const [showAllScreensSlots, setShowAllScreensSlots] = useState(false);

  // Sync per-theatre screens cleanly from GET /api/v1/cinemas/{venue_id}/screens
  useEffect(() => {
    const controller = new AbortController();
    fetchCinemaScreens(cinema.venue_id, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setFetchedScreens(res.screens);
        }
      })
      .catch(() => {
        // Fallback smoothly to cinema.screens already in movie/showtimes payload
      });
    return () => controller.abort();
  }, [cinema.venue_id]);

  const screens = useMemo(() => {
    return fetchedScreens && fetchedScreens.length > 0
      ? fetchedScreens
      : cinema.screens;
  }, [fetchedScreens, cinema.screens]);

  const activeScreenId = useMemo(() => {
    if (
      selectedScreenId &&
      screens.some((scr) => scr.id === selectedScreenId)
    ) {
      return selectedScreenId;
    }
    return screens[0]?.id ?? null;
  }, [screens, selectedScreenId]);

  const visibleShowtimes = useMemo(() => {
    if (showAllScreensSlots || !activeScreenId) {
      return cinema.showtimes;
    }
    const filtered = cinema.showtimes.filter(
      (s) => s.auditorium_id === activeScreenId
    );
    return filtered.length > 0 ? filtered : cinema.showtimes;
  }, [cinema.showtimes, activeScreenId, showAllScreensSlots]);

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/15"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            <span>{t.back}</span>
          </button>
          <div>
            <h2 className="text-lg font-bold text-white sm:text-xl">
              {t.step3Title}
            </h2>
            <p className="text-xs text-zinc-400 sm:text-sm">{t.step3Desc}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onSkipToBookMyShow}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-rose-400/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
        >
          <span>{t.skipToBmsFromShowtime}</span>
          <ExternalLinkIcon className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Movie + Cinema Summary */}
      <div className="mt-4 flex flex-col gap-2 rounded-xl border border-white/10 bg-black/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-wider text-blue-300">
            {movie.title}
          </p>
          <p className="mt-0.5 text-base font-bold text-white">{cinema.name}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400">
            <MapPinIcon className="h-3.5 w-3.5 text-blue-400" />
            <span>{cinema.address}</span>
          </p>
        </div>

        <p className="max-w-sm text-[11px] text-zinc-400">
          {cinema.accessibility.note}
        </p>
      </div>

      {/* Per-Theatre Screens Grid */}
      <div className="mt-5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            {cinema.name} · Screens ({screens.length})
          </p>
          <span className="text-[11px] text-zinc-400">
            Selecting a screen loads its proportional dimensions &amp; seat capacity in Step 4
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {screens.map((scr) => {
            const active = scr.id === activeScreenId && !showAllScreensSlots;
            return (
              <button
                key={scr.id}
                type="button"
                onClick={() => {
                  setShowAllScreensSlots(false);
                  onSelectScreen(scr);
                }}
                className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-blue-400/80 bg-blue-500/15 shadow-[0_0_20px_rgba(59,130,246,0.24)]"
                    : "border-white/10 bg-black/35 hover:border-white/25 hover:bg-white/[0.05]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-white">{scr.name}</p>
                    <span className="shrink-0 rounded-md border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-100">
                      {scr.default_format}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-300">
                    <span className="rounded border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                      {scr.screen_width_ft}×{scr.screen_height_ft} ft
                    </span>
                    <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[10px] text-zinc-200">
                      <SpeakerIcon className="h-3 w-3 text-blue-300" />
                      {scr.audio_system}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 border-t border-white/10 pt-2 text-[10px]">
                  <span className="text-zinc-400">{scr.projection_label}</span>
                  <div className="flex items-center gap-1.5">
                    {scr.has_recliners && (
                      <span className="inline-flex items-center gap-1 rounded border border-purple-400/35 bg-purple-500/15 px-1.5 py-0.5 text-purple-200">
                        <ReclinerIcon className="h-2.5 w-2.5" />
                        Recliner
                      </span>
                    )}
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono font-semibold ${
                        scr.capacity_verified
                          ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
                          : "border-amber-400/35 bg-amber-500/10 text-amber-200"
                      }`}
                    >
                      {scr.capacity_verified ? "" : "~"}
                      {scr.capacity} seats
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Date Picker */}
      <div className="mt-5">
        <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          <CalendarIcon className="h-3.5 w-3.5 text-blue-400" />
          <span>Select Date</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {availableDates.map((opt) => {
            const active = opt.date === selectedDate;
            return (
              <button
                key={opt.date}
                type="button"
                onClick={() => onChangeDate(opt.date)}
                className={`rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                  active
                    ? "border-blue-400/80 bg-blue-500/20 text-blue-100 shadow-[0_0_16px_rgba(59,130,246,0.28)]"
                    : "border-white/10 bg-black/35 text-zinc-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Showtime Pills (Time + Screen + Format ONLY — ZERO prices) */}
      <div className="mt-6">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <ClockIcon className="h-3.5 w-3.5 text-blue-400" />
            <span>
              Available Showtimes{" "}
              {!showAllScreensSlots && activeScreenId
                ? `· ${screens.find((s) => s.id === activeScreenId)?.name ?? ""}`
                : "· All Screens"}
            </span>
          </p>

          {screens.length > 1 && (
            <button
              type="button"
              onClick={() => setShowAllScreensSlots((prev) => !prev)}
              className="rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/15"
            >
              {showAllScreensSlots ? "Filter to Selected Screen" : "Show All Screens"}
            </button>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-20 animate-pulse rounded-xl border border-white/10 bg-white/[0.04]"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {visibleShowtimes.map((slot) => {
              const slotKey = `${slot.auditorium_id}_${slot.start_time}_${slot.format}`;
              const active = slotKey === selectedSlotKey;

              return (
                <button
                  key={slotKey}
                  type="button"
                  onClick={() => onSelectSlot(slot)}
                  className={`flex flex-col justify-between gap-1.5 rounded-xl border px-3.5 py-3 text-left transition ${
                    active
                      ? "border-blue-400 bg-blue-500/20 shadow-[0_0_20px_rgba(59,130,246,0.3)]"
                      : "border-emerald-400/35 bg-emerald-500/[0.06] hover:-translate-y-0.5 hover:border-emerald-400/70 hover:bg-emerald-500/15"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-white sm:text-base">
                      {slot.show_time_label}
                    </span>
                    <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-200">
                      {slot.format}
                    </span>
                  </div>
                  <p className="truncate text-[11px] font-medium text-blue-200/90">
                    {slot.screen_name}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
