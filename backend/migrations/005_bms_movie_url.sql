-- 005_bms_movie_url.sql
-- Adds explicit `bms_movie_url` column on `movies` to store exact BookMyShow
-- Coimbatore showtimes/event URLs alongside `bms_movie_code` and `bms_slug`.

ALTER TABLE movies
    ADD COLUMN IF NOT EXISTS bms_movie_url text;

UPDATE movies
SET bms_movie_url = 'https://in.bookmyshow.com/buytickets/' || bms_slug || '-coimbatore/movie-coim-' || bms_movie_code || '-MT/'
WHERE bms_movie_url IS NULL
  AND bms_movie_code IS NOT NULL
  AND bms_slug IS NOT NULL;
