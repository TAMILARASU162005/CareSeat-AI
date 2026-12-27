import itertools
from typing import Any, Literal

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.geometry_builder import (
    DEFAULT_AUDITORIUM_META,
    TEMPLATE_AUDITORIUM_SEATS,
    SeatGeometry,
)

FormatType = Literal["2D", "DOLBY_2D", "3D", "SCREENX"]
ProjectionType = Literal["standard_2d", "laser_high_brightness", "dolby_vision"]

FACTOR_NAMES = (
    "neck",
    "eye",
    "posture",
    "mobility",
    "dark_comfort",
    "accessibility",
)


class ProfileNotFoundError(LookupError):
    """Raised when a requested comfort_profiles.code does not exist."""


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def _score_neck(seat: SeatGeometry) -> float:
    v_deg = seat.vertical_angle_deg
    if v_deg <= 15.0:
        v_score = 100.0
    elif v_deg <= 35.0:
        v_score = 100.0 - (v_deg - 15.0) * 1.25
    else:
        v_score = 75.0 - (v_deg - 35.0) * 3.0

    turn_penalty = seat.off_axis_turn_deg * 0.45
    return _clamp(v_score - turn_penalty)


def _score_eye(seat: SeatGeometry) -> float:
    fov = seat.horizontal_fov_deg
    if 30.0 <= fov <= 50.0:
        fov_score = 100.0
    elif fov < 30.0:
        fov_score = 100.0 - (30.0 - fov) * 3.0
    else:
        fov_score = 100.0 - (fov - 50.0) * 1.35

    off_axis_penalty = seat.off_axis_turn_deg * 0.30
    return _clamp(fov_score - off_axis_penalty)


def _score_posture(seat: SeatGeometry) -> float:
    score = 55.0 + (seat.legroom_cm - 78) * 0.9
    if seat.is_recliner:
        score += 15.0
    if seat.is_aisle:
        score += 12.0
    return _clamp(score)


def _score_mobility(
    seat: SeatGeometry,
    *,
    level_entry_row_index: int = 6,
) -> float:
    score = 42.0 - abs(seat.row_index - level_entry_row_index) * 1.5
    if seat.is_aisle:
        score += 25.0
    if seat.is_level_entry:
        score += 25.0
    if seat.is_wheelchair_bay or seat.is_companion_seat:
        score += 15.0
    return _clamp(score)


def _score_dark_comfort(
    seat: SeatGeometry,
    *,
    format_type: FormatType,
    projection_type: ProjectionType,
) -> float:
    score = 100.0
    if format_type == "3D":
        score -= 25.0
    elif format_type == "SCREENX":
        score -= 20.0

    if projection_type == "laser_high_brightness":
        score -= 18.0

    if seat.has_glare_risk:
        score -= 25.0

    return _clamp(score)


def _score_accessibility(
    seat: SeatGeometry,
    *,
    has_ramp_or_elevator: bool,
    cc_enabled: bool,
    ad_enabled: bool,
) -> float:
    if has_ramp_or_elevator:
        score = 80.0 if seat.is_level_entry else 70.0
    else:
        score = 65.0 if seat.is_level_entry else 20.0

    if cc_enabled:
        score += 10.0
    if ad_enabled:
        score += 10.0

    return _clamp(score)


def _compute_grade(score: float) -> Literal["best", "moderate", "avoid"]:
    if score >= 80.0:
        return "best"
    if score >= 58.0:
        return "moderate"
    return "avoid"


def _build_reasons_ta(
    seat: SeatGeometry,
    *,
    profile_code: str,
    eligible: bool,
    duration_min: int,
    format_type: FormatType,
    projection_type: ProjectionType,
    has_ramp_or_elevator: bool,
    sub_scores: dict[str, float],
    level_entry_row_label: str = "G",
) -> list[str]:
    reasons: list[str] = []

    def add(msg: str) -> None:
        if msg not in reasons and len(reasons) < 3:
            reasons.append(msg)

    if profile_code == "wheelchair_step_free":
        if not eligible:
            add(f"சக்கர நாற்காலி / துணை இருக்கை இல்லை (Row {level_entry_row_label} மட்டும்)")
        elif seat.is_wheelchair_bay:
            add(f"சக்கர நாற்காலி இடம் — படி இல்லாத Row {level_entry_row_label} நுழைவு")
        else:
            add("துணை இருக்கை — சக்கர நாற்காலி இடத்திற்கு அருகில்")

    if duration_min > 150:
        if (
            profile_code in ("orthopedic_comfort", "senior_easy_access")
            and not seat.is_aisle
            and not seat.is_recliner
        ):
            add("நீண்ட படம் (>150 நிமி.) — நடு இருக்கையில் சௌகரியம் குறைவு")
        elif profile_code == "eye_dark_comfort" and format_type == "3D":
            add("நீண்ட 3D படம் (>150 நிமி.) — கண் சோர்வு அதிகம்")

    if not has_ramp_or_elevator and not seat.is_level_entry:
        add("ராம்ப் / லிஃப்ட் வசதி இல்லாததால் அணுகல் கடினம்")

    if seat.has_glare_risk and (
        profile_code == "eye_dark_comfort" or sub_scores["dark_comfort"] < 80.0
    ):
        add("வெளியேறும் LED விளக்கு ஒளி பிரதிபலிப்பு அபாயம்")

    if profile_code == "neck_low_strain":
        if seat.vertical_angle_deg <= 26.0:
            add("கழுத்து சாய்வு குறைவு — திரை உயரம் சௌகரியம்")
        elif seat.vertical_angle_deg > 35.0:
            add("திரைக்கு மிக அருகில் — கழுத்து அழுத்தம் அதிகம்")
        if seat.off_axis_turn_deg <= 8.0:
            add("நேர் பார்வை கோணம் — தலை திருப்பம் இல்லை")
        elif seat.off_axis_turn_deg > 20.0:
            add("பக்கவாட்டு பார்வை கோணம் அதிகம்")

    if profile_code == "eye_dark_comfort":
        if projection_type == "laser_high_brightness":
            add("அதிக வெளிச்சம் கொண்ட லேசர் திரை")
        if format_type == "3D":
            add("3D வடிவம் — கண் அழுத்தம் சிறிது அதிகம்")
        if sub_scores["eye"] >= 80.0:
            add("கண் பார்வை அகலம் சீரானது")
        elif seat.horizontal_fov_deg > 85.0:
            add("திரை மிக அருகில் — கண் சோர்வு ஏற்படும்")

    if seat.is_recliner:
        add(f"ரெக்லைனர் இருக்கை — {seat.legroom_cm} செ.மீ கால் வசதி")
    elif seat.is_level_entry:
        add(
            f"படி இல்லாத Row {level_entry_row_label} நுழைவு — {seat.legroom_cm} செ.மீ கால் வசதி"
        )

    if seat.is_aisle and not seat.is_wheelchair_bay:
        add("நடைபாதை ஓர இருக்கை — எழுந்து செல்ல எளிது")

    if seat.vertical_angle_deg <= 26.0:
        add("கழுத்து சாய்வு குறைவு — சௌகரியமான பார்வை")
    elif seat.vertical_angle_deg > 35.0:
        add("திரைக்கு மிக அருகில் — கழுத்து அழுத்தம் அதிகம்")

    if sub_scores["eye"] >= 80.0:
        add("கண் பார்வை அகலம் சீரானது")
    elif seat.horizontal_fov_deg > 85.0:
        add("திரை மிக அருகில் — கண் சோர்வு ஏற்படும்")

    if len(reasons) < 2:
        if seat.off_axis_turn_deg <= 10.0:
            add("மையப் பார்வை — சீரான திரை காட்சி")
        else:
            add(f"சாதாரண கால் வசதி ({seat.legroom_cm} செ.மீ)")

    return reasons[:3]


def _normalize_weights(weights: dict[str, float]) -> dict[str, float]:
    raw_weights: dict[str, float] = {}
    for factor in FACTOR_NAMES:
        val = weights.get(f"w_{factor}")
        if val is None:
            val = weights.get(factor)
        raw_weights[factor] = max(0.0, float(val or 0.0))

    weight_sum = sum(raw_weights.values())
    if weight_sum <= 0.0:
        return {name: 1.0 / len(FACTOR_NAMES) for name in FACTOR_NAMES}
    return {name: raw_weights[name] / weight_sum for name in FACTOR_NAMES}


def score_seats_with_weights(
    *,
    profile_code: str,
    weights: dict[str, float],
    duration_min: int = 135,
    format_type: FormatType = "2D",
    projection_type: ProjectionType = "standard_2d",
    cc_enabled: bool = False,
    ad_enabled: bool = False,
    has_ramp_or_elevator: bool = True,
    seats: tuple[SeatGeometry, ...] | list[SeatGeometry] = TEMPLATE_AUDITORIUM_SEATS,
) -> list[dict[str, Any]]:
    """Score every auditorium seat using the provided comfort weights and constraints."""
    norm_weights = _normalize_weights(weights)
    level_entry_seat = next((s for s in seats if s.is_level_entry), None)
    level_entry_row_index = (
        level_entry_seat.row_index if level_entry_seat is not None else 6
    )
    level_entry_row_label = (
        level_entry_seat.row_label if level_entry_seat is not None else "G"
    )

    scored_seats: list[dict[str, Any]] = []
    for seat in seats:
        sub_scores: dict[str, float] = {
            "neck": _score_neck(seat),
            "eye": _score_eye(seat),
            "posture": _score_posture(seat),
            "mobility": _score_mobility(
                seat, level_entry_row_index=level_entry_row_index
            ),
            "dark_comfort": _score_dark_comfort(
                seat,
                format_type=format_type,
                projection_type=projection_type,
            ),
            "accessibility": _score_accessibility(
                seat,
                has_ramp_or_elevator=has_ramp_or_elevator,
                cc_enabled=cc_enabled,
                ad_enabled=ad_enabled,
            ),
        }

        if duration_min > 150:
            if (
                profile_code in ("orthopedic_comfort", "senior_easy_access")
                and not seat.is_aisle
                and not seat.is_recliner
            ):
                sub_scores["posture"] = _clamp(sub_scores["posture"] - 15.0)
                sub_scores["mobility"] = _clamp(sub_scores["mobility"] - 10.0)
            if profile_code == "eye_dark_comfort" and format_type == "3D":
                sub_scores["dark_comfort"] = _clamp(sub_scores["dark_comfort"] - 15.0)
                sub_scores["eye"] = _clamp(sub_scores["eye"] - 10.0)

        rounded_sub_scores = {k: round(v, 1) for k, v in sub_scores.items()}

        total_score = sum(
            sub_scores[factor] * norm_weights[factor] for factor in FACTOR_NAMES
        )
        rounded_score = round(_clamp(total_score), 1)
        grade = _compute_grade(rounded_score)

        if profile_code == "wheelchair_step_free":
            eligible = bool(seat.is_wheelchair_bay or seat.is_companion_seat)
        else:
            eligible = True

        reasons_ta = _build_reasons_ta(
            seat,
            profile_code=profile_code,
            eligible=eligible,
            duration_min=duration_min,
            format_type=format_type,
            projection_type=projection_type,
            has_ramp_or_elevator=has_ramp_or_elevator,
            sub_scores=rounded_sub_scores,
            level_entry_row_label=level_entry_row_label,
        )

        seat_payload = seat.to_dict()
        seat_payload.update(
            {
                "sub_scores": rounded_sub_scores,
                "score": rounded_score,
                "grade": grade,
                "eligible": eligible,
                "reasons_ta": reasons_ta,
            }
        )
        scored_seats.append(seat_payload)

    return scored_seats


async def fetch_comfort_profile(
    db: AsyncSession,
    profile_code: str,
) -> dict[str, Any]:
    """Load comfort profile weights and labels from Supabase `comfort_profiles`."""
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
        WHERE code = :profile_code
        """
    )
    result = await db.execute(query, {"profile_code": profile_code})
    row = result.mappings().first()
    if row is None:
        raise ProfileNotFoundError(f"Comfort profile '{profile_code}' not found")
    return dict(row)


async def score_auditorium(
    db: AsyncSession,
    *,
    profile_code: str,
    duration_min: int = 135,
    format_type: FormatType = "2D",
    projection_type: ProjectionType = "standard_2d",
    cc_enabled: bool = False,
    ad_enabled: bool = False,
    has_ramp_or_elevator: bool = True,
    seats: tuple[SeatGeometry, ...] | list[SeatGeometry] = TEMPLATE_AUDITORIUM_SEATS,
    custom_weights: dict[str, float] | None = None,
) -> list[dict[str, Any]]:
    """Fetch profile weights from Supabase (or apply quiz weights) and score every seat."""
    resolved_code = profile_code
    if custom_weights is not None and profile_code == "custom_quiz":
        weights = dict(custom_weights)
    else:
        profile = await fetch_comfort_profile(db, profile_code)
        resolved_code = profile["code"]
        weights = dict(profile)
        if custom_weights is not None:
            weights.update(custom_weights)

    return score_seats_with_weights(
        profile_code=resolved_code,
        weights=weights,
        duration_min=duration_min,
        format_type=format_type,
        projection_type=projection_type,
        cc_enabled=cc_enabled,
        ad_enabled=ad_enabled,
        has_ramp_or_elevator=has_ramp_or_elevator,
        seats=seats,
    )


async def score_group_seats(
    db: AsyncSession,
    *,
    members: list[dict[str, str]],
    seats: tuple[SeatGeometry, ...] | list[SeatGeometry] = TEMPLATE_AUDITORIUM_SEATS,
    aisle_after_cols: list[int] | tuple[int, ...] = DEFAULT_AUDITORIUM_META.aisle_after_cols,
    duration_min: int = 135,
    format_type: FormatType = "2D",
    projection_type: ProjectionType = "standard_2d",
    cc_enabled: bool = False,
    ad_enabled: bool = False,
    has_ramp_or_elevator: bool = True,
    top_k: int = 3,
) -> dict[str, Any]:
    """Find top contiguous non-aisle-crossing adjacent blocks for 2-4 group members."""
    group_size = len(members)
    if group_size < 2 or group_size > 4:
        raise ValueError("Group size must be between 2 and 4 members.")

    distinct_codes = {m["profile_code"] for m in members}
    scored_by_profile: dict[str, dict[str, dict[str, Any]]] = {}

    for code in distinct_codes:
        profile = await fetch_comfort_profile(db, code)
        scored = score_seats_with_weights(
            profile_code=profile["code"],
            weights=profile,
            duration_min=duration_min,
            format_type=format_type,
            projection_type=projection_type,
            cc_enabled=cc_enabled,
            ad_enabled=ad_enabled,
            has_ramp_or_elevator=has_ramp_or_elevator,
            seats=seats,
        )
        scored_by_profile[code] = {item["seat_label"]: item for item in scored}

    rows_map: dict[int, list[SeatGeometry]] = {}
    for seat in seats:
        rows_map.setdefault(seat.row_index, []).append(seat)

    aisle_set = set(aisle_after_cols)
    has_wheelchair_member = any(
        m["profile_code"] == "wheelchair_step_free" for m in members
    )

    candidate_blocks: list[
        tuple[tuple[float, float, float, float, int, tuple[str, ...]], dict[str, Any]]
    ] = []

    for row_index in sorted(rows_map):
        row_seats = sorted(rows_map[row_index], key=lambda s: s.col_index)
        if len(row_seats) < group_size:
            continue

        for start in range(len(row_seats) - group_size + 1):
            window = row_seats[start : start + group_size]

            # Never cross missing physical spaces or aisle walkways
            contiguous = all(
                window[idx + 1].col_index == window[idx].col_index + 1
                and window[idx].col_index not in aisle_set
                for idx in range(group_size - 1)
            )
            if not contiguous:
                continue

            if has_wheelchair_member:
                has_bay = any(s.is_wheelchair_bay for s in window)
                has_comp = any(s.is_companion_seat for s in window)
                if not (has_bay and has_comp):
                    continue

            best_perm_key: tuple[float, float, float] | None = None
            best_assignments: list[dict[str, Any]] | None = None

            for perm in itertools.permutations(range(group_size)):
                valid = True
                bay_match_bonus = 0.0
                scores_sum = 0.0
                min_member_score = 100.0
                assignments: list[dict[str, Any]] = []

                for member_idx, seat_pos in enumerate(perm):
                    member = members[member_idx]
                    p_code = member["profile_code"]
                    seat_obj = window[seat_pos]
                    scored_seat = scored_by_profile[p_code][seat_obj.seat_label]

                    if not scored_seat["eligible"]:
                        valid = False
                        break

                    if p_code == "wheelchair_step_free":
                        if seat_obj.is_wheelchair_bay:
                            bay_match_bonus += 1.0
                        elif seat_obj.is_companion_seat:
                            bay_match_bonus += 0.25

                    member_score = float(scored_seat["score"])
                    scores_sum += member_score
                    min_member_score = min(min_member_score, member_score)

                    assignments.append(
                        {
                            "member_label": member["label"],
                            "profile_code": p_code,
                            "seat_label": seat_obj.seat_label,
                            "score": member_score,
                            "grade": scored_seat["grade"],
                            "reasons_ta": scored_seat["reasons_ta"],
                            "is_wheelchair_bay": seat_obj.is_wheelchair_bay,
                            "is_companion_seat": seat_obj.is_companion_seat,
                            "is_recliner": seat_obj.is_recliner,
                            "is_aisle": seat_obj.is_aisle,
                            "legroom_cm": seat_obj.legroom_cm,
                            "audio_score": seat_obj.audio_score,
                        }
                    )

                if not valid:
                    continue

                avg_score = round(_clamp(scores_sum / group_size), 1)
                perm_key = (bay_match_bonus, avg_score, min_member_score)
                if best_perm_key is None or perm_key > best_perm_key:
                    best_perm_key = perm_key
                    best_assignments = assignments

            if best_assignments is None or best_perm_key is None:
                continue

            combined_score = best_perm_key[1]
            min_score = best_perm_key[2]
            avg_abs_lateral = sum(abs(s.lateral_offset_m) for s in window) / group_size
            seat_labels = [s.seat_label for s in window]

            sort_key = (
                -combined_score,
                -min_score,
                avg_abs_lateral,
                float(window[0].row_index),
                window[0].col_index,
                tuple(seat_labels),
            )
            candidate_blocks.append(
                (
                    sort_key,
                    {
                        "row_label": window[0].row_label,
                        "seat_labels": seat_labels,
                        "combined_score": combined_score,
                        "grade": _compute_grade(combined_score),
                        "has_wheelchair_companion_pair": any(
                            s.is_wheelchair_bay for s in window
                        )
                        and any(s.is_companion_seat for s in window),
                        "assignments": best_assignments,
                    },
                )
            )

    candidate_blocks.sort(key=lambda item: item[0])

    top_groups: list[dict[str, Any]] = []
    for idx, (_, group_data) in enumerate(candidate_blocks[:top_k], start=1):
        group_data["rank"] = idx
        top_groups.append(group_data)

    note_ta: str | None = None
    if not top_groups and has_wheelchair_member:
        note_ta = (
            "இந்தத் திரையில் சக்கர நாற்காலி + துணை இருக்கை வரிசையில் நடைபாதையைத் "
            "தாண்டாமல் இத்தனை பேர் ஒன்றாக அமரும் தொடர் இருக்கைகள் இல்லை (2 பேர் இணையாக அமரலாம்)."
        )

    return {
        "top_groups": top_groups,
        "note_ta": note_ta,
    }
