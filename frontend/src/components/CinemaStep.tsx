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
  onSelectCinema: (cinema: CinemaShowtimes) => void;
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

  const areas = useMemo(() => {
    const unique = new Set<string>();
    for (const c of cinemas) {
      if (c.area) unique.add(c.area);
    }
    return Array.from(unique);
  }, [cinemas]);

  const filteredCinemas = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return cinemas.filter((c) => {
      const areaMatch =
        selectedArea === "ALL" ||
        c.area.toLowerCase() === selectedArea.toLowerCase();
      const queryMatch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.area.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.screens.some((s) => s.name.toLowerCase().includes(q));
      return areaMatch && queryMatch;
    });
  }, [cinemas, searchText, selectedArea]);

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
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-white sm:text-xl">
                {t.step2Title}
              </h2>
              <span className="rounded-full border border-blue-400/40 bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-medium text-blue-200">
                {movie.title}
              </span>
            </div>
            <p className="text-xs text-zinc-400 sm:text-sm">{t.step2Desc}</p>
          </div>
        </div>

        <span className="self-start rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1 text-[11px] font-medium text-amber-200">
          {t.demoShowtimesBadge}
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
            className="w-full rounded-xl border border-white/15 bg-black/45 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-blue-400 focus:outline-none"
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
            {t.allAreas} ({cinemas.length})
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

      {/* Cinemas Grid */}
      {loading ? (
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-40 animate-pulse rounded-xl border border-white/10 bg-white/[0.04]"
            />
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
            const screenCount = cinema.screens.length;
            const signatureScreens = cinema.screens
              .filter(
                (s) =>
                  /imax|epiq|luxon|gold|p\[xl\]|antaraa/i.test(s.name) ||
                  s.has_recliners
              )
              .slice(0, 3);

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
                  onClick={() => onSelectCinema(cinema)}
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
                    <div className="flex flex-col items-end gap-1">
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-blue-400/40 bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-200 group-hover:bg-blue-500/25">
                        <span>
                          {screenCount} {screenCount === 1 ? "Screen" : "Screens"}
                        </span>
                        <ChevronRightIcon className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        {cinema.showtimes.length} shows
                      </span>
                    </div>
                  </div>

                  {signatureScreens.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {signatureScreens.map((scr) => (
                        <span
                          key={scr.id}
                          className="rounded-md border border-purple-400/35 bg-purple-500/10 px-2 py-0.5 text-[10px] font-medium text-purple-200"
                        >
                          {scr.name} ({scr.capacity_verified ? "" : "~"}
                          {scr.capacity})
                        </span>
                      ))}
                    </div>
                  )}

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
                        Sample: Ramp
                      </span>
                    )}
                    {cinema.accessibility.has_elevator && (
                      <span className="rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-200">
                        Sample: Lift
                      </span>
                    )}
                    {cinema.accessibility.cc_hardware_type !== "none" && (
                      <span className="rounded-md border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-200">
                        Sample: CC
                      </span>
                    )}
                    {cinema.accessibility.has_ad_headphones && (
                      <span className="rounded-md border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-200">
                        Sample: AD
                      </span>
                    )}
                  </div>
                </button>

                <div className="flex items-center justify-between border-t border-white/10 px-4 py-2 text-[11px]">
                  <span className="text-zinc-500">
                    {cinema.bms_venue_code
                      ? `Verified BMS (${cinema.bms_venue_code})`
                      : "Coimbatore Cinemas"}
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
