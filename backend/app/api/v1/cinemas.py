from datetime import date, datetime, timedelta
import hmac
import json
import os
import re
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.services.geometry_builder import FT_TO_M, build_auditorium_seats
from app.services.seed_coimbatore import (
    CINEMA_META_BY_NAME,
    COIMBATORE_CINEMAS,
    DEMO_ACCESSIBILITY_NOTE,
    IST_TZ,
    build_bookmyshow_venue_url,
    build_demo_slots_for_screen,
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
    bms_venue_code: str | None = None
    bms_venue_url: str
    accessibility: CinemaAccessibilityOut
    screens: list[CinemaScreenOut]


class ShowtimeSlotOut(BaseModel):
    id: UUID | str | None = None
    auditorium_id: UUID | str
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
    is_demo: bool = True


class CinemaShowtimesOut(BaseModel):
    venue_id: UUID | str
    auditorium_id: UUID | str | None = None
    name: str
    area: str
    address: str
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
    date: str
    available_dates: list[DateOptionOut]
    is_demo: bool = True
    cinemas: list[CinemaShowtimesOut]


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


def _screen_meta_lookup(venue_name: str, screen_name: str) -> dict[str, Any]:
    meta = CINEMA_META_BY_NAME.get(venue_name, {})
    for scr in meta.get("screens", []):
        if scr["name"].strip().lower() == screen_name.strip().lower():
            return scr
    return {}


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
    seed_scr = _screen_meta_lookup(venue_name, scr_name)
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
    return sorted(
        screens,
        key=lambda s: (seed_order.get(s.name.strip().lower(), 999), s.name),
    )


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
            v.has_wheelchair_ramp,
            v.has_elevator,
            v.has_accessible_restroom,
            v.cc_hardware_type,
            v.has_ad_headphones,
            v.data_source,
            a.id AS auditorium_id,
            a.name AS auditorium_name,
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
        ORDER BY v.name ASC, a.name ASC
        """
    )
    rows = [dict(r) for r in (await db.execute(query)).mappings().all()]

    distinct_auds = {r["auditorium_id"] for r in rows if r.get("auditorium_id")}
    missing_specs = any(r.get("capacity") is None for r in rows)
    if len(distinct_auds) < TOTAL_EXPECTED_SCREENS or missing_specs:
        await seed_coimbatore_data(db, seed_showtimes=False)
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


@router.get("/cinemas", response_model=list[CinemaOut])
async def list_cinemas(
    city: str = Query(default="Coimbatore"),
    db: AsyncSession = Depends(get_db),
) -> list[CinemaOut]:
    """Return Coimbatore cinemas with per-theatre real screens and verified BookMyShow URLs."""
    normalized = city.strip().lower()
    if normalized not in ("coimbatore", "cbe"):
        return []

    venues, screens_by_venue_id = await _ensure_coimbatore_venues_and_screens(db)
    return [
        _build_venue_out(venue, screens_by_venue_id.get(venue["venue_id"], []))
        for venue in venues
    ]


@router.get("/cinemas/{venue_id}/screens", response_model=CinemaScreensResponse)
async def get_cinema_screens(
    venue_id: str,
    db: AsyncSession = Depends(get_db),
) -> CinemaScreensResponse:
    """Return screens belonging ONLY to the requested Coimbatore cinema (by UUID, code, or slug)."""
    venues, screens_by_venue_id = await _ensure_coimbatore_venues_and_screens(db)
    lookup = venue_id.strip()
    lookup_lower = lookup.lower()
    lookup_slug = _slugify(lookup)

    matched_venue: dict[str, Any] | None = None
    try:
        parsed_uuid = UUID(lookup)
    except ValueError:
        parsed_uuid = None

    for venue in venues:
        if parsed_uuid is not None and venue["venue_id"] == parsed_uuid:
            matched_venue = venue
            break
        v_name = venue["venue_name"]
        bms_code = (venue.get("bms_venue_code") or "").strip().lower()
        if (
            v_name.strip().lower() == lookup_lower
            or _slugify(v_name) == lookup_slug
            or (bms_code and bms_code == lookup_lower)
        ):
            matched_venue = venue
            break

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
    return CinemaScreensResponse(
        venue_id=matched_venue["venue_id"],
        venue_name=v_name,
        area=meta.get("area", "Coimbatore"),
        address=meta.get("address", "Coimbatore, Tamil Nadu"),
        bms_venue_code=matched_venue.get("bms_venue_code") or meta.get("bms_venue_code"),
        bms_venue_url=build_bookmyshow_venue_url(v_name),
        accessibility=_build_accessibility_out(matched_venue),
        screens=screens,
    )


@router.get("/movies/{movie_id}/showtimes", response_model=MovieShowtimesResponse)
async def get_movie_showtimes(
    movie_id: str,
    date_param: str | None = Query(default=None, alias="date"),
    db: AsyncSession = Depends(get_db),
) -> MovieShowtimesResponse:
    """Return screen-specific showtimes (no pricing) grouped by Coimbatore cinema."""
    movie_uuid = _parse_uuid_or_422(movie_id, "movie_id")
    target_date = _parse_date_or_422(date_param)
    target_date_str = target_date.isoformat()

    movie_row = (
        await db.execute(
            text("SELECT id, title FROM movies WHERE id = :movie_id"),
            {"movie_id": movie_uuid},
        )
    ).mappings().first()
    if movie_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Movie '{movie_uuid}' not found",
        )

    venues, screens_by_venue_id = await _ensure_coimbatore_venues_and_screens(db)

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
                    a.venue_id,
                    a.name AS auditorium_name,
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
                ORDER BY s.start_time ASC, a.name ASC
                """
            ),
            {"movie_id": movie_uuid, "target_date": target_date},
        )
    ).mappings().all()

    showtimes_by_venue: dict[UUID, list[ShowtimeSlotOut]] = {}
    venue_name_by_id = {v["venue_id"]: v["venue_name"] for v in venues}
    for row in db_showtimes:
        row_dict = dict(row)
        v_id = row_dict["venue_id"]
        v_name = venue_name_by_id.get(v_id, "")
        scr_out = _build_screen_out(
            venue_name=v_name, aud_row=row_dict, show_date=target_date_str
        )
        local_dt = row_dict["start_time"].astimezone(IST_TZ)
        showtimes_by_venue.setdefault(v_id, []).append(
            ShowtimeSlotOut(
                id=row_dict["id"],
                auditorium_id=scr_out.id,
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
                is_demo=True,
            )
        )

    cinemas_out: list[CinemaShowtimesOut] = []
    for venue in venues:
        v_id = venue["venue_id"]
        v_name = venue["venue_name"]
        aud_rows = screens_by_venue_id.get(v_id, [])
        cinema_info = _build_venue_out(venue, aud_rows, show_date=target_date_str)
        slots = showtimes_by_venue.get(v_id)

        if not slots:
            slots = []
            for scr in cinema_info.screens:
                screen_dict = {
                    "name": scr.name,
                    "format": scr.default_format,
                }
                for slot in build_demo_slots_for_screen(
                    movie_id=movie_uuid,
                    venue_name=v_name,
                    screen=screen_dict,
                    target_date=target_date,
                ):
                    slots.append(
                        ShowtimeSlotOut(
                            id=None,
                            auditorium_id=scr.id,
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
                            is_demo=True,
                        )
                    )
            slots.sort(key=lambda s: (s.start_time, s.screen_name))

        cinemas_out.append(
            CinemaShowtimesOut(
                venue_id=cinema_info.id,
                auditorium_id=cinema_info.screens[0].id if cinema_info.screens else None,
                name=cinema_info.name,
                area=cinema_info.area,
                address=cinema_info.address,
                bms_venue_code=cinema_info.bms_venue_code,
                bms_venue_url=cinema_info.bms_venue_url,
                projection_type=cinema_info.projection_type,
                accessibility=cinema_info.accessibility,
                screens=cinema_info.screens,
                showtimes=slots,
            )
        )

    today_ist = datetime.now(IST_TZ).date()
    day_names = ["Today", "Tomorrow"]
    available_dates: list[DateOptionOut] = []
    for offset in range(3):
        dt = today_ist + timedelta(days=offset)
        prefix = day_names[offset] if offset < len(day_names) else dt.strftime("%a")
        available_dates.append(
            DateOptionOut(
                date=dt.isoformat(),
                label=f"{prefix} · {dt.strftime('%d %b')}",
            )
        )

    return MovieShowtimesResponse(
        movie_id=movie_row["id"],
        movie_title=movie_row["title"],
        date=target_date_str,
        available_dates=available_dates,
        is_demo=True,
        cinemas=cinemas_out,
    )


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
                    a.*,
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

    refreshed_row = {
        "auditorium_id": aud_uuid,
        "venue_id": aud_row["venue_id"],
        "auditorium_name": aud_row["name"],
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
