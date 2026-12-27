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
  fetchHealth,
  fetchMovieShowtimes,
  fetchMovies,
  fetchProfiles,
  scoreGroupSeats,
  scoreSeats,
} from "@/lib/api";
import { UI_COPY } from "@/lib/i18n";
import type {
  BookingStep,
  BookMyShowHandoffResponse,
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

export function CareSeatWorkspace({ hasLogo = false }: CareSeatWorkspaceProps) {
  const [uiLang, setUiLang] = useState<UiLanguage>("en");
  const [step, setStep] = useState<BookingStep>(1);

  // Health, Movies, Profiles
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState(false);

  const [movies, setMovies] = useState<Movie[]>([]);
  const [moviesLoading, setMoviesLoading] = useState(true);
  const [moviesError, setMoviesError] = useState<string | null>(null);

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

  // Initial load: health, profiles, movies
  useEffect(() => {
    const controller = new AbortController();

    async function loadInitial() {
      setHealthLoading(true);
      setHealthError(false);
      setMoviesLoading(true);
      setMoviesError(null);
      setProfilesLoading(true);
      setProfilesError(null);

      const [healthRes, profilesRes, moviesRes] = await Promise.allSettled([
        fetchHealth(controller.signal),
        fetchProfiles(controller.signal),
        fetchMovies(undefined, controller.signal),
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
    }

    void loadInitial();
    return () => controller.abort();
  }, [reloadTick]);

  // Fetch Coimbatore showtimes whenever movie, date, or layout calibration changes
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
          controller.signal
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

  const selectedCinema: CinemaShowtimes | null = useMemo(() => {
    if (!showtimesData || !selectedVenueId) return null;
    return (
      showtimesData.cinemas.find((c) => c.venue_id === selectedVenueId) ?? null
    );
  }, [showtimesData, selectedVenueId]);

  const activeAuditoriumId = useMemo(() => {
    return (
      selectedSlot?.auditorium_id ??
      selectedScreenId ??
      selectedCinema?.screens[0]?.id ??
      selectedCinema?.auditorium_id ??
      null
    );
  }, [selectedSlot, selectedScreenId, selectedCinema]);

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
    }, 80);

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
    }, 90);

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

  const handleSelectCinema = (cinema: CinemaShowtimes) => {
    if (selectedVenueId !== cinema.venue_id) {
      setSelectedSlot(null);
      setSelectedScreenId(cinema.screens[0]?.id ?? null);
      setSelectedSeatLabels([]);
      setCompareSeatLabels([]);
    }
    setSelectedVenueId(cinema.venue_id);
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

  const handleSelectScreen = (screen: CinemaScreen) => {
    setSelectedScreenId(screen.id);
    setSelectedSlot(null);
    setProjectionType(normalizeProjection(screen.projection_type));
    setFormat(normalizeFormat(screen.default_format));
  };

  const handleSelectShowtime = (slot: ShowtimeSlot) => {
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
    if (!selectedMovie) return 1;
    if (!selectedCinema) return 2;
    if (!selectedSlot) return 3;
    return 4;
  }, [selectedMovie, selectedCinema, selectedSlot]);

  const synchronousFallbackUrl = useMemo(() => {
    if (selectedMovie?.bms_movie_code && selectedMovie.slug) {
      return `https://in.bookmyshow.com/movies/${selectedMovie.slug}/${selectedMovie.bms_movie_code}`;
    }
    if (selectedCinema?.bms_venue_url) {
      return selectedCinema.bms_venue_url;
    }
    return "https://in.bookmyshow.com/explore/movies-coimbatore";
  }, [selectedMovie, selectedCinema]);

  const handleSharePick = async () => {
    if (!selectedMovie || !selectedCinema || !selectedSlot) return;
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

    const message = [
      `🎬 *CareSeat.AI Comfort Seat Pick*`,
      `Movie: ${selectedMovie.title}`,
      `Theatre: ${selectedCinema.name} (${selectedCinema.area})`,
      `Screen: ${screenLabel}${
        scoreData
          ? ` (${scoreData.screen_width_ft}×${scoreData.screen_height_ft} ft · ${scoreData.audio_system})`
          : ""
      }`,
      `Show: ${selectedDateLabel} • ${selectedSlot.show_time_label} (${format})`,
      `Seats: ${chosen.join(", ") || "TBD"}${avgScoreText}`,
      `BookMyShow: ${synchronousFallbackUrl}`,
    ].join("\n");

    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(message).catch(() => {});
      setHandoffToast(t.shareCopied);
      setTimeout(() => setHandoffToast(null), 3200);
    }
  };

  const triggerBookMyShowHandoff = async (seatsToSend: string[]) => {
    if (!selectedMovie || !selectedCinema) return;
    setHandoffSubmitting(true);

    const hasSeats = seatsToSend.length > 0;
    const syncBackup = hasSeats ? backupSeatLabels : [];

    const openedWin = window.open(
      synchronousFallbackUrl,
      "_blank",
      "noopener,noreferrer"
    );

    try {
      const res = await createBookMyShowHandoff({
        movie_id: selectedMovie.id,
        movie_title: selectedMovie.title,
        venue_name: selectedCinema.name,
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
        res.bookmyshow_url !== synchronousFallbackUrl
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
        setHandoffToast("Movie & Theatre copied! BookMyShow opened in new tab.");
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
        onRetryAll={() => setReloadTick((n) => n + 1)}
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
          className="fixed bottom-20 right-6 z-50 flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-[#0c1614]/95 px-4 py-3 text-xs font-semibold text-emerald-200 shadow-[0_0_28px_rgba(16,185,129,0.35)] backdrop-blur-xl"
        >
          <CheckIcon className="h-4 w-4 text-emerald-400" />
          <span>{handoffToast}</span>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-5 pb-28 sm:px-6 lg:px-8">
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
              onClick={() => setReloadTick((n) => n + 1)}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-500/30"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>{t.retry}</span>
            </button>
          </div>
        )}

        {/* 4-Step Breadcrumb Stepper */}
        <nav
          aria-label="Comfort seat selection flow"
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
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold transition ${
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

        {/* STEP 2: Coimbatore Theatres */}
        {step === 2 && selectedMovie && (
          <CinemaStep
            uiLang={uiLang}
            movie={selectedMovie}
            cinemas={showtimesData?.cinemas ?? []}
            loading={showtimesLoading}
            error={showtimesError}
            selectedVenueId={selectedVenueId}
            onSelectCinema={handleSelectCinema}
            onBack={() => setStep(1)}
          />
        )}

        {/* STEP 3: Per-Theatre Screen, Date & Showtime Picker */}
        {step === 3 && selectedMovie && selectedCinema && (
          <ShowtimeStep
            uiLang={uiLang}
            movie={selectedMovie}
            cinema={selectedCinema}
            selectedDate={selectedDate}
            availableDates={showtimesData?.available_dates ?? []}
            loading={showtimesLoading}
            selectedScreenId={selectedScreenId}
            selectedSlotKey={
              selectedSlot
                ? `${selectedSlot.auditorium_id}_${selectedSlot.start_time}_${selectedSlot.format}`
                : null
            }
            onChangeDate={(nextDate) => {
              setSelectedDate(nextDate);
              setSelectedSlot(null);
            }}
            onSelectScreen={handleSelectScreen}
            onSelectSlot={handleSelectShowtime}
            onSkipToBookMyShow={() => void triggerBookMyShowHandoff([])}
            onBack={() => setStep(2)}
          />
        )}

        {/* STEP 4: Per-Screen Ergonomic Seat Map, POV, Group Mode & Extras */}
        {step === 4 && selectedMovie && selectedCinema && selectedSlot && (
          <>
            <div className="flex flex-col gap-3 rounded-2xl border border-blue-400/30 bg-gradient-to-r from-blue-500/15 via-black/40 to-rose-500/10 p-4 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/15"
                >
                  <ArrowLeftIcon className="h-3.5 w-3.5" />
                  <span>{t.back}</span>
                </button>
                <p className="text-xs font-medium text-zinc-100 sm:text-sm">
                  <span className="font-bold text-white">
                    {selectedMovie.title}
                  </span>{" "}
                  <span className="text-zinc-500">•</span>{" "}
                  <span className="text-blue-200">{selectedCinema.name}</span>{" "}
                  <span className="text-zinc-500">•</span>{" "}
                  <span className="font-semibold text-cyan-200">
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
                  className={`rounded-lg px-3 py-1.5 font-semibold transition ${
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
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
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

            {/* Sticky Bottom Action Bar (Strictly Seat Handoff & WhatsApp Share — NO pricing) */}
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/15 bg-[#080a10]/95 backdrop-blur-xl">
              <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
                {selectedSeatLabels.length > 0 ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={handoffSubmitting}
                        onClick={() =>
                          void triggerBookMyShowHandoff(selectedSeatLabels)
                        }
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-rose-500 px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_rgba(59,130,246,0.45)] transition hover:brightness-110 disabled:opacity-60"
                      >
                        <span>{t.proceedToBms}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleSharePick()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                      >
                        <ShareIcon className="h-3.5 w-3.5" />
                        <span>{t.sharePick}</span>
                      </button>

                      <span className="ml-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">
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

                    <p className="text-xs text-zinc-400">
                      BookMyShow handles seat locking &amp; ticketing
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2 text-xs text-zinc-400">
                      <span>
                        Pick seats above to copy an ergonomic checklist, or open
                        BookMyShow now:
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={handoffSubmitting}
                      onClick={() => void triggerBookMyShowHandoff([])}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-blue-500 px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_rgba(244,63,94,0.35)] transition hover:brightness-110 disabled:opacity-60"
                    >
                      <span>
                        Open {selectedMovie.title} • {selectedCinema.name} on
                        BookMyShow ↗
                      </span>
                      <ExternalLinkIcon className="h-4 w-4" />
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
