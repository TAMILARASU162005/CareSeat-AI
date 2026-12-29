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
import type { Cinema, CinemaShowtimes, Movie, UiLanguage } from "@/types/careseat";

type CinemaCardItem = CinemaShowtimes | Cinema;

function isCinemaShowtimes(item: CinemaCardItem): item is CinemaShowtimes {
  return "venue_id" in item;
}

interface CinemaStepProps {
  uiLang: UiLanguage;
  movie: Movie | null;
  cinemas: CinemaCardItem[];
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

  const normalizedCinemas = useMemo(() => {
    return cinemas.map((c) => {
      const venueId = isCinemaShowtimes(c) ? c.venue_id : c.id;
      const totalScreens = isCinemaShowtimes(c)
        ? c.total_screens || c.screens.length
        : c.screen_count || c.screens.length;
      const mappedNums = isCinemaShowtimes(c) ? c.mapped_screen_numbers : [];
      const showCount = isCinemaShowtimes(c) ? c.showtimes.length : 0;
      const formats = isCinemaShowtimes(c)
        ? Array.from(new Set(c.showtimes.map((s) => s.format)))
        : c.formats_supported;

      return {
        raw: c,
        venueId,
        name: c.name,
        area: c.area,
        address: c.address,
        bmsVenueCode: c.bms_venue_code,
        bmsVenueUrl: c.bms_venue_url,
        accessibility: c.accessibility,
        screens: c.screens,
        totalScreens,
        mappedNums,
        showCount,
        formats,
      };
    });
  }, [cinemas]);

  const areas = useMemo(() => {
    const unique = new Set<string>();
    for (const c of normalizedCinemas) {
      if (c.area) unique.add(c.area);
    }
    return Array.from(unique);
  }, [normalizedCinemas]);

  const filteredCinemas = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return normalizedCinemas.filter((c) => {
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
  }, [normalizedCinemas, searchText, selectedArea]);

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
              {movie && (
                <span className="rounded-full border border-blue-400/40 bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-medium text-blue-200">
                  {movie.title}
                </span>
              )}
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
            {t.allAreas} ({normalizedCinemas.length})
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
      {loading && normalizedCinemas.length === 0 ? (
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
            const active = cinema.venueId === selectedVenueId;
            const signatureScreens = cinema.screens
              .filter(
                (s) =>
                  /imax|epiq|luxon|gold|p\[xl\]|antaraa/i.test(s.name) ||
                  s.has_recliners
              )
              .slice(0, 3);

            return (
              <div
                key={cinema.venueId}
                className={`flex flex-col justify-between rounded-xl border transition ${
                  active
                    ? "border-blue-400/80 bg-blue-500/15 shadow-[0_0_24px_rgba(59,130,246,0.22)]"
                    : "border-white/10 bg-black/40 hover:border-white/25 hover:bg-white/[0.05]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectCinema(cinema.venueId)}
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
                          {cinema.totalScreens}{" "}
                          {cinema.totalScreens === 1 ? "Screen" : "Screens"}
                          {cinema.totalScreens > 1
                            ? ` (1–${cinema.totalScreens})`
                            : ""}
                        </span>
                        <ChevronRightIcon className="h-3.5 w-3.5" />
                      </span>
                      {cinema.showCount > 0 && (
                        <span className="text-[10px] text-zinc-400">
                          {cinema.showCount} shows
                        </span>
                      )}
                    </div>
                  </div>

                  {movie && cinema.mappedNums.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md border border-emerald-400/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                        Playing on Screen{" "}
                        {cinema.mappedNums.map((n) => `#${n}`).join(", ")}
                      </span>
                    </div>
                  )}

                  {signatureScreens.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {signatureScreens.map((scr) => (
                        <span
                          key={scr.id}
                          className="rounded-md border border-purple-400/35 bg-purple-500/10 px-2 py-0.5 text-[10px] font-medium text-purple-200"
                        >
                          S{scr.screen_number}: {scr.name} (
                          {scr.capacity_verified ? "" : "~"}
                          {scr.capacity})
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md border border-blue-400/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-200">
                      {cinema.area}
                    </span>
                    {cinema.formats.map((fmt) => (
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
                  </div>
                </button>

                <div className="flex items-center justify-between border-t border-white/10 px-4 py-2 text-[11px]">
                  <span className="text-zinc-500">
                    {cinema.bmsVenueCode
                      ? `Verified BMS (${cinema.bmsVenueCode})`
                      : "Coimbatore Cinemas"}
                  </span>
                  <a
                    href={cinema.bmsVenueUrl}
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
