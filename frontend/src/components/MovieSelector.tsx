"use client";

import Image from "next/image";
import React, { useEffect, useMemo, useState } from "react";

import {
  CalendarIcon,
  ClockIcon,
  ExternalLinkIcon,
  FilmIcon,
  RefreshIcon,
  XIcon,
} from "@/components/Icons";
import { UI_COPY, formatMovieLanguage } from "@/lib/i18n";
import type {
  Movie,
  UiLanguage,
  UpcomingMovie,
  UpcomingMoviesResponse,
} from "@/types/careseat";

export type MovieBrowserTab = "now_showing" | "upcoming";

interface MovieSelectorProps {
  uiLang: UiLanguage;
  activeTab: MovieBrowserTab;
  onChangeTab: (tab: MovieBrowserTab) => void;
  movies: Movie[];
  loading: boolean;
  error: string | null;
  upcomingData: UpcomingMoviesResponse | null;
  upcomingLoading: boolean;
  upcomingError: string | null;
  onRetryUpcoming: () => void;
  selectedLanguage: string;
  onSelectLanguage: (lang: string) => void;
  selectedMovieId: string | null;
  onSelectMovie: (movie: Movie) => void;
  onPreviewUpcomingComfort: (movie: UpcomingMovie) => void;
}

function formatReleaseDateBadge(rawDate: string | null): string {
  if (!rawDate) return "Coming Soon";
  const parsed = new Date(`${rawDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return rawDate;
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function optimizeTmdbPosterUrl(url: string | null | undefined): string | null {
  if (!url || !url.trim()) return null;
  return url
    .trim()
    .replace(
      /^(https?:\/\/image\.tmdb\.org\/t\/p\/)(?:original|w\d+)(\/.+)$/i,
      "$1w342$2"
    );
}

function getUpcomingBookMyShowUrl(movie: UpcomingMovie): string {
  const url = movie.bms_movie_url?.trim() ?? "";
  if (
    url.startsWith("https://in.bookmyshow.com/") &&
    !url.includes("/explore/") &&
    !url.includes("/cinemas/") &&
    (/\/buytickets\/|\/movies\//i.test(url)) &&
    /ET\d{6,12}/i.test(url)
  ) {
    return url;
  }
  return "https://in.bookmyshow.com/explore/movies-coimbatore";
}

export function MovieSelector({
  uiLang,
  activeTab,
  onChangeTab,
  movies,
  loading,
  error,
  upcomingData,
  upcomingLoading,
  upcomingError,
  onRetryUpcoming,
  selectedLanguage,
  onSelectLanguage,
  selectedMovieId,
  onSelectMovie,
  onPreviewUpcomingComfort,
}: MovieSelectorProps) {
  const t = UI_COPY[uiLang];
  const [brokenPosters, setBrokenPosters] = useState<Record<string, boolean>>(
    {}
  );
  const [inspectedUpcoming, setInspectedUpcoming] =
    useState<UpcomingMovie | null>(null);

  useEffect(() => {
    if (!inspectedUpcoming) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setInspectedUpcoming(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectedUpcoming]);

  const upcomingMovies = useMemo(
    () => upcomingData?.movies ?? [],
    [upcomingData]
  );

  const activeSourceList = useMemo(() => {
    return activeTab === "now_showing" ? movies : upcomingMovies;
  }, [activeTab, movies, upcomingMovies]);

  const languageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of activeSourceList) {
      const code = (item.language || "unknown").trim().toLowerCase();
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [activeSourceList]);

  const filteredNowShowing = useMemo(() => {
    if (selectedLanguage === "ALL") {
      return movies;
    }
    return movies.filter(
      (movie) =>
        (movie.language || "").trim().toLowerCase() ===
        selectedLanguage.toLowerCase()
    );
  }, [movies, selectedLanguage]);

  const filteredUpcoming = useMemo(() => {
    if (selectedLanguage === "ALL") {
      return upcomingMovies;
    }
    return upcomingMovies.filter(
      (movie) =>
        (movie.language || "").trim().toLowerCase() ===
        selectedLanguage.toLowerCase()
    );
  }, [upcomingMovies, selectedLanguage]);

  const isLoadingTab =
    activeTab === "now_showing" ? loading : upcomingLoading && upcomingMovies.length === 0;

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl sm:p-6">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-white sm:text-xl">
              {t.step1Title}
            </h2>
            <p className="text-xs text-zinc-400 sm:text-sm">
              {activeTab === "now_showing" ? t.step1Desc : t.upcomingDesc}
            </p>
          </div>

          {/* Now Showing / Upcoming Movies Tab Switcher */}
          <div className="inline-flex self-start rounded-xl border border-white/15 bg-black/55 p-1 text-xs">
            <button
              type="button"
              onClick={() => onChangeTab("now_showing")}
              className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 py-1.5 font-semibold transition ${
                activeTab === "now_showing"
                  ? "bg-amber-400 text-zinc-950 shadow-[0_0_16px_rgba(245,158,11,0.32)]"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              <span>{t.nowShowingTab}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  activeTab === "now_showing"
                    ? "bg-black/20 text-zinc-950"
                    : "bg-white/10 text-zinc-300"
                }`}
              >
                {movies.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onChangeTab("upcoming")}
              className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 py-1.5 font-semibold transition ${
                activeTab === "upcoming"
                  ? "bg-blue-500 text-white shadow-[0_0_16px_rgba(59,130,246,0.38)]"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              <span>{t.upcomingTab}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  activeTab === "upcoming"
                    ? "bg-black/25 text-white"
                    : "bg-white/10 text-zinc-300"
                }`}
              >
                {upcomingMovies.length}
              </span>
            </button>
          </div>
        </div>

        {/* Language Filters + Cache Telemetry Badge */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onSelectLanguage("ALL")}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                selectedLanguage === "ALL"
                  ? "border-blue-400/70 bg-blue-500/20 text-blue-200 shadow-[0_0_12px_rgba(59,130,246,0.25)]"
                  : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:text-white"
              }`}
            >
              {t.allLanguages} ({activeSourceList.length})
            </button>
            {languageCounts.map(([lang, count]) => (
              <button
                key={lang}
                type="button"
                onClick={() => onSelectLanguage(lang)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  selectedLanguage === lang
                    ? "border-blue-400/70 bg-blue-500/20 text-blue-200 shadow-[0_0_12px_rgba(59,130,246,0.25)]"
                    : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {formatMovieLanguage(lang)} ({count})
              </button>
            ))}
          </div>

          {activeTab === "upcoming" && upcomingData && (
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                {t.upcomingBadge} ({Math.round(upcomingData.cache_ttl_seconds / 3600)}h TTL)
              </span>
              <button
                type="button"
                onClick={onRetryUpcoming}
                disabled={upcomingLoading}
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-medium text-zinc-200 transition hover:bg-white/15 disabled:opacity-50"
              >
                <RefreshIcon className="h-3 w-3" />
                <span>Refresh</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tab Content */}
      {isLoadingTab ? (
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className="animate-pulse overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]"
            >
              <div className="aspect-[2/3] w-full bg-white/10" />
              <div className="space-y-2 p-3">
                <div className="h-4 w-4/5 rounded bg-white/10" />
                <div className="h-3 w-1/3 rounded bg-white/10" />
              </div>
            </div>
          ))}
        </div>
      ) : activeTab === "now_showing" ? (
        error ? (
          <div className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
            {error}
          </div>
        ) : filteredNowShowing.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-white/15 bg-black/20 p-8 text-center text-sm text-zinc-400">
            {t.noMoviesEmpty}
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {filteredNowShowing.map((movie) => {
              const selected = movie.id === selectedMovieId;
              const showFallback =
                !movie.poster_url || brokenPosters[`now_${movie.id}`];

              return (
                <button
                  key={movie.id}
                  type="button"
                  onClick={() => onSelectMovie(movie)}
                  className={`group flex flex-col overflow-hidden rounded-xl border text-left transition duration-200 ${
                    selected
                      ? "border-blue-400 bg-blue-500/15 shadow-[0_0_24px_rgba(59,130,246,0.3)]"
                      : "border-white/10 bg-black/40 hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
                    {!showFallback && movie.poster_url ? (
                      <Image
                        src={optimizeTmdbPosterUrl(movie.poster_url) ?? movie.poster_url}
                        alt={movie.title}
                        fill
                        loading="lazy"
                        sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 20vw"
                        className="object-cover transition duration-300 group-hover:scale-105"
                        onError={() =>
                          setBrokenPosters((prev) => ({
                            ...prev,
                            [`now_${movie.id}`]: true,
                          }))
                        }
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-zinc-900 to-zinc-950 text-zinc-500">
                        <FilmIcon className="h-9 w-9" />
                        <span className="px-3 text-center text-[11px] font-medium text-zinc-400">
                          {movie.title}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                    <p className="line-clamp-2 text-sm font-semibold leading-snug text-white">
                      {movie.title}
                    </p>
                    <div className="flex items-center justify-between">
                      <span className="rounded-md border border-white/10 bg-white/[0.07] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-zinc-200">
                        {movie.language}
                      </span>
                      <span className="text-[11px] font-medium text-blue-300 opacity-0 transition group-hover:opacity-100">
                        Select →
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )
      ) : (
        <div className="mt-5 space-y-4">
          {(upcomingError || upcomingData?.error) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-100">
              <span>{upcomingError || upcomingData?.error}</span>
              <button
                type="button"
                onClick={onRetryUpcoming}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/25"
              >
                <RefreshIcon className="h-3 w-3" />
                <span>{t.retry}</span>
              </button>
            </div>
          )}

          {filteredUpcoming.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-black/20 p-8 text-center text-sm text-zinc-400">
              {t.upcomingEmpty}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {filteredUpcoming.map((upMovie) => {
                const key = `up_${upMovie.tmdb_id}`;
                const showFallback =
                  !upMovie.poster_url || brokenPosters[key];

                return (
                  <button
                    key={upMovie.tmdb_id}
                    type="button"
                    onClick={() => setInspectedUpcoming(upMovie)}
                    className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-black/45 text-left transition duration-200 hover:-translate-y-0.5 hover:border-blue-400/50 hover:bg-white/[0.05]"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
                      {!showFallback && upMovie.poster_url ? (
                        <Image
                          src={optimizeTmdbPosterUrl(upMovie.poster_url) ?? upMovie.poster_url}
                          alt={upMovie.title}
                          fill
                          loading="lazy"
                          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 20vw"
                          className="object-cover transition duration-300 group-hover:scale-105"
                          onError={() =>
                            setBrokenPosters((prev) => ({
                              ...prev,
                              [key]: true,
                            }))
                          }
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-zinc-900 to-zinc-950 text-zinc-500">
                          <FilmIcon className="h-9 w-9" />
                          <span className="px-3 text-center text-[11px] font-medium text-zinc-400">
                            {upMovie.title}
                          </span>
                        </div>
                      )}

                      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-amber-200 backdrop-blur-md">
                        <CalendarIcon className="h-3 w-3" />
                        <span>{formatReleaseDateBadge(upMovie.release_date)}</span>
                      </span>

                      {upMovie.vote_average && (
                        <span className="absolute right-2 top-2 rounded-full border border-white/20 bg-black/80 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300 backdrop-blur-md">
                          ★ {upMovie.vote_average.toFixed(1)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                      <div>
                        <p className="line-clamp-2 text-sm font-semibold leading-snug text-white">
                          {upMovie.title}
                        </p>
                        {upMovie.genres.length > 0 && (
                          <p className="mt-1 line-clamp-1 text-[11px] text-zinc-400">
                            {upMovie.genres.slice(0, 2).join(" • ")}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="rounded-md border border-white/10 bg-white/[0.07] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-zinc-200">
                          {upMovie.language}
                        </span>
                        <span className="text-[11px] font-medium text-blue-300 opacity-0 transition group-hover:opacity-100">
                          Details →
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Upcoming Movie Details Modal */}
      {inspectedUpcoming && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upcoming-movie-title"
          onClick={() => setInspectedUpcoming(null)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#0c0e16] shadow-[0_0_50px_rgba(59,130,246,0.28)]"
            onClick={(e) => e.stopPropagation()}
          >
            {inspectedUpcoming.backdrop_url && (
              <div className="relative h-44 w-full overflow-hidden bg-black sm:h-56">
                <Image
                  src={optimizeTmdbPosterUrl(inspectedUpcoming.backdrop_url) ?? inspectedUpcoming.backdrop_url}
                  alt={inspectedUpcoming.title}
                  fill
                  loading="lazy"
                  sizes="(max-width: 768px) 100vw, 672px"
                  className="object-cover opacity-75"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0c0e16] via-[#0c0e16]/40 to-transparent" />
              </div>
            )}

            <div className="p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                      <CalendarIcon className="h-3 w-3" />
                      <span>
                        {formatReleaseDateBadge(inspectedUpcoming.release_date)}
                      </span>
                    </span>
                    <span className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-zinc-200">
                      {formatMovieLanguage(inspectedUpcoming.language)}
                    </span>
                    {inspectedUpcoming.duration_min && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] text-zinc-300">
                        <ClockIcon className="h-3 w-3 text-blue-300" />
                        <span>{inspectedUpcoming.duration_min} min</span>
                      </span>
                    )}
                  </div>

                  <h3
                    id="upcoming-movie-title"
                    className="mt-2.5 text-xl font-bold text-white"
                  >
                    {inspectedUpcoming.title}
                  </h3>

                  {inspectedUpcoming.genres.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {inspectedUpcoming.genres.map((g) => (
                        <span
                          key={g}
                          className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] text-zinc-300"
                        >
                          {g}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setInspectedUpcoming(null)}
                  aria-label={t.close}
                  className="rounded-lg border border-white/10 bg-white/[0.05] p-1.5 text-zinc-400 transition hover:text-white"
                >
                  <XIcon className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-4 max-h-40 overflow-y-auto text-xs leading-relaxed text-zinc-300 sm:text-sm">
                {inspectedUpcoming.overview ||
                  "Synopsis details will update from TMDB closer to the release date."}
              </p>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() => {
                    const chosen = inspectedUpcoming;
                    setInspectedUpcoming(null);
                    onPreviewUpcomingComfort(chosen);
                  }}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-blue-400/50 bg-blue-500/20 px-4 py-2 text-xs font-bold text-blue-100 transition hover:bg-blue-500/30"
                >
                  <span>{t.upcomingPreviewCta} →</span>
                </button>

                <a
                  href={getUpcomingBookMyShowUrl(inspectedUpcoming)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    console.log(
                      "BMS Redirect URL:",
                      getUpcomingBookMyShowUrl(inspectedUpcoming)
                    )
                  }
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-blue-500 px-5 py-2.5 text-xs font-bold text-white shadow-[0_0_24px_rgba(244,63,94,0.3)] transition hover:brightness-110"
                >
                  <span>{t.upcomingCheckBmsCta}</span>
                  <ExternalLinkIcon className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
