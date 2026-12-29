from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.services.geometry_builder import (
    DEFAULT_AUDITORIUM_META,
    TEMPLATE_AUDITORIUM_SEATS,
    AuditoriumGridMeta,
    SeatGeometry,
    build_auditorium_seats,
)
from app.services.scoring_engine import (
    FormatType,
    ProfileNotFoundError,
    ProjectionType,
    score_auditorium,
    score_group_seats,
)
from app.services.seed_coimbatore import (
    build_bookmyshow_movie_url,
    build_bookmyshow_venue_url,
)

router = APIRouter(prefix="/api/v1", tags=["scoring"])

BOOKMYSHOW_HANDOFF_NOTICE_TA = (
    "BookMyShow இணையதளத்தில் வெளியிலிருந்தே இருக்கைகளைத் தானாகத் தேர்ந்தெடுக்க முடியாது. "
    "உங்கள் விருப்ப இருக்கைகள் கிளிப்போர்டில் நகலெடுக்கப்பட்டுள்ளன — BookMyShow-ல் "
    "அவற்றை விரைவாகத் தேர்வு செய்து டிக்கெட் கட்டணம் செலுத்தலாம்."
)


class SubScoresOut(BaseModel):
    neck: float
    eye: float
    posture: float
    mobility: float
    dark_comfort: float
    accessibility: float


class ScoredSeatOut(BaseModel):
    seat_label: str
    row_label: str
    seat_number: int
    row_index: int
    col_index: int
    dist_to_screen_m: float
    lateral_offset_m: float
    eye_elev_m: float
    vertical_angle_deg: float
    horizontal_fov_deg: float
    off_axis_turn_deg: float
    legroom_cm: int
    is_aisle: bool
    is_level_entry: bool
    is_wheelchair_bay: bool
    is_companion_seat: bool
    is_recliner: bool
    has_glare_risk: bool
    audio_zone: Literal[
        "balanced_sweet_spot",
        "front_high_spl",
        "side_surround_near",
        "rear_bass_heavy",
    ]
    audio_score: float
    sub_scores: SubScoresOut
    score: float
    grade: Literal["best", "moderate", "avoid"]
    eligible: bool
    reasons_ta: list[str]


class ScoreSeatsRequest(BaseModel):
    profile_code: str = Field(..., min_length=1)
    auditorium_id: str | None = None
    movie_id: str | None = None
    duration_min: int = Field(default=135, gt=0, le=600)
    format: FormatType = "2D"
    projection_type: ProjectionType = "standard_2d"
    cc_enabled: bool = False
    ad_enabled: bool = False
    has_ramp_or_elevator: bool = True
    custom_weights: dict[str, float] | None = None


class ScoreSeatsResponse(BaseModel):
    profile_code: str
    movie_title: str | None = None
    duration_min: int
    long_runtime_warning: bool
    auditorium_id: str | None = None
    screen_name: str
    capacity: int
    capacity_verified: bool
    screen_width_m: float
    screen_height_m: float
    screen_width_ft: float
    screen_height_ft: float
    audio_system: str
    projection_label: str
    layout_source: Literal["exact_verified", "estimated_from_specs"]
    row_labels: list[str]
    aisle_after_cols: list[int]
    max_cols: int
    seats: list[ScoredSeatOut]
    top_3: list[ScoredSeatOut]
    backup_seats: list[ScoredSeatOut]


class GroupMemberIn(BaseModel):
    label: str = Field(..., min_length=1, max_length=40)
    profile_code: str = Field(..., min_length=1)


class GroupAssignmentOut(BaseModel):
    member_label: str
    profile_code: str
    seat_label: str
    score: float
    grade: Literal["best", "moderate", "avoid"]
    reasons_ta: list[str]
    is_wheelchair_bay: bool
    is_companion_seat: bool
    is_recliner: bool
    is_aisle: bool
    legroom_cm: int
    audio_score: float


class GroupRecommendationOut(BaseModel):
    rank: int
    row_label: str
    seat_labels: list[str]
    combined_score: float
    grade: Literal["best", "moderate", "avoid"]
    has_wheelchair_companion_pair: bool
    assignments: list[GroupAssignmentOut]


class ScoreGroupRequest(BaseModel):
    auditorium_id: str | None = None
    movie_id: str | None = None
    duration_min: int = Field(default=135, gt=0, le=600)
    format: FormatType = "2D"
    projection_type: ProjectionType = "standard_2d"
    cc_enabled: bool = False
    ad_enabled: bool = False
    has_ramp_or_elevator: bool = True
    members: list[GroupMemberIn] = Field(..., min_length=2, max_length=4)


class ScoreGroupResponse(BaseModel):
    auditorium_id: str | None = None
    screen_name: str
    capacity: int
    capacity_verified: bool
    screen_width_m: float
    screen_height_m: float
    screen_width_ft: float
    screen_height_ft: float
    audio_system: str
    projection_label: str
    layout_source: Literal["exact_verified", "estimated_from_specs"]
    row_labels: list[str]
    aisle_after_cols: list[int]
    max_cols: int
    movie_title: str | None = None
    duration_min: int
    long_runtime_warning: bool
    top_groups: list[GroupRecommendationOut]
    note_ta: str | None = None


class BookMyShowHandoffRequest(BaseModel):
    movie_id: str | None = None
    movie_title: str | None = None
    showtime_id: str | None = None
    bms_showtime_url: str | None = None
    venue_id: str | None = None
    venue_name: str | None = None
    screen_name: str | None = None
    show_date: str | None = None
    show_time: str | None = None
    format: str | None = None
    profile_code: str | None = None
    selected_seat_labels: list[str] = Field(default_factory=list)
    backup_seat_labels: list[str] = Field(default_factory=list)
    showtime_note: str | None = None


class BookMyShowHandoffResponse(BaseModel):
    bookmyshow_url: str
    venue_bookmyshow_url: str | None = None
    movie_bookmyshow_url: str | None = None
    deep_link_type: str = "movie_coimbatore_buytickets"
    has_selected_seats: bool
    copy_text: str
    notice_ta: str


def _parse_optional_uuid(raw_uuid: str | None, field_name: str = "movie_id") -> UUID | None:
    if raw_uuid is None or not raw_uuid.strip():
        return None
    try:
        return UUID(raw_uuid.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid {field_name} UUID format",
        ) from exc


async def _resolve_movie_details(
    db: AsyncSession,
    *,
    movie_id: str | None,
    fallback_duration_min: int,
) -> tuple[str | None, int]:
    movie_uuid = _parse_optional_uuid(movie_id, "movie_id")
    if movie_uuid is None:
        return None, fallback_duration_min

    movie_row = (
        await db.execute(
            text(
                """
                SELECT duration_min, title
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
    resolved_duration = (
        int(movie_row["duration_min"])
        if movie_row["duration_min"] is not None
        else fallback_duration_min
    )
    return movie_row["title"], resolved_duration


async def _resolve_auditorium_geometry(
    db: AsyncSession,
    *,
    auditorium_id: str | None,
) -> tuple[list[SeatGeometry] | tuple[SeatGeometry, ...], AuditoriumGridMeta, dict[str, Any]]:
    aud_uuid = _parse_optional_uuid(auditorium_id, "auditorium_id")
    if aud_uuid is None:
        return (
            TEMPLATE_AUDITORIUM_SEATS,
            DEFAULT_AUDITORIUM_META,
            {
                "auditorium_id": None,
                "screen_name": "Standard Auditorium (10x12 Template)",
                "capacity_verified": False,
                "audio_system": "Dolby 7.1",
                "projection_label": "Digital 2D",
                "projection_type": None,
            },
        )

    aud_row = (
        await db.execute(
            text(
                """
                SELECT
                    id,
                    name,
                    screen_width_m,
                    screen_height_m,
                    screen_bottom_elev_m,
                    row_a_dist_m,
                    row_pitch_m,
                    riser_height_m,
                    seat_width_m,
                    total_rows,
                    seats_per_row,
                    level_entry_row_label,
                    projection_type,
                    projection_label,
                    audio_system,
                    capacity,
                    capacity_verified,
                    has_recliners,
                    layout_source,
                    layout_json
                FROM auditoriums
                WHERE id = :aud_id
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

    cfg = dict(aud_row)
    seats, grid_meta = build_auditorium_seats(cfg)
    info = {
        "auditorium_id": str(aud_row["id"]),
        "screen_name": aud_row["name"],
        "capacity_verified": bool(aud_row.get("capacity_verified", False)),
        "audio_system": aud_row.get("audio_system") or "Dolby 7.1",
        "projection_label": aud_row.get("projection_label") or "Digital 4K",
        "projection_type": aud_row.get("projection_type"),
    }
    return seats, grid_meta, info


@router.post("/score-seats", response_model=ScoreSeatsResponse)
async def score_seats(
    payload: ScoreSeatsRequest,
    db: AsyncSession = Depends(get_db),
) -> ScoreSeatsResponse:
    """Score every seat of the selected auditorium (or 10x12 fallback template)."""
    movie_title, duration_min = await _resolve_movie_details(
        db, movie_id=payload.movie_id, fallback_duration_min=payload.duration_min
    )
    seats, grid_meta, aud_info = await _resolve_auditorium_geometry(
        db, auditorium_id=payload.auditorium_id
    )

    try:
        scored_dicts = await score_auditorium(
            db,
            profile_code=payload.profile_code.strip(),
            duration_min=duration_min,
            format_type=payload.format,
            projection_type=payload.projection_type,
            cc_enabled=payload.cc_enabled,
            ad_enabled=payload.ad_enabled,
            has_ramp_or_elevator=payload.has_ramp_or_elevator,
            seats=seats,
            custom_weights=payload.custom_weights,
        )
    except ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    scored_seats = [ScoredSeatOut(**item) for item in scored_dicts]
    eligible_sorted = sorted(
        (seat for seat in scored_seats if seat.eligible),
        key=lambda seat: (-seat.score, abs(seat.lateral_offset_m), seat.seat_label),
    )

    return ScoreSeatsResponse(
        profile_code=payload.profile_code.strip(),
        movie_title=movie_title,
        duration_min=duration_min,
        long_runtime_warning=duration_min > 150,
        auditorium_id=aud_info["auditorium_id"],
        screen_name=aud_info["screen_name"],
        capacity=grid_meta.capacity,
        capacity_verified=aud_info["capacity_verified"],
        screen_width_m=grid_meta.screen_width_m,
        screen_height_m=grid_meta.screen_height_m,
        screen_width_ft=grid_meta.screen_width_ft,
        screen_height_ft=grid_meta.screen_height_ft,
        audio_system=aud_info["audio_system"],
        projection_label=aud_info["projection_label"],
        layout_source=grid_meta.layout_source,
        row_labels=grid_meta.row_labels,
        aisle_after_cols=grid_meta.aisle_after_cols,
        max_cols=grid_meta.max_cols,
        seats=scored_seats,
        top_3=eligible_sorted[:3],
        backup_seats=eligible_sorted[3:5],
    )


@router.post("/score-group", response_model=ScoreGroupResponse)
async def score_group(
    payload: ScoreGroupRequest,
    db: AsyncSession = Depends(get_db),
) -> ScoreGroupResponse:
    """Find best contiguous non-aisle-crossing adjacent seats for 2-4 group members."""
    movie_title, duration_min = await _resolve_movie_details(
        db, movie_id=payload.movie_id, fallback_duration_min=payload.duration_min
    )
    seats, grid_meta, aud_info = await _resolve_auditorium_geometry(
        db, auditorium_id=payload.auditorium_id
    )

    members_input = [
        {"label": m.label.strip(), "profile_code": m.profile_code.strip()}
        for m in payload.members
    ]

    try:
        group_result = await score_group_seats(
            db,
            members=members_input,
            seats=seats,
            aisle_after_cols=grid_meta.aisle_after_cols,
            duration_min=duration_min,
            format_type=payload.format,
            projection_type=payload.projection_type,
            cc_enabled=payload.cc_enabled,
            ad_enabled=payload.ad_enabled,
            has_ramp_or_elevator=payload.has_ramp_or_elevator,
            top_k=3,
        )
    except ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    return ScoreGroupResponse(
        auditorium_id=aud_info["auditorium_id"],
        screen_name=aud_info["screen_name"],
        capacity=grid_meta.capacity,
        capacity_verified=aud_info["capacity_verified"],
        screen_width_m=grid_meta.screen_width_m,
        screen_height_m=grid_meta.screen_height_m,
        screen_width_ft=grid_meta.screen_width_ft,
        screen_height_ft=grid_meta.screen_height_ft,
        audio_system=aud_info["audio_system"],
        projection_label=aud_info["projection_label"],
        layout_source=grid_meta.layout_source,
        row_labels=grid_meta.row_labels,
        aisle_after_cols=grid_meta.aisle_after_cols,
        max_cols=grid_meta.max_cols,
        movie_title=movie_title,
        duration_min=duration_min,
        long_runtime_warning=duration_min > 150,
        top_groups=[GroupRecommendationOut(**g) for g in group_result["top_groups"]],
        note_ta=group_result.get("note_ta"),
    )


@router.post("/handoff/bookmyshow", response_model=BookMyShowHandoffResponse)
async def bookmyshow_handoff(
    payload: BookMyShowHandoffRequest,
    db: AsyncSession = Depends(get_db),
) -> BookMyShowHandoffResponse:
    """Build an ergonomic seat checklist and resolve the direct BookMyShow movie/theatre showtimes URL."""
    movie_uuid = _parse_optional_uuid(payload.movie_id)
    showtime_uuid = _parse_optional_uuid(payload.showtime_id, "showtime_id")
    venue_uuid = _parse_optional_uuid(payload.venue_id, "venue_id")
    resolved_title = (payload.movie_title or "").strip()
    movie_slug: str | None = None
    movie_bms_slug: str | None = None
    movie_bms_code: str | None = None
    movie_bms_url: str | None = None
    movie_bms_event_url: str | None = None
    resolved_showtime_url = (payload.bms_showtime_url or "").strip() or None

    if movie_uuid is not None:
        movie_query = text(
            """
            SELECT slug, bms_slug, bms_movie_code, bms_movie_url, bms_event_url, title
            FROM movies
            WHERE id = :movie_id
            """
        )
        movie_row = (
            await db.execute(movie_query, {"movie_id": movie_uuid})
        ).mappings().first()
        if movie_row is not None:
            row_dict = dict(movie_row)
            if not resolved_title and row_dict.get("title"):
                resolved_title = str(row_dict["title"])
            movie_slug = row_dict.get("slug")
            movie_bms_slug = row_dict.get("bms_slug")
            movie_bms_code = row_dict.get("bms_movie_code")
            movie_bms_url = row_dict.get("bms_movie_url")
            movie_bms_event_url = row_dict.get("bms_event_url")

    venue_clean = (payload.venue_name or "").strip()
    resolved_venue_id: UUID | None = venue_uuid
    venue_bms_url: str | None = None

    # Resolve stored venue BMS URL & exact movie-venue deep link if present in DB
    if venue_uuid is not None or venue_clean:
        try:
            if venue_uuid is not None:
                v_row = (
                    await db.execute(
                        text(
                            "SELECT id, name, bms_venue_url FROM venues WHERE id = :venue_id"
                        ),
                        {"venue_id": venue_uuid},
                    )
                ).mappings().first()
            else:
                v_row = (
                    await db.execute(
                        text(
                            """
                            SELECT id, name, bms_venue_url
                            FROM venues
                            WHERE city_code = 'COIMBATORE'
                              AND LOWER(name) = LOWER(:venue_name)
                            ORDER BY (bms_venue_url IS NULL) ASC, id ASC
                            LIMIT 1
                            """
                        ),
                        {"venue_name": venue_clean},
                    )
                ).mappings().first()
            if v_row is not None:
                resolved_venue_id = v_row["id"]
                if not venue_clean and v_row.get("name"):
                    venue_clean = str(v_row["name"])
                if v_row.get("bms_venue_url"):
                    venue_bms_url = str(v_row["bms_venue_url"])
        except Exception:
            pass

    if not resolved_showtime_url and movie_uuid is not None and resolved_venue_id is not None:
        try:
            mv_row = (
                await db.execute(
                    text(
                        """
                        SELECT bms_showtime_url
                        FROM movie_venue_bms_links
                        WHERE movie_id = :movie_id AND venue_id = :venue_id
                        """
                    ),
                    {"movie_id": movie_uuid, "venue_id": resolved_venue_id},
                )
            ).mappings().first()
            if mv_row and mv_row.get("bms_showtime_url"):
                resolved_showtime_url = str(mv_row["bms_showtime_url"])
        except Exception:
            pass

    if not resolved_showtime_url and showtime_uuid is not None:
        try:
            st_row = (
                await db.execute(
                    text("SELECT bms_showtime_url FROM showtimes WHERE id = :showtime_id"),
                    {"showtime_id": showtime_uuid},
                )
            ).mappings().first()
            if st_row and st_row.get("bms_showtime_url"):
                resolved_showtime_url = str(st_row["bms_showtime_url"])
        except Exception:
            pass

    bookmyshow_url, deep_link_type = build_bookmyshow_movie_url(
        movie_title=resolved_title or None,
        slug=movie_slug,
        bms_slug=movie_bms_slug,
        bms_movie_code=movie_bms_code,
        bms_movie_url=movie_bms_url,
        bms_event_url=movie_bms_event_url,
        bms_showtime_url=resolved_showtime_url,
        show_date=payload.show_date,
        venue_name=venue_clean or None,
        venue_bms_url=venue_bms_url,
    )
    venue_direct_url = (
        build_bookmyshow_venue_url(
            venue_clean, payload.show_date, venue_bms_url=venue_bms_url
        )
        if venue_clean and not (resolved_title or movie_bms_code or movie_bms_url)
        else None
    )
    movie_direct_url: str | None = None
    if resolved_title or movie_bms_code or movie_bms_url:
        movie_direct_url, _ = build_bookmyshow_movie_url(
            movie_title=resolved_title or None,
            slug=movie_slug,
            bms_slug=movie_bms_slug,
            bms_movie_code=movie_bms_code,
            bms_movie_url=movie_bms_url,
            bms_event_url=movie_bms_event_url,
            show_date=payload.show_date,
            venue_name=None,
        )

    selected_list = [s.strip() for s in payload.selected_seat_labels if s.strip()]
    backup_list = [s.strip() for s in payload.backup_seat_labels if s.strip()]
    has_selected_seats = len(selected_list) > 0

    lines: list[str] = [
        "CareSeat AI — BookMyShow Seat Checklist / இருக்கை சரிபார்ப்பு பட்டியல்",
        f"Movie / படம்: {resolved_title or 'Not specified'}",
        f"Theatre / திரையரங்கம்: {venue_clean or 'Coimbatore'}",
    ]

    screen_clean = (payload.screen_name or "").strip()
    if screen_clean:
        lines.append(f"Screen / திரை: {screen_clean}")

    date_clean = (payload.show_date or "").strip()
    time_clean = (payload.show_time or "").strip()
    format_clean = (payload.format or "").strip()

    if date_clean:
        lines.append(f"Date / தேதி: {date_clean}")
    if time_clean:
        time_display = f"{time_clean} ({format_clean})" if format_clean else time_clean
        lines.append(f"Time / காட்சி நேரம்: {time_display}")

    if has_selected_seats:
        profile_clean = (payload.profile_code or "").strip()
        if profile_clean and profile_clean != "custom_quiz":
            profile_row = (
                await db.execute(
                    text(
                        "SELECT label_ta, label_en FROM comfort_profiles WHERE code = :code"
                    ),
                    {"code": profile_clean},
                )
            ).mappings().first()
            profile_line = (
                f"{profile_row['label_en']} ({profile_row['label_ta']})"
                if profile_row
                else profile_clean
            )
            lines.append(f"Comfort Profile / சௌகரிய சுயவிவரம்: {profile_line}")
        elif profile_clean == "custom_quiz":
            lines.append("Comfort Profile / சௌகரிய சுயவிவரம்: Quick Comfort Quiz (Custom)")

        lines.append(
            f"Preferred Seats / விருப்ப இருக்கைகள்: {', '.join(selected_list)}"
        )
        if backup_list:
            lines.append(
                f"Backup Seats / மாற்று இருக்கைகள்: {', '.join(backup_list)}"
            )

    if payload.showtime_note and payload.showtime_note.strip():
        lines.append(f"Note / குறிப்பு: {payload.showtime_note.strip()}")

    return BookMyShowHandoffResponse(
        bookmyshow_url=bookmyshow_url,
        venue_bookmyshow_url=venue_direct_url,
        movie_bookmyshow_url=movie_direct_url,
        deep_link_type=deep_link_type,
        has_selected_seats=has_selected_seats,
        copy_text="\n".join(lines),
        notice_ta=BOOKMYSHOW_HANDOFF_NOTICE_TA,
    )
