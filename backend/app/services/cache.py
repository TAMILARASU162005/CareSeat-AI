import asyncio
import copy
import os
import time
from typing import Any


def _default_ttl_seconds() -> float:
    raw = os.getenv("CACHE_TTL_SECONDS", "600").strip()
    try:
        val = float(raw)
        return max(60.0, min(val, 3600.0))
    except ValueError:
        return 600.0


def _upcoming_ttl_seconds() -> float:
    raw = os.getenv("UPCOMING_CACHE_TTL_SECONDS", "10800").strip()
    try:
        val = float(raw)
        return max(3600.0, min(val, 21600.0))
    except ValueError:
        return 10800.0


class InMemoryTTLCache:
    """Thread/async-safe bounded in-memory TTL cache returning defensive copies."""

    def __init__(self, *, name: str, ttl_seconds: float | None = None, max_entries: int = 256):
        self.name = name
        self.ttl_seconds = ttl_seconds if ttl_seconds is not None else _default_ttl_seconds()
        self.max_entries = max_entries
        self._store: dict[str, tuple[float, Any]] = {}
        self._lock = asyncio.Lock()

    async def get(self, key: str) -> Any | None:
        now = time.monotonic()
        async with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, value = entry
            if now >= expires_at:
                self._store.pop(key, None)
                return None
            return copy.deepcopy(value)

    async def set(self, key: str, value: Any, *, ttl_seconds: float | None = None) -> None:
        ttl = ttl_seconds if ttl_seconds is not None else self.ttl_seconds
        expires_at = time.monotonic() + ttl
        async with self._lock:
            if len(self._store) >= self.max_entries and key not in self._store:
                self._evict_expired_or_oldest(time.monotonic())
            self._store[key] = (expires_at, copy.deepcopy(value))

    def _evict_expired_or_oldest(self, now: float) -> None:
        expired_keys = [k for k, (exp, _) in self._store.items() if now >= exp]
        for k in expired_keys:
            self._store.pop(k, None)
        if len(self._store) >= self.max_entries and self._store:
            oldest_key = min(self._store.items(), key=lambda item: item[1][0])[0]
            self._store.pop(oldest_key, None)

    def clear(self) -> None:
        self._store.clear()


profiles_cache = InMemoryTTLCache(name="profiles", ttl_seconds=600.0, max_entries=8)
movies_cache = InMemoryTTLCache(name="movies", ttl_seconds=_default_ttl_seconds(), max_entries=32)
upcoming_movies_cache = InMemoryTTLCache(
    name="upcoming_movies",
    ttl_seconds=_upcoming_ttl_seconds(),
    max_entries=32,
)
cinemas_cache = InMemoryTTLCache(name="cinemas", ttl_seconds=600.0, max_entries=16)
cinema_screens_cache = InMemoryTTLCache(name="cinema_screens", ttl_seconds=600.0, max_entries=64)
cinema_schedule_cache = InMemoryTTLCache(name="cinema_schedule", ttl_seconds=_default_ttl_seconds(), max_entries=128)
movie_showtimes_cache = InMemoryTTLCache(name="movie_showtimes", ttl_seconds=_default_ttl_seconds(), max_entries=256)


def invalidate_movie_caches() -> None:
    movies_cache.clear()
    upcoming_movies_cache.clear()
    movie_showtimes_cache.clear()
    cinema_schedule_cache.clear()


def invalidate_upcoming_caches() -> None:
    upcoming_movies_cache.clear()


def invalidate_cinema_caches() -> None:
    cinemas_cache.clear()
    cinema_screens_cache.clear()
    cinema_schedule_cache.clear()
    movie_showtimes_cache.clear()


def invalidate_all_caches() -> None:
    profiles_cache.clear()
    movies_cache.clear()
    upcoming_movies_cache.clear()
    cinemas_cache.clear()
    cinema_screens_cache.clear()
    cinema_schedule_cache.clear()
    movie_showtimes_cache.clear()
