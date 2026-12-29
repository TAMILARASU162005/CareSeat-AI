import {
  getCacheSnapshot,
  invalidateCacheByPrefix,
  peekCached,
  setCached,
} from "@/lib/cache";
import type {
  BookMyShowHandoffRequest,
  BookMyShowHandoffResponse,
  Cinema,
  CinemaScheduleResponse,
  CinemaScreensResponse,
  ComfortProfile,
  ExactLayoutUpdateRequest,
  ExactLayoutUpdateResponse,
  HealthResponse,
  Movie,
  MovieShowtimesResponse,
  ScoreGroupRequest,
  ScoreGroupResponse,
  ScoreSeatsRequest,
  ScoreSeatsResponse,
  UpcomingMoviesResponse,
} from "@/types/careseat";

export const UPCOMING_CLIENT_CACHE_TTL_MS = 60 * 60 * 1000;

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  let response: Response;

  try {
    response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError(
      `Cannot reach CareSeat AI backend at ${API_BASE_URL}. Confirm FastAPI is running.`,
      0
    );
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const data = (await response.json()) as { detail?: unknown };
      if (typeof data?.detail === "string") {
        detail = data.detail;
      }
    } catch {
      // Ignore non-JSON error payloads
    }
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as T;
}

export interface SWROptions<T> {
  signal?: AbortSignal;
  forceRefresh?: boolean;
  ttlMs?: number;
  onRevalidated?: (fresh: T) => void;
}

async function fetchWithSWR<T>(
  cacheKey: string,
  path: string,
  opts: SWROptions<T> = {}
): Promise<T> {
  const { signal, forceRefresh = false, ttlMs, onRevalidated } = opts;

  if (!forceRefresh) {
    const snap = getCacheSnapshot<T>(cacheKey);
    if (snap !== null) {
      if (!snap.isFresh) {
        // Stale-while-revalidate: serve immediately and refresh quietly in background
        requestJson<T>(path, { signal })
          .then((fresh) => {
            setCached(cacheKey, fresh, ttlMs);
            if (onRevalidated && !signal?.aborted) {
              onRevalidated(fresh);
            }
          })
          .catch(() => {
            // Ignore background refresh failures silently while stale data is usable
          });
      }
      return snap.data;
    }
  }

  const fresh = await requestJson<T>(path, { signal });
  setCached(cacheKey, fresh, ttlMs);
  return fresh;
}

export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/v1/health", { signal });
}

export function peekCachedProfiles(): ComfortProfile[] | null {
  return peekCached<ComfortProfile[]>("profiles:all");
}

export function fetchProfiles(
  opts: SWROptions<ComfortProfile[]> = {}
): Promise<ComfortProfile[]> {
  return fetchWithSWR<ComfortProfile[]>("profiles:all", "/api/v1/profiles", opts);
}

export function peekCachedMovies(language?: string): Movie[] | null {
  const langKey =
    language && language !== "ALL" ? language.trim().toLowerCase() : "ALL";
  return peekCached<Movie[]>(`movies:${langKey}`);
}

export function fetchMovies(
  language?: string,
  opts: SWROptions<Movie[]> = {}
): Promise<Movie[]> {
  const langKey =
    language && language !== "ALL" ? language.trim().toLowerCase() : "ALL";
  const qs =
    langKey !== "ALL" ? `?language=${encodeURIComponent(langKey)}` : "";
  return fetchWithSWR<Movie[]>(`movies:${langKey}`, `/api/v1/movies${qs}`, opts);
}

export function peekCachedUpcomingMovies(
  language?: string
): UpcomingMoviesResponse | null {
  const langKey =
    language && language !== "ALL" ? language.trim().toLowerCase() : "ALL";
  return peekCached<UpcomingMoviesResponse>(`upcoming:${langKey}`);
}

export function fetchUpcomingMovies(
  language?: string,
  opts: SWROptions<UpcomingMoviesResponse> = {}
): Promise<UpcomingMoviesResponse> {
  const langKey =
    language && language !== "ALL" ? language.trim().toLowerCase() : "ALL";
  const params = new URLSearchParams();
  if (langKey !== "ALL") {
    params.set("language", langKey);
  }
  if (opts.forceRefresh) {
    params.set("force_refresh", "true");
  }
  const qs = params.toString() ? `?${params.toString()}` : "";
  return fetchWithSWR<UpcomingMoviesResponse>(
    `upcoming:${langKey}`,
    `/api/v1/movies/upcoming${qs}`,
    {
      ...opts,
      ttlMs: opts.ttlMs ?? UPCOMING_CLIENT_CACHE_TTL_MS,
    }
  );
}

export function fetchCinemas(
  city = "Coimbatore",
  opts: SWROptions<Cinema[]> = {}
): Promise<Cinema[]> {
  const cityKey = city.trim().toLowerCase();
  return fetchWithSWR<Cinema[]>(
    `cinemas:${cityKey}`,
    `/api/v1/cinemas?city=${encodeURIComponent(city)}`,
    opts
  );
}

export function fetchCinemaScreens(
  venueId: string,
  opts: SWROptions<CinemaScreensResponse> = {}
): Promise<CinemaScreensResponse> {
  return fetchWithSWR<CinemaScreensResponse>(
    `screens:${venueId}`,
    `/api/v1/cinemas/${encodeURIComponent(venueId)}/screens`,
    opts
  );
}

export function fetchCinemaSchedule(
  venueId: string,
  date?: string,
  opts: SWROptions<CinemaScheduleResponse> = {}
): Promise<CinemaScheduleResponse> {
  const dateKey = date || "today";
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  return fetchWithSWR<CinemaScheduleResponse>(
    `schedule:${venueId}:${dateKey}`,
    `/api/v1/cinemas/${encodeURIComponent(venueId)}/schedule${qs}`,
    opts
  );
}

export function peekCachedMovieShowtimes(
  movieId: string,
  date?: string
): MovieShowtimesResponse | null {
  const dateKey = date || "today";
  return peekCached<MovieShowtimesResponse>(`showtimes:${movieId}:${dateKey}`);
}

export function fetchMovieShowtimes(
  movieId: string,
  date?: string,
  opts: SWROptions<MovieShowtimesResponse> = {}
): Promise<MovieShowtimesResponse> {
  const dateKey = date || "today";
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  return fetchWithSWR<MovieShowtimesResponse>(
    `showtimes:${movieId}:${dateKey}`,
    `/api/v1/movies/${encodeURIComponent(movieId)}/showtimes${qs}`,
    opts
  );
}

export function scoreSeats(
  payload: ScoreSeatsRequest,
  signal?: AbortSignal
): Promise<ScoreSeatsResponse> {
  return requestJson<ScoreSeatsResponse>("/api/v1/score-seats", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function scoreGroupSeats(
  payload: ScoreGroupRequest,
  signal?: AbortSignal
): Promise<ScoreGroupResponse> {
  return requestJson<ScoreGroupResponse>("/api/v1/score-group", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export async function saveAuditoriumLayout(
  auditoriumId: string,
  syncSecret: string,
  payload: ExactLayoutUpdateRequest,
  signal?: AbortSignal
): Promise<ExactLayoutUpdateResponse> {
  const res = await requestJson<ExactLayoutUpdateResponse>(
    `/api/v1/admin/auditoriums/${encodeURIComponent(auditoriumId)}/layout`,
    {
      method: "POST",
      headers: {
        "x-sync-secret": syncSecret,
      },
      body: JSON.stringify(payload),
      signal,
    }
  );
  invalidateCacheByPrefix("cinemas:");
  invalidateCacheByPrefix("screens:");
  invalidateCacheByPrefix("schedule:");
  invalidateCacheByPrefix("showtimes:");
  return res;
}

export function createBookMyShowHandoff(
  payload: BookMyShowHandoffRequest,
  signal?: AbortSignal
): Promise<BookMyShowHandoffResponse> {
  return requestJson<BookMyShowHandoffResponse>("/api/v1/handoff/bookmyshow", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}
