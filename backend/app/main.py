import asyncio
from contextlib import asynccontextmanager, suppress
from datetime import date, datetime, timedelta, timezone
import hmac
import logging
import os
from pathlib import Path
import re
from typing import Any
from uuid import UUID

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
import httpx
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.cinemas import router as cinemas_router
from app.api.v1.scoring import router as scoring_router
from app.db import AsyncSessionLocal, engine, get_db
from app.services.cache import (
    invalidate_cinema_caches,
    invalidate_movie_caches,
    movies_cache,
    profiles_cache,
    upcoming_movies_cache,
)
from app.services.seed_coimbatore import (
    build_bookmyshow_movie_url,
    clean_bms_movie_slug,
    is_verified_bms_movie_url,
    seed_coimbatore_data,
)
from app.services.sync_movies import (
    REGIONAL_UPCOMING_LANGUAGES,
    DatabaseSyncError,
    TMDBSyncError,
    _filter_and_sort_upcoming,
    fetch_upcoming_movies_from_tmdb,
    load_upcoming_movies_snapshot,
    normalize_tmdb_image_url,
    save_upcoming_movies_snapshot,
    sync_now_playing_movies,
)

PUBLIC_CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=600"

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

if not logging.getLogger().handlers:
    logging.basicConfig(
        level=logging.INFO,
        format="%(levelname)s:%(name)s: %(message)s",
    )

logger = logging.getLogger(__name__)


def _parse_allowed_origins() -> list[str]:
    raw_origins = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    )
    origins = [
        origin.strip().rstrip("/")
        for origin in raw_origins.split(",")
        if origin.strip()
    ]
    return origins or ["http://localhost:3000", "http://127.0.0.1:3000"]


AUTO_SYNC_STARTUP_DELAY_SECONDS = 5.0
AUTO_SYNC_INTERVAL_SECONDS = 24 * 60 * 60.0
_TIMESTAMP_COLUMN_CANDIDATES = (
    "synced_at",
    "updated_at",
    "last_synced_at",
    "created_at",
)


def _is_auto_sync_enabled() -> bool:
    raw = os.getenv("AUTO_SYNC_MOVIES", "true").strip().lower()
    return raw not in ("0", "false", "no", "off")


async def _should_run_startup_movie_sync(db: AsyncSession) -> tuple[bool, str]:
    """Return whether startup auto-sync should run based on row count and freshness."""
    movie_count = int((await db.execute(text("SELECT COUNT(*) FROM movies"))).scalar_one())
    if movie_count == 0:
        return True, "movies table is empty"

    ts_cols = (
        await db.execute(
            text(
                """
                SELECT column_name
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'movies'
                  AND column_name = ANY(:candidates)
                """
            ),
            {"candidates": list(_TIMESTAMP_COLUMN_CANDIDATES)},
        )
    ).scalars().all()

    chosen_col: str | None = None
    for candidate in _TIMESTAMP_COLUMN_CANDIDATES:
        if candidate in ts_cols and re.fullmatch(r"[a-z_]+", candidate):
            chosen_col = candidate
            break

    if chosen_col is None:
        return (
            True,
            "no sync timestamp column on movies table; syncing once on startup",
        )

    latest_ts = (
        await db.execute(text(f"SELECT MAX({chosen_col}) FROM movies"))
    ).scalar_one_or_none()
    if latest_ts is None:
        return True, f"movies.{chosen_col} is NULL"

    now_utc = datetime.now(timezone.utc)
    if isinstance(latest_ts, datetime):
        latest_utc = (
            latest_ts.replace(tzinfo=timezone.utc)
            if latest_ts.tzinfo is None
            else latest_ts.astimezone(timezone.utc)
        )
    elif isinstance(latest_ts, date):
        latest_utc = datetime.combine(
            latest_ts, datetime.min.time(), tzinfo=timezone.utc
        )
    else:
        return True, f"unrecognized timestamp type in movies.{chosen_col}"

    age = now_utc - latest_utc
    if age >= timedelta(hours=24):
        return True, f"latest movies.{chosen_col} is older than 24 hours"

    return (
        False,
        f"movies.{chosen_col} synced recently ({latest_utc.isoformat()}); skipping startup sync",
    )


async def _run_auto_sync_cycle(is_startup: bool) -> None:
    """Execute one fault-tolerant movie sync cycle without crashing the server."""
    async with AsyncSessionLocal() as session:
        if is_startup:
            should_sync, reason = await _should_run_startup_movie_sync(session)
            if not should_sync:
                logger.info("Auto movie sync skipped: %s", reason)
                return
            logger.info("Running startup auto movie sync (%s)", reason)
        else:
            logger.info("Running scheduled 24h background movie sync")

        summary = await sync_now_playing_movies(session)
        invalidate_movie_caches()
        logger.info("Auto movie sync complete: %s", summary)

        try:
            upcoming_res = await fetch_upcoming_movies_from_tmdb(
                language=None, regional_only=False
            )
            all_up = upcoming_res["all_records"]
            await save_upcoming_movies_snapshot(session, all_up)
            reg_up = _filter_and_sort_upcoming(all_up, language=None, regional_only=True)
            reg_payload = UpcomingMoviesResponse(
                region="IN",
                languages_included=list(REGIONAL_UPCOMING_LANGUAGES),
                dates_minimum=upcoming_res.get("dates_minimum"),
                dates_maximum=upcoming_res.get("dates_maximum"),
                cached=True,
                cache_ttl_seconds=int(upcoming_movies_cache.ttl_seconds),
                source="tmdb_memory_cache",
                fetched_at=upcoming_res.get("fetched_at"),
                movies=[UpcomingMovieOut(**m) for m in reg_up],
            )
            await upcoming_movies_cache.set("ALL:reg", reg_payload.model_dump(mode="json"))
        except Exception as exc:
            logger.warning("Pre-warming TMDB upcoming movies failed (%s)", exc.__class__.__name__)


async def _auto_sync_movies_loop(
    startup_delay: float = AUTO_SYNC_STARTUP_DELAY_SECONDS,
    interval_seconds: float = AUTO_SYNC_INTERVAL_SECONDS,
) -> None:
    """Wait briefly after startup, check freshness, and repeat TMDB movie sync every 24h."""
    is_startup = True
    await asyncio.sleep(startup_delay)

    while True:
        try:
            await _run_auto_sync_cycle(is_startup=is_startup)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning(
                "Background TMDB movie sync failed (%s: %s); will retry in %.0fh",
                exc.__class__.__name__,
                exc,
                interval_seconds / 3600.0,
            )

        is_startup = False
        await asyncio.sleep(interval_seconds)


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Seed reference data, start non-blocking 24h movie sync loop, and clean up."""
    try:
        async with AsyncSessionLocal() as session:
            summary = await seed_coimbatore_data(session, seed_showtimes=True)
            if any(summary.values()):
                invalidate_cinema_caches()
            logger.info("Coimbatore seed check complete: %s", summary)
    except Exception:
        logger.warning("Skipping Coimbatore seed on startup (database unreachable)")

    sync_task: asyncio.Task[None] | None = None
    if _is_auto_sync_enabled():
        sync_task = asyncio.create_task(_auto_sync_movies_loop())
    else:
        logger.info("Automatic background movie sync is disabled (AUTO_SYNC_MOVIES)")

    try:
        yield
    finally:
        if sync_task is not None:
            sync_task.cancel()
            with suppress(asyncio.CancelledError):
                await sync_task
        await engine.dispose()


app = FastAPI(title="CareSeat AI API", lifespan=lifespan)
app.include_router(scoring_router)
app.include_router(cinemas_router)

app.add_middleware(GZipMiddleware, minimum_size=500)

allowed_origins = _parse_allowed_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials="*" not in allowed_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


class HealthOut(BaseModel):
    status: str
    comfort_profiles_count: int


class ComfortProfileOut(BaseModel):
    code: str
    label_ta: str | None = None
    label_en: str | None = None
    w_neck: float | None = None
    w_eye: float | None = None
    w_posture: float | None = None
    w_mobility: float | None = None
    w_dark_comfort: float | None = None
    w_accessibility: float | None = None
    default_constraints: Any = None


class MovieOut(BaseModel):
    id: UUID | int | str
    tmdb_id: int
    title: str
    slug: str
    language: str
    duration_min: int
    long_runtime_warning: bool
    release_date: date | str | None = None
    poster_url: str | None = None
    bms_movie_code: str | None = None
    bms_slug: str | None = None
    bms_event_url: str | None = None
    bms_movie_url: str | None = None


class UpcomingMovieOut(BaseModel):
    tmdb_id: int
    title: str
    slug: str
    language: str
    release_date: date | str | None = None
    poster_url: str | None = None
    backdrop_url: str | None = None
    overview: str | None = None
    genres: list[str] = []
    duration_min: int | None = None
    vote_average: float | None = None
    popularity: float | None = None
    bms_slug: str | None = None
    bms_movie_url: str | None = None


class UpcomingMoviesResponse(BaseModel):
    region: str = "IN"
    languages_included: list[str]
    dates_minimum: str | None = None
    dates_maximum: str | None = None
    cached: bool
    cache_ttl_seconds: int
    source: str
    fetched_at: str | None = None
    error: str | None = None
    movies: list[UpcomingMovieOut]


class MovieBmsMappingIn(BaseModel):
    bms_movie_code: str | None = None
    bms_slug: str | None = None
    bms_movie_url: str | None = None
    bms_event_url: str | None = None
    venue_id: str | None = None
    venue_name: str | None = None
    bms_showtime_url: str | None = None


class SyncMoviesOut(BaseModel):
    status: str
    fetched: int
    synced: int
    skipped: int


@app.get("/api/v1/health", response_model=HealthOut)
async def health_check(db: AsyncSession = Depends(get_db)) -> HealthOut:
    """Verify database connectivity by counting `comfort_profiles` rows."""
    try:
        result = await db.execute(text("SELECT COUNT(*) FROM comfort_profiles"))
        count = result.scalar_one()
    except Exception as exc:
        logger.exception("Health check failed while querying comfort_profiles")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database health check failed",
        ) from exc

    return HealthOut(status="ok", comfort_profiles_count=int(count))


@app.get("/api/v1/profiles", response_model=list[ComfortProfileOut])
async def list_profiles(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> list[ComfortProfileOut]:
    """Return all comfort profiles with their scoring weights and default constraints."""
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    cached = await profiles_cache.get("all")
    if cached is not None:
        return [ComfortProfileOut(**item) for item in cached]

    query = text(
        """
        SELECT
            code,
            label_ta,
            label_en,
            w_neck,
            w_eye,
            w_posture,
            w_mobility,
            w_dark_comfort,
            w_accessibility,
            default_constraints
        FROM comfort_profiles
        ORDER BY code ASC
        """
    )
    result = await db.execute(query)
    rows = result.mappings().all()
    profiles_out = [
        ComfortProfileOut(
            code=row["code"],
            label_ta=row["label_ta"],
            label_en=row["label_en"],
            w_neck=row["w_neck"],
            w_eye=row["w_eye"],
            w_posture=row["w_posture"],
            w_mobility=row["w_mobility"],
            w_dark_comfort=row["w_dark_comfort"],
            w_accessibility=row["w_accessibility"],
            default_constraints=row["default_constraints"],
        )
        for row in rows
    ]
    await profiles_cache.set(
        "all", [item.model_dump(mode="json") for item in profiles_out]
    )
    return profiles_out


@app.get("/api/v1/movies", response_model=list[MovieOut])
async def list_movies(
    response: Response,
    language: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> list[MovieOut]:
    """Return active movies with an optional case-insensitive language filter (TTL cached)."""
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    lang_key = language.strip().lower() if language and language.strip() else "ALL"
    cached = await movies_cache.get(lang_key)
    if cached is not None:
        normalized_cached: list[MovieOut] = []
        for item in cached:
            fixed_url, _ = build_bookmyshow_movie_url(
                movie_title=item.get("title"),
                slug=item.get("slug"),
                bms_slug=item.get("bms_slug"),
                bms_movie_code=item.get("bms_movie_code"),
                bms_movie_url=item.get("bms_movie_url"),
                bms_event_url=item.get("bms_event_url"),
            )
            normalized_cached.append(
                MovieOut(
                    **{
                        **item,
                        "poster_url": normalize_tmdb_image_url(item.get("poster_url")),
                        "bms_movie_url": fixed_url,
                    }
                )
            )
        return normalized_cached

    conditions = ["is_active = TRUE"]
    params: dict[str, Any] = {}

    if lang_key != "ALL":
        conditions.append("LOWER(language) = LOWER(:language)")
        params["language"] = language.strip()  # type: ignore[union-attr]

    where_clause = " AND ".join(conditions)
    query = text(
        f"""
        SELECT
            id,
            tmdb_id,
            title,
            slug,
            bms_slug,
            bms_movie_url,
            bms_event_url,
            language,
            duration_min,
            release_date,
            poster_url,
            bms_movie_code
        FROM movies
        WHERE {where_clause}
        ORDER BY release_date DESC NULLS LAST, title ASC
        """
    )
    result = await db.execute(query, params)
    rows = result.mappings().all()

    movies: list[MovieOut] = []
    for row in rows:
        row_dict = dict(row)
        duration_min = row_dict["duration_min"]
        bms_slug = row_dict.get("bms_slug") or clean_bms_movie_slug(
            row_dict["title"], row_dict.get("slug")
        )
        stored_bms_movie_url = row_dict.get("bms_movie_url")
        bms_event_url = row_dict.get("bms_event_url")
        resolved_bms_movie_url, _ = build_bookmyshow_movie_url(
            movie_title=row_dict["title"],
            slug=row_dict.get("slug"),
            bms_slug=bms_slug,
            bms_movie_code=row_dict.get("bms_movie_code"),
            bms_movie_url=stored_bms_movie_url,
            bms_event_url=bms_event_url,
        )
        movies.append(
            MovieOut(
                id=row_dict["id"],
                tmdb_id=row_dict["tmdb_id"],
                title=row_dict["title"],
                slug=row_dict["slug"],
                language=row_dict["language"],
                duration_min=duration_min,
                long_runtime_warning=bool(
                    duration_min is not None and duration_min > 150
                ),
                release_date=row_dict["release_date"],
                poster_url=normalize_tmdb_image_url(row_dict["poster_url"]),
                bms_movie_code=row_dict.get("bms_movie_code"),
                bms_slug=bms_slug,
                bms_event_url=bms_event_url,
                bms_movie_url=resolved_bms_movie_url,
            )
        )
    await movies_cache.set(lang_key, [m.model_dump(mode="json") for m in movies])
    return movies


@app.get("/api/v1/movies/upcoming", response_model=UpcomingMoviesResponse)
async def list_upcoming_movies(
    response: Response,
    language: str | None = Query(default=None),
    regional_only: bool = Query(default=True),
    force_refresh: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
) -> UpcomingMoviesResponse:
    """Fetch India upcoming releases from TMDB `/movie/upcoming` with 1-6h in-memory TTL cache."""
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    lang_key = language.strip().lower() if language and language.strip() else "ALL"
    scope_key = "reg" if regional_only else "all"
    cache_key = f"{lang_key}:{scope_key}"
    ttl_int = int(upcoming_movies_cache.ttl_seconds)

    if not force_refresh:
        cached_payload = await upcoming_movies_cache.get(cache_key)
        if cached_payload is not None:
            cached_payload["cached"] = True
            if cached_payload.get("source") == "tmdb_live":
                cached_payload["source"] = "tmdb_memory_cache"
            return UpcomingMoviesResponse(**cached_payload)

    try:
        tmdb_result = await fetch_upcoming_movies_from_tmdb(
            language=None,
            regional_only=False,
        )
        all_records = tmdb_result["all_records"]
        await save_upcoming_movies_snapshot(db, all_records)

        filtered_requested = _filter_and_sort_upcoming(
            all_records,
            language=language,
            regional_only=regional_only,
        )
        res_payload = UpcomingMoviesResponse(
            region="IN",
            languages_included=(
                list(REGIONAL_UPCOMING_LANGUAGES) if regional_only else ["all"]
            ),
            dates_minimum=tmdb_result.get("dates_minimum"),
            dates_maximum=tmdb_result.get("dates_maximum"),
            cached=False,
            cache_ttl_seconds=ttl_int,
            source="tmdb_live",
            fetched_at=tmdb_result.get("fetched_at"),
            movies=[UpcomingMovieOut(**item) for item in filtered_requested],
        )

        # Warm memory cache for both the requested filter and unfiltered regional set
        mem_copy = res_payload.model_dump(mode="json")
        mem_copy["cached"] = True
        mem_copy["source"] = "tmdb_memory_cache"
        await upcoming_movies_cache.set(cache_key, mem_copy)

        if cache_key != "ALL:reg":
            reg_all = _filter_and_sort_upcoming(
                all_records, language=None, regional_only=True
            )
            reg_copy = UpcomingMoviesResponse(
                region="IN",
                languages_included=list(REGIONAL_UPCOMING_LANGUAGES),
                dates_minimum=tmdb_result.get("dates_minimum"),
                dates_maximum=tmdb_result.get("dates_maximum"),
                cached=True,
                cache_ttl_seconds=ttl_int,
                source="tmdb_memory_cache",
                fetched_at=tmdb_result.get("fetched_at"),
                movies=[UpcomingMovieOut(**item) for item in reg_all],
            ).model_dump(mode="json")
            await upcoming_movies_cache.set("ALL:reg", reg_copy)

        return res_payload
    except Exception as exc:
        logger.warning("TMDB upcoming fetch unavailable (%s: %s)", exc.__class__.__name__, exc)
        snapshot = await load_upcoming_movies_snapshot(
            db, language=language, regional_only=regional_only
        )
        if snapshot:
            fetched_at_val = snapshot[0].get("fetched_at")
            fetched_str = (
                fetched_at_val.isoformat()
                if hasattr(fetched_at_val, "isoformat")
                else (str(fetched_at_val) if fetched_at_val else None)
            )
            snap_resp = UpcomingMoviesResponse(
                region="IN",
                languages_included=(
                    list(REGIONAL_UPCOMING_LANGUAGES) if regional_only else ["all"]
                ),
                cached=True,
                cache_ttl_seconds=ttl_int,
                source="tmdb_db_cache",
                fetched_at=fetched_str,
                error=f"Live TMDB temporarily unreachable ({exc.__class__.__name__}); showing last cached TMDB releases.",
                movies=[UpcomingMovieOut(**item) for item in snapshot],
            )
            await upcoming_movies_cache.set(
                cache_key,
                snap_resp.model_dump(mode="json"),
                ttl_seconds=min(600.0, upcoming_movies_cache.ttl_seconds),
            )
            return snap_resp

        return UpcomingMoviesResponse(
            region="IN",
            languages_included=(
                list(REGIONAL_UPCOMING_LANGUAGES) if regional_only else ["all"]
            ),
            cached=False,
            cache_ttl_seconds=ttl_int,
            source="tmdb_unavailable",
            error=f"TMDB upcoming movies could not be reached right now ({exc.__class__.__name__}).",
            movies=[],
        )


@app.post("/api/v1/admin/sync-movies", response_model=SyncMoviesOut)
async def admin_sync_movies(
    x_sync_secret: str | None = Header(default=None, alias="x-sync-secret"),
    db: AsyncSession = Depends(get_db),
) -> SyncMoviesOut:
    """Authenticate sync secret header and trigger TMDB now-playing movie sync."""
    expected_secret = os.getenv("SYNC_SECRET")
    if not expected_secret:
        logger.error("SYNC_SECRET environment variable is not set")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Sync secret is not configured",
        )

    if not x_sync_secret or not hmac.compare_digest(
        x_sync_secret.encode("utf-8"),
        expected_secret.encode("utf-8"),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing x-sync-secret header",
        )

    try:
        summary = await sync_now_playing_movies(db)
        invalidate_movie_caches()
    except TMDBSyncError as exc:
        logger.exception("TMDB API fetch failed during movie sync")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to fetch movies from TMDB: {exc}",
        ) from exc
    except httpx.HTTPError as exc:
        logger.exception("TMDB API request failed during movie sync")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to fetch movies from TMDB: {exc.__class__.__name__}",
        ) from exc
    except DatabaseSyncError as exc:
        logger.exception("Database upsert failed during movie sync")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to save synced movies to database: {exc}",
        ) from exc
    except RuntimeError as exc:
        logger.exception("Movie sync configuration error")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(exc),
        ) from exc

    return SyncMoviesOut(status="ok", **summary)


@app.post("/api/v1/admin/movies/{movie_id}/bms-mapping")
async def update_movie_bms_mapping(
    movie_id: str,
    payload: MovieBmsMappingIn,
    x_sync_secret: str | None = Header(default=None, alias="x-sync-secret"),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Attach exact BookMyShow movie code, slug, or event deep-link for a movie."""
    expected_secret = os.getenv("SYNC_SECRET")
    if not expected_secret:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Sync secret is not configured",
        )
    if not x_sync_secret or not hmac.compare_digest(
        x_sync_secret.encode("utf-8"),
        expected_secret.encode("utf-8"),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing x-sync-secret header",
        )

    try:
        movie_uuid = UUID(movie_id.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid movie_id UUID format",
        ) from exc

    movie_row = (
        await db.execute(
            text("SELECT id, title, slug FROM movies WHERE id = :movie_id"),
            {"movie_id": movie_uuid},
        )
    ).mappings().first()
    if movie_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Movie '{movie_uuid}' not found",
        )

    clean_slug = clean_bms_movie_slug(
        movie_row["title"], movie_row["slug"], payload.bms_slug
    )
    code_clean = payload.bms_movie_code.strip() if payload.bms_movie_code else None
    event_url_clean = payload.bms_event_url.strip() if payload.bms_event_url else None
    movie_url_clean = payload.bms_movie_url.strip() if payload.bms_movie_url else None

    movie_bms_url, url_type = build_bookmyshow_movie_url(
        movie_title=movie_row["title"],
        slug=movie_row["slug"],
        bms_slug=clean_slug,
        bms_movie_code=code_clean,
        bms_movie_url=movie_url_clean,
        bms_event_url=event_url_clean,
    )

    await db.execute(
        text(
            """
            UPDATE movies
            SET bms_movie_code = :bms_movie_code,
                bms_slug = :bms_slug,
                bms_movie_url = :bms_movie_url,
                bms_event_url = :bms_event_url
            WHERE id = :movie_id
            """
        ),
        {
            "movie_id": movie_uuid,
            "bms_movie_code": code_clean,
            "bms_slug": clean_slug,
            "bms_movie_url": (
                movie_url_clean
                if is_verified_bms_movie_url(movie_url_clean)
                else (movie_bms_url if is_verified_bms_movie_url(movie_bms_url) else None)
            ),
            "bms_event_url": event_url_clean,
        },
    )
    await db.execute(
        text(
            """
            UPDATE showtimes
            SET bms_showtime_url = :bms_url
            WHERE movie_id = :movie_id
            """
        ),
        {"movie_id": movie_uuid, "bms_url": movie_bms_url},
    )

    venue_showtime_url_clean = (
        payload.bms_showtime_url.strip() if payload.bms_showtime_url else None
    )
    resolved_venue_id: UUID | None = None
    resolved_venue_code: str | None = None
    if payload.venue_id:
        try:
            v_uuid = UUID(payload.venue_id.strip())
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Invalid venue_id UUID format",
            ) from exc
        v_row = (
            await db.execute(
                text("SELECT id, bms_venue_code FROM venues WHERE id = :vid"),
                {"vid": v_uuid},
            )
        ).mappings().first()
        if v_row:
            resolved_venue_id = v_row["id"]
            resolved_venue_code = v_row.get("bms_venue_code")
    elif payload.venue_name and payload.venue_name.strip():
        v_row = (
            await db.execute(
                text(
                    """
                    SELECT id, bms_venue_code
                    FROM venues
                    WHERE city_code = 'COIMBATORE'
                      AND LOWER(name) = LOWER(:vname)
                    ORDER BY (bms_venue_code IS NULL) ASC, id ASC
                    LIMIT 1
                    """
                ),
                {"vname": payload.venue_name.strip()},
            )
        ).mappings().first()
        if v_row:
            resolved_venue_id = v_row["id"]
            resolved_venue_code = v_row.get("bms_venue_code")

    if resolved_venue_id is not None and (venue_showtime_url_clean or movie_bms_url):
        link_url = venue_showtime_url_clean or movie_bms_url
        await db.execute(
            text(
                """
                INSERT INTO movie_venue_bms_links (
                    movie_id,
                    venue_id,
                    bms_showtime_url,
                    bms_movie_code,
                    bms_venue_code,
                    updated_at
                )
                VALUES (
                    :movie_id,
                    :venue_id,
                    :bms_showtime_url,
                    :bms_movie_code,
                    :bms_venue_code,
                    now()
                )
                ON CONFLICT (movie_id, venue_id) DO UPDATE SET
                    bms_showtime_url = EXCLUDED.bms_showtime_url,
                    bms_movie_code = EXCLUDED.bms_movie_code,
                    bms_venue_code = EXCLUDED.bms_venue_code,
                    updated_at = now()
                """
            ),
            {
                "movie_id": movie_uuid,
                "venue_id": resolved_venue_id,
                "bms_showtime_url": link_url,
                "bms_movie_code": code_clean,
                "bms_venue_code": resolved_venue_code,
            },
        )
        await db.execute(
            text(
                """
                UPDATE showtimes s
                SET bms_showtime_url = :link_url
                FROM auditoriums a
                WHERE s.auditorium_id = a.id
                  AND s.movie_id = :movie_id
                  AND a.venue_id = :venue_id
                """
            ),
            {
                "link_url": link_url,
                "movie_id": movie_uuid,
                "venue_id": resolved_venue_id,
            },
        )

    await db.commit()
    invalidate_movie_caches()

    return {
        "status": "ok",
        "movie_id": str(movie_uuid),
        "bms_movie_code": code_clean,
        "bms_slug": clean_slug,
        "bms_event_url": event_url_clean,
        "bms_movie_url": movie_bms_url,
        "venue_id": str(resolved_venue_id) if resolved_venue_id else None,
        "bms_showtime_url": venue_showtime_url_clean,
        "deep_link_type": url_type,
    }
