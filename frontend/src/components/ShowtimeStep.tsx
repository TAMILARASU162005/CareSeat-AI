"use client";

import Image from "next/image";
import React, { useEffect, useMemo, useState } from "react";

import {
  ArrowLeftIcon,
  CalendarIcon,
  ClockIcon,
  ExternalLinkIcon,
  FilmIcon,
  MapPinIcon,
  ReclinerIcon,
  SpeakerIcon,
} from "@/components/Icons";
import { fetchCinemaSchedule } from "@/lib/api";
import { UI_COPY, formatMovieLanguage } from "@/lib/i18n";
import type {
  CinemaAccessibility,
  CinemaMovieSummary,
  CinemaScheduleResponse,
  CinemaScreen,
  DateOption,
  Movie,
  ShowtimeSlot,
  UiLanguage,
} from "@/types/careseat";

interface ShowtimeStepProps {
  uiLang: UiLanguage;
  movie: Movie | null;
  venueId: string;
  venueNameFallback: string;
  venueAreaFallback: string;
  venueAddressFallback: string;
  venueAccessibilityFallback: CinemaAccessibility | null;
  screensFallback: CinemaScreen[];
  selectedDate: string;
  availableDates: DateOption[];
  selectedScreenId: string | null;
  selectedSlotKey: string | null;
  onChangeDate: (date: string) => void;
  onSelectScreen: (screen: CinemaScreen) => void;
  onSelectSlot: (slot: ShowtimeSlot, resolvedMovie?: CinemaMovieSummary) => void;
  onSkipToBookMyShow: (movieForHandoff?: CinemaMovieSummary | null) => void;
  onBack: () => void;
}

export function ShowtimeStep({
  uiLang,
  movie,
  venueId,
  venueNameFallback,
  venueAreaFallback,
  venueAddressFallback,
  venueAccessibilityFallback,
  screensFallback,
  selectedDate,
  availableDates,
  selectedScreenId,
  selectedSlotKey,
  onChangeDate,
  onSelectScreen,
  onSelectSlot,
  onSkipToBookMyShow,
  onBack,
}: ShowtimeStepProps) {
  const t = UI_COPY[uiLang];
  const [viewMode, setViewMode] = useState<"by_movie" | "by_screen">("by_movie");
  const [schedule, setSchedule] = useState<CinemaScheduleResponse | null>(null);
  const [loadingSchedule, setLoadingSchedule] = useState(true);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [filterMovieId, setFilterMovieId] = useState<string | null>(
    movie?.id ?? null
  );
  const incomingMovieId = movie?.id ?? null;

  // Load full per-theatre Screen 1..N schedule (client + backend TTL cached)
  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoadingSchedule(true);
      setScheduleError(null);
      try {
        const res = await fetchCinemaSchedule(
          venueId,
          selectedDate || undefined,
          controller.signal
        );
        if (!controller.signal.aborted) {
          setSchedule(res);
          if (!selectedDate && res.date) {
            onChangeDate(res.date);
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setScheduleError(
          err instanceof Error ? err.message : "Failed to load theatre schedule."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoadingSchedule(false);
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [venueId, selectedDate, onChangeDate]);

  const effectiveDates = schedule?.available_dates ?? availableDates;
  const venueName = schedule?.venue_name ?? venueNameFallback;
  const venueAddress = schedule?.address ?? venueAddressFallback;
  const totalScreens = schedule?.total_screens ?? screensFallback.length;
  const accessibilityNote =
    schedule?.accessibility.note ?? venueAccessibilityFallback?.note ?? "";

  const moviesPlaying = useMemo(
    () => schedule?.movies_playing ?? [],
    [schedule?.movies_playing]
  );

  // Pick initial valid movie filter when movie isn't running or when entering directly
  const activeMovieFilter = useMemo(() => {
    if (!moviesPlaying.length) return null;
    if (filterMovieId === "ALL") return null;
    if (filterMovieId) {
      const exact = moviesPlaying.find((m) => m.movie_id === filterMovieId);
      if (exact) return exact;
    }
    if (incomingMovieId) {
      const fromStep1 = moviesPlaying.find((m) => m.movie_id === incomingMovieId);
      if (fromStep1) return fromStep1;
    }
    return moviesPlaying[0];
  }, [moviesPlaying, filterMovieId, incomingMovieId]);

  // Screens filtered to ONLY where activeMovieFilter is running (for Filter by Movie)
  const filteredScreensForMovie = useMemo(() => {
    if (!schedule) return [];
    if (!activeMovieFilter) {
      return schedule.screens.filter((s) => s.movies.length > 0);
    }
    return schedule.screens
      .map((scr) => ({
        screen: scr,
        matchingMovies: scr.movies.filter(
          (m) => m.movie_id === activeMovieFilter.movie_id
        ),
      }))
      .filter((entry) => entry.matchingMovies.length > 0);
  }, [schedule, activeMovieFilter]);

  const toMovieSummary = (
    m: CinemaScheduleResponse["screens"][number]["movies"][number],
    scrNum: number,
    scrName: string
  ): CinemaMovieSummary => ({
    movie_id: m.movie_id,
    title: m.title,
    slug: m.slug,
    language: m.language,
    duration_min: m.duration_min,
    poster_url: m.poster_url,
    bms_movie_code: m.bms_movie_code,
    bms_movie_url: m.bms_movie_url,
    formats: Array.from(new Set(m.showtimes.map((s) => s.format))),
    screen_numbers: [scrNum],
    screen_names: [scrName],
    showtime_count: m.showtimes.length,
  });

  const toCinemaScreenObj = (
    scr: CinemaScheduleResponse["screens"][number]
  ): CinemaScreen => ({
    id: scr.auditorium_id,
    venue_id: schedule?.venue_id ?? venueId,
    screen_number: scr.screen_number,
    name: scr.screen_name,
    capacity: scr.capacity,
    capacity_verified: scr.capacity_verified,
    screen_width_m: Number((scr.screen_width_ft * 0.3048).toFixed(2)),
    screen_height_m: Number((scr.screen_height_ft * 0.3048).toFixed(2)),
    screen_width_ft: scr.screen_width_ft,
    screen_height_ft: scr.screen_height_ft,
    projection_type: scr.projection_type,
    projection_label: scr.projection_label,
    audio_system: scr.audio_system,
    default_format: scr.default_format,
    has_recliners: scr.has_recliners,
    layout_source: scr.layout_source,
    bms_venue_url: schedule?.bms_venue_url ?? "",
  });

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

        <button
          type="button"
          onClick={() => onSkipToBookMyShow(activeMovieFilter)}
          className="inline-flex min-h-[40px] items-center gap-1.5 self-start rounded-xl border border-rose-400/45 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/25"
        >
          <span>{t.skipToBmsFromShowtime}</span>
          <ExternalLinkIcon className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Theatre Header with Total Exact Screen Count */}
      <div className="mt-4 flex flex-col gap-3 rounded-xl border border-white/10 bg-black/45 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-bold text-white sm:text-lg">
              {venueName}
            </span>
            <span className="rounded-full border border-cyan-400/45 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200">
              {t.totalScreensBadge}: {totalScreens}
              {totalScreens > 1 ? ` (Screen 1 – Screen ${totalScreens})` : ""}
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-0.5 text-[11px] text-zinc-300">
              {schedule?.area ?? venueAreaFallback}
            </span>
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400">
            <MapPinIcon className="h-3.5 w-3.5 text-blue-400" />
            <span>{venueAddress}</span>
          </p>
        </div>

        {accessibilityNote && (
          <p className="max-w-sm text-[11px] text-zinc-400">
            {accessibilityNote}
          </p>
        )}
      </div>

      {/* Date Picker */}
      <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <CalendarIcon className="h-3.5 w-3.5 text-blue-400" />
            <span>Select Date</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {effectiveDates.map((opt) => {
              const active = opt.date === (schedule?.date ?? selectedDate);
              return (
                <button
                  key={opt.date}
                  type="button"
                  onClick={() => onChangeDate(opt.date)}
                  className={`min-h-[40px] rounded-xl border px-4 py-2 text-xs font-semibold transition ${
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

        {/* Two Clean Views Switcher: Filter by Movie vs Browse by Screen */}
        <div
          className="inline-flex self-start rounded-xl border border-white/15 bg-black/50 p-1 text-xs"
          role="tablist"
          aria-label="Theatre schedule view mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "by_movie"}
            onClick={() => setViewMode("by_movie")}
            className={`min-h-[38px] rounded-lg px-3.5 py-1.5 font-semibold transition ${
              viewMode === "by_movie"
                ? "bg-blue-500 text-white shadow-[0_0_14px_rgba(59,130,246,0.45)]"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            {t.filterByMovieTab}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "by_screen"}
            onClick={() => setViewMode("by_screen")}
            className={`min-h-[38px] rounded-lg px-3.5 py-1.5 font-semibold transition ${
              viewMode === "by_screen"
                ? "bg-cyan-500 text-zinc-950 shadow-[0_0_14px_rgba(34,211,238,0.45)]"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            {t.browseByScreenTab}
          </button>
        </div>
      </div>

      {/* Loading Skeletons */}
      {loadingSchedule && !schedule ? (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-12 w-44 animate-pulse rounded-xl border border-white/10 bg-white/[0.04]"
              />
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-44 animate-pulse rounded-xl border border-white/10 bg-white/[0.04]"
              />
            ))}
          </div>
        </div>
      ) : scheduleError ? (
        <div className="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          {scheduleError}
        </div>
      ) : schedule && viewMode === "by_movie" ? (
        /* VIEW 1: FILTER BY MOVIE */
        <div className="mt-6 space-y-5">
          <div>
            <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <FilmIcon className="h-3.5 w-3.5 text-blue-400" />
              <span>
                Movies Running at {venueName} ({moviesPlaying.length})
              </span>
            </p>

            <div className="flex flex-wrap gap-2">
              {moviesPlaying.map((m) => {
                const isSelected = activeMovieFilter?.movie_id === m.movie_id;
                return (
                  <button
                    key={m.movie_id}
                    type="button"
                    onClick={() => setFilterMovieId(m.movie_id)}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                      isSelected
                        ? "border-blue-400 bg-blue-500/20 shadow-[0_0_20px_rgba(59,130,246,0.28)]"
                        : "border-white/10 bg-black/40 hover:border-white/25 hover:bg-white/[0.05]"
                    }`}
                  >
                    {m.poster_url ? (
                      <div className="relative h-10 w-7 shrink-0 overflow-hidden rounded bg-zinc-900">
                        <Image
                          src={m.poster_url}
                          alt={m.title}
                          fill
                          sizes="28px"
                          className="object-cover"
                        />
                      </div>
                    ) : (
                      <div className="flex h-10 w-7 shrink-0 items-center justify-center rounded bg-zinc-800 text-[10px] text-zinc-500">
                        🎬
                      </div>
                    )}
                    <div>
                      <p className="text-xs font-bold text-white sm:text-sm">
                        {m.title}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="text-zinc-400">
                          {formatMovieLanguage(m.language)}
                        </span>
                        <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-200">
                          Screen {m.screen_numbers.map((n) => `#${n}`).join(", ")}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {movie &&
            activeMovieFilter &&
            movie.id !== activeMovieFilter.movie_id && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100">
                Showing screens for <strong>{activeMovieFilter.title}</strong> at{" "}
                {venueName}.
              </div>
            )}

          {activeMovieFilter && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  Exact Mapped Screens for {activeMovieFilter.title}:{" "}
                  {activeMovieFilter.screen_numbers
                    .map((n) => `Screen ${n}`)
                    .join(" & ")}
                </p>

                <a
                  href={activeMovieFilter.bms_movie_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-300 hover:text-rose-200 hover:underline"
                >
                  <span>Book {activeMovieFilter.title} on BookMyShow ↗</span>
                  <ExternalLinkIcon className="h-3.5 w-3.5" />
                </a>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {filteredScreensForMovie.map((entry) => {
                  const scr = "screen" in entry ? entry.screen : entry;
                  const matchingMovies =
                    "matchingMovies" in entry
                      ? entry.matchingMovies
                      : scr.movies;
                  const screenObj = toCinemaScreenObj(scr);
                  const activeScreen = selectedScreenId === scr.auditorium_id;

                  return (
                    <div
                      key={scr.auditorium_id}
                      onClick={() => onSelectScreen(screenObj)}
                      className={`rounded-2xl border p-4 transition ${
                        activeScreen
                          ? "border-blue-400/80 bg-blue-500/15 shadow-[0_0_24px_rgba(59,130,246,0.22)]"
                          : "border-white/10 bg-black/45 hover:border-white/25"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-blue-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-200">
                              Screen {scr.screen_number}
                            </span>
                            <h3 className="text-sm font-bold text-white">
                              {scr.screen_name}
                            </h3>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-300">
                            <span className="rounded border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-cyan-200">
                              {scr.screen_width_ft}×{scr.screen_height_ft} ft
                            </span>
                            <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.06] px-2 py-0.5">
                              <SpeakerIcon className="h-3 w-3 text-blue-300" />
                              {scr.audio_system}
                            </span>
                            <span>{scr.projection_label}</span>
                            {scr.has_recliners && (
                              <span className="inline-flex items-center gap-1 rounded border border-purple-400/35 bg-purple-500/15 px-1.5 py-0.5 text-purple-200">
                                <ReclinerIcon className="h-2.5 w-2.5" />
                                Recliner
                              </span>
                            )}
                          </div>
                        </div>

                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                            scr.capacity_verified
                              ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
                              : "border-amber-400/35 bg-amber-500/10 text-amber-200"
                          }`}
                        >
                          {scr.capacity_verified ? "" : "~"}
                          {scr.capacity} seats
                        </span>
                      </div>

                      {matchingMovies.map((scrMovie) => (
                        <div key={scrMovie.movie_id} className="mt-4">
                          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                            <ClockIcon className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Select Showtime → Comfort Seats</span>
                          </p>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {scrMovie.showtimes.map((slot) => {
                              const slotKey = `${slot.auditorium_id}_${slot.start_time}_${slot.format}`;
                              const active = slotKey === selectedSlotKey;
                              return (
                                <button
                                  key={slotKey}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectScreen(screenObj);
                                    onSelectSlot(
                                      slot,
                                      toMovieSummary(
                                        scrMovie,
                                        scr.screen_number,
                                        scr.screen_name
                                      )
                                    );
                                  }}
                                  className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                                    active
                                      ? "border-blue-400 bg-blue-500/25 shadow-[0_0_16px_rgba(59,130,246,0.3)]"
                                      : "border-emerald-400/35 bg-emerald-500/[0.08] hover:-translate-y-0.5 hover:border-emerald-400/75 hover:bg-emerald-500/20"
                                  }`}
                                >
                                  <span className="font-mono text-xs font-bold text-white">
                                    {slot.show_time_label}
                                  </span>
                                  <span className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-zinc-200">
                                    {slot.format}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : schedule ? (
        /* VIEW 2: BROWSE BY SCREEN (All Screens 1..N with Movie + Format + Showtimes) */
        <div className="mt-6 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            All {schedule.total_screens} Screens at {venueName}
          </p>

          <div className="grid gap-4 md:grid-cols-2">
            {schedule.screens.map((scr) => {
              const screenObj = toCinemaScreenObj(scr);
              const highlightsSelectedMovie = Boolean(
                movie && scr.movies.some((m) => m.movie_id === movie.id)
              );

              return (
                <div
                  key={scr.auditorium_id}
                  onClick={() => onSelectScreen(screenObj)}
                  className={`rounded-2xl border p-4 transition ${
                    highlightsSelectedMovie
                      ? "border-emerald-400/60 bg-emerald-500/[0.07]"
                      : "border-white/10 bg-black/45 hover:border-white/25"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-cyan-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-200">
                          Screen {scr.screen_number}
                        </span>
                        <h3 className="text-sm font-bold text-white">
                          {scr.screen_name}
                        </h3>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-300">
                        <span className="rounded border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-cyan-200">
                          {scr.screen_width_ft}×{scr.screen_height_ft} ft
                        </span>
                        <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.06] px-2 py-0.5">
                          <SpeakerIcon className="h-3 w-3 text-blue-300" />
                          {scr.audio_system}
                        </span>
                        <span>{scr.projection_label}</span>
                        {scr.has_recliners && (
                          <span className="inline-flex items-center gap-1 rounded border border-purple-400/35 bg-purple-500/15 px-1.5 py-0.5 text-purple-200">
                            <ReclinerIcon className="h-2.5 w-2.5" />
                            Recliner
                          </span>
                        )}
                      </div>
                    </div>

                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        scr.capacity_verified
                          ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
                          : "border-amber-400/35 bg-amber-500/10 text-amber-200"
                      }`}
                    >
                      {scr.capacity_verified ? "" : "~"}
                      {scr.capacity} seats
                    </span>
                  </div>

                  {scr.movies.length === 0 ? (
                    <p className="mt-3 text-xs text-zinc-500">
                      No active shows listed on this screen for this date.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-4">
                      {scr.movies.map((scrMovie) => (
                        <div key={scrMovie.movie_id}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              {scrMovie.poster_url ? (
                                <div className="relative h-11 w-8 shrink-0 overflow-hidden rounded bg-zinc-900">
                                  <Image
                                    src={scrMovie.poster_url}
                                    alt={scrMovie.title}
                                    fill
                                    sizes="32px"
                                    className="object-cover"
                                  />
                                </div>
                              ) : null}
                              <div>
                                <p className="text-sm font-bold text-white">
                                  {scrMovie.title}
                                </p>
                                <p className="text-[11px] text-zinc-400">
                                  {formatMovieLanguage(scrMovie.language)} ·{" "}
                                  {scr.default_format}
                                </p>
                              </div>
                            </div>

                            <a
                              href={scrMovie.bms_movie_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="shrink-0 text-[11px] font-semibold text-rose-300 hover:text-rose-200 hover:underline"
                            >
                              BMS ↗
                            </a>
                          </div>

                          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {scrMovie.showtimes.map((slot) => {
                              const slotKey = `${slot.auditorium_id}_${slot.start_time}_${slot.format}`;
                              const active = slotKey === selectedSlotKey;
                              return (
                                <button
                                  key={slotKey}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectScreen(screenObj);
                                    onSelectSlot(
                                      slot,
                                      toMovieSummary(
                                        scrMovie,
                                        scr.screen_number,
                                        scr.screen_name
                                      )
                                    );
                                  }}
                                  className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                                    active
                                      ? "border-blue-400 bg-blue-500/25 shadow-[0_0_16px_rgba(59,130,246,0.3)]"
                                      : "border-emerald-400/35 bg-emerald-500/[0.08] hover:-translate-y-0.5 hover:border-emerald-400/75 hover:bg-emerald-500/20"
                                  }`}
                                >
                                  <span className="font-mono text-xs font-bold text-white">
                                    {slot.show_time_label}
                                  </span>
                                  <span className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-zinc-200">
                                    {slot.format}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
