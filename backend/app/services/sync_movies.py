import asyncio
from datetime import date, datetime, timezone
import json
import logging
import os
from pathlib import Path
import re
from typing import Any
import unicodedata

from dotenv import load_dotenv
import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import AsyncSessionLocal

load_dotenv(Path(__file__).resolve().parent.parent.parent / ".env")

logger = logging.getLogger(__name__)

ENV_PATH = Path(__file__).resolve().parent.parent.parent / ".env"
TMDB_BASE_URL = "https://api.themoviedb.org"
TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p/w342"
TMDB_BACKDROP_BASE_URL = "https://image.tmdb.org/t/p/w342"
_TMDB_SIZE_PATTERN = re.compile(
    r"^(https?://image\.tmdb\.org/t/p/)(?:original|w\d+)(/.+)$",
    re.IGNORECASE,
)


def normalize_tmdb_image_url(url: Any, size: str = "w342") -> str | None:
    """Rewrite TMDB image URLs (original/w780/w500) cleanly to fast `w342` thumbnails."""
    if not isinstance(url, str) or not url.strip():
        return None
    clean = url.strip()
    match = _TMDB_SIZE_PATTERN.match(clean)
    if match:
        return f"{match.group(1)}{size}{match.group(2)}"
    return clean
NOW_PLAYING_PAGES = (1, 2)
UPCOMING_PAGES = (1, 2)
REGIONAL_UPCOMING_LANGUAGES: tuple[str, ...] = ("ta", "en", "hi", "ml", "te", "kn")
MAX_CONCURRENT_REQUESTS = 3
MAX_RETRIES = 6

TMDB_GENRE_NAMES: dict[int, str] = {
    28: "Action",
    12: "Adventure",
    16: "Animation",
    35: "Comedy",
    80: "Crime",
    99: "Documentary",
    18: "Drama",
    10751: "Family",
    14: "Fantasy",
    36: "History",
    27: "Horror",
    10402: "Music",
    9648: "Mystery",
    10749: "Romance",
    878: "Sci-Fi",
    53: "Thriller",
    10752: "War",
    37: "Western",
}


class TMDBSyncError(RuntimeError):
    """Raised when fetching now-playing or movie details from TMDB fails."""


class DatabaseSyncError(RuntimeError):
    """Raised when upserting synced movie records into PostgreSQL fails."""

UPSERT_MOVIES_SQL = text(
    """
    INSERT INTO movies (
        tmdb_id,
        title,
        slug,
        language,
        duration_min,
        release_date,
        poster_url,
        is_active
    )
    VALUES (
        :tmdb_id,
        :title,
        :slug,
        :language,
        :duration_min,
        :release_date,
        :poster_url,
        :is_active
    )
    ON CONFLICT (tmdb_id) DO UPDATE SET
        title = EXCLUDED.title,
        slug = EXCLUDED.slug,
        language = EXCLUDED.language,
        duration_min = EXCLUDED.duration_min,
        release_date = EXCLUDED.release_date,
        poster_url = EXCLUDED.poster_url,
        is_active = EXCLUDED.is_active
    """
)


def _parse_retry_after(header_value: str | None, attempt: int) -> float:
    """Return a bounded retry delay in seconds for 429 responses."""
    fallback = min(1.0 * (2**attempt), 30.0)
    if not header_value:
        return fallback
    try:
        parsed = float(header_value.strip())
    except ValueError:
        return fallback
    return min(max(parsed, 0.5), 30.0)


async def _tmdb_get(
    client: httpx.AsyncClient,
    path: str,
    *,
    params: dict[str, Any] | None = None,
    allow_not_found: bool = False,
    max_retries: int = MAX_RETRIES,
) -> dict[str, Any] | None:
    """Perform a TMDB GET request with transport, 429, and transient 5xx retries."""
    attempts = max(1, max_retries)
    for attempt in range(attempts):
        try:
            response = await client.get(path, params=params)
        except httpx.TransportError as exc:
            if attempt == attempts - 1:
                logger.exception("TMDB transport error on %s after %d attempts", path, attempts)
                raise TMDBSyncError(
                    f"TMDB transport error on {path}: {exc.__class__.__name__}"
                ) from exc
            delay = min(0.5 * (2**attempt), 15.0)
            logger.warning(
                "TMDB transport error (%s) on %s (attempt %d/%d); retrying in %.2fs",
                exc.__class__.__name__,
                path,
                attempt + 1,
                attempts,
                delay,
            )
            await asyncio.sleep(delay)
            continue

        if response.status_code == 429:
            if attempt == attempts - 1:
                try:
                    response.raise_for_status()
                except httpx.HTTPStatusError as exc:
                    raise TMDBSyncError(
                        f"TMDB rate limit persisted on {path} (HTTP 429)"
                    ) from exc
            delay = _parse_retry_after(response.headers.get("Retry-After"), attempt)
            logger.warning("TMDB rate limited on %s; retrying in %.2fs", path, delay)
            await asyncio.sleep(delay)
            continue

        if response.status_code == 404 and allow_not_found:
            logger.warning("TMDB resource not found: %s", path)
            return None

        if response.status_code >= 500 and attempt < attempts - 1:
            delay = min(1.0 * (2**attempt), 15.0)
            logger.warning(
                "TMDB upstream error %s on %s; retrying in %.2fs",
                response.status_code,
                path,
                delay,
            )
            await asyncio.sleep(delay)
            continue

        try:
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            logger.exception("TMDB returned HTTP %s on %s", response.status_code, path)
            raise TMDBSyncError(
                f"TMDB HTTP {response.status_code} on {path}"
            ) from exc

        return response.json()

    return None


def _slugify(title: str, tmdb_id: int) -> str:
    """Build a deterministic, URL-safe, collision-free movie slug."""
    normalized = (
        unicodedata.normalize("NFKD", title)
        .encode("ascii", "ignore")
        .decode("ascii")
    )
    cleaned = re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-")
    if not cleaned:
        return f"movie-{tmdb_id}"
    return f"{cleaned[:200].rstrip('-')}-{tmdb_id}"


def _parse_release_date(raw_date: Any) -> date | None:
    """Parse an ISO YYYY-MM-DD release date string into a date object."""
    if not isinstance(raw_date, str) or not raw_date.strip():
        return None
    try:
        return date.fromisoformat(raw_date.strip())
    except ValueError:
        return None


def _build_poster_url(poster_path: Any) -> str | None:
    """Build a fast w342 TMDB poster URL when poster_path is available."""
    if not isinstance(poster_path, str) or not poster_path.strip():
        return None
    clean_path = poster_path.strip()
    if not clean_path.startswith("/"):
        clean_path = f"/{clean_path}"
    return f"{TMDB_IMAGE_BASE_URL}{clean_path}"


async def _fetch_movie_record(
    client: httpx.AsyncClient,
    semaphore: asyncio.Semaphore,
    tmdb_id: int,
) -> dict[str, Any] | None:
    """Fetch TMDB movie details and map them to a `movies` table row."""
    async with semaphore:
        detail = await _tmdb_get(
            client,
            f"/3/movie/{tmdb_id}",
            allow_not_found=True,
        )

    if not detail:
        return None

    runtime = detail.get("runtime")
    if not isinstance(runtime, int) or isinstance(runtime, bool) or runtime <= 0:
        return None

    title = (detail.get("title") or detail.get("original_title") or "").strip()
    if not title:
        return None

    raw_language = detail.get("original_language")
    language = (
        raw_language.strip().lower()
        if isinstance(raw_language, str) and raw_language.strip()
        else "unknown"
    )

    return {
        "tmdb_id": tmdb_id,
        "title": title,
        "slug": _slugify(title, tmdb_id),
        "language": language,
        "duration_min": runtime,
        "release_date": _parse_release_date(detail.get("release_date")),
        "poster_url": _build_poster_url(detail.get("poster_path")),
        "is_active": True,
    }


async def _fetch_now_playing_records(token: str) -> tuple[list[dict[str, Any]], int, int]:
    """Fetch now-playing movies (region=IN, pages 1-2) and their details from TMDB."""
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json",
    }

    movie_ids: list[int] = []
    seen_ids: set[int] = set()

    async with httpx.AsyncClient(
        base_url=TMDB_BASE_URL,
        headers=headers,
        timeout=httpx.Timeout(connect=10.0, read=20.0, write=10.0, pool=10.0),
        limits=httpx.Limits(
            max_connections=MAX_CONCURRENT_REQUESTS,
            max_keepalive_connections=MAX_CONCURRENT_REQUESTS,
            keepalive_expiry=30.0,
        ),
    ) as client:
        for page in NOW_PLAYING_PAGES:
            payload = await _tmdb_get(
                client,
                "/3/movie/now_playing",
                params={"region": "IN", "page": page},
            )
            if not payload:
                break

            for item in payload.get("results", []):
                movie_id = item.get("id")
                if (
                    isinstance(movie_id, int)
                    and not isinstance(movie_id, bool)
                    and movie_id not in seen_ids
                ):
                    seen_ids.add(movie_id)
                    movie_ids.append(movie_id)

            total_pages = payload.get("total_pages")
            if isinstance(total_pages, int) and page >= total_pages:
                break

        if not movie_ids:
            return [], 0, 0

        semaphore = asyncio.Semaphore(MAX_CONCURRENT_REQUESTS)
        details = await asyncio.gather(
            *[
                _fetch_movie_record(client, semaphore, movie_id)
                for movie_id in movie_ids
            ]
        )

    records = [record for record in details if record is not None]
    skipped = len(movie_ids) - len(records)
    return records, len(movie_ids), skipped


async def sync_now_playing_movies(db: AsyncSession | None = None) -> dict[str, int]:
    """Fetch Indian now-playing TMDB movies and upsert valid entries into `movies`."""
    load_dotenv(ENV_PATH, override=False)
    token = (os.getenv("TMDB_READ_TOKEN") or "").strip()
    if not token:
        raise RuntimeError("TMDB_READ_TOKEN environment variable is not set")

    try:
        records, fetched_count, skipped_count = await _fetch_now_playing_records(token)
    except TMDBSyncError:
        raise
    except httpx.HTTPError as exc:
        logger.exception("Unexpected TMDB HTTP error during movie sync")
        raise TMDBSyncError(f"TMDB fetch failed: {exc.__class__.__name__}") from exc

    if not records:
        return {
            "fetched": fetched_count,
            "synced": 0,
            "skipped": skipped_count,
        }

    try:
        if db is not None:
            await db.execute(UPSERT_MOVIES_SQL, records)
            await db.commit()
        else:
            async with AsyncSessionLocal() as session:
                await session.execute(UPSERT_MOVIES_SQL, records)
                await session.commit()
    except Exception as exc:
        if db is not None:
            await db.rollback()
        logger.exception("PostgreSQL upsert failed while saving %d movies", len(records))
        raise DatabaseSyncError(
            f"Database upsert failed: {exc.__class__.__name__}"
        ) from exc

    return {
        "fetched": fetched_count,
        "synced": len(records),
        "skipped": skipped_count,
    }


UPSERT_UPCOMING_SQL = text(
    """
    INSERT INTO upcoming_movies (
        tmdb_id,
        title,
        slug,
        language,
        release_date,
        poster_url,
        backdrop_url,
        overview,
        genres,
        duration_min,
        vote_average,
        popularity,
        bms_slug,
        bms_movie_url,
        fetched_at
    )
    VALUES (
        :tmdb_id,
        :title,
        :slug,
        :language,
        :release_date,
        :poster_url,
        :backdrop_url,
        :overview,
        CAST(:genres AS jsonb),
        :duration_min,
        :vote_average,
        :popularity,
        :bms_slug,
        :bms_movie_url,
        :fetched_at
    )
    ON CONFLICT (tmdb_id) DO UPDATE SET
        title = EXCLUDED.title,
        slug = EXCLUDED.slug,
        language = EXCLUDED.language,
        release_date = EXCLUDED.release_date,
        poster_url = EXCLUDED.poster_url,
        backdrop_url = EXCLUDED.backdrop_url,
        overview = EXCLUDED.overview,
        genres = EXCLUDED.genres,
        duration_min = EXCLUDED.duration_min,
        vote_average = EXCLUDED.vote_average,
        popularity = EXCLUDED.popularity,
        bms_slug = EXCLUDED.bms_slug,
        bms_movie_url = EXCLUDED.bms_movie_url,
        fetched_at = EXCLUDED.fetched_at
    """
)


def _clean_bms_slug(title: str, slug: str) -> str:
    stripped = re.sub(r"-\d+$", "", slug.strip().lower()).strip("-")
    if stripped:
        return stripped
    normalized = (
        unicodedata.normalize("NFKD", title)
        .encode("ascii", "ignore")
        .decode("ascii")
    )
    return re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-") or "movie"


def _build_backdrop_url(backdrop_path: Any) -> str | None:
    if not isinstance(backdrop_path, str) or not backdrop_path.strip():
        return None
    clean_path = backdrop_path.strip()
    if not clean_path.startswith("/"):
        clean_path = f"/{clean_path}"
    return f"{TMDB_BACKDROP_BASE_URL}{clean_path}"


def _extract_genre_names(raw_item: dict[str, Any], detail: dict[str, Any] | None = None) -> list[str]:
    if detail and isinstance(detail.get("genres"), list):
        names = [
            str(g.get("name")).strip()
            for g in detail["genres"]
            if isinstance(g, dict) and g.get("name")
        ]
        if names:
            return names[:4]

    genre_ids = raw_item.get("genre_ids")
    if isinstance(genre_ids, list):
        mapped = [TMDB_GENRE_NAMES[gid] for gid in genre_ids if gid in TMDB_GENRE_NAMES]
        return mapped[:4]
    return []


async def _fetch_upcoming_item_record(
    client: httpx.AsyncClient,
    semaphore: asyncio.Semaphore,
    item: dict[str, Any],
    *,
    enrich_details: bool = True,
    max_retries: int = 2,
) -> dict[str, Any] | None:
    tmdb_id = item.get("id")
    if not isinstance(tmdb_id, int) or isinstance(tmdb_id, bool):
        return None

    detail: dict[str, Any] | None = None
    if enrich_details:
        async with semaphore:
            try:
                detail = await _tmdb_get(
                    client,
                    f"/3/movie/{tmdb_id}",
                    allow_not_found=True,
                    max_retries=max_retries,
                )
            except TMDBSyncError:
                detail = None

    source = detail if detail else item
    title = (source.get("title") or source.get("original_title") or item.get("title") or "").strip()
    if not title:
        return None

    raw_lang = source.get("original_language") or item.get("original_language")
    language = (
        raw_lang.strip().lower()
        if isinstance(raw_lang, str) and raw_lang.strip()
        else "unknown"
    )

    slug = _slugify(title, tmdb_id)
    bms_slug = _clean_bms_slug(title, slug)
    runtime_val = detail.get("runtime") if detail else None
    duration_min = (
        int(runtime_val)
        if isinstance(runtime_val, int) and not isinstance(runtime_val, bool) and runtime_val > 0
        else None
    )

    raw_vote = source.get("vote_average")
    vote_average = (
        round(float(raw_vote), 1)
        if isinstance(raw_vote, (int, float)) and not isinstance(raw_vote, bool) and raw_vote > 0
        else None
    )
    raw_pop = source.get("popularity")
    popularity = (
        round(float(raw_pop), 2)
        if isinstance(raw_pop, (int, float)) and not isinstance(raw_pop, bool)
        else 0.0
    )

    overview = (source.get("overview") or item.get("overview") or "").strip() or None
    release_dt = _parse_release_date(source.get("release_date") or item.get("release_date"))

    return {
        "tmdb_id": tmdb_id,
        "title": title,
        "slug": slug,
        "language": language,
        "release_date": release_dt,
        "poster_url": _build_poster_url(source.get("poster_path") or item.get("poster_path")),
        "backdrop_url": _build_backdrop_url(source.get("backdrop_path") or item.get("backdrop_path")),
        "overview": overview,
        "genres": _extract_genre_names(item, detail),
        "duration_min": duration_min,
        "vote_average": vote_average,
        "popularity": popularity,
        "bms_slug": bms_slug,
        "bms_movie_url": None,
    }


def _filter_and_sort_upcoming(
    records: list[dict[str, Any]],
    *,
    language: str | None = None,
    regional_only: bool = True,
) -> list[dict[str, Any]]:
    lang_clean = language.strip().lower() if isinstance(language, str) and language.strip() else None

    if lang_clean and lang_clean != "all":
        filtered = [r for r in records if (r.get("language") or "").lower() == lang_clean]
    elif regional_only:
        regional = [
            r for r in records if (r.get("language") or "").lower() in REGIONAL_UPCOMING_LANGUAGES
        ]
        filtered = regional if regional else list(records)
    else:
        filtered = list(records)

    today_val = date.today()
    lang_rank = {code: idx for idx, code in enumerate(REGIONAL_UPCOMING_LANGUAGES)}

    def _sort_key(rec: dict[str, Any]) -> tuple[int, str, int, float]:
        rel = rec.get("release_date")
        if isinstance(rel, str):
            rel = _parse_release_date(rel)
        is_future = 0 if (isinstance(rel, date) and rel >= today_val) else 1
        rel_key = rel.isoformat() if isinstance(rel, date) else "9999-12-31"
        l_rank = lang_rank.get((rec.get("language") or "").lower(), 99)
        pop = float(rec.get("popularity") or 0.0)
        return (is_future, rel_key, l_rank, -pop)

    filtered.sort(key=_sort_key)
    return filtered


async def fetch_upcoming_movies_from_tmdb(
    *,
    language: str | None = None,
    regional_only: bool = True,
    enrich_details: bool = True,
    max_retries: int = 2,
) -> dict[str, Any]:
    """Fetch India upcoming releases from TMDB `/3/movie/upcoming` with language filtering."""
    load_dotenv(ENV_PATH, override=False)
    token = (os.getenv("TMDB_READ_TOKEN") or "").strip()
    if not token:
        raise RuntimeError("TMDB_READ_TOKEN environment variable is not set")

    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json",
    }

    raw_items: list[dict[str, Any]] = []
    seen_ids: set[int] = set()
    dates_minimum: str | None = None
    dates_maximum: str | None = None

    async with httpx.AsyncClient(
        base_url=TMDB_BASE_URL,
        headers=headers,
        timeout=httpx.Timeout(connect=5.0, read=10.0, write=5.0, pool=5.0),
        limits=httpx.Limits(
            max_connections=MAX_CONCURRENT_REQUESTS,
            max_keepalive_connections=MAX_CONCURRENT_REQUESTS,
            keepalive_expiry=30.0,
        ),
    ) as client:
        for page in UPCOMING_PAGES:
            payload = await _tmdb_get(
                client,
                "/3/movie/upcoming",
                params={"region": "IN", "page": page},
                max_retries=max_retries,
            )
            if not payload:
                break

            dates_obj = payload.get("dates")
            if isinstance(dates_obj, dict) and dates_minimum is None:
                dates_minimum = dates_obj.get("minimum")
                dates_maximum = dates_obj.get("maximum")

            for item in payload.get("results", []):
                mid = item.get("id")
                if isinstance(mid, int) and not isinstance(mid, bool) and mid not in seen_ids:
                    seen_ids.add(mid)
                    raw_items.append(item)

            total_pages = payload.get("total_pages")
            if isinstance(total_pages, int) and page >= total_pages:
                break

        # Pre-filter to Tamil/English/Indian regional candidates before fetching detail runtime
        candidate_items = raw_items
        if regional_only:
            regional_candidates = [
                it
                for it in raw_items
                if isinstance(it.get("original_language"), str)
                and it["original_language"].strip().lower() in REGIONAL_UPCOMING_LANGUAGES
            ]
            if regional_candidates:
                candidate_items = regional_candidates

        semaphore = asyncio.Semaphore(MAX_CONCURRENT_REQUESTS)
        details = await asyncio.gather(
            *[
                _fetch_upcoming_item_record(
                    client,
                    semaphore,
                    item,
                    enrich_details=enrich_details,
                    max_retries=max_retries,
                )
                for item in candidate_items
            ]
        )

    all_records = [r for r in details if r is not None]
    sorted_records = _filter_and_sort_upcoming(
        all_records, language=language, regional_only=regional_only
    )
    return {
        "dates_minimum": dates_minimum,
        "dates_maximum": dates_maximum,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "all_records": all_records,
        "movies": sorted_records,
    }


async def save_upcoming_movies_snapshot(
    db: AsyncSession,
    records: list[dict[str, Any]],
) -> None:
    """Persist fetched TMDB upcoming movies into `upcoming_movies` if available."""
    if not records:
        return
    now_utc = datetime.now(timezone.utc)
    rows = [
        {
            "tmdb_id": r["tmdb_id"],
            "title": r["title"],
            "slug": r["slug"],
            "language": r["language"],
            "release_date": r.get("release_date"),
            "poster_url": r.get("poster_url"),
            "backdrop_url": r.get("backdrop_url"),
            "overview": r.get("overview"),
            "genres": json.dumps(r.get("genres") or []),
            "duration_min": r.get("duration_min"),
            "vote_average": r.get("vote_average"),
            "popularity": r.get("popularity"),
            "bms_slug": r.get("bms_slug"),
            "bms_movie_url": r.get("bms_movie_url"),
            "fetched_at": now_utc,
        }
        for r in records
    ]
    try:
        await db.execute(UPSERT_UPCOMING_SQL, rows)
        await db.commit()
    except Exception:
        await db.rollback()
        logger.debug("Skipping upcoming_movies snapshot save cleanly")


async def load_upcoming_movies_snapshot(
    db: AsyncSession,
    *,
    language: str | None = None,
    regional_only: bool = True,
) -> list[dict[str, Any]]:
    """Read persisted TMDB upcoming movies snapshot when live TMDB is temporarily unavailable."""
    try:
        rows = (
            await db.execute(
                text(
                    """
                    SELECT
                        tmdb_id,
                        title,
                        slug,
                        language,
                        release_date,
                        poster_url,
                        backdrop_url,
                        overview,
                        genres,
                        duration_min,
                        vote_average,
                        popularity,
                        bms_slug,
                        bms_movie_url,
                        fetched_at
                    FROM upcoming_movies
                    ORDER BY release_date ASC NULLS LAST, popularity DESC NULLS LAST
                    LIMIT 60
                    """
                )
            )
        ).mappings().all()
    except Exception:
        return []

    records: list[dict[str, Any]] = []
    for row in rows:
        item = dict(row)
        item["poster_url"] = normalize_tmdb_image_url(item.get("poster_url"))
        item["backdrop_url"] = normalize_tmdb_image_url(item.get("backdrop_url"))
        raw_bms = item.get("bms_movie_url")
        if not (isinstance(raw_bms, str) and re.search(r"ET\d{6,12}", raw_bms, re.IGNORECASE)):
            item["bms_movie_url"] = "https://in.bookmyshow.com/explore/movies-coimbatore"
        raw_genres = item.get("genres")
        if isinstance(raw_genres, str):
            try:
                item["genres"] = json.loads(raw_genres)
            except ValueError:
                item["genres"] = []
        elif not isinstance(raw_genres, list):
            item["genres"] = []
        records.append(item)

    return _filter_and_sort_upcoming(
        records, language=language, regional_only=regional_only
    )


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asyncio.run(sync_now_playing_movies()))
