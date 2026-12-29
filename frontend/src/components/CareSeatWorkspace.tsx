"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminLayoutDrawer } from "@/components/AdminLayoutDrawer";
import { CinemaStep } from "@/components/CinemaStep";
import { GroupModePanel } from "@/components/GroupModePanel";
import { HandoffConfirmationModal } from "@/components/HandoffConfirmationModal";
import { Header } from "@/components/Header";
import {
  AlertIcon,
  ArrowLeftIcon,
  CheckIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  RefreshIcon,
  ShareIcon,
  UsersIcon,
} from "@/components/Icons";
import { MovieSelector } from "@/components/MovieSelector";
import { ProfilePicker } from "@/components/ProfilePicker";
import { QuickComfortQuizModal } from "@/components/QuickComfortQuizModal";
import { RecommendationsStrip } from "@/components/RecommendationsStrip";
import { ScreeningControls } from "@/components/ScreeningControls";
import { SeatComparator } from "@/components/SeatComparator";
import { SeatHeatmap } from "@/components/SeatHeatmap";
import { SeatInspector } from "@/components/SeatInspector";
import { ShowtimeStep } from "@/components/ShowtimeStep";
import {
  ApiError,
  createBookMyShowHandoff,
  fetchCinemas,
  fetchHealth,
  fetchMovieShowtimes,
  fetchMovies,
  fetchProfiles,
  scoreGroupSeats,
  scoreSeats,
} from "@/lib/api";
import { clearClientCaches } from "@/lib/cache";
import { UI_COPY } from "@/lib/i18n";
import type {
  BookingStep,
  BookMyShowHandoffResponse,
  Cinema,
  CinemaMovieSummary,
  CinemaScreen,
  CinemaShowtimes,
  ComfortProfile,
  FormatType,
  GroupMemberInput,
  GroupRecommendation,
  HealthResponse,
  HeatmapLayer,
  Movie,
  MovieShowtimesResponse,
  ProjectionType,
  ScoreGroupResponse,
  ScoreSeatsResponse,
  ScoredSeat,
  ShowtimeSlot,
  UiLanguage,
} from "@/types/careseat";

interface CareSeatWorkspaceProps {
  hasLogo?: boolean;
}

function normalizeFormat(fmt: string): FormatType {
  if (fmt === "DOLBY_2D" || fmt === "3D" || fmt === "SCREENX") {
    return fmt;
  }
  return "2D";
}

function normalizeProjection(proj: string): ProjectionType {
  if (proj === "laser_high_brightness" || proj === "dolby_vision") {
    return proj;
  }
  return "standard_2d";
}

function predictBookMyShowDeepLink(params: {
  movie: Movie | null;
  fallbackMovie?: CinemaMovieSummary | null;
  slot?: ShowtimeSlot | null;
  showDate?: string;
  cinema?: Cinema | CinemaShowtimes | null;
}): string {
  const { movie, fallbackMovie, slot, showDate, cinema } = params;
  if (slot?.bms_showtime_url && !slot.bms_showtime_url.includes("/cinemas/")) {
    return slot.bms_showtime_url;
  }
  if (fallbackMovie?.bms_movie_url) {
    return fallbackMovie.bms_movie_url;
  }
  if (movie?.bms_movie_code) {
    const cleanSlug =
      movie.bms_slug ||
      movie.slug.replace(/-\d+$/, "") ||
      "movie";
    if (showDate && /^\d{4}-\d{2}-\d{2}$/.test(showDate)) {
      return `https://in.bookmyshow.com/buytickets/${cleanSlug}-coimbatore/movie-coim-${movie.bms_movie_code}-MT/${showDate.replaceAll(
        "-",
        ""
      )}`;
    }
    return `https://in.bookmyshow.com/movies/coimbatore/${cleanSlug}/${movie.bms_movie_code}`;
  }
  if (movie?.bms_movie_url) {
    return movie.bms_movie_url;
  }
  const title = movie?.title ?? fallbackMovie?.title;
  if (title) {
    return `https://in.bookmyshow.com/explore/movies-coimbatore?q=${encodeURIComponent(
      title
    ).replace(/%20/g, "+")}`;
  }
  if (cinema?.bms_venue_url) {
    return cinema.bms_venue_url;
  }
  return "https://in.bookmyshow.com/movies/coimbatore";
}

export function CareSeatWorkspace({ hasLogo = false }: CareSeatWorkspaceProps) {
  const [uiLang, setUiLang] = useState<UiLanguage>("en");
  const [step, setStep] = useState<BookingStep>(1);

  // Health, Movies, Profiles, Direct Cinemas
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState(false);

  const [movies, setMovies] = useState<Movie[]>([]);
  const [moviesLoading, setMoviesLoading] = useState(true);
  const [moviesError, setMoviesError] = useState<string | null>(null);

  const [allCinemas, setAllCinemas] = useState<Cinema[]>([]);
  const [allCinemasLoading, setAllCinemasLoading] = useState(false);
  const [allCinemasError, setAllCinemasError] = useState<string | null>(null);

  const [profiles, setProfiles] = useState<ComfortProfile[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(true);
  const [profilesError, setProfilesError] = useState<string | null>(null);

  // Step 1 -> Step 2 -> Step 3 selections
  const [selectedLanguage, setSelectedLanguage] = useState<string>("ALL");
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);

  const [showtimesData, setShowtimesData] =
    useState<MovieShowtimesResponse | null>(null);
  const [showtimesLoading, setShowtimesLoading] = useState(false);
  const [showtimesError, setShowtimesError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [selectedScreenId, setSelectedScreenId] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<ShowtimeSlot | null>(null);

  // Step 4 scoring, mode, and tools
  const [seatMode, setSeatMode] = useState<"solo" | "group">("solo");
  const [heatmapLayer, setHeatmapLayer] = useState<HeatmapLayer>("comfort");

  const [selectedProfileCode, setSelectedProfileCode] = useState<string | null>(
    null
  );
  const [customWeights, setCustomWeights] = useState<Record<
    string,
    number
  > | null>(null);
  const [customQuizLabel, setCustomQuizLabel] = useState<string | null>(null);
  const [quizModalOpen, setQuizModalOpen] = useState(false);

  const [groupMembers, setGroupMembers] = useState<GroupMemberInput[]>([
    { label: "Person 1", profile_code: "neck_low_strain" },
    { label: "Person 2", profile_code: "orthopedic_comfort" },
  ]);
  const [groupData, setGroupData] = useState<ScoreGroupResponse | null>(null);
  const [groupLoading, setGroupLoading] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  const [format, setFormat] = useState<FormatType>("2D");
  const [projectionType, setProjectionType] =
    useState<ProjectionType>("standard_2d");
  const [ccEnabled, setCcEnabled] = useState<boolean>(false);
  const [adEnabled, setAdEnabled] = useState<boolean>(false);
  const [hasRampOrElevator, setHasRampOrElevator] = useState<boolean>(true);

  const [scoreData, setScoreData] = useState<ScoreSeatsResponse | null>(null);
  const [scoringLoading, setScoringLoading] = useState(false);
  const [scoringError, setScoringError] = useState<string | null>(null);
  const [inspectedSeatLabel, setInspectedSeatLabel] = useState<string | null>(
    null
  );
  const [selectedSeatLabels, setSelectedSeatLabels] = useState<string[]>([]);
  const [compareSeatLabels, setCompareSeatLabels] = useState<string[]>([]);
  const [layoutRefreshTick, setLayoutRefreshTick] = useState(0);

  // Handoff & Toast state
  const [handoffSubmitting, setHandoffSubmitting] = useState(false);
  const [handoffModalData, setHandoffModalData] =
    useState<BookMyShowHandoffResponse | null>(null);
  const [handoffToast, setHandoffToast] = useState<string | null>(null);

  const [reloadTick, setReloadTick] = useState(0);
  const t = UI_COPY[uiLang];

  // Initial load: health, profiles, movies, plus background prefetch of Coimbatore theatres
  useEffect(() => {
    const controller = new AbortController();

    async function loadInitial() {
      setHealthLoading(true);
      setHealthError(false);
      setMoviesLoading(true);
      setMoviesError(null);
      setProfilesLoading(true);
      setProfilesError(null);
      setAllCinemasLoading(true);
      setAllCinemasError(null);

      const force = reloadTick > 0;
      const [healthRes, profilesRes, moviesRes, cinemasRes] =
        await Promise.allSettled([
          fetchHealth(controller.signal),
          fetchProfiles(controller.signal, force),
          fetchMovies(undefined, controller.signal, force),
          fetchCinemas("Coimbatore", controller.signal, force),
        ]);

      if (controller.signal.aborted) return;

      if (healthRes.status === "fulfilled") {
        setHealth(healthRes.value);
        setHealthError(false);
      } else {
        setHealth(null);
        setHealthError(true);
      }
      setHealthLoading(false);

      if (profilesRes.status === "fulfilled") {
        setProfiles(profilesRes.value);
        setProfilesError(null);
        setSelectedProfileCode(
          (prev) => prev ?? profilesRes.value[0]?.code ?? null
        );
        if (profilesRes.value.length >= 2) {
          setGroupMembers((prev) =>
            prev.map((m, idx) =>
              profilesRes.value.some((p) => p.code === m.profile_code)
                ? m
                : {
                    ...m,
                    profile_code:
                      profilesRes.value[idx % profilesRes.value.length].code,
                  }
            )
          );
        }
      } else {
        setProfilesError(
          profilesRes.reason instanceof ApiError
            ? profilesRes.reason.message
            : "Failed to load comfort profiles."
        );
      }
      setProfilesLoading(false);

      if (moviesRes.status === "fulfilled") {
        setMovies(moviesRes.value);
        setMoviesError(null);
      } else {
        setMoviesError(
          moviesRes.reason instanceof ApiError
            ? moviesRes.reason.message
            : "Failed to load movies."
        );
      }
      setMoviesLoading(false);

      if (cinemasRes.status === "fulfilled") {
        setAllCinemas(cinemasRes.value);
        setAllCinemasError(null);
      } else {
        setAllCinemasError(
          cinemasRes.reason instanceof ApiError
            ? cinemasRes.reason.message
            : "Failed to load Coimbatore theatres."
        );
      }
      setAllCinemasLoading(false);
    }

    void loadInitial();
    return () => controller.abort();
  }, [reloadTick]);

  // Fetch Coimbatore showtimes whenever a movie is selected
  useEffect(() => {
    if (!selectedMovie) return;
    const controller = new AbortController();

    async function loadShowtimes() {
      setShowtimesLoading(true);
      setShowtimesError(null);
      try {
        const res = await fetchMovieShowtimes(
          selectedMovie!.id,
          selectedDate || undefined,
          controller.signal,
          layoutRefreshTick > 0
        );
        setShowtimesData(res);
        if (!selectedDate) {
          setSelectedDate(res.date);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setShowtimesError(
          err instanceof ApiError
            ? err.message
            : "Failed to load Coimbatore theatres & showtimes."
        );
      } finally {
        if (!controller.signal.aborted) {
          setShowtimesLoading(false);
        }
      }
    }

    void loadShowtimes();
    return () => controller.abort();
  }, [selectedMovie, selectedDate, layoutRefreshTick]);

  const selectedCinemaInfo: CinemaShowtimes | Cinema | null = useMemo(() => {
    if (!selectedVenueId) return null;
    if (showtimesData) {
      const found = showtimesData.cinemas.find(
        (c) => c.venue_id === selectedVenueId
      );
      if (found) return found;
    }
    return allCinemas.find((c) => c.id === selectedVenueId) ?? null;
  }, [showtimesData, allCinemas, selectedVenueId]);

  const activeAuditoriumId = useMemo(() => {
    if (selectedSlot?.auditorium_id) return selectedSlot.auditorium_id;
    if (selectedScreenId) return selectedScreenId;
    if (selectedCinemaInfo) {
      return selectedCinemaInfo.screens[0]?.id ?? null;
    }
    return null;
  }, [selectedSlot, selectedScreenId, selectedCinemaInfo]);

  // Score screen seats cleanly when user reaches Step 4
  useEffect(() => {
    if (step !== 4 || !selectedMovie) return;
    const effectiveProfile = customWeights
      ? "custom_quiz"
      : selectedProfileCode;
    if (!effectiveProfile) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setScoringLoading(true);
      setScoringError(null);
      try {
        const res = await scoreSeats(
          {
            profile_code: effectiveProfile,
            auditorium_id: activeAuditoriumId,
            movie_id: selectedMovie.id,
            duration_min: selectedMovie.duration_min || 135,
            format,
            projection_type: projectionType,
            cc_enabled: ccEnabled,
            ad_enabled: adEnabled,
            has_ramp_or_elevator: hasRampOrElevator,
            custom_weights: customWeights,
          },
          controller.signal
        );
        setScoreData(res);
        setInspectedSeatLabel((prev) => {
          if (prev && res.seats.some((s) => s.seat_label === prev)) {
            return prev;
          }
          return res.top_3[0]?.seat_label ?? res.seats[0]?.seat_label ?? null;
        });

        const allLabels = new Set(res.seats.map((s) => s.seat_label));
        const eligibleSet = new Set(
          res.seats.filter((s) => s.eligible).map((s) => s.seat_label)
        );
        setCompareSeatLabels((prev) => prev.filter((l) => allLabels.has(l)));
        if (seatMode === "solo") {
          setSelectedSeatLabels((prev) =>
            prev.filter((label) => eligibleSet.has(label))
          );
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setScoringError(
          err instanceof ApiError
            ? err.message
            : "Failed to score auditorium seats."
        );
      } finally {
        if (!controller.signal.aborted) {
          setScoringLoading(false);
        }
      }
    }, 60);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    step,
    seatMode,
    selectedProfileCode,
    customWeights,
    activeAuditoriumId,
    selectedMovie,
    format,
    projectionType,
    ccEnabled,
    adEnabled,
    hasRampOrElevator,
    layoutRefreshTick,
  ]);

  // Score Group (2-4 members) whenever in Group mode on Step 4
  useEffect(() => {
    if (
      step !== 4 ||
      seatMode !== "group" ||
      !selectedMovie ||
      groupMembers.length < 2
    ) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setGroupLoading(true);
      setGroupError(null);
      try {
        const res = await scoreGroupSeats(
          {
            auditorium_id: activeAuditoriumId,
            movie_id: selectedMovie.id,
            duration_min: selectedMovie.duration_min || 135,
            format,
            projection_type: projectionType,
            cc_enabled: ccEnabled,
            ad_enabled: adEnabled,
            has_ramp_or_elevator: hasRampOrElevator,
            members: groupMembers,
          },
          controller.signal
        );
        setGroupData(res);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setGroupError(
          err instanceof ApiError
            ? err.message
            : "Failed to compute group seats."
        );
      } finally {
        if (!controller.signal.aborted) {
          setGroupLoading(false);
        }
      }
    }, 70);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    step,
    seatMode,
    groupMembers,
    activeAuditoriumId,
    selectedMovie,
    format,
    projectionType,
    ccEnabled,
    adEnabled,
    hasRampOrElevator,
    layoutRefreshTick,
  ]);

  const scrollToTop = () => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleSelectMovie = (movie: Movie) => {
    if (selectedMovie?.id !== movie.id) {
      setSelectedDate("");
      setShowtimesData(null);
      setSelectedVenueId(null);
      setSelectedScreenId(null);
      setSelectedSlot(null);
      setSelectedSeatLabels([]);
      setCompareSeatLabels([]);
      setScoreData(null);
      setGroupData(null);
    }
    setSelectedMovie(movie);
    setStep(2);
    scrollToTop();
  };

  const handleSelectCinemaById = (venueId: string) => {
    const foundShowtimeCinema = showtimesData?.cinemas.find(
      (c) => c.venue_id === venueId
    );
    const foundBaseCinema = allCinemas.find((c) => c.id === venueId);
    const target = foundShowtimeCinema ?? foundBaseCinema;
    if (!target) return;

    if (selectedVenueId !== venueId) {
      setSelectedSlot(null);
      setSelectedScreenId(target.screens[0]?.id ?? null);
      setSelectedSeatLabels([]);
      setCompareSeatLabels([]);
    }
    setSelectedVenueId(venueId);
    setProjectionType(normalizeProjection(target.projection_type));
    setHasRampOrElevator(
      Boolean(
        target.accessibility.has_wheelchair_ramp ||
          target.accessibility.has_elevator
      )
    );
    setStep(3);
    scrollToTop();
  };

  const handleSelectScreen = useCallback((screen: CinemaScreen) => {
    setSelectedScreenId(screen.id);
    setSelectedSlot(null);
    setProjectionType(normalizeProjection(screen.projection_type));
    setFormat(normalizeFormat(screen.default_format));
  }, []);

  const handleChangeDate = useCallback((nextDate: string) => {
    setSelectedDate(nextDate);
    setSelectedSlot(null);
  }, []);

  const handleSelectShowtime = (
    slot: ShowtimeSlot,
    resolvedMovie?: CinemaMovieSummary
  ) => {
    if (resolvedMovie && (!selectedMovie || selectedMovie.id !== resolvedMovie.movie_id)) {
      const matched = movies.find((m) => m.id === resolvedMovie.movie_id);
      if (matched) {
        setSelectedMovie(matched);
      } else {
        setSelectedMovie({
          id: resolvedMovie.movie_id,
          tmdb_id: 0,
          title: resolvedMovie.title,
          slug: resolvedMovie.slug,
          language: resolvedMovie.language,
          duration_min: resolvedMovie.duration_min || 135,
          long_runtime_warning: (resolvedMovie.duration_min || 135) > 150,
          release_date: null,
          poster_url: resolvedMovie.poster_url,
          bms_movie_code: resolvedMovie.bms_movie_code,
          bms_movie_url: resolvedMovie.bms_movie_url,
        });
      }
    }

    setSelectedSlot(slot);
    setSelectedScreenId(slot.auditorium_id);
    setFormat(normalizeFormat(slot.format));
    setProjectionType(normalizeProjection(slot.projection_type));
    setCcEnabled(slot.cc_enabled);
    setAdEnabled(slot.ad_enabled);
    setSelectedSeatLabels([]);
    setCompareSeatLabels([]);
    setStep(4);
    scrollToTop();
  };

  const inspectedSeat: ScoredSeat | null = useMemo(() => {
    if (!scoreData) return null;
    return (
      scoreData.seats.find((s) => s.seat_label === inspectedSeatLabel) ??
      scoreData.top_3[0] ??
      null
    );
  }, [scoreData, inspectedSeatLabel]);

  const compareSeats: ScoredSeat[] = useMemo(() => {
    if (!scoreData) return [];
    return compareSeatLabels
      .map((lbl) => scoreData.seats.find((s) => s.seat_label === lbl))
      .filter((s): s is ScoredSeat => Boolean(s));
  }, [scoreData, compareSeatLabels]);

  const handleToggleCompareSeat = useCallback((seat: ScoredSeat) => {
    setCompareSeatLabels((prev) => {
      if (prev.includes(seat.seat_label)) {
        return prev.filter((item) => item !== seat.seat_label);
      }
      if (prev.length >= 2) {
        return [prev[1], seat.seat_label];
      }
      return [...prev, seat.seat_label];
    });
  }, []);

  const handleToggleSelectSeat = useCallback((seatLabel: string) => {
    setSelectedSeatLabels((prev) =>
      prev.includes(seatLabel)
        ? prev.filter((item) => item !== seatLabel)
        : [...prev, seatLabel]
    );
  }, []);

  const handleAutoPickTop2 = useCallback(() => {
    if (!scoreData) return;
    setSelectedSeatLabels(scoreData.top_3.slice(0, 2).map((s) => s.seat_label));
  }, [scoreData]);

  const handleChangeGroupSize = useCallback(
    (size: number) => {
      setGroupMembers((prev) => {
        if (size === prev.length) return prev;
        if (size < prev.length) return prev.slice(0, size);
        const fallbackCode = profiles[0]?.code ?? "neck_low_strain";
        const next = [...prev];
        while (next.length < size) {
          next.push({
            label: `Person ${next.length + 1}`,
            profile_code:
              profiles[next.length % Math.max(1, profiles.length)]?.code ??
              fallbackCode,
          });
        }
        return next;
      });
    },
    [profiles]
  );

  const handleChangeMemberProfile = useCallback(
    (index: number, profileCode: string) => {
      setGroupMembers((prev) =>
        prev.map((m, idx) =>
          idx === index ? { ...m, profile_code: profileCode } : m
        )
      );
    },
    []
  );

  const handleApplyGroup = useCallback(
    (grp: GroupRecommendation) => {
      setSelectedSeatLabels(grp.seat_labels);
      const firstSeat = grp.seat_labels[0];
      if (firstSeat) {
        setInspectedSeatLabel(firstSeat);
      }
      if (scoreData) {
        setHandoffToast(
          `Selected ${grp.seat_labels.join(", ")} (Combined Comfort ${grp.combined_score.toFixed(
            1
          )}/100)`
        );
        setTimeout(() => setHandoffToast(null), 3000);
      }
    },
    [scoreData]
  );

  const selectedDateLabel = useMemo(() => {
    const match = showtimesData?.available_dates.find(
      (d) => d.date === selectedDate
    );
    return match?.label ?? selectedDate;
  }, [showtimesData, selectedDate]);

  const backupSeatLabels = useMemo(() => {
    if (!scoreData) return [];
    const chosen = new Set(selectedSeatLabels);
    return scoreData.backup_seats
      .map((s) => s.seat_label)
      .filter((label) => !chosen.has(label));
  }, [scoreData, selectedSeatLabels]);

  const groupHighlightSeatLabels = useMemo(() => {
    if (seatMode !== "group" || !groupData?.top_groups[0]) return [];
    return groupData.top_groups[0].seat_labels;
  }, [seatMode, groupData]);

  const maxReachableStep: BookingStep = useMemo(() => {
    if (selectedSlot && selectedMovie && selectedCinemaInfo) return 4;
    if (selectedCinemaInfo) return 3;
    return 2; // Theatres step is always directly browsable cleanly!
  }, [selectedMovie, selectedCinemaInfo, selectedSlot]);

  const handleSharePick = async () => {
    if (!selectedMovie || !selectedCinemaInfo || !selectedSlot) return;
    const screenLabel = scoreData?.screen_name ?? selectedSlot.screen_name;
    const chosen =
      selectedSeatLabels.length > 0
        ? selectedSeatLabels
        : scoreData?.top_3.slice(0, 2).map((s) => s.seat_label) ?? [];

    let avgScoreText = "";
    if (scoreData && chosen.length > 0) {
      const matched = scoreData.seats.filter((s) =>
        chosen.includes(s.seat_label)
      );
      if (matched.length > 0) {
        const avg =
          matched.reduce((acc, s) => acc + s.score, 0) / matched.length;
        avgScoreText = ` · Comfort Score ${avg.toFixed(1)}/100`;
      }
    }

    const bmsLink = predictBookMyShowDeepLink({
      movie: selectedMovie,
      slot: selectedSlot,
      showDate: selectedDate,
      cinema: selectedCinemaInfo,
    });

    const message = [
      `🎬 *CareSeat.AI Comfort Seat Pick*`,
      `Movie: ${selectedMovie.title}`,
      `Theatre: ${selectedCinemaInfo.name} (${selectedCinemaInfo.area})`,
      `Screen ${selectedSlot.screen_number}: ${screenLabel}${
        scoreData
          ? ` (${scoreData.screen_width_ft}×${scoreData.screen_height_ft} ft · ${scoreData.audio_system})`
          : ""
      }`,
      `Show: ${selectedDateLabel} • ${selectedSlot.show_time_label} (${format})`,
      `Seats: ${chosen.join(", ") || "TBD"}${avgScoreText}`,
      `BookMyShow: ${bmsLink}`,
    ].join("\n");

    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(message).catch(() => {});
      setHandoffToast(t.shareCopied);
      setTimeout(() => setHandoffToast(null), 3200);
    }
  };

  const triggerBookMyShowHandoff = async (
    seatsToSend: string[],
    overrideMovieSummary?: CinemaMovieSummary | null
  ) => {
    if (!selectedCinemaInfo && !selectedMovie && !overrideMovieSummary) return;
    setHandoffSubmitting(true);

    const effectiveMovieId =
      overrideMovieSummary?.movie_id ?? selectedMovie?.id ?? null;
    const effectiveMovieTitle =
      overrideMovieSummary?.title ?? selectedMovie?.title ?? null;

    const targetFallbackUrl = predictBookMyShowDeepLink({
      movie: selectedMovie,
      fallbackMovie: overrideMovieSummary,
      slot: selectedSlot,
      showDate: selectedDate,
      cinema: selectedCinemaInfo,
    });

    const hasSeats = seatsToSend.length > 0;
    const syncBackup = hasSeats ? backupSeatLabels : [];

    const openedWin = window.open(
      targetFallbackUrl,
      "_blank",
      "noopener,noreferrer"
    );

    try {
      const res = await createBookMyShowHandoff({
        movie_id: effectiveMovieId,
        movie_title: effectiveMovieTitle,
        showtime_id: selectedSlot?.id ?? null,
        bms_showtime_url: selectedSlot?.bms_showtime_url ?? null,
        venue_name: selectedCinemaInfo?.name ?? null,
        screen_name:
          scoreData?.screen_name ?? selectedSlot?.screen_name ?? null,
        show_date: selectedDate || null,
        show_time: selectedSlot?.show_time_label ?? null,
        format: selectedSlot ? format : null,
        profile_code: hasSeats
          ? customWeights
            ? "custom_quiz"
            : selectedProfileCode
          : null,
        selected_seat_labels: seatsToSend,
        backup_seat_labels: syncBackup,
      });

      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(res.copy_text).catch(() => {});
      }

      if (
        openedWin &&
        !openedWin.closed &&
        res.bookmyshow_url !== targetFallbackUrl
      ) {
        try {
          openedWin.location.href = res.bookmyshow_url;
        } catch {
          // Cross-origin redirect skipped if restricted
        }
      }

      if (hasSeats) {
        setHandoffModalData(res);
      } else {
        setHandoffToast(
          "Movie & Theatre copied! BookMyShow opened in a new tab."
        );
        setTimeout(() => setHandoffToast(null), 3500);
      }
    } catch (err) {
      setScoringError(
        err instanceof ApiError
          ? err.message
          : "Failed to build BookMyShow checklist."
      );
    } finally {
      setHandoffSubmitting(false);
    }
  };

  const handleResetFlow = () => {
    setStep(1);
    setSelectedLanguage("ALL");
    setSelectedMovie(null);
    setShowtimesData(null);
    setSelectedDate("");
    setSelectedVenueId(null);
    setSelectedScreenId(null);
    setSelectedSlot(null);
    setSelectedSeatLabels([]);
    setCompareSeatLabels([]);
    setScoreData(null);
    setGroupData(null);
    setCustomWeights(null);
    setCustomQuizLabel(null);
    setSeatMode("solo");
    setHeatmapLayer("comfort");
    scrollToTop();
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        uiLang={uiLang}
        onToggleUiLang={setUiLang}
        health={health}
        healthLoading={healthLoading}
        healthError={healthError}
        onRetryAll={() => {
          clearClientCaches();
          setReloadTick((n) => n + 1);
        }}
        hasLogo={hasLogo}
        currentStep={step}
        maxReachableStep={maxReachableStep}
        onNavigateStep={(nextStep) => {
          setStep(nextStep);
          scrollToTop();
        }}
        onResetFlow={handleResetFlow}
      />

      {handoffToast && (
        <div
          role="status"
          className="fixed bottom-24 right-4 z-50 flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-[#0c1614]/95 px-4 py-3 text-xs font-semibold text-emerald-200 shadow-[0_0_28px_rgba(16,185,129,0.35)] backdrop-blur-xl sm:bottom-20 sm:right-6"
        >
          <CheckIcon className="h-4 w-4 text-emerald-400" />
          <span>{handoffToast}</span>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-5 pb-32 sm:px-6 sm:pb-28 lg:px-8">
        {healthError && (
          <div className="flex flex-col gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-rose-100 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertIcon className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <p className="text-sm font-semibold">
                  {t.backendOfflineBannerTitle}
                </p>
                <p className="mt-0.5 text-xs text-rose-200/85">
                  {t.backendOfflineBannerBody}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                clearClientCaches();
                setReloadTick((n) => n + 1);
              }}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-500/30"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>{t.retry}</span>
            </button>
          </div>
        )}

        {/* 4-Step Breadcrumb Stepper + Quick Theatre Mode Pill */}
        <nav
          aria-label="Comfort seat selection flow"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 backdrop-blur-xl"
        >
          <div className="flex flex-wrap items-center gap-2">
            {t.steps.map((label, index) => {
              const stepNum = (index + 1) as BookingStep;
              const active = step === stepNum;
              const unlocked = stepNum <= maxReachableStep || stepNum < step;
              const completed = stepNum < step;

              return (
                <React.Fragment key={label}>
                  <button
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      if (unlocked) {
                        setStep(stepNum);
                        scrollToTop();
                      }
                    }}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-blue-400/80 bg-blue-500/20 text-blue-100 shadow-[0_0_16px_rgba(59,130,246,0.28)]"
                        : completed
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                        : unlocked
                        ? "border-white/15 bg-white/[0.05] text-zinc-200 hover:border-white/30"
                        : "cursor-not-allowed border-white/5 bg-transparent text-zinc-600"
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                        active
                          ? "bg-blue-400 text-zinc-950"
                          : completed
                          ? "bg-emerald-400 text-zinc-950"
                          : "bg-white/10 text-zinc-400"
                      }`}
                    >
                      {stepNum}
                    </span>
                    <span>{label}</span>
                  </button>
                  {index < t.steps.length - 1 && (
                    <ChevronRightIcon className="h-3.5 w-3.5 text-zinc-600" />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {step <= 2 && (
            <div className="inline-flex rounded-xl border border-white/10 bg-black/45 p-1 text-xs">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  step === 1
                    ? "bg-blue-500 text-white"
                    : "text-zinc-300 hover:text-white"
                }`}
              >
                {t.browseByMovieMode}
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  step === 2
                    ? "bg-cyan-500 text-zinc-950"
                    : "text-zinc-300 hover:text-white"
                }`}
              >
                {t.browseByTheatreMode}
              </button>
            </div>
          )}
        </nav>

        {/* STEP 1: Movie Poster Grid */}
        {step === 1 && (
          <MovieSelector
            uiLang={uiLang}
            movies={movies}
            loading={moviesLoading}
            error={moviesError}
            selectedLanguage={selectedLanguage}
            onSelectLanguage={setSelectedLanguage}
            selectedMovieId={selectedMovie?.id ?? null}
            onSelectMovie={handleSelectMovie}
          />
        )}

        {/* STEP 2: Coimbatore Theatres (works with OR without Step 1 movie) */}
        {step === 2 && (
          <CinemaStep
            uiLang={uiLang}
            movie={selectedMovie}
            cinemas={selectedMovie ? showtimesData?.cinemas ?? [] : allCinemas}
            loading={selectedMovie ? showtimesLoading : allCinemasLoading}
            error={selectedMovie ? showtimesError : allCinemasError}
            selectedVenueId={selectedVenueId}
            onSelectCinema={handleSelectCinemaById}
            onBack={() => setStep(1)}
          />
        )}

        {/* STEP 3: Per-Theatre Screen 1..N Schedule (Filter by Movie / Browse by Screen) */}
        {step === 3 && selectedCinemaInfo && (
          <ShowtimeStep
            key={`${
              "venue_id" in selectedCinemaInfo
                ? selectedCinemaInfo.venue_id
                : selectedCinemaInfo.id
            }_${selectedMovie?.id ?? "browse"}`}
            uiLang={uiLang}
            movie={selectedMovie}
            venueId={
              "venue_id" in selectedCinemaInfo
                ? selectedCinemaInfo.venue_id
                : selectedCinemaInfo.id
            }
            venueNameFallback={selectedCinemaInfo.name}
            venueAreaFallback={selectedCinemaInfo.area}
            venueAddressFallback={selectedCinemaInfo.address}
            venueAccessibilityFallback={selectedCinemaInfo.accessibility}
            screensFallback={selectedCinemaInfo.screens}
            selectedDate={selectedDate}
            availableDates={showtimesData?.available_dates ?? []}
            selectedScreenId={selectedScreenId}
            selectedSlotKey={
              selectedSlot
                ? `${selectedSlot.auditorium_id}_${selectedSlot.start_time}_${selectedSlot.format}`
                : null
            }
            onChangeDate={handleChangeDate}
            onSelectScreen={handleSelectScreen}
            onSelectSlot={handleSelectShowtime}
            onSkipToBookMyShow={(movieSummary) =>
              void triggerBookMyShowHandoff([], movieSummary)
            }
            onBack={() => setStep(2)}
          />
        )}

        {/* STEP 4: Per-Screen Ergonomic Seat Map, POV, Group Mode & Extras */}
        {step === 4 && selectedMovie && selectedCinemaInfo && selectedSlot && (
          <>
            <div className="flex flex-col gap-3 rounded-2xl border border-blue-400/30 bg-gradient-to-r from-blue-500/15 via-black/40 to-rose-500/10 p-4 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/15"
                >
                  <ArrowLeftIcon className="h-3.5 w-3.5" />
                  <span>{t.back}</span>
                </button>
                <p className="text-xs font-medium text-zinc-100 sm:text-sm">
                  <span className="font-bold text-white">
                    {selectedMovie.title}
                  </span>{" "}
                  <span className="text-zinc-500">•</span>{" "}
                  <span className="text-blue-200">
                    {selectedCinemaInfo.name}
                  </span>{" "}
                  <span className="text-zinc-500">•</span>{" "}
                  <span className="font-semibold text-cyan-200">
                    Screen {selectedSlot.screen_number}:{" "}
                    {scoreData?.screen_name ?? selectedSlot.screen_name}
                  </span>{" "}
                  <span className="text-zinc-500">•</span>{" "}
                  <span>{selectedDateLabel}</span>{" "}
                  <span className="text-zinc-500">•</span>{" "}
                  <span className="font-mono font-semibold text-emerald-300">
                    {selectedSlot.show_time_label}
                  </span>{" "}
                  <span className="text-zinc-500">•</span>{" "}
                  <span className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[11px]">
                    {format}
                  </span>
                </p>
              </div>

              {/* Solo / Group (2-4) Mode Switcher */}
              <div className="inline-flex self-start rounded-xl border border-white/15 bg-black/50 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setSeatMode("solo")}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 font-semibold transition ${
                    seatMode === "solo"
                      ? "bg-blue-500 text-white shadow-[0_0_12px_rgba(59,130,246,0.45)]"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {t.soloMode}
                </button>
                <button
                  type="button"
                  onClick={() => setSeatMode("group")}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                    seatMode === "group"
                      ? "bg-cyan-500 text-zinc-950 shadow-[0_0_12px_rgba(34,211,238,0.45)]"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  <UsersIcon className="h-3.5 w-3.5" />
                  <span>{t.groupMode}</span>
                </button>
              </div>
            </div>

            {seatMode === "solo" ? (
              <ProfilePicker
                uiLang={uiLang}
                profiles={profiles}
                loading={profilesLoading}
                error={profilesError}
                selectedProfileCode={selectedProfileCode}
                customQuizLabel={customQuizLabel}
                onSelectProfile={(code) => {
                  setCustomWeights(null);
                  setCustomQuizLabel(null);
                  setSelectedProfileCode(code);
                }}
                onOpenQuizModal={() => setQuizModalOpen(true)}
              />
            ) : (
              <GroupModePanel
                uiLang={uiLang}
                profiles={profiles}
                members={groupMembers}
                groupData={groupData}
                loading={groupLoading}
                error={groupError}
                selectedSeatLabels={selectedSeatLabels}
                onChangeGroupSize={handleChangeGroupSize}
                onChangeMemberProfile={handleChangeMemberProfile}
                onApplyGroup={handleApplyGroup}
              />
            )}

            <ScreeningControls
              uiLang={uiLang}
              format={format}
              onChangeFormat={setFormat}
              projectionType={projectionType}
              onChangeProjectionType={setProjectionType}
              ccEnabled={ccEnabled}
              onToggleCc={setCcEnabled}
              adEnabled={adEnabled}
              onToggleAd={setAdEnabled}
              hasRampOrElevator={hasRampOrElevator}
              onToggleRamp={setHasRampOrElevator}
            />

            {scoringError && (
              <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
                {scoringError}
              </div>
            )}

            <section className="grid gap-6 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-8">
                <SeatHeatmap
                  uiLang={uiLang}
                  seats={scoreData?.seats ?? []}
                  maxCols={scoreData?.max_cols ?? 12}
                  aisleAfterCols={scoreData?.aisle_after_cols ?? [2, 10]}
                  screenName={
                    scoreData?.screen_name ?? selectedSlot.screen_name
                  }
                  capacity={scoreData?.capacity ?? selectedSlot.capacity}
                  capacityVerified={
                    scoreData?.capacity_verified ??
                    selectedSlot.capacity_verified
                  }
                  screenWidthFt={
                    scoreData?.screen_width_ft ?? selectedSlot.screen_width_ft
                  }
                  screenHeightFt={
                    scoreData?.screen_height_ft ?? selectedSlot.screen_height_ft
                  }
                  audioSystem={
                    scoreData?.audio_system ?? selectedSlot.audio_system
                  }
                  projectionLabel={
                    scoreData?.projection_label ??
                    selectedSlot.projection_label
                  }
                  layoutSource={
                    scoreData?.layout_source ?? selectedSlot.layout_source
                  }
                  heatmapLayer={heatmapLayer}
                  onChangeHeatmapLayer={setHeatmapLayer}
                  loading={scoringLoading || profilesLoading}
                  inspectedSeatLabel={inspectedSeat?.seat_label ?? null}
                  selectedSeatLabels={selectedSeatLabels}
                  groupHighlightSeatLabels={groupHighlightSeatLabels}
                  onInspectSeat={(seat) =>
                    setInspectedSeatLabel(seat.seat_label)
                  }
                />
              </div>

              <div className="lg:col-span-4">
                <SeatInspector
                  uiLang={uiLang}
                  seat={inspectedSeat}
                  selected={
                    inspectedSeat
                      ? selectedSeatLabels.includes(inspectedSeat.seat_label)
                      : false
                  }
                  pinnedForCompare={
                    inspectedSeat
                      ? compareSeatLabels.includes(inspectedSeat.seat_label)
                      : false
                  }
                  screenName={
                    scoreData?.screen_name ?? selectedSlot.screen_name
                  }
                  screenWidthFt={
                    scoreData?.screen_width_ft ?? selectedSlot.screen_width_ft
                  }
                  screenHeightFt={
                    scoreData?.screen_height_ft ?? selectedSlot.screen_height_ft
                  }
                  projectionLabel={
                    scoreData?.projection_label ??
                    selectedSlot.projection_label
                  }
                  onToggleSelect={handleToggleSelectSeat}
                  onToggleCompare={handleToggleCompareSeat}
                />
              </div>
            </section>

            {/* Side-by-Side Seat Comparator (A vs B) */}
            <SeatComparator
              uiLang={uiLang}
              compareSeats={compareSeats}
              topBestSeat={scoreData?.top_3[0] ?? null}
              onPinTopBest={() => {
                const topSeat = scoreData?.top_3[0];
                if (topSeat) handleToggleCompareSeat(topSeat);
              }}
              onRemoveSeat={(lbl) =>
                setCompareSeatLabels((prev) => prev.filter((i) => i !== lbl))
              }
              onClearAll={() => setCompareSeatLabels([])}
              onInspectSeat={(seat) => setInspectedSeatLabel(seat.seat_label)}
            />

            {seatMode === "solo" && scoreData && (
              <RecommendationsStrip
                uiLang={uiLang}
                top3={scoreData.top_3}
                backupSeats={scoreData.backup_seats}
                selectedSeatLabels={selectedSeatLabels}
                onToggleSelect={handleToggleSelectSeat}
                onInspectSeat={(seat) => setInspectedSeatLabel(seat.seat_label)}
                onAutoPickTop2={handleAutoPickTop2}
                onClearSelection={() => setSelectedSeatLabels([])}
              />
            )}

            {/* Collapsible Admin Exact Layout Calibrator */}
            <AdminLayoutDrawer
              auditoriumId={scoreData?.auditorium_id ?? activeAuditoriumId}
              screenName={scoreData?.screen_name ?? selectedSlot.screen_name}
              seats={scoreData?.seats ?? []}
              aisleAfterCols={scoreData?.aisle_after_cols ?? [2, 10]}
              onLayoutSaved={() => setLayoutRefreshTick((n) => n + 1)}
            />

            {/* Sticky Responsive Bottom Action Bar (Movie Deep-Link + WhatsApp Share) */}
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/15 bg-[#080a10]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
              <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-6 lg:px-8">
                {selectedSeatLabels.length > 0 ? (
                  <>
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                      <button
                        type="button"
                        disabled={handoffSubmitting}
                        onClick={() =>
                          void triggerBookMyShowHandoff(selectedSeatLabels)
                        }
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-rose-500 px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_rgba(59,130,246,0.45)] transition hover:brightness-110 disabled:opacity-60 sm:flex-none"
                      >
                        <span>{t.proceedToBms}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleSharePick()}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                      >
                        <ShareIcon className="h-3.5 w-3.5" />
                        <span>{t.sharePick}</span>
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="ml-1 hidden text-xs font-semibold uppercase tracking-wider text-zinc-400 sm:inline">
                          {t.selectedSummary}:
                        </span>
                        {selectedSeatLabels.map((label) => (
                          <span
                            key={label}
                            className="rounded-md border border-blue-400/50 bg-blue-500/20 px-2.5 py-0.5 font-mono text-xs font-bold text-blue-100"
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                    </div>

                    <p className="hidden text-xs text-zinc-400 md:block">
                      Direct BookMyShow movie showtimes handoff · Zero in-app pricing
                    </p>
                  </>
                ) : (
                  <>
                    <div className="hidden items-center gap-2 text-xs text-zinc-400 sm:flex">
                      <span>
                        Pick seats above to copy an ergonomic checklist, or open
                        this movie on BookMyShow:
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={handoffSubmitting}
                      onClick={() => void triggerBookMyShowHandoff([])}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-blue-500 px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_rgba(244,63,94,0.35)] transition hover:brightness-110 disabled:opacity-60 sm:w-auto"
                    >
                      <span className="truncate">
                        Book {selectedMovie.title} on BookMyShow ↗
                      </span>
                      <ExternalLinkIcon className="h-4 w-4 shrink-0" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {quizModalOpen && (
        <QuickComfortQuizModal
          uiLang={uiLang}
          onApplyCustomWeights={(weights, summary) => {
            setCustomWeights(weights);
            setCustomQuizLabel(summary);
          }}
          onClose={() => setQuizModalOpen(false)}
        />
      )}

      {handoffModalData && (
        <HandoffConfirmationModal
          uiLang={uiLang}
          handoff={handoffModalData}
          onClose={() => setHandoffModalData(null)}
        />
      )}
    </div>
  );
}
