-- 004_movie_screen_mapping_and_bms.sql
-- Adds explicit per-theatre screen numbering (`screen_number`), clean BookMyShow
-- movie slug & event deep-link columns (`bms_slug`, `bms_event_url`), and
-- performance indexes on movies, auditoriums, and showtimes.

ALTER TABLE movies
    ADD COLUMN IF NOT EXISTS bms_slug varchar(255),
    ADD COLUMN IF NOT EXISTS bms_event_url text;

ALTER TABLE auditoriums
    ADD COLUMN IF NOT EXISTS screen_number integer,
    ADD COLUMN IF NOT EXISTS capacity integer,
    ADD COLUMN IF NOT EXISTS capacity_verified boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS audio_system varchar(80),
    ADD COLUMN IF NOT EXISTS projection_label varchar(80),
    ADD COLUMN IF NOT EXISTS has_recliners boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS layout_source varchar(40) NOT NULL DEFAULT 'estimated_from_specs',
    ADD COLUMN IF NOT EXISTS layout_json jsonb;

-- Backfill clean BookMyShow slug by stripping trailing "-<tmdb_id>" suffix from TMDB slug
UPDATE movies
SET bms_slug = NULLIF(REGEXP_REPLACE(slug, '-[0-9]+$', ''), '')
WHERE bms_slug IS NULL
  AND slug IS NOT NULL;

-- Query optimization indexes for FastAPI + Supabase
CREATE INDEX IF NOT EXISTS idx_movies_active_release
    ON movies (is_active, release_date DESC, title);

CREATE INDEX IF NOT EXISTS idx_auditoriums_venue_screen
    ON auditoriums (venue_id, screen_number, name);

CREATE INDEX IF NOT EXISTS idx_showtimes_movie_aud_time
    ON showtimes (movie_id, auditorium_id, start_time)
    WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_showtimes_aud_time
    ON showtimes (auditorium_id, start_time)
    WHERE is_active = TRUE;
