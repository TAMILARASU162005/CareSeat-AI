"use client";

import Image from "next/image";
import React, { useMemo, useState } from "react";

import { FilmIcon } from "@/components/Icons";
import { UI_COPY, formatMovieLanguage } from "@/lib/i18n";
import type { Movie, UiLanguage } from "@/types/careseat";

interface MovieSelectorProps {
  uiLang: UiLanguage;
  movies: Movie[];
  loading: boolean;
  error: string | null;
  selectedLanguage: string;
  onSelectLanguage: (lang: string) => void;
  selectedMovieId: string | null;
  onSelectMovie: (movie: Movie) => void;
}

export function MovieSelector({
  uiLang,
  movies,
  loading,
  error,
  selectedLanguage,
  onSelectLanguage,
  selectedMovieId,
  onSelectMovie,
}: MovieSelectorProps) {
  const t = UI_COPY[uiLang];
  const [brokenPosters, setBrokenPosters] = useState<Record<string, boolean>>(
    {}
  );

  const languageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const movie of movies) {
      const code = (movie.language || "unknown").trim().toLowerCase();
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [movies]);

  const filteredMovies = useMemo(() => {
    if (selectedLanguage === "ALL") {
      return movies;
    }
    return movies.filter(
      (movie) =>
        (movie.language || "").trim().toLowerCase() ===
        selectedLanguage.toLowerCase()
    );
  }, [movies, selectedLanguage]);

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-white sm:text-xl">
            {t.step1Title}
          </h2>
          <p className="text-xs text-zinc-400 sm:text-sm">{t.step1Desc}</p>
        </div>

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
            {t.allLanguages} ({movies.length})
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
      </div>

      {loading ? (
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
      ) : error ? (
        <div className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      ) : filteredMovies.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-white/15 bg-black/20 p-8 text-center text-sm text-zinc-400">
          {t.noMoviesEmpty}
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredMovies.map((movie) => {
            const selected = movie.id === selectedMovieId;
            const showFallback = !movie.poster_url || brokenPosters[movie.id];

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
                      src={movie.poster_url}
                      alt={movie.title}
                      fill
                      sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 20vw"
                      className="object-cover transition duration-300 group-hover:scale-105"
                      onError={() =>
                        setBrokenPosters((prev) => ({
                          ...prev,
                          [movie.id]: true,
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
      )}
    </section>
  );
}
