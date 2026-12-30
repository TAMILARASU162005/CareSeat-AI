export type UiLanguage = "en" | "ta";

export type BookingStep = 1 | 2 | 3 | 4;

export type FormatType = "2D" | "DOLBY_2D" | "3D" | "SCREENX";

export type ProjectionType =
  | "standard_2d"
  | "laser_high_brightness"
  | "dolby_vision";

export type SeatGrade = "best" | "moderate" | "avoid";

export type LayoutSource = "exact_verified" | "estimated_from_specs";

export type AudioZoneType =
  | "balanced_sweet_spot"
  | "front_high_spl"
  | "side_surround_near"
  | "rear_bass_heavy";

export type HeatmapLayer = "comfort" | "audio";

export interface HealthResponse {
  status: string;
  comfort_profiles_count: number;
}

export interface ComfortProfile {
  code: string;
  label_ta: string | null;
  label_en: string | null;
  w_neck: number | null;
  w_eye: number | null;
  w_posture: number | null;
  w_mobility: number | null;
  w_dark_comfort: number | null;
  w_accessibility: number | null;
  default_constraints: Record<string, unknown> | null;
}

export interface Movie {
  id: string;
  tmdb_id: number;
  title: string;
  slug: string;
  language: string;
  duration_min: number;
  long_runtime_warning: boolean;
  release_date: string | null;
  poster_url: string | null;
  bms_movie_code: string | null;
  bms_slug?: string | null;
  bms_event_url?: string | null;
  bms_movie_url?: string | null;
}

export interface UpcomingMovie {
  tmdb_id: number;
  title: string;
  slug: string;
  language: string;
  release_date: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  overview: string | null;
  genres: string[];
  duration_min: number | null;
  vote_average: number | null;
  popularity: number | null;
  bms_movie_code?: string | null;
  bms_slug?: string | null;
  bms_movie_url?: string | null;
}

export interface UpcomingMoviesResponse {
  region: string;
  languages_included: string[];
  dates_minimum: string | null;
  dates_maximum: string | null;
  cached: boolean;
  cache_ttl_seconds: number;
  source:
    | "tmdb_live"
    | "tmdb_memory_cache"
    | "tmdb_db_cache"
    | "tmdb_unavailable";
  fetched_at: string | null;
  error: string | null;
  movies: UpcomingMovie[];
}

export interface CinemaAccessibility {
  has_wheelchair_ramp: boolean;
  has_elevator: boolean;
  has_accessible_restroom: boolean;
  cc_hardware_type: string;
  has_ad_headphones: boolean;
  is_demo_data: boolean;
  note: string;
}

export interface CinemaScreen {
  id: string;
  venue_id: string;
  screen_number: number;
  name: string;
  capacity: number;
  capacity_verified: boolean;
  screen_width_m: number;
  screen_height_m: number;
  screen_width_ft: number;
  screen_height_ft: number;
  projection_type: string;
  projection_label: string;
  audio_system: string;
  default_format: string;
  has_recliners: boolean;
  layout_source: LayoutSource;
  bms_venue_url: string;
}

export interface Cinema {
  id: string;
  name: string;
  city: string;
  area: string;
  address: string;
  bms_venue_code: string | null;
  bms_venue_url: string;
  formats_supported: string[];
  projection_type: string;
  screen_count: number;
  accessibility: CinemaAccessibility;
  screens: CinemaScreen[];
}

export interface CinemaScreensResponse {
  venue_id: string;
  venue_name: string;
  area: string;
  address: string;
  total_screens: number;
  bms_venue_code: string | null;
  bms_venue_url: string;
  accessibility: CinemaAccessibility;
  screens: CinemaScreen[];
}

export interface ShowtimeSlot {
  id: string | null;
  auditorium_id: string;
  screen_number: number;
  screen_name: string;
  audio_system: string;
  projection_type: string;
  projection_label: string;
  capacity: number;
  capacity_verified: boolean;
  screen_width_ft: number;
  screen_height_ft: number;
  has_recliners: boolean;
  layout_source: LayoutSource;
  start_time: string;
  show_time_label: string;
  format: string;
  cc_enabled: boolean;
  ad_enabled: boolean;
  bms_showtime_url?: string | null;
  bms_movie_url?: string | null;
  is_demo: boolean;
}

export interface CinemaShowtimes {
  venue_id: string;
  auditorium_id: string | null;
  name: string;
  area: string;
  address: string;
  total_screens: number;
  mapped_screen_numbers: number[];
  bms_venue_code: string | null;
  bms_venue_url: string;
  projection_type: string;
  accessibility: CinemaAccessibility;
  screens: CinemaScreen[];
  showtimes: ShowtimeSlot[];
}

export interface DateOption {
  date: string;
  label: string;
}

export interface MovieShowtimesResponse {
  movie_id: string;
  movie_title: string;
  bms_movie_url: string;
  date: string;
  available_dates: DateOption[];
  is_demo: boolean;
  cinemas: CinemaShowtimes[];
}

export interface CinemaMovieSummary {
  movie_id: string;
  title: string;
  slug: string;
  language: string;
  duration_min: number;
  poster_url: string | null;
  bms_movie_code: string | null;
  bms_movie_url: string;
  formats: string[];
  screen_numbers: number[];
  screen_names: string[];
  showtime_count: number;
}

export interface ScreenScheduleMovie {
  movie_id: string;
  title: string;
  slug: string;
  language: string;
  duration_min: number;
  poster_url: string | null;
  bms_movie_code: string | null;
  bms_movie_url: string;
  showtimes: ShowtimeSlot[];
}

export interface ScreenSchedule {
  screen_number: number;
  auditorium_id: string;
  screen_name: string;
  capacity: number;
  capacity_verified: boolean;
  screen_width_ft: number;
  screen_height_ft: number;
  audio_system: string;
  projection_type: string;
  projection_label: string;
  default_format: string;
  has_recliners: boolean;
  layout_source: LayoutSource;
  movies: ScreenScheduleMovie[];
}

export interface CinemaScheduleResponse {
  venue_id: string;
  venue_name: string;
  area: string;
  address: string;
  total_screens: number;
  bms_venue_code: string | null;
  bms_venue_url: string;
  date: string;
  available_dates: DateOption[];
  accessibility: CinemaAccessibility;
  movies_playing: CinemaMovieSummary[];
  screens: ScreenSchedule[];
}

export interface SubScores {
  neck: number;
  eye: number;
  posture: number;
  mobility: number;
  dark_comfort: number;
  accessibility: number;
}

export interface ScoredSeat {
  seat_label: string;
  row_label: string;
  seat_number: number;
  row_index: number;
  col_index: number;
  dist_to_screen_m: number;
  lateral_offset_m: number;
  eye_elev_m: number;
  vertical_angle_deg: number;
  horizontal_fov_deg: number;
  off_axis_turn_deg: number;
  legroom_cm: number;
  is_aisle: boolean;
  is_level_entry: boolean;
  is_wheelchair_bay: boolean;
  is_companion_seat: boolean;
  is_recliner: boolean;
  has_glare_risk: boolean;
  audio_zone: AudioZoneType;
  audio_score: number;
  sub_scores: SubScores;
  score: number;
  grade: SeatGrade;
  eligible: boolean;
  reasons_ta: string[];
}

export interface ScoreSeatsRequest {
  profile_code: string;
  auditorium_id?: string | null;
  movie_id?: string | null;
  duration_min?: number;
  format?: FormatType;
  projection_type?: ProjectionType;
  cc_enabled?: boolean;
  ad_enabled?: boolean;
  has_ramp_or_elevator?: boolean;
  custom_weights?: Record<string, number> | null;
}

export interface ScoreSeatsResponse {
  profile_code: string;
  movie_title: string | null;
  duration_min: number;
  long_runtime_warning: boolean;
  auditorium_id: string | null;
  screen_name: string;
  capacity: number;
  capacity_verified: boolean;
  screen_width_m: number;
  screen_height_m: number;
  screen_width_ft: number;
  screen_height_ft: number;
  audio_system: string;
  projection_label: string;
  layout_source: LayoutSource;
  row_labels: string[];
  aisle_after_cols: number[];
  max_cols: number;
  seats: ScoredSeat[];
  top_3: ScoredSeat[];
  backup_seats: ScoredSeat[];
}

export interface GroupMemberInput {
  label: string;
  profile_code: string;
}

export interface GroupAssignment {
  member_label: string;
  profile_code: string;
  seat_label: string;
  score: number;
  grade: SeatGrade;
  reasons_ta: string[];
  is_wheelchair_bay: boolean;
  is_companion_seat: boolean;
  is_recliner: boolean;
  is_aisle: boolean;
  legroom_cm: number;
  audio_score: number;
}

export interface GroupRecommendation {
  rank: number;
  row_label: string;
  seat_labels: string[];
  combined_score: number;
  grade: SeatGrade;
  has_wheelchair_companion_pair: boolean;
  assignments: GroupAssignment[];
}

export interface ScoreGroupRequest {
  auditorium_id?: string | null;
  movie_id?: string | null;
  duration_min?: number;
  format?: FormatType;
  projection_type?: ProjectionType;
  cc_enabled?: boolean;
  ad_enabled?: boolean;
  has_ramp_or_elevator?: boolean;
  members: GroupMemberInput[];
}

export interface ScoreGroupResponse {
  auditorium_id: string | null;
  screen_name: string;
  capacity: number;
  capacity_verified: boolean;
  screen_width_m: number;
  screen_height_m: number;
  screen_width_ft: number;
  screen_height_ft: number;
  audio_system: string;
  projection_label: string;
  layout_source: LayoutSource;
  row_labels: string[];
  aisle_after_cols: number[];
  max_cols: number;
  movie_title: string | null;
  duration_min: number;
  long_runtime_warning: boolean;
  top_groups: GroupRecommendation[];
  note_ta: string | null;
}

export interface ExactLayoutRowInput {
  row_label: string;
  seats?: number;
  seat_count?: number;
  cols?: number[];
}

export interface ExactLayoutUpdateRequest {
  rows: ExactLayoutRowInput[];
  aisle_after_cols?: number[];
  recliner_rows?: string[];
  level_entry_row?: string | null;
  wheelchair_bays?: string[];
  companion_seats?: string[];
  screen_width_m?: number;
  screen_height_m?: number;
}

export interface ExactLayoutUpdateResponse {
  status: string;
  auditorium_id: string;
  screen: CinemaScreen;
  row_labels: string[];
  aisle_after_cols: number[];
  max_cols: number;
  capacity: number;
}

export interface BookMyShowHandoffRequest {
  movie_id?: string | null;
  movie_title?: string | null;
  showtime_id?: string | null;
  bms_showtime_url?: string | null;
  venue_id?: string | null;
  venue_name?: string | null;
  screen_name?: string | null;
  show_date?: string | null;
  show_time?: string | null;
  format?: string | null;
  profile_code?: string | null;
  selected_seat_labels?: string[];
  backup_seat_labels?: string[];
  showtime_note?: string | null;
}

export interface BookMyShowHandoffResponse {
  bookmyshow_url: string;
  venue_bookmyshow_url?: string | null;
  movie_bookmyshow_url?: string | null;
  deep_link_type?: string;
  has_selected_seats: boolean;
  copy_text: string;
  notice_ta: string;
}
