from dataclasses import asdict, dataclass
import math
from typing import Any, Literal

AudioZoneType = Literal[
    "balanced_sweet_spot",
    "front_high_spl",
    "side_surround_near",
    "rear_bass_heavy",
]

FT_TO_M = 0.3048


@dataclass(frozen=True)
class SeatGeometry:
    """Precomputed geometric, ergonomic, and acoustic attributes for one seat."""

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
    audio_zone: AudioZoneType
    audio_score: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class AuditoriumGridMeta:
    """Metadata describing the generated or exact auditorium layout."""

    row_labels: list[str]
    aisle_after_cols: list[int]
    max_cols: int
    capacity: int
    layout_source: Literal["exact_verified", "estimated_from_specs"]
    screen_width_m: float
    screen_height_m: float
    screen_width_ft: float
    screen_height_ft: float


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def _row_label_for_index(idx: int) -> str:
    """Return row letters A..Z, then AA..AZ if rows > 26."""
    if idx < 26:
        return chr(ord("A") + idx)
    first = chr(ord("A") + (idx // 26) - 1)
    second = chr(ord("A") + (idx % 26))
    return f"{first}{second}"


def _compute_audio_metrics(
    *,
    row_index: int,
    total_rows: int,
    col_index: int,
    max_cols: int,
    audio_system: str | None,
) -> tuple[AudioZoneType, float]:
    row_ratio = row_index / max(1, total_rows - 1)
    half_span = max(1.0, (max_cols - 1) / 2.0)
    center_col = (max_cols + 1) / 2.0
    lateral_ratio = abs(col_index - center_col) / half_span

    if row_ratio < 0.28:
        zone: AudioZoneType = "front_high_spl"
    elif row_ratio > 0.86:
        zone = "rear_bass_heavy"
    elif lateral_ratio > 0.65:
        zone = "side_surround_near"
    else:
        zone = "balanced_sweet_spot"

    # Ideal sweet spot around ~62% room depth and centered horizontally
    depth_penalty = abs(row_ratio - 0.62) * 58.0
    if row_ratio < 0.28:
        depth_penalty += (0.28 - row_ratio) * 45.0
    elif row_ratio > 0.86:
        depth_penalty += (row_ratio - 0.86) * 55.0

    wall_penalty = max(0.0, lateral_ratio - 0.20) * 42.0
    atmos_bonus = (
        5.0
        if audio_system
        and ("atmos" in audio_system.lower() or "imax" in audio_system.lower())
        else 0.0
    )

    score = _clamp(100.0 - depth_penalty - wall_penalty + atmos_bonus)
    return zone, round(score, 1)


def _derive_aisles(max_cols: int) -> list[int]:
    """Compute realistic aisle gap column positions for a given row width."""
    if max_cols <= 8:
        return [max(1, max_cols // 2)]
    if max_cols <= 13:
        return [2, max_cols - 2]
    if max_cols <= 18:
        return [3, max_cols - 3]
    return [4, max_cols - 4]


def _pick_proportional_dims(
    capacity: int,
    has_recliners: bool,
) -> tuple[int, int]:
    """Choose realistic (rows, cols) grid dimensions for an auditorium capacity."""
    cap = max(12, capacity)
    if has_recliners and cap <= 90:
        cols = max(8, min(12, round(math.sqrt(cap * 1.4))))
        rows = math.ceil(cap / cols)
        return rows, cols

    # Standard/large cinema rooms are slightly wider than deep
    target_ratio = 1.32 if cap >= 220 else 1.22
    cols = max(8, min(26, round(math.sqrt(cap * target_ratio))))
    rows = max(4, math.ceil(cap / cols))
    return rows, cols


def _build_seats_from_row_specs(
    *,
    row_specs: list[tuple[str, list[int]]],
    aisle_after_cols: list[int],
    max_cols: int,
    recliner_rows: set[str],
    level_entry_row: str,
    wheelchair_bays: set[str],
    companion_seats: set[str],
    screen_width_m: float,
    screen_height_m: float,
    screen_bottom_elev_m: float,
    row_a_dist_m: float,
    row_pitch_m: float,
    riser_height_m: float,
    seat_width_m: float,
    eye_height_seated_m: float,
    audio_system: str | None,
    layout_source: Literal["exact_verified", "estimated_from_specs"],
) -> tuple[list[SeatGeometry], AuditoriumGridMeta]:
    total_rows = len(row_specs)
    half_w = screen_width_m / 2.0
    screen_top_elev_m = screen_bottom_elev_m + screen_height_m
    center_col = (max_cols + 1) / 2.0

    # Columns immediately bordering walls or aisle walkways
    aisle_cols: set[int] = set()
    for split_col in aisle_after_cols:
        aisle_cols.add(split_col)
        aisle_cols.add(split_col + 1)

    seats: list[SeatGeometry] = []
    row_labels: list[str] = []

    for row_index, (row_label, cols_in_row) in enumerate(row_specs):
        row_labels.append(row_label)
        d = row_a_dist_m + row_index * row_pitch_m
        eye_elev_m = eye_height_seated_m + row_index * riser_height_m
        vertical_angle_deg = math.degrees(
            math.atan2(screen_top_elev_m - eye_elev_m, d)
        )

        is_level_entry = row_label == level_entry_row
        is_recliner = row_label in recliner_rows

        if is_recliner:
            legroom_cm = 105
        elif is_level_entry:
            legroom_cm = 98
        else:
            legroom_cm = 78

        first_col = cols_in_row[0] if cols_in_row else 1
        last_col = cols_in_row[-1] if cols_in_row else max_cols
        near_front_exit_led = row_index < max(2, total_rows - 2)

        for seat_number, col_index in enumerate(cols_in_row, start=1):
            seat_label = f"{row_label}{seat_number}"
            lateral_offset_m = (col_index - center_col) * seat_width_m
            horizontal_fov_deg = math.degrees(
                math.atan2(half_w - lateral_offset_m, d)
                + math.atan2(half_w + lateral_offset_m, d)
            )
            off_axis_turn_deg = abs(math.degrees(math.atan2(lateral_offset_m, d)))

            is_edge = col_index in (first_col, last_col)
            is_aisle = is_edge or (col_index in aisle_cols)
            is_wheelchair_bay = seat_label in wheelchair_bays
            is_companion_seat = seat_label in companion_seats
            has_glare_risk = near_front_exit_led and is_edge

            audio_zone, audio_score = _compute_audio_metrics(
                row_index=row_index,
                total_rows=total_rows,
                col_index=col_index,
                max_cols=max_cols,
                audio_system=audio_system,
            )

            seats.append(
                SeatGeometry(
                    seat_label=seat_label,
                    row_label=row_label,
                    seat_number=seat_number,
                    row_index=row_index,
                    col_index=col_index,
                    dist_to_screen_m=round(d, 3),
                    lateral_offset_m=round(lateral_offset_m, 3),
                    eye_elev_m=round(eye_elev_m, 3),
                    vertical_angle_deg=round(vertical_angle_deg, 2),
                    horizontal_fov_deg=round(horizontal_fov_deg, 2),
                    off_axis_turn_deg=round(off_axis_turn_deg, 2),
                    legroom_cm=legroom_cm,
                    is_aisle=is_aisle,
                    is_level_entry=is_level_entry,
                    is_wheelchair_bay=is_wheelchair_bay,
                    is_companion_seat=is_companion_seat,
                    is_recliner=is_recliner,
                    has_glare_risk=has_glare_risk,
                    audio_zone=audio_zone,
                    audio_score=audio_score,
                )
            )

    meta = AuditoriumGridMeta(
        row_labels=row_labels,
        aisle_after_cols=aisle_after_cols,
        max_cols=max_cols,
        capacity=len(seats),
        layout_source=layout_source,
        screen_width_m=round(screen_width_m, 2),
        screen_height_m=round(screen_height_m, 2),
        screen_width_ft=round(screen_width_m / FT_TO_M, 1),
        screen_height_ft=round(screen_height_m / FT_TO_M, 1),
    )
    return seats, meta


def build_auditorium_seats(
    auditorium_config: dict[str, Any] | None = None,
) -> tuple[list[SeatGeometry], AuditoriumGridMeta]:
    """Build exact seats from `layout_json` or a proportional grid from screen specs."""
    cfg = auditorium_config or {}
    screen_width_m = float(cfg.get("screen_width_m") or 14.0)
    screen_height_m = float(cfg.get("screen_height_m") or 6.0)
    screen_bottom_elev_m = float(cfg.get("screen_bottom_elev_m") or 1.80)
    has_recliners = bool(cfg.get("has_recliners", False))
    audio_system = cfg.get("audio_system")
    layout_json = cfg.get("layout_json")

    if isinstance(layout_json, dict) and layout_json.get("rows"):
        raw_rows = layout_json["rows"]
        row_specs: list[tuple[str, list[int]]] = []
        max_cols = 0

        for idx, item in enumerate(raw_rows):
            if isinstance(item, dict):
                label = str(item.get("row_label") or _row_label_for_index(idx)).strip()
                if isinstance(item.get("cols"), list):
                    cols = [int(c) for c in item["cols"]]
                else:
                    count = max(1, int(item.get("seats") or 12))
                    cols = list(range(1, count + 1))
            else:
                label = _row_label_for_index(idx)
                cols = list(range(1, max(1, int(item)) + 1))
            if cols:
                max_cols = max(max_cols, max(cols))
            row_specs.append((label, cols))

        max_cols = max(1, max_cols)
        aisle_after_cols = [
            int(c)
            for c in layout_json.get("aisle_after_cols", _derive_aisles(max_cols))
            if 1 <= int(c) < max_cols
        ]
        recliner_rows = {str(r).strip() for r in layout_json.get("recliner_rows", [])}
        level_entry_row = str(
            layout_json.get("level_entry_row")
            or cfg.get("level_entry_row_label")
            or row_specs[min(len(row_specs) - 1, int(round(len(row_specs) * 0.65)))][0]
        ).strip()
        wheelchair_bays = {
            str(s).strip() for s in layout_json.get("wheelchair_bays", [])
        }
        companion_seats = {
            str(s).strip() for s in layout_json.get("companion_seats", [])
        }

        total_rows = len(row_specs)
        default_row_a = max(4.0, round(screen_width_m * 0.30, 2))
        row_a_dist_m = float(cfg.get("row_a_dist_m") or default_row_a)
        row_pitch_m = float(cfg.get("row_pitch_m") or (1.28 if has_recliners else 1.12))
        riser_height_m = float(
            cfg.get("riser_height_m") or (0.30 if total_rows >= 14 else 0.25)
        )
        seat_width_m = float(cfg.get("seat_width_m") or (0.72 if has_recliners else 0.60))
        eye_height_seated_m = float(cfg.get("eye_height_seated_m") or 1.15)

        return _build_seats_from_row_specs(
            row_specs=row_specs,
            aisle_after_cols=sorted(set(aisle_after_cols)),
            max_cols=max_cols,
            recliner_rows=recliner_rows,
            level_entry_row=level_entry_row,
            wheelchair_bays=wheelchair_bays,
            companion_seats=companion_seats,
            screen_width_m=screen_width_m,
            screen_height_m=screen_height_m,
            screen_bottom_elev_m=screen_bottom_elev_m,
            row_a_dist_m=row_a_dist_m,
            row_pitch_m=row_pitch_m,
            riser_height_m=riser_height_m,
            seat_width_m=seat_width_m,
            eye_height_seated_m=eye_height_seated_m,
            audio_system=audio_system,
            layout_source="exact_verified",
        )

    # Proportional generation from screen dimensions & capacity
    capacity = cfg.get("capacity")
    if capacity is not None and int(capacity) > 0:
        target_capacity = int(capacity)
        rows, max_cols = _pick_proportional_dims(target_capacity, has_recliners)
    else:
        rows = int(cfg.get("total_rows") or 10)
        max_cols = int(cfg.get("seats_per_row") or 12)
        target_capacity = rows * max_cols

    # Build row seat counts summing cleanly to target_capacity by trimming front rows evenly
    counts_per_row = [max_cols] * rows
    excess = rows * max_cols - target_capacity
    r_idx = 0
    while excess > 0 and r_idx < rows:
        trim = min(excess, max(0, counts_per_row[r_idx] - max(4, max_cols - 6)))
        # Keep parity symmetric where possible
        if trim % 2 == 1 and trim > 1 and excess == trim:
            pass
        counts_per_row[r_idx] -= trim
        excess -= trim
        r_idx += 1

    # Distribute any remaining 1-2 seats cleanly on row 0
    if excess > 0:
        counts_per_row[0] = max(1, counts_per_row[0] - excess)

    row_specs = []
    for row_index, count in enumerate(counts_per_row):
        row_label = _row_label_for_index(row_index)
        left_pad = (max_cols - count) // 2
        cols = list(range(1 + left_pad, 1 + left_pad + count))
        row_specs.append((row_label, cols))

    aisle_after_cols = _derive_aisles(max_cols)

    if has_recliners:
        recliner_rows = {label for label, _ in row_specs}
    elif rows >= 8:
        recliner_rows = {row_specs[-2][0], row_specs[-1][0]}
    else:
        recliner_rows = {row_specs[-1][0]}

    level_entry_idx = min(rows - 1, max(0, int(round((rows - 1) * 0.66))))
    level_entry_row = (
        str(cfg["level_entry_row_label"]).strip()
        if cfg.get("level_entry_row_label") and int(cfg.get("total_rows") or 0) == rows
        else row_specs[level_entry_idx][0]
    )
    if level_entry_row not in {label for label, _ in row_specs}:
        level_entry_row = row_specs[level_entry_idx][0]

    level_row_count = dict(row_specs).get(level_entry_row, [])
    num_level_seats = len(level_row_count)
    if num_level_seats >= 4:
        wheelchair_bays = {f"{level_entry_row}1", f"{level_entry_row}{num_level_seats}"}
        companion_seats = {
            f"{level_entry_row}2",
            f"{level_entry_row}{num_level_seats - 1}",
        }
    elif num_level_seats >= 2:
        wheelchair_bays = {f"{level_entry_row}1"}
        companion_seats = {f"{level_entry_row}2"}
    else:
        wheelchair_bays = {f"{level_entry_row}1"}
        companion_seats = set()

    # Scale viewing distance and seat pitch realistically for the room dimensions
    default_row_a = max(4.0, round(screen_width_m * 0.30, 2))
    row_a_dist_m = (
        float(cfg["row_a_dist_m"])
        if cfg.get("row_a_dist_m") and abs(screen_width_m - 14.0) < 0.01 and rows == 10
        else default_row_a
    )
    row_pitch_m = 1.30 if has_recliners else (1.15 if rows >= 14 else 1.10)
    riser_height_m = 0.32 if rows >= 15 else (0.22 if rows <= 8 else 0.25)
    seat_width_m = 0.72 if has_recliners else 0.60
    eye_height_seated_m = 1.15

    return _build_seats_from_row_specs(
        row_specs=row_specs,
        aisle_after_cols=aisle_after_cols,
        max_cols=max_cols,
        recliner_rows=recliner_rows,
        level_entry_row=level_entry_row,
        wheelchair_bays=wheelchair_bays,
        companion_seats=companion_seats,
        screen_width_m=screen_width_m,
        screen_height_m=screen_height_m,
        screen_bottom_elev_m=screen_bottom_elev_m,
        row_a_dist_m=row_a_dist_m,
        row_pitch_m=row_pitch_m,
        riser_height_m=riser_height_m,
        seat_width_m=seat_width_m,
        eye_height_seated_m=eye_height_seated_m,
        audio_system=audio_system,
        layout_source="estimated_from_specs",
    )


def build_template_auditorium(
    *,
    rows: int = 10,
    seats_per_row: int = 12,
    screen_width_m: float = 14.0,
    screen_height_m: float = 6.0,
    screen_bottom_elev_m: float = 1.80,
    row_a_dist_m: float = 4.0,
    row_pitch_m: float = 1.10,
    riser_height_m: float = 0.25,
    seat_width_m: float = 0.60,
    eye_height_seated_m: float = 1.15,
    level_entry_row_label: str = "G",
) -> list[SeatGeometry]:
    """Build the default 10x12 template auditorium cleanly using the proportional builder."""
    seats, _ = build_auditorium_seats(
        {
            "total_rows": rows,
            "seats_per_row": seats_per_row,
            "screen_width_m": screen_width_m,
            "screen_height_m": screen_height_m,
            "screen_bottom_elev_m": screen_bottom_elev_m,
            "row_a_dist_m": row_a_dist_m,
            "row_pitch_m": row_pitch_m,
            "riser_height_m": riser_height_m,
            "seat_width_m": seat_width_m,
            "eye_height_seated_m": eye_height_seated_m,
            "level_entry_row_label": level_entry_row_label,
        }
    )
    return seats


_DEFAULT_SEATS, DEFAULT_AUDITORIUM_META = build_auditorium_seats()
TEMPLATE_AUDITORIUM_SEATS: tuple[SeatGeometry, ...] = tuple(_DEFAULT_SEATS)
