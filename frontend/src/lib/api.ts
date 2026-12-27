import type {
  BookMyShowHandoffRequest,
  BookMyShowHandoffResponse,
  Cinema,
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
} from "@/types/careseat";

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

export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/v1/health", { signal });
}

export function fetchProfiles(signal?: AbortSignal): Promise<ComfortProfile[]> {
  return requestJson<ComfortProfile[]>("/api/v1/profiles", { signal });
}

export function fetchMovies(
  language?: string,
  signal?: AbortSignal
): Promise<Movie[]> {
  const qs =
    language && language !== "ALL"
      ? `?language=${encodeURIComponent(language)}`
      : "";
  return requestJson<Movie[]>(`/api/v1/movies${qs}`, { signal });
}

export function fetchCinemas(
  city = "Coimbatore",
  signal?: AbortSignal
): Promise<Cinema[]> {
  return requestJson<Cinema[]>(
    `/api/v1/cinemas?city=${encodeURIComponent(city)}`,
    { signal }
  );
}

export function fetchCinemaScreens(
  venueId: string,
  signal?: AbortSignal
): Promise<CinemaScreensResponse> {
  return requestJson<CinemaScreensResponse>(
    `/api/v1/cinemas/${encodeURIComponent(venueId)}/screens`,
    { signal }
  );
}

export function fetchMovieShowtimes(
  movieId: string,
  date?: string,
  signal?: AbortSignal
): Promise<MovieShowtimesResponse> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  return requestJson<MovieShowtimesResponse>(
    `/api/v1/movies/${encodeURIComponent(movieId)}/showtimes${qs}`,
    { signal }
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

export function saveAuditoriumLayout(
  auditoriumId: string,
  syncSecret: string,
  payload: ExactLayoutUpdateRequest,
  signal?: AbortSignal
): Promise<ExactLayoutUpdateResponse> {
  return requestJson<ExactLayoutUpdateResponse>(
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
