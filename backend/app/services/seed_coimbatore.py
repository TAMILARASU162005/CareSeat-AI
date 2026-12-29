import asyncio
from datetime import date, datetime, time, timedelta, timezone
import hashlib
import logging
import re
from typing import Any
import unicodedata
from urllib.parse import quote_plus
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import AsyncSessionLocal
from app.services.geometry_builder import FT_TO_M

logger = logging.getLogger(__name__)

IST_TZ = timezone(timedelta(hours=5, minutes=30), name="IST")
BOOKMYSHOW_COIMBATORE_CINEMAS_URL = "https://in.bookmyshow.com/coimbatore/cinemas"
BOOKMYSHOW_COIMBATORE_MOVIES_URL = "https://in.bookmyshow.com/movies/coimbatore"
BOOKMYSHOW_EXPLORE_URL = "https://in.bookmyshow.com/explore/movies-coimbatore"
_BMS_ET_CODE_RE = re.compile(r"(ET\d{6,12})", re.IGNORECASE)
DEMO_ACCESSIBILITY_NOTE = (
    "Sample/demo accessibility metadata — confirm ramp, elevator, CC, and AD with the venue before travel."
)


def extract_verified_bms_et_code(value: str | None) -> str | None:
    """Extract a real BookMyShow ET event code (e.g. ET00388085) if present."""
    if not isinstance(value, str) or not value.strip():
        return None
    match = _BMS_ET_CODE_RE.search(value.strip())
    return match.group(1).upper() if match else None


def is_verified_bms_movie_url(url_val: str | None) -> bool:
    """Return True only if URL is a real BookMyShow movie/buytickets URL carrying an ET code."""
    if not isinstance(url_val, str) or not url_val.strip():
        return False
    low = url_val.strip().lower()
    if not low.startswith("https://in.bookmyshow.com/"):
        return False
    if "/explore/" in low or "/cinemas/" in low:
        return False
    if "/buytickets/" not in low and "/movies/" not in low:
        return False
    return extract_verified_bms_et_code(url_val) is not None

VERIFIED_BMS_CINEMA_URLS: dict[str, tuple[str, str]] = {
    "broadway cinemas": (
        "BWCB",
        "https://in.bookmyshow.com/cinemas/coim/broadway-cinemas-coimbatore/buytickets/BWCB/",
    ),
    "pvr cinemas: brookefields mall": (
        "PBMC",
        "https://in.bookmyshow.com/cinemas/coim/pvr-brookefields-mall-coimbatore/buytickets/PBMC/",
    ),
    "pvr: brookefields mall": (
        "PBMC",
        "https://in.bookmyshow.com/cinemas/coim/pvr-brookefields-mall-coimbatore/buytickets/PBMC/",
    ),
    "cinepolis: fun republic mall": (
        "FNCO",
        "https://in.bookmyshow.com/cinemas/COIM/cinepolis-fun-republic-mall-coimbatore/buytickets/FNCO/",
    ),
    "inox: prozone mall": (
        "INPT",
        "https://in.bookmyshow.com/cinemas/coim/inox-prozone-mall-coimbatore/buytickets/INPT/",
    ),
    "kg cinemas": (
        "KGCM",
        "https://in.bookmyshow.com/cinemas/coim/kg-cinemas-coimbatore/buytickets/KGCM/",
    ),
    "karpagam grandplex": (
        "KGNR",
        "https://in.bookmyshow.com/cinemas/coimbatore/karpagam-grandplex-sundarapuram/buytickets/KGNR/",
    ),
    "karpagam theatres": (
        "KTCO",
        "https://in.bookmyshow.com/coimbatore/cinemas/karpagam-theatres-4k-dolby-atmos-coimbatore/KTCO",
    ),
    "miraj cinemas: srk mall": (
        "MSCB",
        "https://in.bookmyshow.com/coimbatore/cinemas/miraj-cinemas-srk-mall-coimbatore/MSCB",
    ),
    "sri murugan cinemas a/c 4k dolby atmos": (
        "MRGN",
        "https://in.bookmyshow.com/coimbatore/cinemas/murugan-cinemas-a-c-4k-atmos-thudiyalur/MRGN",
    ),
    "kalpana theatre 4k": (
        "SSKC",
        "https://in.bookmyshow.com/coimbatore/cinemas/sri-sakthi-kalpana-cinemas-kavundampalayam/SSKC",
    ),
    "cosmo cinemas": (
        "CCPL",
        "https://in.bookmyshow.com/coimbatore/cinemas/cosmo-cinemas-peelamedu-ac-4k-rgb-laser-coimbatore/CCPL",
    ),
}


def build_bookmyshow_venue_url(
    venue_name: str | None,
    show_date: str | None = None,
    venue_bms_url: str | None = None,
) -> str:
    """Return the verified BookMyShow URL for a cinema (appending YYYYMMDD for buytickets URLs)."""
    base_url: str | None = None
    if venue_name and venue_name.strip():
        entry = VERIFIED_BMS_CINEMA_URLS.get(venue_name.strip().lower())
        if entry is not None:
            base_url = entry[1]

    if not base_url and isinstance(venue_bms_url, str) and venue_bms_url.strip():
        base_url = venue_bms_url.strip()

    if not base_url:
        return BOOKMYSHOW_COIMBATORE_CINEMAS_URL

    if "/buytickets/" in base_url.lower() and show_date and show_date.strip():
        try:
            parsed = date.fromisoformat(show_date.strip())
            clean_base = re.sub(r"/\d{8}/?$", "", base_url).rstrip("/")
            return f"{clean_base}/{parsed.strftime('%Y%m%d')}"
        except ValueError:
            pass
    return base_url


def clean_bms_movie_slug(
    title: str | None,
    slug: str | None = None,
    bms_slug: str | None = None,
) -> str:
    """Return a clean BookMyShow-style movie slug without any trailing TMDB ID."""
    if isinstance(bms_slug, str) and bms_slug.strip():
        cleaned = re.sub(r"[^a-z0-9-]+", "-", bms_slug.strip().lower()).strip("-")
        if cleaned:
            return cleaned

    if isinstance(slug, str) and slug.strip():
        stripped = re.sub(r"-\d+$", "", slug.strip().lower()).strip("-")
        if stripped:
            return stripped

    raw_title = (title or "movie").strip()
    normalized = (
        unicodedata.normalize("NFKD", raw_title)
        .encode("ascii", "ignore")
        .decode("ascii")
    )
    fallback = re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-")
    return fallback or "movie"


def build_bookmyshow_movie_url(
    *,
    movie_title: str | None = None,
    slug: str | None = None,
    bms_slug: str | None = None,
    bms_movie_code: str | None = None,
    bms_movie_url: str | None = None,
    bms_event_url: str | None = None,
    bms_showtime_url: str | None = None,
    show_date: str | None = None,
    venue_name: str | None = None,
    venue_bms_url: str | None = None,
) -> tuple[str, str]:
    """Resolve a verified BookMyShow movie showtimes URL, or safe Coimbatore explore fallback (never 404 guesses)."""
    yyyymmdd: str | None = None
    if show_date and show_date.strip():
        try:
            yyyymmdd = date.fromisoformat(show_date.strip()).strftime("%Y%m%d")
        except ValueError:
            yyyymmdd = None

    def _apply_date(url_val: str) -> str:
        clean_url = url_val.strip()
        if yyyymmdd and "/buytickets/" in clean_url.lower():
            if re.search(r"/\d{8}/?$", clean_url):
                return re.sub(r"/\d{8}/?$", f"/{yyyymmdd}", clean_url)
            if clean_url.rstrip("/").endswith("-MT") or re.search(
                r"/[A-Z0-9]{3,6}/?$", clean_url
            ):
                return f"{clean_url.rstrip('/')}/{yyyymmdd}"
        return clean_url

    # 1. Explicit verified movie+showtime deep-link carrying a real BMS ET event code
    if is_verified_bms_movie_url(bms_showtime_url):
        return _apply_date(bms_showtime_url), "showtime_deep_link"  # type: ignore[arg-type]

    # 2. Explicit verified stored `bms_movie_url` / `bms_event_url` carrying an ET event code
    for direct_url in (bms_movie_url, bms_event_url):
        if is_verified_bms_movie_url(direct_url):
            return _apply_date(direct_url), "movie_coimbatore_event"  # type: ignore[arg-type]

    # 3. Verified `bms_movie_code` (ET00...) -> construct real BookMyShow Coimbatore showtimes URL
    et_code = extract_verified_bms_et_code(bms_movie_code)
    clean_slug = clean_bms_movie_slug(movie_title, slug, bms_slug)
    if et_code:
        if yyyymmdd:
            return (
                f"https://in.bookmyshow.com/buytickets/{clean_slug}-coimbatore/movie-coim-{et_code}-MT/{yyyymmdd}",
                "movie_coimbatore_buytickets",
            )
        return (
            f"https://in.bookmyshow.com/movies/coimbatore/{clean_slug}/{et_code}",
            "movie_coimbatore_event",
        )

    # 4. Safe fallback when no verified BookMyShow ET code/URL exists: never guess 404 /buytickets/ URLs
    return BOOKMYSHOW_EXPLORE_URL, "movie_coimbatore_explore_fallback"


def _ft_to_m(ft: float) -> float:
    return round(ft * FT_TO_M, 2)


def _screen(
    name: str,
    capacity: int,
    *,
    width_m: float = 14.5,
    height_m: float = 6.2,
    projection_type: str = "standard_2d",
    projection_label: str = "Digital 4K",
    audio_system: str = "Dolby 7.1",
    fmt: str = "2D",
    has_recliners: bool = False,
    capacity_verified: bool = True,
) -> dict[str, Any]:
    return {
        "name": name,
        "capacity": capacity,
        "capacity_verified": capacity_verified,
        "screen_width_m": round(width_m, 2),
        "screen_height_m": round(height_m, 2),
        "projection_type": projection_type,
        "projection_label": projection_label,
        "audio_system": audio_system,
        "format": fmt,
        "has_recliners": has_recliners,
        "layout_source": "estimated_from_specs",
    }


COIMBATORE_CINEMAS: tuple[dict[str, Any], ...] = (
    {
        "name": "Broadway Cinemas",
        "area": "Peelamedu",
        "address": "Peelamedu, Avinashi Road - 641014",
        "bms_venue_code": "BWCB",
        "formats_supported": ["2D", "DOLBY_2D", "3D", "SCREENX"],
        "projection_type": "laser_high_brightness",
        "has_wheelchair_ramp": True,
        "has_elevator": True,
        "has_accessible_restroom": True,
        "cc_hardware_type": "under_screen",
        "has_ad_headphones": True,
        "screens": [
            _screen(
                "Screen 01 - IMAX",
                410,
                width_m=_ft_to_m(71.1),
                height_m=_ft_to_m(37.3),
                projection_type="laser_high_brightness",
                projection_label="XT Laser 4K (1.90:1)",
                audio_system="IMAX 12.1",
                fmt="2D",
            ),
            _screen(
                "Screen 02 - GOLD",
                70,
                width_m=11.5,
                height_m=4.9,
                projection_type="laser_high_brightness",
                projection_label="Barco RGB Laser",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
                has_recliners=True,
            ),
            _screen(
                "Screen 03",
                70,
                width_m=11.5,
                height_m=4.9,
                projection_type="laser_high_brightness",
                projection_label="Barco RGB Laser",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
            _screen(
                "Screen 04",
                160,
                width_m=14.0,
                height_m=6.0,
                projection_type="laser_high_brightness",
                projection_label="Barco RGB Laser",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
            _screen(
                "Screen 05 - EPIQ",
                423,
                width_m=_ft_to_m(70.0),
                height_m=_ft_to_m(37.0),
                projection_type="laser_high_brightness",
                projection_label="4K RGB Laser",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
            _screen(
                "Screen 06",
                150,
                width_m=13.5,
                height_m=5.8,
                projection_type="laser_high_brightness",
                projection_label="Barco RGB Laser",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
                capacity_verified=False,
            ),
            _screen(
                "Screen 07",
                223,
                width_m=15.0,
                height_m=6.4,
                projection_type="laser_high_brightness",
                projection_label="Barco RGB Laser",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
            _screen(
                "Screen 08",
                219,
                width_m=15.0,
                height_m=6.4,
                projection_type="laser_high_brightness",
                projection_label="Barco RGB Laser",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
            _screen(
                "Screen 09",
                228,
                width_m=15.2,
                height_m=6.5,
                projection_type="laser_high_brightness",
                projection_label="Barco RGB Laser",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
        ],
    },
    {
        "name": "PVR Cinemas: Brookefields Mall",
        "area": "Brookefields",
        "address": "Brookefields Mall - 641001",
        "bms_venue_code": "PBMC",
        "formats_supported": ["2D", "DOLBY_2D", "3D"],
        "projection_type": "laser_high_brightness",
        "has_wheelchair_ramp": True,
        "has_elevator": True,
        "has_accessible_restroom": True,
        "cc_hardware_type": "under_screen",
        "has_ad_headphones": True,
        "screens": [
            _screen(
                "Audi 1",
                268,
                width_m=15.5,
                height_m=6.6,
                projection_type="standard_2d",
                projection_label="4K Xenon",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
            _screen(
                "Audi 2",
                194,
                width_m=14.0,
                height_m=6.0,
                projection_type="standard_2d",
                projection_label="Digital Projection",
                audio_system="Dolby 7.1",
                fmt="2D",
            ),
            _screen(
                "Audi 3",
                196,
                width_m=14.0,
                height_m=6.0,
                projection_type="standard_2d",
                projection_label="Digital Projection",
                audio_system="Dolby 7.1",
                fmt="2D",
            ),
            _screen(
                "Audi 4",
                184,
                width_m=13.8,
                height_m=5.9,
                projection_type="standard_2d",
                projection_label="Digital Projection",
                audio_system="Dolby 7.1",
                fmt="2D",
            ),
            _screen(
                "Audi 5",
                293,
                width_m=16.0,
                height_m=6.8,
                projection_type="standard_2d",
                projection_label="4K Digital",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
            _screen(
                "P[XL]",
                426,
                width_m=_ft_to_m(57.0),
                height_m=_ft_to_m(24.0),
                projection_type="laser_high_brightness",
                projection_label="4K Laser",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
        ],
    },
    {
        "name": "Karpagam Grandplex",
        "area": "Sundarapuram",
        "address": "Pollachi Main Rd, Sundarapuram - 641023",
        "bms_venue_code": "KGNR",
        "formats_supported": ["2D", "DOLBY_2D"],
        "projection_type": "laser_high_brightness",
        "has_wheelchair_ramp": True,
        "has_elevator": False,
        "has_accessible_restroom": True,
        "cc_hardware_type": "none",
        "has_ad_headphones": False,
        "screens": [
            _screen(
                "Screen 1 - EPIQ",
                259,
                width_m=_ft_to_m(50.0),
                height_m=_ft_to_m(21.3),
                projection_type="laser_high_brightness",
                projection_label="4K Laser",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
            _screen(
                "Screen 2",
                87,
                width_m=_ft_to_m(18.0),
                height_m=_ft_to_m(8.0),
                projection_type="laser_high_brightness",
                projection_label="2K Laser",
                audio_system="Dolby 7.1",
                fmt="2D",
            ),
            _screen(
                "Screen 3",
                152,
                width_m=_ft_to_m(36.0),
                height_m=_ft_to_m(15.3),
                projection_type="standard_2d",
                projection_label="Digital Projection",
                audio_system="Dolby 7.1",
                fmt="2D",
            ),
            _screen(
                "Screen 4",
                137,
                width_m=_ft_to_m(36.0),
                height_m=_ft_to_m(15.3),
                projection_type="standard_2d",
                projection_label="Digital Projection",
                audio_system="Dolby 7.1",
                fmt="2D",
            ),
            _screen(
                "Screen 5 - EPIQ LUXON LED",
                415,
                width_m=_ft_to_m(61.0),
                height_m=_ft_to_m(26.0),
                projection_type="dolby_vision",
                projection_label="HDR LED",
                audio_system="Dolby Atmos",
                fmt="DOLBY_2D",
            ),
        ],
    },
    {
        "name": "Cinepolis: Fun Republic Mall",
        "area": "Peelamedu",
        "address": "Peelamedu, Avinashi Road - 641004",
        "bms_venue_code": "FNCO",
        "formats_supported": ["2D", "DOLBY_2D", "3D"],
        "projection_type": "laser_high_brightness",
        "has_wheelchair_ramp": True,
        "has_elevator": True,
        "has_accessible_restroom": True,
        "cc_hardware_type": "stand",
        "has_ad_headphones": False,
        "screens": [
            _screen("Audi 1", 218, width_m=14.8, height_m=6.3, projection_type="laser_high_brightness", projection_label="4K Laser", audio_system="Dolby Atmos", fmt="DOLBY_2D"),
            _screen("Audi 2", 212, width_m=14.6, height_m=6.2, projection_type="standard_2d", projection_label="2K/4K Digital", audio_system="Dolby 7.1", fmt="2D"),
            _screen("Audi 3", 349, width_m=17.0, height_m=7.2, projection_type="laser_high_brightness", projection_label="4K Laser", audio_system="Dolby Atmos", fmt="DOLBY_2D"),
            _screen("Audi 4", 181, width_m=13.8, height_m=5.9, projection_type="standard_2d", projection_label="2K/4K Digital", audio_system="Dolby 7.1", fmt="2D"),
            _screen("Audi 5", 159, width_m=13.2, height_m=5.6, projection_type="standard_2d", projection_label="2K/4K Digital", audio_system="Dolby 7.1", fmt="2D"),
        ],
    },
    {
        "name": "INOX: Prozone Mall",
        "area": "Saravanampatty",
        "address": "Sathy Road, Saravanampatty - 641035",
        "bms_venue_code": "INPT",
        "formats_supported": ["2D", "DOLBY_2D", "3D"],
        "projection_type": "laser_high_brightness",
        "has_wheelchair_ramp": True,
        "has_elevator": True,
        "has_accessible_restroom": True,
        "cc_hardware_type": "stand",
        "has_ad_headphones": False,
        "screens": [
            _screen("Audi 1", 170, width_m=13.5, height_m=5.8, projection_type="standard_2d", projection_label="Digital 4K", audio_system="Dolby 7.1", fmt="2D"),
            _screen("Audi 2", 246, width_m=15.0, height_m=6.4, projection_type="laser_high_brightness", projection_label="4K Laser", audio_system="Dolby Atmos", fmt="DOLBY_2D"),
            _screen("Audi 3", 316, width_m=16.5, height_m=7.0, projection_type="laser_high_brightness", projection_label="4K Laser", audio_system="Dolby Atmos", fmt="DOLBY_2D"),
            _screen("Audi 4", 209, width_m=14.4, height_m=6.1, projection_type="standard_2d", projection_label="Digital 4K", audio_system="Dolby 7.1", fmt="2D"),
            _screen("Audi 5", 170, width_m=13.5, height_m=5.8, projection_type="standard_2d", projection_label="Digital 4K", audio_system="Dolby 7.1", fmt="2D"),
            _screen("Audi 6", 176, width_m=13.6, height_m=5.8, projection_type="standard_2d", projection_label="Digital 4K", audio_system="Dolby 7.1", fmt="2D"),
            _screen("Audi 7", 196, width_m=14.0, height_m=6.0, projection_type="standard_2d", projection_label="Digital 4K", audio_system="Dolby 7.1", fmt="2D"),
            _screen("Audi 8", 286, width_m=15.8, height_m=6.7, projection_type="laser_high_brightness", projection_label="4K Laser", audio_system="Dolby Atmos", fmt="DOLBY_2D"),
            _screen("Audi 9", 289, width_m=15.8, height_m=6.7, projection_type="standard_2d", projection_label="Digital 4K", audio_system="Dolby 7.1", fmt="2D", capacity_verified=False),
        ],
    },
    {
        "name": "KG Cinemas",
        "area": "Race Course",
        "address": "Race Course Road, Gopalapuram - 641018",
        "bms_venue_code": "KGCM",
        "formats_supported": ["2D", "DOLBY_2D", "3D"],
        "projection_type": "dolby_vision",
        "has_wheelchair_ramp": True,
        "has_elevator": False,
        "has_accessible_restroom": True,
        "cc_hardware_type": "none",
        "has_ad_headphones": False,
        "screens": [
            _screen("ANTARAA", 220, width_m=15.2, height_m=6.5, projection_type="dolby_vision", projection_label="4K Laser", audio_system="Dolby Atmos", fmt="DOLBY_2D", has_recliners=True, capacity_verified=False),
            _screen("PALLAVI", 200, width_m=14.8, height_m=6.3, projection_type="standard_2d", projection_label="4K Digital", audio_system="Dolby Atmos", fmt="DOLBY_2D", has_recliners=True, capacity_verified=False),
            _screen("Screen 2 - Thanam", 180, width_m=14.2, height_m=6.0, projection_type="standard_2d", projection_label="Digital Projection", audio_system="Dolby 7.1", fmt="2D", has_recliners=True, capacity_verified=False),
            _screen("Screen 3 - Ragam", 160, width_m=13.6, height_m=5.8, projection_type="standard_2d", projection_label="Digital Projection", audio_system="Dolby 7.1", fmt="2D", has_recliners=True, capacity_verified=False),
        ],
    },
    {
        "name": "Miraj Cinemas: SRK Mall",
        "area": "Trichy Road",
        "address": "Kamachipuram, Trichy Road - 641016",
        "bms_venue_code": "MSCB",
        "formats_supported": ["2D", "3D"],
        "projection_type": "standard_2d",
        "has_wheelchair_ramp": True,
        "has_elevator": True,
        "has_accessible_restroom": False,
        "cc_hardware_type": "none",
        "has_ad_headphones": False,
        "screens": [
            _screen("Audi 1", 334, width_m=16.5, height_m=7.0, projection_type="standard_2d", projection_label="4K Digital", audio_system="Dolby Atmos", fmt="DOLBY_2D"),
            _screen("Audi 2", 290, width_m=15.8, height_m=6.7, projection_type="standard_2d", projection_label="Digital 2K", audio_system="Dolby 7.1", fmt="2D"),
            _screen("Audi 3", 211, width_m=14.4, height_m=6.1, projection_type="standard_2d", projection_label="Digital 2K", audio_system="Dolby 7.1", fmt="2D"),
            _screen("Audi 4", 211, width_m=14.4, height_m=6.1, projection_type="standard_2d", projection_label="Digital 2K", audio_system="Dolby 7.1", fmt="2D"),
            _screen("Audi 5", 211, width_m=14.4, height_m=6.1, projection_type="standard_2d", projection_label="Digital 2K", audio_system="Dolby 7.1", fmt="2D"),
        ],
    },
    {
        "name": "Karpagam Theatres",
        "area": "Gandhipuram",
        "address": "Dr Rajendra Prasad Rd, Gandhipuram - 641012",
        "bms_venue_code": "KTCO",
        "formats_supported": ["2D", "DOLBY_2D"],
        "projection_type": "standard_2d",
        "has_wheelchair_ramp": True,
        "has_elevator": False,
        "has_accessible_restroom": False,
        "cc_hardware_type": "none",
        "has_ad_headphones": False,
        "screens": [
            _screen("Ganga", 420, width_m=18.0, height_m=7.6, projection_type="standard_2d", projection_label="4K Digital", audio_system="Dolby Atmos", fmt="DOLBY_2D", capacity_verified=False),
            _screen("Yamuna", 320, width_m=16.0, height_m=6.8, projection_type="standard_2d", projection_label="Digital 2K", audio_system="Dolby 7.1", fmt="2D", capacity_verified=False),
            _screen("Kaveri", 240, width_m=14.5, height_m=6.2, projection_type="standard_2d", projection_label="Digital 2K", audio_system="Dolby 7.1", fmt="2D", capacity_verified=False),
        ],
    },
    {
        "name": "Sri Murugan Cinemas A/C 4K Dolby Atmos",
        "area": "Thudiyalur",
        "address": "Mettupalayam Main Rd, Thudiyalur - 641034",
        "bms_venue_code": "MRGN",
        "formats_supported": ["2D", "DOLBY_2D", "3D"],
        "projection_type": "laser_high_brightness",
        "has_wheelchair_ramp": True,
        "has_elevator": False,
        "has_accessible_restroom": True,
        "cc_hardware_type": "none",
        "has_ad_headphones": False,
        "screens": [
            _screen("Main Screen", 300, width_m=16.0, height_m=6.8, projection_type="laser_high_brightness", projection_label="4K Laser", audio_system="Dolby Atmos", fmt="DOLBY_2D", capacity_verified=False),
        ],
    },
    {
        "name": "Cosmo Cinemas",
        "area": "Udayampalayam",
        "address": "Udayampalayam - 641028",
        "bms_venue_code": "CCPL",
        "formats_supported": ["2D"],
        "projection_type": "standard_2d",
        "has_wheelchair_ramp": False,
        "has_elevator": False,
        "has_accessible_restroom": False,
        "cc_hardware_type": "none",
        "has_ad_headphones": False,
        "screens": [
            _screen("Main Screen", 220, width_m=14.0, height_m=6.0, projection_type="standard_2d", projection_label="Digital 2K", audio_system="Dolby 7.1", fmt="2D", capacity_verified=False),
        ],
    },
    {
        "name": "Kalpana Theatre 4K",
        "area": "Kavundampalayam",
        "address": "Kavundampalayam - 641030",
        "bms_venue_code": "SSKC",
        "formats_supported": ["2D", "DOLBY_2D"],
        "projection_type": "laser_high_brightness",
        "has_wheelchair_ramp": True,
        "has_elevator": False,
        "has_accessible_restroom": False,
        "cc_hardware_type": "none",
        "has_ad_headphones": False,
        "screens": [
            _screen("Main Screen", 260, width_m=15.0, height_m=6.4, projection_type="laser_high_brightness", projection_label="4K Laser", audio_system="Dolby 7.1", fmt="DOLBY_2D", capacity_verified=False),
        ],
    },
)

CINEMA_META_BY_NAME: dict[str, dict[str, Any]] = {
    item["name"]: item for item in COIMBATORE_CINEMAS
}

SLOT_DEFINITIONS: tuple[tuple[str, int, int, str], ...] = (
    ("morning", 10, 15, "10:15 AM"),
    ("matinee", 13, 45, "01:45 PM"),
    ("evening", 16, 30, "04:30 PM"),
    ("prime", 19, 15, "07:15 PM"),
    ("night", 22, 0, "10:00 PM"),
)


def build_demo_slots_for_screen(
    *,
    movie_id: UUID | str,
    venue_name: str,
    screen: dict[str, Any],
    target_date: date,
) -> list[dict[str, Any]]:
    """Build deterministic demo showtime slots for one specific screen on a date."""
    meta = CINEMA_META_BY_NAME.get(venue_name, {})
    digest = hashlib.sha256(
        f"{movie_id}:{venue_name}:{screen['name']}:{target_date.isoformat()}".encode("utf-8")
    ).digest()

    # Select 3-4 showtime slots per screen deterministically
    if digest[0] % 3 == 0:
        slot_indices = (0, 2, 3, 4)
    elif digest[0] % 3 == 1:
        slot_indices = (1, 3, 4)
    else:
        slot_indices = (0, 1, 3)

    default_fmt = screen.get("format") or "2D"
    supported = meta.get("formats_supported") or [default_fmt]

    slots: list[dict[str, Any]] = []
    for idx, slot_idx in enumerate(slot_indices):
        _, hour, minute, label = SLOT_DEFINITIONS[slot_idx]
        minute_shift = (digest[idx + 1] % 3) * 5
        start_dt = datetime.combine(
            target_date,
            time(hour=hour, minute=(minute + minute_shift) % 60),
            tzinfo=IST_TZ,
        )
        fmt = default_fmt if idx < 2 or default_fmt not in ("2D",) else supported[(digest[idx + 5]) % len(supported)]
        formatted_time = start_dt.strftime("%I:%M %p").lstrip("0")
        slots.append(
            {
                "start_time": start_dt,
                "show_time_label": formatted_time or label,
                "format": fmt,
                "cc_enabled": bool(meta.get("cc_hardware_type", "none") != "none"),
                "ad_enabled": bool(meta.get("has_ad_headphones", False)),
                "is_demo": True,
            }
        )
    return slots


def pick_deterministic_screens_for_movie(
    *,
    movie_id: UUID | str,
    venue_name: str,
    screens: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Deterministically assign 1-2 specific screens in a venue for an unseeded movie."""
    if not screens:
        return []
    if len(screens) == 1:
        return [screens[0]]

    digest = hashlib.sha256(f"{movie_id}:{venue_name}".encode("utf-8")).digest()
    first_idx = digest[0] % len(screens)
    picked = [screens[first_idx]]
    if len(screens) >= 4:
        second_idx = (first_idx + 1 + (digest[1] % (len(screens) - 1))) % len(screens)
        if second_idx != first_idx:
            picked.append(screens[second_idx])
    picked.sort(key=lambda s: int(s.get("screen_number") or 0))
    return picked


def assign_movies_to_theatre_screens(
    *,
    movies: list[dict[str, Any]],
    venue_name: str,
    screens: list[dict[str, Any]],
) -> dict[int, list[dict[str, Any]]]:
    """Map active movies cleanly to numbered screens (`screen_index -> [movie_rows]`).

    Ensures each theatre showcases only its scheduled subset of Coimbatore movies
    and each screen maps to 1-2 movies rather than broadcasting one film on all screens.
    """
    if not screens or not movies:
        return {}

    num_screens = len(screens)
    mapping: dict[int, list[dict[str, Any]]] = {idx: [] for idx in range(num_screens)}

    digest = hashlib.sha256(venue_name.encode("utf-8")).digest()

    if num_screens == 1:
        # Single-screen venue rotates 2 deterministic active movies
        start_idx = digest[0] % len(movies)
        mapping[0].append(movies[start_idx])
        if len(movies) > 1:
            second_idx = (start_idx + 1 + (digest[1] % (len(movies) - 1))) % len(movies)
            mapping[0].append(movies[second_idx])
        return mapping

    # Large/medium multiplexes rotate across active films with venue-specific ordering
    # so different Coimbatore theatres feature distinct lineups while Broadway/major halls
    # give prominent releases at most 2 screens (never all 6-9 screens).
    offset = 0 if "Broadway" in venue_name else (digest[0] % len(movies))
    rotated = movies[offset:] + movies[:offset]
    pool_limit = min(len(rotated), max(num_screens, 4))
    pool = rotated[:pool_limit]

    for s_idx in range(num_screens):
        primary = pool[s_idx % len(pool)]
        mapping[s_idx].append(primary)

    return mapping


async def ensure_auditorium_columns(db: AsyncSession) -> bool:
    """Idempotently ensure screen-level, BMS slug/url, and index columns exist.

    Returns True if `screen_number` migration was newly applied and existing demo
    showtimes should be refreshed cleanly to reflect exact screen-to-movie mapping.
    """
    await db.execute(
        text(
            """
            ALTER TABLE movies
                ADD COLUMN IF NOT EXISTS bms_slug varchar(255),
                ADD COLUMN IF NOT EXISTS bms_event_url text,
                ADD COLUMN IF NOT EXISTS bms_movie_url text
            """
        )
    )
    await db.execute(
        text(
            """
            ALTER TABLE venues
                ADD COLUMN IF NOT EXISTS bms_venue_url text
            """
        )
    )
    await db.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS movie_venue_bms_links (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                movie_id uuid NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
                venue_id uuid NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
                bms_showtime_url text NOT NULL,
                bms_movie_code varchar(40),
                bms_venue_code varchar(20),
                updated_at timestamptz NOT NULL DEFAULT now(),
                UNIQUE (movie_id, venue_id)
            )
            """
        )
    )
    await db.execute(
        text(
            """
            CREATE INDEX IF NOT EXISTS idx_movie_venue_bms_lookup
                ON movie_venue_bms_links (movie_id, venue_id)
            """
        )
    )
    await db.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS upcoming_movies (
                tmdb_id integer PRIMARY KEY,
                title text NOT NULL,
                slug varchar(255) NOT NULL,
                language varchar(24) NOT NULL,
                release_date date,
                poster_url text,
                backdrop_url text,
                overview text,
                genres jsonb NOT NULL DEFAULT '[]'::jsonb,
                duration_min integer,
                vote_average double precision,
                popularity double precision,
                bms_slug varchar(255),
                bms_movie_url text,
                fetched_at timestamptz NOT NULL DEFAULT now()
            )
            """
        )
    )
    await db.execute(
        text(
            """
            CREATE INDEX IF NOT EXISTS idx_upcoming_movies_release
                ON upcoming_movies (release_date ASC NULLS LAST, popularity DESC NULLS LAST)
            """
        )
    )
    await db.execute(
        text(
            """
            ALTER TABLE auditoriums
                ADD COLUMN IF NOT EXISTS screen_number integer,
                ADD COLUMN IF NOT EXISTS capacity integer,
                ADD COLUMN IF NOT EXISTS capacity_verified boolean NOT NULL DEFAULT false,
                ADD COLUMN IF NOT EXISTS audio_system varchar(80),
                ADD COLUMN IF NOT EXISTS projection_label varchar(80),
                ADD COLUMN IF NOT EXISTS has_recliners boolean NOT NULL DEFAULT false,
                ADD COLUMN IF NOT EXISTS layout_source varchar(40) NOT NULL DEFAULT 'estimated_from_specs',
                ADD COLUMN IF NOT EXISTS layout_json jsonb
            """
        )
    )
    await db.execute(
        text(
            """
            UPDATE movies
            SET bms_slug = NULLIF(REGEXP_REPLACE(slug, '-[0-9]+$', ''), '')
            WHERE bms_slug IS NULL
              AND slug IS NOT NULL
            """
        )
    )
    # Remove any legacy guessed BMS URLs lacking a real ET event code to avoid 404 links
    await db.execute(
        text(
            """
            UPDATE movies
            SET bms_movie_url = NULL
            WHERE bms_movie_url IS NOT NULL
              AND bms_movie_url !~* 'ET[0-9]{6,12}'
            """
        )
    )
    await db.execute(
        text(
            """
            UPDATE upcoming_movies
            SET bms_movie_url = NULL
            WHERE bms_movie_url IS NOT NULL
              AND bms_movie_url !~* 'ET[0-9]{6,12}'
            """
        )
    )
    await db.execute(
        text(
            """
            UPDATE showtimes
            SET bms_showtime_url = :fallback_url
            WHERE bms_showtime_url IS NOT NULL
              AND bms_showtime_url !~* 'ET[0-9]{6,12}'
              AND bms_showtime_url <> :fallback_url
            """
        ),
        {"fallback_url": BOOKMYSHOW_EXPLORE_URL},
    )
    await db.execute(
        text(
            """
            CREATE INDEX IF NOT EXISTS idx_movies_active_release
                ON movies (is_active, release_date DESC, title)
            """
        )
    )
    await db.execute(
        text(
            """
            CREATE INDEX IF NOT EXISTS idx_auditoriums_venue_screen
                ON auditoriums (venue_id, screen_number, name)
            """
        )
    )
    await db.execute(
        text(
            """
            CREATE INDEX IF NOT EXISTS idx_showtimes_movie_aud_time
                ON showtimes (movie_id, auditorium_id, start_time)
                WHERE is_active = TRUE
            """
        )
    )
    await db.execute(
        text(
            """
            CREATE INDEX IF NOT EXISTS idx_showtimes_aud_time
                ON showtimes (auditorium_id, start_time)
                WHERE is_active = TRUE
            """
        )
    )
    missing_screen_nums = (
        await db.execute(
            text(
                """
                SELECT EXISTS (
                    SELECT 1
                    FROM auditoriums a
                    JOIN venues v ON v.id = a.venue_id
                    WHERE v.city_code = 'COIMBATORE'
                      AND a.screen_number IS NULL
                )
                """
            )
        )
    ).scalar_one()

    today_ist = datetime.now(IST_TZ).date()
    has_legacy_broadcast_showtimes = (
        await db.execute(
            text(
                """
                SELECT (
                    (SELECT COUNT(*) FROM movies WHERE is_active = TRUE) >= 5
                    AND EXISTS (
                        SELECT 1
                        FROM showtimes s
                        JOIN auditoriums a ON a.id = s.auditorium_id
                        JOIN venues v ON v.id = a.venue_id
                        WHERE v.city_code = 'COIMBATORE'
                          AND (s.start_time AT TIME ZONE 'Asia/Kolkata')::date >= :today_ist
                        GROUP BY v.id, s.movie_id, (s.start_time AT TIME ZONE 'Asia/Kolkata')::date
                        HAVING COUNT(DISTINCT a.id) >= 5
                    )
                )
                """
            ),
            {"today_ist": today_ist},
        )
    ).scalar_one()

    return bool(missing_screen_nums or has_legacy_broadcast_showtimes)


async def seed_coimbatore_data(
    db: AsyncSession | None = None,
    *,
    seed_showtimes: bool = True,
) -> dict[str, int]:
    """Idempotently seed all 11 Coimbatore venues, their real screens, and demo showtimes."""
    if db is not None:
        return await _seed_with_session(db, seed_showtimes=seed_showtimes)

    async with AsyncSessionLocal() as session:
        return await _seed_with_session(session, seed_showtimes=seed_showtimes)


async def _seed_with_session(
    db: AsyncSession,
    *,
    seed_showtimes: bool,
) -> dict[str, int]:
    needs_screen_mapping_refresh = await ensure_auditorium_columns(db)

    existing_venues_rows = (
        await db.execute(
            text(
                """
                SELECT
                    v.id,
                    v.name,
                    v.bms_venue_code,
                    v.bms_venue_url,
                    COUNT(a.id) AS aud_count
                FROM venues v
                LEFT JOIN auditoriums a ON a.venue_id = v.id
                WHERE v.city_code = 'COIMBATORE'
                GROUP BY v.id, v.name, v.bms_venue_code, v.bms_venue_url
                ORDER BY COUNT(a.id) DESC, (v.bms_venue_code IS NULL) ASC, v.id ASC
                """
            )
        )
    ).mappings().all()
    venue_id_by_name: dict[str, UUID] = {}
    existing_codes_by_name: dict[str, str | None] = {}
    existing_urls_by_name: dict[str, str | None] = {}
    for row in existing_venues_rows:
        v_name = row["name"]
        if v_name not in venue_id_by_name:
            venue_id_by_name[v_name] = row["id"]
            existing_codes_by_name[v_name] = row["bms_venue_code"]
            existing_urls_by_name[v_name] = row["bms_venue_url"]

    venues_inserted = 0
    for cinema in COIMBATORE_CINEMAS:
        name = cinema["name"]
        verified_code = cinema["bms_venue_code"]
        verified_url = build_bookmyshow_venue_url(name)
        if name in venue_id_by_name:
            if (
                verified_code and existing_codes_by_name.get(name) != verified_code
            ) or (verified_url and existing_urls_by_name.get(name) != verified_url):
                await db.execute(
                    text(
                        """
                        UPDATE venues
                        SET bms_venue_code = COALESCE(:code, bms_venue_code),
                            bms_venue_url = COALESCE(:url, bms_venue_url)
                        WHERE id = :id
                        """
                    ),
                    {
                        "code": verified_code,
                        "url": verified_url,
                        "id": venue_id_by_name[name],
                    },
                )
            continue

        inserted = (
            await db.execute(
                text(
                    """
                    INSERT INTO venues (
                        name,
                        city_code,
                        bms_venue_code,
                        bms_venue_url,
                        has_wheelchair_ramp,
                        has_elevator,
                        has_accessible_restroom,
                        cc_hardware_type,
                        has_ad_headphones,
                        data_source
                    )
                    VALUES (
                        :name,
                        'COIMBATORE',
                        :bms_venue_code,
                        :bms_venue_url,
                        :has_wheelchair_ramp,
                        :has_elevator,
                        :has_accessible_restroom,
                        :cc_hardware_type,
                        :has_ad_headphones,
                        'demo_sample'
                    )
                    RETURNING id
                    """
                ),
                {
                    "name": name,
                    "bms_venue_code": verified_code,
                    "bms_venue_url": verified_url,
                    "has_wheelchair_ramp": cinema["has_wheelchair_ramp"],
                    "has_elevator": cinema["has_elevator"],
                    "has_accessible_restroom": cinema["has_accessible_restroom"],
                    "cc_hardware_type": cinema["cc_hardware_type"],
                    "has_ad_headphones": cinema["has_ad_headphones"],
                },
            )
        ).scalar_one()
        venue_id_by_name[name] = inserted
        venues_inserted += 1

    # Sync real per-theatre screens; remove legacy placeholder "Screen 1" rows
    existing_aud_rows = (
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
                    a.projection_type,
                    a.projection_label,
                    a.audio_system,
                    a.has_recliners,
                    a.capacity,
                    a.capacity_verified,
                    a.layout_source
                FROM auditoriums a
                JOIN venues v ON v.id = a.venue_id
                WHERE v.city_code = 'COIMBATORE'
                """
            )
        )
    ).mappings().all()

    auds_by_venue_and_name: dict[tuple[UUID, str], dict[str, Any]] = {}
    legacy_ids_to_delete: list[UUID] = []
    for row in existing_aud_rows:
        key = (row["venue_id"], row["name"])
        if row["name"] == "Screen 1" or key in auds_by_venue_and_name:
            legacy_ids_to_delete.append(row["id"])
        else:
            auds_by_venue_and_name[key] = dict(row)

    if legacy_ids_to_delete:
        await db.execute(
            text("DELETE FROM auditoriums WHERE id = ANY(:ids)"),
            {"ids": legacy_ids_to_delete},
        )

    auditoriums_inserted = 0
    auditorium_map: dict[tuple[UUID, str], UUID] = {}
    for cinema in COIMBATORE_CINEMAS:
        venue_id = venue_id_by_name[cinema["name"]]
        for screen_number, scr in enumerate(cinema["screens"], start=1):
            key = (venue_id, scr["name"])
            if key in auds_by_venue_and_name:
                existing = auds_by_venue_and_name[key]
                aud_id = existing["id"]
                is_exact = existing.get("layout_source") == "exact_verified"
                specs_differ = (
                    existing.get("screen_number") != screen_number
                    or abs(float(existing.get("screen_width_m") or 0) - float(scr["screen_width_m"])) > 0.01
                    or abs(float(existing.get("screen_height_m") or 0) - float(scr["screen_height_m"])) > 0.01
                    or (existing.get("projection_type") or "") != scr["projection_type"]
                    or (existing.get("projection_label") or "") != scr["projection_label"]
                    or (existing.get("audio_system") or "") != scr["audio_system"]
                    or bool(existing.get("has_recliners")) != bool(scr["has_recliners"])
                    or (not is_exact and (
                        int(existing.get("capacity") or 0) != int(scr["capacity"])
                        or bool(existing.get("capacity_verified")) != bool(scr["capacity_verified"])
                    ))
                )
                if specs_differ:
                    await db.execute(
                        text(
                            """
                            UPDATE auditoriums
                            SET screen_number = :screen_number,
                                screen_width_m = :screen_width_m,
                                screen_height_m = :screen_height_m,
                                projection_type = :projection_type,
                                projection_label = :projection_label,
                                audio_system = :audio_system,
                                has_recliners = :has_recliners,
                                capacity = CASE WHEN layout_source = 'exact_verified' THEN capacity ELSE :capacity END,
                                capacity_verified = CASE WHEN layout_source = 'exact_verified' THEN true ELSE :capacity_verified END
                            WHERE id = :id
                            """
                        ),
                        {
                            "id": aud_id,
                            "screen_number": screen_number,
                            "screen_width_m": scr["screen_width_m"],
                            "screen_height_m": scr["screen_height_m"],
                            "projection_type": scr["projection_type"],
                            "projection_label": scr["projection_label"],
                            "audio_system": scr["audio_system"],
                            "has_recliners": scr["has_recliners"],
                            "capacity": scr["capacity"],
                            "capacity_verified": scr["capacity_verified"],
                        },
                    )
                auditorium_map[key] = aud_id
                continue

            aud_id = (
                await db.execute(
                    text(
                        """
                        INSERT INTO auditoriums (
                            venue_id,
                            name,
                            screen_number,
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
                            exit_led_side,
                            capacity,
                            capacity_verified,
                            audio_system,
                            projection_label,
                            has_recliners,
                            layout_source
                        )
                        VALUES (
                            :venue_id,
                            :name,
                            :screen_number,
                            :screen_width_m,
                            :screen_height_m,
                            1.80,
                            4.5,
                            1.12,
                            0.25,
                            0.60,
                            10,
                            12,
                            'G',
                            :projection_type,
                            'both',
                            :capacity,
                            :capacity_verified,
                            :audio_system,
                            :projection_label,
                            :has_recliners,
                            'estimated_from_specs'
                        )
                        RETURNING id
                        """
                    ),
                    {
                        "venue_id": venue_id,
                        "name": scr["name"],
                        "screen_number": screen_number,
                        "screen_width_m": scr["screen_width_m"],
                        "screen_height_m": scr["screen_height_m"],
                        "projection_type": scr["projection_type"],
                        "capacity": scr["capacity"],
                        "capacity_verified": scr["capacity_verified"],
                        "audio_system": scr["audio_system"],
                        "projection_label": scr["projection_label"],
                        "has_recliners": scr["has_recliners"],
                    },
                )
            ).scalar_one()
            auditorium_map[key] = aud_id
            auditoriums_inserted += 1

    showtimes_inserted = 0
    if seed_showtimes:
        today_ist = datetime.now(IST_TZ).date()
        target_dates = [today_ist + timedelta(days=offset) for offset in range(3)]
        active_movies = [
            dict(r)
            for r in (
                await db.execute(
                    text(
                        """
                        SELECT id, title, slug, bms_slug, bms_movie_code, bms_movie_url, bms_event_url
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

        # When `screen_number` migration newly runs, replace legacy broadcast showtimes
        # (where every movie played on every screen) with exact per-screen mappings,
        # provided no `handoff_events` reference those rows.
        if needs_screen_mapping_refresh and active_movies:
            await db.execute(
                text(
                    """
                    DELETE FROM showtimes s
                    USING auditoriums a, venues v
                    WHERE s.auditorium_id = a.id
                      AND a.venue_id = v.id
                      AND v.city_code = 'COIMBATORE'
                      AND (s.start_time AT TIME ZONE 'Asia/Kolkata')::date >= :today_ist
                      AND NOT EXISTS (
                          SELECT 1 FROM handoff_events h WHERE h.showtime_id = s.id
                      )
                    """
                ),
                {"today_ist": today_ist},
            )

        existing_showtimes_count = int(
            (
                await db.execute(
                    text(
                        """
                        SELECT COUNT(*)
                        FROM showtimes s
                        JOIN auditoriums a ON a.id = s.auditorium_id
                        JOIN venues v ON v.id = a.venue_id
                        WHERE v.city_code = 'COIMBATORE'
                          AND (s.start_time AT TIME ZONE 'Asia/Kolkata')::date >= :today_ist
                        """
                    ),
                    {"today_ist": today_ist},
                )
            ).scalar_one()
        )

        showtime_rows_to_insert: list[dict[str, Any]] = []
        if existing_showtimes_count == 0 and active_movies:
            for cinema in COIMBATORE_CINEMAS:
                venue_id = venue_id_by_name[cinema["name"]]
                screen_movie_map = assign_movies_to_theatre_screens(
                    movies=active_movies,
                    venue_name=cinema["name"],
                    screens=cinema["screens"],
                )
                for s_idx, scr in enumerate(cinema["screens"]):
                    auditorium_id = auditorium_map[(venue_id, scr["name"])]
                    assigned_movies = screen_movie_map.get(s_idx, [])
                    for movie in assigned_movies:
                        movie_id = movie["id"]
                        for target_date in target_dates:
                            bms_url, _ = build_bookmyshow_movie_url(
                                movie_title=movie["title"],
                                slug=movie["slug"],
                                bms_slug=movie.get("bms_slug"),
                                bms_movie_code=movie.get("bms_movie_code"),
                                bms_movie_url=movie.get("bms_movie_url"),
                                bms_event_url=movie.get("bms_event_url"),
                                show_date=target_date.isoformat(),
                                venue_name=cinema["name"],
                            )
                            for slot in build_demo_slots_for_screen(
                                movie_id=movie_id,
                                venue_name=cinema["name"],
                                screen=scr,
                                target_date=target_date,
                            ):
                                showtime_rows_to_insert.append(
                                    {
                                        "movie_id": movie_id,
                                        "auditorium_id": auditorium_id,
                                        "start_time": slot["start_time"],
                                        "format": slot["format"],
                                        "cc_enabled": slot["cc_enabled"],
                                        "ad_enabled": slot["ad_enabled"],
                                        "bms_showtime_url": (
                                            bms_url
                                            if is_verified_bms_movie_url(bms_url)
                                            else BOOKMYSHOW_EXPLORE_URL
                                        ),
                                        "is_active": True,
                                    }
                                )

        if showtime_rows_to_insert:
            await db.execute(
                text(
                    """
                    INSERT INTO showtimes (
                        movie_id,
                        auditorium_id,
                        start_time,
                        format,
                        cc_enabled,
                        ad_enabled,
                        bms_showtime_url,
                        is_active
                    )
                    VALUES (
                        :movie_id,
                        :auditorium_id,
                        :start_time,
                        :format,
                        :cc_enabled,
                        :ad_enabled,
                        :bms_showtime_url,
                        :is_active
                    )
                    """
                ),
                showtime_rows_to_insert,
            )
            showtimes_inserted = len(showtime_rows_to_insert)

    await db.commit()
    return {
        "venues_inserted": venues_inserted,
        "auditoriums_inserted": auditoriums_inserted,
        "showtimes_inserted": showtimes_inserted,
    }


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asyncio.run(seed_coimbatore_data()))
