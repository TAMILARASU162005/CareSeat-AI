"use client";

import React, { useMemo, useState } from "react";

import {
  ArrowLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  MapPinIcon,
  SearchIcon,
} from "@/components/Icons";
import { UI_COPY } from "@/lib/i18n";
import type { CinemaShowtimes, Movie, UiLanguage } from "@/types/careseat";

interface CinemaStepProps {
  uiLang: UiLanguage;
  movie: Movie;
  cinemas: CinemaShowtimes[];
  loading: boolean;
  error: string | null;
  selectedVenueId: string | null;
  onSelectCinema: (venueId: string) => void;
  onBack: () => void;
}

export function CinemaStep({
  uiLang,
  movie,
  cinemas,
  loading,
  error,
  selectedVenueId,
  onSelectCinema,
  onBack,
}: CinemaStepProps) {
  const t = UI_COPY[uiLang];
  const [searchText, setSearchText] = useState("");
  const [selectedArea, setSelectedArea] = useState("ALL");

  // Only keep theatres that have active showtimes for this movie
  const runningCinemas = useMemo(
    () => cinemas.filter((c) => c.showtimes.length > 0),
    [cinemas]
  );

  const areas = useMemo(() => {
    const unique = new Set<string>();
    for (const c of runningCinemas) {
      if (c.area) unique.add(c.area);
    }
    return Array.from(unique);
  }, [runningCinemas]);

  const filteredCinemas = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return runningCinemas.filter((c) => {
      const areaMatch =
        selectedArea === "ALL" ||
        c.area.toLowerCase() === selectedArea.toLowerCase();
      const queryMatch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.area.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q);
      return areaMatch && queryMatch;
    });
  }, [runningCinemas, searchText, selectedArea]);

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
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-white sm:text-xl">
                {t.step2Title}
              </h2>
              <span className="rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                {movie.title}
              </span>
            </div>
            <p className="text-xs text-zinc-400 sm:text-sm">{t.step2Desc}</p>
          </div>
        </div>

        <span className="self-start rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-200">
          Playing at {runningCinemas.length}{" "}
          {runningCinemas.length === 1 ? "Theatre" : "Theatres"}
        </span>
      </div>

      {/* Search + Area filter pills */}
      <div className="mt-5 flex flex-col gap-3">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={t.searchCinemasPlaceholder}
            className="min-h-[44px] w-full rounded-xl border border-white/15 bg-black/45 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-blue-400 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedArea("ALL")}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              selectedArea === "ALL"
                ? "border-blue-400/70 bg-blue-500/20 text-blue-200"
                : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25"
            }`}
          >
            {t.allAreas} ({runningCinemas.length})
          </button>
          {areas.map((area) => (
            <button
              key={area}
              type="button"
              onClick={() => setSelectedArea(area)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                selectedArea === area
                  ? "border-blue-400/70 bg-blue-500/20 text-blue-200"
                  : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25"
              }`}
            >
              {area}
            </button>
          ))}
        </div>
      </div>

      {/* Running Coimbatore Cinemas Grid */}
      {loading && runningCinemas.length === 0 ? (
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="animate-pulse rounded-xl border border-white/10 bg-white/[0.04] p-4"
            >
              <div className="flex justify-between gap-3">
                <div className="h-5 w-1/2 rounded bg-white/10" />
                <div className="h-5 w-20 rounded-full bg-white/10" />
              </div>
              <div className="mt-2 h-3.5 w-3/4 rounded bg-white/10" />
              <div className="mt-4 flex gap-2">
                <div className="h-5 w-16 rounded bg-white/10" />
                <div className="h-5 w-16 rounded bg-white/10" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      ) : filteredCinemas.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-white/15 bg-black/20 p-8 text-center text-sm text-zinc-400">
          {t.noCinemasEmpty}
        </div>
      ) : (
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {filteredCinemas.map((cinema) => {
            const active = cinema.venue_id === selectedVenueId;
            const formats = Array.from(
              new Set(cinema.showtimes.map((s) => s.format))
            );

            return (
              <div
                key={cinema.venue_id}
                className={`flex flex-col justify-between rounded-xl border transition ${
                  active
                    ? "border-blue-400/80 bg-blue-500/15 shadow-[0_0_24px_rgba(59,130,246,0.22)]"
                    : "border-white/10 bg-black/40 hover:border-white/25 hover:bg-white/[0.05]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectCinema(cinema.venue_id)}
                  className="group flex flex-1 flex-col justify-between p-4 text-left"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-white sm:text-base">
                        {cinema.name}
                      </h3>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400">
                        <MapPinIcon className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                        <span>{cinema.address}</span>
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 group-hover:bg-emerald-500/25">
                      <span>{cinema.showtimes.length} shows</span>
                      <ChevronRightIcon className="h-3.5 w-3.5" />
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md border border-blue-400/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-200">
                      {cinema.area}
                    </span>
                    {formats.map((fmt) => (
                      <span
                        key={fmt}
                        className="rounded-md border border-white/10 bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-200"
                      >
                        {fmt}
                      </span>
                    ))}
                    {cinema.accessibility.has_wheelchair_ramp && (
                      <span className="rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-200">
                        Ramp
                      </span>
                    )}
                    {cinema.accessibility.has_elevator && (
                      <span className="rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-200">
                        Lift
                      </span>
                    )}
                  </div>
                </button>

                <div className="flex items-center justify-between border-t border-white/10 px-4 py-2 text-[11px]">
                  <span className="text-zinc-500">
                    {cinema.bms_venue_code
                      ? `Verified BMS (${cinema.bms_venue_code})`
                      : "Coimbatore Cinema"}
                  </span>
                  <a
                    href={cinema.bms_venue_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-rose-300 transition hover:text-rose-200 hover:underline"
                  >
                    <span>{t.openTheatreOnBms}</span>
                    <ExternalLinkIcon className="h-3 w-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
