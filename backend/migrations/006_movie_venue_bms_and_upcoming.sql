-- 006_movie_venue_bms_and_upcoming.sql
-- 1) Stores verified BookMyShow venue showtime URLs on `venues`
-- 2) Adds `movie_venue_bms_links` to map exact movie+theatre BookMyShow showtime URLs
-- 3) Adds `upcoming_movies` table as a resilient snapshot backing store for TMDB upcoming movies

ALTER TABLE venues
    ADD COLUMN IF NOT EXISTS bms_venue_url text;

CREATE TABLE IF NOT EXISTS movie_venue_bms_links (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    movie_id uuid NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    venue_id uuid NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
    bms_showtime_url text NOT NULL,
    bms_movie_code varchar(40),
    bms_venue_code varchar(20),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (movie_id, venue_id)
);

CREATE INDEX IF NOT EXISTS idx_movie_venue_bms_lookup
    ON movie_venue_bms_links (movie_id, venue_id);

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
);

CREATE INDEX IF NOT EXISTS idx_upcoming_movies_release
    ON upcoming_movies (release_date ASC NULLS LAST, popularity DESC NULLS LAST);
