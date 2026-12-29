"""Sync verified BookMyShow Coimbatore movie URLs (`ET00...`) into Supabase `movies`.

Designed to run locally or daily via `.github/workflows/sync-bms.yml` using
`SUPABASE_URL` and `SUPABASE_KEY`. Never crafts guessed URLs and never overwrites
existing valid URLs with empty values when BookMyShow blocks or omits a title.
"""

from __future__ import annotations

from html.parser import HTMLParser
import json
import logging
import os
from pathlib import Path
import re
import sys
from typing import Any
import unicodedata
from urllib.parse import urlsplit

from dotenv import load_dotenv
import httpx

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

if not logging.getLogger().handlers:
    logging.basicConfig(
        level=logging.INFO,
        format="%(levelname)s:%(name)s: %(message)s",
    )

logger = logging.getLogger("sync_bms_urls")

BMS_COIMBATORE_EXPLORE_URL = "https://in.bookmyshow.com/explore/movies-coimbatore"
BMS_BASE_ORIGIN = "https://in.bookmyshow.com"
_ET_CODE_RE = re.compile(r"(ET\d{6,12})", re.IGNORECASE)
_TRAILING_DATE_RE = re.compile(r"/\d{8}/?$")
_PAREN_TAG_RE = re.compile(r"\([^)]*\)")
_CHALLENGE_MARKERS = (
    "just a moment",
    "cf-turnstile",
    "cf-chl",
    "checking your browser",
    "enable javascript and cookies to continue",
    "attention required!",
    "access denied",
)


def extract_et_code(value: str | None) -> str | None:
    """Return an uppercase BookMyShow ET event code (e.g. `ET00388085`) if present."""
    if not isinstance(value, str) or not value.strip():
        return None
    match = _ET_CODE_RE.search(value.strip())
    return match.group(1).upper() if match else None


def normalize_verified_bms_base_url(raw_url: str | None) -> str | None:
    """Validate and normalize a verified BookMyShow movie URL cleanly without a hardcoded date.

    Accepts `/buytickets/...` or `/movies/...` URLs that contain a real `ET00...` code
    and strips trailing `/YYYYMMDD` from `/buytickets/` URLs so the app can append
    the user's selected date dynamically. Returns None for unverified or explore/cinema URLs.
    """
    if not isinstance(raw_url, str) or not raw_url.strip():
        return None

    candidate = raw_url.strip()
    if candidate.startswith("/"):
        candidate = f"{BMS_BASE_ORIGIN}{candidate}"

    parsed = urlsplit(candidate)
    if parsed.scheme not in ("http", "https"):
        return None

    host = (parsed.netloc or "").lower()
    if host not in ("in.bookmyshow.com", "www.bookmyshow.com"):
        return None

    path = re.sub(r"/+", "/", parsed.path or "").strip()
    low_path = path.lower()
    if "/explore/" in low_path or "/cinemas/" in low_path:
        return None
    if "/buytickets/" not in low_path and "/movies/" not in low_path:
        return None

    if extract_et_code(path) is None:
        return None

    if "/buytickets/" in low_path:
        path = _TRAILING_DATE_RE.sub("", path)

    clean_path = path.rstrip("/")
    return f"https://in.bookmyshow.com{clean_path}"


def normalize_title(title: str | None) -> str:
    """Normalize a movie title for case/punctuation-insensitive comparison."""
    if not isinstance(title, str) or not title.strip():
        return ""
    without_parens = _PAREN_TAG_RE.sub(" ", title)
    ascii_text = (
        unicodedata.normalize("NFKD", without_parens)
        .encode("ascii", "ignore")
        .decode("ascii")
    )
    cleaned = re.sub(r"[^a-z0-9]+", " ", ascii_text.lower()).strip()
    return cleaned


def _slug_tokens(text_val: str | None) -> str:
    return normalize_title(text_val).replace(" ", "-")


class _MovieAnchorParser(HTMLParser):
    """Lightweight HTML anchor extractor for verified BookMyShow movie URLs."""

    def __init__(self) -> None:
        super().__init__()
        self._active_href: str | None = None
        self._text_parts: list[str] = []
        self._attr_title: str | None = None
        self.items: list[tuple[str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if tag.lower() == "a":
            href = attr_map.get("href", "")
            if extract_et_code(href):
                self._active_href = href
                self._attr_title = attr_map.get("title") or attr_map.get("aria-label") or None
                self._text_parts = []
        elif self._active_href and tag.lower() == "img":
            alt = attr_map.get("alt", "").strip()
            if alt and not self._attr_title:
                self._attr_title = alt

    def handle_data(self, data: str) -> None:
        if self._active_href and data.strip():
            self._text_parts.append(data.strip())

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "a" and self._active_href:
            label = " ".join(self._text_parts).strip() or (self._attr_title or "")
            self.items.append((label, self._active_href))
            self._active_href = None
            self._attr_title = None
            self._text_parts = []


def _walk_json_for_bms_movies(
    node: Any,
    found: dict[str, str],
) -> None:
    """Recursively collect `{base_url: title}` entries from embedded Next.js/JSON-LD payloads."""
    if isinstance(node, dict):
        raw_url = (
            node.get("ctaUrl")
            or node.get("eventUrl")
            or node.get("url")
            or node.get("href")
        )
        raw_title = (
            node.get("eventName")
            or node.get("title")
            or node.get("name")
            or node.get("label")
        )
        if isinstance(raw_url, str) and isinstance(raw_title, str) and raw_title.strip():
            base_url = normalize_verified_bms_base_url(raw_url)
            if base_url and base_url not in found:
                found[base_url] = raw_title.strip()

        for val in node.values():
            if isinstance(val, (dict, list)):
                _walk_json_for_bms_movies(val, found)
    elif isinstance(node, list):
        for item in node:
            if isinstance(item, (dict, list)):
                _walk_json_for_bms_movies(item, found)


def extract_bms_movies_from_html(html_text: str) -> list[dict[str, str]]:
    """Extract verified `{title, bms_movie_url, et_code}` entries from BookMyShow HTML."""
    by_url: dict[str, str] = {}

    # 1. Inspect embedded `__NEXT_DATA__` or JSON-LD scripts
    for match in re.finditer(
        r"<script[^>]*(?:id=[\"']__NEXT_DATA__[\"']|type=[\"']application/ld\+json[\"'])[^>]*>(.*?)</script>",
        html_text,
        re.IGNORECASE | re.DOTALL,
    ):
        raw_json = match.group(1).strip()
        if not raw_json:
            continue
        try:
            parsed = json.loads(raw_json)
            _walk_json_for_bms_movies(parsed, by_url)
        except json.JSONDecodeError:
            continue

    # 2. Parse `<a href="...">` anchors linking to ET-coded BookMyShow movie/buytickets URLs
    parser = _MovieAnchorParser()
    parser.feed(html_text)
    for label, href in parser.items:
        base_url = normalize_verified_bms_base_url(href)
        if not base_url:
            continue
        existing = by_url.get(base_url, "")
        if len(label) > len(existing) and len(label) <= 140:
            by_url[base_url] = label

    results: list[dict[str, str]] = []
    for base_url, title in by_url.items():
        et_code = extract_et_code(base_url)
        if not et_code or not title.strip():
            continue
        results.append(
            {
                "title": title.strip(),
                "bms_movie_url": base_url,
                "bms_movie_code": et_code,
            }
        )
    return results


def match_bms_movie_to_db_rows(
    extracted: dict[str, str],
    db_movies: list[dict[str, Any]],
) -> dict[str, Any] | None:
    """Match an extracted BookMyShow movie cleanly against Supabase `movies` rows."""
    norm_bms_title = normalize_title(extracted["title"])
    bms_slug_token = _slug_tokens(extracted["title"])
    url_lower = extracted["bms_movie_url"].lower()

    # Prefer exact normalized title match first
    for row in db_movies:
        if normalize_title(row.get("title")) == norm_bms_title and norm_bms_title:
            return row

    # Secondary safe match on clean URL slug vs `movies.bms_slug`
    for row in db_movies:
        db_slug = (row.get("bms_slug") or "").strip().lower()
        if db_slug and (f"/{db_slug}/" in url_lower or f"/{db_slug}-coimbatore" in url_lower):
            return row
        if bms_slug_token and normalize_title(row.get("title")).replace(" ", "-") == bms_slug_token:
            return row

    return None


def fetch_bms_coimbatore_html(
    client: httpx.Client | None = None,
) -> tuple[str | None, str | None]:
    """Fetch BookMyShow Coimbatore explore HTML respectfully; log & bail on anti-bot blocks."""
    headers = {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-IN,en;q=0.9,ta;q=0.8",
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/131.0.0.0 Safari/537.36"
        ),
    }

    owns_client = client is None
    http_client = client or httpx.Client(
        headers=headers,
        timeout=httpx.Timeout(connect=10.0, read=15.0, write=10.0, pool=10.0),
        follow_redirects=True,
    )

    try:
        resp = http_client.get(BMS_COIMBATORE_EXPLORE_URL)
    except httpx.HTTPError as exc:
        return None, f"Network/HTTP error fetching BookMyShow: {exc.__class__.__name__}"
    finally:
        if owns_client:
            http_client.close()

    body = resp.text or ""
    body_lower = body.lower()

    if resp.status_code in (403, 429, 503):
        return None, f"BookMyShow blocked automated request with HTTP {resp.status_code}"

    if any(marker in body_lower for marker in _CHALLENGE_MARKERS):
        return None, "BookMyShow returned an anti-bot/Cloudflare gate; skipping update cleanly"

    if resp.status_code != 200:
        return None, f"Unexpected HTTP {resp.status_code} from BookMyShow"

    return body, None


def run_sync(
    *,
    dry_run: bool = False,
    bms_client: httpx.Client | None = None,
    supabase_client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Fetch Coimbatore BookMyShow movies, match Supabase `movies`, and update valid URLs."""
    supabase_url = (os.getenv("SUPABASE_URL") or "").strip().rstrip("/")
    supabase_key = (os.getenv("SUPABASE_KEY") or "").strip()

    if not supabase_url or not supabase_key:
        raise RuntimeError(
            "SUPABASE_URL and SUPABASE_KEY environment variables must be configured."
        )

    html_text, block_reason = fetch_bms_coimbatore_html(client=bms_client)
    if html_text is None:
        logger.warning("%s — existing Supabase BMS URLs left untouched.", block_reason)
        return {
            "status": "skipped",
            "reason": block_reason,
            "extracted": 0,
            "matched": 0,
            "updated": 0,
            "unmatched_titles": [],
        }

    extracted_movies = extract_bms_movies_from_html(html_text)
    if not extracted_movies:
        logger.warning(
            "BookMyShow returned 200 OK but 0 verified ET-coded movie links were found; "
            "existing Supabase BMS URLs left untouched."
        )
        return {
            "status": "skipped",
            "reason": "no_verified_et_links_in_html",
            "extracted": 0,
            "matched": 0,
            "updated": 0,
            "unmatched_titles": [],
        }

    sb_headers = {
        "apikey": supabase_key,
        "Authorization": f"Bearer {supabase_key}",
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }

    owns_sb = supabase_client is None
    sb = supabase_client or httpx.Client(
        base_url=supabase_url,
        headers=sb_headers,
        timeout=httpx.Timeout(connect=10.0, read=15.0, write=10.0, pool=10.0),
    )

    try:
        db_resp = sb.get(
            "/rest/v1/movies",
            params={
                "select": "id,title,slug,bms_slug,bms_movie_code,bms_movie_url",
                "is_active": "eq.true",
                "order": "release_date.desc.nullslast",
                "limit": "500",
            },
        )
        db_resp.raise_for_status()
        db_movies: list[dict[str, Any]] = db_resp.json()

        matched_count = 0
        updated_count = 0
        unmatched_titles: list[str] = []

        for item in extracted_movies:
            verified_url = normalize_verified_bms_base_url(item["bms_movie_url"])
            et_code = extract_et_code(item["bms_movie_code"])
            if not verified_url or not et_code:
                continue

            matched_row = match_bms_movie_to_db_rows(item, db_movies)
            if not matched_row:
                unmatched_titles.append(item["title"])
                logger.info("No matching Supabase movie for BMS title: %s", item["title"])
                continue

            matched_count += 1
            if (
                matched_row.get("bms_movie_url") == verified_url
                and matched_row.get("bms_movie_code") == et_code
            ):
                continue

            if not dry_run:
                patch_resp = sb.patch(
                    "/rest/v1/movies",
                    params={"id": f"eq.{matched_row['id']}"},
                    json={
                        "bms_movie_url": verified_url,
                        "bms_movie_code": et_code,
                    },
                )
                patch_resp.raise_for_status()

            updated_count += 1
            logger.info(
                "Updated %s -> %s (%s)",
                matched_row["title"],
                verified_url,
                et_code,
            )

        return {
            "status": "ok",
            "extracted": len(extracted_movies),
            "matched": matched_count,
            "updated": updated_count,
            "unmatched_titles": unmatched_titles,
        }
    finally:
        if owns_sb:
            sb.close()


if __name__ == "__main__":
    dry = "--dry-run" in sys.argv
    try:
        summary = run_sync(dry_run=dry)
        print(json.dumps(summary, ensure_ascii=False))
    except Exception as exc:
        logger.error("Sync aborted cleanly without modifying valid URLs: %s", exc)
        sys.exit(1)
