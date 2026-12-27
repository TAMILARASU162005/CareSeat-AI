import asyncio
from datetime import date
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
TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p/w500"
NOW_PLAYING_PAGES = (1, 2)
MAX_CONCURRENT_REQUESTS = 3
MAX_RETRIES = 6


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
) -> dict[str, Any] | None:
    """Perform a TMDB GET request with transport, 429, and transient 5xx retries."""
    for attempt in range(MAX_RETRIES):
        try:
            response = await client.get(path, params=params)
        except httpx.TransportError as exc:
            if attempt == MAX_RETRIES - 1:
                logger.exception("TMDB transport error on %s after %d attempts", path, MAX_RETRIES)
                raise TMDBSyncError(
                    f"TMDB transport error on {path}: {exc.__class__.__name__}"
                ) from exc
            delay = min(0.5 * (2**attempt), 15.0)
            logger.warning(
                "TMDB transport error (%s) on %s (attempt %d/%d); retrying in %.2fs",
                exc.__class__.__name__,
                path,
                attempt + 1,
                MAX_RETRIES,
                delay,
            )
            await asyncio.sleep(delay)
            continue

        if response.status_code == 429:
            if attempt == MAX_RETRIES - 1:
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

        if response.status_code >= 500 and attempt < MAX_RETRIES - 1:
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
    """Build a full w500 TMDB poster URL when poster_path is available."""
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


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asyncio.run(sync_now_playing_movies()))
