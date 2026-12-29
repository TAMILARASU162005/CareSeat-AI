from datetime import date, datetime, timedelta
import hashlib
import hmac
import json
import os
import re
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.services.cache import (
    cinema_schedule_cache,
    cinema_screens_cache,
    cinemas_cache,
    invalidate_cinema_caches,
    movie_showtimes_cache,
)
from app.services.geometry_builder import FT_TO_M, build_auditorium_seats
from app.services.sync_movies import normalize_tmdb_image_url

PUBLIC_CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=600"
from app.services.seed_coimbatore import (
    CINEMA_META_BY_NAME,
    COIMBATORE_CINEMAS,
    DEMO_ACCESSIBILITY_NOTE,
    IST_TZ,
    assign_movies_to_theatre_screens,
    build_bookmyshow_movie_url,
    build_bookmyshow_venue_url,
    build_demo_slots_for_screen,
    clean_bms_movie_slug,
    pick_deterministic_screens_for_movie,
    seed_coimbatore_data,
)

router = APIRouter(prefix="/api/v1", tags=["cinemas"])

TOTAL_EXPECTED_SCREENS = sum(len(item["screens"]) for item in COIMBATORE_CINEMAS)


class CinemaAccessibilityOut(BaseModel):
    has_wheelchair_ramp: bool
    has_elevator: bool
    has_accessible_restroom: bool
    cc_hardware_type: str
    has_ad_headphones: bool
    is_demo_data: bool = True
    note: str


class CinemaScreenOut(BaseModel):
    id: UUID | str
    venue_id: UUID | str
    screen_number: int
    name: str
    capacity: int
    capacity_verified: bool
    screen_width_m: float
    screen_height_m: float
    screen_width_ft: float
    screen_height_ft: float
    projection_type: str
    projection_label: str
    audio_system: str
    default_format: str
    has_recliners: bool
    layout_source: Literal["exact_verified", "estimated_from_specs"]
    bms_venue_url: str


class CinemaOut(BaseModel):
    id: UUID | str
    name: str
    city: str
    area: str
    address: str
    bms_venue_code: str | None = None
    bms_venue_url: str
    formats_supported: list[str]
    projection_type: str
    screen_count: int
    accessibility: CinemaAccessibilityOut
    screens: list[CinemaScreenOut]


class CinemaScreensResponse(BaseModel):
    venue_id: UUID | str
    venue_name: str
    area: str
    address: str
    total_screens: int
    bms_venue_code: str | None = None
    bms_venue_url: str
    accessibility: CinemaAccessibilityOut
    screens: list[CinemaScreenOut]


class ShowtimeSlotOut(BaseModel):
    id: UUID | str | None = None
    auditorium_id: UUID | str
    screen_number: int
    screen_name: str
    audio_system: str
    projection_type: str
    projection_label: str
    capacity: int
    capacity_verified: bool
    screen_width_ft: float
    screen_height_ft: float
    has_recliners: bool
    layout_source: Literal["exact_verified", "estimated_from_specs"]
    start_time: str
    show_time_label: str
    format: str
    cc_enabled: bool
    ad_enabled: bool
    bms_showtime_url: str | None = None
    bms_movie_url: str | None = None
    is_demo: bool = True


class CinemaShowtimesOut(BaseModel):
    venue_id: UUID | str
    auditorium_id: UUID | str | None = None
    name: str
    area: str
    address: str
    total_screens: int
    mapped_screen_numbers: list[int]
    bms_venue_code: str | None = None
    bms_venue_url: str
    projection_type: str
    accessibility: CinemaAccessibilityOut
    screens: list[CinemaScreenOut]
    showtimes: list[ShowtimeSlotOut]


class DateOptionOut(BaseModel):
    date: str
    label: str


class MovieShowtimesResponse(BaseModel):
    movie_id: UUID | str
    movie_title: str
    bms_movie_url: str
    date: str
    available_dates: list[DateOptionOut]
    is_demo: bool = True
    cinemas: list[CinemaShowtimesOut]


class CinemaMovieSummaryOut(BaseModel):
    movie_id: UUID | str
    title: str
    slug: str
    language: str
    duration_min: int
    poster_url: str | None = None
    bms_movie_code: str | None = None
    bms_movie_url: str
    formats: list[str]
    screen_numbers: list[int]
    screen_names: list[str]
    showtime_count: int


class ScreenScheduleMovieOut(BaseModel):
    movie_id: UUID | str
    title: str
    slug: str
    language: str
    duration_min: int
    poster_url: str | None = None
    bms_movie_code: str | None = None
    bms_movie_url: str
    showtimes: list[ShowtimeSlotOut]


class ScreenScheduleOut(BaseModel):
    screen_number: int
    auditorium_id: UUID | str
    screen_name: str
    capacity: int
    capacity_verified: bool
    screen_width_ft: float
    screen_height_ft: float
    audio_system: str
    projection_type: str
    projection_label: str
    default_format: str
    has_recliners: bool
    layout_source: Literal["exact_verified", "estimated_from_specs"]
    movies: list[ScreenScheduleMovieOut]


class CinemaScheduleResponse(BaseModel):
    venue_id: UUID | str
    venue_name: str
    area: str
    address: str
    total_screens: int
    bms_venue_code: str | None = None
    bms_venue_url: str
    date: str
    available_dates: list[DateOptionOut]
    accessibility: CinemaAccessibilityOut
    movies_playing: list[CinemaMovieSummaryOut]
    screens: list[ScreenScheduleOut]


class LayoutRowIn(BaseModel):
    row_label: str = Field(..., min_length=1, max_length=6)
    seats: int | None = Field(default=None, ge=1, le=60)
    seat_count: int | None = Field(default=None, ge=1, le=60)
    cols: list[int] | None = None


class ExactLayoutUpdateIn(BaseModel):
    rows: list[LayoutRowIn] = Field(..., min_length=1, max_length=40)
    aisle_after_cols: list[int] = Field(default_factory=list)
    recliner_rows: list[str] = Field(default_factory=list)
    level_entry_row: str | None = None
    wheelchair_bays: list[str] = Field(default_factory=list)
    companion_seats: list[str] = Field(default_factory=list)
    screen_width_m: float | None = Field(default=None, gt=2.0, le=50.0)
    screen_height_m: float | None = Field(default=None, gt=1.0, le=30.0)


class ExactLayoutUpdateResponse(BaseModel):
    status: str
    auditorium_id: UUID | str
    screen: CinemaScreenOut
    row_labels: list[str]
    aisle_after_cols: list[int]
    max_cols: int
    capacity: int


def _slugify(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")


def _parse_uuid_or_422(raw_uuid: str, field_name: str) -> UUID:
    try:
        return UUID(raw_uuid.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid {field_name} UUID format",
        ) from exc


def _parse_date_or_422(raw_date: str | None) -> date:
    if raw_date is None or not raw_date.strip():
        return datetime.now(IST_TZ).date()
    try:
        return date.fromisoformat(raw_date.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid date format. Expected YYYY-MM-DD.",
        ) from exc


def _build_available_dates() -> list[DateOptionOut]:
    today_ist = datetime.now(IST_TZ).date()
    day_names = ["Today", "Tomorrow"]
    available_dates: list[DateOptionOut] = []
    for offset in range(2):
        dt = today_ist + timedelta(days=offset)
        prefix = day_names[offset] if offset < len(day_names) else dt.strftime("%a")
        available_dates.append(
            DateOptionOut(
                date=dt.isoformat(),
                label=f"{prefix} · {dt.strftime('%d %b')}",
            )
        )
    return available_dates


def _screen_meta_lookup(venue_name: str, screen_name: str) -> tuple[int | None, dict[str, Any]]:
    meta = CINEMA_META_BY_NAME.get(venue_name, {})
    for idx, scr in enumerate(meta.get("screens", []), start=1):
        if scr["name"].strip().lower() == screen_name.strip().lower():
            return idx, scr
    return None, {}


def _build_accessibility_out(row: dict[str, Any]) -> CinemaAccessibilityOut:
    return CinemaAccessibilityOut(
        has_wheelchair_ramp=bool(row.get("has_wheelchair_ramp", False)),
        has_elevator=bool(row.get("has_elevator", False)),
        has_accessible_restroom=bool(row.get("has_accessible_restroom", False)),
        cc_hardware_type=row.get("cc_hardware_type") or "none",
        has_ad_headphones=bool(row.get("has_ad_headphones", False)),
        is_demo_data=True,
        note=DEMO_ACCESSIBILITY_NOTE,
    )


def _build_screen_out(
    *,
    venue_name: str,
    aud_row: dict[str, Any],
    show_date: str | None = None,
) -> CinemaScreenOut:
    scr_name = aud_row.get("auditorium_name") or aud_row.get("name") or "Main Screen"
    seed_idx, seed_scr = _screen_meta_lookup(venue_name, scr_name)
    screen_number = int(aud_row.get("screen_number") or seed_idx or 1)
    width_m = float(
        aud_row.get("screen_width_m") or seed_scr.get("screen_width_m") or 14.5
    )
    height_m = float(
        aud_row.get("screen_height_m") or seed_scr.get("screen_height_m") or 6.2
    )
    capacity = int(aud_row.get("capacity") or seed_scr.get("capacity") or 120)
    raw_cap_verified = aud_row.get("capacity_verified")
    capacity_verified = (
        bool(raw_cap_verified)
        if raw_cap_verified is not None
        else bool(seed_scr.get("capacity_verified", False))
    )
    proj_type = (
        aud_row.get("projection_type")
        or seed_scr.get("projection_type")
        or "standard_2d"
    )
    proj_label = (
        aud_row.get("projection_label")
        or seed_scr.get("projection_label")
        or "Digital 4K"
    )
    audio_sys = (
        aud_row.get("audio_system") or seed_scr.get("audio_system") or "Dolby 7.1"
    )
    has_recliners = (
        bool(aud_row.get("has_recliners"))
        if aud_row.get("has_recliners") is not None
        else bool(seed_scr.get("has_recliners", False))
    )
    layout_source_raw = aud_row.get("layout_source") or "estimated_from_specs"
    layout_source: Literal["exact_verified", "estimated_from_specs"] = (
        "exact_verified"
        if layout_source_raw == "exact_verified"
        else "estimated_from_specs"
    )
    default_fmt = seed_scr.get("format") or (
        "DOLBY_2D" if "atmos" in audio_sys.lower() else "2D"
    )

    return CinemaScreenOut(
        id=aud_row["auditorium_id"],
        venue_id=aud_row["venue_id"],
        screen_number=screen_number,
        name=scr_name,
        capacity=capacity,
        capacity_verified=capacity_verified,
        screen_width_m=round(width_m, 2),
        screen_height_m=round(height_m, 2),
        screen_width_ft=round(width_m / FT_TO_M, 1),
        screen_height_ft=round(height_m / FT_TO_M, 1),
        projection_type=proj_type,
        projection_label=proj_label,
        audio_system=audio_sys,
        default_format=default_fmt,
        has_recliners=has_recliners,
        layout_source=layout_source,
        bms_venue_url=build_bookmyshow_venue_url(venue_name, show_date),
    )


def _sort_venue_screens(
    venue_name: str, screens: list[CinemaScreenOut]
) -> list[CinemaScreenOut]:
    seed_order = {
        scr["name"].strip().lower(): idx
        for idx, scr in enumerate(
            CINEMA_META_BY_NAME.get(venue_name, {}).get("screens", [])
        )
    }
    ordered = sorted(
        screens,
        key=lambda s: (
            s.screen_number,
            seed_order.get(s.name.strip().lower(), 999),
            s.name,
        ),
    )
    # Guarantee contiguous 1..N numbering even for custom/extra screens
    return [
        scr.model_copy(update={"screen_number": idx})
        for idx, scr in enumerate(ordered, start=1)
    ]


async def _ensure_coimbatore_venues_and_screens(
    db: AsyncSession,
) -> tuple[list[dict[str, Any]], dict[UUID, list[dict[str, Any]]]]:
    query = text(
        """
        SELECT
            v.id AS venue_id,
            v.name AS venue_name,
            v.city_code,
            v.bms_venue_code,
            v.bms_venue_url,
            v.has_wheelchair_ramp,
            v.has_elevator,
            v.has_accessible_restroom,
            v.cc_hardware_type,
            v.has_ad_headphones,
            a.id AS auditorium_id,
            a.name AS auditorium_name,
            a.screen_number,
            a.screen_width_m,
            a.screen_height_m,
            a.projection_type,
            a.projection_label,
            a.audio_system,
            a.capacity,
            a.capacity_verified,
            a.has_recliners,
            a.layout_source
        FROM venues v
        LEFT JOIN auditoriums a ON a.venue_id = v.id
        WHERE v.city_code = 'COIMBATORE'
        ORDER BY v.name ASC, a.screen_number ASC NULLS LAST, a.name ASC
        """
    )
    rows = [dict(r) for r in (await db.execute(query)).mappings().all()]

    distinct_auds = {r["auditorium_id"] for r in rows if r.get("auditorium_id")}
    missing_specs = any(
        r.get("capacity") is None or r.get("screen_number") is None for r in rows
    )
    if len(distinct_auds) < TOTAL_EXPECTED_SCREENS or missing_specs:
        await seed_coimbatore_data(db, seed_showtimes=True)
        invalidate_cinema_caches()
        rows = [dict(r) for r in (await db.execute(query)).mappings().all()]

    venues_by_name: dict[str, dict[str, Any]] = {}
    screens_by_venue_id: dict[UUID, list[dict[str, Any]]] = {}

    for row in rows:
        v_id = row["venue_id"]
        v_name = row["venue_name"]
        if v_name not in venues_by_name:
            venues_by_name[v_name] = row
        if row.get("auditorium_id") is not None:
            screens_by_venue_id.setdefault(v_id, []).append(row)

    order_map = {item["name"]: idx for idx, item in enumerate(COIMBATORE_CINEMAS)}
    ordered_venues = sorted(
        venues_by_name.values(),
        key=lambda r: (order_map.get(r["venue_name"], 999), r["venue_name"]),
    )
    return ordered_venues, screens_by_venue_id


def _build_venue_out(
    venue_row: dict[str, Any],
    aud_rows: list[dict[str, Any]],
    show_date: str | None = None,
) -> CinemaOut:
    v_name = venue_row["venue_name"]
    meta = CINEMA_META_BY_NAME.get(v_name, {})
    bms_code = venue_row.get("bms_venue_code") or meta.get("bms_venue_code")
    screens = _sort_venue_screens(
        v_name,
        [_build_screen_out(venue_name=v_name, aud_row=r, show_date=show_date) for r in aud_rows],
    )
    return CinemaOut(
        id=venue_row["venue_id"],
        name=v_name,
        city="Coimbatore",
        area=meta.get("area", "Coimbatore"),
        address=meta.get("address", "Coimbatore, Tamil Nadu"),
        bms_venue_code=bms_code,
        bms_venue_url=build_bookmyshow_venue_url(v_name, show_date),
        formats_supported=meta.get("formats_supported", ["2D"]),
        projection_type=meta.get("projection_type")
        or (screens[0].projection_type if screens else "standard_2d"),
        screen_count=len(screens),
        accessibility=_build_accessibility_out(venue_row),
        screens=screens,
    )


def _match_venue_by_lookup(
    venues: list[dict[str, Any]], lookup_raw: str
) -> dict[str, Any] | None:
    lookup = lookup_raw.strip()
    lookup_lower = lookup.lower()
    lookup_slug = _slugify(lookup)

    try:
        parsed_uuid = UUID(lookup)
    except ValueError:
        parsed_uuid = None

    for venue in venues:
        if parsed_uuid is not None and venue["venue_id"] == parsed_uuid:
            return venue
        v_name = venue["venue_name"]
        bms_code = (venue.get("bms_venue_code") or "").strip().lower()
        if (
            v_name.strip().lower() == lookup_lower
            or _slugify(v_name) == lookup_slug
            or (bms_code and bms_code == lookup_lower)
        ):
            return venue
    return None


@router.get("/cinemas", response_model=list[CinemaOut])
async def list_cinemas(
    response: Response,
    city: str = Query(default="Coimbatore"),
    db: AsyncSession = Depends(get_db),
) -> list[CinemaOut]:
    """Return Coimbatore cinemas with per-theatre real numbered screens (TTL cached)."""
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    normalized = city.strip().lower()
    if normalized not in ("coimbatore", "cbe"):
        return []

    cached = await cinemas_cache.get("coimbatore")
    if cached is not None:
        return [CinemaOut(**item) for item in cached]

    venues, screens_by_venue_id = await _ensure_coimbatore_venues_and_screens(db)
    cinemas = [
        _build_venue_out(venue, screens_by_venue_id.get(venue["venue_id"], []))
        for venue in venues
    ]
    await cinemas_cache.set(
        "coimbatore", [c.model_dump(mode="json") for c in cinemas]
    )
    return cinemas


@router.get("/cinemas/{venue_id}/screens", response_model=CinemaScreensResponse)
async def get_cinema_screens(
    venue_id: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> CinemaScreensResponse:
    """Return screens belonging ONLY to the requested Coimbatore cinema (TTL cached)."""
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    cache_key = _slugify(venue_id)
    cached = await cinema_screens_cache.get(cache_key)
    if cached is not None:
        return CinemaScreensResponse(**cached)

    venues, screens_by_venue_id = await _ensure_coimbatore_venues_and_screens(db)
    matched_venue = _match_venue_by_lookup(venues, venue_id)
    if matched_venue is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Cinema '{venue_id}' not found",
        )

    v_name = matched_venue["venue_name"]
    meta = CINEMA_META_BY_NAME.get(v_name, {})
    aud_rows = screens_by_venue_id.get(matched_venue["venue_id"], [])
    screens = _sort_venue_screens(
        v_name,
        [_build_screen_out(venue_name=v_name, aud_row=r) for r in aud_rows],
    )
    response = CinemaScreensResponse(
        venue_id=matched_venue["venue_id"],
        venue_name=v_name,
        area=meta.get("area", "Coimbatore"),
        address=meta.get("address", "Coimbatore, Tamil Nadu"),
        total_screens=len(screens),
        bms_venue_code=matched_venue.get("bms_venue_code") or meta.get("bms_venue_code"),
        bms_venue_url=build_bookmyshow_venue_url(v_name),
        accessibility=_build_accessibility_out(matched_venue),
        screens=screens,
    )
    await cinema_screens_cache.set(cache_key, response.model_dump(mode="json"))
    await cinema_screens_cache.set(
        str(matched_venue["venue_id"]), response.model_dump(mode="json")
    )
    return response


@router.get("/cinemas/{venue_id}/schedule", response_model=CinemaScheduleResponse)
async def get_cinema_schedule(
    venue_id: str,
    response: Response,
    date_param: str | None = Query(default=None, alias="date"),
    db: AsyncSession = Depends(get_db),
) -> CinemaScheduleResponse:
    """Return full Screen 1..N schedule & movie-to-screen mapping for one Coimbatore theatre."""
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    target_date = _parse_date_or_422(date_param)
    target_date_str = target_date.isoformat()
    cache_key = f"{_slugify(venue_id)}:{target_date_str}"

    cached = await cinema_schedule_cache.get(cache_key)
    if cached is not None:
        return CinemaScheduleResponse(**cached)

    venues, screens_by_venue_id = await _ensure_coimbatore_venues_and_screens(db)
    matched_venue = _match_venue_by_lookup(venues, venue_id)
    if matched_venue is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Cinema '{venue_id}' not found",
        )

    v_id = matched_venue["venue_id"]
    v_name = matched_venue["venue_name"]
    meta = CINEMA_META_BY_NAME.get(v_name, {})
    screens = _sort_venue_screens(
        v_name,
        [
            _build_screen_out(venue_name=v_name, aud_row=r, show_date=target_date_str)
            for r in screens_by_venue_id.get(v_id, [])
        ],
    )
    screen_by_id = {str(s.id): s for s in screens}

    # Fetch explicit showtimes for this cinema on target_date (minimal column projection)
    db_rows = (
        await db.execute(
            text(
                """
                SELECT
                    s.id AS showtime_id,
                    s.auditorium_id,
                    s.start_time,
                    s.format,
                    s.cc_enabled,
                    s.ad_enabled,
                    s.bms_showtime_url,
                    m.id AS movie_id,
                    m.title,
                    m.slug,
                    m.bms_slug,
                    m.language,
                    m.duration_min,
                    m.poster_url,
                    m.bms_movie_code,
                    m.bms_event_url
                FROM showtimes s
                JOIN auditoriums a ON a.id = s.auditorium_id
                JOIN movies m ON m.id = s.movie_id
                WHERE a.venue_id = :venue_id
                  AND s.is_active = TRUE
                  AND m.is_active = TRUE
                  AND (s.start_time AT TIME ZONE 'Asia/Kolkata')::date = :target_date
                ORDER BY a.screen_number ASC NULLS LAST, s.start_time ASC
                """
            ),
            {"venue_id": v_id, "target_date": target_date},
        )
    ).mappings().all()

    # Map screen_id -> movie_id -> (movie_meta, slots)
    by_screen_movies: dict[str, dict[str, dict[str, Any]]] = {
        str(scr.id): {} for scr in screens
    }

    if db_rows:
        for row in db_rows:
            aud_id_str = str(row["auditorium_id"])
            scr = screen_by_id.get(aud_id_str)
            if scr is None:
                continue
            m_id_str = str(row["movie_id"])
            bms_movie_url, _ = build_bookmyshow_movie_url(
                movie_title=row["title"],
                slug=row["slug"],
                bms_slug=row["bms_slug"],
                bms_movie_code=row["bms_movie_code"],
                bms_event_url=row["bms_event_url"],
                bms_showtime_url=row["bms_showtime_url"],
                show_date=target_date_str,
                venue_name=v_name,
            )
            movie_bucket = by_screen_movies[aud_id_str].setdefault(
                m_id_str,
                {
                    "movie_id": row["movie_id"],
                    "title": row["title"],
                    "slug": row["slug"],
                    "language": row["language"],
                    "duration_min": int(row["duration_min"]),
                    "poster_url": normalize_tmdb_image_url(row["poster_url"]),
                    "bms_movie_code": row["bms_movie_code"],
                    "bms_movie_url": bms_movie_url,
                    "showtimes": [],
                },
            )
            local_dt = row["start_time"].astimezone(IST_TZ)
            movie_bucket["showtimes"].append(
                ShowtimeSlotOut(
                    id=row["showtime_id"],
                    auditorium_id=scr.id,
                    screen_number=scr.screen_number,
                    screen_name=scr.name,
                    audio_system=scr.audio_system,
                    projection_type=scr.projection_type,
                    projection_label=scr.projection_label,
                    capacity=scr.capacity,
                    capacity_verified=scr.capacity_verified,
                    screen_width_ft=scr.screen_width_ft,
                    screen_height_ft=scr.screen_height_ft,
                    has_recliners=scr.has_recliners,
                    layout_source=scr.layout_source,
                    start_time=local_dt.isoformat(),
                    show_time_label=local_dt.strftime("%I:%M %p").lstrip("0"),
                    format=row["format"],
                    cc_enabled=bool(row["cc_enabled"]),
                    ad_enabled=bool(row["ad_enabled"]),
                    bms_showtime_url=bms_movie_url,
                    bms_movie_url=bms_movie_url,
                    is_demo=True,
                )
            )
    else:
        # Fallback if selected future date wasn't seeded yet: map active movies to screens
        active_movies = [
            dict(r)
            for r in (
                await db.execute(
                    text(
                        """
                        SELECT id, title, slug, bms_slug, language, duration_min, poster_url, bms_movie_code, bms_event_url
                        FROM movies
                        WHERE is_active = TRUE
                        ORDER BY release_date DESC NULLS LAST, title ASC
                        LIMIT 10
                        """
                    )
                )
            )
            .mappings()
            .all()
        ]
        screen_dicts = [
            {"name": scr.name, "format": scr.default_format, "screen_number": scr.screen_number}
            for scr in screens
        ]
        screen_movie_map = assign_movies_to_theatre_screens(
            movies=active_movies,
            venue_name=v_name,
            screens=screen_dicts,
        )
        for s_idx, scr in enumerate(screens):
            aud_id_str = str(scr.id)
            for movie in screen_movie_map.get(s_idx, []):
                m_id_str = str(movie["id"])
                bms_movie_url, _ = build_bookmyshow_movie_url(
                    movie_title=movie["title"],
                    slug=movie["slug"],
                    bms_slug=movie.get("bms_slug"),
                    bms_movie_code=movie.get("bms_movie_code"),
                    bms_event_url=movie.get("bms_event_url"),
                    show_date=target_date_str,
                    venue_name=v_name,
                )
                slots = [
                    ShowtimeSlotOut(
                        id=None,
                        auditorium_id=scr.id,
                        screen_number=scr.screen_number,
                        screen_name=scr.name,
                        audio_system=scr.audio_system,
                        projection_type=scr.projection_type,
                        projection_label=scr.projection_label,
                        capacity=scr.capacity,
                        capacity_verified=scr.capacity_verified,
                        screen_width_ft=scr.screen_width_ft,
                        screen_height_ft=scr.screen_height_ft,
                        has_recliners=scr.has_recliners,
                        layout_source=scr.layout_source,
                        start_time=slot["start_time"].isoformat(),
                        show_time_label=slot["show_time_label"],
                        format=slot["format"],
                        cc_enabled=slot["cc_enabled"],
                        ad_enabled=slot["ad_enabled"],
                        bms_showtime_url=bms_movie_url,
                        bms_movie_url=bms_movie_url,
                        is_demo=True,
                    )
                    for slot in build_demo_slots_for_screen(
                        movie_id=movie["id"],
                        venue_name=v_name,
                        screen={"name": scr.name, "format": scr.default_format},
                        target_date=target_date,
                    )
                ]
                by_screen_movies[aud_id_str][m_id_str] = {
                    "movie_id": movie["id"],
                    "title": movie["title"],
                    "slug": movie["slug"],
                    "language": movie["language"],
                    "duration_min": int(movie["duration_min"]),
                    "poster_url": normalize_tmdb_image_url(movie["poster_url"]),
                    "bms_movie_code": movie.get("bms_movie_code"),
                    "bms_movie_url": bms_movie_url,
                    "showtimes": slots,
                }

    screen_schedules: list[ScreenScheduleOut] = []
    movies_summary_map: dict[str, dict[str, Any]] = {}

    for scr in screens:
        movie_buckets = list(by_screen_movies[str(scr.id)].values())
        screen_movies_out: list[ScreenScheduleMovieOut] = []
        for mb in movie_buckets:
            m_id_str = str(mb["movie_id"])
            screen_movies_out.append(ScreenScheduleMovieOut(**mb))

            summary = movies_summary_map.setdefault(
                m_id_str,
                {
                    "movie_id": mb["movie_id"],
                    "title": mb["title"],
                    "slug": mb["slug"],
                    "language": mb["language"],
                    "duration_min": mb["duration_min"],
                    "poster_url": mb["poster_url"],
                    "bms_movie_code": mb["bms_movie_code"],
                    "bms_movie_url": mb["bms_movie_url"],
                    "formats": set(),
                    "screen_numbers": [],
                    "screen_names": [],
                    "showtime_count": 0,
                },
            )
            if scr.screen_number not in summary["screen_numbers"]:
                summary["screen_numbers"].append(scr.screen_number)
                summary["screen_names"].append(scr.name)
            for slot in mb["showtimes"]:
                summary["formats"].add(slot.format)
            summary["showtime_count"] += len(mb["showtimes"])

        screen_schedules.append(
            ScreenScheduleOut(
                screen_number=scr.screen_number,
                auditorium_id=scr.id,
                screen_name=scr.name,
                capacity=scr.capacity,
                capacity_verified=scr.capacity_verified,
                screen_width_ft=scr.screen_width_ft,
                screen_height_ft=scr.screen_height_ft,
                audio_system=scr.audio_system,
                projection_type=scr.projection_type,
                projection_label=scr.projection_label,
                default_format=scr.default_format,
                has_recliners=scr.has_recliners,
                layout_source=scr.layout_source,
                movies=screen_movies_out,
            )
        )

    movies_playing = [
        CinemaMovieSummaryOut(
            movie_id=item["movie_id"],
            title=item["title"],
            slug=item["slug"],
            language=item["language"],
            duration_min=item["duration_min"],
            poster_url=item["poster_url"],
            bms_movie_code=item["bms_movie_code"],
            bms_movie_url=item["bms_movie_url"],
            formats=sorted(item["formats"]),
            screen_numbers=sorted(item["screen_numbers"]),
            screen_names=item["screen_names"],
            showtime_count=item["showtime_count"],
        )
        for item in sorted(
            movies_summary_map.values(),
            key=lambda m: (-m["showtime_count"], m["title"]),
        )
    ]

    response = CinemaScheduleResponse(
        venue_id=v_id,
        venue_name=v_name,
        area=meta.get("area", "Coimbatore"),
        address=meta.get("address", "Coimbatore, Tamil Nadu"),
        total_screens=len(screens),
        bms_venue_code=matched_venue.get("bms_venue_code") or meta.get("bms_venue_code"),
        bms_venue_url=build_bookmyshow_venue_url(v_name, target_date_str),
        date=target_date_str,
        available_dates=_build_available_dates(),
        accessibility=_build_accessibility_out(matched_venue),
        movies_playing=movies_playing,
        screens=screen_schedules,
    )
    await cinema_schedule_cache.set(cache_key, response.model_dump(mode="json"))
    await cinema_schedule_cache.set(
        f"{v_id}:{target_date_str}", response.model_dump(mode="json")
    )
    return response


@router.get("/movies/{movie_id}/showtimes", response_model=MovieShowtimesResponse)
async def get_movie_showtimes(
    movie_id: str,
    response: Response,
    date_param: str | None = Query(default=None, alias="date"),
    db: AsyncSession = Depends(get_db),
) -> MovieShowtimesResponse:
    """Return exact mapped screen showtimes and BookMyShow deep links per cinema (TTL cached)."""
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    movie_uuid = _parse_uuid_or_422(movie_id, "movie_id")
    target_date = _parse_date_or_422(date_param)
    target_date_str = target_date.isoformat()
    cache_key = f"{movie_uuid}:{target_date_str}"

    cached = await movie_showtimes_cache.get(cache_key)
    if cached is not None:
        return MovieShowtimesResponse(**cached)

    movie_row = (
        await db.execute(
            text(
                """
                SELECT id, title, slug, bms_slug, bms_movie_code, bms_movie_url, bms_event_url
                FROM movies
                WHERE id = :movie_id
                """
            ),
            {"movie_id": movie_uuid},
        )
    ).mappings().first()
    if movie_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Movie '{movie_uuid}' not found",
        )

    bms_movie_url, _ = build_bookmyshow_movie_url(
        movie_title=movie_row["title"],
        slug=movie_row["slug"],
        bms_slug=movie_row["bms_slug"],
        bms_movie_code=movie_row["bms_movie_code"],
        bms_movie_url=movie_row["bms_movie_url"],
        bms_event_url=movie_row["bms_event_url"],
        show_date=target_date_str,
    )

    venues, screens_by_venue_id = await _ensure_coimbatore_venues_and_screens(db)

    venue_link_by_id: dict[UUID, str] = {}
    try:
        mv_rows = (
            await db.execute(
                text(
                    """
                    SELECT venue_id, bms_showtime_url
                    FROM movie_venue_bms_links
                    WHERE movie_id = :movie_id
                    """
                ),
                {"movie_id": movie_uuid},
            )
        ).mappings().all()
        venue_link_by_id = {
            r["venue_id"]: str(r["bms_showtime_url"])
            for r in mv_rows
            if r.get("bms_showtime_url")
        }
    except Exception:
        venue_link_by_id = {}

    db_showtimes = (
        await db.execute(
            text(
                """
                SELECT
                    s.id,
                    s.auditorium_id,
                    s.start_time,
                    s.format,
                    s.cc_enabled,
                    s.ad_enabled,
                    s.bms_showtime_url,
                    a.venue_id,
                    a.name AS auditorium_name,
                    a.screen_number,
                    a.screen_width_m,
                    a.screen_height_m,
                    a.projection_type,
                    a.projection_label,
                    a.audio_system,
                    a.capacity,
                    a.capacity_verified,
                    a.has_recliners,
                    a.layout_source
                FROM showtimes s
                JOIN auditoriums a ON a.id = s.auditorium_id
                JOIN venues v ON v.id = a.venue_id
                WHERE s.movie_id = :movie_id
                  AND s.is_active = TRUE
                  AND v.city_code = 'COIMBATORE'
                  AND (s.start_time AT TIME ZONE 'Asia/Kolkata')::date = :target_date
                ORDER BY a.screen_number ASC NULLS LAST, s.start_time ASC, a.name ASC
                """
            ),
            {"movie_id": movie_uuid, "target_date": target_date},
        )
    ).mappings().all()

    showtimes_by_venue: dict[UUID, list[ShowtimeSlotOut]] = {}
    venue_by_id = {v["venue_id"]: v for v in venues}
    for row in db_showtimes:
        row_dict = dict(row)
        v_id = row_dict["venue_id"]
        v_info = venue_by_id.get(v_id, {})
        v_name = v_info.get("venue_name", "")
        v_bms_url = v_info.get("bms_venue_url")
        scr_out = _build_screen_out(
            venue_name=v_name, aud_row=row_dict, show_date=target_date_str
        )
        local_dt = row_dict["start_time"].astimezone(IST_TZ)
        slot_bms_url, _ = build_bookmyshow_movie_url(
            movie_title=movie_row["title"],
            slug=movie_row["slug"],
            bms_slug=movie_row["bms_slug"],
            bms_movie_code=movie_row["bms_movie_code"],
            bms_movie_url=movie_row["bms_movie_url"],
            bms_event_url=movie_row["bms_event_url"],
            bms_showtime_url=venue_link_by_id.get(v_id) or row_dict.get("bms_showtime_url"),
            show_date=target_date_str,
            venue_name=v_name,
            venue_bms_url=v_bms_url,
        )
        showtimes_by_venue.setdefault(v_id, []).append(
            ShowtimeSlotOut(
                id=row_dict["id"],
                auditorium_id=scr_out.id,
                screen_number=scr_out.screen_number,
                screen_name=scr_out.name,
                audio_system=scr_out.audio_system,
                projection_type=scr_out.projection_type,
                projection_label=scr_out.projection_label,
                capacity=scr_out.capacity,
                capacity_verified=scr_out.capacity_verified,
                screen_width_ft=scr_out.screen_width_ft,
                screen_height_ft=scr_out.screen_height_ft,
                has_recliners=scr_out.has_recliners,
                layout_source=scr_out.layout_source,
                start_time=local_dt.isoformat(),
                show_time_label=local_dt.strftime("%I:%M %p").lstrip("0"),
                format=row_dict["format"],
                cc_enabled=bool(row_dict["cc_enabled"]),
                ad_enabled=bool(row_dict["ad_enabled"]),
                bms_showtime_url=slot_bms_url,
                bms_movie_url=bms_movie_url,
                is_demo=True,
            )
        )

    # If the movie already has seeded showtimes in DB, return ONLY venues
    # where it is actually scheduled; otherwise deterministically pick running venues.
    has_db_schedule = len(showtimes_by_venue) > 0
    fallback_running_venue_ids: set[UUID] = set()
    if not has_db_schedule:
        for idx, venue in enumerate(venues):
            digest = hashlib.sha256(
                f"{movie_uuid}:{venue['venue_name']}".encode("utf-8")
            ).digest()
            if idx < 4 or digest[0] % 2 == 0:
                fallback_running_venue_ids.add(venue["venue_id"])

    cinemas_out: list[CinemaShowtimesOut] = []
    for venue in venues:
        v_id = venue["venue_id"]
        v_name = venue["venue_name"]
        aud_rows = screens_by_venue_id.get(v_id, [])
        cinema_info = _build_venue_out(venue, aud_rows, show_date=target_date_str)
        slots = showtimes_by_venue.get(v_id)

        if has_db_schedule and not slots:
            continue

        if not slots:
            if v_id not in fallback_running_venue_ids:
                continue
            screen_lookup = {str(s.id): s for s in cinema_info.screens}
            picked_dicts = pick_deterministic_screens_for_movie(
                movie_id=movie_uuid,
                venue_name=v_name,
                screens=[
                    {
                        "id": str(s.id),
                        "name": s.name,
                        "format": s.default_format,
                        "screen_number": s.screen_number,
                    }
                    for s in cinema_info.screens
                ],
            )
            slots = []
            fallback_slot_url, _ = build_bookmyshow_movie_url(
                movie_title=movie_row["title"],
                slug=movie_row["slug"],
                bms_slug=movie_row["bms_slug"],
                bms_movie_code=movie_row["bms_movie_code"],
                bms_movie_url=movie_row["bms_movie_url"],
                bms_event_url=movie_row["bms_event_url"],
                bms_showtime_url=venue_link_by_id.get(v_id),
                show_date=target_date_str,
                venue_name=v_name,
                venue_bms_url=venue.get("bms_venue_url"),
            )
            for p_scr in picked_dicts:
                scr = screen_lookup[p_scr["id"]]
                for slot in build_demo_slots_for_screen(
                    movie_id=movie_uuid,
                    venue_name=v_name,
                    screen={"name": scr.name, "format": scr.default_format},
                    target_date=target_date,
                ):
                    slots.append(
                        ShowtimeSlotOut(
                            id=None,
                            auditorium_id=scr.id,
                            screen_number=scr.screen_number,
                            screen_name=scr.name,
                            audio_system=scr.audio_system,
                            projection_type=scr.projection_type,
                            projection_label=scr.projection_label,
                            capacity=scr.capacity,
                            capacity_verified=scr.capacity_verified,
                            screen_width_ft=scr.screen_width_ft,
                            screen_height_ft=scr.screen_height_ft,
                            has_recliners=scr.has_recliners,
                            layout_source=scr.layout_source,
                            start_time=slot["start_time"].isoformat(),
                            show_time_label=slot["show_time_label"],
                            format=slot["format"],
                            cc_enabled=slot["cc_enabled"],
                            ad_enabled=slot["ad_enabled"],
                            bms_showtime_url=fallback_slot_url,
                            bms_movie_url=bms_movie_url,
                            is_demo=True,
                        )
                    )
            slots.sort(key=lambda s: (s.screen_number, s.start_time))

        mapped_screen_numbers = sorted({s.screen_number for s in slots})
        first_mapped_aud = slots[0].auditorium_id if slots else (
            cinema_info.screens[0].id if cinema_info.screens else None
        )
        cinemas_out.append(
            CinemaShowtimesOut(
                venue_id=cinema_info.id,
                auditorium_id=first_mapped_aud,
                name=cinema_info.name,
                area=cinema_info.area,
                address=cinema_info.address,
                total_screens=len(cinema_info.screens),
                mapped_screen_numbers=mapped_screen_numbers,
                bms_venue_code=cinema_info.bms_venue_code,
                bms_venue_url=cinema_info.bms_venue_url,
                projection_type=cinema_info.projection_type,
                accessibility=cinema_info.accessibility,
                screens=cinema_info.screens,
                showtimes=slots,
            )
        )

    response = MovieShowtimesResponse(
        movie_id=movie_row["id"],
        movie_title=movie_row["title"],
        bms_movie_url=bms_movie_url,
        date=target_date_str,
        available_dates=_build_available_dates(),
        is_demo=True,
        cinemas=cinemas_out,
    )
    await movie_showtimes_cache.set(cache_key, response.model_dump(mode="json"))
    return response


@router.post(
    "/admin/auditoriums/{auditorium_id}/layout",
    response_model=ExactLayoutUpdateResponse,
)
async def update_auditorium_exact_layout(
    auditorium_id: str,
    payload: ExactLayoutUpdateIn,
    x_sync_secret: str | None = Header(default=None, alias="x-sync-secret"),
    db: AsyncSession = Depends(get_db),
) -> ExactLayoutUpdateResponse:
    """Validate and store an exact row-by-row layout JSON in Supabase for an auditorium."""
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

    aud_uuid = _parse_uuid_or_422(auditorium_id, "auditorium_id")

    aud_row = (
        await db.execute(
            text(
                """
                SELECT
                    a.id,
                    a.venue_id,
                    a.name,
                    a.screen_number,
                    a.screen_width_m,
                    a.screen_height_m,
                    a.screen_bottom_elev_m,
                    a.row_a_dist_m,
                    a.row_pitch_m,
                    a.riser_height_m,
                    a.seat_width_m,
                    a.total_rows,
                    a.seats_per_row,
                    a.level_entry_row_label,
                    a.projection_type,
                    a.projection_label,
                    a.audio_system,
                    a.capacity,
                    a.capacity_verified,
                    a.has_recliners,
                    a.layout_source,
                    a.layout_json,
                    v.name AS venue_name
                FROM auditoriums a
                JOIN venues v ON v.id = a.venue_id
                WHERE a.id = :aud_id
                """
            ),
            {"aud_id": aud_uuid},
        )
    ).mappings().first()

    if aud_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Auditorium '{aud_uuid}' not found",
        )

    normalized_rows: list[dict[str, Any]] = []
    seen_labels: set[str] = set()
    max_cols = 0
    total_capacity = 0

    for row_in in payload.rows:
        row_label = row_in.row_label.strip().upper()
        if not row_label or row_label in seen_labels:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Duplicate or empty row_label '{row_label}'",
            )
        seen_labels.add(row_label)

        if row_in.cols is not None:
            cols = sorted({int(c) for c in row_in.cols if int(c) > 0})
            if not cols:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=f"Row '{row_label}' cols must contain positive column numbers",
                )
        else:
            count = row_in.seats or row_in.seat_count or 12
            cols = list(range(1, count + 1))

        max_cols = max(max_cols, max(cols))
        total_capacity += len(cols)
        normalized_rows.append(
            {
                "row_label": row_label,
                "cols": cols,
                "seats": len(cols),
            }
        )

    aisle_after_cols = sorted(
        {int(c) for c in payload.aisle_after_cols if 1 <= int(c) < max_cols}
    )
    recliner_rows = sorted(
        {r.strip().upper() for r in payload.recliner_rows if r.strip().upper() in seen_labels}
    )
    level_entry_row = (
        payload.level_entry_row.strip().upper()
        if payload.level_entry_row and payload.level_entry_row.strip().upper() in seen_labels
        else normalized_rows[min(len(normalized_rows) - 1, int(round(len(normalized_rows) * 0.65)))]["row_label"]
    )

    layout_doc = {
        "rows": normalized_rows,
        "aisle_after_cols": aisle_after_cols,
        "recliner_rows": recliner_rows,
        "level_entry_row": level_entry_row,
        "wheelchair_bays": [s.strip().upper() for s in payload.wheelchair_bays if s.strip()],
        "companion_seats": [s.strip().upper() for s in payload.companion_seats if s.strip()],
    }

    updated_cfg = dict(aud_row)
    updated_cfg["layout_json"] = layout_doc
    updated_cfg["capacity"] = total_capacity
    updated_cfg["capacity_verified"] = True
    updated_cfg["layout_source"] = "exact_verified"
    if payload.screen_width_m is not None:
        updated_cfg["screen_width_m"] = payload.screen_width_m
    if payload.screen_height_m is not None:
        updated_cfg["screen_height_m"] = payload.screen_height_m
    if recliner_rows:
        updated_cfg["has_recliners"] = True

    _, grid_meta = build_auditorium_seats(updated_cfg)

    await db.execute(
        text(
            """
            UPDATE auditoriums
            SET
                capacity = :capacity,
                capacity_verified = TRUE,
                total_rows = :total_rows,
                seats_per_row = :seats_per_row,
                level_entry_row_label = :level_entry_row,
                has_recliners = :has_recliners,
                screen_width_m = :screen_width_m,
                screen_height_m = :screen_height_m,
                layout_source = 'exact_verified',
                layout_json = CAST(:layout_json AS jsonb)
            WHERE id = :aud_id
            """
        ),
        {
            "aud_id": aud_uuid,
            "capacity": grid_meta.capacity,
            "total_rows": len(normalized_rows),
            "seats_per_row": grid_meta.max_cols,
            "level_entry_row": level_entry_row,
            "has_recliners": bool(updated_cfg.get("has_recliners", False)),
            "screen_width_m": float(updated_cfg["screen_width_m"]),
            "screen_height_m": float(updated_cfg["screen_height_m"]),
            "layout_json": json.dumps(layout_doc),
        },
    )
    await db.commit()
    invalidate_cinema_caches()

    refreshed_row = {
        "auditorium_id": aud_uuid,
        "venue_id": aud_row["venue_id"],
        "auditorium_name": aud_row["name"],
        "screen_number": aud_row.get("screen_number"),
        "screen_width_m": updated_cfg["screen_width_m"],
        "screen_height_m": updated_cfg["screen_height_m"],
        "projection_type": aud_row["projection_type"],
        "projection_label": aud_row.get("projection_label"),
        "audio_system": aud_row.get("audio_system"),
        "capacity": grid_meta.capacity,
        "capacity_verified": True,
        "has_recliners": bool(updated_cfg.get("has_recliners", False)),
        "layout_source": "exact_verified",
    }
    screen_out = _build_screen_out(
        venue_name=aud_row["venue_name"],
        aud_row=refreshed_row,
    )

    return ExactLayoutUpdateResponse(
        status="ok",
        auditorium_id=aud_uuid,
        screen=screen_out,
        row_labels=grid_meta.row_labels,
        aisle_after_cols=grid_meta.aisle_after_cols,
        max_cols=grid_meta.max_cols,
        capacity=grid_meta.capacity,
    )
