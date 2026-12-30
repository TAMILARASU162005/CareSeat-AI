"use client";

import React, { useMemo } from "react";

import {
  ArrowLeftIcon,
  CalendarIcon,
  ClockIcon,
  ExternalLinkIcon,
  MapPinIcon,
} from "@/components/Icons";
import { UI_COPY } from "@/lib/i18n";
import type {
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
  selectedSlotKey: string | null;
  onChangeDate: (date: string) => void;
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
  selectedSlotKey,
  onChangeDate,
  onSelectSlot,
  onSkipToBookMyShow,
  onBack,
}: ShowtimeStepProps) {
  const t = UI_COPY[uiLang];

  // Cleanly sort chronological show timings for the selected movie at this theatre
  const sortedShowtimes = useMemo(() => {
    return [...cinema.showtimes].sort((a, b) =>
      a.start_time.localeCompare(b.start_time)
    );
  }, [cinema.showtimes]);

  // Keep Today & Tomorrow pills cleanly at front
  const datePills = useMemo(() => availableDates.slice(0, 2), [availableDates]);

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/15"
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

        <div className="flex flex-col items-start gap-1 sm:items-end">
          <button
            type="button"
            onClick={onSkipToBookMyShow}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-400/45 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/25"
          >
            <span>{t.skipToBmsFromShowtime}</span>
            <ExternalLinkIcon className="h-3.5 w-3.5" />
          </button>
          <p className="text-[11px] text-zinc-400">{t.bmsPreviewNote}</p>
        </div>
      </div>

      {/* Movie + Selected Theatre Card */}
      <div className="mt-4 flex flex-col gap-2 rounded-xl border border-white/10 bg-black/45 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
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

      {/* Today / Tomorrow Date Selector */}
      <div className="mt-5">
        <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          <CalendarIcon className="h-3.5 w-3.5 text-blue-400" />
          <span>Select Date (Today / Tomorrow)</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {datePills.map((opt) => {
            const active = opt.date === selectedDate;
            return (
              <button
                key={opt.date}
                type="button"
                onClick={() => onChangeDate(opt.date)}
                className={`min-h-[42px] rounded-xl border px-4 py-2 text-xs font-semibold transition ${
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

      {/* Show Timings Grid for Selected Movie + Theatre */}
      <div className="mt-6">
        <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          <ClockIcon className="h-3.5 w-3.5 text-emerald-400" />
          <span>Show Timings</span>
        </p>

        {loading && sortedShowtimes.length === 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-16 animate-pulse rounded-xl border border-white/10 bg-white/[0.04]"
              />
            ))}
          </div>
        ) : sortedShowtimes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-black/25 p-6 text-center text-xs text-zinc-400">
            No show timings listed for this date. Switch between Today / Tomorrow above or open BookMyShow.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {sortedShowtimes.map((slot) => {
              const slotKey = `${slot.auditorium_id}_${slot.start_time}_${slot.format}`;
              const active = slotKey === selectedSlotKey;

              return (
                <button
                  key={slotKey}
                  type="button"
                  onClick={() => onSelectSlot(slot)}
                  className={`flex min-h-[52px] items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition ${
                    active
                      ? "border-blue-400 bg-blue-500/20 shadow-[0_0_20px_rgba(59,130,246,0.3)]"
                      : "border-emerald-400/35 bg-emerald-500/[0.08] hover:-translate-y-0.5 hover:border-emerald-400/75 hover:bg-emerald-500/20"
                  }`}
                >
                  <span className="font-mono text-sm font-bold text-white sm:text-base">
                    {slot.show_time_label}
                  </span>
                  <span className="rounded border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-200">
                    {slot.format}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
