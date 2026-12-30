"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminLayoutDrawer } from "@/components/AdminLayoutDrawer";
import { CinemaStep } from "@/components/CinemaStep";
import { Footer } from "@/components/Footer";
import { GroupModePanel } from "@/components/GroupModePanel";
import { HandoffConfirmationModal } from "@/components/HandoffConfirmationModal";
import { Header } from "@/components/Header";
import { HeroBanner } from "@/components/HeroBanner";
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
import {
  MovieSelector,
  type MovieBrowserTab,
} from "@/components/MovieSelector";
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
  fetchHealth,
  fetchMovieShowtimes,
  fetchMovies,
  fetchProfiles,
  fetchUpcomingMovies,
  peekCachedMovieShowtimes,
  peekCachedMovies,
  peekCachedProfiles,
  peekCachedUpcomingMovies,
  scoreGroupSeats,
  scoreSeats,
} from "@/lib/api";
import {
  clearClientCaches,
  purgeLegacyClientCaches,
} from "@/lib/cache";
import {
  BMS_EXPLORE_COIMBATORE,
  buildBookMyShowShowtimesUrl,
  isBookMyShowMovieOrTicketsUrl,
  isBuyticketsUrl,
  isVerifiedBookMyShowUrl,
} from "@/lib/bms";
import { UI_COPY } from "@/lib/i18n";
import type {
  BookingStep,
  BookMyShowHandoffResponse,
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
  UpcomingMovie,
  UpcomingMoviesResponse,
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
  upcomingMovie?: UpcomingMovie | null;
  slot?: ShowtimeSlot | null;
  showDate?: string;
}): string {
  const { movie, upcomingMovie, slot, showDate } = params;
  return buildBookMyShowShowtimesUrl({
    bmsMovieCode: movie?.bms_movie_code ?? upcomingMovie?.bms_movie_code ?? null,
    bmsMovieUrl: movie?.bms_movie_url ?? upcomingMovie?.bms_movie_url ?? null,
    bmsEventUrl: movie?.bms_event_url ?? null,
    bmsShowtimeUrl: slot?.bms_showtime_url ?? null,
    bmsSlug: movie?.bms_slug ?? upcomingMovie?.bms_slug ?? null,
    movieTitle: movie?.title ?? upcomingMovie?.title ?? null,
    fallbackSlug: movie?.slug ?? upcomingMovie?.slug ?? null,
    showDate,
  });
}

export function CareSeatWorkspace({ hasLogo = false }: CareSeatWorkspaceProps) {
  const [uiLang, setUiLang] = useState<UiLanguage>("en");
  const [step, setStep] = useState<BookingStep>(1);

  // Health, Movies, Upcoming Movies, Profiles
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState(false);

  const [movieTab, setMovieTab] = useState<MovieBrowserTab>("now_showing");
  const [movies, setMovies] = useState<Movie[]>([]);
  const [moviesLoading, setMoviesLoading] = useState(true);
  const [moviesError, setMoviesError] = useState<string | null>(null);

  const [upcomingData, setUpcomingData] =
    useState<UpcomingMoviesResponse | null>(null);
  const [upcomingLoading, setUpcomingLoading] = useState(false);
  const [upcomingError, setUpcomingError] = useState<string | null>(null);
  const [previewingUpcoming, setPreviewingUpcoming] =
    useState<UpcomingMovie | null>(null);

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
  const [upcomingReloadTick, setUpcomingReloadTick] = useState(0);
  const t = UI_COPY[uiLang];

  // Initial load with instant SWR cache hydration + silent background refresh
  useEffect(() => {
    const controller = new AbortController();

    async function loadInitial() {
      purgeLegacyClientCaches();
      const force = reloadTick > 0;
      const warmProfiles = !force ? peekCachedProfiles() : null;
      const warmMovies = !force ? peekCachedMovies() : null;
      const warmUpcoming = !force ? peekCachedUpcomingMovies() : null;

      if (warmProfiles && warmProfiles.length > 0) {
        setProfiles(warmProfiles);
        setSelectedProfileCode((prev) => prev ?? warmProfiles[0]?.code ?? null);
        setProfilesLoading(false);
      } else {
        setProfilesLoading(true);
      }

      if (warmMovies && warmMovies.length > 0) {
        setMovies(warmMovies);
        setMoviesLoading(false);
      } else {
        setMoviesLoading(true);
      }

      if (warmUpcoming) {
        setUpcomingData(warmUpcoming);
        setUpcomingLoading(false);
      } else {
        setUpcomingLoading(true);
      }

      setHealthLoading(true);
      setHealthError(false);
      setMoviesError(null);
      setUpcomingError(null);
      setProfilesError(null);

      type Result<T> = { ok: true; value: T } | { ok: false; reason: unknown };
      const wrap = <T,>(p: Promise<T>): Promise<Result<T>> =>
        p
          .then((value) => ({ ok: true as const, value }))
          .catch((reason: unknown) => ({ ok: false as const, reason }));

      const [healthRes, profilesRes, moviesRes, upcomingRes] =
        await Promise.all([
          wrap(fetchHealth(controller.signal)),
          wrap(
            fetchProfiles({
              signal: controller.signal,
              forceRefresh: force,
              onRevalidated: (freshProfiles) => setProfiles(freshProfiles),
            })
          ),
          wrap(
            fetchMovies(undefined, {
              signal: controller.signal,
              forceRefresh: force,
              onRevalidated: (freshMovies) => setMovies(freshMovies),
            })
          ),
          wrap(
            fetchUpcomingMovies(undefined, {
              signal: controller.signal,
              forceRefresh: force,
              onRevalidated: (freshUpcoming) => setUpcomingData(freshUpcoming),
            })
          ),
        ]);

      if (controller.signal.aborted) return;

      if (healthRes.ok) {
        setHealth(healthRes.value);
        setHealthError(false);
      } else {
        setHealth(null);
        setHealthError(true);
      }
      setHealthLoading(false);

      if (profilesRes.ok) {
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
      } else if (!warmProfiles?.length) {
        setProfilesError(
          profilesRes.reason instanceof ApiError
            ? profilesRes.reason.message
            : "Failed to load comfort profiles."
        );
      }
      setProfilesLoading(false);

      if (moviesRes.ok) {
        setMovies(moviesRes.value);
        setMoviesError(null);
      } else if (!warmMovies?.length) {
        setMoviesError(
          moviesRes.reason instanceof ApiError
            ? moviesRes.reason.message
            : "Failed to load movies."
        );
      }
      setMoviesLoading(false);

      if (upcomingRes.ok) {
        setUpcomingData(upcomingRes.value);
        setUpcomingError(null);
      } else if (!warmUpcoming) {
        setUpcomingError(
          upcomingRes.reason instanceof ApiError
            ? upcomingRes.reason.message
            : "Failed to load upcoming movies from TMDB."
        );
      }
      setUpcomingLoading(false);
    }

    void loadInitial();
    return () => controller.abort();
  }, [reloadTick]);

  // Explicit refresh for Upcoming Movies tab
  useEffect(() => {
    if (upcomingReloadTick === 0) return;
    const controller = new AbortController();

    async function refreshUpcoming() {
      setUpcomingLoading(true);
      setUpcomingError(null);
      try {
        const res = await fetchUpcomingMovies(undefined, {
          signal: controller.signal,
          forceRefresh: true,
        });
        setUpcomingData(res);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setUpcomingError(
          err instanceof ApiError
            ? err.message
            : "Failed to refresh TMDB upcoming movies."
        );
      } finally {
        if (!controller.signal.aborted) {
          setUpcomingLoading(false);
        }
      }
    }

    void refreshUpcoming();
    return () => controller.abort();
  }, [upcomingReloadTick]);

  // Fetch running Coimbatore theatres & show timings for the chosen movie (SWR cached)
  useEffect(() => {
    if (!selectedMovie) return;
    const controller = new AbortController();

    async function loadShowtimes() {
      const warmShowtimes =
        layoutRefreshTick === 0
          ? peekCachedMovieShowtimes(selectedMovie!.id, selectedDate || undefined)
          : null;
      if (warmShowtimes) {
        setShowtimesData(warmShowtimes);
        if (!selectedDate) {
          setSelectedDate(warmShowtimes.date);
        }
        setShowtimesLoading(false);
      } else {
        setShowtimesLoading(true);
      }
      setShowtimesError(null);
      try {
        const res = await fetchMovieShowtimes(
          selectedMovie!.id,
          selectedDate || undefined,
          {
            signal: controller.signal,
            forceRefresh: layoutRefreshTick > 0,
            onRevalidated: (fresh) => setShowtimesData(fresh),
          }
        );
        setShowtimesData(res);
        if (!selectedDate) {
          setSelectedDate(res.date);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (!warmShowtimes) {
          setShowtimesError(
            err instanceof ApiError
              ? err.message
              : "Failed to load Coimbatore theatres & showtimes."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setShowtimesLoading(false);
        }
      }
    }

    void loadShowtimes();
    return () => controller.abort();
  }, [selectedMovie, selectedDate, layoutRefreshTick]);

  const selectedCinema: CinemaShowtimes | null = useMemo(() => {
    if (!showtimesData || !selectedVenueId) return null;
    return (
      showtimesData.cinemas.find((c) => c.venue_id === selectedVenueId) ?? null
    );
  }, [showtimesData, selectedVenueId]);

  const activeAuditoriumId = useMemo(() => {
    return (
      selectedSlot?.auditorium_id ??
      selectedCinema?.screens[0]?.id ??
      selectedCinema?.auditorium_id ??
      null
    );
  }, [selectedSlot, selectedCinema]);

  // Score screen seats cleanly when user reaches Step 4
  useEffect(() => {
    if (step !== 4 || (!selectedMovie && !previewingUpcoming)) return;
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
            movie_id: selectedMovie?.id ?? null,
            duration_min:
              selectedMovie?.duration_min ??
              previewingUpcoming?.duration_min ??
              135,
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
    }, 50);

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
    previewingUpcoming,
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
      (!selectedMovie && !previewingUpcoming) ||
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
            movie_id: selectedMovie?.id ?? null,
            duration_min:
              selectedMovie?.duration_min ??
              previewingUpcoming?.duration_min ??
              135,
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
    }, 60);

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
    previewingUpcoming,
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
    setPreviewingUpcoming(null);
    if (selectedMovie?.id !== movie.id) {
      setSelectedDate("");
      setShowtimesData(null);
      setSelectedVenueId(null);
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

  const handlePreviewUpcomingComfort = (upMovie: UpcomingMovie) => {
    setSelectedMovie(null);
    setShowtimesData(null);
    setSelectedVenueId(null);
    setSelectedSlot(null);
    setSelectedSeatLabels([]);
    setCompareSeatLabels([]);
    setScoreData(null);
    setGroupData(null);
    setPreviewingUpcoming(upMovie);
    setFormat("2D");
    setProjectionType("standard_2d");
    setStep(4);
    scrollToTop();
  };

  const handleSelectCinemaById = (venueId: string) => {
    const cinema = showtimesData?.cinemas.find((c) => c.venue_id === venueId);
    if (!cinema) return;

    if (selectedVenueId !== venueId) {
      setSelectedSlot(null);
      setSelectedSeatLabels([]);
      setCompareSeatLabels([]);
    }
    setSelectedVenueId(venueId);
    setProjectionType(normalizeProjection(cinema.projection_type));
    setHasRampOrElevator(
      Boolean(
        cinema.accessibility.has_wheelchair_ramp ||
          cinema.accessibility.has_elevator
      )
    );
    setStep(3);
    scrollToTop();
  };

  const handleChangeDate = useCallback((nextDate: string) => {
    setSelectedDate(nextDate);
    setSelectedSlot(null);
  }, []);

  const handleSelectShowtime = (slot: ShowtimeSlot) => {
    setSelectedSlot(slot);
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
    if (previewingUpcoming && !selectedMovie) return 4;
    if (!selectedMovie) return 1;
    if (!selectedCinema) return 2;
    if (!selectedSlot) return 3;
    return 4;
  }, [previewingUpcoming, selectedMovie, selectedCinema, selectedSlot]);

  const handleSharePick = async () => {
    const activeTitle = selectedMovie?.title ?? previewingUpcoming?.title;
    if (!activeTitle) return;
    const screenLabel =
      scoreData?.screen_name ?? selectedSlot?.screen_name ?? "Template Hall";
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
      upcomingMovie: previewingUpcoming,
      slot: selectedSlot,
      showDate: selectedDate,
    });
    console.log("BMS Redirect URL:", bmsLink);

    const lines = [
      `🎬 *CareSeat.AI Comfort Seat Pick*`,
      `Movie: ${activeTitle}`,
      selectedCinema
        ? `Theatre: ${selectedCinema.name} (${selectedCinema.area})`
        : "Theatre: Coimbatore Comfort Preview",
      selectedSlot
        ? `Show: ${selectedDateLabel} • ${selectedSlot.show_time_label} (${format}) · ${screenLabel}`
        : `Screen: ${screenLabel} (${format})`,
      `Seats: ${chosen.join(", ") || "TBD"}${avgScoreText}`,
      `Book on BookMyShow: ${bmsLink}`,
    ];

    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(lines.join("\n")).catch(() => {});
      setHandoffToast(t.shareCopied);
      setTimeout(() => setHandoffToast(null), 3200);
    }
  };

  const triggerBookMyShowHandoff = async (seatsToSend: string[]) => {
    const activeTitle = selectedMovie?.title ?? previewingUpcoming?.title;
    if (!activeTitle) return;
    if (!selectedCinema && !previewingUpcoming) return;
    setHandoffSubmitting(true);

    const targetFallbackUrl = predictBookMyShowDeepLink({
      movie: selectedMovie,
      upcomingMovie: previewingUpcoming,
      slot: selectedSlot,
      showDate: selectedDate,
    });
    console.log("BMS Redirect URL:", targetFallbackUrl);

    const hasSeats = seatsToSend.length > 0;
    const syncBackup = hasSeats ? backupSeatLabels : [];

    const openedWin = window.open(
      targetFallbackUrl,
      "_blank",
      "noopener,noreferrer"
    );

    try {
      const res = await createBookMyShowHandoff({
        movie_id: selectedMovie?.id ?? null,
        movie_title: activeTitle,
        showtime_id: selectedSlot?.id ?? null,
        bms_showtime_url:
          selectedSlot?.bms_showtime_url ??
          previewingUpcoming?.bms_movie_url ??
          null,
        venue_id: selectedCinema?.venue_id ?? null,
        venue_name: selectedCinema?.name ?? null,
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

      const rawUrl = res.bookmyshow_url;
      const hasExplicitMovieUrl = isBookMyShowMovieOrTicketsUrl(
        selectedMovie?.bms_movie_url ?? previewingUpcoming?.bms_movie_url
      );
      const hasExplicitSlug = Boolean(
        hasExplicitMovieUrl ||
          selectedMovie?.bms_slug?.trim() ||
          previewingUpcoming?.bms_slug?.trim()
      );
      const upgradedBackendUrl = buildBookMyShowShowtimesUrl({
        bmsMovieCode:
          selectedMovie?.bms_movie_code ??
          previewingUpcoming?.bms_movie_code ??
          null,
        bmsMovieUrl: isBookMyShowMovieOrTicketsUrl(rawUrl)
          ? rawUrl
          : selectedMovie?.bms_movie_url ??
            previewingUpcoming?.bms_movie_url ??
            null,
        bmsEventUrl: selectedMovie?.bms_event_url ?? null,
        bmsShowtimeUrl: selectedSlot?.bms_showtime_url ?? null,
        bmsSlug:
          selectedMovie?.bms_slug ?? previewingUpcoming?.bms_slug ?? null,
        movieTitle: selectedMovie?.title ?? previewingUpcoming?.title ?? null,
        fallbackSlug: selectedMovie?.slug ?? previewingUpcoming?.slug ?? null,
        showDate: selectedDate,
      });
      const finalUrl =
        hasExplicitSlug && isBuyticketsUrl(targetFallbackUrl)
          ? targetFallbackUrl
          : isBuyticketsUrl(upgradedBackendUrl)
            ? upgradedBackendUrl
            : isBuyticketsUrl(targetFallbackUrl)
              ? targetFallbackUrl
              : isBookMyShowMovieOrTicketsUrl(upgradedBackendUrl)
                ? upgradedBackendUrl
                : BMS_EXPLORE_COIMBATORE;
      const sanitizedRes: BookMyShowHandoffResponse = {
        ...res,
        bookmyshow_url: finalUrl,
        deep_link_type: isBuyticketsUrl(finalUrl)
          ? "movie_coimbatore_buytickets"
          : res.deep_link_type,
        movie_bookmyshow_url: isVerifiedBookMyShowUrl(res.movie_bookmyshow_url)
          ? res.movie_bookmyshow_url
          : isBookMyShowMovieOrTicketsUrl(selectedMovie?.bms_movie_url)
            ? selectedMovie.bms_movie_url
            : null,
      };
      console.log("BMS Redirect URL:", finalUrl);

      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(sanitizedRes.copy_text).catch(() => {});
      }

      if (
        openedWin &&
        !openedWin.closed &&
        finalUrl !== targetFallbackUrl
      ) {
        try {
          openedWin.location.href = finalUrl;
        } catch {
          // Cross-origin redirect skipped if restricted
        }
      }

      if (hasSeats) {
        setHandoffModalData(sanitizedRes);
      } else {
        setHandoffToast(
          "Movie details copied! BookMyShow opened in a new tab."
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
    setMovieTab("now_showing");
    setSelectedLanguage("ALL");
    setSelectedMovie(null);
    setPreviewingUpcoming(null);
    setShowtimesData(null);
    setSelectedDate("");
    setSelectedVenueId(null);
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

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-5 pb-12 sm:px-6 lg:px-8">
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

        {/* Streamlined 4-Step Stepper: Movie -> Theatre -> Show Timings -> Seat Preview */}
        <nav
          aria-label="Seat discovery flow"
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 backdrop-blur-xl"
        >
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
                      ? "border-amber-400/80 bg-amber-500/20 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.25)]"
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
                        ? "bg-amber-400 text-zinc-950"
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
        </nav>

        {/* STEP 1: Hero + Now Showing / Upcoming Movie Poster Grid */}
        {step === 1 && (
          <>
            <HeroBanner uiLang={uiLang} hasLogo={hasLogo} />
            <MovieSelector
              uiLang={uiLang}
              activeTab={movieTab}
              onChangeTab={(nextTab) => {
                setMovieTab(nextTab);
                setSelectedLanguage("ALL");
              }}
              movies={movies}
              loading={moviesLoading}
              error={moviesError}
              upcomingData={upcomingData}
              upcomingLoading={upcomingLoading}
              upcomingError={upcomingError}
              onRetryUpcoming={() => setUpcomingReloadTick((n) => n + 1)}
              selectedLanguage={selectedLanguage}
              onSelectLanguage={setSelectedLanguage}
              selectedMovieId={selectedMovie?.id ?? null}
              onSelectMovie={handleSelectMovie}
              onPreviewUpcomingComfort={handlePreviewUpcomingComfort}
            />
          </>
        )}

        {/* STEP 2: Running Coimbatore Theatres ONLY */}
        {step === 2 && selectedMovie && (
          <CinemaStep
            uiLang={uiLang}
            movie={selectedMovie}
            cinemas={showtimesData?.cinemas ?? []}
            loading={showtimesLoading}
            error={showtimesError}
            selectedVenueId={selectedVenueId}
            onSelectCinema={handleSelectCinemaById}
            onBack={() => setStep(1)}
          />
        )}

        {/* STEP 3: Streamlined Today/Tomorrow + Show Timings ONLY */}
        {step === 3 && selectedMovie && selectedCinema && (
          <ShowtimeStep
            uiLang={uiLang}
            movie={selectedMovie}
            cinema={selectedCinema}
            selectedDate={selectedDate}
            availableDates={showtimesData?.available_dates ?? []}
            loading={showtimesLoading}
            selectedSlotKey={
              selectedSlot
                ? `${selectedSlot.auditorium_id}_${selectedSlot.start_time}_${selectedSlot.format}`
                : null
            }
            onChangeDate={handleChangeDate}
            onSelectSlot={handleSelectShowtime}
            onSkipToBookMyShow={() => void triggerBookMyShowHandoff([])}
            onBack={() => setStep(2)}
          />
        )}

        {/* STEP 4: Seat Preview & Ergonomic Score */}
        {step === 4 &&
          ((selectedMovie && selectedCinema && selectedSlot) ||
            previewingUpcoming) && (
          <>
            <div className="flex flex-col gap-3 rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/10 via-black/45 to-blue-500/10 p-4 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(selectedCinema ? 3 : 1)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/15"
                >
                  <ArrowLeftIcon className="h-3.5 w-3.5" />
                  <span>{t.back}</span>
                </button>
                {selectedMovie && selectedCinema && selectedSlot ? (
                  <p className="text-xs font-medium text-zinc-100 sm:text-sm">
                    <span className="font-bold text-white">
                      {selectedMovie.title}
                    </span>{" "}
                    <span className="text-zinc-500">•</span>{" "}
                    <span className="text-amber-200">{selectedCinema.name}</span>{" "}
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
                ) : (
                  <p className="text-xs font-medium text-zinc-100 sm:text-sm">
                    <span className="font-bold text-white">
                      {previewingUpcoming?.title}
                    </span>{" "}
                    <span className="text-zinc-500">•</span>{" "}
                    <span className="rounded border border-blue-400/40 bg-blue-500/15 px-2 py-0.5 text-[11px] font-semibold text-blue-200">
                      Upcoming Comfort Preview
                    </span>{" "}
                    {previewingUpcoming?.release_date && (
                      <>
                        <span className="text-zinc-500">•</span>{" "}
                        <span className="text-amber-200">
                          Release: {previewingUpcoming.release_date}
                        </span>
                      </>
                    )}
                  </p>
                )}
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
                    scoreData?.screen_name ??
                    selectedSlot?.screen_name ??
                    "Standard Template Hall"
                  }
                  capacity={
                    scoreData?.capacity ?? selectedSlot?.capacity ?? 120
                  }
                  capacityVerified={
                    scoreData?.capacity_verified ??
                    selectedSlot?.capacity_verified ??
                    false
                  }
                  screenWidthFt={
                    scoreData?.screen_width_ft ??
                    selectedSlot?.screen_width_ft ??
                    46.0
                  }
                  screenHeightFt={
                    scoreData?.screen_height_ft ??
                    selectedSlot?.screen_height_ft ??
                    19.7
                  }
                  audioSystem={
                    scoreData?.audio_system ??
                    selectedSlot?.audio_system ??
                    "Dolby Atmos"
                  }
                  projectionLabel={
                    scoreData?.projection_label ??
                    selectedSlot?.projection_label ??
                    "Digital 4K"
                  }
                  layoutSource={
                    scoreData?.layout_source ??
                    selectedSlot?.layout_source ??
                    "estimated_from_specs"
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
                    scoreData?.screen_name ??
                    selectedSlot?.screen_name ??
                    "Standard Template Hall"
                  }
                  screenWidthFt={
                    scoreData?.screen_width_ft ??
                    selectedSlot?.screen_width_ft ??
                    46.0
                  }
                  screenHeightFt={
                    scoreData?.screen_height_ft ??
                    selectedSlot?.screen_height_ft ??
                    19.7
                  }
                  projectionLabel={
                    scoreData?.projection_label ??
                    selectedSlot?.projection_label ??
                    "Digital 4K"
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
              screenName={
                scoreData?.screen_name ??
                selectedSlot?.screen_name ??
                "Standard Template Hall"
              }
              seats={scoreData?.seats ?? []}
              aisleAfterCols={scoreData?.aisle_after_cols ?? [2, 10]}
              onLayoutSaved={() => setLayoutRefreshTick((n) => n + 1)}
            />

            {/* Sticky Responsive Bottom Action Bar ("Book on BookMyShow ↗") */}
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
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-rose-500 to-blue-500 px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_rgba(245,158,11,0.38)] transition hover:brightness-110 disabled:opacity-60 sm:flex-none"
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

                    <p className="text-[11px] text-zinc-400">
                      {t.bmsPreviewNote}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex flex-col gap-0.5 text-xs text-zinc-400">
                      <span className="hidden sm:inline">
                        Pick comfortable seats above, or jump to showtimes:
                      </span>
                      <span className="text-[11px] text-zinc-400/90">
                        {t.bmsPreviewNote}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={handoffSubmitting}
                      onClick={() => void triggerBookMyShowHandoff([])}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-blue-500 px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_rgba(244,63,94,0.35)] transition hover:brightness-110 disabled:opacity-60 sm:w-auto"
                    >
                      <span className="truncate">{t.proceedToBms}</span>
                      <ExternalLinkIcon className="h-4 w-4 shrink-0" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      <Footer uiLang={uiLang} hasLogo={hasLogo} />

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
