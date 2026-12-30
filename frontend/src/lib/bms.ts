export const BMS_EXPLORE_COIMBATORE =
  "https://in.bookmyshow.com/explore/movies-coimbatore";

const BMS_ET_CODE_REGEX = /ET\d{6,}/i;
const BMS_ORIGIN = "https://in.bookmyshow.com/";

export function isVerifiedBookMyShowUrl(url?: string | null): url is string {
  if (!url || !url.trim()) return false;
  const low = url.trim().toLowerCase();
  if (!low.startsWith(BMS_ORIGIN)) return false;
  if (low.includes("/explore/") || low.includes("/cinemas/")) return false;
  if (!low.includes("/buytickets/") && !low.includes("/movies/")) return false;
  return BMS_ET_CODE_REGEX.test(url);
}

export function isBookMyShowMovieOrTicketsUrl(
  url?: string | null
): url is string {
  if (!url || !url.trim()) return false;
  const low = url.trim().toLowerCase();
  if (!low.startsWith(BMS_ORIGIN)) return false;
  if (low.includes("/explore/") || low.includes("/cinemas/")) return false;
  return low.includes("/buytickets/") || low.includes("/movies/");
}

export function isBuyticketsUrl(url?: string | null): url is string {
  if (!url || !url.trim()) return false;
  const low = url.trim().toLowerCase();
  return low.startsWith(BMS_ORIGIN) && low.includes("/buytickets/");
}

export function getTodayIstYYYYMMDD(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const year = parts.find((p) => p.type === "year")?.value ?? "";
    const month = parts.find((p) => p.type === "month")?.value ?? "";
    const day = parts.find((p) => p.type === "day")?.value ?? "";
    if (/^\d{4}$/.test(year) && /^\d{2}$/.test(month) && /^\d{2}$/.test(day)) {
      return `${year}${month}${day}`;
    }
  } catch {
    // Fall through to deterministic UTC+05:30 offset calculation
  }
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const y = String(ist.getUTCFullYear()).padStart(4, "0");
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export function formatBmsDate(showDate?: string | null): string | null {
  if (!showDate || !showDate.trim()) return null;
  const clean = showDate.trim();
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}${isoMatch[2]}${isoMatch[3]}`;
  }
  if (/^\d{8}$/.test(clean)) {
    return clean;
  }
  return null;
}

export function normalizeBmsMovieCode(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const match = raw.trim().match(BMS_ET_CODE_REGEX);
  return match ? match[0].toUpperCase() : null;
}

function cleanSlugSegment(
  raw?: string | null,
  stripTrailingId = false
): string | null {
  if (!raw || !raw.trim()) return null;
  let cleaned = raw
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (stripTrailingId) {
    cleaned = cleaned.replace(/-\d+$/, "").replace(/^-+|-+$/g, "");
  }
  cleaned = cleaned.replace(/-coimbatore$/, "").replace(/^-+|-+$/g, "");
  if (!cleaned || cleaned === "coimbatore" || cleaned === "movies") {
    return null;
  }
  return cleaned;
}

export function extractBmsSlug(params: {
  bmsSlug?: string | null;
  bmsMovieUrl?: string | null;
  movieTitle?: string | null;
  fallbackSlug?: string | null;
}): string | null {
  const { bmsSlug, bmsMovieUrl, movieTitle, fallbackSlug } = params;

  // 1. Explicit bms_slug
  const fromBmsSlug = cleanSlugSegment(bmsSlug);
  if (fromBmsSlug) return fromBmsSlug;

  // 2. Parsed from bms_movie_url (/buytickets/{slug}-coimbatore/... or /movies/.../{slug}/ET...)
  if (bmsMovieUrl && bmsMovieUrl.trim()) {
    try {
      const parsed = new URL(bmsMovieUrl.trim());
      const segments = parsed.pathname
        .split("/")
        .map((s) => s.trim())
        .filter(Boolean);

      const buyIdx = segments.findIndex(
        (s) => s.toLowerCase() === "buytickets"
      );
      if (buyIdx !== -1 && segments[buyIdx + 1]) {
        const fromBuy = cleanSlugSegment(segments[buyIdx + 1]);
        if (fromBuy) return fromBuy;
      }

      const codeIdx = segments.findIndex((s) => BMS_ET_CODE_REGEX.test(s));
      if (codeIdx > 0) {
        const fromMovie = cleanSlugSegment(segments[codeIdx - 1]);
        if (fromMovie) return fromMovie;
      }
    } catch {
      // Fall through to movieTitle / fallbackSlug
    }
  }

  // 3. Slugified movie title
  const fromTitle = cleanSlugSegment(movieTitle);
  if (fromTitle) return fromTitle;

  // 4. DB slug fallback (strip trailing numeric TMDB ID suffix if present)
  return cleanSlugSegment(fallbackSlug, true);
}

export function applyDateToBuyticketsUrl(
  url: string,
  showDate?: string | null
): string {
  const clean = url.trim();
  const yyyymmdd = formatBmsDate(showDate) ?? getTodayIstYYYYMMDD();
  if (!clean.toLowerCase().includes("/buytickets/")) {
    return clean;
  }
  if (/\/\d{8}\/?$/.test(clean)) {
    return clean.replace(/\/\d{8}\/?$/, `/${yyyymmdd}`);
  }
  if (clean.replace(/\/+$/, "").endsWith("-MT")) {
    return `${clean.replace(/\/+$/, "")}/${yyyymmdd}`;
  }
  return clean;
}

export interface BuildBmsUrlParams {
  bmsMovieCode?: string | null;
  bmsMovieUrl?: string | null;
  bmsEventUrl?: string | null;
  bmsShowtimeUrl?: string | null;
  bmsSlug?: string | null;
  movieTitle?: string | null;
  fallbackSlug?: string | null;
  showDate?: string | null;
}

export function buildBookMyShowShowtimesUrl(
  params: BuildBmsUrlParams
): string {
  const {
    bmsMovieCode,
    bmsMovieUrl,
    bmsEventUrl,
    bmsShowtimeUrl,
    bmsSlug,
    movieTitle,
    fallbackSlug,
    showDate,
  } = params;

  const yyyymmdd = formatBmsDate(showDate) ?? getTodayIstYYYYMMDD();
  const bmsCode =
    normalizeBmsMovieCode(bmsMovieCode) ??
    normalizeBmsMovieCode(bmsMovieUrl) ??
    normalizeBmsMovieCode(bmsEventUrl) ??
    normalizeBmsMovieCode(bmsShowtimeUrl);
  const slug = extractBmsSlug({
    bmsSlug,
    bmsMovieUrl: bmsMovieUrl ?? bmsEventUrl ?? bmsShowtimeUrl,
    movieTitle,
    fallbackSlug,
  });

  // 1. Always target direct Coimbatore showtimes/theaters (buytickets) when bms_movie_code exists.
  if (bmsCode && slug) {
    return `https://in.bookmyshow.com/buytickets/${slug}-coimbatore/movie-coim-${bmsCode}-MT/${yyyymmdd}`;
  }

  // 2. Fall back to bms_movie_url (or event/showtime URL) only when bms_movie_code is missing.
  if (isBookMyShowMovieOrTicketsUrl(bmsMovieUrl)) {
    return applyDateToBuyticketsUrl(bmsMovieUrl, yyyymmdd);
  }
  if (isBookMyShowMovieOrTicketsUrl(bmsEventUrl)) {
    return applyDateToBuyticketsUrl(bmsEventUrl, yyyymmdd);
  }
  if (isBookMyShowMovieOrTicketsUrl(bmsShowtimeUrl)) {
    return applyDateToBuyticketsUrl(bmsShowtimeUrl, yyyymmdd);
  }

  // 3. Final fallback when both bms_movie_code and bms_movie_url are missing.
  return BMS_EXPLORE_COIMBATORE;
}

export function extractDateFromBuyticketsUrl(
  url?: string | null
): string | null {
  if (!url || !url.trim()) return null;
  const match = url.trim().match(/\/buytickets\/.+\/(\d{8})(?:[/?#]|$)/i);
  return match ? match[1] : null;
}

export function getSafeBookMyShowUrl(
  rawUrl?: string | null,
  showDate?: string | null
): string {
  if (!isBookMyShowMovieOrTicketsUrl(rawUrl)) {
    return BMS_EXPLORE_COIMBATORE;
  }
  const effectiveDate = showDate ?? extractDateFromBuyticketsUrl(rawUrl);
  return buildBookMyShowShowtimesUrl({
    bmsMovieUrl: rawUrl,
    showDate: effectiveDate,
  });
}
