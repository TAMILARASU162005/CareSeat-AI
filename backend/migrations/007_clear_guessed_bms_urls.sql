-- 007_clear_guessed_bms_urls.sql
-- Scrub any legacy guessed or non-ET-coded BookMyShow URLs so zero 404 links remain in Supabase.

UPDATE movies
SET bms_movie_url = NULL
WHERE bms_movie_url IS NOT NULL
  AND bms_movie_url !~* 'ET[0-9]{6,12}';

UPDATE upcoming_movies
SET bms_movie_url = NULL
WHERE bms_movie_url IS NOT NULL
  AND bms_movie_url !~* 'ET[0-9]{6,12}';

UPDATE showtimes
SET bms_showtime_url = 'https://in.bookmyshow.com/explore/movies-coimbatore'
WHERE bms_showtime_url IS NOT NULL
  AND bms_showtime_url !~* 'ET[0-9]{6,12}'
  AND bms_showtime_url <> 'https://in.bookmyshow.com/explore/movies-coimbatore';
