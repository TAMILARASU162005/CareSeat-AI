import type { UiLanguage } from "@/types/careseat";

export const LANGUAGE_LABELS: Record<string, string> = {
  ta: "தமிழ் · TA",
  en: "English · EN",
  hi: "Hindi · HI",
  ml: "Malayalam · ML",
  te: "Telugu · TE",
  kn: "Kannada · KN",
};

export function formatMovieLanguage(code: string): string {
  const normalized = code.trim().toLowerCase();
  return LANGUAGE_LABELS[normalized] ?? code.toUpperCase();
}

export const UI_COPY: Record<
  UiLanguage,
  {
    subtitle: string;
    apiChecking: string;
    apiOnline: string;
    apiOffline: string;
    retry: string;
    backendOfflineBannerTitle: string;
    backendOfflineBannerBody: string;
    steps: [string, string, string, string];
    back: string;
    step1Title: string;
    step1Desc: string;
    nowShowingTab: string;
    upcomingTab: string;
    upcomingBadge: string;
    upcomingDesc: string;
    upcomingEmpty: string;
    upcomingPreviewCta: string;
    upcomingCheckBmsCta: string;
    allLanguages: string;
    noMoviesEmpty: string;
    step2Title: string;
    step2Desc: string;
    searchCinemasPlaceholder: string;
    allAreas: string;
    demoShowtimesBadge: string;
    openTheatreOnBms: string;
    noCinemasEmpty: string;
    step3Title: string;
    step3Desc: string;
    skipToBmsFromShowtime: string;
    step4Title: string;
    step4Desc: string;
    profileTitle: string;
    profileDesc: string;
    noProfilesEmpty: string;
    controlsTitle: string;
    formatLabel: string;
    projectionLabel: string;
    togglesLabel: string;
    ccLabel: string;
    adLabel: string;
    rampLabel: string;
    screenLabel: string;
    legendBest: string;
    legendModerate: string;
    legendAvoid: string;
    legendIneligible: string;
    inspectorEmpty: string;
    anglesLabel: string;
    subScoresLabel: string;
    reasonsTaLabel: string;
    selectSeat: string;
    selectedSeat: string;
    ineligibleNotice: string;
    top3Label: string;
    backupLabel: string;
    autoPickTop2: string;
    clearSelection: string;
    selectedSummary: string;
    proceedToBms: string;
    bmsPreviewNote: string;
    sharePick: string;
    shareCopied: string;
    handoffModalTitle: string;
    checklistCopiedBadge: string;
    copyAgain: string;
    copiedFeedback: string;
    openBmsNow: string;
    close: string;
    soloMode: string;
    groupMode: string;
    layerComfort: string;
    layerAudio: string;
    quickQuizBtn: string;
    comparePinBtn: string;
    comparePinnedBtn: string;
    layoutEstimatedBadge: string;
    layoutExactBadge: string;
    menuLabel: string;
    menuQuickSteps: string;
    menuResetFlow: string;
    menuStatusLabel: string;
    menuLanguageLabel: string;
    browseByMovieMode: string;
    browseByTheatreMode: string;
    filterByMovieTab: string;
    browseByScreenTab: string;
    totalScreensBadge: string;
    pinchZoomHint: string;
  }
> = {
  en: {
    subtitle: "Per-Screen Ergonomic Comfort Selector · BookMyShow Handoff",
    apiChecking: "Checking API...",
    apiOnline: "Backend Online",
    apiOffline: "Backend Offline",
    retry: "Retry",
    backendOfflineBannerTitle: "Backend API is unreachable",
    backendOfflineBannerBody:
      "Start FastAPI on port 8000 (uvicorn app.main:app --reload) and click Retry.",
    steps: ["Movie", "Theatre", "Show Timings", "Seat Preview"],
    back: "Back",
    step1Title: "1. Choose a Movie",
    step1Desc: "Pick a film playing in Coimbatore or browse upcoming TMDB India releases.",
    nowShowingTab: "Now Showing",
    upcomingTab: "Upcoming Movies",
    upcomingBadge: "TMDB IN · Cached",
    upcomingDesc: "Upcoming Tamil, English & Indian regional releases fetched directly from TMDB.",
    upcomingEmpty: "No upcoming movies match your current filter or TMDB is temporarily unreachable.",
    upcomingPreviewCta: "Preview Comfort Seats",
    upcomingCheckBmsCta: "Check Movie on BookMyShow ↗",
    allLanguages: "All Languages",
    noMoviesEmpty: "No movies found for the selected language filter.",
    step2Title: "2. Running Coimbatore Theatres",
    step2Desc: "Only theatres currently playing this movie are shown below.",
    searchCinemasPlaceholder: "Search theatre or area (e.g. Broadway, Peelamedu)...",
    allAreas: "All Areas",
    demoShowtimesBadge: "Sample Accessibility Flags · Live Cache",
    openTheatreOnBms: "Open Theatre on BookMyShow ↗",
    noCinemasEmpty: "No Coimbatore theatres match your search or area filter.",
    step3Title: "3. Select Date & Show Timings",
    step3Desc: "Pick Today or Tomorrow and tap a show timing to preview your seat.",
    skipToBmsFromShowtime: "Book on BookMyShow ↗",
    step4Title: "4. Seat Preview & Ergonomic Score",
    step4Desc: "Inspect 3D POV, sound zones, group seating, and neck/spine comfort before BookMyShow.",
    profileTitle: "Comfort Profile (Neck, Body Pain, Posture, Eye, Accessibility)",
    profileDesc: "Select a profile or launch the 3-question Quick Comfort Quiz.",
    noProfilesEmpty: "No comfort profiles available.",
    controlsTitle: "Screening & Accessibility Controls",
    formatLabel: "Format",
    projectionLabel: "Projection Type",
    togglesLabel: "Accessibility Features",
    ccLabel: "Closed Captions (CC)",
    adLabel: "Audio Description (AD)",
    rampLabel: "Ramp / Elevator Access",
    screenLabel: "CINEMA SCREEN · திரை",
    legendBest: "Best (≥80)",
    legendModerate: "Moderate (58–79)",
    legendAvoid: "Avoid (<58)",
    legendIneligible: "Locked / Ineligible",
    inspectorEmpty: "Click any seat on the grid to preview 3D POV, angles, and Tamil comfort notes.",
    anglesLabel: "Viewing Geometry & Legroom",
    subScoresLabel: "6 Ergonomic Sub-Scores",
    reasonsTaLabel: "Tamil Comfort Notes (reasons_ta)",
    selectSeat: "Select Preferred Seat",
    selectedSeat: "Selected Seat ✓",
    ineligibleNotice: "Locked by wheelchair step-free filter (level-entry bay/companion only).",
    top3Label: "Top 3 Eligible Picks",
    backupLabel: "Backup Seats (Rank 4–5)",
    autoPickTop2: "Pick Top 2",
    clearSelection: "Clear",
    selectedSummary: "Preferred Seats",
    proceedToBms: "Book on BookMyShow ↗",
    bmsPreviewNote: "Seat preview only — verify exact showtimes & book on BookMyShow.",
    sharePick: "Share Pick",
    shareCopied: "WhatsApp Share Text Copied!",
    handoffModalTitle: "Seat Checklist Ready for BookMyShow",
    checklistCopiedBadge: "Checklist Copied to Clipboard",
    copyAgain: "Copy Checklist",
    copiedFeedback: "Copied!",
    openBmsNow: "Open BookMyShow Now ↗",
    close: "Close",
    soloMode: "Solo Mode",
    groupMode: "Group (2–4)",
    layerComfort: "Ergonomic Comfort",
    layerAudio: "Sound / Speaker Zone",
    quickQuizBtn: "3-Question Quick Quiz",
    comparePinBtn: "Compare (Pin A/B)",
    comparePinnedBtn: "Pinned to Compare ✓",
    layoutEstimatedBadge: "Real Screen Specs • Approx Row Grid",
    layoutExactBadge: "Exact Mapped Layout",
    menuLabel: "Menu",
    menuQuickSteps: "Quick Step Switcher",
    menuResetFlow: "Start Over / Reset",
    menuStatusLabel: "API Status",
    menuLanguageLabel: "Language",
    browseByMovieMode: "Choose by Movie",
    browseByTheatreMode: "Explore Coimbatore Theatres",
    filterByMovieTab: "Filter by Movie",
    browseByScreenTab: "Browse by Screen",
    totalScreensBadge: "Total Screens",
    pinchZoomHint: "Pinch or tap +/- to zoom seats on mobile",
  },
  ta: {
    subtitle: "திரையரங்கு வாரியான இருக்கை சௌகரிய வழிகாட்டி · BookMyShow இணைப்பு",
    apiChecking: "இணைப்பு சரிபார்க்கப்படுகிறது...",
    apiOnline: "சர்வர் இணைப்பில் உள்ளது",
    apiOffline: "சர்வர் இணைப்பில் இல்லை",
    retry: "மீண்டும் முயற்சி",
    backendOfflineBannerTitle: "பேக்எண்ட் சர்வர் இணைக்கப்படவில்லை",
    backendOfflineBannerBody:
      "FastAPI சர்வரை port 8000-ல் இயக்கி மீண்டும் முயற்சிக்கவும்.",
    steps: ["திரைப்படம்", "திரையரங்கம்", "காட்சி நேரங்கள்", "இருக்கை முன்னோட்டம்"],
    back: "பின் செல்",
    step1Title: "1. திரைப்படத்தைத் தேர்ந்தெடுக்கவும்",
    step1Desc: "இப்போது ஓடும் படங்கள் அல்லது வரவிருக்கும் TMDB படங்களைப் பாருங்கள்.",
    nowShowingTab: "இப்போது ஓடும் படங்கள்",
    upcomingTab: "வரவிருக்கும் படங்கள்",
    upcomingBadge: "TMDB IN · வேக சேமிப்பு",
    upcomingDesc: "TMDB-லிருந்து நேரடியாகப் பெறப்பட்ட தமிழ், ஆங்கிலம் மற்றும் இந்திய வரவிருக்கும் படங்கள்.",
    upcomingEmpty: "வரவிருக்கும் படங்கள் இல்லை அல்லது TMDB தற்காலிகமாக இணைப்பில் இல்லை.",
    upcomingPreviewCta: "இருக்கை சௌகரியம் பார்",
    upcomingCheckBmsCta: "BookMyShow-ல் படம் பார் ↗",
    allLanguages: "அனைத்து மொழிகள்",
    noMoviesEmpty: "தேர்ந்தெடுத்த மொழியில் திரைப்படங்கள் இல்லை.",
    step2Title: "2. படம் ஓடும் கோவை திரையரங்குகள்",
    step2Desc: "இந்தத் திரைப்படம் ஓடும் திரையரங்குகள் மட்டும் கீழே காட்டப்படுகின்றன.",
    searchCinemasPlaceholder: "திரையரங்கம் அல்லது பகுதி தேடுங்கள் (எ.கா. Peelamedu)...",
    allAreas: "அனைத்து பகுதிகள்",
    demoShowtimesBadge: "மாதிரி அணுகல் தகவல்கள் · வேக சேமிப்பு",
    openTheatreOnBms: "BookMyShow-ல் திரையரங்கைத் திற ↗",
    noCinemasEmpty: "தேடலுக்கு பொருந்தும் திரையரங்குகள் இல்லை.",
    step3Title: "3. தேதி & காட்சி நேரத்தைத் தேர்ந்தெடுக்கவும்",
    step3Desc: "இன்று அல்லது நாளை மற்றும் காட்சி நேரத்தைத் தேர்வு செய்து இருக்கைகளைப் பார்க்கவும்.",
    skipToBmsFromShowtime: "BookMyShow-ல் முன்பதிவு செய் ↗",
    step4Title: "4. இருக்கை முன்னோட்டம் & சௌகரிய மதிப்பெண்",
    step4Desc: "3D பார்வை, ஒலி மண்டலம் மற்றும் குழு இருக்கைகளை சரிபார்த்து BookMyShow செல்லுங்கள்.",
    profileTitle: "சௌகரிய சுயவிவரம் (கழுத்து, உடல் வலி, கண், அணுகல்)",
    profileDesc: "சுயவிவரத்தைத் தேர்வு செய்யவும் அல்லது 3-கேள்வி வினாடி வினாவை இயக்கவும்.",
    noProfilesEmpty: "சுயவிவரங்கள் எதுவும் இல்லை.",
    controlsTitle: "திரை & அணுகல் அமைப்புகள்",
    formatLabel: "திரை வடிவம்",
    projectionLabel: "புரொஜெக்ஷன் வகை",
    togglesLabel: "அணுகல் வசதிகள்",
    ccLabel: "வசன உதவி (CC)",
    adLabel: "ஒலி விவரணம் (AD)",
    rampLabel: "சாய்வுதளம் / லிஃப்ட் வசதி",
    screenLabel: "சினிமா திரை · SCREEN",
    legendBest: "சிறந்தது (≥80)",
    legendModerate: "மிதமானது (58–79)",
    legendAvoid: "தவிர்க்கவும் (<58)",
    legendIneligible: "பூட்டப்பட்டது",
    inspectorEmpty: "3D பார்வை மற்றும் விவரம் பார்க்க வரைபடத்தில் ஒரு இருக்கையைத் தொடவும்.",
    anglesLabel: "பார்வை கோணங்கள் & கால் இடைவெளி",
    subScoresLabel: "6 சௌகரிய உட்கூறு மதிப்பெண்கள்",
    reasonsTaLabel: "தமிழ் காரணங்கள் (reasons_ta)",
    selectSeat: "விருப்ப இருக்கையாகத் தேர்வு செய்",
    selectedSeat: "தேர்வு செய்யப்பட்டது ✓",
    ineligibleNotice: "சக்கர நாற்காலி விதியால் பூட்டப்பட்டது (படி இல்லா வரிசை மட்டும்).",
    top3Label: "சிறந்த 3 இருக்கைகள்",
    backupLabel: "மாற்று இருக்கைகள் (4–5)",
    autoPickTop2: "முதல் 2 தேர்வு",
    clearSelection: "நீக்கு",
    selectedSummary: "தேர்ந்தெடுத்த இருக்கைகள்",
    proceedToBms: "BookMyShow-ல் முன்பதிவு செய் ↗",
    bmsPreviewNote: "இருக்கை முன்னோட்டம் மட்டுமே — சரியான காட்சி நேரத்தை BookMyShow-ல் சரிபார்த்து முன்பதிவு செய்யுங்கள்.",
    sharePick: "பகிர் (Share)",
    shareCopied: "WhatsApp பகிர்வு உரை நகலெடுக்கப்பட்டது!",
    handoffModalTitle: "BookMyShow-க்கான இருக்கை சரிபார்ப்பு பட்டியல்",
    checklistCopiedBadge: "பட்டியல் கிளிப்போர்டில் நகலெடுக்கப்பட்டது",
    copyAgain: "பட்டியலை நகலெடு",
    copiedFeedback: "நகலெடுக்கப்பட்டது!",
    openBmsNow: "BookMyShow இப்போது திறக்கவும் ↗",
    close: "மூடு",
    soloMode: "தனி நபர்",
    groupMode: "குழு / குடும்பம் (2–4)",
    layerComfort: "உடல் சௌகரியம்",
    layerAudio: "ஒலி / ஸ்பீக்கர் மண்டலம்",
    quickQuizBtn: "3-கேள்வி விரைவு வினாடி வினா",
    comparePinBtn: "ஒப்பிடு (A/B)",
    comparePinnedBtn: "ஒப்பீட்டில் சேர்க்கப்பட்டது ✓",
    layoutEstimatedBadge: "உண்மை திரை அளவு • தோராய வரிசை வரைபடம்",
    layoutExactBadge: "சரிபார்க்கப்பட்ட துல்லிய வரைபடம்",
    menuLabel: "மெனு",
    menuQuickSteps: "விரைவு படிநிலை மாற்றம்",
    menuResetFlow: "புதிதாகத் தொடங்கு / Reset",
    menuStatusLabel: "சர்வர் நிலை",
    menuLanguageLabel: "மொழி",
    browseByMovieMode: "திரைப்படம் வாரியாக",
    browseByTheatreMode: "கோவை திரையரங்குகள்",
    filterByMovieTab: "படம் வாரியாக (Filter by Movie)",
    browseByScreenTab: "திரை வாரியாக (Browse by Screen)",
    totalScreensBadge: "மொத்த திரைகள்",
    pinchZoomHint: "விரல்களால் pinch அல்லது +/- மூலம் zoom செய்யலாம்",
  },
};
