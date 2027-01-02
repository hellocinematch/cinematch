import { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback, lazy, Suspense } from "react";
import packageJson from "../package.json";
import { supabase } from "./supabase";
import {
  passwordRecoveryRedirectTo,
  emailConfirmRedirectTo,
  isNativeApp,
  AUTH_DEEPLINK_EVENT,
  takePendingDeepLink,
  handleAppDeepLink,
  deepLinkIndicatesJoin,
  shouldShowOpenInNativeApp,
  openInNativeAppJoinHref,
} from "./authRedirect.js";
import {
  NATIVE_VIEWPORT_RESET_EVENT,
  scheduleNativeShellViewportReset,
  scrubAuthParamsFromLocation,
} from "./nativeViewport.js";
import { syncAppIconBadgeCount, clearAppIconBadge, sumCircleUnseenOthers } from "./nativeBadge.js";
import {
  registerNativePush,
  unregisterNativePush,
  notifyCircleBadgePush,
  CIRCLE_PUSH_OPEN_EVENT,
} from "./nativePush.js";
import {
  CIRCLE_CAP,
  CIRCLE_MEMBER_CAP,
  CIRCLE_NAME_MIN,
  CIRCLE_NAME_MAX,
  validateCircleName,
  circleAvatarInitials,
  CIRCLE_DESCRIPTION_MAX,
  VIBES,
  vibeMeta,
  fetchMyCircles,
  fetchCircleDetail,
  createCircle,
  updateCircle,
  leaveCircle,
  isCircleModerator,
  fetchPendingInvites,
  acceptCircleInvite,
  declineCircleInvite,
  fetchRatingCircleShareIds,
  syncRatingCircleShares,
  addRatingCircleShares,
  saveCircleSavedTitlePoster,
  fetchCircleTitlePublisherLines,
  fetchPublishedLinesAcrossMyCircles,
  titleCircleShareOthersCount,
  titleCircleShareHeading,
  fetchCirclePendingInviteLabels,
  fetchCircleRatedTitles,
  fetchMyUnratedCirclePicks,
  readJoinInviteTokenFromPath,
  PENDING_CIRCLE_INVITE_TOKEN_KEY,
  buildCircleInviteShareUrl,
  buildCircleInviteShareMessage,
  previewCircleInviteLink,
  claimCircleInviteToken,
  createCircleInviteLink,
  CIRCLE_STRIP_INITIAL,
  CIRCLE_STRIP_PAGE,
  CIRCLE_STRIP_MAX,
  CIRCLE_GRID_PAGE,
  CIRCLE_GRID_MERGED_RECACHE_MAX,
  CIRCLE_TOP_MAX,
  fetchMyCircleUnseenActivity,
  markCircleLastSeen,
  getCircleOthersActivityWatermark,
} from "./circles";
import {
  peekCircleDetailCache,
  peekRecentStripCache,
  setCircleDetailCache,
  setCircleRecentStripCache,
  invalidateCircleSwrCaches,
  invalidateCircleRecentStripCache,
  clearCircleDetailSessionCaches,
  fingerprintCircleDetail,
  fingerprintRecentStripPayload,
  peekCircleGridMergedCache,
  setCircleGridMergedCache,
  invalidateCircleGridCaches,
  invalidateCircleGridCacheSingle,
} from "./circleDetailSessionCache.js";
import {
  peekCircleTmdbHydrateCache,
  mergeCircleTmdbHydrateCache,
  clearCircleTmdbHydrateSessionCache,
} from "./circleTmdbHydrateSessionCache.js";
import { fingerprintMyCirclesList } from "./myCirclesListFingerprint.js";
import { PUBLIC_BETA_LABEL } from "./productLabels.js";
import LoggedOutLanding from "./LoggedOutLanding.jsx";
import { isNewThisWeekWindow, weekendHomeScreen } from "./newThisWeek.js";
import { NewThisWeekPage } from "./pages/NewThisWeekPage.jsx";
import { formatPublicStat } from "./formatPublicStat.js";
import { deleteMyAccount, isDeleteAccountConfirm, DELETE_CONFIRM_WORD } from "./accountDelete.js";
import {
  tvSeasonsFromTmdbDetail,
  currentAiredSeason,
  effectiveTitleScore,
  seasonRatingsMapFromRows,
  buildEffectiveRatingsMap,
  buildRatedLines,
  formatSeasonVotePercent,
  seasonYearEpisodesLine,
  publishedShowLines,
} from "./seasonRatings.js";
import {
  REVIEW_MAX_CHARS,
  REVIEW_AGREEMENT_LINE_1,
  REVIEW_AGREEMENT_LINE_2,
  normalizeReviewBody,
  reviewBodyError,
  reviewWriteError,
  mapsFromReviewRows,
  circleCardReviewCount,
  attachReviewBodies,
  fetchCircleTitleReviews,
  fetchCircleReviewCounts,
} from "./ratingReviews.js";
import "./App.css";
import { TEXT_SIZE_OPTIONS, readTextSize, writeTextSize } from "./textSize.js";
import { PulsePage } from "./pages/PulsePage.jsx";
import { StripPosterImage } from "./StripPosterImage.jsx";
import { InTheatersPage } from "./pages/InTheatersPage.jsx";
import { SecondaryRegionPage } from "./pages/SecondaryRegionPage.jsx";
import { PostOnboardingHelpTour, HelpFullPage } from "./helpPage.jsx";
import { FullCastCrew } from "./fullCastCrew.jsx";

const LegalPagePrivacy = lazy(() => import("./legal.jsx").then((m) => ({ default: m.LegalPagePrivacy })));
const LegalPageTerms = lazy(() => import("./legal.jsx").then((m) => ({ default: m.LegalPageTerms })));
const AboutPage = lazy(() => import("./aboutPage.jsx").then((m) => ({ default: m.AboutPage })));

// Shown on Profile as "Cinemastro v…". Version from package.json / CHANGELOG.md (v3.5.0: precomputed neighbors + faster match predict; v3.4.0: detail card copy/chips refresh; v3.3.0: detail hero + 2 score cards; v3.2.1: predict skeleton; v3.2.0: Rate now overlap+TMDB; v3.1.2: Discover clear; v3.1.0: rating_count + meter).
const APP_VERSION = packageJson.version;
const EMPTY_LANGUAGE_FIRST = [];

/** Cap “no circles yet” nudge after title-detail first submit or Save new; counter resets when user has an active circle. */
const NO_CIRCLES_DETAIL_RATING_NUDGE_MAX = 2;
const NO_CIRCLES_DETAIL_RATING_NUDGE_COUNT_KEY = "cinemastro_no_circles_detail_rating_nudge_count";

function readNoCirclesDetailRatingNudgeCount() {
  try {
    const v = parseInt(localStorage.getItem(NO_CIRCLES_DETAIL_RATING_NUDGE_COUNT_KEY) || "0", 10);
    return Number.isFinite(v) && v >= 0 ? v : 0;
  } catch {
    return 0;
  }
}

function bumpNoCirclesDetailRatingNudgeCount() {
  try {
    const next = readNoCirclesDetailRatingNudgeCount() + 1;
    localStorage.setItem(NO_CIRCLES_DETAIL_RATING_NUDGE_COUNT_KEY, String(next));
  } catch {
    /* ignore */
  }
}

/** Circles list tip + modal for onboarded raters with zero active circles (see zero-circles nudge UX). */
const ZERO_CIRCLES_HOME_MODAL_LAST_AT_MS_KEY = "cinemastro_zero_circles_home_modal_last_ms";
const ZERO_CIRCLES_LIST_BANNER_NEVER_KEY = "cinemastro_zero_circles_list_banner_never";
const ZERO_CIRCLES_LIST_BANNER_DISMISSED_SESSION_KEY = "cinemastro_zero_circles_list_banner_dismissed_sess";
const ZERO_CIRCLES_HOME_MODAL_COOLDOWN_MS = 2 * 24 * 60 * 60 * 1000;

function readZeroCirclesHomeModalLastAtMs() {
  try {
    const raw = localStorage.getItem(ZERO_CIRCLES_HOME_MODAL_LAST_AT_MS_KEY);
    if (raw == null || raw === "") return null;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function writeZeroCirclesHomeModalLastAtMs(nowMs) {
  try {
    localStorage.setItem(ZERO_CIRCLES_HOME_MODAL_LAST_AT_MS_KEY, String(nowMs));
  } catch {
    /* ignore */
  }
}

/** Upper bound for `profiles.name` on sign-up (DB backfill uses 120-char cap). */
const PROFILE_DISPLAY_NAME_MAX = 120;

/** `profiles.name` → auth metadata → email local — neutral label for share copy (not "there"). */
function inviterDisplayNameForShare(profileName, user) {
  if (profileName && String(profileName).trim()) return String(profileName).trim();
  const meta = user?.user_metadata?.name;
  if (typeof meta === "string" && meta.trim()) return meta.trim();
  const local = user?.email?.split("@")[0];
  if (local && String(local).trim()) return String(local).trim();
  return "Someone";
}

/** Circle detail — visible-tab watermark poll for “New activity” (`get_circle_others_activity_watermark`). Tier advances when the server timestamp is unchanged since the last poll. */
const CIRCLE_WATERMARK_POLL_MS = [15_000, 45_000, 60_000];

/** All/Top silent refresh: reconcile up to merged row count server-side (`docs/PERFORMANCE-CIRCLE-CACHE.md` step 4). */
function circleGridSilentRecacheAskLimit(view, mergedCache) {
  const localLen = Array.isArray(mergedCache?.titles) ? mergedCache.titles.length : 0;
  if (view === "top") {
    return Math.min(CIRCLE_TOP_MAX, Math.max(CIRCLE_GRID_PAGE, localLen));
  }
  return Math.min(CIRCLE_GRID_MERGED_RECACHE_MAX, Math.max(CIRCLE_GRID_PAGE, localLen));
}

const TMDB_TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJiOThhYjJlMThiODdjZmQyODFhY2JlYWZmNDhkMjE0ZSIsIm5iZiI6MTc3NDY0MTcxMS4yNDYsInN1YiI6IjY5YzZlMjJmYWRkOGNkNzhkMTUzNzgyOSIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ.jJhQu5G7iVJyW4MqDttCqiGestEHZjsrUKe73baRO7A";
const TMDB_BASE = "https://api.themoviedb.org/3";
/** Direct TMDB CDN URLs work on Vercel; `/tmdb-images` only works via Vite dev proxy. */
const TMDB_IMG_HOST = "https://image.tmdb.org";
/** Full-size poster in data / DB / detail — strips and lists rewrite at render via `posterSrcThumb`. */
const TMDB_IMG = `${TMDB_IMG_HOST}/t/p/w500`;
const TMDB_IMG_BACKDROP = `${TMDB_IMG_HOST}/t/p/w780`;
/** TMDB `w*` token for small posters (strips, list thumbs, grids) — ~2× typical strip width on phone. */
const TMDB_POSTER_THUMB = "w342";
/** Detail float, large cards, hero poster fallback — matches `TMDB_IMG`. */
const TMDB_POSTER_DETAIL = "w500";

const TMDB_IMAGE_PROFILE_RE = /^(https:\/\/image\.tmdb\.org\/t\/p\/)(w\d+|original)(\/.*)$/i;

/**
 * Rewrite TMDB CDN profile segment (`w500` → `w342`, etc.). Non-TMDB absolute URLs unchanged.
 * Bare `poster_path` values (e.g. `/abc.jpg`) become `https://image.tmdb.org/t/p/{sizeToken}/abc.jpg`.
 */
function tmdbImageProfileUrl(urlOrPath, sizeToken) {
  if (urlOrPath == null || urlOrPath === "") return null;
  const s = String(urlOrPath).trim();
  if (!s) return null;
  if (TMDB_IMAGE_PROFILE_RE.test(s)) {
    return s.replace(TMDB_IMAGE_PROFILE_RE, (_, prefix, _old, path) => `${prefix}${sizeToken}${path}`);
  }
  if (s.startsWith("/tmdb-images")) {
    const tail = s.slice("/tmdb-images".length);
    const m = tail.match(/^\/t\/p\/(w\d+|original)(\/.*)$/i);
    if (m) return `${TMDB_IMG_HOST}/t/p/${sizeToken}${m[2]}`;
    return `${TMDB_IMG_HOST}${tail}`;
  }
  if (/^https?:\/\//i.test(s)) return s;
  const path = s.startsWith("/") ? s : `/${s}`;
  return `${TMDB_IMG_HOST}/t/p/${sizeToken}${path}`;
}

function posterSrcThumb(urlOrPath) {
  return tmdbImageProfileUrl(urlOrPath, TMDB_POSTER_THUMB);
}

function posterSrcDetail(urlOrPath) {
  return tmdbImageProfileUrl(urlOrPath, TMDB_POSTER_DETAIL);
}

/** Mood cards: full-width visual — keep backdrop; poster-only uses detail profile. */
function moodCardBackdropOrPosterSrc(rec) {
  const b = rec?.movie?.backdrop;
  if (b) return b;
  return posterSrcDetail(rec?.movie?.poster);
}
const DEFAULT_EXCLUDED_GENRE_IDS = [16]; // Animation

const TMDB_HEADERS = {
  Authorization: `Bearer ${TMDB_TOKEN}`,
  "Content-Type": "application/json",
};

/** TMDB watch provider IDs (US, subscription / major services). Used with Where to Watch data. */
const STREAMING_SERVICES = [
  { id: 8, label: "Netflix" },
  { id: 9, label: "Prime Video" },
  { id: 15, label: "Hulu" },
  { id: 337, label: "Disney+" },
  { id: 350, label: "Apple TV+" },
  { id: 386, label: "Peacock" },
  { id: 531, label: "Paramount+" },
  { id: 1899, label: "Max" },
  { id: 43, label: "Starz" },
  { id: 34, label: "AMC+" },
];

/**
 * Where you watch **India** (`watch_region=IN` ids; Prime Video is 119 in IN, not US 9).
 * JioHotstar (2336) replaces separate Hotstar / JioCinema. MX Player uses TMDB “Amazon MX Player” (1898), not legacy 515.
 * Used for the Streaming page filter, profile **Streaming services** pills, and Your Picks availability.
 */
const INDIA_STREAMING_SERVICES = [
  { id: 8, label: "Netflix" },
  { id: 119, label: "Prime Video" },
  { id: 2336, label: "JioHotstar" },
  { id: 237, label: "Sony LIV" },
  { id: 232, label: "Zee5" },
  { id: 532, label: "Aha" },
  { id: 1898, label: "MX Player" },
  { id: 11, label: "Mubi" },
];

/**
 * Where you watch **Canada** (`watch_region=CA` ids from TMDB `watch/providers`; Prime Video is 119 in CA, not US 9).
 * Used for the Streaming page filter, profile **Streaming services** pills, and Your Picks availability.
 */
const CANADA_STREAMING_SERVICES = [
  { id: 8, label: "Netflix" },
  { id: 119, label: "Prime Video" },
  { id: 337, label: "Disney+" },
  { id: 350, label: "Apple TV+" },
  { id: 230, label: "Crave" },
  { id: 531, label: "Paramount+" },
  { id: 146, label: "ICI TOU.TV" },
];

/** Streaming page service filter options. */
function streamingPageServicesForRegion(availabilityRegion) {
  if (availabilityRegion === "IN") return INDIA_STREAMING_SERVICES;
  if (availabilityRegion === "CA") return CANADA_STREAMING_SERVICES;
  return STREAMING_SERVICES;
}

/** Profile **Streaming services** pills — only services that exist in the Where you watch country. */
function profileStreamingServicesForRegion(availabilityRegion) {
  return streamingPageServicesForRegion(availabilityRegion);
}

/** Country name for Streaming / theaters copy. */
function availabilityRegionLabel(availabilityRegion) {
  if (availabilityRegion === "IN") return "India";
  if (availabilityRegion === "CA") return "Canada";
  return "US";
}

/**
 * Secondary Region → **Streaming** when profile secondary is **Indian**: same top three majors, then India-catalog SVOD.
 * Per-provider discover uses **US** `watch_region` for Netflix / Prime / Hulu (dense TMDB data) and **IN** for JioHotstar, Sony Liv, etc.
 * Primary Streaming page and profile “Where you watch” still use {@link STREAMING_SERVICES}.
 */
const SECONDARY_INDIAN_STREAMING_SERVICES = [
  { id: 8, label: "Netflix" },
  { id: 9, label: "Prime Video" },
  { id: 15, label: "Hulu" },
  { id: 2336, label: "JioHotstar" },
  { id: 237, label: "Sony Liv" },
  { id: 232, label: "Zee5" },
  { id: 309, label: "Sun Nxt" },
  { id: 2059, label: "Eros Now" },
];

/** TMDB `watch_region` for Indian secondary per-provider / shallow-provider discover (JustWatch India rows). */
const SECONDARY_INDIAN_STREAMING_WATCH_REGION = "IN";

function streamingServicesForSecondaryBlock(secondaryRegionKey) {
  return secondaryRegionKey === "indian" ? SECONDARY_INDIAN_STREAMING_SERVICES : STREAMING_SERVICES;
}

/**
 * Indian secondary **TV** service discover: `with_origin_country=IN` helps **Netflix** US strip density.
 * **Prime** / **Hulu** Indian catalog in TMDB is often not `IN` origin on discover — use broad US+provider + client filter only.
 */
const INDIAN_SECONDARY_TV_USE_ORIGIN_COUNTRY_IN_PROVIDER_ID = 8; // Netflix; not 9/15 (Prime/Hulu) — 6.0.14

async function fetchTMDB(path) {
  const res = await fetch(`${TMDB_BASE}${path}`, { headers: TMDB_HEADERS });
  return res.json();
}

/** Talk and News never sit on the public poster row. */
const LOGGED_OUT_SKIP_GENRES = new Set([10763, 10767]);
const LOGGED_OUT_POSTER_COUNT = 6;

function loggedOutPosterFromItem(item, type) {
  const overview = String(item?.overview || "").trim();
  const title = item?.title || item?.name;
  if (!item?.poster_path || !overview || !title) return null;
  const genres = Array.isArray(item.genre_ids) ? item.genre_ids : [];
  if (genres.some((id) => LOGGED_OUT_SKIP_GENRES.has(Number(id)))) return null;
  return {
    id: `${type}-${item.id}`,
    title,
    overview,
    poster: `${TMDB_IMG_HOST}/t/p/w342${item.poster_path}`,
  };
}

/** Six trending films and shows for the logged-out poster row. Overview is included for the popup. */
async function loadLoggedOutPosterRow() {
  const [movies, shows] = await Promise.all([
    fetchTMDB("/trending/movie/week?language=en-US"),
    fetchTMDB("/trending/tv/week?language=en-US"),
  ]);
  const movieRows = (movies?.results || []).map((item) => loggedOutPosterFromItem(item, "movie")).filter(Boolean);
  const showRows = (shows?.results || []).map((item) => loggedOutPosterFromItem(item, "tv")).filter(Boolean);
  const out = [];
  const n = Math.max(movieRows.length, showRows.length);
  for (let i = 0; i < n && out.length < LOGGED_OUT_POSTER_COUNT; i += 1) {
    if (movieRows[i]) out.push(movieRows[i]);
    if (out.length >= LOGGED_OUT_POSTER_COUNT) break;
    if (showRows[i]) out.push(showRows[i]);
  }
  return out;
}

/** TMDB search returns ~20 hits per page; preserve order, drop duplicate ids across pages. */
function dedupeTmdbSearchRows(ordered) {
  const seen = new Set();
  const out = [];
  for (const item of ordered) {
    if (item == null || item.id == null) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function isTmdbApiErrorPayload(json) {
  return Boolean(json && json.success === false);
}

function formatRuntimeMinutes(total) {
  const m = Number(total);
  if (!Number.isFinite(m) || m < 1) return null;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h < 1) return `${r}m`;
  if (r === 0) return `${h}h`;
  return `${h}h ${r}m`;
}

/** TMDB `YYYY-MM-DD` → `MM/DD/YYYY (US|CA|IN)` for the detail facts bar. */
function formatMarketReleaseDisplay(isoDate, regionCode) {
  if (!isoDate || typeof isoDate !== "string") return null;
  const d = isoDate.slice(0, 10);
  const parts = d.split("-").map((x) => Number(x));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, mo, day] = parts;
  const tag = regionCode === "IN" ? "IN" : regionCode === "CA" ? "CA" : "US";
  return `${String(mo).padStart(2, "0")}/${String(day).padStart(2, "0")}/${y} (${tag})`;
}

function formatUsReleaseDisplay(isoDate) {
  return formatMarketReleaseDisplay(isoDate, "US");
}

function releaseDatesForMarket(releasePayload, regionCode) {
  if (!releasePayload || !Array.isArray(releasePayload.results)) return [];
  const code = regionCode === "IN" || regionCode === "CA" ? regionCode : "US";
  const row = releasePayload.results.find((r) => r?.iso_3166_1 === code);
  return Array.isArray(row?.release_dates) ? row.release_dates : [];
}

function movieCertificationFromReleaseDatesPayload(releasePayload, regionCode) {
  const dates = releaseDatesForMarket(releasePayload, regionCode);
  const withCert = dates.filter((x) => typeof x?.certification === "string" && x.certification.trim());
  if (withCert.length === 0) return null;
  const theatrical = withCert.find((x) => Number(x.type) === 3);
  const pick = theatrical || withCert[0];
  return pick.certification.trim() || null;
}

function usMovieCertificationFromReleaseDatesPayload(releasePayload) {
  return movieCertificationFromReleaseDatesPayload(releasePayload, "US");
}

/** Theatrical (type 3) or limited (type 2) date for a watch-market. No primary-date fallback. */
function movieReleaseIsoForMarket(raw, regionCode) {
  const dates = releaseDatesForMarket(raw?.release_dates, regionCode);
  const theatrical = dates.find((x) => Number(x?.type) === 3 && typeof x?.release_date === "string")
    || dates.find((x) => Number(x?.type) === 2 && typeof x?.release_date === "string");
  return theatrical?.release_date ? theatrical.release_date.slice(0, 10) : null;
}

function genresLineFromTmdbDetail(raw) {
  const g = raw?.genres;
  if (!Array.isArray(g) || g.length === 0) return null;
  const names = g.map((x) => x?.name).filter(Boolean);
  if (names.length === 0) return null;
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Title detail — top billed cast names from TMDB `credits.cast` (text-only UI). */
const DETAIL_CAST_NAME_MAX = 6;

/** Director / created-by heading + names + cast from TMDB `credits` (+ TV `created_by`). */
function detailPeopleFromTmdbDetail(raw, mediaType) {
  const empty = { leadHeading: null, leadNamesLine: null, castLine: null };
  if (!raw || isTmdbApiErrorPayload(raw)) return empty;
  const credits = raw.credits;
  let leadHeading = null;
  let leadNamesLine = null;
  if (mediaType === "tv") {
    const created = [];
    if (Array.isArray(raw.created_by)) {
      for (const row of raw.created_by) {
        const n = typeof row?.name === "string" ? row.name.trim() : "";
        if (n && !created.includes(n)) created.push(n);
      }
    }
    if (created.length > 0) {
      leadHeading = "Created by";
      leadNamesLine = created.slice(0, 3).join(", ");
    }
  } else if (Array.isArray(credits?.crew)) {
    const directors = [];
    for (const row of credits.crew) {
      if (row?.job !== "Director") continue;
      const n = typeof row?.name === "string" ? row.name.trim() : "";
      if (n && !directors.includes(n)) directors.push(n);
    }
    if (directors.length > 0) {
      leadHeading = directors.length === 1 ? "Director" : "Directors";
      leadNamesLine = directors.slice(0, 2).join(", ");
    }
  }
  const castNames = [];
  if (Array.isArray(credits?.cast)) {
    for (const row of credits.cast) {
      if (castNames.length >= DETAIL_CAST_NAME_MAX) break;
      const n = typeof row?.name === "string" ? row.name.trim() : "";
      if (n) castNames.push(n);
    }
  }
  return {
    leadHeading,
    leadNamesLine,
    castLine: castNames.length > 0 ? castNames.join(", ") : null,
  };
}

/**
 * Single `/movie/{id}` or `/tv/{id}` response (optionally with append_to_release_*).
 * Returns strings for the shaded facts bar + tagline.
 */
function detailMetaFromTmdbDetail(raw, mediaType, regionCode = "US") {
  const empty = {
    tagline: null,
    genresLine: null,
    certification: null,
    runtimeLabel: null,
    releaseLabel: null,
    languageLabel: null,
    leadHeading: null,
    leadNamesLine: null,
    castLine: null,
  };
  if (!raw || isTmdbApiErrorPayload(raw)) return empty;
  const tag = typeof raw.tagline === "string" ? raw.tagline.trim() : "";
  const genresLine = genresLineFromTmdbDetail(raw);
  const languageLabel = formatOriginalLanguageDisplay(raw?.original_language) || null;
  if (mediaType === "tv") {
    let certification = null;
    const cr = raw.content_ratings?.results;
    const marketCode = regionCode === "IN" || regionCode === "CA" ? regionCode : "US";
    if (Array.isArray(cr)) {
      const market = cr.find((r) => r?.iso_3166_1 === marketCode);
      if (market?.rating) certification = String(market.rating).trim() || null;
    }
    let runtimeLabel = null;
    const ert = raw.episode_run_time;
    if (Array.isArray(ert) && ert.length > 0) {
      const mm = Number(ert[0]);
      if (Number.isFinite(mm) && mm > 0) runtimeLabel = `~${mm}m / ep`;
    }
    const releaseLabel = formatMarketReleaseDisplay(raw.first_air_date, marketCode);
    const people = detailPeopleFromTmdbDetail(raw, "tv");
    return {
      tagline: tag || null,
      genresLine,
      certification,
      runtimeLabel,
      releaseLabel,
      languageLabel,
      leadHeading: people.leadHeading,
      leadNamesLine: people.leadNamesLine,
      castLine: people.castLine,
    };
  }
  const marketCode = regionCode === "IN" || regionCode === "CA" ? regionCode : "US";
  const certification = movieCertificationFromReleaseDatesPayload(raw.release_dates, marketCode);
  const runtimeLabel = formatRuntimeMinutes(raw.runtime);
  const primaryReleaseIso = typeof raw.release_date === "string" ? raw.release_date.slice(0, 10) : null;
  const marketReleaseIso = movieReleaseIsoForMarket(raw, marketCode);
  const releaseLabel = marketCode === "US"
    ? formatMarketReleaseDisplay(primaryReleaseIso, "US")
    : formatMarketReleaseDisplay(marketReleaseIso || primaryReleaseIso, marketReleaseIso ? marketCode : "US");
  const people = detailPeopleFromTmdbDetail(raw, "movie");
  return {
    tagline: tag || null,
    genresLine,
    certification,
    runtimeLabel,
    releaseLabel,
    languageLabel,
    leadHeading: people.leadHeading,
    leadNamesLine: people.leadNamesLine,
    castLine: people.castLine,
  };
}

async function fetchTmdbSearchPages(mediaType, query, pageCount) {
  const pages = await Promise.all(
    Array.from({ length: pageCount }, (_, i) =>
      fetchTMDB(`/search/${mediaType}?query=${encodeURIComponent(query)}&page=${i + 1}`),
    ),
  );
  if (pages.some(isTmdbApiErrorPayload)) return { ok: false, rows: [] };
  const rows = dedupeTmdbSearchRows(pages.flatMap((p) => p?.results || []));
  return { ok: true, rows };
}

/** Avoid `?? []` on match payloads — a new array every render retriggers memos/effects and can flash strips. */
const EMPTY_MATCH_RECS = [];

/** Discover: how many TMDB search pages to merge (broader tail than website #2 ≠ API #2). */
const DISCOVER_SEARCH_PAGES = 2;
/** Live title list under the Discover field. One TMDB page, after the person pauses. */
const DISCOVER_SUGGEST_LIMIT = 8;
const DISCOVER_SUGGEST_DEBOUNCE_MS = 300;

function discoverSuggestionFromTmdb(item, type) {
  const originCountries = Array.isArray(item.origin_country)
    ? item.origin_country.filter((c) => typeof c === "string").map((c) => c.toUpperCase())
    : Array.isArray(item.production_countries)
      ? item.production_countries.map((c) => c?.iso_3166_1).filter((c) => typeof c === "string").map((c) => c.toUpperCase())
      : [];
  return {
    id: `${type}-${item.id}`,
    tmdbId: item.id,
    type,
    title: item.title || item.name || "",
    year: (item.release_date || item.first_air_date || "").slice(0, 4),
    releaseDate: tmdbReleaseDateString(item),
    synopsis: item.overview || "",
    poster: item.poster_path ? `${TMDB_IMG}${item.poster_path}` : null,
    backdrop: item.backdrop_path ? `${TMDB_IMG_BACKDROP}${item.backdrop_path}` : null,
    tmdbRating: Math.round((Number(item.vote_average) || 0) * 10) / 10,
    genreIds: item.genre_ids || [],
    language: item.original_language || "en",
    originCountries,
  };
}

/** One page of movie and TV names for the Discover field. People are left out. */
async function fetchDiscoverSuggestions(query, activeFilter) {
  const filterType = activeFilter === "Movies" ? "movie" : activeFilter === "TV Shows" ? "tv" : null;
  const path = filterType
    ? `/search/${filterType}?query=${encodeURIComponent(query)}&page=1`
    : `/search/multi?query=${encodeURIComponent(query)}&page=1`;
  const page = await fetchTMDB(path);
  if (isTmdbApiErrorPayload(page)) return [];
  const wantsAnimationOnly = isAnimationIntentQuery(query);
  const raw = (page?.results || []).filter((item) => {
    const type = filterType || item.media_type;
    const title = item?.title || item?.name;
    return (type === "movie" || type === "tv") && String(title || "").trim();
  });
  const filtered = wantsAnimationOnly
    ? raw.filter((item) => hasExcludedGenre(item))
    : filterDefaultExcludedGenres(raw);
  return filtered.slice(0, DISCOVER_SUGGEST_LIMIT).map((item) => {
    const type = filterType || item.media_type;
    return discoverSuggestionFromTmdb(item, type);
  });
}
const DISCOVER_ALL_CAP_MOVIES = 40;
const DISCOVER_ALL_CAP_TV = 40;
const DISCOVER_SINGLE_TYPE_CAP = 40;

/** v3.2.0: Rate now — max overlap candidates to rank before TMDB hydrate + genre filter (then slice to ONBOARDING_COUNT). */
const RATE_NOW_OVERLAP_CANDIDATE_CAP = 48;
/** v3.2.0: Parallel TMDB detail fetches per batch (avoid bursting read token). */
const RATE_NOW_TMDB_FETCH_CONCURRENCY = 8;

/**
 * Your Picks: **CF predicted** (neighbor-backed), then **high predicted** (match rows without overlap),
 * then **popular** (catalogue / TMDB). Main row loads **5 at a time** up to 20.
 */
const YOUR_PICKS_BATCH_SIZE = 5;
const YOUR_PICKS_VISIBLE_MAX = 20;
/** Max titles per Discover `predict_cached` batch (Edge + DB bound). */
const DISCOVER_PREDICT_CACHED_CAP = 120;
/** After `your_picks_page`, compute CF overlays for this many rec ids (cold cache — Edge only reads DB in `your_picks_page`). */
const YOUR_PICKS_PREDICT_CACHED_CAP = 80;
/** Parallel TMDB `/watch/providers` fetches when building Your Picks strips (streaming filter on). */
const YOUR_PICKS_WATCH_PROVIDER_FETCH_CONCURRENCY = 8;
/**
 * Unrated catalogue titles (by popularity) to run `predict_cached` on for Your Picks — same per-title
 * CF path as Pulse / Streaming when `match_recommendations_from_neighbors` omits a title (top-220 + catalogue join).
 */
const YOUR_PICKS_CATALOG_PREDICT_CAP = 96;

/** Stable id for catalogue rows (handles `id` vs type+tmdbId after JSON). */
function mediaIdKey(movie) {
  if (!movie) return null;
  if (movie.id != null && movie.id !== "") {
    const p = parseMediaKey(movie.id);
    if (p) return `${p.type}-${p.tmdbId}`;
    return String(movie.id);
  }
  const tid = movie.tmdbId;
  const ty = movie.type;
  if (tid != null && ty) return `${String(ty).toLowerCase()}-${Number(tid)}`;
  return null;
}

/** Match `userRatings` keys when `movie.id` is missing after JSON (Your Picks pools only). */
function recMovieRowId(rec) {
  return mediaIdKey(rec?.movie);
}

/** Grow **For you** toward `cap` from `pool` (rotation / sort already applied upstream). */
function topUpYourPicksStrip1Only(strip1, pool, cap) {
  const used = new Set(strip1.map((r) => recMovieRowId(r)).filter(Boolean));
  const out = [...strip1];
  for (const r of pool) {
    if (out.length >= cap) break;
    const rid = recMovieRowId(r);
    if (!rid || used.has(rid)) continue;
    out.push(r);
    used.add(rid);
  }
  return out;
}

/** v3.0.0: Parse catalogue id (`movie-123`, `tv-456`) for `get_cinemastro_title_avgs` RPC payloads. */
function parseMediaKey(id) {
  if (id == null || id === "") return null;
  const s = String(id);
  const i = s.indexOf("-");
  if (i <= 0) return null;
  const type = s.slice(0, i).toLowerCase();
  const tmdbId = parseInt(s.slice(i + 1), 10);
  if (!Number.isFinite(tmdbId) || (type !== "movie" && type !== "tv")) return null;
  return { type, tmdbId };
}

/** Canonical key for `cinemastroAvgByKey` / RPC merge (must match `mediaIdKey` catalogue ids: `movie-123`). */
function cinemastroAvgKeyFromRow(row) {
  if (row?.tmdb_id == null || row?.media_type == null) return null;
  const ty = String(row.media_type).trim().toLowerCase();
  const tid = Number(row.tmdb_id);
  if (!Number.isFinite(tid) || (ty !== "movie" && ty !== "tv")) return null;
  return `${ty}-${tid}`;
}

/** PostgREST usually returns an array; normalize single-row or odd shapes so merges never silently drop. */
function normalizeCinemastroRpcRows(data) {
  if (data == null) return [];
  if (Array.isArray(data)) return data;
  if (typeof data === "object" && ("tmdb_id" in data || "avg_score" in data)) return [data];
  return [];
}

/** Cinemastro personal prediction exists only when neighbours rated this title (`predict` / strip Rec with real overlap). */
function hasPersonalPrediction(pred) {
  if (!pred) return false;
  return Number(pred.neighborCount ?? pred.neighbor_count ?? 0) >= 1;
}

/** Edge `Rec` rows may use `neighbor_count` (snake_case) in JSON — strips + Your Picks sort must match. */
function recNeighborCount(rec) {
  if (!rec || typeof rec !== "object") return 0;
  return Number(rec.neighborCount ?? rec.neighbor_count ?? 0);
}

/**
 * ✨ Pick = strict CF list only (`match` `recommendations` from `getRecommendations`).
 * 📈 Popular = theater / streaming pool and client `tmdbOnlyRec` fallbacks (same strip, different source).
 */
function toYourPicksStripRows(recs, cfRecommendationIdSet) {
  return recs.map((r) => {
    const id = mediaIdKey(r?.movie);
    const kind = id && cfRecommendationIdSet.has(id) ? "pick" : "popular";
    return { rec: r, kind };
  });
}

// ---------------------------------------------------------------------------
// SPA URL overlays (v2.1.0)
// ---------------------------------------------------------------------------
// `history.pushState` with an unchanged URL works with Safari’s toolbar ← back,
// but iOS edge-swipe and Mac trackpad “back” often need a distinct URL per step.
// We use short query keys; `popstate` still drives closing detail/legal.
const SPA_QS_DETAIL = "detail";
const SPA_QS_LEGAL = "legal";
const SPA_LEGAL_SCREENS = new Set(["privacy", "terms", "about", "help"]);
/** Only hydrate `?detail=` / `?legal=` after primary nav is up — avoids racing splash/auth/onboarding. */
const SPA_DEEPLINK_READY_SCREENS = new Set(["circles", "new-this-week", "pulse", "in-theaters", "streaming-page", "secondary-region", "your-picks", "discover", "profile", "watchlist", "rated", "mood-results"]);

/** Legal routes use path URLs `/privacy`, `/terms`, `/about` (legacy `?legal=` still read on load). */
function pathnameLegalSegment(pathname) {
  const seg = String(pathname || "").replace(/^\/+|\/+$/g, "").split("/")[0];
  return SPA_LEGAL_SCREENS.has(seg) ? seg : null;
}

/** One overlay at a time: title id (`movie-769`) or legal screen path `/privacy` etc. */
function spaUrlForOverlay(overlay) {
  const u = new URL(window.location.href);
  if (overlay.detail) {
    u.searchParams.delete(SPA_QS_DETAIL);
    u.searchParams.delete(SPA_QS_LEGAL);
    if (pathnameLegalSegment(u.pathname)) {
      u.pathname = "/";
    }
    u.searchParams.set(SPA_QS_DETAIL, overlay.detail);
    return `${u.pathname}${u.search}${u.hash}`;
  }
  if (overlay.legal) {
    return `/${overlay.legal}${u.hash}`;
  }
  return `${u.pathname}${u.search}${u.hash}`;
}

function spaUrlWithoutOverlays() {
  const u = new URL(window.location.href);
  const legalSeg = pathnameLegalSegment(u.pathname);
  if (legalSeg) {
    u.pathname = "/";
  }
  if (readJoinInviteTokenFromPath(u.pathname)) {
    u.pathname = "/";
  }
  u.searchParams.delete(SPA_QS_DETAIL);
  u.searchParams.delete(SPA_QS_LEGAL);
  return `${u.pathname}${u.search}${u.hash}`;
}

/** First TMDB catalogue fetch starts after the home list is on screen (or this safety timeout). */
const CATALOGUE_BOOTSTRAP_SAFETY_MS = 22_000;
/** If the home list never reports back, start the other title lists anyway. */
const HOME_FEED_RELEASE_MS = 20_000;
/** PostgREST stops a single read at this many rows. Later pages load after the opening page. */
const RATINGS_PAGE_SIZE = 1000;

function mapsFromRatingRows(ratingsData, seasonData) {
  const wholeMap = {};
  const anchorScores = {};
  for (const r of ratingsData || []) {
    const ty = String(r.media_type ?? "").toLowerCase();
    if (ty !== "movie" && ty !== "tv") continue;
    const tid = Number(r.tmdb_id);
    if (!Number.isFinite(tid)) continue;
    const key = `${ty}-${tid}`;
    if (r.score_from_seasons === true) anchorScores[key] = r.score;
    else wholeMap[key] = r.score;
  }
  const seasonMap = seasonRatingsMapFromRows(seasonData);
  const ratingsMap = buildEffectiveRatingsMap(wholeMap, seasonMap);
  for (const [key, score] of Object.entries(anchorScores)) {
    if (!(key in ratingsMap)) ratingsMap[key] = score;
  }
  return { wholeMap, seasonMap, ratingsMap };
}

/** Keep a score saved while later pages were still loading. */
function mergeMapPreservingEdits(rebuilt, prev, snapshot) {
  const next = { ...rebuilt };
  for (const key of Object.keys(snapshot || {})) {
    if (!Object.prototype.hasOwnProperty.call(prev, key)) delete next[key];
  }
  for (const [key, value] of Object.entries(prev || {})) {
    if (snapshot?.[key] !== value) next[key] = value;
  }
  return next;
}
/** Startup logo + circle must stop if the session check or the following load never finishes. */
const STARTUP_COVER_MAX_MS = 15_000;
/** Defer non-critical home fetches so first paint / post-login routing wins on slow mobile networks. */
const WHATS_HOT_FETCH_DEFER_MS = 450;
const SECONDARY_STRIP_FETCH_DEFER_MS = 550;
/** Streaming page TMDB fetch: short defer after route paint. */
const STREAMING_PAGE_FETCH_DEFER_MS = 200;
/** Max titles per user watchlist (keep in sync with migration `enforce_watchlist_max_per_user`). */
const WATCHLIST_MAX = 30;

function getRegionLanguageCodes(regionKeys) {
  if (!Array.isArray(regionKeys) || regionKeys.length === 0) return [];
  return [...new Set(
    PROFILE_REGION_OPTIONS
      .filter(option => regionKeys.includes(option.id))
      .flatMap(option => option.languages || [])
      .map(code => String(code).toLowerCase()),
  )];
}

/** `origin_country` on discover / list payloads (raw TMDB). */
function rawTmdbItemHasOriginIn(item) {
  const raw = item?.origin_country;
  if (!Array.isArray(raw) || raw.length === 0) return false;
  return raw.map((c) => String(c).toUpperCase()).includes("IN");
}

/** `originCountries` on {@link normalizeTMDBItem} rows. */
function normalizedTmdbItemHasOriginIn(norm) {
  const raw = norm?.originCountries;
  if (!Array.isArray(raw) || raw.length === 0) return false;
  return raw.map((c) => String(c).toUpperCase()).includes("IN");
}

/**
 * Indian secondary taste: `original_language` in profile bucket (hi, ta, …) **or** India as origin.
 * Many Indian Netflix / US-catalog titles are `original_language: en` in TMDB; editorial lists still match `origin_country: IN`.
 */
function filterNormalizedRowsByIndianSecondaryTaste(rows, langCodes) {
  if (!Array.isArray(langCodes) || langCodes.length === 0) return rows;
  const allow = new Set(langCodes.map((c) => String(c).toLowerCase()));
  return (rows || []).filter((m) => {
    if (allow.has(String(m?.language || "").toLowerCase())) return true;
    return normalizedTmdbItemHasOriginIn(m);
  });
}

/**
 * Deduplicate by TMDB id; keep **newer** `releaseDate` (then popularity) for secondary streaming strips.
 * `cap` = {@link SECONDARY_STRIP_TAB_CAP} in practice.
 */
function mergeSecondaryStripByNewestUnique(rows, cap) {
  if (!Array.isArray(rows) || cap < 1) return [];
  const sorted = [...rows].sort((a, b) => {
    const da = a?.releaseDate || "0000-00-00";
    const db = b?.releaseDate || "0000-00-00";
    if (db !== da) return String(db).localeCompare(String(da));
    return (Number(b?.popularity) || 0) - (Number(a?.popularity) || 0);
  });
  const seen = new Set();
  const out = [];
  for (const m of sorted) {
    if (m?.tmdbId == null) continue;
    if (seen.has(m.tmdbId)) continue;
    seen.add(m.tmdbId);
    out.push(m);
    if (out.length >= cap) break;
  }
  return out;
}

/** /discover/tv uses first_air_date.* — movie uses primary_release_date.* */
function tmdbTvParamsFromMovieParams(movieOriented) {
  const tv = new URLSearchParams(movieOriented.toString());
  const gte = tv.get("primary_release_date.gte");
  const lte = tv.get("primary_release_date.lte");
  tv.delete("primary_release_date.gte");
  tv.delete("primary_release_date.lte");
  if (gte) tv.set("first_air_date.gte", gte);
  if (lte) tv.set("first_air_date.lte", lte);
  return tv;
}

/** Legacy rows used `/tmdb-images/...` (dev proxy); DB may store bare paths. */
function normalizeWatchlistPosterUrl(poster) {
  if (poster == null || poster === "") return null;
  const s = String(poster).trim();
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith("/tmdb-images")) {
    return `${TMDB_IMG_HOST}${s.slice("/tmdb-images".length)}`;
  }
  const path = s.startsWith("/") ? s : `/${s}`;
  return `${TMDB_IMG}${path}`;
}

function buildWatchlistFromRows(watchlistData, catalogue) {
  if (!watchlistData?.length) return [];
  const sorted = [...watchlistData].sort(
    (a, b) => (Number(a.sort_index) || 0) - (Number(b.sort_index) || 0),
  );
  const movieMap = Object.fromEntries(catalogue.map(m => [m.id, m]));
  return sorted.map((w) => {
    const ty = String(w.media_type ?? "movie").toLowerCase() === "tv" ? "tv" : "movie";
    const id = `${ty}-${w.tmdb_id}`;
    const base = movieMap[id] || { id, tmdbId: w.tmdb_id, type: ty, title: w.title, poster: w.poster };
    const poster = normalizeWatchlistPosterUrl(base.poster);
    const fromGroup = w.source_circle_id != null;
    const si = Number(w.sort_index);
    const tidNum = Number(w.tmdb_id);
    return {
      ...base,
      type: ty,
      tmdbId: Number.isFinite(Number(base.tmdbId)) ? Number(base.tmdbId) : tidNum,
      poster: poster ?? base.poster,
      fromGroup,
      source_circle_id: w.source_circle_id ?? null,
      sort_index: Number.isFinite(si) ? si : 0,
    };
  }).filter(Boolean);
}

/** TMDB genre id → short label (movie + TV). Used for watchlist meta line. */
const TMDB_GENRE_NAME_BY_ID = new Map([
  [28, "Action"], [12, "Adventure"], [16, "Animation"], [35, "Comedy"], [80, "Crime"],
  [99, "Documentary"], [18, "Drama"], [10751, "Family"], [14, "Fantasy"], [36, "History"],
  [27, "Horror"], [10402, "Music"], [9648, "Mystery"], [10749, "Romance"], [878, "Sci-Fi"],
  [10770, "TV Movie"], [53, "Thriller"], [10752, "War"], [37, "Western"],
  [10759, "Action & Adventure"], [10762, "Kids"], [10763, "News"], [10764, "Reality"],
  [10765, "Sci-Fi & Fantasy"], [10766, "Soap"], [10767, "Talk"], [10768, "War & Politics"],
]);

function firstWatchlistGenreName(movie) {
  const ids = movie?.genreIds;
  if (!Array.isArray(ids) || ids.length === 0) return null;
  for (const raw of ids) {
    const id = Number(raw);
    if (!Number.isFinite(id)) continue;
    const label = TMDB_GENRE_NAME_BY_ID.get(id);
    if (label) return label;
  }
  return null;
}

/** One line under the title: type · year · TMDB score · genre (omits missing pieces except type/year placeholders). */
function formatWatchlistMetaLine(movie) {
  const parts = [];
  const t = movie?.type === "tv" ? "TV" : movie?.type === "movie" ? "Movie" : "—";
  parts.push(t);
  const y = movie?.year != null && String(movie.year).trim() !== "" ? String(movie.year) : null;
  parts.push(y ?? "—");
  const tr = movie?.tmdbRating;
  if (tr != null && Number.isFinite(Number(tr))) parts.push(`TMDB ${Number(tr).toFixed(1)}`);
  const g = firstWatchlistGenreName(movie);
  if (g) parts.push(g);
  return parts.join(" · ");
}

/** YYYY-MM-DD from TMDB when present (movies: release_date; TV: first_air_date). */
function tmdbReleaseDateString(item) {
  const raw = item?.release_date || item?.first_air_date || "";
  return raw.length >= 10 ? raw.slice(0, 10) : null;
}

function normalizeTMDBItem(item, type) {
  const originCountries = Array.isArray(item.origin_country)
    ? item.origin_country.filter(c => typeof c === "string").map(c => c.toUpperCase())
    : Array.isArray(item.production_countries)
      ? item.production_countries.map(c => c?.iso_3166_1).filter(c => typeof c === "string").map(c => c.toUpperCase())
      : [];
  return {
    id: `${type}-${item.id}`,
    tmdbId: item.id,
    type,
    title: item.title || item.name,
    year: (item.release_date || item.first_air_date || "").slice(0, 4),
    releaseDate: tmdbReleaseDateString(item),
    genre: type === "movie" ? "Movie" : "TV Show",
    genreIds: Array.isArray(item.genre_ids)
      ? item.genre_ids
      : Array.isArray(item.genres)
        ? item.genres.map((g) => Number(g?.id)).filter((n) => Number.isFinite(n))
        : [],
    synopsis: item.overview || "",
    poster: item.poster_path ? `${TMDB_IMG}${item.poster_path}` : null,
    backdrop: item.backdrop_path ? `${TMDB_IMG_BACKDROP}${item.backdrop_path}` : null,
    tmdbRating: Math.round(item.vote_average * 10) / 10,
    popularity: item.popularity,
    language: item.original_language || "en",
    originCountries,
  };
}

function hasExcludedGenre(item, excludedGenreIds = DEFAULT_EXCLUDED_GENRE_IDS) {
  const raw = item?.genre_ids ?? item?.genreIds ?? [];
  if (!Array.isArray(raw) || raw.length === 0) return false;
  const ids = new Set(raw.map((g) => Number(g)).filter((n) => Number.isFinite(n)));
  return excludedGenreIds.some((id) => ids.has(id));
}

function filterDefaultExcludedGenres(items, allowAnimation = false) {
  if (allowAnimation) return items;
  return (items || []).filter((item) => !hasExcludedGenre(item));
}

/**
 * TMDB TV **Talk** (10767) and **News** (10763). Never offered in browsing catalogs (Your Picks, Streaming, Pulse,
 * In Theaters, secondary region, mood picks). Rated history, Profile stats, search, and circle member ratings keep them.
 */
const CATALOG_EXCLUDED_GENRE_IDS = Object.freeze([10767, 10763]);

/** Reads raw TMDB `genre_ids`, normalized `genreIds`, or detail `genres: [{ id }]`. */
function isCatalogExcludedTitle(item) {
  if (hasExcludedGenre(item, CATALOG_EXCLUDED_GENRE_IDS)) return true;
  const genres = item?.genres;
  if (!Array.isArray(genres) || genres.length === 0) return false;
  return genres.some((g) => CATALOG_EXCLUDED_GENRE_IDS.includes(Number(g?.id ?? g)));
}

function filterCatalogExcludedTitles(items) {
  return (items || []).filter((item) => item && !isCatalogExcludedTitle(item));
}

/** Browsing catalogs: default exclusions (Animation) plus {@link CATALOG_EXCLUDED_GENRE_IDS}. */
function filterBrowseCatalogGenres(items) {
  return filterCatalogExcludedTitles(filterDefaultExcludedGenres(items));
}

/** Main **Streaming** page only: hidden by default unless user includes them via the Genres control. Family (10751) is not excluded. */
const STREAMING_PAGE_HIDABLE_GENRE_IDS = Object.freeze([16, 99, 10764, 10762]); // Animation, Documentary, Reality, Kids

/** Labels for {@link STREAMING_PAGE_HIDABLE_GENRE_IDS} (UI toggles). */
const STREAMING_PAGE_GENRE_TOGGLE_OPTIONS = Object.freeze([
  { id: 16, label: "Animation" },
  { id: 99, label: "Documentary" },
  { id: 10764, label: "Reality" },
  { id: 10762, label: "Kids" },
]);

function streamingPageExcludedGenreIds(includedHidableIds) {
  const inc = new Set(
    (includedHidableIds || []).map((n) => Number(n)).filter((n) => Number.isFinite(n)),
  );
  return STREAMING_PAGE_HIDABLE_GENRE_IDS.filter((id) => !inc.has(id));
}

function filterStreamingPageExcludedGenres(items, includedHidableIds) {
  const excluded = streamingPageExcludedGenreIds(includedHidableIds);
  return filterCatalogExcludedTitles(items).filter((item) => !hasExcludedGenre(item, excluded));
}

function formatIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function dateDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return formatIsoDate(d);
}

function withinPastDays(dateString, days) {
  if (!dateString) return false;
  const thenMs = Date.parse(dateString);
  if (!Number.isFinite(thenMs)) return false;
  const ageMs = Date.now() - thenMs;
  return ageMs >= 0 && ageMs <= days * 24 * 60 * 60 * 1000;
}

/** Circles list: “last activity in circle” line from `latest_share_at` (any member; local calendar). */
function formatCircleListLastActivity(isoOrString) {
  if (isoOrString == null || isoOrString === "") return null;
  const d = new Date(isoOrString);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startThat = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startToday - startThat) / (24 * 60 * 60 * 1000));
  if (diffDays < 0) {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  if (diffDays === 0) {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

/** Limited theatrical (TMDB release type 2) in `regionCode`: newest type-2 date within `maxDays`, or pass if no type-2 row there. */
function passesTheatricalLimitedWindow(releasePayload, maxDays, regionCode) {
  const marketDates = Array.isArray(releasePayload?.results)
    ? releasePayload.results.find((r) => r?.iso_3166_1 === regionCode)?.release_dates || []
    : [];
  const limitedDates = marketDates
    .filter((r) => Number(r?.type) === 2 && typeof r?.release_date === "string")
    .map((r) => r.release_date.slice(0, 10))
    .filter(Boolean)
    .sort();
  if (limitedDates.length === 0) return true;
  const newestLimited = limitedDates[limitedDates.length - 1];
  return withinPastDays(newestLimited, maxDays);
}

function passesUsTheatricalLimitedWindow(releasePayload, maxDays) {
  return passesTheatricalLimitedWindow(releasePayload, maxDays, "US");
}

async function fetchTvDetailsById(ids = []) {
  const uniqueIds = [...new Set((ids || []).filter((id) => Number.isFinite(Number(id))))].slice(0, 30);
  const detailRows = await Promise.all(uniqueIds.map(async (id) => {
    try {
      const d = await fetchTMDB(`/tv/${id}?language=en-US`);
      return [id, d];
    } catch {
      return [id, null];
    }
  }));
  return new Map(detailRows);
}

async function fetchMovieReleaseDatesById(ids = []) {
  const uniqueIds = [...new Set((ids || []).filter((id) => Number.isFinite(Number(id))))].slice(0, 40);
  const rows = await Promise.all(uniqueIds.map(async (id) => {
    try {
      const d = await fetchTMDB(`/movie/${id}/release_dates`);
      return [id, d];
    } catch {
      return [id, null];
    }
  }));
  return new Map(rows);
}

function isAnimationIntentQuery(query) {
  return /(animation|animated|anime|cartoon|pixar|ghibli|disney)/i.test(String(query || ""));
}

function isDocumentaryLike(item) {
  const text = `${item?.title || item?.name || ""} ${item?.synopsis || item?.overview || ""}`.toLowerCase();
  return /(documentary|docuseries|docu-series|docu series|true story documentary|nature series|travel documentary)/i.test(text);
}

function passesMoodRegionFilter(item, selectedRegions) {
  if (!Array.isArray(selectedRegions) || selectedRegions.length === 0 || selectedRegions.includes("any")) return true;
  const lang = String(item?.language || "").toLowerCase();
  const originCountries = Array.isArray(item?.originCountries)
    ? item.originCountries.map((c) => String(c).toUpperCase())
    : [];
  const hasOrigin = originCountries.length > 0;

  const HOLLYWOOD_COUNTRIES = new Set(["US", "GB", "CA", "AU", "NZ"]);
  const INDIAN_COUNTRIES = new Set(["IN"]);
  const regionLanguages = new Map(MOOD_CARDS[0].options.map((o) => [o.id, o.languages || []]));

  const languageMatch = selectedRegions.some((r) => (regionLanguages.get(r) || []).includes(lang));
  const hollywoodSelected = selectedRegions.includes("en");
  const indianSelected = selectedRegions.includes("indian");
  const hollywoodCountryMatch = originCountries.length > 0 && originCountries.every((c) => HOLLYWOOD_COUNTRIES.has(c));
  const indianCountryMatch = originCountries.some((c) => INDIAN_COUNTRIES.has(c));
  const nonCountryRegionSelected = selectedRegions.some((r) => !["en", "indian", "any"].includes(r));

  // For hollywood/indian, enforce origin-country when present; otherwise allow language fallback.
  if (hollywoodSelected || indianSelected) {
    if (hasOrigin) {
      if (hollywoodSelected && hollywoodCountryMatch) return true;
      if (indianSelected && indianCountryMatch) return true;
      return nonCountryRegionSelected ? languageMatch : false;
    }
    return nonCountryRegionSelected ? languageMatch : false;
  }
  return languageMatch;
}

/** US theatrical pool: normalized movies, newest wide/limited release first (for Now Playing strip). */
function sortTheatricalMoviesByReleaseDateDesc(items) {
  return [...items].sort((a, b) => {
    const da = Date.parse(a.releaseDate || `${a.year}-01-01`) || 0;
    const db = Date.parse(b.releaseDate || `${b.year}-01-01`) || 0;
    if (db !== da) return db - da;
    return Number(b.popularity ?? 0) - Number(a.popularity ?? 0);
  });
}

/** Streaming page “Now” order: newest release/air date first, popularity tiebreak. */
function sortStreamingByReleaseDateDesc(items) {
  return [...items].sort((a, b) => {
    const da = Date.parse(a.releaseDate || `${a.year}-01-01`) || 0;
    const db = Date.parse(b.releaseDate || `${b.year}-01-01`) || 0;
    if (db !== da) return db - da;
    return Number(b.popularity ?? 0) - Number(a.popularity ?? 0);
  });
}

/** Streaming page “Popular” order: TMDB popularity → vote avg → release (mirrors theaters). */
function sortStreamingByPopularityDesc(items) {
  return [...items].sort((a, b) => {
    const popDiff = Number(b.popularity ?? 0) - Number(a.popularity ?? 0);
    if (popDiff !== 0) return popDiff;
    const ratingDiff = Number(b.tmdbRating ?? 0) - Number(a.tmdbRating ?? 0);
    if (ratingDiff !== 0) return ratingDiff;
    const da = Date.parse(a.releaseDate || `${a.year}-01-01`) || 0;
    const db = Date.parse(b.releaseDate || `${b.year}-01-01`) || 0;
    return db - da;
  });
}

/**
 * US theatrical: **Now** = `now_playing` + gates, release-date order. **Popular** = `/trending/movie/week` (pages 1–2),
 * same genre / released / language / US limited-window gates; **trending order** (parallel to main Streaming “popular”).
 */
async function fetchInTheaters(regionKeys = []) {
  try {
    const LIMITED_THEATRICAL_MAX_DAYS = 14;
    const langCodes = getRegionLanguageCodes(regionKeys);
    const now = formatIsoDate(new Date());
    const [p1, p2, w1, w2] = await Promise.all([
      fetchTMDB("/movie/now_playing?language=en-US&region=US&page=1"),
      fetchTMDB("/movie/now_playing?language=en-US&region=US&page=2"),
      fetchTMDB("/trending/movie/week?language=en-US"),
      fetchTMDB("/trending/movie/week?language=en-US&page=2"),
    ]);

    const filterLangAndReleased = (item) =>
      item?.release_date &&
      item.release_date <= now &&
      (langCodes.length > 0 ? langCodes.includes(String(item?.original_language || "").toLowerCase()) : true);

    const mergedNp = filterBrowseCatalogGenres([...(p1.results || []), ...(p2.results || [])]).filter(filterLangAndReleased);

    const dedupedNp = [...new Map(mergedNp.map((item) => [item.id, item])).values()];
    const releaseDatesMapNp = await fetchMovieReleaseDatesById(dedupedNp.map((item) => item.id));
    const gatedNp = dedupedNp.filter((item) =>
      passesUsTheatricalLimitedWindow(releaseDatesMapNp.get(item.id), LIMITED_THEATRICAL_MAX_DAYS),
    );
    const normalizedNp = gatedNp.map((item) => normalizeTMDBItem(item, "movie"));
    const nowPlaying = sortTheatricalMoviesByReleaseDateDesc(normalizedNp).slice(0, IN_THEATERS_PAGE_STRIP_CAP);

    const trendingMerged = [...(w1.results || []), ...(w2.results || [])];
    const trendingDeduped = [...new Map(trendingMerged.map((item) => [item.id, item])).values()];
    const trendingPreGate = filterBrowseCatalogGenres(trendingDeduped).filter(filterLangAndReleased);
    const releaseDatesMapTrend = await fetchMovieReleaseDatesById(trendingPreGate.map((item) => item.id));
    const trendingGated = trendingPreGate.filter((item) =>
      passesUsTheatricalLimitedWindow(releaseDatesMapTrend.get(item.id), LIMITED_THEATRICAL_MAX_DAYS),
    );
    const popularInTheaters = trendingGated
      .slice(0, IN_THEATERS_PAGE_STRIP_CAP)
      .map((item) => normalizeTMDBItem(item, "movie"));

    return { nowPlaying, popularInTheaters };
  } catch {
    return { nowPlaying: [], popularInTheaters: [] };
  }
}

/** Languages that belong on the India in-theaters row. Preferred codes lead; the rest follow. */
const INDIA_THEATER_LANGS = new Set(["hi", "ta", "te", "ml", "kn", "bn", "mr", "pa", "gu", "or", "as", "ur"]);

/**
 * India theatrical: `now_playing?region=IN`, paged. Main row is Indian languages
 * (`languageFirst` order, then the others by popularity). Second row is everything else
 * playing in India (mostly Hollywood). No US release-window gate.
 */
async function fetchIndiaInTheaters(languageFirst = []) {
  try {
    const now = formatIsoDate(new Date());
    const first = (languageFirst || []).map((code) => String(code).toLowerCase());
    const collected = [];
    let totalPages = 1;
    for (let page = 1; page <= totalPages && page <= 8; page += 1) {
      const data = await fetchTMDB(`/movie/now_playing?language=en-US&region=IN&page=${page}`);
      if (isTmdbApiErrorPayload(data)) break;
      if (page === 1) totalPages = Math.min(Number(data?.total_pages) || 1, 8);
      collected.push(...(data?.results || []));
    }
    const deduped = [...new Map(
      filterBrowseCatalogGenres(collected)
        .filter((item) => item?.id != null && item?.release_date && item.release_date <= now)
        .map((item) => [item.id, item]),
    ).values()];
    const indian = [];
    const other = [];
    for (const item of deduped) {
      const lang = String(item?.original_language || "").toLowerCase();
      if (INDIA_THEATER_LANGS.has(lang)) indian.push(item);
      else other.push(item);
    }
    const byPopularity = (a, b) => (Number(b?.popularity) || 0) - (Number(a?.popularity) || 0);
    indian.sort((a, b) => {
      const ra = first.indexOf(String(a?.original_language || "").toLowerCase());
      const rb = first.indexOf(String(b?.original_language || "").toLowerCase());
      const ga = ra === -1 ? 99 : ra;
      const gb = rb === -1 ? 99 : rb;
      if (ga !== gb) return ga - gb;
      return byPopularity(a, b);
    });
    other.sort(byPopularity);
    return {
      nowPlaying: indian.slice(0, IN_THEATERS_PAGE_STRIP_CAP).map((item) => normalizeTMDBItem(item, "movie")),
      popularInTheaters: other.slice(0, IN_THEATERS_PAGE_STRIP_CAP).map((item) => normalizeTMDBItem(item, "movie")),
    };
  } catch {
    return { nowPlaying: [], popularInTheaters: [] };
  }
}

/**
 * Canada theatrical: `now_playing?region=CA` (all pages, up to 4), released, “Regions to show” languages, and the
 * 14-day limited-release gate on **CA** release dates. **Now** = newest release first; **Popular** = same pool by
 * TMDB popularity (what is playing in Canada, not the global trending week).
 */
async function fetchCanadaInTheaters(regionKeys = []) {
  try {
    const LIMITED_THEATRICAL_MAX_DAYS = 14;
    const MAX_PAGES = 4;
    const langCodes = getRegionLanguageCodes(regionKeys);
    const now = formatIsoDate(new Date());
    const first = await fetchTMDB("/movie/now_playing?language=en-US&region=CA&page=1");
    if (isTmdbApiErrorPayload(first)) return { nowPlaying: [], popularInTheaters: [] };
    const totalPages = Math.min(Number(first?.total_pages) || 1, MAX_PAGES);
    const rest = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, i) =>
        fetchTMDB(`/movie/now_playing?language=en-US&region=CA&page=${i + 2}`),
      ),
    );
    const collected = [first, ...rest.filter((p) => !isTmdbApiErrorPayload(p))].flatMap((p) => p?.results || []);
    const deduped = [...new Map(
      filterBrowseCatalogGenres(collected)
        .filter((item) =>
          item?.id != null &&
          item?.release_date &&
          item.release_date <= now &&
          (langCodes.length > 0 ? langCodes.includes(String(item?.original_language || "").toLowerCase()) : true),
        )
        .map((item) => [item.id, item]),
    ).values()];
    const ids = deduped.map((item) => item.id);
    const releaseChunks = [];
    for (let i = 0; i < ids.length; i += 40) releaseChunks.push(ids.slice(i, i + 40));
    const releaseMaps = await Promise.all(releaseChunks.map((chunk) => fetchMovieReleaseDatesById(chunk)));
    const releaseDatesMap = new Map(releaseMaps.flatMap((m) => [...m.entries()]));
    const gated = deduped
      .filter((item) => passesTheatricalLimitedWindow(releaseDatesMap.get(item.id), LIMITED_THEATRICAL_MAX_DAYS, "CA"))
      .map((item) => normalizeTMDBItem(item, "movie"));
    const byPopularity = [...gated].sort((a, b) => Number(b.popularity ?? 0) - Number(a.popularity ?? 0));
    return {
      nowPlaying: sortTheatricalMoviesByReleaseDateDesc(gated).slice(0, IN_THEATERS_PAGE_STRIP_CAP),
      popularInTheaters: byPopularity.slice(0, IN_THEATERS_PAGE_STRIP_CAP),
    };
  } catch {
    return { nowPlaying: [], popularInTheaters: [] };
  }
}

/** In Theaters catalog for Profile **Where you watch** (US default). */
function fetchInTheatersForAvailabilityRegion(availabilityRegion, regionKeys = [], languageFirst = []) {
  if (availabilityRegion === "IN") return fetchIndiaInTheaters(languageFirst);
  if (availabilityRegion === "CA") return fetchCanadaInTheaters(regionKeys);
  return fetchInTheaters(regionKeys);
}

/** Dedupe by id for catalogue / predict: **Now** first, then **Popular** titles not already listed. */
function mergeInTheatersStripsForCatalogue(nowPlaying, popularInTheaters) {
  const out = [];
  const seen = new Set();
  for (const m of [...(nowPlaying || []), ...(popularInTheaters || [])]) {
    if (m == null || m.id == null || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out;
}

/** Now Playing — trending movies + TV (day), interleaved; not deduped against other strips. */
async function fetchWhatsHotCatalog() {
  try {
    const [m1, m2, t1, t2] = await Promise.all([
      fetchTMDB("/trending/movie/day?language=en-US"),
      fetchTMDB("/trending/movie/day?language=en-US&page=2"),
      fetchTMDB("/trending/tv/day?language=en-US"),
      fetchTMDB("/trending/tv/day?language=en-US&page=2"),
    ]);
    if ([m1, m2, t1, t2].some(isTmdbApiErrorPayload)) return [];
    const movieRaw = filterBrowseCatalogGenres([...(m1.results || []), ...(m2.results || [])]);
    const tvRaw = filterBrowseCatalogGenres([...(t1.results || []), ...(t2.results || [])]);
    const dedupeNorm = (normList) => [...new Map(normList.map((m) => [m.id, m])).values()];
    const movies = dedupeNorm(movieRaw.map((item) => normalizeTMDBItem(item, "movie")));
    const shows = dedupeNorm(tvRaw.map((item) => normalizeTMDBItem(item, "tv")));
    const mixed = [];
    const max = Math.max(movies.length, shows.length);
    const cap = 18;
    for (let i = 0; i < max && mixed.length < cap; i++) {
      if (movies[i]) mixed.push(movies[i]);
      if (mixed.length >= cap) break;
      if (shows[i]) mixed.push(shows[i]);
    }
    return mixed;
  } catch {
    return [];
  }
}

/** Pulse — trending movies + TV (week), interleaved; global discovery (not Home “today” strip). */
async function fetchPulseTrendingCatalog() {
  try {
    const [m1, m2, t1, t2] = await Promise.all([
      fetchTMDB("/trending/movie/week?language=en-US"),
      fetchTMDB("/trending/movie/week?language=en-US&page=2"),
      fetchTMDB("/trending/tv/week?language=en-US"),
      fetchTMDB("/trending/tv/week?language=en-US&page=2"),
    ]);
    if ([m1, m2, t1, t2].some(isTmdbApiErrorPayload)) return [];
    const movieRaw = filterBrowseCatalogGenres([...(m1.results || []), ...(m2.results || [])]);
    const tvRaw = filterBrowseCatalogGenres([...(t1.results || []), ...(t2.results || [])]);
    const dedupeNorm = (normList) => [...new Map(normList.map((m) => [m.id, m])).values()];
    const movies = dedupeNorm(movieRaw.map((item) => normalizeTMDBItem(item, "movie")));
    const shows = dedupeNorm(tvRaw.map((item) => normalizeTMDBItem(item, "tv")));
    const mixed = [];
    const max = Math.max(movies.length, shows.length);
    const cap = 18;
    for (let i = 0; i < max && mixed.length < cap; i++) {
      if (movies[i]) mixed.push(movies[i]);
      if (mixed.length >= cap) break;
      if (shows[i]) mixed.push(shows[i]);
    }
    return mixed;
  } catch {
    return [];
  }
}

/** Pulse — popular movies + TV, interleaved. */
async function fetchPulsePopularCatalog() {
  try {
    const [m1, m2, t1, t2] = await Promise.all([
      fetchTMDB("/movie/popular?language=en-US&page=1"),
      fetchTMDB("/movie/popular?language=en-US&page=2"),
      fetchTMDB("/tv/popular?language=en-US&page=1"),
      fetchTMDB("/tv/popular?language=en-US&page=2"),
    ]);
    if ([m1, m2, t1, t2].some(isTmdbApiErrorPayload)) return [];
    const movieRaw = filterBrowseCatalogGenres([...(m1.results || []), ...(m2.results || [])]);
    const tvRaw = filterBrowseCatalogGenres([...(t1.results || []), ...(t2.results || [])]);
    const dedupeNorm = (normList) => [...new Map(normList.map((m) => [m.id, m])).values()];
    const movies = dedupeNorm(movieRaw.map((item) => normalizeTMDBItem(item, "movie")));
    const shows = dedupeNorm(tvRaw.map((item) => normalizeTMDBItem(item, "tv")));
    const mixed = [];
    const max = Math.max(movies.length, shows.length);
    const cap = 18;
    for (let i = 0; i < max && mixed.length < cap; i++) {
      if (movies[i]) mixed.push(movies[i]);
      if (mixed.length >= cap) break;
      if (shows[i]) mixed.push(shows[i]);
    }
    return mixed;
  } catch {
    return [];
  }
}

const PULSE_STRIP_CAP = 18;
/** India Pulse pool: main India-origin popularity rows kept per type (before read-time language order). */
const PULSE_INDIA_MAIN_PER_TYPE = 18;
/** India Pulse pool: top titles per Profile language and type, so any Languages to show first choice has titles to lead with. */
const PULSE_INDIA_LANG_SLICE = 6;
/** India **Popular**: established titles (TMDB `vote_count.gte`). Slices gate movies only — Indian TV vote counts are too thin. */
const PULSE_INDIA_POPULAR_MIN_VOTES = 50;
const PULSE_INDIA_POPULAR_SLICE_MIN_VOTES = 20;

function interleaveMoviesAndShows(movies, shows, cap = Infinity) {
  const mixed = [];
  const max = Math.max(movies.length, shows.length);
  for (let i = 0; i < max && mixed.length < cap; i++) {
    if (movies[i]) mixed.push(movies[i]);
    if (mixed.length >= cap) break;
    if (shows[i]) mixed.push(shows[i]);
  }
  return mixed;
}

/**
 * One India Pulse strip pool (not capped for display): India-origin discover (`with_origin_country=IN`, Indian
 * original languages, popularity order, released, with poster), then per-language slices for {@link ALL_INDIAN_LANGS}.
 * Mirrors Edge `pulse-catalog` `region: "IN"`.
 */
async function fetchPulseIndiaStripPool({ mainMinVotes = 0, sliceMovieMinVotes = 0 } = {}) {
  const today = formatIsoDate(new Date());
  const collect = async (type, langCodes, minVotes, pages) => {
    const votes = minVotes > 0 ? `&vote_count.gte=${minVotes}` : "";
    const payloads = await Promise.all(
      pages.map((page) =>
        fetchTMDB(
          `/discover/${type}?language=en-US&sort_by=popularity.desc&page=${page}&with_origin_country=IN&watch_region=IN&region=IN&with_original_language=${langCodes.join("|")}${votes}`,
        ),
      ),
    );
    const out = [];
    for (const data of payloads) {
      if (isTmdbApiErrorPayload(data)) break;
      for (const item of data?.results || []) {
        if (item?.id == null || !item.poster_path) continue;
        if (hasExcludedGenre(item) || isCatalogExcludedTitle(item)) continue;
        const date = String(item.release_date || item.first_air_date || "").slice(0, 10);
        if (date.length < 10 || date > today) continue;
        out.push(normalizeTMDBItem(item, type));
      }
    }
    return dedupeMediaRowsById(out);
  };
  const indianLangs = [...INDIA_THEATER_LANGS];
  const [mainMovies, mainShows, ...slices] = await Promise.all([
    collect("movie", indianLangs, mainMinVotes, [1, 2]),
    collect("tv", indianLangs, mainMinVotes, [1, 2]),
    ...ALL_INDIAN_LANGS.flatMap((lang) => [
      collect("movie", [lang], sliceMovieMinVotes, [1]),
      collect("tv", [lang], 0, [1]),
    ]),
  ]);
  const sliceMovies = slices.filter((_, i) => i % 2 === 0).flatMap((rows) => rows.slice(0, PULSE_INDIA_LANG_SLICE));
  const sliceShows = slices.filter((_, i) => i % 2 === 1).flatMap((rows) => rows.slice(0, PULSE_INDIA_LANG_SLICE));
  return dedupeMediaRowsById([
    ...interleaveMoviesAndShows(
      mainMovies.slice(0, PULSE_INDIA_MAIN_PER_TYPE),
      mainShows.slice(0, PULSE_INDIA_MAIN_PER_TYPE),
    ),
    ...interleaveMoviesAndShows(sliceMovies, sliceShows),
  ]);
}

/** Client fallback for India Pulse when the Edge cache has no India row yet (same pools as Edge `region: "IN"`). */
async function fetchPulseIndiaCatalog() {
  try {
    const [trending, popular] = await Promise.all([
      fetchPulseIndiaStripPool(),
      fetchPulseIndiaStripPool({
        mainMinVotes: PULSE_INDIA_POPULAR_MIN_VOTES,
        sliceMovieMinVotes: PULSE_INDIA_POPULAR_SLICE_MIN_VOTES,
      }),
    ]);
    return { trending, popular };
  } catch {
    return { trending: [], popular: [] };
  }
}

/** Canada **Popular**: established titles (TMDB `vote_count.gte`). */
const PULSE_CANADA_POPULAR_MIN_VOTES = 50;

/**
 * Canada Pulse (Canada market, not Canadian-origin only): TMDB popularity, movies and TV interleaved, 18 each.
 * **Trending** = movies released in Canada in the last 90 days (`region=CA` release dates) + series with an episode in
 * the last 30 days on Canadian subscription (`watch_region=CA`). **Popular** = movies released in Canada + series on
 * Canadian subscription, both `vote_count ≥ 50`. Mirrors Edge `pulse-catalog` `region: "CA"`.
 */
async function fetchPulseCanadaCatalog() {
  try {
    const today = formatIsoDate(new Date());
    const collect = async (type, query) => {
      const payloads = await Promise.all(
        [1, 2].map((page) => fetchTMDB(`/discover/${type}?language=en-US&sort_by=popularity.desc&page=${page}${query}`)),
      );
      const out = [];
      for (const data of payloads) {
        if (isTmdbApiErrorPayload(data)) break;
        for (const item of data?.results || []) {
          if (item?.id == null || !item.poster_path) continue;
          if (hasExcludedGenre(item) || isCatalogExcludedTitle(item)) continue;
          const date = String(item.release_date || item.first_air_date || "").slice(0, 10);
          if (date.length < 10 || date > today) continue;
          out.push(normalizeTMDBItem(item, type));
        }
      }
      return dedupeMediaRowsById(out);
    };
    const votes = `&vote_count.gte=${PULSE_CANADA_POPULAR_MIN_VOTES}`;
    const [trendMovies, trendShows, popMovies, popShows] = await Promise.all([
      collect("movie", `&region=CA&release_date.gte=${dateDaysAgo(90)}&release_date.lte=${today}`),
      collect("tv", `&watch_region=CA&with_watch_monetization_types=flatrate&air_date.gte=${dateDaysAgo(30)}&air_date.lte=${today}`),
      collect("movie", `&region=CA&with_release_type=2|3|4|5&release_date.lte=${today}${votes}`),
      collect("tv", `&watch_region=CA&with_watch_monetization_types=flatrate${votes}`),
    ]);
    return {
      trending: interleaveMoviesAndShows(trendMovies, trendShows, PULSE_STRIP_CAP),
      popular: interleaveMoviesAndShows(popMovies, popShows, PULSE_STRIP_CAP),
    };
  } catch {
    return { trending: [], popular: [] };
  }
}

/**
 * India Pulse read path: Languages to show first lead (array order), then other Indian languages, then the rest;
 * movies and TV interleave inside each language group; capped to {@link PULSE_STRIP_CAP}.
 */
function orderPulseIndiaRowsForDisplay(rows, languageFirst = [], cap = PULSE_STRIP_CAP) {
  const first = [...new Set((languageFirst || []).map((c) => String(c).toLowerCase()))];
  const groups = new Map();
  for (const m of rows || []) {
    if (m?.id == null) continue;
    const rank = indiaStreamingLanguageRank(m.language, first);
    if (!groups.has(rank)) groups.set(rank, { movies: [], shows: [] });
    groups.get(rank)[m.type === "tv" ? "shows" : "movies"].push(m);
  }
  const out = [];
  for (const rank of [...groups.keys()].sort((a, b) => a - b)) {
    const { movies, shows } = groups.get(rank);
    out.push(...interleaveMoviesAndShows(movies, shows));
    if (out.length >= cap) break;
  }
  return out.slice(0, cap);
}

function filterRowsByProfileLanguageCodes(rows, langCodes) {
  if (!Array.isArray(rows) || rows.length === 0) return rows;
  if (!Array.isArray(langCodes) || langCodes.length === 0) return rows;
  const allow = new Set(langCodes.map((c) => String(c).toLowerCase()));
  return rows.filter((m) => allow.has(String(m?.language || "").toLowerCase()));
}

/**
 * Main **Streaming** page — All services: movies **now** = `flatrate` in `market` (US default; `CA` for Canada),
 * **90d** release window, newest date first (B).
 */
async function fetchStreamingPageMoviesNowAllServices(regionKeys, includedHidableGenreIds = [], market = "US") {
  const fill = async (langSuffix) => {
    const gte = dateDaysAgo(90);
    const lte = formatIsoDate(new Date());
    const out = [];
    const seen = new Set();
    for (let page = 1; page <= 5 && out.length < STREAMING_PAGE_STRIP_CAP; page++) {
      const path = `/discover/movie?language=en-US&sort_by=primary_release_date.desc&page=${page}&region=${market}&watch_region=${market}&with_watch_monetization_types=flatrate&primary_release_date.gte=${gte}&primary_release_date.lte=${lte}${langSuffix}`;
      const data = await fetchTMDB(path);
      if (isTmdbApiErrorPayload(data)) break;
      for (const item of filterStreamingPageExcludedGenres(data?.results || [], includedHidableGenreIds)) {
        if (out.length >= STREAMING_PAGE_STRIP_CAP) break;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(normalizeTMDBItem(item, "movie"));
      }
      if ((data?.results || []).length < 1) break;
    }
    return out;
  };
  try {
    const langCodes = getRegionLanguageCodes(regionKeys);
    const langQuery = langCodes.length > 0 ? `&with_original_language=${langCodes.join("|")}` : "";
    let out = await fill(langQuery);
    if (out.length === 0 && langQuery) out = await fill("");
    return filterRowsByProfileLanguageCodes(out, langCodes);
  } catch {
    return [];
  }
}

/**
 * Non-US All services **popular** (Canada): TMDB popularity among `flatrate` titles in `market`
 * (`watch_region`, plus `region` on movies) instead of the global trending week.
 */
async function fetchStreamingPagePopularForMarket(type, regionKeys, includedHidableGenreIds, market) {
  try {
    const langCodes = getRegionLanguageCodes(regionKeys);
    const langQuery = langCodes.length > 0 ? `&with_original_language=${langCodes.join("|")}` : "";
    const regionQuery = type === "movie" ? `&region=${market}` : "";
    const pages = await Promise.all([1, 2].map((p) =>
      fetchTMDB(`/discover/${type}?language=en-US&sort_by=popularity.desc&page=${p}${regionQuery}&watch_region=${market}&with_watch_monetization_types=flatrate${langQuery}`),
    ));
    if (pages.some(isTmdbApiErrorPayload)) return [];
    const merged = filterStreamingPageExcludedGenres(pages.flatMap((p) => p.results || []), includedHidableGenreIds);
    const deduped = [...new Map(merged.map((item) => [item.id, item])).values()];
    const normalized = deduped.slice(0, STREAMING_PAGE_STRIP_CAP).map((m) => normalizeTMDBItem(m, type));
    return filterRowsByProfileLanguageCodes(normalized, langCodes);
  } catch {
    return [];
  }
}

/** All services: movies **popular** = TMDB **trending** week (D); non-US markets use {@link fetchStreamingPagePopularForMarket}. */
async function fetchStreamingPageMoviesPopularAllServices(regionKeys, includedHidableGenreIds = [], market = "US") {
  if (market !== "US") return fetchStreamingPagePopularForMarket("movie", regionKeys, includedHidableGenreIds, market);
  try {
    const langCodes = getRegionLanguageCodes(regionKeys);
    const pages = await Promise.all([1, 2].map((p) => fetchTMDB(`/trending/movie/week?language=en-US&page=${p}`)));
    if (pages.some(isTmdbApiErrorPayload)) return [];
    const merged = filterStreamingPageExcludedGenres(pages.flatMap((p) => p.results || []), includedHidableGenreIds);
    const deduped = [...new Map(merged.map((item) => [item.id, item])).values()];
    const normalized = deduped.slice(0, STREAMING_PAGE_STRIP_CAP).map((m) => normalizeTMDBItem(m, "movie"));
    return filterRowsByProfileLanguageCodes(normalized, langCodes);
  } catch {
    return [];
  }
}

/** All services: TV **now** = `flatrate` in `market` (US default), `first_air_date` desc (new to SVOD; no 90d). */
async function fetchStreamingPageTvNowAllServices(regionKeys, includedHidableGenreIds = [], market = "US") {
  const fill = async (langSuffix) => {
    const out = [];
    const seen = new Set();
    for (let page = 1; page <= 5 && out.length < STREAMING_PAGE_STRIP_CAP; page++) {
      const path = `/discover/tv?language=en-US&sort_by=first_air_date.desc&page=${page}&watch_region=${market}&with_watch_monetization_types=flatrate${langSuffix}`;
      const data = await fetchTMDB(path);
      if (isTmdbApiErrorPayload(data)) break;
      for (const item of filterStreamingPageExcludedGenres(data?.results || [], includedHidableGenreIds)) {
        if (out.length >= STREAMING_PAGE_STRIP_CAP) break;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(normalizeTMDBItem(item, "tv"));
      }
      if ((data?.results || []).length < 1) break;
    }
    return out;
  };
  try {
    const langCodes = getRegionLanguageCodes(regionKeys);
    const langQuery = langCodes.length > 0 ? `&with_original_language=${langCodes.join("|")}` : "";
    let out = await fill(langQuery);
    if (out.length === 0 && langQuery) out = await fill("");
    return filterRowsByProfileLanguageCodes(out, langCodes);
  } catch {
    return [];
  }
}

/** All services: TV **popular** = `trending/tv/week` (excl. talk/news like elsewhere); non-US markets use {@link fetchStreamingPagePopularForMarket}. */
async function fetchStreamingPageTvPopularAllServices(regionKeys, includedHidableGenreIds = [], market = "US") {
  if (market !== "US") return fetchStreamingPagePopularForMarket("tv", regionKeys, includedHidableGenreIds, market);
  try {
    const langCodes = getRegionLanguageCodes(regionKeys);
    const pages = await Promise.all([1, 2].map((p) => fetchTMDB(`/trending/tv/week?language=en-US&page=${p}`)));
    if (pages.some(isTmdbApiErrorPayload)) return [];
    const merged = filterStreamingPageExcludedGenres(pages.flatMap((p) => p.results || []), includedHidableGenreIds);
    const deduped = [...new Map(merged.map((item) => [item.id, item])).values()];
    const normalized = deduped.slice(0, STREAMING_PAGE_STRIP_CAP).map((m) => normalizeTMDBItem(m, "tv"));
    return filterRowsByProfileLanguageCodes(normalized, langCodes);
  } catch {
    return [];
  }
}

/** India strips keep up to this many slots for non-Indian titles so the Indian lead does not crowd them out. */
const INDIA_STREAMING_NON_INDIAN_MIN = 5;

/** 0…n-1 = `languageFirst` position, then other Indian languages, then everything else. */
function indiaStreamingLanguageRank(language, first) {
  const lang = String(language || "").toLowerCase();
  const i = first.indexOf(lang);
  if (i !== -1) return i;
  return INDIA_THEATER_LANGS.has(lang) ? first.length : first.length + 1;
}

/** Stable regroup by {@link indiaStreamingLanguageRank}; incoming order is kept inside each group. */
function orderIndiaStreamingRowsByLanguage(rows, languageFirst = []) {
  const first = (languageFirst || []).map((c) => String(c).toLowerCase());
  return (rows || [])
    .map((m, i) => ({ m, i, r: indiaStreamingLanguageRank(m?.language, first) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.m);
}

/** One India subscription discover pool (`region=IN` on movies, `watch_region=IN`), optionally one provider / language set. */
async function discoverIndiaStreamingPool(
  type,
  { providerId = null, sort = "date", langCodes = null, excludedGenreIds = DEFAULT_EXCLUDED_GENRE_IDS, maxPage = 3 } = {},
) {
  const sortBy =
    sort === "popularity" ? "popularity.desc" : (type === "movie" ? "primary_release_date.desc" : "first_air_date.desc");
  const regionQuery = type === "movie" ? "&region=IN" : "";
  const movie90dWindow =
    type === "movie" && sort === "date"
      ? `&primary_release_date.gte=${dateDaysAgo(90)}&primary_release_date.lte=${formatIsoDate(new Date())}`
      : "";
  const providerQuery = providerId != null ? `&with_watch_providers=${providerId}` : "";
  const langQuery = Array.isArray(langCodes) && langCodes.length > 0 ? `&with_original_language=${langCodes.join("|")}` : "";
  const out = [];
  const seen = new Set();
  for (let page = 1; page <= maxPage && out.length < STREAMING_PAGE_STRIP_CAP; page++) {
    const path = `/discover/${type}?language=en-US&sort_by=${sortBy}&page=${page}${regionQuery}&watch_region=IN&with_watch_monetization_types=flatrate${providerQuery}${langQuery}${movie90dWindow}`;
    const data = await fetchTMDB(path);
    if (isTmdbApiErrorPayload(data)) break;
    const results = data?.results || [];
    for (const item of results) {
      if (out.length >= STREAMING_PAGE_STRIP_CAP) break;
      if (item?.id == null || seen.has(item.id)) continue;
      if (hasExcludedGenre(item, excludedGenreIds) || isCatalogExcludedTitle(item)) continue;
      seen.add(item.id);
      out.push(normalizeTMDBItem(item, type));
    }
    if (results.length < 1 || page >= (Number(data?.total_pages) || 1)) break;
  }
  return out;
}

/**
 * Main **Streaming** page when Where you watch is India (all services or one `providerId`).
 * Like {@link fetchIndiaInTheaters}: `languageFirst` titles lead (array order), then other Indian languages,
 * then non-Indian titles streaming in India (at least {@link INDIA_STREAMING_NON_INDIAN_MIN} kept when available).
 */
async function fetchIndiaStreamingStrip(
  type,
  { providerId = null, sort = "date", languageFirst = [], excludedGenreIds = DEFAULT_EXCLUDED_GENRE_IDS } = {},
) {
  try {
    const first = [...new Set((languageFirst || []).map((c) => String(c).toLowerCase()))];
    const otherIndian = [...INDIA_THEATER_LANGS].filter((c) => !first.includes(c));
    const opts = { providerId, sort, excludedGenreIds };
    const [preferred, indian, general] = await Promise.all([
      first.length > 0 ? discoverIndiaStreamingPool(type, { ...opts, langCodes: first }) : Promise.resolve([]),
      discoverIndiaStreamingPool(type, { ...opts, langCodes: otherIndian }),
      discoverIndiaStreamingPool(type, opts),
    ]);
    const merged = dedupeMediaRowsById([...preferred, ...indian, ...general]);
    const sorted = sort === "popularity" ? sortStreamingByPopularityDesc(merged) : sortStreamingByReleaseDateDesc(merged);
    const ordered = orderIndiaStreamingRowsByLanguage(sorted, first);
    const isIndian = (m) => INDIA_THEATER_LANGS.has(String(m?.language || "").toLowerCase());
    const indianRows = ordered.filter(isIndian);
    const otherRows = ordered.filter((m) => !isIndian(m));
    const indianTake = STREAMING_PAGE_STRIP_CAP - Math.min(otherRows.length, INDIA_STREAMING_NON_INDIAN_MIN);
    return [...indianRows.slice(0, indianTake), ...otherRows].slice(0, STREAMING_PAGE_STRIP_CAP);
  } catch {
    return [];
  }
}

/** India Streaming page rows ignore “Regions to show” (catalog is India; order comes from Languages to show first), like India theaters. */
function filterStreamingPageRowsForProfile(rows, showGenreIds, showRegionKeys, availabilityRegion) {
  if (availabilityRegion === "IN") {
    if (showGenreIds.length === 0) return rows;
    return rows.filter((m) => passesShowGenresFilter(m, showGenreIds));
  }
  if (!showGenreIds.length && !showRegionKeys.length) return rows;
  return rows.filter((m) => passesProfileFilters(m, showGenreIds, showRegionKeys));
}

/* ─── V1.3.0: Secondary “Region” home strip (Hollywood / US remains primary Now Playing + Streaming). ─── */

/** V1.3.3: Max titles per Region-block tab (no “Load more”; tabs scope the list). */
const SECONDARY_STRIP_TAB_CAP = 25;
/** V1.3.0: Profile keys allowed for {@link profiles.secondary_region_key}; excludes hollywood (primary). */
const V130_SECONDARY_REGION_IDS = ["indian", "asian", "latam", "european"];

/**
 * V1.3.0: TMDB `region` / `watch_region` for “where you can watch” on the secondary Region screen (US = primary app market).
 * Taste (Indian, Asian, etc.) comes from `secondary_region_key` via {@link getRegionLanguageCodes} — not from this ISO code.
 * **Indian** uses broad discover + client `original_language` filter (6.0.11); other buckets may still use TMDB `with_original_language` on discover where helpful.
 */
const SECONDARY_AVAILABILITY_TMDB_REGION = "US";

/** Indian secondary: TMDB US-catalog majors; taste filter still applies (Hulu has almost no IN JustWatch rows). */
const SECONDARY_INDIAN_STREAMING_US_MAJOR_PROVIDER_IDS = new Set([8, 9, 15]);

function watchRegionForIndianSecondaryProvider(providerId) {
  const id = Number(providerId);
  return SECONDARY_INDIAN_STREAMING_US_MAJOR_PROVIDER_IDS.has(id)
    ? SECONDARY_AVAILABILITY_TMDB_REGION
    : SECONDARY_INDIAN_STREAMING_WATCH_REGION;
}

function secondaryRegionPerServiceWatchRegion(secondaryRegionKey, providerId) {
  if (secondaryRegionKey !== "indian") return SECONDARY_AVAILABILITY_TMDB_REGION;
  return watchRegionForIndianSecondaryProvider(providerId);
}

/** V1.3.0: Home section title — plain region words (friend-testing copy). */
const V130_SECONDARY_HOME_TITLE = {
  indian: "Indian",
  asian: "Asian",
  latam: "Latin / Iberian",
  european: "European",
};

/** V1.3.2: Dedupe normalized catalogue rows by `id` (secondary block catalogue union). */
function dedupeMediaRowsById(rows) {
  return [...new Map((rows || []).map((m) => [m.id, m])).values()];
}

/** V1.3.2: Top-level tabs on the secondary Region home block. */
const SECONDARY_BLOCK_THEATERS = "theaters";
const SECONDARY_BLOCK_STREAMING = "streaming";

/** Theatrical `region` = viewer market. Secondary Region uses {@link SECONDARY_AVAILABILITY_TMDB_REGION} + `langCodes` for taste. */
async function fetchInTheatersForMarket(tmdbRegionIso, langCodes = []) {
  try {
    const TARGET_COUNT = SECONDARY_STRIP_TAB_CAP;
    const LIMITED_THEATRICAL_MAX_DAYS = 14;
    const now = formatIsoDate(new Date());
    const reg = encodeURIComponent(tmdbRegionIso);
    const [p1, p2] = await Promise.all([
      fetchTMDB(`/movie/now_playing?language=en-US&region=${reg}&page=1`),
      fetchTMDB(`/movie/now_playing?language=en-US&region=${reg}&page=2`),
    ]);

    const sortByPop = (items) => [...items].sort((a, b) => {
      const popDiff = Number(b?.popularity ?? 0) - Number(a?.popularity ?? 0);
      if (popDiff !== 0) return popDiff;
      const votesDiff = Number(b?.vote_count ?? 0) - Number(a?.vote_count ?? 0);
      if (votesDiff !== 0) return votesDiff;
      return Date.parse(b?.release_date || "1970-01-01") - Date.parse(a?.release_date || "1970-01-01");
    });

    const merged = filterBrowseCatalogGenres([...(p1.results || []), ...(p2.results || [])])
      .filter((item) => item?.release_date && item.release_date <= now)
      .filter((item) => {
        if (langCodes.length === 0) return true;
        if (langCodes.includes(String(item?.original_language || "").toLowerCase())) return true;
        return rawTmdbItemHasOriginIn(item);
      });

    const deduped = [...new Map(merged.map((item) => [item.id, item])).values()];
    const releaseDatesMap = await fetchMovieReleaseDatesById(deduped.map((item) => item.id));
    const withLimitedWindowGate = deduped.filter((item) => {
      const releasePayload = releaseDatesMap.get(item.id);
      const regionRows = Array.isArray(releasePayload?.results)
        ? releasePayload.results.find((r) => r?.iso_3166_1 === tmdbRegionIso)?.release_dates || []
        : [];
      const limitedDates = regionRows
        .filter((r) => Number(r?.type) === 2 && typeof r?.release_date === "string")
        .map((r) => r.release_date.slice(0, 10))
        .filter(Boolean)
        .sort();
      if (limitedDates.length === 0) return true;
      const newestLimited = limitedDates[limitedDates.length - 1];
      return withinPastDays(newestLimited, LIMITED_THEATRICAL_MAX_DAYS);
    });
    return sortByPop(withLimitedWindowGate).slice(0, TARGET_COUNT).map((m) => normalizeTMDBItem(m, "movie"));
  } catch {
    return [];
  }
}

const SECONDARY_INDIAN_FLATRATE_DISCOVER_MAX_PAGE = 5;
/** Shallow 1 page / small cap each — when All-services pool is still short after flatrate (Indian TV + movies; non-Indian movies). */
const SECONDARY_INDIAN_BROAD_PROVIDERS_TAKE = 6;
/** After base + US `flatrate` merge, run per-provider discover if unique count is still below this (matches Series). */
const SECONDARY_ALLSVC_MOVIE_PROVIDER_WIDEN_BELOW = 12;
const noopStreamingRefill = () => {};

/**
 * **Indian secondary, All services, movies:** US `flatrate` discover (no single `with_watch_providers`) to pad the
 * 90d/trending pool when taste leaves too few rows.
 */
async function fetchDiscoverMovieUsSubscriptionFlatrateBroad(
  tmdbRegionIso,
  clientLangs,
  maxCollect,
) {
  if (!Array.isArray(clientLangs) || clientLangs.length < 1) return [];
  const reg = encodeURIComponent(tmdbRegionIso);
  const out = [];
  const seen = new Set();
  for (let page = 1; page <= SECONDARY_INDIAN_FLATRATE_DISCOVER_MAX_PAGE && out.length < maxCollect; page++) {
    const path = `/discover/movie?language=en-US&sort_by=primary_release_date.desc&page=${page}&region=${reg}&watch_region=${reg}&with_watch_monetization_types=flatrate`;
    const data = await fetchTMDB(path);
    if (isTmdbApiErrorPayload(data)) break;
    const results = filterBrowseCatalogGenres(data?.results || []);
    for (const item of results) {
      if (out.length >= maxCollect) break;
      if (seen.has(item.id)) continue;
      const norm = normalizeTMDBItem(item, "movie");
      if (!filterNormalizedRowsByIndianSecondaryTaste([norm], clientLangs).length) continue;
      seen.add(item.id);
      out.push(norm);
    }
    if ((data?.results || []).length < 1) break;
  }
  return out;
}

/**
 * **Non-Indian** secondary, All services **movies:** US `flatrate` discover with optional
 * `&with_original_language=…` (same shape as 90d paths) — no calendar window; sorts newest first, paged.
 */
async function fetchDiscoverMovieUsFlatrateBroadWithLangSuffix(
  tmdbRegionIso,
  langQuerySuffix,
  maxCollect,
) {
  const reg = encodeURIComponent(tmdbRegionIso);
  const suff = typeof langQuerySuffix === "string" ? langQuerySuffix : "";
  const out = [];
  const seen = new Set();
  for (let page = 1; page <= SECONDARY_INDIAN_FLATRATE_DISCOVER_MAX_PAGE && out.length < maxCollect; page++) {
    const path = `/discover/movie?language=en-US&sort_by=primary_release_date.desc&page=${page}&region=${reg}&watch_region=${reg}&with_watch_monetization_types=flatrate${suff}`;
    const data = await fetchTMDB(path);
    if (isTmdbApiErrorPayload(data)) break;
    const results = filterBrowseCatalogGenres(data?.results || []);
    for (const item of results) {
      if (out.length >= maxCollect) break;
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(normalizeTMDBItem(item, "movie"));
    }
    if ((data?.results || []).length < 1) break;
  }
  return out;
}

/**
 * Shallow per-provider US `discover` for **movies** (All services) — same as service strip, small cap per service.
 * @param {string} tmdbRegionIso
 * @param {string[]|null} clientLangs — Indian allowlist, or `null` / empty to use `originalLanguageQuery` on discover only.
 * @param {string} [originalLanguageQuery] — e.g. `&with_original_language=ko` for non-Indian secondary.
 */
async function fetchDiscoverSecondaryMovieShallowFromTopProviders(
  tmdbRegionIso,
  clientLangs,
  originalLanguageQuery = "",
) {
  const isIndian = Array.isArray(clientLangs) && clientLangs.length > 0;
  const slice = isIndian
    ? SECONDARY_INDIAN_STREAMING_SERVICES
    : STREAMING_SERVICES.slice(0, SECONDARY_INDIAN_BROAD_PROVIDERS_TAKE);
  const q = typeof originalLanguageQuery === "string" ? originalLanguageQuery : "";
  const pools = await Promise.all(
    slice.map((s) =>
      fetchStreamingPageProviderRefillPool(
        "movie",
        s.id,
        noopStreamingRefill,
        isIndian ? watchRegionForIndianSecondaryProvider(s.id) : tmdbRegionIso,
        isIndian ? "" : q,
        isIndian ? clientLangs : null,
        { maxPage: 1, cap: 8 },
      ),
    ),
  );
  return pools.flat();
}

/**
 * Widen the **All services** movie pool: US `flatrate` (no 90d cap), then per-provider if still thin — Indian and non-Indian.
 */
async function widenSecondaryAllServicesMoviePool(
  tmdbRegionIso,
  tmdbLangSuffix,
  clientLangs,
  baseRows,
) {
  let merged = mergeSecondaryStripByNewestUnique(
    [...(baseRows || [])],
    SECONDARY_STRIP_TAB_CAP * 2,
  );
  if (merged.length >= SECONDARY_STRIP_TAB_CAP) {
    return merged.slice(0, SECONDARY_STRIP_TAB_CAP);
  }
  if (clientLangs) {
    const flat = await fetchDiscoverMovieUsSubscriptionFlatrateBroad(
      tmdbRegionIso,
      clientLangs,
      SECONDARY_STRIP_TAB_CAP * 2,
    );
    merged = mergeSecondaryStripByNewestUnique([...merged, ...flat], SECONDARY_STRIP_TAB_CAP * 2);
    if (merged.length < SECONDARY_ALLSVC_MOVIE_PROVIDER_WIDEN_BELOW) {
      const prov = await fetchDiscoverSecondaryMovieShallowFromTopProviders(
        tmdbRegionIso,
        clientLangs,
        "",
      );
      merged = mergeSecondaryStripByNewestUnique([...merged, ...prov], SECONDARY_STRIP_TAB_CAP * 2);
    }
    return mergeSecondaryStripByNewestUnique(merged, SECONDARY_STRIP_TAB_CAP);
  }
  const flat = await fetchDiscoverMovieUsFlatrateBroadWithLangSuffix(
    tmdbRegionIso,
    tmdbLangSuffix || "",
    SECONDARY_STRIP_TAB_CAP * 2,
  );
  merged = mergeSecondaryStripByNewestUnique([...merged, ...flat], SECONDARY_STRIP_TAB_CAP * 2);
  if (merged.length < SECONDARY_ALLSVC_MOVIE_PROVIDER_WIDEN_BELOW) {
    const prov = await fetchDiscoverSecondaryMovieShallowFromTopProviders(
      tmdbRegionIso,
      null,
      tmdbLangSuffix || "",
    );
    merged = mergeSecondaryStripByNewestUnique([...merged, ...prov], SECONDARY_STRIP_TAB_CAP * 2);
  }
  return mergeSecondaryStripByNewestUnique(merged, SECONDARY_STRIP_TAB_CAP);
}

/**
 * **Indian secondary, All services, TV:** US subscription discover without a single provider id (broad `flatrate` pool).
 * Falls back to nothing if TMDB returns an error for this query shape in some regions.
 */
async function fetchDiscoverTvUsSubscriptionFlatrateBroad(
  tmdbRegionIso,
  clientLangs,
  maxCollect,
) {
  if (!Array.isArray(clientLangs) || clientLangs.length < 1) return [];
  const reg = encodeURIComponent(tmdbRegionIso);
  const out = [];
  const seen = new Set();
  for (let page = 1; page <= SECONDARY_INDIAN_FLATRATE_DISCOVER_MAX_PAGE && out.length < maxCollect; page++) {
    const path = `/discover/tv?language=en-US&sort_by=first_air_date.desc&page=${page}&watch_region=${reg}&with_watch_monetization_types=flatrate`;
    const data = await fetchTMDB(path);
    if (isTmdbApiErrorPayload(data)) break;
    const results = filterBrowseCatalogGenres(data?.results || []);
    for (const item of results) {
      if (out.length >= maxCollect) break;
      if (seen.has(item.id)) continue;
      const norm = normalizeTMDBItem(item, "tv");
      if (!filterNormalizedRowsByIndianSecondaryTaste([norm], clientLangs).length) continue;
      seen.add(item.id);
      out.push(norm);
    }
    if ((data?.results || []).length < 1) break;
  }
  return out;
}

/**
 * Shallow per-provider US `discover` (same as service strip) — used only to widen the Indian **All services** TV pool.
 */
async function fetchDiscoverIndianSecondaryTvShallowFromTopProviders(
  _tmdbRegionIso,
  clientLangs,
) {
  if (!Array.isArray(clientLangs) || clientLangs.length < 1) return [];
  const slice = SECONDARY_INDIAN_STREAMING_SERVICES;
  const pools = await Promise.all(
    slice.map((s) =>
      fetchStreamingPageProviderRefillPool(
        "tv",
        s.id,
        noopStreamingRefill,
        watchRegionForIndianSecondaryProvider(s.id),
        "",
        clientLangs,
        { maxPage: 1, cap: 8 },
      ),
    ),
  );
  return pools.flat();
}

/**
 * 180d new + trending with detail gate; **non-Indian** = full path; for **Indian** this pool is **merged** with
 * US subscription discover so the All-services strip is not limited to the tight gate.
 */
async function fetchStreamingTVTightPoolForMarket(
  tmdbRegionIso,
  tmdbLangSuffix,
  langSet,
) {
  const reg = encodeURIComponent(tmdbRegionIso);
  const tvNewSeriesStart = dateDaysAgo(180);
  const tvNewSeriesBase = `/discover/tv?language=en-US&region=${reg}&sort_by=popularity.desc&first_air_date.gte=${tvNewSeriesStart}&first_air_date.lte=${formatIsoDate(new Date())}${tmdbLangSuffix}`;
  const trendingTvBase = "/trending/tv/day?language=en-US";

  const [tvSeriesPages, tvTrendingPages] = await Promise.all([
    Promise.all([1, 2].map((page) => fetchTMDB(`${tvNewSeriesBase}&page=${page}`))),
    Promise.all([1, 2].map((page) => fetchTMDB(`${trendingTvBase}&page=${page}`))),
  ]);

  const tvNewSeriesCandidates = filterCatalogExcludedTitles(tvSeriesPages.flatMap((page) => page.results || []));
  const tvTrendingCandidates = filterCatalogExcludedTitles(tvTrendingPages.flatMap((page) => page.results || []));

  const tvCandidates = [...new Map(
    [...tvNewSeriesCandidates, ...tvTrendingCandidates].map((item) => [item.id, item]),
  ).values()];

  const tvDetailsMap = await fetchTvDetailsById(tvCandidates.map((item) => item.id));
  let tvResults = tvCandidates.filter((item) => {
    const detail = tvDetailsMap.get(item.id);
    const seasons = Number(detail?.number_of_seasons ?? 0);
    const isNewSeries = seasons === 1 && withinPastDays(item?.first_air_date, 180);
    const isNewSeason = seasons > 1 && withinPastDays(detail?.last_air_date, 7);
    const trendingEligible = tvTrendingCandidates.some((t) => t.id === item.id);
    return isNewSeries || isNewSeason || trendingEligible;
  });
  if (langSet) {
    tvResults = tvResults.filter((item) => {
      if (langSet.has(String(item?.original_language || "").toLowerCase())) return true;
      return rawTmdbItemHasOriginIn(item);
    });
  }

  const dedupeByTmdbId = (arr) => [...new Map(arr.map((item) => [item.id, item])).values()];
  return filterBrowseCatalogGenres(dedupeByTmdbId(tvResults)).map((m) => normalizeTMDBItem(m, "tv"));
}

/**
 * Streaming movie discover: `tmdbRegionIso` = availability market (US for secondary). `langQuery` = `&with_original_language=…` for TMDB.
 * Optional `clientOriginalLanguageCodes` (e.g. **Indian** secondary): omit TMDB language filter, then {@link filterNormalizedRowsByIndianSecondaryTaste} (language or **`IN`** origin) — `with_original_language` + discover is too sparse, and many Indian SVOD rows are `en` in TMDB.
 * **All services:** after 90d/trending attempts, {@link widenSecondaryAllServicesMoviePool} adds US `flatrate` (no 90d cap) and, if the merged unique count is still under **12**, shallow per-provider movie discover (6.0.17+) — **Indian** and **non-Indian** secondaries.
 */
async function fetchStreamingMoviesForMarket(tmdbRegionIso, langQuery, clientOriginalLanguageCodes = null) {
  const clientLangs =
    Array.isArray(clientOriginalLanguageCodes) && clientOriginalLanguageCodes.length > 0
      ? clientOriginalLanguageCodes.map((c) => String(c).toLowerCase())
      : null;
  const tmdbLangSuffix = clientLangs ? "" : (langQuery || "");
  const taste = (rows) => (clientLangs
    ? filterNormalizedRowsByIndianSecondaryTaste(rows, clientLangs)
    : rows);

  try {
    const reg = encodeURIComponent(tmdbRegionIso);
    const digitalStart = dateDaysAgo(90);
    const digitalEnd = formatIsoDate(new Date());
    const digitalDiscoverBase =
      `/discover/movie?language=en-US&region=${reg}&sort_by=popularity.desc&with_release_type=4&primary_release_date.gte=${digitalStart}&primary_release_date.lte=${digitalEnd}`;
    const broadDateDiscoverBase =
      `/discover/movie?language=en-US&region=${reg}&sort_by=popularity.desc&primary_release_date.gte=${digitalStart}&primary_release_date.lte=${digitalEnd}`;

    const dedupeByTmdbId = (arr) => [...new Map(arr.map((item) => [item.id, item])).values()];

    const discoverToMovies = async (pathNoPage) => {
      const moviePages = await Promise.all([1, 2].map((page) => fetchTMDB(`${pathNoPage}&page=${page}`)));
      if (moviePages.some(isTmdbApiErrorPayload)) return [];
      const movieResults = filterBrowseCatalogGenres(moviePages.flatMap((page) => page.results || []));
      return dedupeByTmdbId(movieResults).slice(0, SECONDARY_STRIP_TAB_CAP).map((m) => normalizeTMDBItem(m, "movie"));
    };

    const trendingToMovies = async () => {
      const trendPages = await Promise.all([1, 2].map((page) => fetchTMDB(`/trending/movie/week?language=en-US&page=${page}`)));
      if (trendPages.some(isTmdbApiErrorPayload)) return [];
      const rows = filterBrowseCatalogGenres(trendPages.flatMap((p) => p.results || []));
      return dedupeByTmdbId(rows).slice(0, SECONDARY_STRIP_TAB_CAP).map((m) => normalizeTMDBItem(m, "movie"));
    };

    let out = taste(await discoverToMovies(`${digitalDiscoverBase}${tmdbLangSuffix}`));
    if (out.length > 0) {
      return await widenSecondaryAllServicesMoviePool(
        tmdbRegionIso, tmdbLangSuffix, clientLangs, out,
      );
    }
    if (tmdbLangSuffix) {
      out = taste(await discoverToMovies(`${digitalDiscoverBase}`));
      if (out.length > 0) {
        return await widenSecondaryAllServicesMoviePool(
          tmdbRegionIso, tmdbLangSuffix, clientLangs, out,
        );
      }
    }
    out = taste(await discoverToMovies(`${broadDateDiscoverBase}${tmdbLangSuffix}`));
    if (out.length > 0) {
      return await widenSecondaryAllServicesMoviePool(
        tmdbRegionIso, tmdbLangSuffix, clientLangs, out,
      );
    }
    if (tmdbLangSuffix) {
      out = taste(await discoverToMovies(`${broadDateDiscoverBase}`));
      if (out.length > 0) {
        return await widenSecondaryAllServicesMoviePool(
          tmdbRegionIso, tmdbLangSuffix, clientLangs, out,
        );
      }
    }
    return await widenSecondaryAllServicesMoviePool(
      tmdbRegionIso,
      tmdbLangSuffix,
      clientLangs,
      taste(await trendingToMovies()),
    );
  } catch {
    return [];
  }
}

/**
 * Streaming TV discover: `tmdbRegionIso` = US for secondary. `clientOriginalLanguageCodes` same as {@link fetchStreamingMoviesForMarket}.
 * **Indian (All services):** merges US `flatrate` discover (and shallow per-provider + tight 180d/trending gate) so the pool is
 * not only “new/7d + trending” after taste — 6.0.16+; stagger still only **reveals** (see `secondaryRegionAllServicesStreamDisplayLen`).
 */
async function fetchStreamingTVForMarket(tmdbRegionIso, langQuery, clientOriginalLanguageCodes = null) {
  const clientLangs =
    Array.isArray(clientOriginalLanguageCodes) && clientOriginalLanguageCodes.length > 0
      ? clientOriginalLanguageCodes.map((c) => String(c).toLowerCase())
      : null;
  const tmdbLangSuffix = clientLangs ? "" : (langQuery || "");
  const langSet = clientLangs ? new Set(clientLangs) : null;

  if (clientLangs) {
    try {
      const [tightNorm, flatBroad] = await Promise.all([
        fetchStreamingTVTightPoolForMarket(tmdbRegionIso, tmdbLangSuffix, langSet),
        fetchDiscoverTvUsSubscriptionFlatrateBroad(
          tmdbRegionIso,
          clientLangs,
          SECONDARY_STRIP_TAB_CAP * 2,
        ),
      ]);
      const mergedN = mergeSecondaryStripByNewestUnique(
        [...tightNorm, ...flatBroad],
        SECONDARY_STRIP_TAB_CAP * 2,
      );
      if (mergedN.length < 12) {
        const fromProv = await fetchDiscoverIndianSecondaryTvShallowFromTopProviders(
          tmdbRegionIso,
          clientLangs,
        );
        return mergeSecondaryStripByNewestUnique(
          [...mergedN, ...fromProv],
          SECONDARY_STRIP_TAB_CAP,
        );
      }
      return mergeSecondaryStripByNewestUnique(mergedN, SECONDARY_STRIP_TAB_CAP);
    } catch {
      return [];
    }
  }

  try {
    const rows = await fetchStreamingTVTightPoolForMarket(tmdbRegionIso, tmdbLangSuffix, langSet);
    return rows.slice(0, SECONDARY_STRIP_TAB_CAP);
  } catch {
    return [];
  }
}

function normalizeCatalogueItem(item, type) {
  return {
    id: `${type}-${item.id}`, tmdbId: item.id, type,
    title: item.title || item.name,
    year: (item.release_date || item.first_air_date || "").slice(0, 4),
    releaseDate: tmdbReleaseDateString(item),
    genre: type === "movie" ? "Movie" : "TV Show",
    genreIds: item.genre_ids || [],
    synopsis: item.overview || "",
    poster: item.poster_path ? `${TMDB_IMG}${item.poster_path}` : null,
    backdrop: item.backdrop_path ? `${TMDB_IMG_BACKDROP}${item.backdrop_path}` : null,
    tmdbRating: Math.round(item.vote_average * 10) / 10,
    popularity: item.popularity,
    language: item.original_language || "en",
    originCountries: Array.isArray(item.origin_country)
      ? item.origin_country.filter(c => typeof c === "string").map(c => c.toUpperCase())
      : Array.isArray(item.production_countries)
        ? item.production_countries.map(c => c?.iso_3166_1).filter(c => typeof c === "string").map(c => c.toUpperCase())
        : [],
  };
}

/** Build interleaved catalogue from any subset of TMDB list responses (missing lists treated as empty). */
function catalogueFromTmdbPages(popMovies, topMovies, popTV, topTV) {
  const movies = [
    ...filterBrowseCatalogGenres(popMovies?.results || []).map(m => normalizeCatalogueItem(m, "movie")),
    ...filterBrowseCatalogGenres(topMovies?.results || []).map(m => normalizeCatalogueItem(m, "movie")),
  ];
  const shows = [
    ...filterBrowseCatalogGenres(popTV?.results || []).map(m => normalizeCatalogueItem(m, "tv")),
    ...filterBrowseCatalogGenres(topTV?.results || []).map(m => normalizeCatalogueItem(m, "tv")),
  ];
  const unique = (arr) => [...new Map(arr.map(m => [m.id, m])).values()].slice(0, 40);
  const allMovies = unique(movies), allShows = unique(shows);
  const combined = [];
  const max = Math.max(allMovies.length, allShows.length);
  for (let i = 0; i < max && combined.length < 60; i++) {
    if (allMovies[i]) combined.push(allMovies[i]);
    if (allShows[i]) combined.push(allShows[i]);
  }
  return combined;
}

function mergeUniqueCatalogueRows(base, extras) {
  const seen = new Set(base.map((m) => m.id));
  const out = [...base];
  for (const m of extras) {
    if (!m?.id || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out;
}

/** Fast path: 2 TMDB calls (popular only) — unblocks bootstrap on slow mobile networks. */
async function fetchCataloguePhasePopular() {
  const [popMovies, popTV] = await Promise.all([
    fetchTMDB("/movie/popular?language=en-US&page=1"),
    fetchTMDB("/tv/popular?language=en-US&page=1"),
  ]);
  return catalogueFromTmdbPages(popMovies, null, popTV, null);
}

/** Background enrichment: top_rated lists (2 more TMDB calls). */
async function fetchCataloguePhaseTopRated() {
  const [topMovies, topTV] = await Promise.all([
    fetchTMDB("/movie/top_rated?language=en-US&page=1"),
    fetchTMDB("/tv/top_rated?language=en-US&page=1"),
  ]);
  return catalogueFromTmdbPages(null, topMovies, null, topTV);
}

/** One-shot full catalogue (e.g. manual retry). */
async function fetchCatalogue() {
  const [popMovies, topMovies, popTV, topTV] = await Promise.all([
    fetchTMDB("/movie/popular?language=en-US&page=1"),
    fetchTMDB("/movie/top_rated?language=en-US&page=1"),
    fetchTMDB("/tv/popular?language=en-US&page=1"),
    fetchTMDB("/tv/top_rated?language=en-US&page=1"),
  ]);
  return catalogueFromTmdbPages(popMovies, topMovies, popTV, topTV);
}

/** Rolling ~6-month window (UTC) for Hollywood onboarding TMDB discover `*_release_date` / `first_air_date`. */
function onboardingHollywoodDiscoverDateRange() {
  const end = new Date();
  const start = new Date(end);
  start.setUTCMonth(start.getUTCMonth() - 6);
  return { start: formatIsoDate(start), end: formatIsoDate(end) };
}

/**
 * Onboarding only: US recent movies + recent TV from TMDB discover, **vote_count ≥ 200**, **popularity** order.
 * Main app `catalogue` unchanged — this fills **`obCatalogue`** for Hollywood / English side of mixed prefs.
 */
async function fetchOnboardingHollywoodTitles() {
  const { start, end } = onboardingHollywoodDiscoverDateRange();
  const movieQ =
    `/discover/movie?language=en-US&region=US&sort_by=popularity.desc` +
    `&primary_release_date.gte=${start}&primary_release_date.lte=${end}&vote_count.gte=200&page=1`;
  const tvQ =
    `/discover/tv?language=en-US&sort_by=popularity.desc` +
    `&first_air_date.gte=${start}&first_air_date.lte=${end}&vote_count.gte=200&page=1`;
  const [mRes, tRes] = await Promise.all([fetchTMDB(movieQ), fetchTMDB(tvQ)]);
  if (isTmdbApiErrorPayload(mRes) || isTmdbApiErrorPayload(tRes)) return [];
  if (mRes?.status_code || tRes?.status_code) return [];
  const movies = filterBrowseCatalogGenres(mRes?.results || []).map((m) => normalizeCatalogueItem(m, "movie"));
  const shows = filterBrowseCatalogGenres(tRes?.results || []).map((m) => normalizeCatalogueItem(m, "tv"));
  const combined = [];
  const max = Math.max(movies.length, shows.length);
  for (let i = 0; i < max && combined.length < 80; i++) {
    if (movies[i]) combined.push(movies[i]);
    if (shows[i]) combined.push(shows[i]);
  }
  return combined;
}

/**
 * Onboarding only: secondary-cinema **`with_original_language`**, **vote_count ≥ 40**, **newest air/release first**.
 */
async function fetchOnboardingRegionalTitles(langCode) {
  try {
    const lang = encodeURIComponent(langCode);
    const movieQ =
      `/discover/movie?language=en-US&with_original_language=${lang}` +
      `&sort_by=primary_release_date.desc&vote_count.gte=40&page=1`;
    const tvQ =
      `/discover/tv?language=en-US&with_original_language=${lang}` +
      `&sort_by=first_air_date.desc&vote_count.gte=40&page=1`;
    const [movies, shows] = await Promise.all([fetchTMDB(movieQ), fetchTMDB(tvQ)]);
    if (isTmdbApiErrorPayload(movies) || isTmdbApiErrorPayload(shows)) return [];
    if (movies?.status_code || shows?.status_code) return [];
    const movieRows = filterBrowseCatalogGenres(movies.results || [])
      .slice(0, 20)
      .map((m) => normalizeCatalogueItem(m, "movie"));
    const tvRows = filterBrowseCatalogGenres(shows.results || [])
      .slice(0, 20)
      .map((m) => normalizeCatalogueItem(m, "tv"));
    return [...movieRows, ...tvRows];
  } catch {
    return [];
  }
}

async function fetchWatchProviders(tmdbId, type, regionCode = "US") {
  try {
    const data = await fetchTMDB(`/${type}/${tmdbId}/watch/providers`);
    const results = data.results || {};
    const code = regionCode === "IN" || regionCode === "CA" ? regionCode : "US";
    const region = results[code];
    if (!region) {
      return { flatrate: [], rent: [], buy: [], free: [], link: null };
    }
    return { flatrate: region.flatrate || [], rent: region.rent || [], buy: region.buy || [], free: region.free || [], link: region.link || null };
  } catch { return null; }
}

/** `flatrate` provider IDs in `regionCode` (US default); shares cache map with Your Picks (`worthProviderCacheRef`). */
async function getOrFetchFlatrateProviderIds(movie, cacheMap, regionCode = "US") {
  if (!movie || movie.tmdbId == null) return [];
  const key = regionCode === "US" ? `${movie.type}-${movie.tmdbId}` : `${regionCode}:${movie.type}-${movie.tmdbId}`;
  if (cacheMap.has(key)) return cacheMap.get(key);
  const data = await fetchWatchProviders(movie.tmdbId, movie.type, regionCode);
  const ids = Array.isArray(data?.flatrate)
    ? data.flatrate.map((p) => Number(p?.provider_id)).filter((n) => Number.isFinite(n))
    : [];
  cacheMap.set(key, ids);
  return ids;
}

/**
 * Main **Streaming** page strips: pool size **25**; stagger **5 → 25** in steps of 5.
 * Per-provider refill uses the same cap (in-service **date** row vs **popularity** row).
 */
const STREAMING_PAGE_STRIP_CAP = 25;
/** Main **In Theaters** screen (`fetchInTheaters`): max titles per row (Now Playing + Popular). */
const IN_THEATERS_PAGE_STRIP_CAP = 20;
/** @deprecated name — use {@link STREAMING_PAGE_STRIP_CAP}. */
const STREAMING_PAGE_PROVIDER_REFILL_CAP = STREAMING_PAGE_STRIP_CAP;
const STREAMING_PAGE_REVEAL_FIRST = 5;
const STREAMING_PAGE_REVEAL_STEPS = [5, 10, 15, 20, 25];
/**
 * **Secondary Region screen → Streaming** strip only: first wave 5, then 9…20 with delay (main **Streaming** page keeps 4,9,14,19,20).
 * Applies to **All services** and **per-provider** pools on that screen.
 */
const SECONDARY_REGION_STREAM_REVEAL_MAX = 20;
const SECONDARY_REGION_STREAM_REVEAL_FIRST = 5;
const SECONDARY_REGION_STREAM_REVEAL_STEPS = [5, 9, 14, 19, 20];

/**
 * Paged discover with a single watch provider; `onProgress` receives cumulative rows (pre-cap).
 * `watchRegion` = TMDB ISO (e.g. `US`, `IN`) — same as `watch_region` in discover.
 * `originalLanguageQuery` = optional `&with_original_language=…` (omit for **Indian** when passing `originalLanguageAllowlist` — see 6.0.11).
 * `originalLanguageAllowlist` = e.g. Indian codes: broad US+provider discover, then keep rows that match **Indian** taste (see {@link filterNormalizedRowsByIndianSecondaryTaste}).
 * **Indian + TV + Netflix only:** `with_origin_country=IN` on discover (list payloads omit `IN` often; need dense India slice). **Prime / Hulu** omit that param so licensed Indian shows (non-`IN` origin in TMDB) still surface.
 * `options.discoverSort`: **`date`** (default) = newest US release or first air; **`popularity`** = in-service TMDB popularity (main Streaming “What’s popular” with a service selected). Movies + **date** use a **90-day** `primary_release_date` window.
 * `options.excludedGenreIds`: TMDB `genre_ids` to drop (default **animation-only**); main Streaming page passes **`streamingPageExcludedGenreIds(…)`**.
 */
async function fetchStreamingPageProviderRefillPool(
  mediaType,
  providerId,
  onProgress,
  watchRegion = "US",
  originalLanguageQuery = "",
  originalLanguageAllowlist = null,
  options = {},
) {
  const {
    maxPage: maxPageLimit = 5,
    cap: resultCap = STREAMING_PAGE_STRIP_CAP,
    discoverSort = "date",
    excludedGenreIds = DEFAULT_EXCLUDED_GENRE_IDS,
  } = options;
  const type = mediaType === "movie" ? "movie" : "tv";
  const reg = encodeURIComponent(String(watchRegion || "US").toUpperCase());
  const sortBy =
    discoverSort === "popularity"
      ? "popularity.desc"
      : (mediaType === "movie" ? "primary_release_date.desc" : "first_air_date.desc");
  const movie90dWindow =
    type === "movie" && discoverSort === "date"
      ? `&primary_release_date.gte=${dateDaysAgo(90)}&primary_release_date.lte=${formatIsoDate(new Date())}`
      : "";
  const allow =
    Array.isArray(originalLanguageAllowlist) && originalLanguageAllowlist.length > 0
      ? new Set(originalLanguageAllowlist.map((c) => String(c).toLowerCase()))
      : null;
  const langSuffix = allow
    ? ""
    : (typeof originalLanguageQuery === "string" ? originalLanguageQuery : "");
  const useIndianOriginInDiscover =
    allow
    && type === "tv"
    && Number(providerId) === INDIAN_SECONDARY_TV_USE_ORIGIN_COUNTRY_IN_PROVIDER_ID;
  const indianTvDiscoverOrigin = useIndianOriginInDiscover ? "&with_origin_country=IN" : "";
  const all = [];
  const seen = new Set();
  let page = 1;
  while (all.length < resultCap && page <= maxPageLimit) {
    const path = `/discover/${type}?language=en-US&sort_by=${sortBy}&page=${page}&watch_region=${reg}&with_watch_providers=${providerId}&with_watch_monetization_types=flatrate${langSuffix}${indianTvDiscoverOrigin}${movie90dWindow}`;
    const data = await fetchTMDB(path);
    if (isTmdbApiErrorPayload(data)) break;
    const results = data?.results || [];
    for (const item of results) {
      if (all.length >= resultCap) break;
      if (seen.has(item.id)) continue;
      if (hasExcludedGenre(item, excludedGenreIds) || isCatalogExcludedTitle(item)) continue;
      const norm = normalizeTMDBItem(item, type);
      if (allow) {
        const okLang = allow.has(String(norm.language || "").toLowerCase());
        if (!okLang && !normalizedTmdbItemHasOriginIn(norm) && !rawTmdbItemHasOriginIn(item)) {
          continue;
        }
      }
      seen.add(item.id);
      all.push(norm);
    }
    onProgress([...all]);
    if (results.length < 1) break;
    page += 1;
  }
  return all.slice(0, resultCap);
}

// ---------------------------------------------------------------------------
// Cinema preference options
// ---------------------------------------------------------------------------
const OTHER_CINEMA_OPTIONS = [
  { id: "hi", label: "🎭 Indian Cinema", lang: "hi", flag: "🇮🇳" },
  { id: "ko", label: "🎌 Korean", lang: "ko", flag: "🇰🇷" },
  { id: "es", label: "🌮 Spanish / Latin", lang: "es", flag: "🌎" },
  { id: "ja", label: "🇯🇵 Japanese", lang: "ja", flag: "🇯🇵" },
  { id: "fr", label: "🇫🇷 European", lang: "fr", flag: "🇪🇺" },
];

// ---------------------------------------------------------------------------
// Mood config
// ---------------------------------------------------------------------------
const ALL_INDIAN_LANGS = ["hi", "ta", "te", "ml", "kn", "bn", "mr"];

/**
 * Region buckets for profile recommendations settings.
 * Empty profile array = no region filter (all languages/regions).
 */
/** Catalog country. Saved on the profile; does not follow travel. */
const AVAILABILITY_REGION_OPTIONS = [
  { id: "US", label: "United States" },
  { id: "CA", label: "Canada" },
  { id: "IN", label: "India" },
];

/** Languages that can lead the India catalog. Empty selection = all of these, none forced first. */
const SHOW_LANGUAGE_FIRST_OPTIONS = [
  { id: "hi", label: "Hindi" },
  { id: "ta", label: "Tamil" },
  { id: "te", label: "Telugu" },
  { id: "ml", label: "Malayalam" },
  { id: "kn", label: "Kannada" },
  { id: "bn", label: "Bengali" },
  { id: "mr", label: "Marathi" },
];

/** Languages for the India onboarding rating deck. None selected means all of them, in this order. */
function onboardingIndianLangCodes(selected) {
  const chosen = new Set(Array.isArray(selected) ? selected : []);
  const source = chosen.size
    ? SHOW_LANGUAGE_FIRST_OPTIONS.filter((o) => chosen.has(o.id))
    : SHOW_LANGUAGE_FIRST_OPTIONS;
  return source.map((o) => o.id);
}

/**
 * India onboarding rating deck. Indian titles are always included.
 * `hollywood` adds recent English titles. `other` adds one non-Indian cinema. `skip` is Indian only.
 */
async function buildIndiaOnboardingPool(kind, langFirst, otherLang) {
  const indian = await fetchOnboardingIndianTitles(langFirst);
  if (kind === "hollywood") {
    const english = await fetchOnboardingHollywoodTitles();
    const mixed = interleaveHollywoodAndIndian(indian, english);
    return mixed.length > 0 ? mixed : indian;
  }
  if (kind === "other" && otherLang) {
    const regional = await fetchOnboardingRegionalTitles(otherLang);
    const mixed = interleaveHollywoodAndIndian(indian, regional);
    return mixed.length > 0 ? mixed : indian;
  }
  return indian;
}

/** Onboarding rating deck for India: movies and shows, round-robin across the chosen languages. */
async function fetchOnboardingIndianTitles(selected) {
  const codes = onboardingIndianLangCodes(selected);
  const pools = await Promise.all(codes.map(async (code) => {
    const rows = await fetchOnboardingRegionalTitles(code);
    return {
      movies: rows.filter((m) => m.type === "movie"),
      shows: rows.filter((m) => m.type === "tv"),
    };
  }));
  const out = [];
  const seen = new Set();
  for (let i = 0; i < 8 && out.length < 24; i++) {
    for (const pool of pools) {
      const movie = pool.movies[i];
      if (movie && !seen.has(movie.id)) {
        seen.add(movie.id);
        out.push(movie);
      }
      const show = pool.shows[i];
      if (show && !seen.has(show.id)) {
        seen.add(show.id);
        out.push(show);
      }
      if (out.length >= 24) break;
    }
  }
  return out;
}

function interleaveHollywoodAndIndian(englishPool, indianPool) {
  const engMovies = (englishPool || []).filter((m) => m.type === "movie");
  const engShows = (englishPool || []).filter((m) => m.type === "tv");
  const indMovies = (indianPool || []).filter((m) => m.type === "movie");
  const indShows = (indianPool || []).filter((m) => m.type === "tv");
  const mixed = [];
  const seen = new Set();
  const push = (item) => {
    if (!item || seen.has(item.id)) return;
    seen.add(item.id);
    mixed.push(item);
  };
  for (let i = 0; i < 8 && mixed.length < 24; i++) {
    push(engMovies[i]);
    push(indMovies[i]);
    push(engShows[i]);
    push(indShows[i]);
  }
  return mixed;
}

function onboardingLanguageFlag(lang) {
  const code = String(lang || "").toLowerCase();
  if (ALL_INDIAN_LANGS.includes(code)) return "🇮🇳";
  return OTHER_CINEMA_OPTIONS.find((o) => o.lang === code)?.flag || "🌏";
}

const PROFILE_REGION_OPTIONS = [
  { id: "hollywood", label: "🌍 Hollywood", languages: ["en"] },
  { id: "indian", label: "🎭 Indian", languages: ALL_INDIAN_LANGS },
  { id: "asian", label: "🎌 Asian", languages: ["ko", "ja", "zh", "th", "vi", "id", "ms", "tl"] },
  { id: "latam", label: "🌮 Latin / Iberian", languages: ["es", "pt"] },
  { id: "european", label: "🇫🇷 European", languages: ["fr", "de", "it", "nl", "sv", "no", "da", "fi", "pl"] },
];

/** TMDB genre ids for “Genres to show” in Settings. Empty profile array = all genres. Title matches if it has ≥1 of these ids. */
const PROFILE_GENRE_OPTIONS = [
  { id: 28, label: "🔥 Action" },
  { id: 12, label: "🗺️ Adventure" },
  { id: 16, label: "🎨 Animation" },
  { id: 35, label: "😂 Comedy" },
  { id: 80, label: "🕵️ Crime" },
  { id: 99, label: "📖 Documentary" },
  { id: 18, label: "😢 Drama" },
  { id: 10751, label: "👨‍👩‍👧 Family" },
  { id: 14, label: "🧙 Fantasy" },
  { id: 36, label: "📜 History" },
  { id: 27, label: "👻 Horror" },
  { id: 10402, label: "🎵 Music" },
  { id: 9648, label: "🔍 Mystery" },
  { id: 10749, label: "💕 Romance" },
  { id: 878, label: "🚀 Sci-Fi" },
  { id: 53, label: "😱 Thriller" },
  { id: 10752, label: "⚔️ War" },
  { id: 37, label: "🤠 Western" },
];

function passesShowGenresFilter(movie, showGenreIds) {
  if (!showGenreIds || showGenreIds.length === 0) return true;
  const ids = movie.genreIds || [];
  return ids.some(gid => showGenreIds.includes(gid));
}

function passesShowRegionsFilter(movie, showRegionKeys) {
  if (!showRegionKeys || showRegionKeys.length === 0) return true;
  const lang = String(movie?.language || "").toLowerCase();
  const originCountries = Array.isArray(movie?.originCountries)
    ? movie.originCountries.map(c => String(c).toUpperCase())
    : [];
  const selected = PROFILE_REGION_OPTIONS.filter(option => showRegionKeys.includes(option.id));
  if (selected.length === 0) return true;
  const languageMatch = lang
    ? selected.some(option => option.languages.includes(lang))
    : false;

  // Country gates tighten ambiguous metadata (e.g., English-language titles outside Hollywood markets).
  const HOLLYWOOD_COUNTRIES = new Set(["US", "GB", "CA", "AU", "NZ"]);
  const INDIAN_COUNTRIES = new Set(["IN"]);
  const hasCountry = originCountries.length > 0;
  const countryMatch = selected.some(option => {
    if (option.id === "hollywood") return originCountries.length > 0 && originCountries.every(c => HOLLYWOOD_COUNTRIES.has(c));
    if (option.id === "indian") return originCountries.some(c => INDIAN_COUNTRIES.has(c));
    return false;
  });

  const selectedCountryGated = selected.filter(option => option.id === "hollywood" || option.id === "indian");
  const selectedNonCountryGated = selected.filter(option => option.id !== "hollywood" && option.id !== "indian");
  const languageMatchNonGated = lang
    ? selectedNonCountryGated.some(option => option.languages.includes(lang))
    : false;
  if (selectedCountryGated.length > 0) {
    // For hollywood/indian, unknown-country rows should not pass on language alone.
    // Only allow unknown-country rows when another non-country region selection matches by language.
    if (hasCountry) return countryMatch || languageMatchNonGated;
    // TMDB discover movie payloads often omit country-of-origin fields; allow movie fallback by language.
    if (movie?.type === "movie") return languageMatch;
    return languageMatchNonGated;
  }
  return languageMatch;
}

function passesProfileFilters(movie, showGenreIds, showRegionKeys) {
  return passesShowGenresFilter(movie, showGenreIds) && passesShowRegionsFilter(movie, showRegionKeys);
}

const MOOD_CARDS = [
  {
    id: "region",
    title: "Where in the world?",
    subtitle: "Pick the cinema you're in the mood for",
    options: [
      { id: "en", label: "🌍 Hollywood", languages: ["en"] },
      { id: "indian", label: "🎭 Indian Cinema", languages: ALL_INDIAN_LANGS },
      { id: "ko", label: "🎌 Korean", languages: ["ko"] },
      { id: "es", label: "🌮 Spanish / Latin", languages: ["es"] },
      { id: "ja", label: "🇯🇵 Japanese", languages: ["ja"] },
      { id: "fr", label: "🇫🇷 European", languages: ["fr", "de", "it"] },
      { id: "any", label: "🌏 Any region", languages: [] },
    ]
  },
  {
    id: "indian_lang",
    title: "Which language?",
    subtitle: "Pick one or more — or skip for all Indian cinema",
    options: [
      { id: "hi", label: "🎬 Hindi (Bollywood)", languages: ["hi"] },
      { id: "ta", label: "🌟 Tamil", languages: ["ta"] },
      { id: "te", label: "🎭 Telugu", languages: ["te"] },
      { id: "ml", label: "🌸 Malayalam", languages: ["ml"] },
      { id: "kn", label: "🎪 Kannada", languages: ["kn"] },
      { id: "bn", label: "📽️ Bengali", languages: ["bn"] },
      { id: "mr", label: "🎞️ Marathi", languages: ["mr"] },
      { id: "all_indian", label: "🌏 All Indian", languages: ALL_INDIAN_LANGS },
    ]
  },
  {
    id: "genre",
    title: "What's the vibe?",
    subtitle: "Pick one or more genres",
    options: [
      { id: 35, label: "😂 Comedy" },
      { id: 18, label: "😢 Drama" },
      { id: 28, label: "🔥 Action" },
      { id: 53, label: "😱 Thriller" },
      { id: 27, label: "👻 Horror" },
      { id: 10749, label: "💕 Romance" },
      { id: 878, label: "🚀 Sci-Fi" },
      { id: 99, label: "📖 Documentary" },
    ]
  },
  {
    id: "vibe",
    title: "Anything special?",
    subtitle: "Fine-tune your pick",
    options: [
      { id: "acclaimed", label: "🏆 Critically acclaimed" },
      { id: "hidden", label: "💎 Hidden gem" },
      { id: "family", label: "👨‍👩‍👧 Family friendly" },
      { id: "animation_anime", label: "🎨 Animation & Anime" },
      { id: "very_recent", label: "🆕 Just released" },
      { id: "recent", label: "📅 Last 3 years" },
      { id: "modern", label: "🗓️ Modern (3–15 years)" },
      { id: "classic", label: "🎬 Classic (15+ years)" },
      { id: "short", label: "⚡ Quick watch" },
    ]
  }
];

/**
 * 7.0.66: "Feels" tab on the genre card — Hollywood (`en` region) only, since TMDB keyword tagging is
 * sparse on regional cinema. Each chip ORs its TMDB keyword ids into `with_keywords`; chips combine as OR.
 * `epic` is param-based (genres/runtime/votes) — no good keyword cluster exists. Keyword ids verified
 * against /search/keyword + /discover spot-checks (2026-06-12); `sub` = anchor titles for fuzzy labels.
 */
const MOOD_FEELS = {
  title: "What kind of ride?",
  subtitle: "Pick a feel — or skip",
  options: [
    { id: "mind_bending", label: "🤯 Mind-bending", sub: "Inception, Memento", keywords: [326438, 157171, 10854, 9887, 33465] },
    { id: "terrifying", label: "😱 Terrifying", keywords: [256183, 12339, 3358, 161261, 163053] },
    { id: "feel_good", label: "🥰 Feel-good", keywords: [329716, 304995, 319357, 6054, 240] },
    { id: "tearjerker", label: "💔 Tearjerker", keywords: [156924, 10614, 9872, 6564] },
    { id: "whodunit", label: "🕵️ Whodunit", keywords: [12570, 207046, 703, 231596] },
    { id: "adrenaline", label: "💥 Adrenaline", keywords: [10051, 3713, 10349, 4776] },
    { id: "slow_burn", label: "🐢 Slow burn", sub: "Zodiac, Blade Runner 2049", keywords: [277551, 155800, 272553, 164186, 12565] },
    { id: "true_story", label: "🎭 True story", keywords: [9672, 5565, 159289] },
    { id: "epic", label: "🌌 Epic scale", sub: "Dune, Interstellar", keywords: [] },
    { id: "laugh", label: "😂 Laugh-out-loud", keywords: [9755, 8201, 167541, 9253] },
  ],
};

function BottomNavListIcon() {
  return (
    <svg className="bottom-nav-list-svg" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Bottom bar — interconnecting rings; stroke colors align with `public/cinemastro-logo.svg` wordmark. */
function BottomNavCirclesRingsIcon() {
  return (
    <svg className="bottom-nav-circles-svg" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {/* Bottom-left */}
      <circle cx="9" cy="15.35" r="4.05" stroke="#f0ebe0" strokeWidth="2" />
      {/* Bottom-right */}
      <circle cx="15" cy="15.35" r="4.05" stroke="#8B1A1A" strokeWidth="2" />
      {/* Top — drawn last so gold reads on top where paths cross */}
      <circle cx="12" cy="8.65" r="4.05" stroke="#e8c96a" strokeWidth="2" />
    </svg>
  );
}

function BottomNav({
  navTab,
  setNavTab,
  setScreen,
  setMoodStep,
  setMoodSelections,
  setMoodResults,
  onSignOut,
  clearDetailForBottomNav,
  onOpenHelp,
  circlesBottomNavActive,
  onNavigateCircles,
  /** True on underlying surfaces while title detail overlay is open — avoids duplicate fixed nav. */
  suppressBecauseDetailOverlay,
}) {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileNavRef = useRef(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const close = (e) => {
      if (profileNavRef.current && !profileNavRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [profileMenuOpen]);

  if (suppressBecauseDetailOverlay) return null;

  return (
    <div className="bottom-nav">
      <div
        className={`nav-item ${circlesBottomNavActive ? "active" : ""}`}
        role="button"
        tabIndex={0}
        aria-label="Circles"
        onClick={() => {
          clearDetailForBottomNav?.();
          setProfileMenuOpen(false);
          onNavigateCircles?.();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            clearDetailForBottomNav?.();
            setProfileMenuOpen(false);
            onNavigateCircles?.();
          }
        }}
      >
        <div className={`nav-item__icon-wrap ${circlesBottomNavActive ? "nav-item__icon-wrap--active" : ""}`}>
          <div className="nav-icon nav-icon--svg">
            <BottomNavCirclesRingsIcon />
          </div>
        </div>
      </div>
      <div
        className={`nav-item ${navTab === "mood" ? "active" : ""}`}
        onClick={() => {
          clearDetailForBottomNav?.();
          setProfileMenuOpen(false);
          setNavTab("mood");
          setMoodStep(0);
          setMoodSelections({ region: [], indian_lang: [], genre: [], vibe: [], feel: [] });
          setMoodResults([]);
          setScreen("mood-picker");
        }}
      >
        <div className={`nav-item__icon-wrap ${navTab === "mood" ? "nav-item__icon-wrap--active" : ""}`}>
          <div className="nav-icon">🎭</div>
        </div>
      </div>
      <div
        className={`nav-item ${navTab === "watchlist" ? "active" : ""}`}
        role="button"
        tabIndex={0}
        aria-label="Watchlist"
        onClick={() => {
          clearDetailForBottomNav?.();
          setProfileMenuOpen(false);
          setNavTab("watchlist");
          setScreen("watchlist");
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            clearDetailForBottomNav?.();
            setProfileMenuOpen(false);
            setNavTab("watchlist");
            setScreen("watchlist");
          }
        }}
      >
        <div className={`nav-item__icon-wrap ${navTab === "watchlist" ? "nav-item__icon-wrap--active" : ""}`}>
          <div className="nav-icon nav-icon--svg">
            <BottomNavListIcon />
          </div>
        </div>
      </div>
      <div
        ref={profileNavRef}
        className={`nav-item nav-item--profile ${navTab === "profile" || profileMenuOpen ? "active" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          setProfileMenuOpen((v) => !v);
        }}
      >
        <div className={`nav-item__icon-wrap ${navTab === "profile" || profileMenuOpen ? "nav-item__icon-wrap--active" : ""}`}>
          <div className="nav-icon">👤</div>
        </div>
        {profileMenuOpen ? (
          <div className="bottom-nav__profile-menu" onClick={(ev) => ev.stopPropagation()}>
            <button
              type="button"
              className="avatar-menu-btn"
              onClick={() => {
                clearDetailForBottomNav?.();
                setProfileMenuOpen(false);
                setNavTab("profile");
                setScreen("profile");
              }}
            >
              Profile
            </button>
            {typeof onOpenHelp === "function" ? (
              <button
                type="button"
                className="avatar-menu-btn"
                onClick={() => {
                  clearDetailForBottomNav?.();
                  setProfileMenuOpen(false);
                  onOpenHelp();
                }}
              >
                Help
              </button>
            ) : null}
            <button
              type="button"
              className="avatar-menu-btn danger"
              onClick={() => {
                setProfileMenuOpen(false);
                onSignOut();
              }}
            >
              Sign out
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** TMDB-style horizontal primary nav (desktop-first; links scroll on narrow widths). */
function AppPrimaryNav({
  menuItems,
  activeSectionId,
  onNavigateSection,
  onDiscover,
  onHome,
  discoverActive,
  onDetailBack,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e) => { if (e.key === "Escape") setMobileOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  // Close drawer if viewport widens past the mobile breakpoint (e.g. rotate, resize).
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia("(min-width: 900px)");
    const handle = (e) => { if (e.matches) setMobileOpen(false); };
    if (mql.addEventListener) mql.addEventListener("change", handle);
    else if (mql.addListener) mql.addListener(handle);
    return () => {
      if (mql.removeEventListener) mql.removeEventListener("change", handle);
      else if (mql.removeListener) mql.removeListener(handle);
    };
  }, []);

  useEffect(() => {
    if (onDetailBack) setMobileOpen(false);
  }, [onDetailBack]);

  function handleDrawerSelect(id) {
    setMobileOpen(false);
    onNavigateSection(id);
  }

  return (
    <header
      className={`app-primary-nav${onDetailBack ? " app-primary-nav--with-detail-back" : ""}`}
      role="navigation"
      aria-label="Primary"
    >
      <div className="app-primary-nav__inner">
        {onDetailBack ? (
          <button
            type="button"
            className="app-primary-nav__detail-back app-primary-nav__detail-back--mobile"
            onClick={onDetailBack}
            aria-label="Back"
          >
            <span aria-hidden="true">&lt;</span>
          </button>
        ) : null}
        <button
          type="button"
          className={`app-primary-nav__hamburger ${mobileOpen ? "app-primary-nav__hamburger--open" : ""}`}
          onClick={() => setMobileOpen((v) => !v)}
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
          aria-controls="app-primary-nav-drawer"
        >
          <span aria-hidden="true">{mobileOpen ? "✕" : "☰"}</span>
        </button>
        <div className="app-primary-nav__brand">
          <AppBrand onPress={onHome} />
        </div>
        <nav className="app-primary-nav__links" aria-label="Sections">
          {menuItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`app-primary-nav__link ${activeSectionId === item.id ? "app-primary-nav__link--active" : ""}`}
              onClick={() => onNavigateSection(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="app-primary-nav__right">
          <button
            type="button"
            className={`app-primary-nav__icon ${discoverActive ? "app-primary-nav__icon--active" : ""}`}
            onClick={onDiscover}
            aria-label="Discover"
          >
            🔍
          </button>
        </div>
      </div>
      {onDetailBack ? (
        <button
          type="button"
          className="app-primary-nav__detail-back app-primary-nav__detail-back--desktop"
          onClick={onDetailBack}
          aria-label="Back"
        >
          <span aria-hidden="true">&lt;</span>
        </button>
      ) : null}
      {mobileOpen && (
        <>
          <button
            type="button"
            className="app-primary-nav__scrim"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
          />
          <nav
            id="app-primary-nav-drawer"
            className="app-primary-nav__drawer"
            aria-label="Sections"
          >
            {menuItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`app-primary-nav__drawer-link ${activeSectionId === item.id ? "app-primary-nav__drawer-link--active" : ""}`}
                onClick={() => handleDrawerSelect(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </>
      )}
    </header>
  );
}

function StreamingGenreMenu({ active, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const onPointerDown = (event) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (event.target instanceof Node && menu.contains(event.target)) return;
      menu.open = false;
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);
  return (
    <details
      ref={ref}
      className={`streaming-page-genre-details choice-box choice-box--menu${active ? " choice-box--on" : ""}`}
    >
      {children}
    </details>
  );
}

function PageShell({ title, subtitle, headerExtra, children }) {
  return (
    <div className="discover">
      <div className={`discover-header${headerExtra ? " discover-header--controls" : ""}`}>
        <div className="discover-title">{title}</div>
        {subtitle ? <div className="search-status" style={{ paddingLeft: 0 }}>{subtitle}</div> : null}
        {headerExtra || null}
      </div>
      {children}
    </div>
  );
}

// Match / collaborative filtering runs on the server (Supabase Edge Function `match`).
// When the function is unavailable, home strips fall back to TMDB-only scores (not the CF algorithm).

function tmdbOnlyRec(movie) {
  const t = movie.tmdbRating ?? 7;
  return {
    movie,
    predicted: t,
    low: Math.max(1, Math.round((t - 1) * 10) / 10),
    high: Math.min(10, Math.round((t + 1) * 10) / 10),
    confidence: "low",
    neighborCount: 0,
  };
}

/** One strip row from `match` `predict_cached` / `predict` `predictions` map (aligns with personal-score product rule). */
function recFromMatchPrediction(movie, pred) {
  const n = Number(pred?.neighborCount ?? pred?.neighbor_count ?? 0);
  const predN = Number(pred?.predicted);
  if (pred && typeof pred === "object" && Number.isFinite(predN) && n >= 1) {
    const lowRaw = Number(pred.low);
    const highRaw = Number(pred.high);
    return {
      movie,
      predicted: predN,
      low: Number.isFinite(lowRaw) ? lowRaw : Math.max(1, Math.round((predN - 1) * 10) / 10),
      high: Number.isFinite(highRaw) ? highRaw : Math.min(10, Math.round((predN + 1) * 10) / 10),
      confidence: pred.confidence ?? "low",
      neighborCount: n,
    };
  }
  return tmdbOnlyRec(movie);
}

function recsFromPredictionMap(movies, predictions) {
  if (!movies?.length) return [];
  const predMap = predictions && typeof predictions === "object" ? predictions : {};
  return movies
    .map((m) => recFromMatchPrediction(m, predictionMapLookup(predMap, m.id) ?? null))
    .sort((a, b) => b.predicted - a.predicted);
}

/** Same as {@link recsFromPredictionMap} but keeps `movies` order (e.g. Pulse trending / popular). */
function recsFromPredictionMapInOrder(movies, predictions) {
  if (!movies?.length) return [];
  const predMap = predictions && typeof predictions === "object" ? predictions : {};
  return movies.map((m) => recFromMatchPrediction(m, predictionMapLookup(predMap, m.id) ?? null));
}

/**
 * Edge `predict_cached` returns a `predictions` map that includes **null** entries for titles with
 * no neighbor raters. Spreading that map over cache would wipe good rows — merge only real preds.
 */
function mergeNonNullPredictions(base, fromEdge) {
  const out = { ...base };
  if (!fromEdge || typeof fromEdge !== "object") return out;
  for (const [k, v] of Object.entries(fromEdge)) {
    if (v == null || typeof v !== "object") continue;
    const predicted = Number(v.predicted);
    if (!Number.isFinite(predicted)) continue;
    const neighborCount = Number(v.neighborCount ?? v.neighbor_count ?? 0);
    out[k] = {
      ...v,
      predicted,
      neighborCount: Number.isFinite(neighborCount) ? neighborCount : 0,
    };
  }
  return out;
}

/** `predictions` maps use catalogue ids (`movie-123`); avoid missed lookups from type coercion. */
function predictionMapLookup(map, movieId) {
  if (map == null || movieId == null || typeof map !== "object") return undefined;
  const hit = map[movieId];
  if (hit != null) return hit;
  return map[String(movieId)];
}

/**
 * `supabase.functions.invoke` usually returns parsed JSON; occasionally `data` is a string or wrapped.
 * Without this, `data?.recommendations` stays empty even when the Edge body is valid.
 */
function unwrapMatchFunctionData(raw) {
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      return unwrapMatchFunctionData(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  if (typeof raw !== "object") return null;
  if (
    "recommendations" in raw ||
    "worthALookRecs" in raw ||
    "predictions" in raw ||
    "prediction" in raw ||
    "scored" in raw
  ) {
    return raw;
  }
  if (raw.data != null && typeof raw.data === "object") {
    return unwrapMatchFunctionData(raw.data);
  }
  return raw;
}

function logMatchInvokeFailure(label, result) {
  const err = result?.error;
  if (!err) return;
  const msg = err.message ?? String(err);
  const body = result?.data;
  const extra =
    body && typeof body === "object" && body !== null && "error" in body ? body.error : "";
  console.warn(`[match invoke] ${label}:`, msg, extra !== "" ? extra : "");
}

/** Single-title `predict_cached` may return `prediction: null` while `predictions[id]` is set (Edge batch shape). */
function predictionFromMatchPredictCachedData(data, movieId) {
  if (!data || typeof data !== "object") return null;
  const top = data.prediction;
  if (top != null && typeof top === "object") return top;
  const map = data.predictions;
  if (map && typeof map === "object" && movieId != null) {
    let v = map[movieId];
    if (v == null) v = map[String(movieId)];
    if (v != null && typeof v === "object") return v;
  }
  return null;
}

/** Normalize Edge / cache payload so `hasPersonalPrediction` and detail UI see `neighborCount`. */
function normalizeDetailPredictionPayload(raw) {
  if (!raw || typeof raw !== "object") return null;
  const predicted = Number(raw.predicted);
  if (!Number.isFinite(predicted)) return null;
  const nc = Number(raw.neighborCount ?? raw.neighbor_count ?? 0);
  const lowRaw = Number(raw.low);
  const highRaw = Number(raw.high);
  return {
    predicted,
    low: Number.isFinite(lowRaw) ? lowRaw : Math.max(1, Math.round((predicted - 1) * 10) / 10),
    high: Number.isFinite(highRaw) ? highRaw : Math.min(10, Math.round((predicted + 1) * 10) / 10),
    confidence: raw.confidence ?? "low",
    neighborCount: nc,
  };
}

/** Supabase recovery sessions: JWT `amr` includes recovery (string or { method }) until `updateUser({ password })` runs. */
function isPasswordRecoverySession(session) {
  if (!session?.access_token) return false;
  try {
    const part = session.access_token.split(".")[1];
    if (!part) return false;
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    const amr = payload.amr;
    if (Array.isArray(amr)) {
      const isRec = amr.some(
        entry =>
          entry === "recovery" ||
          (typeof entry === "object" && entry !== null && entry.method === "recovery"),
      );
      if (isRec) return true;
    }
    // Fallback: some issuers stringify or nest differently
    const blob = JSON.stringify(payload);
    if (/\brecovery\b/.test(blob) && /"amr"/.test(blob)) return true;
    return false;
  } catch {
    return false;
  }
}

function urlIndicatesPasswordRecovery() {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search);
  if (q.get("recovery") === "1") return true;
  const h = window.location.hash;
  return /type=recovery(?:&|$|#|%26)/.test(h) || /type%3[Dd]recovery/.test(window.location.search + h);
}

/** `/join/:token` in the address bar beats a leftover recovery session. */
function urlIndicatesCircleJoin() {
  if (typeof window === "undefined") return false;
  return deepLinkIndicatesJoin(window.location.href);
}


// ---------------------------------------------------------------------------
// Where to Watch
// ---------------------------------------------------------------------------
function googleTheatricalShowtimesSearchUrl(title, year) {
  const t = String(title || "").trim();
  const y = year != null && String(year).trim() !== "" ? String(year).trim() : "";
  const q = [t, y, "movie showtimes"].filter((p) => p.length > 0).join(" ");
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

function WhereToWatch({ tmdbId, type, movieTitle, movieYear, showTheatricalShowtimesFallback, watchRegion = "US" }) {
  const [providers, setProviders] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchWatchProviders(tmdbId, type, watchRegion).then((data) => {
      if (cancelled) return;
      setProviders(data);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [tmdbId, type, watchRegion]);

  const theatricalHref =
    type === "movie" &&
    showTheatricalShowtimesFallback &&
    String(movieTitle || "").trim().length > 0
      ? googleTheatricalShowtimesSearchUrl(movieTitle, movieYear)
      : null;
  const theatricalBlock = theatricalHref ? (
    <>
      <a className="wtw-link" href={theatricalHref} target="_blank" rel="noopener noreferrer">
        Find showtimes near you (Google) →
      </a>
      <div className="wtw-theatrical-hint">Opens Google search; theaters and times depend on your location.</div>
    </>
  ) : null;

  if (loading) return <div className="wtw-section"><div className="wtw-title">Where to Watch</div><div className="wtw-loading">Checking availability…</div></div>;
  if (!providers) {
    return (
      <div className="wtw-section">
        <div className="wtw-title">Where to Watch</div>
        <div className="wtw-none">Availability not found</div>
        {theatricalBlock}
      </div>
    );
  }
  const groups = [
    { label: "Free", data: providers.free },
    { label: "Subscription", data: providers.flatrate },
    { label: "Rent", data: providers.rent },
    { label: "Buy", data: providers.buy },
  ].filter(g => g.data.length > 0);
  const streamingEmpty = groups.length === 0;
  return (
    <div className="wtw-section">
      <div className="wtw-title">Where to Watch</div>
      {streamingEmpty ? <div className="wtw-none">Not currently available for streaming</div> : groups.map(g => (
        <div className="wtw-group" key={g.label}>
          <div className="wtw-group-label">{g.label}</div>
          <div className="wtw-providers">
            {g.data.slice(0, 4).map(p => (
              <div className="wtw-provider" key={p.provider_id}>
                {p.logo_path && (
                  <img
                    src={`https://image.tmdb.org/t/p/original${p.logo_path}`}
                    alt={p.provider_name}
                    loading="lazy"
                    decoding="async"
                  />
                )}
                <span className="wtw-provider-name">{p.provider_name}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
      {providers.link && <a className="wtw-link" href={providers.link} target="_blank" rel="noopener noreferrer">View all options →</a>}
      {streamingEmpty ? theatricalBlock : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Nav
// ---------------------------------------------------------------------------
/** Every name mark is `public/cinemastro-name.png`. Splash is the same word, larger. */
function AppBrand({ variant = "header", onPress }) {
  const splash = variant === "splash";
  const img = (
    <img
      className={`app-brand brand-logo ${splash ? "brand-logo--splash" : "brand-logo--header"}`}
      src="/cinemastro-name.png"
      alt="Cinemastro"
      decoding="async"
    />
  );
  const beta =
    !splash && PUBLIC_BETA_LABEL ? (
      <span className="product-beta-pill" aria-label="Beta release">
        Beta
      </span>
    ) : null;
  const cluster = (
    <span className="app-brand-cluster">
      {img}
      {beta}
    </span>
  );
  if (onPress && !splash) {
    return (
      <button type="button" className="app-brand-button" onClick={onPress} aria-label="Go to home">
        {cluster}
      </button>
    );
  }
  return splash ? img : cluster;
}

/** Cold open: logo in the middle, small circle under it. Login stays hidden until the session check finishes. */
function StartupCover({ stalled, onRetry }) {
  return (
    <div
      className="startup-cover"
      role="status"
      aria-live="polite"
      aria-busy={stalled ? "false" : "true"}
      aria-label={stalled ? "Couldn't open Cinemastro" : "Opening Cinemastro"}
    >
      <AppBrand variant="splash" />
      <div className={`startup-cover__circle${stalled ? " startup-cover__circle--stopped" : ""}`} aria-hidden="true" />
      {stalled ? (
        <button type="button" className="startup-cover__retry" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

/** Phase C circle strip: resolve poster row from catalogue, in-flight hydrate map, or session TMDB cache.
 *  A saved `poster_path` can show the poster before that TMDB title lookup returns. */
function circleStripResolveMovie(row, movieLookupById, circleStripExtraMovies) {
  const id = `${String(row.media_type)}-${Number(row.tmdb_id)}`;
  const found =
    movieLookupById.get(id) ?? circleStripExtraMovies.get(id) ?? peekCircleTmdbHydrateCache(id) ?? null;
  if (found) return found;
  const posterPath = typeof row?.poster_path === "string" ? row.poster_path.trim() : "";
  if (!posterPath) return null;
  const type = row.media_type === "tv" ? "tv" : "movie";
  const tmdbId = Number(row.tmdb_id);
  if (!Number.isFinite(tmdbId)) return null;
  return {
    id,
    tmdbId,
    type,
    title: "",
    poster: posterPath,
    posterOnly: true,
  };
}

/** `openDetail` prediction payload from Edge `prediction` object (null if user already rated). */
function circleStripPredictionForDetail(row) {
  if (row.viewer_score != null && Number.isFinite(Number(row.viewer_score))) return null;
  const p = row.prediction;
  if (!p || typeof p.predicted !== "number") return null;
  return {
    predicted: p.predicted,
    low: typeof p.low === "number" ? p.low : Math.max(1, Math.round((p.predicted - 1) * 10) / 10),
    high: typeof p.high === "number" ? p.high : Math.min(10, Math.round((p.predicted + 1) * 10) / 10),
    neighborCount: Number(p.neighborCount ?? p.neighbor_count ?? 0),
    confidence: p.confidence ?? "low",
  };
}

function formatScore(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return "—";
  return (Math.round(x * 10) / 10).toFixed(1);
}

function ratingScoreHasHalfStep(v) {
  if (!Number.isFinite(v)) return false;
  return Math.abs(v - Math.trunc(v) - 0.5) < 1e-6;
}

/**
 * Two-row score picker — row **1:** integers **1–10**; row **2:** one **.5** chip.
 * Pick **3** then **.5** → **3.5**; pick **7** then **.5** → **7.5**. Without **.5**, the score is the integer alone. **10** cannot get a half. Tapping **.5** again removes the half (e.g. **7.5** → **7**).
 * Shows **—** until the user picks an integer (`touched` false).
 */
function RatingScoreChips({ value, touched, onPick, variant = "default" }) {
  const display = touched && Number.isFinite(value) ? formatScore(value) : "—";
  const ints = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const intChipActive = (n) =>
    touched &&
    Number.isFinite(value) &&
    (value === n || (ratingScoreHasHalfStep(value) && Math.trunc(value) === n));
  const halfUsable =
    touched &&
    Number.isFinite(value) &&
    (ratingScoreHasHalfStep(value) || (Number.isInteger(value) && value >= 1 && value <= 9));
  const halfActive = touched && ratingScoreHasHalfStep(value);

  function onHalfChipClick() {
    if (!halfUsable) return;
    const intPart = Math.trunc(value);
    if (ratingScoreHasHalfStep(value)) {
      onPick(intPart);
      return;
    }
    if (Number.isInteger(value) && intPart >= 1 && intPart <= 9) {
      onPick(intPart + 0.5);
    }
  }

  return (
    <div className={`rating-score-chips rating-score-chips--${variant}`}>
      <div className={`rating-score-chips__display${touched ? "" : " rating-score-chips__display--unset"}`}>{display}</div>
      <div className="rating-score-chips__row rating-score-chips__row--int" role="group" aria-label="Score from 1 to 10">
        {ints.map((n) => (
          <button
            key={`int-${n}`}
            type="button"
            className={`rating-score-chips__chip${intChipActive(n) ? " rating-score-chips__chip--active" : ""}`}
            aria-pressed={intChipActive(n)}
            onClick={() => onPick(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="rating-score-chips__row rating-score-chips__row--half-single">
        <button
          type="button"
          className={`rating-score-chips__chip rating-score-chips__chip--half${halfActive ? " rating-score-chips__chip--active" : ""}`}
          aria-label="Add or remove half point"
          aria-pressed={halfActive}
          disabled={!halfUsable}
          onClick={onHalfChipClick}
        >
          .5
        </button>
      </div>
    </div>
  );
}

/**
 * One TV season as a row (TMDB season-list layout): poster · title · optional "Season N" label ·
 * TMDB season vote · "2022 • 8 Episodes" · short overview. `aside` sits right of the text (e.g. a
 * member's score); `children` render under the text (e.g. {@link SeasonScoreControl}).
 */
function SeasonRow({ posterSrc, title, label, tmdbVotePct, meta, overview, aside, children, onPosterClick }) {
  return (
    <div className="season-row">
      <div
        className={`season-row__poster${onPosterClick ? " season-row__poster--tap" : ""}`}
        onClick={onPosterClick}
        aria-hidden
      >
        {posterSrc ? (
          <img src={posterSrc} alt="" loading="lazy" decoding="async" />
        ) : (
          <div className="season-row__poster-fallback">🎬</div>
        )}
      </div>
      <div className="season-row__main">
        <div className="season-row__head">
          <div className="season-row__text">
            <div className="season-row__title">{title}</div>
            {label ? <div className="season-row__label">{label}</div> : null}
            {tmdbVotePct || meta ? (
              <div className="season-row__meta">
                {tmdbVotePct ? (
                  <span className="season-row__tmdb-vote" title="TMDB season rating">
                    ★ {tmdbVotePct}
                  </span>
                ) : null}
                {tmdbVotePct && meta ? <span className="season-row__meta-sep" aria-hidden>·</span> : null}
                {meta ? <span>{meta}</span> : null}
              </div>
            ) : null}
          </div>
          {aside != null ? <div className="season-row__aside">{aside}</div> : null}
        </div>
        {overview ? <p className="season-row__overview">{overview}</p> : null}
        {children}
      </div>
    </div>
  );
}

function seasonRowPosterSrc(season, fallbackPoster) {
  if (season?.posterPath) return posterSrcThumb(season.posterPath);
  return fallbackPoster ? posterSrcThumb(fallbackPoster) : null;
}

/**
 * The user's score for one season: same chip picker as the title score, collapsed until tapped so
 * many seasons fit. `onSave` / `onClear` return promises; errors show inline.
 */
function SeasonScoreControl({ value, onSave, onClear, canRate, seasonLabel }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(7);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const hasValue = value != null && Number.isFinite(Number(value));

  function begin() {
    setErr("");
    setDraft(hasValue ? Number(value) : 7);
    setTouched(hasValue);
    setOpen(true);
  }

  async function run(fn) {
    setBusy(true);
    setErr("");
    try {
      await fn();
      setOpen(false);
    } catch (e) {
      setErr(e?.message || "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  if (!canRate) {
    return <div className="season-score season-score--hint">Sign in to rate {seasonLabel}.</div>;
  }

  if (!open) {
    return (
      <div className="season-score">
        {hasValue ? (
          <>
            <span className="season-score__lbl">Your score</span>
            <span className="season-score__val">{formatScore(Number(value))}</span>
            <button type="button" className="season-score__btn" onClick={begin}>
              Change
            </button>
          </>
        ) : (
          <button type="button" className="season-score__btn season-score__btn--rate" onClick={begin}>
            Rate {seasonLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="season-score season-score--open">
      <RatingScoreChips
        variant="season"
        value={draft}
        touched={touched}
        onPick={(v) => {
          setDraft(v);
          setTouched(true);
        }}
      />
      <div className="season-score__actions">
        <button
          type="button"
          className="season-score__btn season-score__btn--save"
          disabled={!touched || busy}
          onClick={() => void run(() => onSave(draft))}
        >
          {busy ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          className="season-score__btn"
          disabled={busy}
          onClick={() => setOpen(false)}
        >
          Cancel
        </button>
        {hasValue ? (
          <button
            type="button"
            className="season-score__btn season-score__btn--clear"
            disabled={busy}
            onClick={() => void run(() => onClear())}
          >
            Clear
          </button>
        ) : null}
      </div>
      {err ? <div className="season-score__err" role="alert">{err}</div> : null}
    </div>
  );
}

/**
 * Title screen: every season (1+) of a show as {@link SeasonRow}s, each with the user's
 * own {@link SeasonScoreControl}. Long-running shows show the latest `initialMax` until expanded.
 */
function TvSeasonRowsList({ seasons, showPoster, seasonScores, canRate, onSave, onClear, initialMax = 0 }) {
  const [expanded, setExpanded] = useState(false);
  const list = Array.isArray(seasons) ? seasons : [];
  const capped = initialMax > 0 && !expanded && list.length > initialMax;
  const shown = capped ? list.slice(list.length - initialMax) : list;
  return (
    <div className="season-rows">
      {capped ? (
        <button type="button" className="season-rows__more" onClick={() => setExpanded(true)}>
          Show all {list.length} seasons
        </button>
      ) : null}
      {shown.map((s) => {
        const label = `Season ${s.seasonNumber}`;
        return (
          <SeasonRow
            key={s.seasonNumber}
            posterSrc={seasonRowPosterSrc(s, showPoster)}
            title={label}
            tmdbVotePct={formatSeasonVotePercent(s.voteAverage)}
            meta={seasonYearEpisodesLine(s)}
            overview={s.overview}
          >
            <SeasonScoreControl
              value={seasonScores?.[s.seasonNumber]}
              canRate={canRate}
              seasonLabel={label}
              onSave={(score) => onSave(s.seasonNumber, score)}
              onClear={() => onClear(s.seasonNumber)}
            />
          </SeasonRow>
        );
      })}
    </div>
  );
}

/** v3.1.0: Map value is `{ avgScore, ratingCount }` (legacy session may still have a bare number for avg only). */
function cinemastroEntryAvg(entry) {
  if (entry == null) return undefined;
  if (typeof entry === "number") return Number.isFinite(entry) ? entry : undefined;
  const a = Number(entry.avgScore);
  return Number.isFinite(a) ? a : undefined;
}

function cinemastroEntryCount(entry) {
  if (entry == null || typeof entry === "number") return undefined;
  const n = Number(entry.ratingCount);
  return Number.isFinite(n) ? n : undefined;
}

/** Discrete fill % for gold underline meter (tiers by community sample size). */
function cinemastroCommunityFillPercent(count) {
  const n = Math.floor(Number(count));
  if (!Number.isFinite(n) || n < 1) return null;
  if (n <= 49) return 0;
  if (n <= 200) return 20;
  if (n <= 500) return 40;
  if (n <= 1500) return 70;
  if (n <= 3500) return 90;
  return 100;
}

function CinemastroVoteMeter({ count, className = "" }) {
  const n = Number(count);
  if (!Number.isFinite(n) || n < 1) return null;
  const pct = cinemastroCommunityFillPercent(n);
  if (pct == null) return null;
  const label = `${formatPublicStat(n)} Cinematch ratings`;
  return (
    <div
      className={`cinemastro-vote-meter${className ? ` ${className}` : ""}`}
      role="img"
      aria-label={label}
      title={label}
    >
      <div className="cinemastro-vote-meter-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * v3.5.1: Poster / Discover / mood badge priority — user rating, then personal prediction, then community.
 * `pillClass` adds source-specific accents (Cinemastro gold, predicted blue).
 */
function stripBadgeDisplay(
  movie,
  userRating,
  predicted,
  cinemastroAvgByKey,
  predictedNeighborCount = 0,
  preferPersonalPredicted = false,
) {
  if (userRating != null && Number.isFinite(Number(userRating))) {
    return {
      text: `★ ${formatScore(userRating)}`,
      title: "Your rating",
      color: "#88cc88",
      pillClass: "",
      cinemastroCount: null,
    };
  }
  if (predicted != null && Number.isFinite(Number(predicted)) && Number(predictedNeighborCount) >= 1) {
    return {
      text: formatScore(predicted),
      title: "Predicted for you",
      color: "#3b82f6",
      pillClass: "strip-badge--predicted",
      cinemastroCount: null,
    };
  }
  if (
    preferPersonalPredicted &&
    predicted != null &&
    Number.isFinite(Number(predicted)) &&
    Number(predictedNeighborCount) < 1
  ) {
    return {
      text: formatScore(predicted),
      title: "Predicted for you (refines as more neighbors overlap)",
      color: "#60a5fa",
      pillClass: "strip-badge--predicted-provisional",
      cinemastroCount: null,
    };
  }
  const key = mediaIdKey(movie);
  const entry = key != null ? cinemastroAvgByKey[key] : undefined;
  const cAvg = cinemastroEntryAvg(entry);
  const cCount = cinemastroEntryCount(entry);
  if (typeof cAvg === "number" && Number.isFinite(cAvg) && (cCount ?? 0) >= 1) {
    return {
      text: formatScore(cAvg),
      title: `Cinemastro rating · ${formatPublicStat(cCount)} ratings`,
      color: "#e8c96a",
      pillClass: "strip-badge--cinemastro",
      cinemastroCount: cCount ?? null,
    };
  }
  const tmdb = movie?.tmdbRating;
  if (tmdb != null && Number.isFinite(Number(tmdb))) {
    return {
      text: formatScore(Number(tmdb)),
      title: "TMDB average",
      color: "#e8c96a",
      pillClass: "",
      cinemastroCount: null,
    };
  }
  return { text: "—", title: "", color: "#e8c96a", pillClass: "", cinemastroCount: null };
}

/** Circle season card only: "S1". Other posters do not say Movie or TV. */
function posterSeasonMark(seasonNumber) {
  const n = Number(seasonNumber);
  if (!Number.isInteger(n) || n < 1) return null;
  return `S${n}`;
}

function PosterInsideMeta({ seasonHint }) {
  const label = posterSeasonMark(seasonHint?.seasonNumber);
  if (!label) return null;
  return <div className="poster-inside-meta">{label}</div>;
}

/** TMDB `original_language` (ISO 639-1) → human-readable for strip meta (e.g. secondary Region). */
function formatOriginalLanguageDisplay(iso639_1) {
  const raw = String(iso639_1 || "")
    .trim()
    .toLowerCase();
  if (raw.length < 2 || raw === "und" || raw === "xx") return "";
  if (typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function") {
    try {
      for (const loc of [undefined, "en"]) {
        const dn = new Intl.DisplayNames(loc, { type: "language" });
        const name = dn.of(raw);
        if (typeof name === "string" && name.length > 0) return name;
      }
    } catch {
      /* ignore */
    }
  }
  return raw;
}

/** Circle All/Top list: year segment for `Title · YYYY` (matches strip year rules). */
function formatCircleListYear(movie, tvMetaByTmdbId) {
  if (!movie) return "—";
  if (movie.type === "tv") {
    const meta = movie.tmdbId != null ? tvMetaByTmdbId?.[movie.tmdbId] : null;
    const y = meta?.latestYear ?? movie.year;
    if (y != null && String(y).trim() !== "") return String(y);
    return "—";
  }
  if (movie.year != null && String(movie.year).trim() !== "") return String(movie.year);
  const rd = movie.releaseDate;
  if (rd && /^\d{4}/.test(String(rd))) return String(rd).slice(0, 4);
  return "—";
}

/** Same 24×24 path for circle (orange) and Cinemastro (gold) in strip + list — `currentColor` from parent. */
const CIRCLE_PILL_STAR_D =
  "M12,17.27L18.18,21l-1.64-7.03L22,9.24l-7.19-0.61L12,2L9.19,8.63L2,9.24l5.46,4.73L5.82,21L12,17.27z";

function CirclePillStarGlyph({ variant = "strip" }) {
  const sz = variant === "list" ? "circle-pill-star-glyph--list" : "circle-pill-star-glyph--strip";
  return (
    <svg
      className={`circle-pill-star-glyph ${sz}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path fill="currentColor" d={CIRCLE_PILL_STAR_D} />
    </svg>
  );
}

function CircleGroupScoreIcon({ variant = "strip" }) {
  return (
    <span className="circle-group-score-icon" aria-hidden="true" title="Circle group score">
      <CirclePillStarGlyph variant={variant} />
    </span>
  );
}

/** Circle titles: "1 of 11 rated". Hidden for solo circles (1 of 1) or when nobody rated. */
function formatCircleRaterOutOf(rated, members) {
  const r = Number(rated);
  const m = Number(members);
  if (!Number.isFinite(r) || r < 1 || !Number.isFinite(m) || m <= 1) return null;
  return `${r} of ${m} rated`;
}

/**
 * Circles — Recent strip: under the title — circle aggregate only (orange ⭐ + score).
 * Community / TMDB on title detail. Omits if no circle average.
 */
function CircleStripRingCineBelowTitle({ groupRating, onWhoPublished, attachedFoot = false }) {
  const hasGr = groupRating != null && Number.isFinite(Number(groupRating));
  if (!hasGr) return null;
  const a11y = `Circle ${formatScore(Number(groupRating))}`;
  const tappable = typeof onWhoPublished === "function";
  const a11yTap = tappable ? `${a11y}. Open who rated in this circle.` : a11y;
  const joined = attachedFoot ? " circle-strip-below-title-scores--joined" : "";
  const inner = (
    <span className="circle-strip-below-title-scores__seg circle-strip-below-title-scores__seg--circle">
      <CircleGroupScoreIcon />
      <span className="circle-strip-below-title-scores__num">{formatScore(Number(groupRating))}</span>
    </span>
  );
  if (tappable) {
    return (
      <button
        type="button"
        className={`circle-strip-below-title-scores circle-strip-below-title-scores--tappable${joined}`}
        title={a11yTap}
        aria-label={a11yTap}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onWhoPublished();
        }}
      >
        {inner}
      </button>
    );
  }
  return (
    <div className={`circle-strip-below-title-scores${joined}`} title={a11y} aria-label={a11y}>
      {inner}
    </div>
  );
}

/** "2 of 7 rated" stuck under the score pill, and the green reviews pill when someone wrote one. */
function CircleScoreFoot({ variant = "strip", rated, members, reviewCount, onWhoRated, onOpenReviews, children }) {
  const raterLabel = formatCircleRaterOutOf(rated, members);
  const n = Number(reviewCount) || 0;
  const joined = variant === "strip" && Boolean(raterLabel);
  if (!children && !raterLabel && n < 1) return null;
  const reviewLabel = n === 1 ? "1 review" : `${n} reviews`;
  return (
    <div className={`circle-score-foot${joined ? " circle-score-foot--joined" : ""}${variant === "list" ? " circle-score-foot--list" : ""}`}>
      {children}
      {raterLabel ? (
        <button
          type="button"
          className="circle-rater-wash"
          aria-label={`${raterLabel}. Rated by.`}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onWhoRated?.();
          }}
        >
          {raterLabel}
        </button>
      ) : null}
      {n > 0 ? (
        <button
          type="button"
          className="circle-review-pill"
          aria-label={reviewLabel}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onOpenReviews?.();
          }}
        >
          {reviewLabel}
        </button>
      ) : null}
    </div>
  );
}

function ReviewNoteIcon() {
  return (
    <svg className="review-note-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M6 2h9l5 5v15a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm8 1.5V8h4.5L14 3.5zM8 12h8v1.5H8V12zm0 4h8v1.5H8V16z"
      />
    </svg>
  );
}

/** Gold note just before a circle score. Opens that person's words. */
function ReviewNoteButton({ name, body, onOpen }) {
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return null;
  return (
    <button
      type="button"
      className="review-note-btn"
      aria-label={`Review by ${name}`}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onOpen?.({ name, body: text });
      }}
    >
      <ReviewNoteIcon />
    </button>
  );
}

function ReviewAgreement() {
  return (
    <div className="review-agreement">
      <p>{REVIEW_AGREEMENT_LINE_1}</p>
      <p>{REVIEW_AGREEMENT_LINE_2}</p>
    </div>
  );
}

/** Circle All/Top list row: orange ⭐+Circle · “You” (community on title detail). */
function CircleAllTopRatingsLine({ row, onWhoPublished }) {
  const gr = row.group_rating;
  const vs = row.viewer_score;
  const hasCircle = gr != null && Number.isFinite(Number(gr));
  const hasYou = vs != null && Number.isFinite(Number(vs));
  const canWhoPub = hasCircle && typeof onWhoPublished === "function";
  const circleA11y = hasCircle ? `Circle ${formatScore(Number(gr))}` : null;

  if (!hasCircle && !hasYou) {
    return <div className="circle-rated-list-ratings circle-rated-list-ratings--empty">—</div>;
  }

  const youBlock = hasYou ? (
    <span className="circle-list-rating circle-list-rating--you">
      <span className="circle-list-rating__lbl">You</span>
      <span className="circle-list-rating__num">{formatScore(Number(vs))}</span>
    </span>
  ) : null;

  if (canWhoPub) {
    const a11yBtn = `Rated by. ${circleA11y}`;
    return (
      <div className="circle-rated-list-ratings">
        <button
          type="button"
          className="circle-who-published-hit"
          aria-label={a11yBtn}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onWhoPublished();
          }}
        >
          <span className="circle-list-rating circle-list-rating--circle" aria-hidden={true}>
            <CircleGroupScoreIcon variant="list" />
            <span className="circle-list-rating__num">{formatScore(Number(gr))}</span>
          </span>
        </button>
        {hasYou && hasCircle ? (
          <span className="circle-rated-list-ratings-sep" aria-hidden="true">
            ·
          </span>
        ) : null}
        {youBlock}
      </div>
    );
  }

  const nodes = [];
  if (hasCircle) {
    nodes.push(
      <span
        key="c"
        className="circle-list-rating circle-list-rating--circle"
        aria-label={`Circle score ${formatScore(Number(gr))}`}
      >
        <CircleGroupScoreIcon variant="list" />
        <span className="circle-list-rating__num">{formatScore(Number(gr))}</span>
      </span>,
    );
  }
  if (hasYou) {
    nodes.push(
      <span key="y" className="circle-list-rating circle-list-rating--you">
        <span className="circle-list-rating__lbl">You</span>
        <span className="circle-list-rating__num">{formatScore(Number(vs))}</span>
      </span>,
    );
  }
  if (nodes.length === 0) {
    return <div className="circle-rated-list-ratings circle-rated-list-ratings--empty">—</div>;
  }
  const out = [];
  for (let i = 0; i < nodes.length; i += 1) {
    if (i > 0) {
      out.push(
        <span key={`sep-${i}`} className="circle-rated-list-ratings-sep" aria-hidden="true">
          ·
        </span>,
      );
    }
    out.push(nodes[i]);
  }
  return <div className="circle-rated-list-ratings">{out}</div>;
}

function pickMoodMix(results, movieTarget = 7, tvTarget = 3) {
  const list = Array.isArray(results) ? results : [];
  if (list.length === 0) return [];
  const movies = list.filter((r) => r?.movie?.type === "movie");
  const tv = list.filter((r) => r?.movie?.type === "tv");
  const picked = [...movies.slice(0, movieTarget), ...tv.slice(0, tvTarget)];
  const used = new Set(picked.map((r) => r?.movie?.id).filter(Boolean));
  const totalTarget = movieTarget + tvTarget;
  if (picked.length >= totalTarget) return picked.slice(0, totalTarget);
  for (const rec of list) {
    const id = rec?.movie?.id;
    if (!id || used.has(id)) continue;
    picked.push(rec);
    used.add(id);
    if (picked.length >= totalTarget) break;
  }
  return picked;
}

/** Site-wide counts (not the signed-in user). Fetched via public RPC. */
function PublicSiteStats({ community, ratings }) {
  if (community === undefined && ratings === undefined) return null;
  return (
    <div className="public-site-stats" aria-label="Cinemastro community stats">
      <div className="public-site-stats-row">
        <span className="public-site-stats-val">{formatPublicStat(community)}</span>
        <span className="public-site-stats-lbl">community</span>
      </div>
      <div className="public-site-stats-row">
        <span className="public-site-stats-val">{formatPublicStat(ratings)}</span>
        <span className="public-site-stats-lbl">ratings</span>
      </div>
    </div>
  );
}

function TopbarBrandCluster({ onPress, community, ratings }) {
  return (
    <div className="topbar-brand-cluster">
      <AppBrand onPress={onPress} />
      <PublicSiteStats community={community} ratings={ratings} />
    </div>
  );
}

function LegalLazyFallback() {
  return (
    <div className="loading" style={{ height: "100%", minHeight: "100dvh" }}>
      <div className="loading-ring" />
      <div className="loading-sub" style={{ marginTop: 12 }}>Loading…</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
export default function App() {
  const [screen, setScreen] = useState("splash");
  const [navTab, setNavTab] = useState("home");
  const [user, setUser] = useState(null);
  /** True once auth reports no session, so the marketing page is not painted for a signed-in member. */
  const [publicLandingReady, setPublicLandingReady] = useState(false);
  const [authMode, setAuthMode] = useState("signup");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  /** Signup only. Compared locally to `authPassword` before `signUp`; sign-in stays one field. */
  const [authPasswordConfirm, setAuthPasswordConfirm] = useState("");
  const [authName, setAuthName] = useState("");
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  /** Emailed code (`{{ .Token }}`) for `confirm-signup` / `reset-code` auth modes; never logged. */
  const [authOtp, setAuthOtp] = useState("");
  /** Email the code was sent to (fixed while entering the code). */
  const [authOtpEmail, setAuthOtpEmail] = useState("");
  /** True while `reset-code` runs verifyOtp + updateUser, so PASSWORD_RECOVERY does not swap to the link-style reset screen mid-submit. */
  const otpRecoveryInFlightRef = useRef(false);
  /** Auth password field: show/hide plaintext (eye toggle). */
  const [authPasswordVisible, setAuthPasswordVisible] = useState(false);
  /** Signup confirm-password field: its own show/hide, reset with the password eye on mode change. */
  const [authPasswordConfirmVisible, setAuthPasswordConfirmVisible] = useState(false);
  const [catalogue, setCatalogue] = useState([]);
  /** After first bootstrap attempt finishes or safety timeout — avoids infinite "Loading Cinemastro…" when TMDB hangs. */
  const [catalogueBootstrapDone, setCatalogueBootstrapDone] = useState(false);
  /** Other title lists wait until the opening page has finished its own fetch. */
  const [homeFeedReady, setHomeFeedReady] = useState(false);
  /** New this week has drawn. On a weekend this is required before the other lists start. */
  const [ntwSettled, setNtwSettled] = useState(false);
  /** Every saved score is in memory. Your Picks waits for this so a rated title is not recommended. */
  const [ratingsHistoryReady, setRatingsHistoryReady] = useState(false);
  const onboardingRouteRef = useRef(null);
  const ratingRowsRef = useRef([]);
  const seasonRowsRef = useRef([]);
  const ratingsSnapshotRef = useRef({ ratings: {}, show: {}, seasons: {} });
  const ratingsBackfillFromRef = useRef({ ratingsFrom: null, seasonsFrom: null, reviewsFrom: null });
  const releaseHomeFeed = useCallback(() => setNtwSettled(true), []);
  const [catalogueRetryBusy, setCatalogueRetryBusy] = useState(false);
  /** True after the first `getSession()` returns, so an empty auth event cannot flash the signed-out page. */
  const startupSessionSettledRef = useRef(false);
  /** Startup cover stops turning after {@link STARTUP_COVER_MAX_MS}. */
  const [startupStalled, setStartupStalled] = useState(false);
  const [matchData, setMatchData] = useState(null);
  /** True while a `match` invoke is in flight (after debounce). Avoids “rate more” empty state during load. */
  const [matchLoading, setMatchLoading] = useState(false);
  const [obStep, setObStep] = useState(0);
  const [sliderVal, setSliderVal] = useState(7);
  const [sliderTouched, setSliderTouched] = useState(false);
  /** One score per title (TV: mean of season scores when any, else whole-show score) — match, badges, "You rated". */
  const [userRatings, setUserRatings] = useState({});
  /** Whole-title scores the user set (movies + whole-show TV). Excludes season-only anchor rows. */
  const [userShowRatings, setUserShowRatings] = useState({});
  /** `{ "tv-<id>": { [seasonNumber]: score } }` from `season_ratings`. */
  const [userSeasonRatings, setUserSeasonRatings] = useState({});
  /** Whole-title review text, keyed by movie id. Empty when there is no review. */
  const [userTitleReviews, setUserTitleReviews] = useState({});
  /** `{ "tv-<id>": { [seasonNumber]: text } }` from `rating_reviews`. */
  const [userSeasonReviews, setUserSeasonReviews] = useState({});
  const reviewRowsRef = useRef([]);
  const reviewSnapshotRef = useRef({ titles: {}, seasons: {} });
  const [circleReviewCounts, setCircleReviewCounts] = useState({});
  const [circleReviewReloadKey, setCircleReviewReloadKey] = useState(0);
  const [circleReviewsModal, setCircleReviewsModal] = useState(null);
  const [reviewNote, setReviewNote] = useState(null);
  const userShowRatingsRef = useRef({});
  const userSeasonRatingsRef = useRef({});
  useEffect(() => {
    userShowRatingsRef.current = userShowRatings;
  }, [userShowRatings]);
  useEffect(() => {
    userSeasonRatingsRef.current = userSeasonRatings;
  }, [userSeasonRatings]);
  /** TMDB seasons (1+) per TV tmdb id — title screen, Streaming current-season posters, rated list, circle "Rated by". */
  const [tvSeasonsByTmdbId, setTvSeasonsByTmdbId] = useState({});
  const tvSeasonsByTmdbIdRef = useRef({});
  const tvSeasonsInflightRef = useRef(new Set());

  function rememberTvSeasons(tmdbId, rawDetail) {
    const id = Number(tmdbId);
    if (!Number.isFinite(id)) return;
    const seasons = tvSeasonsFromTmdbDetail(rawDetail);
    tvSeasonsByTmdbIdRef.current = { ...tvSeasonsByTmdbIdRef.current, [id]: seasons };
    setTvSeasonsByTmdbId((prev) => ({ ...prev, [id]: seasons }));
  }

  /** Fetch TMDB `/tv/{id}` for shows whose seasons are not cached yet (30 per batch). */
  const ensureTvSeasons = useCallback(async (ids) => {
    const need = [...new Set((ids || []).map(Number).filter(Number.isFinite))].filter(
      (id) => !(id in tvSeasonsByTmdbIdRef.current) && !tvSeasonsInflightRef.current.has(id),
    );
    if (need.length === 0) return;
    for (const id of need) tvSeasonsInflightRef.current.add(id);
    try {
      for (let i = 0; i < need.length; i += 30) {
        const chunk = need.slice(i, i + 30);
        const details = await fetchTvDetailsById(chunk);
        const patch = {};
        for (const id of chunk) {
          const d = details.get(id);
          if (d && !isTmdbApiErrorPayload(d)) patch[id] = tvSeasonsFromTmdbDetail(d);
        }
        if (Object.keys(patch).length > 0) {
          tvSeasonsByTmdbIdRef.current = { ...tvSeasonsByTmdbIdRef.current, ...patch };
          setTvSeasonsByTmdbId((prev) => ({ ...prev, ...patch }));
        }
      }
    } finally {
      for (const id of need) tvSeasonsInflightRef.current.delete(id);
    }
  }, []);

  const [watchlist, setWatchlist] = useState([]);
  /** Open ⋯ menu row id on Watchlist screen (single flyout). */
  const [watchlistRowMenuId, setWatchlistRowMenuId] = useState(null);
  const [selectedToWatch, setSelectedToWatch] = useState({});
  const [selectedMovie, setSelected] = useState(null);
  const [detailRating, setDetailRating] = useState(7);
  const [detailTouched, setDetailTouched] = useState(false);
  const [detailEditRating, setDetailEditRating] = useState(false);
  /** Unrated title: the Rating / Review tabs are open. + Watchlist does nothing until they close. */
  const [detailRateOpen, setDetailRateOpen] = useState(false);
  const [detailRateTab, setDetailRateTab] = useState("rating");
  const [detailReviewDraft, setDetailReviewDraft] = useState("");
  const [detailReviewErr, setDetailReviewErr] = useState("");
  const [detailReviewBusy, setDetailReviewBusy] = useState(false);
  /** Title detail: "Clear rating" second step — confirm remove from all circles + delete rating. */
  const [detailClearRatingConfirm, setDetailClearRatingConfirm] = useState(false);
  const [detailClearRatingBusy, setDetailClearRatingBusy] = useState(false);
  const [detailClearRatingErr, setDetailClearRatingErr] = useState("");
  /** `openDetail` snapshot: **circle** vs **discover** vs **other** — gates **Rate this** / **Rate more** (6.1.0). */
  const [detailRateEntry, setDetailRateEntry] = useState(null);
  const [rateMoreMovies, setRateMoreMovies] = useState([]);
  const [rateMoreContextMovieId, setRateMoreContextMovieId] = useState(null);
  const [rateSimilarLoading, setRateSimilarLoading] = useState(false);
  const [rateSimilarError, setRateSimilarError] = useState("");
  const [ratedSearchQuery, setRatedSearchQuery] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [appliedSearchQuery, setAppliedSearchQuery] = useState("");
  const discoverSearchInputRef = useRef(null);
  const [activeFilter, setActiveFilter] = useState("All");
  const [searchResults, setSearchResults] = useState([]);
  const [searchSuggest, setSearchSuggest] = useState([]);
  const suggestSeqRef = useRef(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [moodStep, setMoodStep] = useState(0);
  const [moodSelections, setMoodSelections] = useState({ region: [], indian_lang: [], genre: [], vibe: [], feel: [] });
  /** Genre card tab: "genre" | "feels" — Feels only offered when Hollywood is in the region picks. */
  const [moodGenreTab, setMoodGenreTab] = useState("genre");
  const [moodResults, setMoodResults] = useState([]);
  const [topPickOffset, setTopPickOffset] = useState(0);
  /** Your Picks: visible count = min(pool, 20, step × YOUR_PICKS_BATCH_SIZE). */
  const [yourPicksBatchStep, setYourPicksBatchStep] = useState(1);
  /** `predict_cached` over popular unrated catalogue rows (neighbor-backed preds merged into For you). */
  const [yourPicksCatalogPredictions, setYourPicksCatalogPredictions] = useState({});
  const [inTheaters, setInTheaters] = useState([]);
  /** Latest in-theaters fetch. A slower US bootstrap must not overwrite India. */
  const inTheatersFetchGenRef = useRef(0);
  /** Merged `now ∪ popular` for match / catalogue (deduped). */
  const [streamingMovies, setStreamingMovies] = useState([]);
  const [streamingTV, setStreamingTV] = useState([]);
  const [streamingMoviesNow, setStreamingMoviesNow] = useState([]);
  const [streamingMoviesPopular, setStreamingMoviesPopular] = useState([]);
  const [streamingTVNow, setStreamingTVNow] = useState([]);
  const [streamingTVPopular, setStreamingTVPopular] = useState([]);
  /** Two-phase streaming fetch: movies (now+popular) first, then TV. */
  const [streamingMoviesReady, setStreamingMoviesReady] = useState(false);
  const [streamingTvReady, setStreamingTvReady] = useState(false);
  const [whatsHot, setWhatsHot] = useState([]);
  const [_whatsHotReady, setWhatsHotReady] = useState(false);
  const [pulseTrending, setPulseTrending] = useState([]);
  const [pulsePopular, setPulsePopular] = useState([]);
  const [pulseCatalogReady, setPulseCatalogReady] = useState(false);
  /** Region of the rows in `pulseTrending` / `pulsePopular` (`"IN"` = India pool, ordered at read time). */
  const [pulseCatalogRegion, setPulseCatalogRegion] = useState("US");
  /** `YYYY-MM-DD:REGION` (UTC day) of the last successful Pulse load — same-day revisits skip fetch + skeleton. */
  const pulseLoadedKeyRef = useRef(null);
  /** In Theaters page second strip: weekly trending + same theatrical gates as Now ({@link fetchInTheaters}). */
  const [inTheatersPopularRanked, setInTheatersPopularRanked] = useState([]);
  const [streamingTab, setStreamingTab] = useState("tv"); // "movie" | "tv"
  /** Streaming page only — optional one service; refill via discover (not profile). */
  const [streamingPageProviderId, setStreamingPageProviderId] = useState(null);
  /** TMDB genre ids from {@link STREAMING_PAGE_HIDABLE_GENRE_IDS} the user chose to **include** (show); default [] = hide all four. */
  const [streamingPageIncludedHidableGenreIds, setStreamingPageIncludedHidableGenreIds] = useState([]);
  const toggleStreamingPageIncludedGenre = useCallback((genreId) => {
    setStreamingPageIncludedHidableGenreIds((prev) => {
      if (prev.includes(genreId)) return prev.filter((x) => x !== genreId);
      return [...prev, genreId].sort((a, b) => a - b);
    });
  }, []);
  const [streamingPageRefillLoading, setStreamingPageRefillLoading] = useState(false);
  const [streamingPageRefillMoviesNow, setStreamingPageRefillMoviesNow] = useState([]);
  const [streamingPageRefillMoviesPopular, setStreamingPageRefillMoviesPopular] = useState([]);
  const [streamingPageRefillTvNow, setStreamingPageRefillTvNow] = useState([]);
  const [streamingPageRefillTvPopular, setStreamingPageRefillTvPopular] = useState([]);
  const [streamingPageNowDisplayLen, setStreamingPageNowDisplayLen] = useState(0);
  const [streamingPagePopularDisplayLen, setStreamingPagePopularDisplayLen] = useState(0);
  const [selectedStreamingProviderIds, setSelectedStreamingProviderIds] = useState([]);
  const [showAvatarMenu, setShowAvatarMenu] = useState(false);
  // v5.0.0: Circles page state (Phase A — no Edge functions, direct supabase client calls).
  const [circlesList, setCirclesList] = useState([]);
  const [circlesLoading, setCirclesLoading] = useState(false);
  const [circlesError, setCirclesError] = useState("");
  const [circlesLoaded, setCirclesLoaded] = useState(false);
  /** Drops stale `reloadMyCircles` responses when a newer fetch started (nonce). */
  const reloadCirclesFetchNonceRef = useRef(0);
  const [showCreateCircleSheet, setShowCreateCircleSheet] = useState(false);
  const [createCircleName, setCreateCircleName] = useState("");
  const [createCircleDescription, setCreateCircleDescription] = useState("");
  const [createCircleVibe, setCreateCircleVibe] = useState("Mixed Bag");
  const [createCircleSubmitting, setCreateCircleSubmitting] = useState(false);
  const [createCircleError, setCreateCircleError] = useState("");
  const [showEditCircleSheet, setShowEditCircleSheet] = useState(false);
  const [editCircleId, setEditCircleId] = useState(null);
  const [editCircleName, setEditCircleName] = useState("");
  const [editCircleDescription, setEditCircleDescription] = useState("");
  const [editCircleVibe, setEditCircleVibe] = useState("Mixed Bag");
  const [editCircleSubmitting, setEditCircleSubmitting] = useState(false);
  const [editCircleError, setEditCircleError] = useState("");
  const [selectedCircleId, setSelectedCircleId] = useState(null);
  const [circleDetailData, setCircleDetailData] = useState(null);
  const [circleDetailLoading, setCircleDetailLoading] = useState(false);
  const [circleDetailError, setCircleDetailError] = useState("");
  /** Phase C: `get-circle-rated-titles` payload + TMDB rows not yet in `movieLookupById`. */
  const [circleStripPayload, setCircleStripPayload] = useState(null);
  const [circleStripLoading, setCircleStripLoading] = useState(false);
  const [circleStripLoadingMore, setCircleStripLoadingMore] = useState(false);
  const [circleStripError, setCircleStripError] = useState("");
  /** Recent strip: more content exists to the left of current scroll (center-on-land). */
  const [circleRecentLeftScrollHint, setCircleRecentLeftScrollHint] = useState(false);
  /** Phone Recent: index into newest-first titles. 0 is the latest title. */
  const [circleRecentPhoneIndex, setCircleRecentPhoneIndex] = useState(0);
  const circleRecentPhoneStageRef = useRef(null);
  const circleRecentPhoneSlideRef = useRef({
    pointerId: null,
    startX: 0,
    startY: 0,
    dx: 0,
    dragging: false,
    axis: null,
    animating: false,
    suppressClick: false,
  });
  const [circleStripExtraMovies, setCircleStripExtraMovies] = useState(() => new Map());
  /** Bumps when {@link mergeCircleTmdbHydrateCache} runs so hydrate-id useMemo skips session-cached TMDB ids. */
  const [circleTmdbHydrateTick, setCircleTmdbHydrateTick] = useState(0);
  /** Circle detail rated block: recent (horizontal strip) | all | top (grids). */
  const [circleRatingsView, setCircleRatingsView] = useState("recent");
  const [circleGridAllPayload, setCircleGridAllPayload] = useState(null);
  const [circleGridAllLoading, setCircleGridAllLoading] = useState(false);
  const [circleGridAllLoadingMore, setCircleGridAllLoadingMore] = useState(false);
  const [circleGridAllError, setCircleGridAllError] = useState("");
  const [circleGridTopPayload, setCircleGridTopPayload] = useState(null);
  const [circleGridTopLoading, setCircleGridTopLoading] = useState(false);
  const [circleGridTopLoadingMore, setCircleGridTopLoadingMore] = useState(false);
  const [circleGridTopError, setCircleGridTopError] = useState("");
  const [leaveCircleBusy, setLeaveCircleBusy] = useState(false);
  const [leaveCircleError, setLeaveCircleError] = useState("");
  const [leaveConfirmCircle, setLeaveConfirmCircle] = useState(null);
  /** After first-time rating: pick circles to publish. Manage: edit publish set. */
  const [publishRatingModal, setPublishRatingModal] = useState(null);
  /** First-time rating from title detail while user has zero active circles — capped nudge (see constants above). */
  const [noCirclesAfterDetailRatingModal, setNoCirclesAfterDetailRatingModal] = useState(null);
  /** Circles tab: modal suggesting create circle (cooldown via {@link ZERO_CIRCLES_HOME_MODAL_LAST_AT_MS_KEY}). */
  const [zeroCirclesHomeNudgeModalOpen, setZeroCirclesHomeNudgeModalOpen] = useState(false);
  /** Circles list banner: session dismiss + “never” from localStorage (synced on login / reset). */
  const [zeroCirclesBannerNever, setZeroCirclesBannerNever] = useState(false);
  const [zeroCirclesBannerSessionDismissed, setZeroCirclesBannerSessionDismissed] = useState(false);
  const [publishModalBusy, setPublishModalBusy] = useState(false);
  const [publishModalError, setPublishModalError] = useState("");
  const [publishModalSelection, setPublishModalSelection] = useState(() => new Set());
  const [circleRatedRefreshKey, setCircleRatedRefreshKey] = useState(0);
  /** When this differs from {@link circleRatedRefreshKey}, strip effect invalidates recent-strip SWR cache. */
  const circleStripRefreshKeySweepRef = useRef(circleRatedRefreshKey);
  /** Per circle: others' unpublishes since last mark_circle_last_seen; powers list card badge (5.6.33). */
  const [circleUnseenById, setCircleUnseenById] = useState(() => ({}));
  const circleDetailActivityWatermarkRef = useRef(null);
  const checkRemoteCircleNewActivityRef = useRef(null);
  const [circleDetailShowNewActivityBar, setCircleDetailShowNewActivityBar] = useState(false);
  /** Recent strip: which row key has the ⋯ / long-press menu open. */
  const [circleRecentStripMenuRowKey, setCircleRecentStripMenuRowKey] = useState(null);
  const circleRecentStripLongPressTimerRef = useRef(null);
  const circleRecentStripLongPressStartRef = useRef({ x: 0, y: 0 });
  const circleRecentStripSuppressClickRef = useRef(false);
  const [circleStripUnpublishBusy, setCircleStripUnpublishBusy] = useState(false);
  const [showCircleInfoSheet, setShowCircleInfoSheet] = useState(false);
  /** Rated-by modal (3b): null | { status, displayTitle?, rows?, message? } */
  const [whoPublishedModal, setWhoPublishedModal] = useState(null);
  /** Pending in-app invites (moderators) for Circle info — refetched when sheet opens. */
  const [circleInfoPendingInvites, setCircleInfoPendingInvites] = useState([]);
  const [circleInfoPendingInvitesLoading, setCircleInfoPendingInvitesLoading] = useState(false);

  /** `user_id` → display name for Circle info sheet (`get_circle_member_names` RPC + profiles fallback). */
  const [circleInfoNamesById, setCircleInfoNamesById] = useState({});
  // v5.1.0: Circles Phase B — invites.
  const [pendingInvites, setPendingInvites] = useState([]);
  const [pendingInvitesLoaded, setPendingInvitesLoaded] = useState(false);
  const [pendingInvitesLoading, setPendingInvitesLoading] = useState(false);
  const [pendingInvitesError, setPendingInvitesError] = useState("");
  const firstPendingInviteRowRef = useRef(null);
  const capPendingInvitesHintRef = useRef(null);
  /** Map<inviteId, "accepting" | "declining">. Per-invite, so multiple rows can animate. */
  const [inviteActionBusy, setInviteActionBusy] = useState({});
  const [inviteActionError, setInviteActionError] = useState("");
  const [showInviteSheet, setShowInviteSheet] = useState(false);
  const [inviteShareUrl, setInviteShareUrl] = useState("");
  const [inviteLinkBusy, setInviteLinkBusy] = useState(false);
  const [inviteSheetError, setInviteSheetError] = useState("");
  const inviteLinkReqRef = useRef(0);
  /** `profiles.name` from `loadUserData` (see `inviterDisplayNameForShare` for link invites). */
  const [profileName, setProfileName] = useState("");
  const [inviteToast, setInviteToast] = useState(null);
  /** `/join/:token` flow — token from URL or {@link PENDING_CIRCLE_INVITE_TOKEN_KEY} after auth. */
  const [circleJoinModel, setCircleJoinModel] = useState({
    token: "",
    previewLoading: false,
    preview: null,
    previewError: "",
    claimInviteId: null,
    claimError: "",
    alreadyMember: null,
    busy: null,
  });
  const circleJoinClaimAttemptedRef = useRef(null);
  /** Bumps on claim-effect cleanup so stale async work after `await` does not apply (StrictMode remount + deps). */
  const circleJoinClaimGenRef = useRef(0);
  /** Where auth “← Back” returns: splash vs circle-join. */
  const authResumeScreenRef = useRef("splash");
  const [profileSettingsError, setProfileSettingsError] = useState("");
  /** Profile text size. Small is today’s size. Device only; does not follow the phone setting. */
  const [textSize, setTextSize] = useState(() => readTextSize());
  /** Profile screen — display name input; synced when opening Profile or when `profileName` loads. */
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [profileNameSaveBusy, setProfileNameSaveBusy] = useState(false);
  /** Profile → Settings: bottom sheet to edit display name (collapsed row when closed). */
  const [showProfileDisplayNameEditor, setShowProfileDisplayNameEditor] = useState(false);
  const [profileDisplayNameFormError, setProfileDisplayNameFormError] = useState("");
  const [showDeleteAccountSheet, setShowDeleteAccountSheet] = useState(false);
  const [deleteAccountConfirmText, setDeleteAccountConfirmText] = useState("");
  const [deleteAccountBusy, setDeleteAccountBusy] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState("");
  /** TMDB genre ids to include (Settings). Empty = all genres. Logged-out users ignore. */
  const [showGenreIds, setShowGenreIds] = useState([]);
  /** Region buckets to include (Settings). Empty = all regions. Logged-out users ignore. */
  const [showRegionKeys, setShowRegionKeys] = useState([]);
  /**
   * V1.3.0: Optional single secondary market for the home “Region” strip (below Streaming).
   * Persisted in `profiles.secondary_region_key`. Hollywood / US stays primary for main strips.
   */
  const [secondaryRegionKey, setSecondaryRegionKey] = useState(null);
  /** Catalog country: US, CA, or IN. Default US until the profile row loads. */
  const [availabilityRegion, setAvailabilityRegion] = useState("US");
  /** India has no secondary region (nav, page, Profile). The saved `secondaryRegionKey` stays for US / Canada. */
  const activeSecondaryRegionKey = availabilityRegion === "IN" ? null : secondaryRegionKey;
  /** Indian language codes to show first. Empty = all Indian languages together. */
  const [showLanguageFirst, setShowLanguageFirst] = useState([]);
  /** V1.3.2: Secondary market — split pools (tabs); union goes to catalogue via {@link dedupeMediaRowsById}. */
  const [secondaryTheaterRows, setSecondaryTheaterRows] = useState([]);
  const [secondaryStreamingMovieRows, setSecondaryStreamingMovieRows] = useState([]);
  const [secondaryStreamingTvRows, setSecondaryStreamingTvRows] = useState([]);
  /** V1.3.2: “In theaters” | “Streaming” on the Region block (below primary Streaming). */
  const [secondaryBlockSegment, setSecondaryBlockSegment] = useState(SECONDARY_BLOCK_THEATERS);
  /** V1.3.2: Under Streaming: “Movies” | “Series” (same pattern as primary Streaming strip). */
  const [secondaryBlockStreamingTab, setSecondaryBlockStreamingTab] = useState("tv");
  /** Secondary Region screen, Streaming only — optional one service; discover refill for that market’s `watch_region` (not profile). */
  const [secondaryRegionStreamingProviderId, setSecondaryRegionStreamingProviderId] = useState(null);
  const [secondaryRegionRefillLoading, setSecondaryRegionRefillLoading] = useState(false);
  const [secondaryRegionRefillMovies, setSecondaryRegionRefillMovies] = useState([]);
  const [secondaryRegionRefillTv, setSecondaryRegionRefillTv] = useState([]);
  const [secondaryRegionRefillDisplayLen, setSecondaryRegionRefillDisplayLen] = useState(0);
  /** Secondary Region → Streaming, **All services** only: staggered visible count (see `SECONDARY_REGION_STREAM_REVEAL_*`). */
  const [secondaryRegionAllServicesStreamDisplayLen, setSecondaryRegionAllServicesStreamDisplayLen] = useState(0);
  const [secondaryStripReady, setSecondaryStripReady] = useState(true);
  /** Public marketing counts (RPC). Undefined until first successful fetch. */
  const [siteStats, setSiteStats] = useState(null);
  /** One-time post-onboarding carousel (Circles + Secondary region). */
  const [postOnboardingHelpOpen, setPostOnboardingHelpOpen] = useState(false);
  const [postOnboardingHelpStep, setPostOnboardingHelpStep] = useState(1);
  /** Read inside deferred zero-circles modal timer so we don’t stack under post-onboarding help. */
  const postOnboardingHelpOpenRef = useRef(false);
  /** v3.1.0: `movie-${tmdbId}` → `{ avgScore, ratingCount }` from `get_cinemastro_title_avgs` (badges prefer over TMDB). */
  const [cinemastroAvgByKey, setCinemastroAvgByKey] = useState({});
  /** Latest title keys for Cinemastro batch RPC (read when debounced fetch runs, not when effect first fires). */
  const cinemastroFetchKeysRef = useRef([]);

  /** When set, opening title detail from Discover returns to `circle-detail` after rating/back (see `openDetail`). */
  const rateTitleReturnCircleIdRef = useRef(null);
  const ratingSaveFollowUpRef = useRef("none");
  /** Recent strip: horizontal scroller, newest title ref (for “center on land”), add CTA when empty, skip re-center after “load more”. */
  const circleRecentStripRef = useRef(null);
  const circleRecentNewestRef = useRef(null);
  const circleRecentAddCtaRef = useRef(null);
  /** After “Earlier” loads more titles (prepended on the left when reversed), restore horizontal scroll via width delta. */
  const circleRecentEarlierScrollPreserveRef = useRef(null);
  /** If “Earlier” fetch fails, skip one re-center (preserve ref cleared; payload unchanged). */
  const circleRecentEarlierSkipCenterOnceRef = useRef(false);
  /** Browser Back should return to the in-app screen that opened detail, not leave the site (SPA history). */
  const detailReturnScreenRef = useRef(null);
  const detailHistoryPushedRef = useRef(false);
  const legalReturnScreenRef = useRef(null);
  const legalHistoryPushedRef = useRef(false);
  /** Prevents flashing the Circles tour repeatedly across effect re-runs in the same session. */
  const offeredPostOnboardingHelpRef = useRef(false);
  /** True after we applied `?detail=` from the address bar (no extra pushState). */
  const deepLinkDetailAppliedRef = useRef(false);
  const deepLinkLegalAppliedRef = useRef(false);
  const screenRef = useRef(screen);
  /** Deferred single-user neighbor recompute after rating writes. */
  const computeNeighborsTimerRef = useRef(null);
  const computeNeighborsPendingRef = useRef(false);
  const computeNeighborsInFlightRef = useRef(false);
  const attemptedRatedHydrationRef = useRef(new Set());
  const worthProviderCacheRef = useRef(new Map());
  /** Deduplicate main Streaming page stagger for **Now** and **Popular** rows (all services). */
  const streamingPageNowRevealSigRef = useRef("");
  const streamingPagePopularRevealSigRef = useRef("");
  /**
   * Per-service stagger keys on the exact rows array revealed. A provider/tab/count string collided when the
   * previous service's rows (same count) were still in state during the switch commit → new rows never revealed.
   */
  const streamingPageProviderNowRevealRowsRef = useRef(null);
  const streamingPageProviderPopularRevealRowsRef = useRef(null);
  /** Only the latest per-service selection may write refill strips. */
  const streamingPageRefillGenRef = useRef(0);
  const secondaryRegionRefillRevealSigRef = useRef("");
  const tvStripMetaCacheRef = useRef(new Map());
  const [tvStripMetaByTmdbId, setTvStripMetaByTmdbId] = useState({});
  useEffect(() => {
    setAuthPasswordVisible(false);
    setAuthPasswordConfirmVisible(false);
  }, [authMode]);
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    if (screen !== "discover" && !selectedMovie) {
      rateTitleReturnCircleIdRef.current = null;
    }
  }, [screen, selectedMovie]);

  function shouldDeferComputeNeighbors() {
    const s = screenRef.current;
    return s === "onboarding" || s === "rate-more" || s === "loading-recs";
  }

  async function runComputeNeighborsNow() {
    if (!user || computeNeighborsInFlightRef.current) return;
    computeNeighborsPendingRef.current = false;
    computeNeighborsInFlightRef.current = true;
    try {
      const { data, error } = await supabase.functions.invoke("compute-neighbors", {
        body: { userId: user.id },
      });
      if (error) console.warn("compute-neighbors invoke failed:", error.message);
      else if (data && data.ok === false) {
        const bad = Array.isArray(data.results) ? data.results.filter((r) => !r.ok) : [];
        console.warn(
          "compute-neighbors finished with failures (user_neighbors may be empty until this succeeds):",
          bad.length ? bad : data,
        );
      } else if (data?.ok === true && Array.isArray(data.results)) {
        const mine = data.results.find((r) => r.userId === user.id);
        if (mine?.ok === true && mine.stored === 0) {
          console.warn(
            "compute-neighbors stored 0 neighbors for this user (check Edge logs / overlap). candidates:",
            mine.candidates,
          );
        }
      }
    } catch (e) {
      console.warn("compute-neighbors invoke failed:", e);
    } finally {
      computeNeighborsInFlightRef.current = false;
      if (computeNeighborsPendingRef.current && !shouldDeferComputeNeighbors()) {
        void runComputeNeighborsNow();
      }
    }
  }

  /** Debounce ratings outside onboarding; defer entirely while onboarding/rate-more is active. */
  function scheduleComputeNeighborsRebuild() {
    if (!user) return;
    computeNeighborsPendingRef.current = true;
    if (shouldDeferComputeNeighbors()) return;
    if (computeNeighborsTimerRef.current) clearTimeout(computeNeighborsTimerRef.current);
    computeNeighborsTimerRef.current = setTimeout(() => {
      computeNeighborsTimerRef.current = null;
      if (computeNeighborsPendingRef.current) void runComputeNeighborsNow();
    }, 8000);
  }

  /** Flush deferred recompute once onboarding/rate-more/loading exits. */
  useEffect(() => {
    if (!user) return;
    if (!computeNeighborsPendingRef.current || shouldDeferComputeNeighbors()) return;
    if (computeNeighborsTimerRef.current) clearTimeout(computeNeighborsTimerRef.current);
    computeNeighborsTimerRef.current = setTimeout(() => {
      computeNeighborsTimerRef.current = null;
      if (computeNeighborsPendingRef.current) void runComputeNeighborsNow();
    }, 1000);
  }, [screen, user]);

  useEffect(() => () => {
    if (computeNeighborsTimerRef.current) clearTimeout(computeNeighborsTimerRef.current);
  }, []);

  /** TMDB detail: tagline, genres, US certification, runtime, release, cast — for facts bar + body. */
  const [detailMeta, setDetailMeta] = useState({
    tagline: null,
    genresLine: null,
    certification: null,
    runtimeLabel: null,
    releaseLabel: null,
    languageLabel: null,
    leadHeading: null,
    leadNamesLine: null,
    castLine: null,
  });
  const [detailCredits, setDetailCredits] = useState(null);
  useEffect(() => {
    if (!selectedMovie?.movie) {
      setDetailMeta({
        tagline: null,
        genresLine: null,
        certification: null,
        runtimeLabel: null,
        releaseLabel: null,
        languageLabel: null,
        leadHeading: null,
        leadNamesLine: null,
        castLine: null,
      });
      setDetailCredits(null);
      return;
    }
    const m = selectedMovie.movie;
    setDetailMeta({
      tagline: null,
      genresLine: null,
      certification: null,
      runtimeLabel: null,
      releaseLabel: null,
      languageLabel: null,
      leadHeading: null,
      leadNamesLine: null,
      castLine: null,
    });
    setDetailCredits(null);
    let cancelled = false;
    const type = m.type === "tv" ? "tv" : "movie";
    const append = type === "tv" ? "content_ratings,credits" : "release_dates,credits";
    void (async () => {
      const raw = await fetchTMDB(`/${type}/${m.tmdbId}?language=en-US&append_to_response=${append}`);
      if (cancelled) return;
      setDetailMeta(detailMetaFromTmdbDetail(raw, type, availabilityRegion));
      setDetailCredits(raw && !isTmdbApiErrorPayload(raw) ? {
        cast: Array.isArray(raw.credits?.cast) ? raw.credits.cast : [],
        crew: Array.isArray(raw.credits?.crew) ? raw.credits.crew : [],
        createdBy: Array.isArray(raw.created_by) ? raw.created_by : [],
      } : { cast: [], crew: [], createdBy: [] });
      if (type === "tv") {
        if (raw && !isTmdbApiErrorPayload(raw)) rememberTvSeasons(m.tmdbId, raw);
        else void ensureTvSeasons([m.tmdbId]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedMovie?.movie?.id, availabilityRegion, ensureTvSeasons]);

  /** Published scores from circles the viewer shares. Hidden on the title until at least one exists. */
  const [titleCircleShares, setTitleCircleShares] = useState(null);
  const [titleCirclesWindowOpen, setTitleCirclesWindowOpen] = useState(false);
  useEffect(() => {
    setTitleCirclesWindowOpen(false);
  }, [user?.id, selectedMovie?.movie?.id]);
  useEffect(() => {
    const movie = selectedMovie?.movie;
    if (!user || movie?.tmdbId == null) {
      setTitleCircleShares(null);
      return;
    }
    const movieId = movie.id;
    let cancelled = false;
    setTitleCircleShares((prev) => (prev?.movieId === movieId ? prev : null));
    void (async () => {
      try {
        const result = await fetchPublishedLinesAcrossMyCircles({
          tmdbId: movie.tmdbId,
          mediaType: movie.type === "tv" ? "tv" : "movie",
        });
        if (cancelled) return;
        setTitleCircleShares({ movieId, ...result });
      } catch (e) {
        console.warn("In your circles: could not load", e?.message || e);
        if (!cancelled) setTitleCircleShares((prev) => (prev?.movieId === movieId ? null : prev));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, selectedMovie?.movie?.id, selectedMovie?.movie?.tmdbId, selectedMovie?.movie?.type, circleRatedRefreshKey]);

  // iOS Safari can keep horizontal viewport drift even when overflow-x is hidden.
  // Guard in two layers:
  // 1) prevent page-level horizontal gestures (except intended x-scrollers)
  // 2) aggressively clamp viewport/document x back to 0 after touch/scroll/layout events
  useEffect(() => {
    const ALLOW_PAN_X_SELECTOR = ".strip, .filter-row, .app-primary-nav__links, .streaming-page-filter-scroll, .choice-line__scroll, .cast-crew-known-row";
    let startX = 0;
    let startY = 0;
    let allowPanX = false;
    let clampRaf = null;

    const toElement = (target) => (target && target.nodeType === 1 ? target : target?.parentElement) ?? null;
    const hasViewportDrift = () =>
      Math.abs(window.scrollX || 0) > 0 ||
      Math.abs(window.pageXOffset || 0) > 0 ||
      Math.abs(document.documentElement.scrollLeft || 0) > 0 ||
      Math.abs(document.body?.scrollLeft || 0) > 0;

    const clampXOnce = () => {
      if (!hasViewportDrift()) return;
      const y = window.scrollY || window.pageYOffset || 0;
      window.scrollTo(0, y);
      document.documentElement.scrollLeft = 0;
      if (document.body) document.body.scrollLeft = 0;
    };

    const scheduleClampBurst = () => {
      if (clampRaf != null) return;
      let tries = 6;
      const tick = () => {
        clampXOnce();
        tries -= 1;
        if (tries > 0 && hasViewportDrift()) {
          clampRaf = requestAnimationFrame(tick);
        } else {
          clampRaf = null;
        }
      };
      clampRaf = requestAnimationFrame(tick);
    };

    const onTouchStart = (e) => {
      const t = e.touches?.[0];
      if (!t) return;
      startX = t.clientX;
      startY = t.clientY;
      const el = toElement(e.target);
      allowPanX = Boolean(el?.closest(ALLOW_PAN_X_SELECTOR));
    };

    const onTouchMove = (e) => {
      const t = e.touches?.[0];
      if (!t) return;
      const el = toElement(e.target);
      const inPanXZone = Boolean(el?.closest(ALLOW_PAN_X_SELECTOR));
      if (inPanXZone) return; // horizontal title strips / filter rows
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (Math.abs(dx) <= Math.abs(dy)) return; // primarily vertical gesture
      if (allowPanX) return;
      e.preventDefault(); // block page-level sideways pan
      scheduleClampBurst();
    };

    const onTouchEnd = () => scheduleClampBurst();
    const onScroll = () => scheduleClampBurst();
    const onResize = () => scheduleClampBurst();
    const onPageShow = () => scheduleClampBurst();

    scheduleClampBurst();
    document.addEventListener("touchstart", onTouchStart, { passive: true, capture: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false, capture: true });
    document.addEventListener("touchend", onTouchEnd, { passive: true, capture: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("orientationchange", onResize, { passive: true });
    window.addEventListener("pageshow", onPageShow);
    const onNativeViewportReset = () => scheduleClampBurst();
    window.addEventListener(NATIVE_VIEWPORT_RESET_EVENT, onNativeViewportReset);

    return () => {
      document.removeEventListener("touchstart", onTouchStart, { capture: true });
      document.removeEventListener("touchmove", onTouchMove, { capture: true });
      document.removeEventListener("touchend", onTouchEnd, { capture: true });
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener(NATIVE_VIEWPORT_RESET_EVENT, onNativeViewportReset);
      if (clampRaf != null) cancelAnimationFrame(clampRaf);
    };
  }, [screen, searching, appliedSearchQuery]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.rpc("get_public_site_stats");
      if (cancelled || error) return;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) return;
      setSiteStats({
        community: Number(row.community_count),
        ratings: Number(row.ratings_count),
      });
    })();
    return () => { cancelled = true; };
  }, []);

  // Pre-onboarding cinema preference state
  const [cinemaPreference, setCinemaPreference] = useState(null); // US/CA: "hollywood" | "mix". India: "hollywood" | "other" | "skip"
  const [otherCinema, setOtherCinema] = useState(null); // cinema option id
  /** India Indian/Both decks are already ordered. Skip the English-only year trim. */
  const [obCuratedDeck, setObCuratedDeck] = useState(false);
  const [obCatalogue, setObCatalogue] = useState([]);   // merged catalogue for onboarding
  /** Onboarding draft for Where you watch / Languages to show first; saved on Continue. */
  const [obRegion, setObRegion] = useState("US");
  const [obLangFirst, setObLangFirst] = useState([]);
  const [obRegionSaving, setObRegionSaving] = useState(false);

  const indianSelected = (moodSelections.region || []).includes("indian");
  const cardOrder = indianSelected
    ? ["region", "indian_lang", "genre", "vibe"]
    : ["region", "genre", "vibe"];
  const currentMoodCard = MOOD_CARDS.find(c => c.id === cardOrder[moodStep]);
  const moodCardKey = currentMoodCard?.id;
  const totalCards = cardOrder.length;
  /** Feels tab is Hollywood-only; offered on the genre card when `en` is among the region picks. */
  const moodFeelsAvailable = moodCardKey === "genre" && (moodSelections.region || []).includes("en");
  const moodShowingFeels = moodFeelsAvailable && moodGenreTab === "feels";

  // Entering the picker from any entry point (bottom nav, Your Picks CTA, resetMood) lands on the Genres tab.
  useEffect(() => {
    if (screen === "mood-picker") setMoodGenreTab("genre");
  }, [screen]);

  useEffect(() => {
    function routeRecovery() {
      setScreen("auth");
      setAuthMode("reset");
      setAuthError("");
      setAuthNotice("Recovery link verified. Set a new password to continue.");
    }
    function goAppFromSplash() {
      setScreen(prev => (prev === "splash" || prev === "auth" ? "loading-catalogue" : prev));
    }
    // First session read: a saved session continues under the startup cover; no session reveals the signed-out page.
    supabase.auth.getSession().then(({ data: { session } }) => {
      startupSessionSettledRef.current = true;
      if (session?.user) setUser(session.user);
      if (urlIndicatesCircleJoin()) {
        setScreen("circle-join");
        return;
      }
      if (session?.user && (urlIndicatesPasswordRecovery() || isPasswordRecoverySession(session))) {
        routeRecovery();
        return;
      }
      if (session?.user) {
        goAppFromSplash();
        return;
      }
      setPublicLandingReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      /* Safari tab resume: token refresh should not reset `user` or retrigger match/catalogue effects. */
      if (event === "TOKEN_REFRESHED") return;
      if (event === "PASSWORD_RECOVERY") {
        setUser(session?.user ?? null);
        if (otpRecoveryInFlightRef.current) return;
        if (urlIndicatesCircleJoin()) {
          setScreen("circle-join");
          return;
        }
        routeRecovery();
        return;
      }
      if (session?.user && (urlIndicatesPasswordRecovery() || isPasswordRecoverySession(session)) && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        setUser(session.user);
        if (urlIndicatesCircleJoin()) {
          setScreen("circle-join");
          return;
        }
        routeRecovery();
        return;
      }
      if (session?.user && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        setUser(session.user);
        let joinTok = "";
        try {
          joinTok =
            readJoinInviteTokenFromPath(window.location.pathname) ||
            (typeof localStorage !== "undefined"
              ? localStorage.getItem(PENDING_CIRCLE_INVITE_TOKEN_KEY) || ""
              : "");
        } catch {
          joinTok = "";
        }
        joinTok = joinTok.trim();
        if (joinTok) {
          setScreen("circle-join");
          return;
        }
        goAppFromSplash();
        return;
      }
      setUser(session?.user ?? null);
      if (!session?.user && (event === "SIGNED_OUT" || startupSessionSettledRef.current)) {
        setPublicLandingReady(true);
      }
    });
    const onAuthDeepLink = (ev) => {
      void (async () => {
        const code = new URLSearchParams(window.location.search).get("code");
        if (code) {
          await supabase.auth.exchangeCodeForSession(code);
        }

        const joinTokEarly = readJoinInviteTokenFromPath(window.location.pathname);
        if (joinTokEarly || ev?.detail?.join) {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user) setUser(session.user);
          scrubAuthParamsFromLocation();
          scheduleNativeShellViewportReset();
          setScreen("circle-join");
          return;
        }

        for (let attempt = 0; attempt < 10; attempt += 1) {
          const { data: { session } } = await supabase.auth.getSession();
          const wantsRecovery =
            Boolean(ev?.detail?.recovery) ||
            urlIndicatesPasswordRecovery() ||
            isPasswordRecoverySession(session);

          if (session?.user && wantsRecovery) {
            setUser(session.user);
            routeRecovery();
            return;
          }
          if (session?.user && wantsRecovery === false) break;
          await new Promise((r) => window.setTimeout(r, 120));
        }

        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) setUser(session.user);

        const wantsRecovery =
          Boolean(ev?.detail?.recovery) ||
          urlIndicatesPasswordRecovery() ||
          isPasswordRecoverySession(session);

        if (wantsRecovery && session?.user) {
          routeRecovery();
          return;
        }
        if (wantsRecovery && !session?.user) {
          setScreen("auth");
          setAuthMode("signin");
          setAuthError("");
          setAuthNotice(
            ev?.detail?.authError ||
              "Reset link expired or could not be verified. Request a new one from the app (Forgot password).",
          );
          return;
        }
        // Email confirm (or other non-recovery auth deep link) — session established; leave auth/splash.
        if (session?.user) {
          scrubAuthParamsFromLocation();
          scheduleNativeShellViewportReset();
          setScreen((prev) => (prev === "splash" || prev === "auth" ? "loading-catalogue" : prev));
          // Circles/home layout often mounts after catalogue load — reset again then.
          window.setTimeout(() => scheduleNativeShellViewportReset(), 400);
          window.setTimeout(() => scheduleNativeShellViewportReset(), 1200);
        }
      })();
    };
    window.addEventListener(AUTH_DEEPLINK_EVENT, onAuthDeepLink);
    const pending = takePendingDeepLink();
    if (pending) {
      window.setTimeout(() => void handleAppDeepLink(pending), 250);
    }
    return () => {
      subscription.unsubscribe();
      window.removeEventListener(AUTH_DEEPLINK_EVENT, onAuthDeepLink);
    };
  }, []);

  useEffect(() => {
    const tok = readJoinInviteTokenFromPath(window.location.pathname);
    if (tok) setScreen("circle-join");
  }, []);

  useEffect(() => {
    if (screen !== "circle-join") {
      circleJoinClaimAttemptedRef.current = null;
      return;
    }
    const fromUrl = readJoinInviteTokenFromPath(window.location.pathname);
    let fromStorage = "";
    try {
      fromStorage = localStorage.getItem(PENDING_CIRCLE_INVITE_TOKEN_KEY) || "";
    } catch {
      fromStorage = "";
    }
    const token = (fromUrl || fromStorage || "").trim();
    if (!token) {
      setCircleJoinModel({
        token: "",
        previewLoading: false,
        preview: null,
        previewError: "Missing invite link.",
        claimInviteId: null,
        claimError: "",
        alreadyMember: null,
        busy: null,
      });
      return;
    }

    circleJoinClaimAttemptedRef.current = null;
    setCircleJoinModel({
      token,
      previewLoading: true,
      preview: null,
      previewError: "",
      claimInviteId: null,
      claimError: "",
      alreadyMember: null,
      busy: null,
    });

    let cancelled = false;
    void (async () => {
      try {
        const data = await previewCircleInviteLink({ token });
        if (cancelled) return;
        if (data?.expired) {
          setCircleJoinModel((m) => ({
            ...m,
            previewLoading: false,
            previewError: typeof data.error === "string" ? data.error : "This invite has expired.",
          }));
          return;
        }
        if (!data?.ok) {
          setCircleJoinModel((m) => ({
            ...m,
            previewLoading: false,
            previewError:
              typeof data?.error === "string" ? data.error : "This invite is no longer valid.",
          }));
          return;
        }
        setCircleJoinModel((m) => ({
          ...m,
          previewLoading: false,
          preview: {
            circle_name: data.circle_name,
            inviter_name: data.inviter_name,
          },
        }));
      } catch (e) {
        if (cancelled) return;
        setCircleJoinModel((m) => ({
          ...m,
          previewLoading: false,
          previewError: e?.message || "Could not load invite.",
        }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [screen]);

  useEffect(() => {
    if (homeFeedReady) return undefined;
    const onHome = screen === "new-this-week"
      || screen === "circles"
      || (screen === "splash" && publicLandingReady);
    if (!onHome) return undefined;
    const t = setTimeout(() => setHomeFeedReady(true), HOME_FEED_RELEASE_MS);
    return () => clearTimeout(t);
  }, [homeFeedReady, screen, publicLandingReady]);

  useEffect(() => {
    if (homeFeedReady) return;
    if (!user) {
      if (ntwSettled) setHomeFeedReady(true);
      return;
    }
    if (isNewThisWeekWindow()) {
      const openingWeekend = screen === "new-this-week" || screen === "loading-catalogue" || screen === "splash";
      if (circlesLoaded && (ntwSettled || !openingWeekend)) setHomeFeedReady(true);
      return;
    }
    if (circlesLoaded) setHomeFeedReady(true);
  }, [homeFeedReady, user, ntwSettled, circlesLoaded, screen]);

  useEffect(() => {
    if (!homeFeedReady) return undefined;
    let cancelled = false;
    const safety = setTimeout(() => {
      if (!cancelled) setCatalogueBootstrapDone(true);
    }, CATALOGUE_BOOTSTRAP_SAFETY_MS);
    (async () => {
      try {
        const theatersRequestId = ++inTheatersFetchGenRef.current;
        const [data, th] = await Promise.all([fetchCataloguePhasePopular(), fetchInTheaters([])]);
        if (cancelled) return;
        const seen = new Set(data.map(m => m.id));
        const pool = mergeInTheatersStripsForCatalogue(th.nowPlaying, th.popularInTheaters);
        const addedTheaters = pool.filter((m) => !seen.has(m.id));
        const merged = [...data, ...addedTheaters];
        setCatalogue(merged);
        setObCatalogue(data);
        if (inTheatersFetchGenRef.current === theatersRequestId) {
          setInTheaters(th.nowPlaying);
          setInTheatersPopularRanked(th.popularInTheaters);
        }
        void (async () => {
          try {
            const enrich = await fetchCataloguePhaseTopRated();
            if (cancelled || enrich.length === 0) return;
            setCatalogue((prev) => mergeUniqueCatalogueRows(prev, enrich));
            setObCatalogue((prev) => mergeUniqueCatalogueRows(prev, enrich));
          } catch (e) {
            console.error(e);
          }
        })();
      } catch (e) {
        console.error(e);
      } finally {
        clearTimeout(safety);
        if (!cancelled) setCatalogueBootstrapDone(true);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(safety);
    };
  }, [homeFeedReady]);

  /**
   * In Theaters. US keeps `fetchInTheaters`. India uses `fetchIndiaInTheaters`
   * (language-first row, other films in the second strip). Canada uses `fetchCanadaInTheaters` (`region=CA`).
   */
  useEffect(() => {
    if (!user || !homeFeedReady) return;
    let cancelled = false;
    const theatersRequestId = ++inTheatersFetchGenRef.current;
    (async () => {
      try {
        const th = await fetchInTheatersForAvailabilityRegion(availabilityRegion, showRegionKeys, showLanguageFirst);
        if (cancelled || inTheatersFetchGenRef.current !== theatersRequestId) return;
        setInTheaters(th.nowPlaying);
        setInTheatersPopularRanked(th.popularInTheaters);
        setCatalogue((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const pool = mergeInTheatersStripsForCatalogue(th.nowPlaying, th.popularInTheaters);
          const added = pool.filter((m) => !seen.has(m.id));
          if (added.length === 0) return prev;
          return [...prev, ...added];
        });
      } catch (e) {
        console.error(e);
      }
    })();
    return () => { cancelled = true; };
  }, [user, showRegionKeys, availabilityRegion, showLanguageFirst, homeFeedReady]);

  /**
   * Main **Streaming** page — All services: separate **now** and **popular** pools (B + D for movies, flatrate+date
   * and trending week for TV). Merged into `streamingMovies` / `streamingTV` for match + catalogue.
   */
  useEffect(() => {
    if (!user || screen !== "streaming-page") return;
    let cancelled = false;
    setStreamingMoviesReady(false);
    setStreamingTvReady(false);
    const india = availabilityRegion === "IN";
    const market = availabilityRegion === "CA" ? "CA" : "US";
    const indiaOpts = {
      languageFirst: showLanguageFirst,
      excludedGenreIds: streamingPageExcludedGenreIds(streamingPageIncludedHidableGenreIds),
    };
    const defer = setTimeout(() => {
      (async () => {
        let mNow = [];
        let mPop = [];
        let tNow = [];
        let tPop = [];
        try {
          [mNow, mPop] = await Promise.all(india
            ? [
              fetchIndiaStreamingStrip("movie", { ...indiaOpts, sort: "date" }),
              fetchIndiaStreamingStrip("movie", { ...indiaOpts, sort: "popularity" }),
            ]
            : [
              fetchStreamingPageMoviesNowAllServices(showRegionKeys, streamingPageIncludedHidableGenreIds, market),
              fetchStreamingPageMoviesPopularAllServices(showRegionKeys, streamingPageIncludedHidableGenreIds, market),
            ]);
        } catch (e) {
          console.error(e);
        }
        if (cancelled) return;
        setStreamingMoviesNow(mNow);
        setStreamingMoviesPopular(mPop);
        const sm = dedupeMediaRowsById([...mNow, ...mPop]);
        setStreamingMovies(sm);
        setStreamingMoviesReady(true);
        setCatalogue((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const added = sm.filter((m) => !seen.has(m.id));
          if (added.length === 0) return prev;
          return [...prev, ...added];
        });

        try {
          [tNow, tPop] = await Promise.all(india
            ? [
              fetchIndiaStreamingStrip("tv", { ...indiaOpts, sort: "date" }),
              fetchIndiaStreamingStrip("tv", { ...indiaOpts, sort: "popularity" }),
            ]
            : [
              fetchStreamingPageTvNowAllServices(showRegionKeys, streamingPageIncludedHidableGenreIds, market),
              fetchStreamingPageTvPopularAllServices(showRegionKeys, streamingPageIncludedHidableGenreIds, market),
            ]);
        } catch (e) {
          console.error(e);
        }
        if (cancelled) return;
        setStreamingTVNow(tNow);
        setStreamingTVPopular(tPop);
        const st = dedupeMediaRowsById([...tNow, ...tPop]);
        setStreamingTV(st);
        setStreamingTvReady(true);
        setCatalogue((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const added = st.filter((m) => !seen.has(m.id));
          if (added.length === 0) return prev;
          return [...prev, ...added];
        });
      })();
    }, STREAMING_PAGE_FETCH_DEFER_MS);
    return () => {
      cancelled = true;
      clearTimeout(defer);
    };
  }, [user, showRegionKeys, screen, streamingPageIncludedHidableGenreIds, availabilityRegion, showLanguageFirst]);

  useEffect(() => {
    if (streamingPageProviderId == null) return;
    const valid = streamingPageServicesForRegion(availabilityRegion).some((s) => s.id === streamingPageProviderId);
    if (!valid) setStreamingPageProviderId(null);
  }, [availabilityRegion, streamingPageProviderId]);

  useEffect(() => {
    if (!user || !homeFeedReady) {
      if (!user) {
        setWhatsHot([]);
        setWhatsHotReady(false);
      }
      return;
    }
    let cancelled = false;
    setWhatsHotReady(false);
    const defer = setTimeout(() => {
      (async () => {
        const rows = await fetchWhatsHotCatalog();
        if (cancelled) return;
        setWhatsHot(rows);
        setCatalogue((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const added = rows.filter((m) => !seen.has(m.id));
          if (added.length === 0) return prev;
          return [...prev, ...added];
        });
        setWhatsHotReady(true);
      })();
    }, WHATS_HOT_FETCH_DEFER_MS);
    return () => {
      cancelled = true;
      clearTimeout(defer);
    };
  }, [user, homeFeedReady]);

  /**
   * Pulse page — one shared catalog per UTC day and region (`pulse_catalog_daily`, Edge `pulse-catalog`).
   * US: week trending + global popular, 18 each. Canada: Canada-market popularity (`fetchPulseCanadaCatalog`).
   * India: India-origin popularity pools; Languages to show first are applied when the rows are read
   * (`pulseTrendingForRecs`), not here.
   */
  const pulseRegion = availabilityRegion === "IN" || availabilityRegion === "CA" ? availabilityRegion : "US";
  useEffect(() => {
    if (!user || screen !== "pulse") return;
    let cancelled = false;

    const utcDate = new Date().toISOString().slice(0, 10);
    const loadKey = `${utcDate}:${pulseRegion}`;
    if (pulseLoadedKeyRef.current === loadKey) {
      setPulseCatalogReady(true);
      return;
    }

    /** India pools are large; only the rows actually shown join `catalogue` (effect after `pulseTrendingForRecs`). */
    const applyPulseRows = (trendingIn, popularIn) => {
      const trendingRows = filterCatalogExcludedTitles(trendingIn);
      const popularRows = filterCatalogExcludedTitles(popularIn);
      setPulseTrending(trendingRows);
      setPulsePopular(popularRows);
      setPulseCatalogRegion(pulseRegion);
      if (pulseRegion !== "IN") {
        setCatalogue((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const added = [...trendingRows, ...popularRows].filter((m) => m && !seen.has(m.id));
          if (added.length === 0) return prev;
          return [...prev, ...added];
        });
      }
      setPulseCatalogReady(true);
      pulseLoadedKeyRef.current = loadKey;
    };

    setPulseCatalogReady(false);
    const defer = setTimeout(() => {
      (async () => {
        try {
          let { data: row, error: selErr } = await supabase
            .from("pulse_catalog_daily")
            .select("trending, popular")
            .eq("utc_date", utcDate)
            .eq("region", pulseRegion)
            .maybeSingle();
          /** Before `20260924130000_pulse_catalog_daily_region.sql` there is no `region` column; the one row per day is US. */
          if (selErr && pulseRegion === "US") {
            ({ data: row, error: selErr } = await supabase
              .from("pulse_catalog_daily")
              .select("trending, popular")
              .eq("utc_date", utcDate)
              .maybeSingle());
          }
          if (cancelled) return;
          if (!selErr && row && Array.isArray(row.trending) && Array.isArray(row.popular)) {
            applyPulseRows(row.trending, row.popular);
            return;
          }

          const { data: inv, error: invErr } = await supabase.functions.invoke("pulse-catalog", {
            body: { utc_date: utcDate, region: pulseRegion },
          });
          if (cancelled) return;

          const invRecord = inv && typeof inv === "object" ? inv : null;
          const invOk = Boolean(invRecord?.ok);
          /** Edge before 1.1.0 ignores `region` and always serves the US catalog; 1.1.0 treats `CA` as US. */
          const invRegion = invRecord?.region === "IN" || invRecord?.region === "CA" ? invRecord.region : "US";
          const invTrending = invOk && Array.isArray(invRecord.trending) ? invRecord.trending : null;
          const invPopular = invOk && Array.isArray(invRecord.popular) ? invRecord.popular : null;

          if (!invErr && invOk && invRegion === pulseRegion && invTrending && invPopular) {
            applyPulseRows(invTrending, invPopular);
            return;
          }

          if (invErr || !invOk || invRegion !== pulseRegion) {
            console.warn("Pulse: pulse-catalog Edge miss", invErr || inv);
          }

          if (pulseRegion === "IN" || pulseRegion === "CA") {
            const { trending: trendingRows, popular: popularRows } = pulseRegion === "IN"
              ? await fetchPulseIndiaCatalog()
              : await fetchPulseCanadaCatalog();
            if (cancelled) return;
            applyPulseRows(trendingRows, popularRows);
            return;
          }

          const [trendingRows, popularRows] = await Promise.all([
            fetchPulseTrendingCatalog(),
            fetchPulsePopularCatalog(),
          ]);
          if (cancelled) return;
          applyPulseRows(trendingRows, popularRows);
        } catch (e) {
          if (!cancelled) {
            console.warn("Pulse: load failed", e);
            setPulseCatalogReady(true);
          }
        }
      })();
    }, WHATS_HOT_FETCH_DEFER_MS);
    return () => {
      cancelled = true;
      clearTimeout(defer);
    };
  }, [user, screen, pulseRegion]);

  /**
   * V1.3.0: Hydrate `secondary_region_key` as soon as session + bootstrap allow — it was only set at
   * the end of `loadUserData()` (after ratings/watchlist + full profile), so the secondary strip effect
   * often started with `null` and raced slow networks. Single-field read keeps TMDB fetches in sync.
   */
  useEffect(() => {
    if (!user || !catalogueBootstrapDone) return;
    let cancelled = false;
    (async () => {
      const { data: row, error } = await supabase
        .from("profiles")
        .select("secondary_region_key")
        .eq("id", user.id)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        console.warn("Could not read secondary_region_key:", error.message);
        return;
      }
      const sk = row?.secondary_region_key;
      setSecondaryRegionKey(
        typeof sk === "string" && V130_SECONDARY_REGION_IDS.includes(sk) ? sk : null,
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, catalogueBootstrapDone]);

  /** V1.3.0: US availability + secondary bucket languages; V1.3.2: separate pools for tabs. */
  useEffect(() => {
    if (!user || !activeSecondaryRegionKey || !V130_SECONDARY_REGION_IDS.includes(activeSecondaryRegionKey)) {
      setSecondaryTheaterRows([]);
      setSecondaryStreamingMovieRows([]);
      setSecondaryStreamingTvRows([]);
      setSecondaryBlockSegment(SECONDARY_BLOCK_THEATERS);
      setSecondaryBlockStreamingTab("tv");
      setSecondaryRegionStreamingProviderId(null);
      setSecondaryRegionRefillLoading(false);
      setSecondaryRegionRefillMovies([]);
      setSecondaryRegionRefillTv([]);
      setSecondaryRegionRefillDisplayLen(0);
      secondaryRegionRefillRevealSigRef.current = "";
      setSecondaryRegionAllServicesStreamDisplayLen(0);
      setSecondaryStripReady(true);
      return;
    }
    if (!homeFeedReady) return;
    let cancelled = false;
    setSecondaryStripReady(false);
    const defer = setTimeout(() => {
      (async () => {
        try {
          const langCodes = getRegionLanguageCodes([activeSecondaryRegionKey]);
          /** Indian: TMDB `with_original_language` on discover is too thin; use broad US discover + client language filter. */
          const useIndianClientTaste = activeSecondaryRegionKey === "indian";
          const langQuery =
            useIndianClientTaste || langCodes.length === 0
              ? ""
              : `&with_original_language=${langCodes.join("|")}`;
          const clientLangTaste = useIndianClientTaste ? langCodes : null;
          const [theaters, sm, st] = await Promise.all([
            fetchInTheatersForMarket(SECONDARY_AVAILABILITY_TMDB_REGION, langCodes),
            fetchStreamingMoviesForMarket(SECONDARY_AVAILABILITY_TMDB_REGION, langQuery, clientLangTaste),
            fetchStreamingTVForMarket(SECONDARY_AVAILABILITY_TMDB_REGION, langQuery, clientLangTaste),
          ]);
          if (cancelled) return;
          const mergedCatalog = dedupeMediaRowsById([...theaters, ...sm, ...st]);
          setSecondaryTheaterRows(theaters);
          setSecondaryStreamingMovieRows(sm);
          setSecondaryStreamingTvRows(st);
          setCatalogue((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const added = mergedCatalog.filter((m) => !seen.has(m.id));
            if (added.length === 0) return prev;
            return [...prev, ...added];
          });
        } catch (e) {
          if (!cancelled) {
            console.warn("Secondary region strip fetch failed:", e);
            setSecondaryTheaterRows([]);
            setSecondaryStreamingMovieRows([]);
            setSecondaryStreamingTvRows([]);
          }
        } finally {
          if (!cancelled) setSecondaryStripReady(true);
        }
      })();
    }, SECONDARY_STRIP_FETCH_DEFER_MS);
    return () => {
      cancelled = true;
      clearTimeout(defer);
    };
  }, [user, activeSecondaryRegionKey, homeFeedReady]);

  useEffect(() => {
    if (availabilityRegion !== "IN" || screen !== "secondary-region") return;
    setNavTab("home");
    setScreen("circles");
  }, [availabilityRegion, screen]);

  const inTheatersForRecs = useMemo(() => {
    if (availabilityRegion === "IN") {
      if (!user || showGenreIds.length === 0) return inTheaters;
      return inTheaters.filter((m) => passesShowGenresFilter(m, showGenreIds));
    }
    if (!user || (!showGenreIds.length && !showRegionKeys.length)) return inTheaters;
    return inTheaters.filter(m => passesProfileFilters(m, showGenreIds, showRegionKeys));
  }, [inTheaters, user, showGenreIds, showRegionKeys, availabilityRegion]);

  const streamingMoviesForRecs = useMemo(() => {
    if (!user || (!showGenreIds.length && !showRegionKeys.length)) return streamingMovies;
    return streamingMovies.filter(m => passesProfileFilters(m, showGenreIds, showRegionKeys));
  }, [streamingMovies, user, showGenreIds, showRegionKeys]);

  const streamingTVForRecs = useMemo(() => {
    if (!user || (!showGenreIds.length && !showRegionKeys.length)) return streamingTV;
    return streamingTV.filter(m => passesProfileFilters(m, showGenreIds, showRegionKeys));
  }, [streamingTV, user, showGenreIds, showRegionKeys]);

  const streamingMoviesNowForRecs = useMemo(() => {
    if (!user) return streamingMoviesNow;
    return filterStreamingPageRowsForProfile(streamingMoviesNow, showGenreIds, showRegionKeys, availabilityRegion);
  }, [streamingMoviesNow, user, showGenreIds, showRegionKeys, availabilityRegion]);
  const streamingMoviesPopularForRecs = useMemo(() => {
    if (!user) return streamingMoviesPopular;
    return filterStreamingPageRowsForProfile(streamingMoviesPopular, showGenreIds, showRegionKeys, availabilityRegion);
  }, [streamingMoviesPopular, user, showGenreIds, showRegionKeys, availabilityRegion]);
  const streamingTVNowForRecs = useMemo(() => {
    if (!user) return streamingTVNow;
    return filterStreamingPageRowsForProfile(streamingTVNow, showGenreIds, showRegionKeys, availabilityRegion);
  }, [streamingTVNow, user, showGenreIds, showRegionKeys, availabilityRegion]);
  const streamingTVPopularForRecs = useMemo(() => {
    if (!user) return streamingTVPopular;
    return filterStreamingPageRowsForProfile(streamingTVPopular, showGenreIds, showRegionKeys, availabilityRegion);
  }, [streamingTVPopular, user, showGenreIds, showRegionKeys, availabilityRegion]);

  const streamingPageRefillMoviesNowFiltered = useMemo(() => {
    if (!user) return streamingPageRefillMoviesNow;
    return filterStreamingPageRowsForProfile(streamingPageRefillMoviesNow, showGenreIds, showRegionKeys, availabilityRegion);
  }, [streamingPageRefillMoviesNow, user, showGenreIds, showRegionKeys, availabilityRegion]);
  const streamingPageRefillMoviesPopularFiltered = useMemo(() => {
    if (!user) return streamingPageRefillMoviesPopular;
    return filterStreamingPageRowsForProfile(streamingPageRefillMoviesPopular, showGenreIds, showRegionKeys, availabilityRegion);
  }, [streamingPageRefillMoviesPopular, user, showGenreIds, showRegionKeys, availabilityRegion]);
  const streamingPageRefillTvNowFiltered = useMemo(() => {
    if (!user) return streamingPageRefillTvNow;
    return filterStreamingPageRowsForProfile(streamingPageRefillTvNow, showGenreIds, showRegionKeys, availabilityRegion);
  }, [streamingPageRefillTvNow, user, showGenreIds, showRegionKeys, availabilityRegion]);
  const streamingPageRefillTvPopularFiltered = useMemo(() => {
    if (!user) return streamingPageRefillTvPopular;
    return filterStreamingPageRowsForProfile(streamingPageRefillTvPopular, showGenreIds, showRegionKeys, availabilityRegion);
  }, [streamingPageRefillTvPopular, user, showGenreIds, showRegionKeys, availabilityRegion]);

  /** Secondary Region service refill: do not apply profile `showGenreIds` / `showRegionKeys` (taste = secondary bucket + TMDB). */
  const secondaryRegionRefillMoviesFiltered = useMemo(() => {
    if (!user) return [];
    return secondaryRegionRefillMovies;
  }, [secondaryRegionRefillMovies, user]);
  const secondaryRegionRefillTvFiltered = useMemo(() => {
    if (!user) return [];
    return secondaryRegionRefillTv;
  }, [secondaryRegionRefillTv, user]);

  const streamingMoviesForPredict = useMemo(() => {
    if (streamingPageProviderId == null) {
      return dedupeMediaRowsById([...streamingMoviesNowForRecs, ...streamingMoviesPopularForRecs]);
    }
    return dedupeMediaRowsById([
      ...streamingPageRefillMoviesNowFiltered,
      ...streamingPageRefillMoviesPopularFiltered,
    ]);
  }, [
    streamingPageProviderId,
    streamingMoviesNowForRecs,
    streamingMoviesPopularForRecs,
    streamingPageRefillMoviesNowFiltered,
    streamingPageRefillMoviesPopularFiltered,
  ]);
  const streamingTVForPredict = useMemo(() => {
    if (streamingPageProviderId == null) {
      return dedupeMediaRowsById([...streamingTVNowForRecs, ...streamingTVPopularForRecs]);
    }
    return dedupeMediaRowsById([
      ...streamingPageRefillTvNowFiltered,
      ...streamingPageRefillTvPopularFiltered,
    ]);
  }, [
    streamingPageProviderId,
    streamingTVNowForRecs,
    streamingTVPopularForRecs,
    streamingPageRefillTvNowFiltered,
    streamingPageRefillTvPopularFiltered,
  ]);

  useEffect(() => {
    const refillGen = ++streamingPageRefillGenRef.current;
    streamingPageProviderNowRevealRowsRef.current = null;
    streamingPageProviderPopularRevealRowsRef.current = null;
    if (screen !== "streaming-page" || streamingPageProviderId == null) {
      setStreamingPageRefillLoading(false);
      setStreamingPageRefillMoviesNow([]);
      setStreamingPageRefillMoviesPopular([]);
      setStreamingPageRefillTvNow([]);
      setStreamingPageRefillTvPopular([]);
      setStreamingPageNowDisplayLen(0);
      setStreamingPagePopularDisplayLen(0);
      // All-services stagger dedupes by sig; clear when leaving or on All services so return-from-detail can reveal again.
      streamingPageNowRevealSigRef.current = "";
      streamingPagePopularRevealSigRef.current = "";
      return;
    }
    const media = streamingTab === "movie" ? "movie" : "tv";
    const langCodes = getRegionLanguageCodes(showRegionKeys);
    const langQuery = langCodes.length > 0 ? `&with_original_language=${langCodes.join("|")}` : "";
    let cancelled = false;
    const isStale = () => cancelled || refillGen !== streamingPageRefillGenRef.current;
    streamingPageNowRevealSigRef.current = "";
    streamingPagePopularRevealSigRef.current = "";
    setStreamingPageRefillLoading(true);
    setStreamingPageNowDisplayLen(0);
    setStreamingPagePopularDisplayLen(0);
    const streamingExcludedIds = streamingPageExcludedGenreIds(streamingPageIncludedHidableGenreIds);
    if (media === "movie") {
      setStreamingPageRefillMoviesNow([]);
      setStreamingPageRefillMoviesPopular([]);
    } else {
      setStreamingPageRefillTvNow([]);
      setStreamingPageRefillTvPopular([]);
    }

    if (availabilityRegion === "IN") {
      if (!INDIA_STREAMING_SERVICES.some((s) => s.id === streamingPageProviderId)) {
        setStreamingPageRefillLoading(false);
        return () => {
          cancelled = true;
        };
      }
      const indiaOpts = {
        providerId: streamingPageProviderId,
        languageFirst: showLanguageFirst,
        excludedGenreIds: streamingExcludedIds,
      };
      (async () => {
        const [poolNow, poolPop] = await Promise.all([
          fetchIndiaStreamingStrip(media, { ...indiaOpts, sort: "date" }),
          fetchIndiaStreamingStrip(media, { ...indiaOpts, sort: "popularity" }),
        ]);
        if (isStale()) return;
        if (media === "movie") {
          setStreamingPageRefillMoviesNow(poolNow);
          setStreamingPageRefillMoviesPopular(poolPop);
        } else {
          setStreamingPageRefillTvNow(poolNow);
          setStreamingPageRefillTvPopular(poolPop);
        }
        setStreamingPageRefillLoading(false);
      })();
      return () => {
        cancelled = true;
      };
    }

    const market = availabilityRegion === "CA" ? "CA" : "US";
    if (market === "CA" && !CANADA_STREAMING_SERVICES.some((s) => s.id === streamingPageProviderId)) {
      setStreamingPageRefillLoading(false);
      return () => {
        cancelled = true;
      };
    }

    (async () => {
      if (media === "movie") {
        const [poolNow, poolPop] = await Promise.all([
          fetchStreamingPageProviderRefillPool(
            "movie",
            streamingPageProviderId,
            (partial) => {
              if (isStale()) return;
              setStreamingPageRefillMoviesNow(partial.slice(0, STREAMING_PAGE_STRIP_CAP));
            },
            market,
            langQuery,
            null,
            { discoverSort: "date", excludedGenreIds: streamingExcludedIds },
          ),
          fetchStreamingPageProviderRefillPool(
            "movie",
            streamingPageProviderId,
            (partial) => {
              if (isStale()) return;
              setStreamingPageRefillMoviesPopular(partial.slice(0, STREAMING_PAGE_STRIP_CAP));
            },
            market,
            langQuery,
            null,
            { discoverSort: "popularity", excludedGenreIds: streamingExcludedIds },
          ),
        ]);
        if (isStale()) return;
        setStreamingPageRefillMoviesNow(poolNow);
        setStreamingPageRefillMoviesPopular(poolPop);
      } else {
        const [poolNow, poolPop] = await Promise.all([
          fetchStreamingPageProviderRefillPool(
            "tv",
            streamingPageProviderId,
            (partial) => {
              if (isStale()) return;
              setStreamingPageRefillTvNow(partial.slice(0, STREAMING_PAGE_STRIP_CAP));
            },
            market,
            langQuery,
            null,
            { discoverSort: "date", excludedGenreIds: streamingExcludedIds },
          ),
          fetchStreamingPageProviderRefillPool(
            "tv",
            streamingPageProviderId,
            (partial) => {
              if (isStale()) return;
              setStreamingPageRefillTvPopular(partial.slice(0, STREAMING_PAGE_STRIP_CAP));
            },
            market,
            langQuery,
            null,
            { discoverSort: "popularity", excludedGenreIds: streamingExcludedIds },
          ),
        ]);
        if (isStale()) return;
        setStreamingPageRefillTvNow(poolNow);
        setStreamingPageRefillTvPopular(poolPop);
      }
      setStreamingPageRefillLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [
    screen,
    streamingPageProviderId,
    streamingTab,
    showRegionKeys,
    streamingPageIncludedHidableGenreIds,
    availabilityRegion,
    showLanguageFirst,
  ]);

  useEffect(() => {
    if (screen !== "streaming-page" || streamingPageProviderId == null) return;
    const rows = streamingTab === "movie" ? streamingPageRefillMoviesNowFiltered : streamingPageRefillTvNowFiltered;
    const n = rows.length;
    if (n === 0) {
      setStreamingPageNowDisplayLen(0);
      return;
    }
    if (streamingPageRefillLoading) {
      setStreamingPageNowDisplayLen((p) => Math.max(p, Math.min(STREAMING_PAGE_REVEAL_FIRST, n)));
      return;
    }
    if (streamingPageProviderNowRevealRowsRef.current === rows) return;
    streamingPageProviderNowRevealRowsRef.current = rows;
    const cap = Math.min(n, STREAMING_PAGE_STRIP_CAP);
    const first = Math.min(STREAMING_PAGE_REVEAL_FIRST, cap);
    setStreamingPageNowDisplayLen(first);
    const rest = STREAMING_PAGE_REVEAL_STEPS
      .map((s) => Math.min(s, cap))
      .filter((s) => s > first);
    const timers = rest.map(
      (step, i) => setTimeout(() => setStreamingPageNowDisplayLen(step), 120 * (i + 1)),
    );
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [
    screen,
    streamingPageProviderId,
    streamingTab,
    streamingPageRefillLoading,
    streamingPageRefillMoviesNowFiltered,
    streamingPageRefillTvNowFiltered,
  ]);

  useEffect(() => {
    if (screen !== "streaming-page" || streamingPageProviderId == null) return;
    const rows =
      streamingTab === "movie" ? streamingPageRefillMoviesPopularFiltered : streamingPageRefillTvPopularFiltered;
    const n = rows.length;
    if (n === 0) {
      setStreamingPagePopularDisplayLen(0);
      return;
    }
    if (streamingPageRefillLoading) {
      setStreamingPagePopularDisplayLen((p) => Math.max(p, Math.min(STREAMING_PAGE_REVEAL_FIRST, n)));
      return;
    }
    if (streamingPageProviderPopularRevealRowsRef.current === rows) return;
    streamingPageProviderPopularRevealRowsRef.current = rows;
    const cap = Math.min(n, STREAMING_PAGE_STRIP_CAP);
    const first = Math.min(STREAMING_PAGE_REVEAL_FIRST, cap);
    setStreamingPagePopularDisplayLen(first);
    const rest = STREAMING_PAGE_REVEAL_STEPS
      .map((s) => Math.min(s, cap))
      .filter((s) => s > first);
    const timers = rest.map(
      (step, i) => setTimeout(() => setStreamingPagePopularDisplayLen(step), 120 * (i + 1)),
    );
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [
    screen,
    streamingPageProviderId,
    streamingTab,
    streamingPageRefillLoading,
    streamingPageRefillMoviesPopularFiltered,
    streamingPageRefillTvPopularFiltered,
  ]);

  /** Movies and TV hydrate at different times; only the active tab’s ready flag should retrigger All-services stagger. */
  const streamingPageAllServicesStaggerReady = useMemo(
    () => (streamingTab === "movie" ? streamingMoviesReady : streamingTvReady),
    [streamingTab, streamingMoviesReady, streamingTvReady],
  );

  useEffect(() => {
    if (screen !== "streaming-page") {
      setStreamingPageNowDisplayLen(0);
      return;
    }
    if (streamingPageProviderId != null) return;
    if (!streamingPageAllServicesStaggerReady) return;
    const nNow =
      streamingTab === "movie"
        ? streamingMoviesNowForRecs.length
        : streamingTVNowForRecs.length;
    if (nNow === 0) {
      setStreamingPageNowDisplayLen(0);
      return;
    }
    const cap = Math.min(nNow, STREAMING_PAGE_STRIP_CAP);
    const sig = `anow-${streamingTab}-${nNow}-${String(showRegionKeys)}`;
    if (streamingPageNowRevealSigRef.current === sig) return;
    streamingPageNowRevealSigRef.current = sig;
    const first = Math.min(STREAMING_PAGE_REVEAL_FIRST, cap);
    setStreamingPageNowDisplayLen(first);
    const rest = STREAMING_PAGE_REVEAL_STEPS
      .map((s) => Math.min(s, cap))
      .filter((s) => s > first);
    const timers = rest.map(
      (step, i) => setTimeout(() => setStreamingPageNowDisplayLen(step), 120 * (i + 1)),
    );
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [
    screen,
    streamingPageProviderId,
    streamingTab,
    streamingPageAllServicesStaggerReady,
    streamingMoviesNowForRecs,
    streamingTVNowForRecs,
    showRegionKeys,
  ]);

  useEffect(() => {
    if (screen !== "streaming-page") {
      setStreamingPagePopularDisplayLen(0);
      return;
    }
    if (streamingPageProviderId != null) return;
    if (!streamingPageAllServicesStaggerReady) return;
    const nPop =
      streamingTab === "movie"
        ? streamingMoviesPopularForRecs.length
        : streamingTVPopularForRecs.length;
    if (nPop === 0) {
      setStreamingPagePopularDisplayLen(0);
      return;
    }
    const cap = Math.min(nPop, STREAMING_PAGE_STRIP_CAP);
    const sig = `apop-${streamingTab}-${nPop}-${String(showRegionKeys)}`;
    if (streamingPagePopularRevealSigRef.current === sig) return;
    streamingPagePopularRevealSigRef.current = sig;
    const first = Math.min(STREAMING_PAGE_REVEAL_FIRST, cap);
    setStreamingPagePopularDisplayLen(first);
    const rest = STREAMING_PAGE_REVEAL_STEPS
      .map((s) => Math.min(s, cap))
      .filter((s) => s > first);
    const timers = rest.map(
      (step, i) => setTimeout(() => setStreamingPagePopularDisplayLen(step), 120 * (i + 1)),
    );
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [
    screen,
    streamingPageProviderId,
    streamingTab,
    streamingPageAllServicesStaggerReady,
    streamingMoviesPopularForRecs,
    streamingTVPopularForRecs,
    showRegionKeys,
  ]);

  useEffect(() => {
    if (screen !== "secondary-region" || secondaryRegionStreamingProviderId == null || !secondaryRegionKey || !V130_SECONDARY_REGION_IDS.includes(secondaryRegionKey)) {
      setSecondaryRegionRefillLoading(false);
      setSecondaryRegionRefillMovies([]);
      setSecondaryRegionRefillTv([]);
      setSecondaryRegionRefillDisplayLen(0);
      secondaryRegionRefillRevealSigRef.current = "";
      return;
    }
    const langCodes = getRegionLanguageCodes([secondaryRegionKey]);
    const useIndianClientTaste = secondaryRegionKey === "indian";
    const secondaryRefillLangQuery =
      useIndianClientTaste || langCodes.length === 0
        ? ""
        : `&with_original_language=${langCodes.join("|")}`;
    const secondaryRefillLangAllow = useIndianClientTaste ? langCodes : null;
    const media = secondaryBlockStreamingTab === "movie" ? "movie" : "tv";
    let cancelled = false;
    secondaryRegionRefillRevealSigRef.current = "";
    setSecondaryRegionRefillLoading(true);
    setSecondaryRegionRefillDisplayLen(0);
    if (media === "movie") setSecondaryRegionRefillMovies([]);
    else setSecondaryRegionRefillTv([]);

    (async () => {
      const pool = await fetchStreamingPageProviderRefillPool(
        media,
        secondaryRegionStreamingProviderId,
        (partial) => {
          if (cancelled) return;
          const next = partial.slice(0, STREAMING_PAGE_PROVIDER_REFILL_CAP);
          if (media === "movie") setSecondaryRegionRefillMovies(next);
          else setSecondaryRegionRefillTv(next);
        },
        secondaryRegionPerServiceWatchRegion(secondaryRegionKey, secondaryRegionStreamingProviderId),
        secondaryRefillLangQuery,
        secondaryRefillLangAllow,
      );
      if (cancelled) return;
      if (media === "movie") setSecondaryRegionRefillMovies(pool);
      else setSecondaryRegionRefillTv(pool);
      setSecondaryRegionRefillLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [screen, secondaryRegionKey, secondaryRegionStreamingProviderId, secondaryBlockStreamingTab]);

  useEffect(() => {
    if (secondaryRegionStreamingProviderId == null) return;
    const poolF =
      secondaryBlockStreamingTab === "movie"
        ? secondaryRegionRefillMoviesFiltered
        : secondaryRegionRefillTvFiltered;
    const n = poolF.length;
    if (n === 0) {
      setSecondaryRegionRefillDisplayLen(0);
      return;
    }
    if (secondaryRegionRefillLoading) {
      setSecondaryRegionRefillDisplayLen((p) => Math.max(p, Math.min(SECONDARY_REGION_STREAM_REVEAL_FIRST, n)));
      return;
    }
    const sig = `${secondaryRegionKey}-${secondaryRegionStreamingProviderId}-${secondaryBlockStreamingTab}-${n}`;
    if (secondaryRegionRefillRevealSigRef.current === sig) return;
    secondaryRegionRefillRevealSigRef.current = sig;
    const cap = Math.min(n, STREAMING_PAGE_PROVIDER_REFILL_CAP);
    const first = Math.min(SECONDARY_REGION_STREAM_REVEAL_FIRST, cap);
    setSecondaryRegionRefillDisplayLen(first);
    const rest = SECONDARY_REGION_STREAM_REVEAL_STEPS
      .map((s) => Math.min(s, cap))
      .filter((s) => s > first);
    const uniq = [...new Set(rest)].sort((a, b) => a - b);
    const timers = [];
    let delay = 0;
    uniq.forEach((step) => {
      delay += 120;
      timers.push(setTimeout(() => setSecondaryRegionRefillDisplayLen(step), delay));
    });
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [
    secondaryRegionKey,
    secondaryRegionStreamingProviderId,
    secondaryBlockStreamingTab,
    secondaryRegionRefillLoading,
    secondaryRegionRefillMoviesFiltered,
    secondaryRegionRefillTvFiltered,
  ]);

  useEffect(() => {
    if (screen !== "secondary-region") {
      setSecondaryRegionAllServicesStreamDisplayLen(0);
      return;
    }
    if (secondaryBlockSegment !== SECONDARY_BLOCK_STREAMING) {
      setSecondaryRegionAllServicesStreamDisplayLen(0);
      return;
    }
    if (secondaryRegionStreamingProviderId != null) {
      setSecondaryRegionAllServicesStreamDisplayLen(0);
      return;
    }
    if (!user || !secondaryRegionKey || !V130_SECONDARY_REGION_IDS.includes(secondaryRegionKey)) {
      setSecondaryRegionAllServicesStreamDisplayLen(0);
      return;
    }
    const poolF =
      secondaryBlockStreamingTab === "movie"
        ? secondaryStreamingMovieRows
        : secondaryStreamingTvRows;
    const n = poolF.length;
    if (n === 0) {
      setSecondaryRegionAllServicesStreamDisplayLen(0);
      return;
    }
    if (!secondaryStripReady) return;
    const cap = Math.min(n, SECONDARY_REGION_STREAM_REVEAL_MAX);
    const first = Math.min(SECONDARY_REGION_STREAM_REVEAL_FIRST, cap);
    setSecondaryRegionAllServicesStreamDisplayLen(first);
    const rest = SECONDARY_REGION_STREAM_REVEAL_STEPS
      .map((s) => Math.min(s, cap))
      .filter((s) => s > first);
    const uniq = [...new Set(rest)].sort((a, b) => a - b);
    const timers = [];
    let delay = 0;
    uniq.forEach((step) => {
      delay += 120;
      timers.push(setTimeout(() => setSecondaryRegionAllServicesStreamDisplayLen(step), delay));
    });
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [
    screen,
    user,
    secondaryBlockSegment,
    secondaryRegionKey,
    secondaryBlockStreamingTab,
    secondaryRegionStreamingProviderId,
    secondaryStreamingMovieRows,
    secondaryStreamingTvRows,
    secondaryStripReady,
  ]);

  const whatsHotForRecs = useMemo(() => {
    if (!user || (!showGenreIds.length && !showRegionKeys.length)) return whatsHot;
    return whatsHot.filter(m => passesProfileFilters(m, showGenreIds, showRegionKeys));
  }, [whatsHot, user, showGenreIds, showRegionKeys]);

  const whatsHotRecsResolved = useMemo(() => {
    const fromMatch = matchData?.whatsHotRecs;
    if (fromMatch?.length) return fromMatch;
    return whatsHotForRecs.map((m) => tmdbOnlyRec(m));
  }, [matchData?.whatsHotRecs, whatsHotForRecs]);

  /** India Pulse ignores “Regions to show” (catalog is India; genres still apply) and orders by Languages to show first here. */
  const pulseTrendingForRecs = useMemo(() => {
    if (pulseCatalogRegion === "IN") {
      const rows = user && showGenreIds.length ? pulseTrending.filter((m) => passesShowGenresFilter(m, showGenreIds)) : pulseTrending;
      return orderPulseIndiaRowsForDisplay(rows, showLanguageFirst);
    }
    if (!user || (!showGenreIds.length && !showRegionKeys.length)) return pulseTrending;
    return pulseTrending.filter((m) => passesProfileFilters(m, showGenreIds, showRegionKeys));
  }, [pulseTrending, pulseCatalogRegion, user, showGenreIds, showRegionKeys, showLanguageFirst]);

  const pulsePopularForRecs = useMemo(() => {
    if (pulseCatalogRegion === "IN") {
      const rows = user && showGenreIds.length ? pulsePopular.filter((m) => passesShowGenresFilter(m, showGenreIds)) : pulsePopular;
      return orderPulseIndiaRowsForDisplay(rows, showLanguageFirst);
    }
    if (!user || (!showGenreIds.length && !showRegionKeys.length)) return pulsePopular;
    return pulsePopular.filter((m) => passesProfileFilters(m, showGenreIds, showRegionKeys));
  }, [pulsePopular, pulseCatalogRegion, user, showGenreIds, showRegionKeys, showLanguageFirst]);

  useEffect(() => {
    if (pulseCatalogRegion !== "IN") return;
    const shown = [...pulseTrendingForRecs, ...pulsePopularForRecs];
    if (shown.length === 0) return;
    setCatalogue((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const added = dedupeMediaRowsById(shown.filter((m) => m && !seen.has(m.id)));
      if (added.length === 0) return prev;
      return [...prev, ...added];
    });
  }, [pulseCatalogRegion, pulseTrendingForRecs, pulsePopularForRecs]);

  /** Follows the current strip order (India language order can change after predictions land). */
  const pulseTrendingRecsResolved = useMemo(() => {
    const byId = new Map((matchData?.pulseTrendingRecs || []).map((r) => [r?.movie?.id, r]));
    return pulseTrendingForRecs.map((m) => byId.get(m.id) || tmdbOnlyRec(m));
  }, [matchData?.pulseTrendingRecs, pulseTrendingForRecs]);

  const pulsePopularRecsResolved = useMemo(() => {
    const byId = new Map((matchData?.pulsePopularRecs || []).map((r) => [r?.movie?.id, r]));
    return pulsePopularForRecs.map((m) => byId.get(m.id) || tmdbOnlyRec(m));
  }, [matchData?.pulsePopularRecs, pulsePopularForRecs]);

  const inTheatersPagePopularForRecs = useMemo(() => {
    if (availabilityRegion === "IN") {
      if (!user || showGenreIds.length === 0) return inTheatersPopularRanked;
      return inTheatersPopularRanked.filter((m) => passesShowGenresFilter(m, showGenreIds));
    }
    if (!user || (!showGenreIds.length && !showRegionKeys.length)) return inTheatersPopularRanked;
    return inTheatersPopularRanked.filter((m) => passesProfileFilters(m, showGenreIds, showRegionKeys));
  }, [inTheatersPopularRanked, user, showGenreIds, showRegionKeys, availabilityRegion]);

  const inTheatersPagePopularRecsResolved = useMemo(() => {
    const byId = new Map((matchData?.inTheatersPagePopularRecs || []).map((r) => [r?.movie?.id, r]));
    return inTheatersPagePopularForRecs.map((m) => byId.get(m.id) || tmdbOnlyRec(m));
  }, [matchData?.inTheatersPagePopularRecs, inTheatersPagePopularForRecs]);

  /** V1.3.2: Union of secondary strip rows. **Indian** per-service streaming uses US majors + {@link SECONDARY_INDIAN_STREAMING_WATCH_REGION} for Indian OTT ids; other secondaries use {@link SECONDARY_AVAILABILITY_TMDB_REGION}. */
  const secondaryStripCatalogRows = useMemo(() => {
    if (secondaryRegionStreamingProviderId != null) {
      return dedupeMediaRowsById([
        ...secondaryTheaterRows,
        ...secondaryRegionRefillMoviesFiltered,
        ...secondaryRegionRefillTvFiltered,
      ]);
    }
    return dedupeMediaRowsById([...secondaryTheaterRows, ...secondaryStreamingMovieRows, ...secondaryStreamingTvRows]);
  }, [
    secondaryTheaterRows,
    secondaryStreamingMovieRows,
    secondaryStreamingTvRows,
    secondaryRegionStreamingProviderId,
    secondaryRegionRefillMoviesFiltered,
    secondaryRegionRefillTvFiltered,
  ]);

  /**
   * V1.3.4: When `secondary_region_key` is set, merge secondary shelf titles into the CF catalogue even if
   * “Regions to show” would exclude them (e.g. Hollywood-only + Indian secondary). Secondary rows ignore profile genre too.
   */
  const catalogueForRecs = useMemo(() => {
    const browsable = filterCatalogExcludedTitles(catalogue);
    if (!user) return browsable;
    const baseFiltered =
      !showGenreIds.length && !showRegionKeys.length
        ? browsable
        : browsable.filter((m) => passesProfileFilters(m, showGenreIds, showRegionKeys));

    if (!activeSecondaryRegionKey || !V130_SECONDARY_REGION_IDS.includes(activeSecondaryRegionKey)) {
      return baseFiltered;
    }

    const seen = new Set(baseFiltered.map((m) => m.id));
    const extras = [];
    for (const m of secondaryStripCatalogRows) {
      if (seen.has(m.id) || isCatalogExcludedTitle(m)) continue;
      seen.add(m.id);
      extras.push(m);
    }
    return extras.length === 0 ? baseFiltered : [...baseFiltered, ...extras];
  }, [catalogue, user, showGenreIds, showRegionKeys, activeSecondaryRegionKey, secondaryStripCatalogRows]);

  /** For `?detail=` deep links: resolve media id once catalogue / strips are hydrated. */
  const movieLookupById = useMemo(() => {
    const map = new Map();
    const add = (rows) => {
      for (const m of rows || []) {
        if (m?.id) map.set(m.id, m);
      }
    };
    add(catalogue);
    add(watchlist);
    add(catalogueForRecs);
    add(inTheatersForRecs);
    add(streamingMoviesForRecs);
    add(streamingTVForRecs);
    add(secondaryStripCatalogRows);
    add(whatsHotForRecs);
    add(pulseTrendingForRecs);
    add(pulsePopularForRecs);
    add(inTheatersPagePopularForRecs);
    return map;
  }, [catalogue, watchlist, catalogueForRecs, inTheatersForRecs, streamingMoviesForRecs, streamingTVForRecs, secondaryStripCatalogRows, whatsHotForRecs, pulseTrendingForRecs, pulsePopularForRecs, inTheatersPagePopularForRecs]);

  const circleDetailHydrateIds = useMemo(() => {
    if (screen !== "circle-detail") return [];
    let titles = [];
    if (circleRatingsView === "recent" && Array.isArray(circleStripPayload?.titles)) {
      titles = circleStripPayload.titles;
    } else if (circleRatingsView === "all" && Array.isArray(circleGridAllPayload?.titles)) {
      titles = circleGridAllPayload.titles;
    } else if (circleRatingsView === "top" && Array.isArray(circleGridTopPayload?.titles)) {
      titles = circleGridTopPayload.titles;
    }
    const out = [];
    for (const t of titles) {
      const id = `${String(t.media_type)}-${Number(t.tmdb_id)}`;
      if (movieLookupById.has(id)) continue;
      if (circleStripExtraMovies.has(id)) continue;
      if (peekCircleTmdbHydrateCache(id)) continue;
      out.push({ id, media_type: t.media_type, tmdb_id: t.tmdb_id });
    }
    return out;
  }, [
    screen,
    circleRatingsView,
    circleStripPayload,
    circleGridAllPayload,
    circleGridTopPayload,
    movieLookupById,
    circleStripExtraMovies,
    circleTmdbHydrateTick,
  ]);

  useEffect(() => {
    if (screen !== "circle-detail" || circleDetailHydrateIds.length === 0) return;
    let cancelled = false;
    (async () => {
      const fetched = new Map();
      for (let i = 0; i < circleDetailHydrateIds.length; i += 8) {
        const chunk = circleDetailHydrateIds.slice(i, i + 8);
        await Promise.all(
          chunk.map(async (item) => {
            const raw = await fetchTMDB(`/${item.media_type}/${item.tmdb_id}?language=en-US`);
            if (cancelled || isTmdbApiErrorPayload(raw) || raw?.id == null) return;
            fetched.set(item.id, normalizeTMDBItem(raw, item.media_type));
          }),
        );
      }
      if (!cancelled && fetched.size) {
        mergeCircleTmdbHydrateCache(fetched);
        setCircleTmdbHydrateTick((x) => x + 1);
        setCircleStripExtraMovies((prev) => new Map([...prev, ...fetched]));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [screen, circleDetailHydrateIds]);

  /** Secondary region strip: TMDB fallback until `matchData.secondaryRecs` fills from `predict_cached`. */
  const secondaryStripRecsResolved = useMemo(() => {
    const fromMatch = matchData?.secondaryRecs;
    if (fromMatch?.length) {
      const byId = Object.fromEntries(fromMatch.map((r) => [r.movie.id, r]));
      return secondaryStripCatalogRows.map((m) => byId[m.id] ?? tmdbOnlyRec(m));
    }
    return secondaryStripCatalogRows.map((m) => tmdbOnlyRec(m));
  }, [matchData?.secondaryRecs, secondaryStripCatalogRows]);
  /** V1.3.2: Raw rows for the active In theaters / Streaming → Movies|Series tab. */
  const secondaryActiveRawRows = useMemo(() => {
    if (secondaryBlockSegment === SECONDARY_BLOCK_THEATERS) return secondaryTheaterRows;
    if (secondaryRegionStreamingProviderId == null) {
      const rows =
        secondaryBlockStreamingTab === "movie"
          ? secondaryStreamingMovieRows
          : secondaryStreamingTvRows;
      const k = Math.min(
        rows.length,
        secondaryRegionAllServicesStreamDisplayLen,
        SECONDARY_REGION_STREAM_REVEAL_MAX,
      );
      return rows.slice(0, k);
    }
    const cap = Math.min(secondaryRegionRefillDisplayLen, STREAMING_PAGE_PROVIDER_REFILL_CAP);
    return secondaryBlockStreamingTab === "movie"
      ? secondaryRegionRefillMoviesFiltered.slice(0, cap)
      : secondaryRegionRefillTvFiltered.slice(0, cap);
  }, [
    secondaryBlockSegment,
    secondaryBlockStreamingTab,
    secondaryTheaterRows,
    secondaryStreamingMovieRows,
    secondaryStreamingTvRows,
    secondaryRegionStreamingProviderId,
    secondaryRegionRefillMoviesFiltered,
    secondaryRegionRefillTvFiltered,
    secondaryRegionRefillDisplayLen,
    secondaryRegionAllServicesStreamDisplayLen,
  ]);
  /** V1.3.3: Fixed cap per tab — no Load more (tabs replace pagination). */
  const secondaryStripRecsVisible = useMemo(() => {
    const byId = Object.fromEntries(secondaryStripRecsResolved.map((r) => [r.movie.id, r]));
    return secondaryActiveRawRows
      .slice(0, SECONDARY_STRIP_TAB_CAP)
      .map((m) => byId[m.id] ?? tmdbOnlyRec(m));
  }, [secondaryActiveRawRows, secondaryStripRecsResolved]);
  /** Indian page shows theaters and streaming together, so each list is resolved on its own. */
  const secondaryTheaterRecsVisible = useMemo(() => {
    const byId = Object.fromEntries(secondaryStripRecsResolved.map((r) => [r.movie.id, r]));
    return secondaryTheaterRows
      .slice(0, SECONDARY_STRIP_TAB_CAP)
      .map((m) => byId[m.id] ?? tmdbOnlyRec(m));
  }, [secondaryTheaterRows, secondaryStripRecsResolved]);
  const secondaryStreamingRecsVisible = useMemo(() => {
    let rows;
    if (secondaryRegionStreamingProviderId == null) {
      const pool =
        secondaryBlockStreamingTab === "movie" ? secondaryStreamingMovieRows : secondaryStreamingTvRows;
      const k = Math.min(pool.length, secondaryRegionAllServicesStreamDisplayLen, SECONDARY_REGION_STREAM_REVEAL_MAX);
      rows = pool.slice(0, k);
    } else {
      const cap = Math.min(secondaryRegionRefillDisplayLen, STREAMING_PAGE_PROVIDER_REFILL_CAP);
      rows =
        secondaryBlockStreamingTab === "movie"
          ? secondaryRegionRefillMoviesFiltered.slice(0, cap)
          : secondaryRegionRefillTvFiltered.slice(0, cap);
    }
    const byId = Object.fromEntries(secondaryStripRecsResolved.map((r) => [r.movie.id, r]));
    return rows.slice(0, SECONDARY_STRIP_TAB_CAP).map((m) => byId[m.id] ?? tmdbOnlyRec(m));
  }, [
    secondaryBlockStreamingTab,
    secondaryStreamingMovieRows,
    secondaryStreamingTvRows,
    secondaryRegionStreamingProviderId,
    secondaryRegionRefillMoviesFiltered,
    secondaryRegionRefillTvFiltered,
    secondaryRegionRefillDisplayLen,
    secondaryRegionAllServicesStreamDisplayLen,
    secondaryStripRecsResolved,
  ]);

  /**
   * Global CF hydration: `your_picks_page` + optional `predict_cached` overlay for rec ids.
   * **Not** gated on `screen` — Discover / In Theaters / etc. used to skip this entirely, so the
   * Network tab showed only `predict_cached` (strips + detail) and `recommendations` / overlays never filled.
   *
   * **Catalogue:** prefer `catalogueForRecs` (profile + secondary merge, v5.3.0). If filters make it
   * empty while bootstrap `catalogue` still has titles, fall back — otherwise the effect never runs.
   */
  useEffect(() => {
    if (!user) {
      setMatchData(null);
      setMatchLoading(false);
      return;
    }
    if (!ratingsHistoryReady) return;
    const hasRatings = Object.keys(userRatings).length > 0;
    const catalogueForMatch =
      Array.isArray(catalogueForRecs) && catalogueForRecs.length > 0
        ? catalogueForRecs
        : filterCatalogExcludedTitles(catalogue);
    const hasCatalogue = catalogueForMatch.length > 0;
    if (!hasRatings || !hasCatalogue) {
      setMatchLoading(false);
      return;
    }

    let cancelled = false;
    setMatchLoading(true);
    /** Short debounce only — coalesces rapid catalogue/ratings churn without the old 350ms “blank Your Picks” gap. */
    const t = setTimeout(async () => {
      try {
        const yourPicksResult = await invokeMatch({
          action: "your_picks_page",
          userRatings,
          catalogue: catalogueForMatch,
          topPickOffset,
        });
        let data = unwrapMatchFunctionData(yourPicksResult.data);
        let { error } = yourPicksResult;
        if (error) {
          logMatchInvokeFailure("your_picks_page", yourPicksResult);
          const msg = String(error?.message ?? "");
          const shouldFallBack = /Unknown action|not found|404/i.test(msg);
          console.warn("match your_picks_page:", msg);
          if (shouldFallBack) {
            const ro = await invokeMatch({
              action: "recommendations_only",
              userRatings,
              catalogue: catalogueForMatch,
              topPickOffset,
            });
            data = unwrapMatchFunctionData(ro.data);
            error = ro.error;
            if (error) {
              const msg2 = String(error?.message ?? "");
              const shouldUseLegacyFull = /Unknown action|not found|404/i.test(msg2);
              console.warn("match recommendations_only:", msg2);
              if (shouldUseLegacyFull) {
                const full = await invokeMatch({
                  action: "full",
                  omitStripRecs: true,
                  userRatings,
                  catalogue: catalogueForMatch,
                  inTheaters: inTheatersForRecs,
                  streamingMovies: streamingMoviesForRecs,
                  streamingTV: streamingTVForRecs,
                  topPickOffset,
                });
                data = unwrapMatchFunctionData(full.data);
                error = full.error;
              } else {
                error = null;
                data = { recommendations: [] };
              }
            }
          }
        }
        if (cancelled) return;
        if (error) {
          console.warn("match function fallback full:", error.message);
          setMatchData((prev) => {
            if (
              prev &&
              typeof prev === "object" &&
              (prev.theaterRecs?.length ||
                prev.whatsHotRecs?.length ||
                prev.pulseTrendingRecs?.length ||
                prev.pulsePopularRecs?.length ||
                prev.inTheatersPagePopularRecs?.length ||
                prev.streamingMovieRecs?.length ||
                prev.streamingTvRecs?.length ||
                prev.secondaryRecs?.length)
            ) {
              return prev;
            }
            return null;
          });
          return;
        }
        const nextRecs = Array.isArray(data?.recommendations) ? data.recommendations : [];
        const nextPredictions =
          data?.predictions && typeof data.predictions === "object" ? data.predictions : null;
        let mergedYourPicksPredictions =
          nextPredictions && typeof nextPredictions === "object" ? { ...nextPredictions } : {};

        if (cancelled) return;
        const overlayIds = new Set();
        for (const r of nextRecs) if (r?.movie?.id) overlayIds.add(r.movie.id);
        /** Skip ids `your_picks_page` already hydrated from `user_title_predictions` — avoids a second heavy `predict_cached` batch. */
        const idList = [...overlayIds]
          .filter((id) => !predictionMapLookup(mergedYourPicksPredictions, id))
          .slice(0, YOUR_PICKS_PREDICT_CACHED_CAP);
        if (idList.length > 0) {
          const predResult = await invokeMatch({
            action: "predict_cached",
            userRatings,
            titles: idList,
          });
          const predPayload = unwrapMatchFunctionData(predResult.data);
          const predErr = predResult.error;
          if (predErr) logMatchInvokeFailure("predict_cached (your picks overlay)", predResult);
          if (
            !cancelled &&
            !predErr &&
            predPayload?.predictions &&
            typeof predPayload.predictions === "object"
          ) {
            mergedYourPicksPredictions = mergeNonNullPredictions(
              mergedYourPicksPredictions,
              predPayload.predictions,
            );
          }
        }

        if (cancelled) return;
        setMatchData((prev) => ({
          ...(prev && typeof prev === "object" ? prev : {}),
          recommendations: nextRecs,
          /** Always set (even `{}`) so stale id→pred entries cannot overlay the wrong strip after a refresh. */
          yourPicksPredictions: mergedYourPicksPredictions,
        }));
      } catch (e) {
        if (!cancelled) console.error(e);
      } finally {
        if (!cancelled) setMatchLoading(false);
      }
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(t);
      setMatchLoading(false);
    };
  }, [
    user,
    userRatings,
    catalogue,
    catalogueForRecs,
    topPickOffset,
    inTheatersForRecs,
    streamingMoviesForRecs,
    streamingTVForRecs,
    ratingsHistoryReady,
  ]);

  /** Page-local `predict_cached` for strips on the active screen only (no `your_picks_page` here). */
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const hasRatings = Object.keys(userRatings).length > 0;

      async function predictStripThenMerge(movieRows, matchKey, preserveTmdbOrder = false) {
        const ids = movieRows.map((m) => m.id).filter(Boolean);
        if (ids.length === 0 || !hasRatings) return;
        const predResult = await invokeMatch({
          action: "predict_cached",
          userRatings,
          titles: ids,
        });
        const predPayload = unwrapMatchFunctionData(predResult.data);
        const predErr = predResult.error;
        if (predErr) logMatchInvokeFailure(`predict_cached (${matchKey})`, predResult);
        if (cancelled || predErr || !predPayload?.predictions) return;
        const recs = preserveTmdbOrder
          ? recsFromPredictionMapInOrder(movieRows, predPayload.predictions)
          : recsFromPredictionMap(movieRows, predPayload.predictions);
        setMatchData((prev) => ({
          ...(prev && typeof prev === "object" ? prev : {}),
          [matchKey]: recs,
        }));
      }

      try {
        if (screen === "in-theaters") {
          await predictStripThenMerge(inTheatersForRecs, "theaterRecs", true);
          await predictStripThenMerge(inTheatersPagePopularForRecs, "inTheatersPagePopularRecs", true);
        }
        if (screen === "secondary-region") {
          await predictStripThenMerge(secondaryStripCatalogRows, "secondaryRecs");
        }
        if (screen === "pulse") {
          await predictStripThenMerge(pulseTrendingForRecs, "pulseTrendingRecs", true);
          await predictStripThenMerge(pulsePopularForRecs, "pulsePopularRecs", true);
        }
        if (screen === "streaming-page") {
          await predictStripThenMerge(streamingMoviesForPredict, "streamingMovieRecs", true);
          await predictStripThenMerge(streamingTVForPredict, "streamingTvRecs", true);
        }
      } catch (e) {
        if (!cancelled) console.error(e);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [
    user,
    userRatings,
    inTheatersForRecs,
    inTheatersPagePopularForRecs,
    pulseTrendingForRecs,
    pulsePopularForRecs,
    streamingMoviesForPredict,
    streamingTVForPredict,
    secondaryStripCatalogRows,
    screen,
  ]);

  useEffect(() => {
    if (screen !== "loading-catalogue" || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const { ratingCount, availabilityRegion: savedRegion, showLanguageFirst: savedLangFirst } = await loadUserData();
        if (cancelled) return;
        const { data: authData } = await supabase.auth.getUser();
        const { data: sess } = await supabase.auth.getSession();
        const meta = authData?.user?.user_metadata ?? sess?.session?.user?.user_metadata;
        const raw = meta?.onboarding_complete;
        const flaggedDone = raw === true || raw === "true";
        const onboardingDone = flaggedDone || ratingCount > 0; /* ratings = legacy accounts */
        if (!onboardingDone) {
          onboardingRouteRef.current = { savedRegion, savedLangFirst };
          setHomeFeedReady(true);
          return;
        }
        setScreen(weekendHomeScreen());
        setNavTab("home");
        scheduleNativeShellViewportReset();
      } catch (e) {
        console.warn("Post-login routing failed:", e);
        if (!cancelled) {
          onboardingRouteRef.current = { savedRegion: "US", savedLangFirst: [] };
          setHomeFeedReady(true);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [screen, user]);

  useEffect(() => {
    if (screen !== "loading-catalogue" || !user || !homeFeedReady || !catalogueBootstrapDone) return;
    const route = onboardingRouteRef.current;
    if (!route) return;
    onboardingRouteRef.current = null;
    setObStep(0);
    setCinemaPreference(null);
    setOtherCinema(null);
    setObCuratedDeck(false);
    setObCatalogue(catalogue);
    setObRegion(route.savedRegion);
    setObLangFirst(route.savedRegion === "IN" ? route.savedLangFirst : []);
    setScreen("pref-region");
  }, [screen, user, homeFeedReady, catalogueBootstrapDone, catalogue]);

  useEffect(() => {
    if (!user) {
      offeredPostOnboardingHelpRef.current = false;
      setPostOnboardingHelpOpen(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const meta = user.user_metadata ?? {};
    const helpSeen = meta.help_post_onboarding_seen === true || meta.help_post_onboarding_seen === "true";
    if (helpSeen) return;
    const onboardingDone =
      meta.onboarding_complete === true ||
      meta.onboarding_complete === "true" ||
      Object.keys(userRatings).length > 0;
    if (!onboardingDone) return;
    if (screen !== "circles" && screen !== "new-this-week") return;
    if (offeredPostOnboardingHelpRef.current) return;
    offeredPostOnboardingHelpRef.current = true;
    setPostOnboardingHelpStep(1);
    setPostOnboardingHelpOpen(true);
  }, [user, screen, userRatings]);

  useEffect(() => {
    const waiting =
      screen === "loading-catalogue" ||
      (screen === "splash" && !(publicLandingReady && !user));
    if (!waiting) {
      setStartupStalled(false);
      return;
    }
    const t = setTimeout(() => setStartupStalled(true), STARTUP_COVER_MAX_MS);
    return () => clearTimeout(t);
  }, [screen, publicLandingReady, user]);

  /** Re-merge watchlist when catalogue grows (streaming, search) so posters resolve from full movie rows. */
  useEffect(() => {
    if (!user || catalogue.length === 0) return;
    let cancelled = false;
    (async () => {
      const { data: watchlistData } = await supabase
        .from("watchlist")
        .select("*")
        .eq("user_id", user.id)
        .order("sort_index", { ascending: true });
      if (cancelled || !watchlistData?.length) return;
      setWatchlist(buildWatchlistFromRows(watchlistData, catalogue));
    })();
    return () => { cancelled = true; };
  }, [user, catalogue]);

  /**
   * Rated list uses `catalogue` metadata; hydrate missing rated ids from TMDB so
   * Profile "Rated N" and visible rated titles stay in sync across sessions.
   */
  useEffect(() => {
    if (!user || !homeFeedReady) return;
    const known = new Set(catalogue.map((m) => m.id));
    const missing = Object.keys(userRatings).filter((id) => (
      !known.has(id) && !attemptedRatedHydrationRef.current.has(id)
    ));
    if (missing.length === 0) return;

    const targets = missing.slice(0, 60);
    targets.forEach((id) => attemptedRatedHydrationRef.current.add(id));

    let cancelled = false;
    (async () => {
      const settled = await Promise.allSettled(
        targets.map(async (id) => {
          const [type, tmdbRaw] = id.split("-");
          const tmdbId = Number(tmdbRaw);
          if ((type !== "movie" && type !== "tv") || !Number.isFinite(tmdbId)) return null;
          const data = await fetchTMDB(`/${type}/${tmdbId}?language=en-US`);
          if (!data || data.success === false || !Number.isFinite(Number(data.id))) return null;
          return normalizeTMDBItem(data, type);
        }),
      );
      if (cancelled) return;
      const fetched = settled
        .filter((r) => r.status === "fulfilled" && r.value)
        .map((r) => r.value);
      if (fetched.length === 0) return;
      setCatalogue((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const added = fetched.filter((m) => !seen.has(m.id));
        if (added.length === 0) return prev;
        return [...prev, ...added];
      });
    })();
    return () => { cancelled = true; };
  }, [user, userRatings, catalogue, homeFeedReady]);

  async function invokeMatch(body) {
    function decodeJwtPayload(token) {
      const parts = String(token ?? "").split(".");
      if (parts.length !== 3) return null;
      try {
        const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
        const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
        return JSON.parse(atob(padded));
      } catch {
        return null;
      }
    }

    function isSupabaseAccessToken(token) {
      const payload = decodeJwtPayload(token);
      if (!payload || typeof payload !== "object") return false;
      const iss = String(payload.iss ?? "");
      const aud = String(payload.aud ?? "");
      const role = String(payload.role ?? "");
      const sub = String(payload.sub ?? "");
      const hasAuthShape =
        (aud === "authenticated" || aud === "anon") &&
        (role === "authenticated" || role === "anon") &&
        sub.length > 0;
      return hasAuthShape && iss.includes("/auth/v1");
    }

    async function callMatchWithAccessToken(token) {
      const t = String(token ?? "").trim();
      if (!t) return { data: null, error: { message: "No auth session token available" } };
      return supabase.functions.invoke("match", {
        headers: { Authorization: `Bearer ${t}` },
        body,
      });
    }

    let { data: sessWrap } = await supabase.auth.getSession();
    let session = sessWrap?.session;
    if (!session?.access_token) {
      return { data: null, error: { message: "No auth session token available" } };
    }
    if (!isSupabaseAccessToken(session.access_token)) {
      const { data: ref, error: refErr } = await supabase.auth.refreshSession();
      if (!refErr && ref?.session?.access_token) session = ref.session;
    }
    if (!session?.access_token || !isSupabaseAccessToken(session.access_token)) {
      return {
        data: null,
        error: {
          message:
            "Auth session token is not a Supabase access token. Sign out/in and retry.",
        },
      };
    }

    /** `getSession()` can return an expired JWT; gateway + Edge `getUser()` then respond 401 Invalid JWT. */
    const expMs = session.expires_at ? session.expires_at * 1000 : 0;
    if (!expMs || expMs < Date.now() + 120_000) {
      const { data: ref, error: refErr } = await supabase.auth.refreshSession();
      if (!refErr && ref?.session?.access_token) session = ref.session;
    }

    let result = await callMatchWithAccessToken(session.access_token);
    const e = result.error;
    const is401 =
      e?.name === "FunctionsHttpError" &&
      typeof e.context?.status === "number" &&
      e.context.status === 401;
    if (is401) {
      const { data: ref2, error: refErr2 } = await supabase.auth.refreshSession();
      if (!refErr2 && ref2?.session?.access_token) {
        result = await callMatchWithAccessToken(ref2.session.access_token);
      }
    }
    return result;
  }

  async function loadUserData() {
    if (!user) return { ratingCount: 0 };
    const ratingsQuery = supabase
      .from("ratings")
      .select("tmdb_id, media_type, score, score_from_seasons")
      .eq("user_id", user.id)
      .order("media_type", { ascending: true })
      .order("tmdb_id", { ascending: true })
      .range(0, RATINGS_PAGE_SIZE - 1);
    const seasonQuery = supabase
      .from("season_ratings")
      .select("tmdb_id, season_number, score")
      .eq("user_id", user.id)
      .order("tmdb_id", { ascending: true })
      .order("season_number", { ascending: true })
      .range(0, RATINGS_PAGE_SIZE - 1);
    const reviewQuery = supabase
      .from("rating_reviews")
      .select("tmdb_id, media_type, season_number, body")
      .eq("user_id", user.id)
      .order("media_type", { ascending: true })
      .order("tmdb_id", { ascending: true })
      .order("season_number", { ascending: true })
      .range(0, RATINGS_PAGE_SIZE - 1);
    const [{ data: ratingsData }, { data: watchlistData }, { data: seasonData, error: seasonErr }, { data: reviewData, error: reviewErr }] = await Promise.all([
      ratingsQuery,
      supabase.from("watchlist").select("*").eq("user_id", user.id).order("sort_index", { ascending: true }),
      seasonQuery,
      reviewQuery,
    ]);
    if (seasonErr) console.warn(`Could not read season scores (apply 20260925120000): ${seasonErr.message}`);
    if (reviewErr) console.warn(`Could not read reviews (apply 20261120190000): ${reviewErr.message}`);
    ratingRowsRef.current = ratingsData || [];
    seasonRowsRef.current = seasonErr ? [] : (seasonData || []);
    reviewRowsRef.current = reviewErr ? [] : (reviewData || []);
    if (ratingsData) {
      const { wholeMap, seasonMap, ratingsMap } = mapsFromRatingRows(ratingRowsRef.current, seasonRowsRef.current);
      ratingsSnapshotRef.current = { ratings: ratingsMap, show: wholeMap, seasons: seasonMap };
      setUserShowRatings(wholeMap);
      setUserSeasonRatings(seasonMap);
      setUserRatings(ratingsMap);
    }
    const reviewMaps = mapsFromReviewRows(reviewRowsRef.current);
    reviewSnapshotRef.current = reviewMaps;
    setUserTitleReviews(reviewMaps.titles);
    setUserSeasonReviews(reviewMaps.seasons);
    const ratingsFull = (ratingsData?.length ?? 0) >= RATINGS_PAGE_SIZE;
    const seasonsFull = !seasonErr && (seasonData?.length ?? 0) >= RATINGS_PAGE_SIZE;
    const reviewsFull = !reviewErr && (reviewData?.length ?? 0) >= RATINGS_PAGE_SIZE;
    ratingsBackfillFromRef.current = {
      ratingsFrom: ratingsFull ? RATINGS_PAGE_SIZE : null,
      seasonsFrom: seasonsFull ? RATINGS_PAGE_SIZE : null,
      reviewsFrom: reviewsFull ? RATINGS_PAGE_SIZE : null,
    };
    setRatingsHistoryReady(!ratingsFull && !seasonsFull && !reviewsFull);
    if (watchlistData?.length) {
      setWatchlist(buildWatchlistFromRows(watchlistData, catalogue));
    }

    let { data: profileRow, error: profileErr } = await supabase
      .from("profiles")
      .select("name, streaming_provider_ids, show_genre_ids, show_region_keys, secondary_region_key, availability_region, show_language_first")
      .eq("id", user.id)
      .maybeSingle();
    if (profileErr) {
      const fallback = await supabase
        .from("profiles")
        .select("name, streaming_provider_ids, show_genre_ids, show_region_keys, secondary_region_key")
        .eq("id", user.id)
        .maybeSingle();
      profileRow = fallback.data;
      console.warn(
        fallback.error
          ? `Could not read profile: ${fallback.error.message}`
          : `Profile market columns missing; apply 20260924120000 (${profileErr.message})`,
      );
    }
    const allowedRegions = new Set(PROFILE_REGION_OPTIONS.map(o => o.id));
    setSelectedStreamingProviderIds(
      Array.isArray(profileRow?.streaming_provider_ids)
        ? profileRow.streaming_provider_ids.filter(n => typeof n === "number")
        : [],
    );
    setShowGenreIds(
      Array.isArray(profileRow?.show_genre_ids)
        ? profileRow.show_genre_ids.filter(n => typeof n === "number")
        : [],
    );
    setShowRegionKeys(
      Array.isArray(profileRow?.show_region_keys)
        ? profileRow.show_region_keys.filter(k => typeof k === "string" && allowedRegions.has(k))
        : [],
    );
    const sk = profileRow?.secondary_region_key;
    setSecondaryRegionKey(
      typeof sk === "string" && V130_SECONDARY_REGION_IDS.includes(sk) ? sk : null,
    );
    const allowedAvailability = new Set(AVAILABILITY_REGION_OPTIONS.map(o => o.id));
    const allowedLangFirst = new Set(SHOW_LANGUAGE_FIRST_OPTIONS.map(o => o.id));
    const ar = profileRow?.availability_region;
    const loadedRegion = typeof ar === "string" && allowedAvailability.has(ar) ? ar : "US";
    const loadedLangFirst = Array.isArray(profileRow?.show_language_first)
      ? profileRow.show_language_first.filter(k => typeof k === "string" && allowedLangFirst.has(k))
      : [];
    setAvailabilityRegion(loadedRegion);
    setShowLanguageFirst(loadedLangFirst);
    const profName = profileRow?.name;
    setProfileName(
      typeof profName === "string" && profName.trim() ? profName.trim() : "",
    );
    return {
      ratingCount: ratingsData?.length ?? 0,
      availabilityRegion: loadedRegion,
      showLanguageFirst: loadedLangFirst,
    };
  }

  useEffect(() => {
    if (!user || !homeFeedReady || ratingsHistoryReady) return undefined;
    const uid = user.id;
    const { ratingsFrom, seasonsFrom, reviewsFrom } = ratingsBackfillFromRef.current;
    let cancelled = false;
    (async () => {
      try {
        async function restOf(table, select, orders, from) {
          if (from == null) return [];
          const rows = [];
          let offset = from;
          while (!cancelled) {
            let query = supabase.from(table).select(select).eq("user_id", uid);
            for (const column of orders) query = query.order(column, { ascending: true });
            const { data, error } = await query.range(offset, offset + RATINGS_PAGE_SIZE - 1);
            if (error) throw error;
            const page = data || [];
            rows.push(...page);
            if (page.length < RATINGS_PAGE_SIZE) break;
            offset += RATINGS_PAGE_SIZE;
          }
          return rows;
        }
        const [moreRatings, moreSeasons, moreReviews] = await Promise.all([
          restOf("ratings", "tmdb_id, media_type, score, score_from_seasons", ["media_type", "tmdb_id"], ratingsFrom),
          restOf("season_ratings", "tmdb_id, season_number, score", ["tmdb_id", "season_number"], seasonsFrom),
          restOf("rating_reviews", "tmdb_id, media_type, season_number, body", ["media_type", "tmdb_id", "season_number"], reviewsFrom),
        ]);
        if (cancelled) return;
        ratingRowsRef.current = [...ratingRowsRef.current, ...moreRatings];
        seasonRowsRef.current = [...seasonRowsRef.current, ...moreSeasons];
        reviewRowsRef.current = [...reviewRowsRef.current, ...moreReviews];
        const { wholeMap, seasonMap, ratingsMap } = mapsFromRatingRows(ratingRowsRef.current, seasonRowsRef.current);
        const snap = ratingsSnapshotRef.current;
        setUserShowRatings((prev) => mergeMapPreservingEdits(wholeMap, prev, snap.show));
        setUserSeasonRatings((prev) => mergeMapPreservingEdits(seasonMap, prev, snap.seasons));
        setUserRatings((prev) => mergeMapPreservingEdits(ratingsMap, prev, snap.ratings));
        ratingsSnapshotRef.current = { ratings: ratingsMap, show: wholeMap, seasons: seasonMap };
        const reviewMaps = mapsFromReviewRows(reviewRowsRef.current);
        const reviewSnap = reviewSnapshotRef.current;
        setUserTitleReviews((prev) => mergeMapPreservingEdits(reviewMaps.titles, prev, reviewSnap.titles));
        setUserSeasonReviews((prev) => mergeMapPreservingEdits(reviewMaps.seasons, prev, reviewSnap.seasons));
        reviewSnapshotRef.current = reviewMaps;
      } catch (e) {
        console.warn("Could not finish reading ratings:", e?.message || e);
      } finally {
        if (!cancelled) setRatingsHistoryReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, homeFeedReady, ratingsHistoryReady]);

  /** Persisted on auth user so sign-in / new tab can skip onboarding after first completion. */
  async function markOnboardingComplete() {
    if (!user) return;
    try {
      const { data, error } = await supabase.auth.updateUser({ data: { onboarding_complete: true } });
      if (error) {
        console.warn("Could not persist onboarding flag:", error.message);
        return;
      }
      const u = data?.user;
      if (u) setUser(u);
    } catch (e) {
      console.warn("Could not persist onboarding flag:", e);
    }
  }

  async function markPostOnboardingHelpSeen() {
    if (!user) return;
    try {
      const { data, error } = await supabase.auth.updateUser({ data: { help_post_onboarding_seen: true } });
      if (error) console.warn("Could not persist help tour flag:", error.message);
      const u = data?.user;
      if (u) setUser(u);
    } catch (e) {
      console.warn("Could not persist help tour flag:", e);
    }
  }

  async function persistStreamingProviders(ids) {
    if (!user) return;
    const clean = [...new Set(ids.filter(n => typeof n === "number"))].sort((a, b) => a - b);
    setSelectedStreamingProviderIds(clean);
    setProfileSettingsError("");
    const { error } = await supabase
      .from("profiles")
      .update({ streaming_provider_ids: clean })
      .eq("id", user.id);
    if (error) {
      setProfileSettingsError(`Could not save streaming services: ${error.message}`);
      console.warn("Could not save streaming providers to profile:", error.message);
    }
  }

  async function persistShowGenreIds(ids) {
    if (!user) return;
    const clean = [...new Set(ids.filter(n => typeof n === "number"))].sort((a, b) => a - b);
    setShowGenreIds(clean);
    setProfileSettingsError("");
    const { error } = await supabase
      .from("profiles")
      .update({ show_genre_ids: clean })
      .eq("id", user.id);
    if (error) {
      setProfileSettingsError(`Could not save genres: ${error.message}`);
      console.warn("Could not save genre preferences:", error.message);
    }
  }

  async function persistShowRegionKeys(keys) {
    if (!user) return;
    const allowed = new Set(PROFILE_REGION_OPTIONS.map(o => o.id));
    const clean = [...new Set(keys.filter(k => typeof k === "string" && allowed.has(k)))].sort();
    setShowRegionKeys(clean);
    setProfileSettingsError("");
    const { error } = await supabase
      .from("profiles")
      .update({ show_region_keys: clean })
      .eq("id", user.id);
    if (error) {
      setProfileSettingsError(`Could not save regions: ${error.message}`);
      console.warn("Could not save region preferences:", error.message);
    }
  }

  /** V1.3.0: Single secondary market for home Region strip; `null` hides the strip. */
  async function persistSecondaryRegionKey(key) {
    if (!user) return;
    const clean = key != null && V130_SECONDARY_REGION_IDS.includes(key) ? key : null;
    setProfileSettingsError("");
    const { error } = await supabase
      .from("profiles")
      .update({ secondary_region_key: clean })
      .eq("id", user.id);
    if (error) {
      setProfileSettingsError(`Could not save secondary region: ${error.message}`);
      console.warn("Could not save secondary_region_key:", error.message);
      return;
    }
    setSecondaryRegionKey(clean);
  }

  async function persistAvailabilityRegion(region) {
    if (!user) return;
    const allowed = new Set(AVAILABILITY_REGION_OPTIONS.map(o => o.id));
    const clean = allowed.has(region) ? region : "US";
    if (clean !== "IN" && showLanguageFirst.length > 0) await persistShowLanguageFirst([]);
    if (clean === availabilityRegion) return;
    setAvailabilityRegion(clean);
    setProfileSettingsError("");
    const { error } = await supabase
      .from("profiles")
      .update({ availability_region: clean })
      .eq("id", user.id);
    if (error) {
      setProfileSettingsError(`Could not save where you watch: ${error.message}`);
      console.warn("Could not save availability_region:", error.message);
    }
  }

  async function persistShowLanguageFirst(keys) {
    if (!user) return;
    const allowed = new Set(SHOW_LANGUAGE_FIRST_OPTIONS.map(o => o.id));
    const clean = [...new Set(keys.filter(k => typeof k === "string" && allowed.has(k)))].sort();
    setShowLanguageFirst(clean);
    setProfileSettingsError("");
    const { error } = await supabase
      .from("profiles")
      .update({ show_language_first: clean })
      .eq("id", user.id);
    if (error) {
      setProfileSettingsError(`Could not save languages to show first: ${error.message}`);
      console.warn("Could not save show_language_first:", error.message);
    }
  }

  function toggleShowLanguageFirst(code) {
    const has = showLanguageFirst.includes(code);
    const next = has ? showLanguageFirst.filter(id => id !== code) : [...showLanguageFirst, code].sort();
    persistShowLanguageFirst(next);
  }

  function toggleShowGenre(genreId) {
    const has = showGenreIds.includes(genreId);
    const next = has ? showGenreIds.filter(id => id !== genreId) : [...showGenreIds, genreId].sort((a, b) => a - b);
    persistShowGenreIds(next);
  }

  function toggleShowRegion(regionKey) {
    const has = showRegionKeys.includes(regionKey);
    const next = has ? showRegionKeys.filter(id => id !== regionKey) : [...showRegionKeys, regionKey].sort();
    persistShowRegionKeys(next);
  }

  function toggleStreamingProvider(providerId) {
    const has = selectedStreamingProviderIds.includes(providerId);
    const next = has
      ? selectedStreamingProviderIds.filter(id => id !== providerId)
      : [...selectedStreamingProviderIds, providerId].sort((a, b) => a - b);
    persistStreamingProviders(next);
  }

  function peekPendingCircleInviteToken() {
    try {
      const fromPath = readJoinInviteTokenFromPath(window.location.pathname);
      if (fromPath) return fromPath.trim();
      const s = localStorage.getItem(PENDING_CIRCLE_INVITE_TOKEN_KEY);
      return s && s.trim() ? s.trim() : "";
    } catch {
      return "";
    }
  }

  function shouldOpenCircleJoinAfterAuth() {
    return Boolean(peekPendingCircleInviteToken());
  }

  async function handleSignUp() {
    setAuthError("");
    setAuthNotice("");
    const trimmedName = authName.trim();
    if (trimmedName.length < CIRCLE_NAME_MIN) {
      setAuthError(`Enter your display name (at least ${CIRCLE_NAME_MIN} characters).`);
      return;
    }
    if (trimmedName.length > PROFILE_DISPLAY_NAME_MAX) {
      setAuthError(`Display name must be at most ${PROFILE_DISPLAY_NAME_MAX} characters.`);
      return;
    }
    if (authPassword.length < 6 || authPasswordConfirm.length < 6) {
      setAuthError("Password must be at least 6 characters.");
      return;
    }
    if (authPassword !== authPasswordConfirm) {
      setAuthError("Passwords do not match.");
      return;
    }
    setAuthLoading(true);
    let data;
    let error;
    try {
      ({ data, error } = await supabase.auth.signUp({
        email: authEmail,
        password: authPassword,
        options: {
          data: { name: trimmedName },
          emailRedirectTo: emailConfirmRedirectTo(),
        },
      }));
    } catch (e) {
      setAuthError(e?.message || "Sign up failed. Check your connection and try again.");
      return;
    } finally {
      setAuthLoading(false);
    }
    // Confirmed account, confirmations off: Supabase returns "User already registered".
    // Confirmations on: success, no session, and no identities. Neither path sends an email.
    const alreadyRegistered = error?.code === "user_already_exists"
      || error?.message === "User already registered"
      || (!error && !data?.session && Array.isArray(data?.user?.identities) && data.user.identities.length === 0);
    if (alreadyRegistered) {
      setAuthPassword("");
      setAuthPasswordConfirm("");
      setAuthMode("signin");
      setAuthNotice("You already have an account. Sign in, or use Forgot password to get a reset code.");
      return;
    }
    if (error) { setAuthError(error.message); return; }
    // With session only: otherwise RLS blocks update; DB trigger syncs profiles.name from signup metadata (migration profiles_sync_display_name_from_auth_users).
    if (data.user && data.session) {
      const { error: profileErr } = await supabase
        .from("profiles")
        .update({ name: trimmedName })
        .eq("id", data.user.id);
      if (profileErr) {
        console.warn("profiles name after signup:", profileErr.message);
      }
    }
    // Email confirmation: no session yet — enter the emailed code here, or tap the link (native link opens the app via custom scheme).
    if (!data.session) {
      setAuthOtp("");
      setAuthOtpEmail(authEmail.trim());
      setAuthMode("confirm-signup");
      setAuthNotice(
        isNativeApp()
          ? "We emailed you a 6-digit code. Enter it below, or tap the confirmation link in the email — it opens this app."
          : "We emailed you a 6-digit code. Enter it below, or tap the confirmation link in the email.",
      );
      return;
    }
    setUser(data.user);
    if (shouldOpenCircleJoinAfterAuth()) {
      setScreen("circle-join");
    } else {
      setScreen("loading-catalogue");
    }
  }

  async function handleSignIn() {
    setAuthError(""); setAuthLoading(true);
    let data;
    let error;
    try {
      ({ data, error } = await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword }));
    } catch (e) {
      setAuthError(e?.message || "Sign in failed. Check your connection and try again.");
      return;
    } finally {
      setAuthLoading(false);
    }
    if (error) { setAuthError(error.message); return; }
    if (data.user) {
      setUser(data.user);
      if (shouldOpenCircleJoinAfterAuth()) {
        setScreen("circle-join");
      } else {
        setScreen("loading-catalogue");
      }
    }
  }

  async function handleForgotPassword() {
    const email = authEmail.trim();
    setAuthError("");
    setAuthNotice("");
    if (!email) {
      setAuthError("Enter your email first, then tap Forgot password.");
      return;
    }
    setAuthLoading(true);
    let error;
    try {
      ({ error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: passwordRecoveryRedirectTo(),
      }));
    } catch (e) {
      setAuthError(e?.message || "Could not send reset email. Check your connection and try again.");
      return;
    } finally {
      setAuthLoading(false);
    }
    if (error) {
      setAuthError(error.message);
      return;
    }
    setAuthOtp("");
    setAuthOtpEmail(email);
    setAuthPassword("");
    setAuthMode("reset-code");
    setAuthNotice("We emailed you a 6-digit code. Enter it below with your new password — no need to open the link.");
  }

  function authOtpErrorMessage(error) {
    const code = String(error?.code || "");
    const msg = String(error?.message || "");
    if (code === "otp_expired" || /expired|invalid/i.test(msg)) {
      return "That code is wrong or has expired. Check the latest email, or tap Resend code.";
    }
    return msg || "Could not verify the code. Try again.";
  }

  async function handleVerifyEmailOtp() {
    const email = authOtpEmail.trim();
    const token = authOtp.replace(/\D/g, "");
    const type = authMode === "reset-code" ? "recovery" : "signup";
    const nextPassword = authPassword.trim();
    setAuthError("");
    if (!email) {
      setAuthError("Email is missing. Go back and start again.");
      return;
    }
    if (token.length < 6) {
      setAuthError("Enter the 6-digit code from the email.");
      return;
    }
    if (type === "recovery" && nextPassword.length < 6) {
      setAuthError("Password must be at least 6 characters.");
      return;
    }
    setAuthLoading(true);
    let data;
    let error;
    if (type === "recovery") otpRecoveryInFlightRef.current = true;
    try {
      ({ data, error } = await supabase.auth.verifyOtp({ email, token, type }));
      if (!error && data?.session && type === "recovery") {
        const { error: pwErr } = await supabase.auth.updateUser({ password: nextPassword });
        if (pwErr) {
          // Recovery session is live; fall back to the link-style reset screen so they can retry the password only.
          setUser(data.session.user);
          setAuthOtp("");
          setAuthMode("reset");
          setAuthNotice("Code verified. Set a new password to continue.");
          setAuthError(pwErr.message);
          return;
        }
      }
    } catch (e) {
      setAuthError(e?.message || "Could not verify the code. Check your connection and try again.");
      return;
    } finally {
      otpRecoveryInFlightRef.current = false;
      setAuthLoading(false);
    }
    if (error || !data?.session) {
      setAuthError(authOtpErrorMessage(error));
      return;
    }
    setAuthOtp("");
    if (type === "recovery") {
      setUser(data.session.user);
      setAuthNotice("");
      setAuthPassword("");
      setScreen("loading-catalogue");
      return;
    }
    setAuthNotice("");
    const trimmedName = authName.trim();
    if (data.user && trimmedName.length >= CIRCLE_NAME_MIN) {
      const { error: profileErr } = await supabase
        .from("profiles")
        .update({ name: trimmedName })
        .eq("id", data.user.id);
      if (profileErr) {
        console.warn("profiles name after signup confirm:", profileErr.message);
      }
    }
    setUser(data.session.user);
    if (shouldOpenCircleJoinAfterAuth()) {
      setScreen("circle-join");
    } else {
      setScreen("loading-catalogue");
    }
  }

  async function handleResendEmailOtp() {
    const email = authOtpEmail.trim();
    setAuthError("");
    setAuthNotice("");
    if (!email) {
      setAuthError("Email is missing. Go back and start again.");
      return;
    }
    setAuthLoading(true);
    let error;
    try {
      if (authMode === "reset-code") {
        ({ error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: passwordRecoveryRedirectTo(),
        }));
      } else {
        ({ error } = await supabase.auth.resend({
          type: "signup",
          email,
          options: { emailRedirectTo: emailConfirmRedirectTo() },
        }));
      }
    } catch (e) {
      setAuthError(e?.message || "Could not resend the email. Check your connection and try again.");
      return;
    } finally {
      setAuthLoading(false);
    }
    if (error) {
      setAuthError(error.message);
      return;
    }
    setAuthOtp("");
    setAuthNotice("New code sent. Use the code from the latest email.");
  }

  async function handleUpdatePassword() {
    const nextPassword = authPassword.trim();
    setAuthError("");
    setAuthNotice("");
    if (nextPassword.length < 6) {
      setAuthError("Password must be at least 6 characters.");
      return;
    }
    setAuthLoading(true);
    let error;
    try {
      ({ error } = await supabase.auth.updateUser({ password: nextPassword }));
    } catch (e) {
      setAuthError(e?.message || "Could not update password. Check your connection and try again.");
      return;
    } finally {
      setAuthLoading(false);
    }
    if (error) {
      setAuthError(error.message);
      return;
    }
    setAuthNotice("");
    setAuthPassword("");
    setScreen("loading-catalogue");
  }

  async function handleSignOut() {
    await unregisterNativePush();
    await supabase.auth.signOut();
    void clearAppIconBadge();
    clearCircleDetailSessionCaches();
    clearCircleTmdbHydrateSessionCache();
    setCircleTmdbHydrateTick(0);
    setUser(null);
    setProfileName("");
    setUserRatings({}); setWatchlist([]);
    setUserShowRatings({});
    setUserSeasonRatings({});
    setUserTitleReviews({});
    setUserSeasonReviews({});
    setRatingsHistoryReady(false);
    ratingRowsRef.current = [];
    seasonRowsRef.current = [];
    reviewRowsRef.current = [];
    reviewSnapshotRef.current = { titles: {}, seasons: {} };
    ratingsBackfillFromRef.current = { ratingsFrom: null, seasonsFrom: null, reviewsFrom: null };
    setMatchData(null);
    setSelectedStreamingProviderIds([]);
    setShowGenreIds([]);
    setShowRegionKeys([]);
    setSecondaryRegionKey(null);
    setSecondaryTheaterRows([]);
    setSecondaryStreamingMovieRows([]);
    setSecondaryStreamingTvRows([]);
    setSecondaryBlockSegment(SECONDARY_BLOCK_THEATERS);
    setSecondaryBlockStreamingTab("tv");
    setStreamingMovies([]);
    setStreamingTV([]);
    setStreamingMoviesNow([]);
    setStreamingMoviesPopular([]);
    setStreamingTVNow([]);
    setStreamingTVPopular([]);
    setStreamingPageRefillMoviesNow([]);
    setStreamingPageRefillMoviesPopular([]);
    setStreamingPageRefillTvNow([]);
    setStreamingPageRefillTvPopular([]);
    setStreamingPageNowDisplayLen(0);
    setStreamingPagePopularDisplayLen(0);
    setWhatsHot([]);
    setWhatsHotReady(false);
    setPulseTrending([]);
    setPulsePopular([]);
    setPulseCatalogReady(false);
    setPulseCatalogRegion("US");
    pulseLoadedKeyRef.current = null;
    setInTheatersPopularRanked([]);
    setStreamingMoviesReady(true);
    setStreamingTvReady(true);
    setCinemaPreference(null); setOtherCinema(null); setObCuratedDeck(false);
    setPublicLandingReady(true);
    setScreen("splash"); setNavTab("home");
  }

  function openDeleteAccountSheet() {
    setDeleteAccountConfirmText("");
    setDeleteAccountError("");
    setShowDeleteAccountSheet(true);
  }

  function closeDeleteAccountSheet() {
    if (deleteAccountBusy) return;
    setShowDeleteAccountSheet(false);
    setDeleteAccountConfirmText("");
    setDeleteAccountError("");
  }

  async function confirmDeleteAccount() {
    if (deleteAccountBusy || !isDeleteAccountConfirm(deleteAccountConfirmText)) return;
    setDeleteAccountBusy(true);
    setDeleteAccountError("");
    try {
      await deleteMyAccount();
      setShowDeleteAccountSheet(false);
      setDeleteAccountConfirmText("");
      try {
        localStorage.removeItem(PENDING_CIRCLE_INVITE_TOKEN_KEY);
      } catch {
        /* ignore */
      }
      try {
        await handleSignOut();
      } catch {
        setUser(null);
        setPublicLandingReady(true);
        setScreen("splash");
        setNavTab("home");
      }
    } catch (e) {
      setDeleteAccountError(e?.message || "Could not delete account.");
    } finally {
      setDeleteAccountBusy(false);
    }
  }

  async function retryInitialCatalogueFetch() {
    setCatalogueRetryBusy(true);
    try {
      const theatersRequestId = ++inTheatersFetchGenRef.current;
      const thPromise = fetchInTheatersForAvailabilityRegion(availabilityRegion, showRegionKeys, showLanguageFirst);
      const [data, th] = await Promise.all([fetchCatalogue(), thPromise]);
      const seen = new Set(data.map((m) => m.id));
      const pool = mergeInTheatersStripsForCatalogue(th.nowPlaying, th.popularInTheaters);
      const addedTheaters = pool.filter((m) => !seen.has(m.id));
      const merged = [...data, ...addedTheaters];
      setCatalogue(merged);
      setObCatalogue(data);
      if (inTheatersFetchGenRef.current === theatersRequestId) {
        setInTheaters(th.nowPlaying);
        setInTheatersPopularRanked(th.popularInTheaters);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setCatalogueRetryBusy(false);
    }
  }

  function selectOnboardingRegion(region) {
    setObRegion(region);
    if (region !== "IN") setObLangFirst([]);
    setCinemaPreference(null);
  }

  function toggleOnboardingLangFirst(code) {
    setObLangFirst(prev => (prev.includes(code) ? prev.filter(id => id !== code) : [...prev, code].sort()));
  }

  async function confirmOnboardingRegion() {
    if (obRegionSaving) return;
    setObRegionSaving(true);
    try {
      await persistAvailabilityRegion(obRegion);
      if (obRegion === "IN") await persistShowLanguageFirst(obLangFirst);
    } finally {
      setObRegionSaving(false);
    }
    setScreen("pref-primary");
  }

  // Handle cinema preference confirmation
  async function confirmPrimaryPreference() {
    if (catalogue.length === 0) return;
    if (obRegion === "IN") {
      if (cinemaPreference !== "hollywood" && cinemaPreference !== "other" && cinemaPreference !== "skip") return;
      if (cinemaPreference === "other") {
        setOtherCinema(null);
        setScreen("pref-secondary");
        return;
      }
      setOtherCinema(null);
      setObCuratedDeck(true);
      setScreen("loading-recs");
      try {
        const pool = await buildIndiaOnboardingPool(cinemaPreference, obLangFirst);
        setObCatalogue(pool.length > 0 ? pool : catalogue);
      } catch (e) {
        console.error(e);
        setObCatalogue(catalogue);
      }
      setScreen("onboarding");
      return;
    }
    if (cinemaPreference === "hollywood") {
      setObCuratedDeck(false);
      setScreen("loading-recs");
      try {
        const pool = await fetchOnboardingHollywoodTitles();
        setObCatalogue(pool.length > 0 ? pool : catalogue);
      } catch (e) {
        console.error(e);
        setObCatalogue(catalogue);
      }
      setScreen("onboarding");
    } else {
      setObCuratedDeck(false);
      // Go to secondary screen to pick one other cinema
      setScreen("pref-secondary");
    }
  }

  // Handle secondary cinema selection and build mixed onboarding catalogue
  async function confirmSecondaryPreference() {
    if (obRegion === "IN") {
      const option = OTHER_CINEMA_OPTIONS.find((o) => o.id === otherCinema && o.id !== "hi");
      if (!option || catalogue.length === 0) return;
      setObCuratedDeck(true);
      setScreen("loading-recs");
      try {
        const pool = await buildIndiaOnboardingPool("other", obLangFirst, option.lang);
        setObCatalogue(pool.length > 0 ? pool : catalogue);
      } catch (e) {
        console.error(e);
        setObCatalogue(catalogue);
      }
      setScreen("onboarding");
      return;
    }
    if (!otherCinema) {
      if (catalogue.length === 0) return;
      setScreen("loading-recs");
      try {
        const pool = await fetchOnboardingHollywoodTitles();
        setObCatalogue(pool.length > 0 ? pool : catalogue);
      } catch (e) {
        console.error(e);
        setObCatalogue(catalogue);
      }
      setScreen("onboarding");
      return;
    }
    setScreen("loading-recs"); // Show loading while fetching regional titles
    const option = OTHER_CINEMA_OPTIONS.find(o => o.id === otherCinema);
    if (option) {
      try {
        const [regional, engPool] = await Promise.all([
          fetchOnboardingRegionalTitles(option.lang),
          fetchOnboardingHollywoodTitles(),
        ]);
        const engMovies = engPool.filter((m) => m.type === "movie").slice(0, 10);
        const engShows = engPool.filter((m) => m.type === "tv").slice(0, 10);
        const regMovies = regional.filter((m) => m.type === "movie").slice(0, 10);
        const regShows = regional.filter((m) => m.type === "tv").slice(0, 10);
        const mixed = [];
        for (let i = 0; i < 6; i++) {
          if (engMovies[i]) mixed.push(engMovies[i]);
          if (regMovies[i]) mixed.push(regMovies[i]);
          if (engShows[i]) mixed.push(engShows[i]);
          if (regShows[i]) mixed.push(regShows[i]);
        }
        const allIds = new Set(catalogue.map((m) => m.id));
        const newRegional = regional.filter((m) => !allIds.has(m.id));
        const mergedCatalogue = [...catalogue, ...newRegional];
        setCatalogue(mergedCatalogue);
        const ob =
          mixed.length > 0
            ? mixed
            : engPool.length > 0
              ? engPool
              : catalogue;
        setObCatalogue(ob);
      } catch (e) {
        console.error(e);
        setObCatalogue(catalogue);
      }
    }
    setScreen("onboarding");
  }

  useEffect(() => {
    if (appliedSearchQuery.length < 2) {
      setSearchResults([]);
      setSearchError("");
      setSearching(false);
      return;
    }
    setSearching(true);
    setSearchError("");
    (async () => {
      try {
        const normalize = (item, type) => ({
          id: `${type}-${item.id}`, tmdbId: item.id, type,
          title: item.title || item.name,
          year: (item.release_date || item.first_air_date || "").slice(0, 4),
          releaseDate: tmdbReleaseDateString(item),
          synopsis: item.overview || "",
          poster: item.poster_path ? `${TMDB_IMG}${item.poster_path}` : null,
          backdrop: item.backdrop_path ? `${TMDB_IMG_BACKDROP}${item.backdrop_path}` : null,
          tmdbRating: Math.round(item.vote_average * 10) / 10,
          genreIds: item.genre_ids || [],
          language: item.original_language || "en",
          originCountries: Array.isArray(item.origin_country)
            ? item.origin_country.filter(c => typeof c === "string").map(c => c.toUpperCase())
            : Array.isArray(item.production_countries)
              ? item.production_countries.map(c => c?.iso_3166_1).filter(c => typeof c === "string").map(c => c.toUpperCase())
              : [],
        });
        const filterType = activeFilter === "Movies" ? "movie" : activeFilter === "TV Shows" ? "tv" : null;
        let combined;
        if (filterType) {
          const { ok, rows } = await fetchTmdbSearchPages(filterType, appliedSearchQuery, DISCOVER_SEARCH_PAGES);
          if (!ok) {
            setSearchResults([]);
            setSearchError("Could not search right now. Check your connection and try again.");
            return;
          }
          combined = rows.slice(0, DISCOVER_SINGLE_TYPE_CAP).map((m) => normalize(m, filterType));
        } else {
          const [movieR, tvR] = await Promise.all([
            fetchTmdbSearchPages("movie", appliedSearchQuery, DISCOVER_SEARCH_PAGES),
            fetchTmdbSearchPages("tv", appliedSearchQuery, DISCOVER_SEARCH_PAGES),
          ]);
          if (!movieR.ok || !tvR.ok) {
            setSearchResults([]);
            setSearchError("Could not search right now. Check your connection and try again.");
            return;
          }
          combined = [
            ...movieR.rows.slice(0, DISCOVER_ALL_CAP_MOVIES).map((m) => normalize(m, "movie")),
            ...tvR.rows.slice(0, DISCOVER_ALL_CAP_TV).map((m) => normalize(m, "tv")),
          ];
        }
        const wantsAnimationOnly = isAnimationIntentQuery(appliedSearchQuery);
        setSearchResults(
          wantsAnimationOnly
            ? combined.filter((item) => hasExcludedGenre(item))
            : filterDefaultExcludedGenres(combined),
        );
      } catch (e) {
        console.error(e);
        setSearchResults([]);
        setSearchError("Search failed. Try again.");
      } finally {
        setSearching(false);
      }
    })();
  }, [appliedSearchQuery, activeFilter]);

  useEffect(() => {
    const q = searchQuery.trim();
    const seq = ++suggestSeqRef.current;
    if (screen !== "discover" || q.length < 2) {
      setSearchSuggest([]);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const rows = await fetchDiscoverSuggestions(q, activeFilter);
          if (suggestSeqRef.current !== seq) return;
          setSearchSuggest(rows);
        } catch (e) {
          console.error(e);
          if (suggestSeqRef.current !== seq) return;
          setSearchSuggest([]);
        }
      })();
    }, DISCOVER_SUGGEST_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchQuery, activeFilter, screen]);

  /** v3.1.2: One-tap clear for Discover search (input + applied query + results). */
  function clearDiscoverSearch() {
    suggestSeqRef.current += 1;
    setSearchQuery("");
    setAppliedSearchQuery("");
    setSearchResults([]);
    setSearchSuggest([]);
    setSearchError("");
    setSearching(false);
    discoverSearchInputRef.current?.focus();
  }

  function openDiscoverSuggestion(item) {
    suggestSeqRef.current += 1;
    setSearchSuggest([]);
    openDetail(item);
  }

  const ONBOARDING_COUNT = 12;
  const obMovies = useMemo(() => {
    if (obCatalogue.length === 0) return [];
    const currentYear = new Date().getFullYear();
    // If mixed catalogue, use it directly (already curated — avoid trimming regional classics by year)
    if (otherCinema || obCuratedDeck) {
      return obCatalogue.slice(0, ONBOARDING_COUNT);
    }
    // English only
    const movies = obCatalogue.filter(m => m.type === "movie" && m.year >= currentYear - 20).slice(0, 30);
    const shows = obCatalogue.filter(m => m.type === "tv" && m.year >= currentYear - 20).slice(0, 30);
    const mixed = [];
    for (let i = 0; i < 6; i++) { if (movies[i]) mixed.push(movies[i]); if (shows[i]) mixed.push(shows[i]); }
    return mixed.slice(0, ONBOARDING_COUNT);
  }, [obCatalogue, otherCinema, obCuratedDeck]);

  /** When `matchData.recommendations` is `[]`, we must use it — not fall back to sticky (that hid empty CF and broke “predicted first” sort). */
  const rawRecommendations = matchData?.recommendations;
  const stickyRecommendationsRef = useRef([]);
  useEffect(() => {
    if (!user) {
      stickyRecommendationsRef.current = [];
      return;
    }
    const r = matchData?.recommendations;
    if (Array.isArray(r) && r.length > 0) {
      stickyRecommendationsRef.current = r;
    } else if (Array.isArray(r) && r.length === 0) {
      stickyRecommendationsRef.current = [];
    }
  }, [user, matchData?.recommendations]);
  const baseRecommendations = Array.isArray(rawRecommendations)
    ? rawRecommendations
    : stickyRecommendationsRef.current.length > 0
      ? stickyRecommendationsRef.current
      : EMPTY_MATCH_RECS;

  /**
   * Overlay `matchData.yourPicksPredictions` (from Your Picks `predict_cached` pass) onto a rec list so each
   * row gets `neighborCount` ≥ 1 when a neighbor-backed prediction exists — even if `recommendations_only`
   * returned a TMDB fallback for that title. Rows already carrying ≥ 1 neighbors stay as-is.
   */
  const overlayYourPicksPredictions = useCallback(
    (recs) => {
      const predMap = matchData?.yourPicksPredictions;
      if (!predMap || typeof predMap !== "object" || !recs?.length) return recs;
      return recs.map((r) => {
        if (!r?.movie?.id) return r;
        if (recNeighborCount(r) >= 1) return r;
        const pred = predictionMapLookup(predMap, r.movie.id);
        if (!pred || Number(pred.neighborCount ?? pred.neighbor_count ?? 0) < 1) return r;
        return recFromMatchPrediction(r.movie, pred);
      });
    },
    [matchData?.yourPicksPredictions],
  );

  const recommendations = useMemo(
    () => overlayYourPicksPredictions(baseRecommendations),
    [baseRecommendations, overlayYourPicksPredictions],
  );

  const theaterRecs = useMemo(() => {
    const byId = new Map((matchData?.theaterRecs || []).map((r) => [r?.movie?.id, r]));
    return inTheatersForRecs.map((m) => byId.get(m.id) || tmdbOnlyRec(m));
  }, [matchData?.theaterRecs, inTheatersForRecs]);

  const streamingMovieRecsResolved = useMemo(() => {
    const fromMatch = matchData?.streamingMovieRecs;
    if (fromMatch?.length) return fromMatch;
    return streamingMoviesForRecs.map(m => tmdbOnlyRec(m)).sort((a, b) => b.predicted - a.predicted);
  }, [matchData?.streamingMovieRecs, streamingMoviesForRecs]);

  const streamingTvRecsResolved = useMemo(() => {
    const fromMatch = matchData?.streamingTvRecs;
    if (fromMatch?.length) return fromMatch;
    return streamingTVForRecs.map(m => tmdbOnlyRec(m)).sort((a, b) => b.predicted - a.predicted);
  }, [matchData?.streamingTvRecs, streamingTVForRecs]);

  const streamingRecs = streamingTab === "movie" ? streamingMovieRecsResolved : streamingTvRecsResolved;

  /**
   * Streaming page: **Now** and **Popular** use **different** TMDB pools (all services: B+D for movies, etc.);
   * with a service: date-ordered vs in-service popularity. Stagger **5→25** via `streamingPage*DisplayLen`.
   * India: after the sort, Languages to show first lead (then other Indian, then the rest).
   */
  const streamingPageLanguageOrder = useCallback(
    (rows) => (availabilityRegion === "IN" ? orderIndiaStreamingRowsByLanguage(rows, showLanguageFirst) : rows),
    [availabilityRegion, showLanguageFirst],
  );

  const streamingMoviesNowResolved = useMemo(() => {
    const fromMatch = matchData?.streamingMovieRecs;
    const byId = fromMatch?.length ? Object.fromEntries(fromMatch.map((r) => [r.movie.id, r])) : null;
    const base =
      streamingPageProviderId == null
        ? streamingMoviesNowForRecs
        : streamingPageRefillMoviesNowFiltered;
    const sorted = streamingPageLanguageOrder(sortStreamingByReleaseDateDesc(base));
    const cap = Math.min(streamingPageNowDisplayLen, STREAMING_PAGE_STRIP_CAP, sorted.length);
    return sorted.slice(0, cap).map((m) => byId?.[m.id] ?? tmdbOnlyRec(m));
  }, [
    matchData?.streamingMovieRecs,
    streamingPageProviderId,
    streamingMoviesNowForRecs,
    streamingPageRefillMoviesNowFiltered,
    streamingPageNowDisplayLen,
    streamingPageLanguageOrder,
  ]);

  const streamingMoviesPopularResolved = useMemo(() => {
    const fromMatch = matchData?.streamingMovieRecs;
    const byId = fromMatch?.length ? Object.fromEntries(fromMatch.map((r) => [r.movie.id, r])) : null;
    const base =
      streamingPageProviderId == null
        ? streamingMoviesPopularForRecs
        : streamingPageRefillMoviesPopularFiltered;
    const sorted = streamingPageLanguageOrder(sortStreamingByPopularityDesc(base));
    const cap = Math.min(streamingPagePopularDisplayLen, STREAMING_PAGE_STRIP_CAP, sorted.length);
    return sorted.slice(0, cap).map((m) => byId?.[m.id] ?? tmdbOnlyRec(m));
  }, [
    matchData?.streamingMovieRecs,
    streamingPageProviderId,
    streamingMoviesPopularForRecs,
    streamingPageRefillMoviesPopularFiltered,
    streamingPagePopularDisplayLen,
    streamingPageLanguageOrder,
  ]);

  const streamingTvNowResolved = useMemo(() => {
    const fromMatch = matchData?.streamingTvRecs;
    const byId = fromMatch?.length ? Object.fromEntries(fromMatch.map((r) => [r.movie.id, r])) : null;
    const base = streamingPageProviderId == null ? streamingTVNowForRecs : streamingPageRefillTvNowFiltered;
    const sorted = streamingPageLanguageOrder(sortStreamingByReleaseDateDesc(base));
    const cap = Math.min(streamingPageNowDisplayLen, STREAMING_PAGE_STRIP_CAP, sorted.length);
    return sorted.slice(0, cap).map((m) => byId?.[m.id] ?? tmdbOnlyRec(m));
  }, [
    matchData?.streamingTvRecs,
    streamingPageProviderId,
    streamingTVNowForRecs,
    streamingPageRefillTvNowFiltered,
    streamingPageNowDisplayLen,
    streamingPageLanguageOrder,
  ]);

  const streamingTvPopularResolved = useMemo(() => {
    const fromMatch = matchData?.streamingTvRecs;
    const byId = fromMatch?.length ? Object.fromEntries(fromMatch.map((r) => [r.movie.id, r])) : null;
    const base =
      streamingPageProviderId == null
        ? streamingTVPopularForRecs
        : streamingPageRefillTvPopularFiltered;
    const sorted = streamingPageLanguageOrder(sortStreamingByPopularityDesc(base));
    const cap = Math.min(streamingPagePopularDisplayLen, STREAMING_PAGE_STRIP_CAP, sorted.length);
    return sorted.slice(0, cap).map((m) => byId?.[m.id] ?? tmdbOnlyRec(m));
  }, [
    matchData?.streamingTvRecs,
    streamingPageProviderId,
    streamingTVPopularForRecs,
    streamingPageRefillTvPopularFiltered,
    streamingPagePopularDisplayLen,
    streamingPageLanguageOrder,
  ]);

  const streamingNowRecs = streamingTab === "movie" ? streamingMoviesNowResolved : streamingTvNowResolved;
  const streamingPopularRecs = streamingTab === "movie" ? streamingMoviesPopularResolved : streamingTvPopularResolved;
  const streamingDisplayNowRecs = streamingNowRecs;
  const streamingDisplayPopularRecs = streamingPopularRecs;

  /**
   * Movies fetch completes before TV; default streaming tab is Series. Users who switch to Movies often
   * already have streamingMoviesReady=true, so the old !streamingMoviesReady skeleton never ran — empty strip.
   * Also show skeleton while match is in flight and there are no movie rows yet (TMDB pool empty until match fills).
   */
  const showStreamingMovieSkeleton =
    streamingTab === "movie" &&
    (!streamingMoviesReady ||
      (matchLoading && streamingMovieRecsResolved.length === 0));

  const showStreamingRefillEmptySkeleton = Boolean(
    streamingPageProviderId != null &&
      streamingPageRefillLoading &&
      (streamingTab === "movie"
        ? streamingPageRefillMoviesNowFiltered.length === 0
          && streamingPageRefillMoviesPopularFiltered.length === 0
        : streamingPageRefillTvNowFiltered.length === 0
          && streamingPageRefillTvPopularFiltered.length === 0),
  );
  const showStreamingStripsSkeleton =
    showStreamingMovieSkeleton ||
    (streamingTab === "tv" && !streamingTvReady) ||
    showStreamingRefillEmptySkeleton;

  /** Streaming → Series needs each show's seasons so the card can use the current season poster. */
  const streamingTvSeasonIdsSig = useMemo(() => {
    if (streamingTab !== "tv") return "";
    const ids = [...streamingDisplayNowRecs, ...streamingDisplayPopularRecs]
      .map((r) => r?.movie)
      .filter((m) => m?.type === "tv" && Number.isFinite(Number(m?.tmdbId)))
      .map((m) => Number(m.tmdbId));
    return [...new Set(ids)].join(",");
  }, [streamingTab, streamingDisplayNowRecs, streamingDisplayPopularRecs]);

  useEffect(() => {
    if (screen !== "streaming-page" || !streamingTvSeasonIdsSig) return;
    void ensureTvSeasons(streamingTvSeasonIdsSig.split(",").map(Number));
  }, [screen, streamingTvSeasonIdsSig, ensureTvSeasons]);

  /** Rated list season lines need TMDB season posters / years. */
  const ratedSeasonTmdbIdsSig = Object.keys(userSeasonRatings)
    .map((k) => Number(k.slice(3)))
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
    .join(",");
  useEffect(() => {
    if (screen !== "rated" || !ratedSeasonTmdbIdsSig) return;
    void ensureTvSeasons(ratedSeasonTmdbIdsSig.split(",").map(Number));
  }, [screen, ratedSeasonTmdbIdsSig, ensureTvSeasons]);

  const showSecondaryRefillEmptySkeleton = Boolean(
    screen === "secondary-region" &&
      (secondaryRegionKey === "indian" || secondaryBlockSegment === SECONDARY_BLOCK_STREAMING) &&
      secondaryRegionStreamingProviderId != null &&
      secondaryRegionRefillLoading &&
      (secondaryBlockStreamingTab === "movie"
        ? secondaryRegionRefillMoviesFiltered.length === 0
        : secondaryRegionRefillTvFiltered.length === 0),
  );

  /** `homePicksLoadFailed` removed in v4.0.8 — the Home screen retired and every remaining primary
   *  page owns its own empty/error state. */

  /** Strict CF neighbour picks only — not theater / streaming pools (otherwise every strip row became Pick). */
  const cfRecommendationPickIdSet = useMemo(() => {
    const s = new Set();
    for (const r of recommendations) {
      const k = mediaIdKey(r?.movie);
      if (k) s.add(k);
    }
    for (const rawId of Object.keys(yourPicksCatalogPredictions)) {
      const pred = yourPicksCatalogPredictions[rawId];
      if (Number(pred?.neighborCount ?? pred?.neighbor_count ?? 0) < 1) continue;
      const p = parseMediaKey(String(rawId));
      if (p) s.add(`${p.type}-${p.tmdbId}`);
    }
    return s;
  }, [recommendations, yourPicksCatalogPredictions]);

  /** Catalogue ids for a Pulse-style `predict_cached` batch (unrated, not in RPC `recommendations`). */
  const yourPicksCatalogPredictTitleIds = useMemo(() => {
    if (!user || Object.keys(userRatings).length === 0) return [];
    const catalogueRows =
      Array.isArray(catalogueForRecs) && catalogueForRecs.length > 0
        ? catalogueForRecs
        : filterCatalogExcludedTitles(catalogue);
    const rated = new Set(Object.keys(userRatings));
    const inRpc = new Set();
    for (const r of recommendations) {
      const k = recMovieRowId(r);
      if (k) inRpc.add(k);
    }
    const candidates = catalogueRows.filter((m) => {
      const k = mediaIdKey(m);
      if (!k || rated.has(k) || inRpc.has(k)) return false;
      const mid = m.id != null && m.id !== "" ? String(m.id) : k;
      return parseMediaKey(mid) != null;
    });
    candidates.sort((a, b) => Number(b.popularity ?? 0) - Number(a.popularity ?? 0));
    return candidates
      .slice(0, YOUR_PICKS_CATALOG_PREDICT_CAP)
      .map((m) => (m.id != null && m.id !== "" ? String(m.id) : mediaIdKey(m)))
      .filter((id) => id && parseMediaKey(id));
  }, [user, userRatings, catalogueForRecs, catalogue, recommendations]);

  useEffect(() => {
    if (!user) {
      setYourPicksCatalogPredictions({});
      return;
    }
    if (yourPicksCatalogPredictTitleIds.length === 0) {
      setYourPicksCatalogPredictions({});
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const predResult = await invokeMatch({
          action: "predict_cached",
          userRatings,
          titles: yourPicksCatalogPredictTitleIds,
        });
        const predPayload = unwrapMatchFunctionData(predResult.data);
        if (predResult.error) logMatchInvokeFailure("predict_cached (your picks catalogue)", predResult);
        if (cancelled || predResult.error || !predPayload?.predictions) return;
        setYourPicksCatalogPredictions(mergeNonNullPredictions({}, predPayload.predictions));
      } catch (e) {
        if (!cancelled) console.error(e);
      }
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user, userRatings, yourPicksCatalogPredictTitleIds]);

  /**
   * Main Your Picks pool: RPC **`recommendations`** plus **catalogue `predict_cached`** rows with
   * neighbor overlap (same path as Pulse), merged and sorted by **predicted desc**, then **popular**.
   */
  const yourPicksMainCandidates = useMemo(() => {
    const catalogueRows =
      Array.isArray(catalogueForRecs) && catalogueForRecs.length > 0
        ? catalogueForRecs
        : filterCatalogExcludedTitles(catalogue);
    const rated = new Set(Object.keys(userRatings));
    const seen = new Set();
    const cfList = [];
    for (const r of recommendations) {
      const rid = recMovieRowId(r);
      if (!rid || seen.has(rid) || isCatalogExcludedTitle(r?.movie)) continue;
      seen.add(rid);
      cfList.push(r);
    }
    for (const m of catalogueRows) {
      const rid = mediaIdKey(m);
      if (!rid || seen.has(rid) || rated.has(rid)) continue;
      const movieIdForPred = m.id != null && m.id !== "" ? String(m.id) : rid;
      const pred =
        predictionMapLookup(yourPicksCatalogPredictions, movieIdForPred) ??
        predictionMapLookup(yourPicksCatalogPredictions, rid);
      if (pred == null || typeof pred !== "object") continue;
      if (Number(pred.neighborCount ?? pred.neighbor_count ?? 0) < 1) continue;
      const rec = recFromMatchPrediction(m, pred);
      if (recNeighborCount(rec) < 1) continue;
      seen.add(rid);
      cfList.push(rec);
    }
    cfList.sort((a, b) => {
      const dp = Number(b.predicted) - Number(a.predicted);
      if (dp !== 0) return dp;
      return recNeighborCount(b) - recNeighborCount(a);
    });
    const cfNeighborSorted = cfList;

    const popular = [];
    for (const m of catalogueRows) {
      const rid = mediaIdKey(m);
      if (!rid || rated.has(rid) || seen.has(rid)) continue;
      seen.add(rid);
      popular.push(tmdbOnlyRec(m));
    }
    popular.sort((a, b) => Number(b.movie.popularity ?? 0) - Number(a.movie.popularity ?? 0));
    let restSorted = popular.slice(0, 120);

    if (cfNeighborSorted.length === 0 && restSorted.length === 0 && catalogueRows.length > 0) {
      const emerg = [];
      for (const m of catalogueRows) {
        const rid = mediaIdKey(m);
        if (!rid || rated.has(rid)) continue;
        emerg.push(tmdbOnlyRec(m));
      }
      emerg.sort((a, b) => Number(b.movie.popularity ?? 0) - Number(a.movie.popularity ?? 0));
      restSorted = emerg.slice(0, 120);
    }
    return { cfNeighborSorted, restSorted };
  }, [recommendations, catalogueForRecs, catalogue, userRatings, yourPicksCatalogPredictions]);

  const hasYourPicksStripSource =
    yourPicksMainCandidates.cfNeighborSorted.length > 0 || yourPicksMainCandidates.restSorted.length > 0;

  const yourPicksPoolSig = useMemo(
    () =>
      [...yourPicksMainCandidates.cfNeighborSorted, ...yourPicksMainCandidates.restSorted]
        .map((r) => recMovieRowId(r))
        .filter(Boolean)
        .join("\x1e"),
    [yourPicksMainCandidates],
  );

  useEffect(() => {
    setYourPicksBatchStep(1);
  }, [yourPicksPoolSig]);

  const yourPicksTotalCandidates = useMemo(
    () => yourPicksMainCandidates.cfNeighborSorted.length + yourPicksMainCandidates.restSorted.length,
    [yourPicksMainCandidates],
  );

  const yourPicksVisibleCap = useMemo(() => {
    const n = yourPicksTotalCandidates;
    if (n === 0) return 0;
    return Math.min(n, YOUR_PICKS_VISIBLE_MAX, yourPicksBatchStep * YOUR_PICKS_BATCH_SIZE);
  }, [yourPicksTotalCandidates, yourPicksBatchStep]);

  const yourPicksMaxBatchSteps = useMemo(() => {
    const n = yourPicksTotalCandidates;
    if (n === 0) return 1;
    return Math.min(
      YOUR_PICKS_VISIBLE_MAX / YOUR_PICKS_BATCH_SIZE,
      Math.ceil(Math.min(n, YOUR_PICKS_VISIBLE_MAX) / YOUR_PICKS_BATCH_SIZE),
    );
  }, [yourPicksTotalCandidates]);

  /** Your Picks **Cinemastro recommends** row — built in `rebuildMoreTabStrips`. */
  const [moreForYouStrip, setMoreForYouStrip] = useState([]);
  /** Your Picks **From your circles**: circle averages for titles this user has not rated. */
  const [circlePickScores, setCirclePickScores] = useState([]);
  const [circlePicksReady, setCirclePicksReady] = useState(false);
  const [circlePicksMovies, setCirclePicksMovies] = useState(() => new Map());
  /** True while resolving TMDB watch providers for Your Picks (streaming filter on). */
  const [moreStripsLoading, setMoreStripsLoading] = useState(false);

  useEffect(() => {
    if (!ratingsHistoryReady) {
      setMoreStripsLoading(true);
      setMoreForYouStrip([]);
      return undefined;
    }
    let cancelled = false;
    /** Canada / India check that country's `flatrate` against the saved ids offered there; US keeps the US path. */
    const providerRegion = availabilityRegion === "CA" || availabilityRegion === "IN" ? availabilityRegion : "US";
    const pickProviderIds = providerRegion === "US"
      ? selectedStreamingProviderIds
      : selectedStreamingProviderIds.filter((id) => streamingPageServicesForRegion(providerRegion).some((s) => s.id === id));
    const getFlatrateProviderIds = (movie) => getOrFetchFlatrateProviderIds(movie, worthProviderCacheRef.current, providerRegion);

    const rebuildMoreTabStrips = async () => {
      const { cfNeighborSorted, restSorted } = yourPicksMainCandidates;
      if (cfNeighborSorted.length === 0 && restSorted.length === 0) {
        if (!cancelled) {
          setMoreStripsLoading(false);
          setMoreForYouStrip([]);
        }
        return;
      }

      const rotatePart = (arr) => {
        if (arr.length === 0) return arr;
        const s = topPickOffset % arr.length;
        return [...arr.slice(s), ...arr.slice(0, s)];
      };
      const pred = rotatePart(cfNeighborSorted);
      const unpred = rotatePart(restSorted);
      const rotated = [...pred, ...unpred];
      const visibleCap = Math.min(
        rotated.length,
        YOUR_PICKS_VISIBLE_MAX,
        yourPicksBatchStep * YOUR_PICKS_BATCH_SIZE,
      );
      const cfN = cfNeighborSorted.length;
      const restAligned = rotated.slice(cfN);

      if (pickProviderIds.length === 0) {
        let main = rotated.slice(0, visibleCap);
        main = topUpYourPicksStrip1Only(main, rotated, visibleCap);
        if (!cancelled) {
          setMoreStripsLoading(false);
          setMoreForYouStrip(toYourPicksStripRows(main, cfRecommendationPickIdSet));
        }
        return;
      }

      if (!cancelled) setMoreStripsLoading(true);
      try {
        let main = [];
        for (const r of pred) {
          if (main.length >= visibleCap) break;
          main.push(r);
        }
        let rIdx = 0;
        while (main.length < visibleCap && rIdx < restAligned.length) {
          const batch = restAligned.slice(
            rIdx,
            Math.min(rIdx + YOUR_PICKS_WATCH_PROVIDER_FETCH_CONCURRENCY, restAligned.length),
          );
          rIdx += batch.length;
          await Promise.all(batch.map((rec) => getFlatrateProviderIds(rec.movie)));
          for (const rec of batch) {
            if (cancelled) return;
            if (main.length >= visibleCap) break;
            const ids = await getFlatrateProviderIds(rec.movie);
            if (ids.some((id) => pickProviderIds.includes(id))) main.push(rec);
          }
        }
        if (main.length === 0 && pred.length > 0) {
          for (const r of pred) {
            if (main.length >= visibleCap) break;
            main.push(r);
          }
        } else if (main.length < visibleCap && main.length > 0) {
          const inMain = new Set(main.map((r) => recMovieRowId(r)).filter(Boolean));
          const backfillPool = restSorted.filter((rec) => {
            const bid = recMovieRowId(rec);
            return bid && !inMain.has(bid);
          });
          let bfIdx = 0;
          while (main.length < visibleCap && bfIdx < backfillPool.length) {
            const batch = backfillPool.slice(
              bfIdx,
              Math.min(bfIdx + YOUR_PICKS_WATCH_PROVIDER_FETCH_CONCURRENCY, backfillPool.length),
            );
            bfIdx += batch.length;
            await Promise.all(batch.map((rec) => getFlatrateProviderIds(rec.movie)));
            for (const rec of batch) {
              if (cancelled) return;
              if (main.length >= visibleCap) break;
              const ids = await getFlatrateProviderIds(rec.movie);
              if (ids.some((id) => pickProviderIds.includes(id))) main.push(rec);
            }
          }
        }

        if (cancelled) return;
        if (main.length === 0 && rotated.length > 0) {
          main = topUpYourPicksStrip1Only([], rotated, visibleCap);
        }
        if (!cancelled) setMoreForYouStrip(toYourPicksStripRows(main, cfRecommendationPickIdSet));
      } catch (e) {
        if (!cancelled) {
          console.warn("Your Picks strip rebuild (streaming):", e);
          const fb = topUpYourPicksStrip1Only([], rotated, visibleCap);
          setMoreForYouStrip(toYourPicksStripRows(fb, cfRecommendationPickIdSet));
        }
      } finally {
        if (!cancelled) setMoreStripsLoading(false);
      }
    };

    void rebuildMoreTabStrips();
    return () => {
      cancelled = true;
      setMoreStripsLoading(false);
    };
  }, [
    yourPicksMainCandidates,
    yourPicksBatchStep,
    cfRecommendationPickIdSet,
    selectedStreamingProviderIds,
    availabilityRegion,
    topPickOffset,
    ratingsHistoryReady,
  ]);

  useEffect(() => {
    if (screen !== "your-picks") return;
    if (!user) {
      setCirclePickScores([]);
      setCirclePicksReady(true);
      return;
    }
    if (!ratingsHistoryReady) return;
    let cancelled = false;
    void (async () => {
      try {
        const picks = await fetchMyUnratedCirclePicks();
        if (!cancelled) setCirclePickScores(picks);
      } catch (e) {
        console.warn("Your Picks circles:", e?.message || e);
        if (!cancelled) setCirclePickScores([]);
      } finally {
        if (!cancelled) setCirclePicksReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, screen, circleRatedRefreshKey, ratingsHistoryReady]);

  const circlePicksVisible = useMemo(() => {
    const out = [];
    for (const row of circlePickScores) {
      const id = `${row.mediaType}-${row.tmdbId}`;
      if (userRatings[id] != null || userShowRatings[id] != null) continue;
      const seasons = userSeasonRatings[id];
      if (seasons && Object.keys(seasons).length > 0) continue;
      const movie =
        movieLookupById.get(id) ??
        circlePicksMovies.get(id) ??
        peekCircleTmdbHydrateCache(id) ??
        null;
      if (movie && isCatalogExcludedTitle(movie)) continue;
      out.push({ id, score: row.score, mediaType: row.mediaType, tmdbId: row.tmdbId, movie });
      if (out.length >= YOUR_PICKS_VISIBLE_MAX) break;
    }
    return out;
  }, [circlePickScores, userRatings, userShowRatings, userSeasonRatings, movieLookupById, circlePicksMovies, circleTmdbHydrateTick]);

  useEffect(() => {
    if (screen !== "your-picks" || circlePickScores.length === 0) return;
    const need = [];
    for (const row of circlePickScores) {
      const id = `${row.mediaType}-${row.tmdbId}`;
      if (userRatings[id] != null || userShowRatings[id] != null) continue;
      if (movieLookupById.has(id) || circlePicksMovies.has(id) || peekCircleTmdbHydrateCache(id)) continue;
      need.push(row);
      if (need.length >= YOUR_PICKS_VISIBLE_MAX + 4) break;
    }
    if (need.length === 0) return;
    let cancelled = false;
    void (async () => {
      const fetched = new Map();
      for (let i = 0; i < need.length; i += 8) {
        const chunk = need.slice(i, i + 8);
        await Promise.all(
          chunk.map(async (row) => {
            const raw = await fetchTMDB(`/${row.mediaType}/${row.tmdbId}?language=en-US`);
            if (cancelled || isTmdbApiErrorPayload(raw) || raw?.id == null) return;
            fetched.set(`${row.mediaType}-${row.tmdbId}`, normalizeTMDBItem(raw, row.mediaType));
          }),
        );
      }
      if (!cancelled && fetched.size) {
        mergeCircleTmdbHydrateCache(fetched);
        setCirclePicksMovies((prev) => new Map([...prev, ...fetched]));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [screen, circlePickScores, userRatings, userShowRatings, movieLookupById, circlePicksMovies]);

  useEffect(() => {
    let cancelled = false;
    const tvCandidates = [
      ...theaterRecs.map((r) => r.movie),
      ...streamingRecs.map((r) => r.movie),
      ...whatsHotRecsResolved.map((r) => r.movie),
      ...pulseTrendingRecsResolved.map((r) => r.movie),
      ...pulsePopularRecsResolved.map((r) => r.movie),
      ...inTheatersPagePopularRecsResolved.map((r) => r.movie),
      ...secondaryStripRecsResolved.map((r) => r.movie),
      ...moreForYouStrip.map((row) => row.rec.movie),
    ]
      .filter((m) => m?.type === "tv" && Number.isFinite(Number(m?.tmdbId)));
    const missingTmdbIds = [...new Set(tvCandidates.map((m) => Number(m.tmdbId)))]
      .filter((id) => !tvStripMetaCacheRef.current.has(id))
      .slice(0, 30);
    if (missingTmdbIds.length === 0) return;
    // Strip labels for long-running TV should show latest known year + season count, not first-air year only.
    const hydrateTvStripMeta = async () => {
      const details = await fetchTvDetailsById(missingTmdbIds);
      for (const id of missingTmdbIds) {
        const detail = details.get(id);
        const latestYear = String(detail?.last_air_date || detail?.first_air_date || "").slice(0, 4) || null;
        const seasonCount = Number(detail?.number_of_seasons || 0) || null;
        tvStripMetaCacheRef.current.set(id, { latestYear, seasonCount });
        if (detail && !isTmdbApiErrorPayload(detail)) rememberTvSeasons(id, detail);
      }
      if (!cancelled) {
        const next = {};
        tvStripMetaCacheRef.current.forEach((v, k) => { next[k] = v; });
        setTvStripMetaByTmdbId(next);
      }
    };
    void hydrateTvStripMeta();
    return () => { cancelled = true; };
  }, [theaterRecs, streamingRecs, whatsHotRecsResolved, pulseTrendingRecsResolved, pulsePopularRecsResolved, inTheatersPagePopularRecsResolved, secondaryStripRecsResolved, moreForYouStrip]);

  const discoverItems = useMemo(() => {
    /** Search (`appliedSearchQuery` ≥ 2): keep TMDB `/search/movie|tv` order (merged pages, dedupe, genre filter). Browse catalogue: newest year first; undated at tail. */
    if (appliedSearchQuery.length >= 2) return searchResults;
    const base = catalogue.filter(m =>
      activeFilter === "All" ? true : activeFilter === "Movies" ? m.type === "movie" : m.type === "tv");
    return [...base].sort((a, b) => {
      const ay = Number.parseInt(a?.year || "", 10);
      const by = Number.parseInt(b?.year || "", 10);
      const aValid = Number.isFinite(ay);
      const bValid = Number.isFinite(by);
      if (aValid && bValid) return by - ay; // latest first
      if (aValid) return -1;
      if (bValid) return 1;
      return 0;
    });
  }, [catalogue, appliedSearchQuery, searchResults, activeFilter]);

  useEffect(() => {
    let cancelled = false;
    const missingTmdbIds = [...new Set(
      discoverItems
        .filter((m) => m?.type === "tv" && Number.isFinite(Number(m?.tmdbId)))
        .map((m) => Number(m.tmdbId)),
    )]
      .filter((id) => !tvStripMetaCacheRef.current.has(id))
      .slice(0, 30);
    if (missingTmdbIds.length === 0) return undefined;
    const hydrateDiscoverTv = async () => {
      const details = await fetchTvDetailsById(missingTmdbIds);
      for (const id of missingTmdbIds) {
        const detail = details.get(id);
        const latestYear = String(detail?.last_air_date || detail?.first_air_date || "").slice(0, 4) || null;
        const seasonCount = Number(detail?.number_of_seasons || 0) || null;
        tvStripMetaCacheRef.current.set(id, { latestYear, seasonCount });
        if (detail && !isTmdbApiErrorPayload(detail)) rememberTvSeasons(id, detail);
      }
      if (!cancelled) {
        const next = {};
        tvStripMetaCacheRef.current.forEach((v, k) => { next[k] = v; });
        setTvStripMetaByTmdbId(next);
      }
    };
    void hydrateDiscoverTv();
    return () => { cancelled = true; };
  }, [discoverItems]);

  /** `predict_cached` overlay for Discover grid (cap keeps Edge bounded); merged into `recMap` below. */
  const discoverRecsResolved = useMemo(() => {
    const fromMatch = matchData?.discoverRecs;
    if (fromMatch?.length) {
      const byId = Object.fromEntries(fromMatch.map((r) => [r.movie.id, r]));
      return discoverItems.map((m) => byId[m.id] ?? tmdbOnlyRec(m));
    }
    return discoverItems.map((m) => tmdbOnlyRec(m));
  }, [matchData?.discoverRecs, discoverItems]);

  useEffect(() => {
    if (!user || screen !== "discover") return;
    const hasRatings = Object.keys(userRatings).length > 0;
    if (!hasRatings) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const rows = discoverItems.slice(0, DISCOVER_PREDICT_CACHED_CAP);
      if (rows.length === 0) return;
      try {
        const predResult = await invokeMatch({
          action: "predict_cached",
          userRatings,
          titles: rows.map((m) => m.id).filter(Boolean),
        });
        const predPayload = unwrapMatchFunctionData(predResult.data);
        const predErr = predResult.error;
        if (predErr) logMatchInvokeFailure("predict_cached (discover)", predResult);
        if (cancelled || predErr || !predPayload?.predictions) return;
        const recs = recsFromPredictionMapInOrder(rows, predPayload.predictions);
        setMatchData((prev) => ({
          ...(prev && typeof prev === "object" ? prev : {}),
          discoverRecs: recs,
        }));
      } catch (e) {
        if (!cancelled) console.error(e);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user, userRatings, screen, discoverItems]);

  const yourPicksCatalogPredRecMap = useMemo(() => {
    const out = {};
    for (const [rawId, pred] of Object.entries(yourPicksCatalogPredictions)) {
      if (pred == null || typeof pred !== "object") continue;
      const movie = movieLookupById.get(String(rawId));
      if (!movie?.id) continue;
      out[movie.id] = recFromMatchPrediction(movie, pred);
    }
    return out;
  }, [yourPicksCatalogPredictions, movieLookupById]);

  const recMap = useMemo(() => ({
    ...Object.fromEntries(streamingMovieRecsResolved.map(r => [r.movie.id, r])),
    ...Object.fromEntries(streamingTvRecsResolved.map(r => [r.movie.id, r])),
    ...Object.fromEntries(whatsHotRecsResolved.map(r => [r.movie.id, r])),
    ...Object.fromEntries(pulseTrendingRecsResolved.map((r) => [r.movie.id, r])),
    ...Object.fromEntries(pulsePopularRecsResolved.map((r) => [r.movie.id, r])),
    ...Object.fromEntries(inTheatersPagePopularRecsResolved.map((r) => [r.movie.id, r])),
    ...Object.fromEntries(secondaryStripRecsResolved.map((r) => [r.movie.id, r])),
    ...Object.fromEntries(theaterRecs.map(r => [r.movie.id, r])),
    ...Object.fromEntries(moreForYouStrip.map((row) => [row.rec.movie.id, row.rec])),
    ...Object.fromEntries(recommendations.map(r => [r.movie.id, r])),
    ...yourPicksCatalogPredRecMap,
    ...Object.fromEntries(discoverRecsResolved.map((r) => [r.movie.id, r])),
  }), [streamingMovieRecsResolved, streamingTvRecsResolved, whatsHotRecsResolved, pulseTrendingRecsResolved, pulsePopularRecsResolved, inTheatersPagePopularRecsResolved, secondaryStripRecsResolved, theaterRecs, moreForYouStrip, recommendations, yourPicksCatalogPredRecMap, discoverRecsResolved]);
  const FILTERS = ["All", "Movies", "TV Shows"];
  const rateMoreQueue = rateMoreMovies.length > 0 ? rateMoreMovies : obMovies;
  const rateMoreMovie = rateMoreQueue[obStep] ?? null;
  const yourPicksLoading = matchLoading || moreStripsLoading;

  /** Loading placeholders for horizontal strips; `showKind` adds lower-left pill (Your picks ✨/📈). */
  function SkeletonStrip({ count = 7, showKind = false }) {
    return (
      <div className="strip" aria-hidden="true">
        {Array.from({ length: count }).map((_, idx) => (
          <div className="strip-card-skeleton" key={`sk-${idx}`}>
            <div className="skel-poster">
              {showKind && <div className="skel-kind-icon" />}
            </div>
          </div>
        ))}
      </div>
    );
  }

  const cinemastroTitleKeysData = useMemo(() => {
    const s = new Set();
    const addMovie = (m) => {
      const k = mediaIdKey(m);
      if (k) s.add(k);
    };
    const addRec = (r) => {
      if (r?.movie) addMovie(r.movie);
    };
    for (const m of catalogue) addMovie(m);
    for (const id of Object.keys(userRatings)) s.add(id);
    for (const r of theaterRecs) addRec(r);
    for (const r of inTheatersPagePopularRecsResolved) addRec(r);
    for (const r of whatsHotRecsResolved) addRec(r);
    for (const r of streamingMovieRecsResolved) addRec(r);
    for (const r of streamingTvRecsResolved) addRec(r);
    for (const r of secondaryStripRecsResolved) addRec(r);
    for (const row of moreForYouStrip) addRec(row.rec);
    for (const m of discoverItems) addMovie(m);
    for (const r of moodResults) addRec(r);
    if (selectedMovie?.movie) addMovie(selectedMovie.movie);
    for (const m of watchlist) addMovie(m);
    const keys = [...s].sort();
    return { keys, sig: keys.join("\x1e") };
  }, [
    catalogue,
    userRatings,
    theaterRecs,
    inTheatersPagePopularRecsResolved,
    whatsHotRecsResolved,
    streamingMovieRecsResolved,
    streamingTvRecsResolved,
    secondaryStripRecsResolved,
    moreForYouStrip,
    discoverItems,
    moodResults,
    selectedMovie,
    watchlist,
  ]);

  cinemastroFetchKeysRef.current = cinemastroTitleKeysData.keys;

  useEffect(() => {
    const sig = cinemastroTitleKeysData.sig;
    if (!sig) return undefined;

    let cancelled = false;
    const chunk = (arr, n) => {
      const out = [];
      for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
      return out;
    };

    const run = async () => {
      const keys = cinemastroFetchKeysRef.current;
      if (!keys.length) return;
      for (const part of chunk(keys, 120)) {
        if (cancelled) return;
        const payload = [];
        const seenSig = new Set();
        for (const key of part) {
          const p = parseMediaKey(key);
          if (!p) continue;
          const rowSig = `${p.type}:${p.tmdbId}`;
          if (seenSig.has(rowSig)) continue;
          seenSig.add(rowSig);
          payload.push({ tmdb_id: p.tmdbId, media_type: p.type });
        }
        if (!payload.length) continue;
        const { data, error } = await supabase.rpc("get_cinemastro_title_avgs", { p_titles: payload });
        if (cancelled) return;
        if (error) {
          console.warn("get_cinemastro_title_avgs:", error.message);
          continue;
        }
        const rows = normalizeCinemastroRpcRows(data);
        const batchMerge = {};
        for (const row of rows) {
          const k = cinemastroAvgKeyFromRow(row);
          if (!k) continue;
          const sc = Number(row.avg_score);
          if (!Number.isFinite(sc)) continue;
          const rc = Number(row.rating_count);
          batchMerge[k] = {
            avgScore: sc,
            ratingCount: Number.isFinite(rc) ? rc : 0,
          };
        }
        if (!cancelled && Object.keys(batchMerge).length) {
          setCinemastroAvgByKey((prev) => ({ ...prev, ...batchMerge }));
        }
      }
    };

    /* Strips resolve in waves; sig flips often. Immediate fetch + stale=true aborts every run before
       any chunk finishes. Debounce so one batch runs after keys settle (detail refresh still instant). */
    const debounceMs = 520;
    const t = window.setTimeout(() => {
      void run();
    }, debounceMs);

    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [cinemastroTitleKeysData.sig]);

  async function refreshCinemastroAvgForMediaId(movieId) {
    const p = parseMediaKey(movieId);
    if (!p) return;
    const { data, error } = await supabase.rpc("get_cinemastro_title_avgs", {
      p_titles: [{ tmdb_id: p.tmdbId, media_type: p.type }],
    });
    if (error) return;
    const rows = normalizeCinemastroRpcRows(data);
    const row = rows[0];
    if (!row) return;
    const k = cinemastroAvgKeyFromRow(row);
    if (!k) return;
    const sc = Number(row.avg_score);
    if (!Number.isFinite(sc)) return;
    const rc = Number(row.rating_count);
    setCinemastroAvgByKey((prev) => ({
      ...prev,
      [k]: { avgScore: sc, ratingCount: Number.isFinite(rc) ? rc : 0 },
    }));
  }

  function StripPosterBadge({ movie, predicted, predictedNeighborCount = 0, preferPersonalPredicted = false }) {
    const bd = stripBadgeDisplay(
      movie,
      userRatings[movie.id],
      predicted,
      cinemastroAvgByKey,
      predictedNeighborCount,
      preferPersonalPredicted,
    );
    const showMeter =
      bd.pillClass === "strip-badge--cinemastro" &&
      bd.cinemastroCount != null &&
      bd.cinemastroCount >= 1;
    return (
      <div
        className={`strip-badge${bd.pillClass ? ` ${bd.pillClass}` : ""}${showMeter ? " strip-badge--with-meter" : ""}`}
        style={{ color: bd.color }}
        title={bd.title || undefined}
      >
        <span className="strip-badge-score">{bd.text}</span>
        {showMeter ? <CinemastroVoteMeter count={bd.cinemastroCount} /> : null}
      </div>
    );
  }

  /** Membership count for detail “create circle” nudge; avoids skip when circles list hasn’t finished first load (`circlesLoaded` false). */
  async function resolveActiveCircleCountForNudge() {
    if (!user) return { ok: true, activeCount: 0 };
    if (circlesLoaded) {
      return {
        ok: true,
        activeCount: circlesList.filter((c) => c?.status === "active").length,
      };
    }
    try {
      const rows = await fetchMyCircles();
      return {
        ok: true,
        activeCount: (rows || []).filter((c) => c?.status === "active").length,
      };
    } catch {
      return { ok: false, activeCount: null };
    }
  }

  async function addRating(movieId, score, options = {}) {
    const skipPublishModal = options.skipPublishModal === true;
    const pendingNavigate = options.pendingNavigate ?? "none";
    const navigateDelayMs = options.navigateDelayMs ?? 800;
    const deferNavigate = options.deferNavigate === true;
    const hadRating = userRatings[movieId] != null;
    ratingSaveFollowUpRef.current = "none";

    setUserShowRatings(prev => ({ ...prev, [movieId]: score }));
    setUserRatings(prev => ({
      ...prev,
      [movieId]: effectiveTitleScore(score, userSeasonRatingsRef.current[movieId]),
    }));
    setWatchlist(prev => prev.filter(m => m.id !== movieId));
    setSelectedToWatch(prev => { const n = { ...prev }; delete n[movieId]; return n; });
    let ratingsUpsertOk = !user;
    if (user) {
      const [type, tmdbId] = movieId.split("-");
      const { error: ratingErr } = await supabase.from("ratings").upsert({ user_id: user.id, tmdb_id: parseInt(tmdbId), media_type: type, score }, { onConflict: "user_id,tmdb_id,media_type" });
      if (ratingErr) console.warn("Could not save rating:", ratingErr.message);
      else {
        ratingsUpsertOk = true;
        void refreshCinemastroAvgForMediaId(movieId);
        scheduleComputeNeighborsRebuild();
      }
      await supabase.from("watchlist").delete().eq("user_id", user.id).eq("tmdb_id", parseInt(tmdbId)).eq("media_type", type);
    }
    if (!ratingsUpsertOk) return false;

    const shouldOpenPublish = Boolean(user) && !skipPublishModal && !hadRating;
    if (shouldOpenPublish) {
      if (options.afterDetailSubmit === true) {
        const { ok: circlesOk, activeCount } = await resolveActiveCircleCountForNudge();
        if (circlesOk && activeCount === 0) {
          if (readNoCirclesDetailRatingNudgeCount() < NO_CIRCLES_DETAIL_RATING_NUDGE_MAX) {
            bumpNoCirclesDetailRatingNudgeCount();
            setNoCirclesAfterDetailRatingModal({
              pendingNavigate: options.pendingNavigate ?? "none",
            });
            return true;
          }
        }
      }
      const defaults = [];
      if (rateTitleReturnCircleIdRef.current) defaults.push(rateTitleReturnCircleIdRef.current);
      if (detailReturnScreenRef.current === "circle-detail" && selectedCircleId) {
        defaults.push(selectedCircleId);
      }
      setPublishRatingModal({
        movieId,
        mode: "afterRate",
        pendingNavigate,
        defaultCircleIds: [...new Set(defaults)],
      });
      ratingSaveFollowUpRef.current = "modal";
      return true;
    }

    if (
      options.afterDetailRatingUpdate === true &&
      Boolean(user) &&
      ratingsUpsertOk
    ) {
      const { ok: circlesOk, activeCount } = await resolveActiveCircleCountForNudge();
      if (
        circlesOk &&
        activeCount === 0 &&
        readNoCirclesDetailRatingNudgeCount() < NO_CIRCLES_DETAIL_RATING_NUDGE_MAX
      ) {
        bumpNoCirclesDetailRatingNudgeCount();
        setNoCirclesAfterDetailRatingModal({
          pendingNavigate: options.pendingNavigate ?? "none",
        });
        return true;
      }
    }

    if (pendingNavigate === "back" && deferNavigate) {
      ratingSaveFollowUpRef.current = "navigate";
      return true;
    }
    if (pendingNavigate === "back") {
      setTimeout(() => goBack(), navigateDelayMs);
    }
    return true;
  }

  async function clearMyRatingForMovieId(movieId) {
    if (!user) return;
    const parts = String(movieId).split("-");
    const type = parts[0];
    const tmdbId = parseInt(parts[1], 10);
    if ((type !== "movie" && type !== "tv") || !Number.isFinite(tmdbId)) return;
    if (type === "tv" && userSeasonRatingsRef.current[movieId]) {
      const { error: sErr } = await supabase
        .from("season_ratings")
        .delete()
        .eq("user_id", user.id)
        .eq("tmdb_id", tmdbId);
      if (sErr) throw new Error(sErr.message || "Could not clear season scores");
    }
    const { error: shErr } = await supabase
      .from("rating_circle_shares")
      .delete()
      .eq("user_id", user.id)
      .eq("tmdb_id", tmdbId)
      .eq("media_type", type);
    if (shErr) throw new Error(shErr.message || "Could not update circles");
    const { error: rErr } = await supabase
      .from("ratings")
      .delete()
      .eq("user_id", user.id)
      .eq("tmdb_id", tmdbId)
      .eq("media_type", type);
    if (rErr) throw new Error(rErr.message || "Could not clear rating");
    const dropKey = (prev) => {
      if (!(movieId in prev)) return prev;
      const n = { ...prev };
      delete n[movieId];
      return n;
    };
    setUserRatings(dropKey);
    setUserShowRatings(dropKey);
    setUserSeasonRatings(dropKey);
    setUserTitleReviews(dropKey);
    setUserSeasonReviews(dropKey);
    userSeasonRatingsRef.current = dropKey(userSeasonRatingsRef.current);
    void refreshCinemastroAvgForMediaId(movieId);
    scheduleComputeNeighborsRebuild();
    setCircleRatedRefreshKey((k) => k + 1);
  }

  function seasonScoreWriteError(error, fallback) {
    const msg = String(error?.message || "");
    if (error?.code === "42P01" || /season_ratings/i.test(msg)) {
      return "Season scores are not available yet (database update pending).";
    }
    return msg || fallback;
  }

  /** Local state after a season write: season map, effective title score (season mean, else whole-show score). */
  function applyLocalSeasonScores(movieId, nextSeasons) {
    const hasSeasons = nextSeasons && Object.keys(nextSeasons).length > 0;
    const nextAll = { ...userSeasonRatingsRef.current };
    if (hasSeasons) nextAll[movieId] = nextSeasons;
    else delete nextAll[movieId];
    userSeasonRatingsRef.current = nextAll;
    setUserSeasonRatings(nextAll);
    const eff = effectiveTitleScore(userShowRatingsRef.current[movieId], hasSeasons ? nextSeasons : null);
    setUserRatings((prev) => {
      const n = { ...prev };
      if (eff == null) delete n[movieId];
      else n[movieId] = eff;
      return n;
    });
    void refreshCinemastroAvgForMediaId(movieId);
    scheduleComputeNeighborsRebuild();
    setCircleRatedRefreshKey((k) => k + 1);
  }

  async function saveSeasonRating(movie, seasonNumber, score) {
    if (!user) throw new Error("Sign in to rate seasons.");
    const tmdbId = Number(movie?.tmdbId);
    const n = Number(seasonNumber);
    if (movie?.type !== "tv" || !Number.isFinite(tmdbId) || !Number.isInteger(n) || n < 1) return;
    const movieId = movie.id;
    const hadRating = userRatings[movieId] != null;
    const { error } = await supabase
      .from("season_ratings")
      .upsert(
        { user_id: user.id, tmdb_id: tmdbId, season_number: n, score },
        { onConflict: "user_id,tmdb_id,season_number" },
      );
    if (error) throw new Error(seasonScoreWriteError(error, "Could not save season score."));
    applyLocalSeasonScores(movieId, { ...(userSeasonRatingsRef.current[movieId] || {}), [n]: score });
    if (!hadRating && publishModalCircles.length > 0) {
      const defaults = [];
      if (rateTitleReturnCircleIdRef.current) defaults.push(rateTitleReturnCircleIdRef.current);
      if (detailReturnScreenRef.current === "circle-detail" && selectedCircleId) defaults.push(selectedCircleId);
      setPublishRatingModal({
        movieId,
        mode: "afterRate",
        pendingNavigate: "none",
        defaultCircleIds: [...new Set(defaults)],
      });
    }
  }

  async function clearSeasonRating(movie, seasonNumber) {
    if (!user) return;
    const tmdbId = Number(movie?.tmdbId);
    const n = Number(seasonNumber);
    if (movie?.type !== "tv" || !Number.isFinite(tmdbId) || !Number.isInteger(n)) return;
    const movieId = movie.id;
    const { error } = await supabase
      .from("season_ratings")
      .delete()
      .eq("user_id", user.id)
      .eq("tmdb_id", tmdbId)
      .eq("season_number", n);
    if (error) throw new Error(seasonScoreWriteError(error, "Could not clear season score."));
    const next = { ...(userSeasonRatingsRef.current[movieId] || {}) };
    delete next[n];
    applyLocalSeasonScores(movieId, next);
    setUserSeasonReviews((prev) => {
      const cur = { ...(prev[movieId] || {}) };
      if (!(n in cur)) return prev;
      delete cur[n];
      const out = { ...prev };
      if (Object.keys(cur).length === 0) delete out[movieId];
      else out[movieId] = cur;
      return out;
    });
  }

  function reviewTarget(movie, seasonNumber) {
    const tmdbId = Number(movie?.tmdbId);
    const mediaType = movie?.type === "tv" ? "tv" : movie?.type === "movie" ? "movie" : "";
    const season = seasonNumber == null ? 0 : Number(seasonNumber);
    if (!mediaType || !Number.isFinite(tmdbId)) return null;
    if (season !== 0 && (mediaType !== "tv" || !Number.isInteger(season) || season < 1)) return null;
    return { tmdbId, mediaType, season, movieId: movie.id };
  }

  function rememberReview(movieId, season, body) {
    if (season === 0) {
      setUserTitleReviews((prev) => ({ ...prev, [movieId]: body }));
      return;
    }
    setUserSeasonReviews((prev) => ({
      ...prev,
      [movieId]: { ...(prev[movieId] || {}), [season]: body },
    }));
  }

  function forgetReview(movieId, season) {
    if (season === 0) {
      setUserTitleReviews((prev) => {
        if (!(movieId in prev)) return prev;
        const next = { ...prev };
        delete next[movieId];
        return next;
      });
      return;
    }
    setUserSeasonReviews((prev) => {
      const cur = { ...(prev[movieId] || {}) };
      if (!(season in cur)) return prev;
      delete cur[season];
      const next = { ...prev };
      if (Object.keys(cur).length === 0) delete next[movieId];
      else next[movieId] = cur;
      return next;
    });
  }

  async function saveMyReview(movie, seasonNumber, text) {
    if (!user) throw new Error("Sign in to save a review.");
    const target = reviewTarget(movie, seasonNumber);
    if (!target) throw new Error("Could not save review.");
    const problem = reviewBodyError(text);
    if (problem) throw new Error(problem);
    const body = normalizeReviewBody(text);
    const { error } = await supabase.from("rating_reviews").upsert(
      {
        user_id: user.id,
        tmdb_id: target.tmdbId,
        media_type: target.mediaType,
        season_number: target.season,
        body,
        show_on_cinemastro: true,
      },
      { onConflict: "user_id,tmdb_id,media_type,season_number" },
    );
    if (error) throw new Error(reviewWriteError(error, "Could not save review."));
    rememberReview(target.movieId, target.season, body);
    setCircleReviewReloadKey((k) => k + 1);
  }

  async function clearMyReview(movie, seasonNumber) {
    if (!user) throw new Error("Sign in to clear a review.");
    const target = reviewTarget(movie, seasonNumber);
    if (!target) return;
    const { error } = await supabase
      .from("rating_reviews")
      .delete()
      .eq("user_id", user.id)
      .eq("tmdb_id", target.tmdbId)
      .eq("media_type", target.mediaType)
      .eq("season_number", target.season);
    if (error) throw new Error(reviewWriteError(error, "Could not clear review."));
    forgetReview(target.movieId, target.season);
    setCircleReviewReloadKey((k) => k + 1);
  }

  async function completePublishRatingModal(selectedIds) {
    const ctx = publishRatingModal;
    if (!ctx) return;
    setPublishModalBusy(true);
    setPublishModalError("");
    try {
      if (ctx.mode === "forward") {
        await addRatingCircleShares(ctx.movieId, selectedIds);
      } else {
        await syncRatingCircleShares(ctx.movieId, selectedIds);
      }
      const publishedMovie =
        movieLookupById.get(ctx.movieId) ??
        (selectedMovie?.movie?.id === ctx.movieId ? selectedMovie.movie : null);
      if (selectedIds.length > 0) {
        await saveCircleSavedTitlePoster(ctx.movieId, publishedMovie?.poster);
      }
      notifyCircleBadgePush(selectedIds, { alert: true });
      const nav = ctx.pendingNavigate;
      setPublishRatingModal(null);
      setPublishModalBusy(false);
      setCircleRatedRefreshKey((k) => k + 1);
      if (nav === "back") goBack();
    } catch (e) {
      setPublishModalBusy(false);
      setPublishModalError(e?.message || "Could not save.");
    }
  }

  function cancelPublishRatingModal() {
    const ctx = publishRatingModal;
    const nav = ctx?.pendingNavigate;
    setPublishRatingModal(null);
    setPublishModalBusy(false);
    setPublishModalError("");
    if (ctx?.mode === "afterRate" && nav === "back") goBack();
  }

  function cancelNoCirclesAfterDetailRatingModal() {
    const nav = noCirclesAfterDetailRatingModal?.pendingNavigate;
    setNoCirclesAfterDetailRatingModal(null);
    if (nav === "back") goBack();
  }

  function openCreateCircleFromNoCirclesAfterDetailRatingModal() {
    setNoCirclesAfterDetailRatingModal(null);
    openCreateCircleSheet();
  }

  function dismissZeroCirclesHomeNudgeModal() {
    setZeroCirclesHomeNudgeModalOpen(false);
  }

  function openCreateCircleFromZeroCirclesHomeNudgeModal() {
    setZeroCirclesHomeNudgeModalOpen(false);
    openCreateCircleSheet();
  }

  function dismissZeroCirclesListBannerForSession() {
    try {
      sessionStorage.setItem(ZERO_CIRCLES_LIST_BANNER_DISMISSED_SESSION_KEY, "1");
    } catch {
      /* ignore */
    }
    setZeroCirclesBannerSessionDismissed(true);
  }

  function neverShowZeroCirclesListBanner() {
    try {
      localStorage.setItem(ZERO_CIRCLES_LIST_BANNER_NEVER_KEY, "1");
    } catch {
      /* ignore */
    }
    setZeroCirclesBannerNever(true);
  }

  function togglePublishCirclePick(circleId) {
    setPublishModalSelection((prev) => {
      const n = new Set(prev);
      if (n.has(circleId)) n.delete(circleId);
      else n.add(circleId);
      return n;
    });
  }

  function startDefaultRateMore() {
    setRateMoreMovies([]);
    setRateMoreContextMovieId(null);
    setRateSimilarError("");
    setObStep(0);
    setSliderVal(7);
    setSliderTouched(false);
    setScreen("rate-more");
  }

  /**
   * v3.2.0: Neighbor overlap from `ratings` only — do not require rows in `catalogueForRecs`.
   * Rank by overlap + avg score (+ same-type boost); hydrate via catalogue or TMDB detail; drop animation.
   */
  async function fetchNeighborOverlapTitlesFor(movie, limit = ONBOARDING_COUNT) {
    const tmdbId = Number(movie?.tmdbId);
    const mediaType = movie?.type === "tv" ? "tv" : "movie";
    if (!Number.isFinite(tmdbId)) return [];

    const { data: seedRatings, error: seedErr } = await supabase
      .from("ratings")
      .select("user_id")
      .eq("tmdb_id", tmdbId)
      .eq("media_type", mediaType)
      .limit(450);
    if (seedErr) throw new Error(seedErr.message || "Could not load overlap users");

    const overlapUserIds = [...new Set((seedRatings || []).map((r) => r.user_id).filter(Boolean))].slice(0, 300);
    if (overlapUserIds.length === 0) return [];

    const { data: overlapRatings, error: overlapErr } = await supabase
      .from("ratings")
      .select("user_id, tmdb_id, media_type, score")
      .in("user_id", overlapUserIds)
      .limit(20000);
    if (overlapErr) throw new Error(overlapErr.message || "Could not load overlap ratings");

    const ratedIds = new Set(Object.keys(userRatings));
    const blockedIds = new Set([
      ...ratedIds,
      ...watchlist.map((m) => m.id),
      `${mediaType}-${tmdbId}`,
    ]);
    const agg = new Map();

    for (const row of overlapRatings || []) {
      const mt = row.media_type === "tv" ? "tv" : "movie";
      const tid = Number(row.tmdb_id);
      if (!Number.isFinite(tid)) continue;
      const rid = `${mt}-${tid}`;
      if (blockedIds.has(rid)) continue;
      let rec = agg.get(rid);
      if (!rec) {
        rec = { mediaType: mt, tmdbId: tid, userIds: new Set(), scoreSum: 0, scoreCount: 0 };
        agg.set(rid, rec);
      }
      rec.userIds.add(row.user_id);
      const s = Number(row.score);
      if (Number.isFinite(s)) {
        rec.scoreSum += s;
        rec.scoreCount += 1;
      }
    }

    const ranked = [...agg.values()]
      .map((x) => {
        const overlapN = x.userIds.size;
        const avgScore = x.scoreCount > 0 ? x.scoreSum / x.scoreCount : 0;
        const sameTypeBoost = x.mediaType === mediaType ? 1.15 : 1;
        const rank = (overlapN * 1.9 + avgScore * 0.65) * sameTypeBoost;
        return { ...x, rank };
      })
      .sort((a, b) => b.rank - a.rank);

    const pool = ranked.slice(0, RATE_NOW_OVERLAP_CANDIDATE_CAP);
    const catalogueById = new Map(catalogueForRecs.map((m) => [m.id, m]));
    const needFetch = [];
    for (const c of pool) {
      const rid = `${c.mediaType}-${c.tmdbId}`;
      if (!catalogueById.has(rid)) needFetch.push(c);
    }

    const tmdbByRid = new Map();
    for (let i = 0; i < needFetch.length; i += RATE_NOW_TMDB_FETCH_CONCURRENCY) {
      const chunk = needFetch.slice(i, i + RATE_NOW_TMDB_FETCH_CONCURRENCY);
      const settled = await Promise.all(
        chunk.map(async (c) => {
          const rid = `${c.mediaType}-${c.tmdbId}`;
          const raw = await fetchTMDB(`/${c.mediaType}/${c.tmdbId}?language=en-US`);
          if (isTmdbApiErrorPayload(raw) || raw?.id == null) return null;
          return [rid, normalizeTMDBItem(raw, c.mediaType)];
        }),
      );
      for (const row of settled) {
        if (row) tmdbByRid.set(row[0], row[1]);
      }
    }

    const out = [];
    for (const c of pool) {
      if (out.length >= limit) break;
      const rid = `${c.mediaType}-${c.tmdbId}`;
      const m = catalogueById.get(rid) ?? tmdbByRid.get(rid);
      if (!m) continue;
      if (hasExcludedGenre(m)) continue;
      out.push(m);
    }
    return out;
  }

  /** v3.2.0: Queue from overlap+TMDB hydrate (`fetchNeighborOverlapTitlesFor`); fallback still catalogue popularity. */
  async function handleRateNowForPrediction(movie) {
    setRateSimilarLoading(true);
    setRateSimilarError("");
    try {
      let queue = await fetchNeighborOverlapTitlesFor(movie, ONBOARDING_COUNT);
      if (queue.length === 0) {
        const fallbackType = movie?.type === "tv" ? "tv" : "movie";
        const blockedIds = new Set([...Object.keys(userRatings), ...watchlist.map((m) => m.id), movie?.id].filter(Boolean));
        queue = catalogueForRecs
          .filter((m) => m.type === fallbackType && !blockedIds.has(m.id))
          .sort((a, b) => (Number(b.popularity) || 0) - (Number(a.popularity) || 0))
          .slice(0, ONBOARDING_COUNT);
      }
      if (queue.length === 0) {
        setRateSimilarError("No similar titles available right now.");
        return;
      }
      setRateMoreMovies(queue);
      setRateMoreContextMovieId(movie?.id || null);
      setObStep(0);
      setSliderVal(7);
      setSliderTouched(false);
      setScreen("rate-more");
    } catch (e) {
      console.error(e);
      setRateSimilarError("Could not load similar titles right now.");
    } finally {
      setRateSimilarLoading(false);
    }
  }

  function exitRateMoreFlow() {
    const contextMovieId = rateMoreContextMovieId;
    setRateMoreMovies([]);
    setRateMoreContextMovieId(null);
    setRateSimilarError("");
    if (contextMovieId) {
      const contextMovie = catalogue.find((m) => m.id === contextMovieId) || selectedMovie?.movie;
      if (contextMovie) {
        void openDetail(contextMovie, recMap[contextMovieId] || null);
        return;
      }
    }
    setNavTab("home");
    setScreen(weekendHomeScreen());
  }

  function advanceOb() {
    setSliderVal(7); setSliderTouched(false);
    if (obStep < rateMoreQueue.length - 1) {
      setObStep(s => s + 1);
    } else {
      void markOnboardingComplete();
      if (screen === "rate-more") {
        exitRateMoreFlow();
      }
      else { setScreen("loading-recs"); setTimeout(() => { setNavTab("home"); setScreen(weekendHomeScreen()); }, 2200); }
    }
  }

  function confirmRating() {
    if (rateMoreQueue[obStep]) void addRating(rateMoreQueue[obStep].id, sliderVal, { skipPublishModal: true });
    advanceOb();
  }

  /** v3.2.1: Navigate immediately; fetch `predict` in background and show skeleton until settled. */
  /**
   * One title, read from `ratings` (and `season_ratings` for a show) when the screen opens.
   * Fills the login copy for this title only. An empty or failed read leaves that copy alone.
   */
  async function refreshOpenDetailRating(movieId) {
    const [type, idRaw] = String(movieId || "").split("-");
    const tmdbId = parseInt(idRaw, 10);
    if ((type !== "movie" && type !== "tv") || !Number.isFinite(tmdbId)) return;
    const { data: sessWrap } = await supabase.auth.getSession();
    const uid = sessWrap?.session?.user?.id;
    if (!uid) return;
    const { data: ratingRow, error: ratingErr } = await supabase
      .from("ratings")
      .select("score, score_from_seasons")
      .eq("user_id", uid)
      .eq("tmdb_id", tmdbId)
      .eq("media_type", type)
      .maybeSingle();
    if (ratingErr) return;
    let seasonRows = [];
    if (type === "tv") {
      const { data, error } = await supabase
        .from("season_ratings")
        .select("tmdb_id, season_number, score")
        .eq("user_id", uid)
        .eq("tmdb_id", tmdbId);
      if (error) return;
      seasonRows = data || [];
    }
    const key = `${type}-${tmdbId}`;
    const wholeMap = {};
    const anchorScores = {};
    if (ratingRow && Number.isFinite(Number(ratingRow.score))) {
      if (ratingRow.score_from_seasons === true) anchorScores[key] = Number(ratingRow.score);
      else wholeMap[key] = Number(ratingRow.score);
    }
    const seasonForKey = seasonRatingsMapFromRows(seasonRows);
    const ratingsMap = buildEffectiveRatingsMap(wholeMap, seasonForKey);
    for (const [k, score] of Object.entries(anchorScores)) {
      if (!(k in ratingsMap)) ratingsMap[k] = score;
    }
    if (key in wholeMap) {
      const score = wholeMap[key];
      setUserShowRatings((prev) => (prev[key] === score ? prev : { ...prev, [key]: score }));
    }
    if (seasonForKey[key] && Object.keys(seasonForKey[key]).length > 0) {
      const seasons = seasonForKey[key];
      userSeasonRatingsRef.current = { ...userSeasonRatingsRef.current, [key]: seasons };
      setUserSeasonRatings((prev) => ({ ...prev, [key]: seasons }));
    }
    if (key in ratingsMap) {
      const score = ratingsMap[key];
      setUserRatings((prev) => (prev[key] === score ? prev : { ...prev, [key]: score }));
    }
  }

  function openDetail(movie, prediction, opts = {}) {
    const pred = prediction ?? null;
    const s = screenRef.current;
    let detailRateEntryNext = "other";
    if (s === "discover" && rateTitleReturnCircleIdRef.current != null) {
      detailReturnScreenRef.current = "circle-detail";
      detailRateEntryNext = "circle";
    } else if (s === "discover") {
      detailReturnScreenRef.current = s;
      detailRateEntryNext = "discover";
    } else if (s === "circle-detail") {
      detailReturnScreenRef.current = "circle-detail";
      detailRateEntryNext = "circle";
    } else {
      detailReturnScreenRef.current = s;
      detailRateEntryNext = "other";
    }
    setDetailRateEntry(detailRateEntryNext);
    // Distinct URL per detail step so iOS edge-swipe / Mac trackpad back can popstate (v2.1.0). Community avg on detail from v3.0.0 RPC.
    if (opts.skipHistoryPush) {
      detailHistoryPushedRef.current = false;
    } else {
      history.pushState({ cinemastroDetail: true }, "", spaUrlForOverlay({ detail: movie.id }));
      detailHistoryPushedRef.current = true;
    }
    // Show skeleton until we know session + whether to call Edge — `user` from React can lag `getSession()` after refresh.
    setSelected({ movie, prediction: pred, predictionLoading: true });
    void refreshCinemastroAvgForMediaId(movie.id);
    void refreshOpenDetailRating(movie.id);
    const showLevelScore = userShowRatings[movie.id];
    setDetailRateOpen(false);
    setDetailRateTab("rating");
    setDetailReviewErr("");
    setDetailReviewDraft(userTitleReviews[movie.id] || "");
    if (opts.startEditing && showLevelScore != null) {
      setDetailEditRating(true);
      setDetailClearRatingConfirm(false);
      setDetailClearRatingErr("");
      setDetailRating(showLevelScore);
      setDetailTouched(true);
    } else {
      setDetailEditRating(false);
      setDetailClearRatingConfirm(false);
      setDetailClearRatingErr("");
      setDetailRating(7);
      /** Chips: require an explicit pick; show **—** until then (6.1.0). */
      setDetailTouched(showLevelScore != null);
    }
    /** Title detail is a fixed overlay; keep underlying `screen` so strips stay mounted and horizontal scroll is preserved. */
    const movieId = movie.id;
    void (async () => {
      try {
        const { data: sessWrap } = await supabase.auth.getSession();
        const sessionUser = sessWrap?.session?.user ?? null;
        /** `getSession()` can lag behind React `user` after refresh; do not skip `predict_cached` in that gap. */
        const authedForCf = Boolean(sessionUser?.id ?? user?.id);
        const hasRatings = Object.keys(userRatings).length > 0;
        const neighborN = Number(pred?.neighborCount ?? pred?.neighbor_count ?? 0);
        const alreadyHaveCf =
          pred != null &&
          neighborN >= 1 &&
          normalizeDetailPredictionPayload(pred) != null;
        const needsPredict = authedForCf && hasRatings && !alreadyHaveCf;

        if (!needsPredict) {
          setSelected((prev) => {
            if (!prev || prev.movie?.id !== movieId) return prev;
            const nextPred =
              pred != null ? (normalizeDetailPredictionPayload(pred) ?? pred) : null;
            return { ...prev, prediction: nextPred, predictionLoading: false };
          });
          return;
        }

        const result = await invokeMatch({ action: "predict_cached", userRatings, movieId });
        const { data, error } = result;
        if (error) logMatchInvokeFailure("predict_cached (detail)", result);
        const raw = !error ? predictionFromMatchPredictCachedData(data, movieId) : null;
        const nextPred = normalizeDetailPredictionPayload(raw);
        setSelected((prev) => {
          if (!prev || prev.movie?.id !== movieId) return prev;
          return { ...prev, prediction: nextPred, predictionLoading: false };
        });
      } catch (e) {
        console.warn("[match invoke] predict_cached (detail) threw:", e);
        setSelected((prev) => {
          if (!prev || prev.movie?.id !== movieId) return prev;
          return { ...prev, prediction: null, predictionLoading: false };
        });
      }
    })();
  }

  function goBack() {
    if (detailHistoryPushedRef.current) {
      history.back();
      return;
    }
    history.replaceState(null, "", spaUrlWithoutOverlays());
    setDetailEditRating(false);
    setDetailClearRatingConfirm(false);
    setDetailClearRatingErr("");
    setDetailRateEntry(null);
    setSelected(null);
    /** Underlying screen was never switched to `"detail"`; no `setScreen` — avoids remounting strips. */
  }

  function openLegalPage(target) {
    if (!SPA_LEGAL_SCREENS.has(target)) return;
    legalReturnScreenRef.current = screenRef.current;
    history.pushState({ cinemastroLegal: true }, "", spaUrlForOverlay({ legal: target }));
    legalHistoryPushedRef.current = true;
    setScreen(target);
  }

  function closeLegalPage() {
    if (legalHistoryPushedRef.current) {
      history.back();
      return;
    }
    history.replaceState(null, "", spaUrlWithoutOverlays());
    const ret = legalReturnScreenRef.current;
    legalReturnScreenRef.current = null;
    setScreen(ret ?? weekendHomeScreen());
  }

  async function dismissPostOnboardingHelpTour() {
    await markPostOnboardingHelpSeen();
    setPostOnboardingHelpOpen(false);
  }

  async function openFullHelpFromPostOnboardingTour() {
    await dismissPostOnboardingHelpTour();
    openLegalPage("help");
  }

  /** v4.0.8: Landing surface is now Circles; "home" as a screen has been retired. `navTab === "home"`
   *  stays as the idle bottom-nav sentinel (i.e. neither Mood nor Profile is active). */
  function goHome() {
    const s = screenRef.current;
    if (s === "onboarding" || s === "rate-more") void markOnboardingComplete();
    history.replaceState(null, "", spaUrlWithoutOverlays());
    detailHistoryPushedRef.current = false;
    legalHistoryPushedRef.current = false;
    setNavTab("home");
    setScreen(weekendHomeScreen());
    setSelected(null);
    setDetailEditRating(false);
    setDetailClearRatingConfirm(false);
    setDetailClearRatingErr("");
    setDetailRateEntry(null);
    setShowAvatarMenu(false);
  }

  // ============================================================================================
  // Circles (Phase A) — data loaders + actions. Uses the supabase client directly (no Edge yet).
  // ============================================================================================

  const refreshCircleUnseenBadges = useCallback(async () => {
    if (!user) {
      setCircleUnseenById({});
      void clearAppIconBadge();
      return;
    }
    try {
      const rows = await fetchMyCircleUnseenActivity();
      const next = {};
      for (const r of rows) {
        next[r.circleId] = { unseenOthers: r.unseenOthers, latest: r.latestShareAt };
      }
      setCircleUnseenById(next);
      void syncAppIconBadgeCount(sumCircleUnseenOthers(rows));
    } catch (e) {
      console.warn("Circles: fetchMyCircleUnseenActivity failed", e);
    }
  }, [user]);

  /** @returns {Promise<string | null | undefined>} `undefined` if skipped, `null` if error/null RPC, else ISO-ish watermark string. */
  const checkRemoteCircleNewActivity = useCallback(async () => {
    if (screen !== "circle-detail" || !selectedCircleId) return undefined;
    if (circleDetailData && circleDetailData.memberCount < 2) return undefined;
    if (circleStripLoading) return undefined;
    const baseline = circleDetailActivityWatermarkRef.current;
    try {
      const remote = await getCircleOthersActivityWatermark(selectedCircleId);
      if (remote == null) return null;
      if (baseline == null) {
        setCircleDetailShowNewActivityBar(true);
        return remote;
      }
      if (new Date(remote) > new Date(baseline)) {
        setCircleDetailShowNewActivityBar(true);
      }
      return remote;
    } catch (e) {
      console.warn("Circles: activity watermark check failed", e);
      return null;
    }
  }, [screen, selectedCircleId, circleDetailData, circleStripLoading]);
  checkRemoteCircleNewActivityRef.current = checkRemoteCircleNewActivity;

  useEffect(() => {
    if (!user) {
      setCircleUnseenById({});
      return;
    }
    void refreshCircleUnseenBadges();
    void registerNativePush();
  }, [user, refreshCircleUnseenBadges]);

  // Tap on circle activity push → open that circle (native).
  useEffect(() => {
    if (!user) return;
    const onPushOpen = (ev) => {
      const id = ev?.detail?.circleId;
      if (typeof id === "string" && id.trim()) openCircleDetail(id.trim());
    };
    window.addEventListener(CIRCLE_PUSH_OPEN_EVENT, onPushOpen);
    return () => window.removeEventListener(CIRCLE_PUSH_OPEN_EVENT, onPushOpen);
    // openCircleDetail is a stable-enough screen nav; rebind when user changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      void refreshCircleUnseenBadges();
      void checkRemoteCircleNewActivity();
      // iOS / PWA: first tick can run before the tab is fully active; re-check once.
      window.setTimeout(() => {
        void checkRemoteCircleNewActivity();
      }, 500);
    };
    const onFoc = () => {
      void refreshCircleUnseenBadges();
      void checkRemoteCircleNewActivity();
    };
    // pageshow: iOS and mobile often resume with persisted=false (bfcache is for back/forward).
    // Desktop alt-tab may use window focus; PWA/ Safari may not. Always resync on pageshow.
    const onPageShow = () => {
      void refreshCircleUnseenBadges();
      void checkRemoteCircleNewActivity();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onFoc);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onFoc);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [user, refreshCircleUnseenBadges, checkRemoteCircleNewActivity]);

  // In-foreground: no OS “resume” event while you stay on this screen — must poll. Ref keeps the
  // timeout chain from resetting on every checkRemoteCircleNewActivity / circleDetailData reference churn.
  const circleDetailIdForPoll = circleDetailData?.id;
  const circleMemberCountForPoll = circleDetailData?.memberCount;
  useEffect(() => {
    if (!user || screen !== "circle-detail" || !selectedCircleId) return;
    if (!circleDetailIdForPoll || !circleMemberCountForPoll || circleMemberCountForPoll < 2) return;
    let cancelled = false;
    let timeoutId = 0;
    let tier = 0;
    let lastRemote = null;

    const scheduleNext = () => {
      if (cancelled) return;
      const delay = CIRCLE_WATERMARK_POLL_MS[Math.min(tier, CIRCLE_WATERMARK_POLL_MS.length - 1)];
      timeoutId = window.setTimeout(runTick, delay);
    };

    const runTick = async () => {
      if (cancelled) return;
      if (document.visibilityState !== "visible") {
        scheduleNext();
        return;
      }
      const run = checkRemoteCircleNewActivityRef.current;
      if (typeof run !== "function") {
        scheduleNext();
        return;
      }
      const remote = await run();
      if (cancelled) return;
      if (remote === undefined) {
        scheduleNext();
        return;
      }
      if (remote === null) {
        scheduleNext();
        return;
      }
      if (lastRemote != null && remote === lastRemote) {
        tier = Math.min(tier + 1, CIRCLE_WATERMARK_POLL_MS.length - 1);
      } else {
        tier = 0;
      }
      lastRemote = remote;
      scheduleNext();
    };

    scheduleNext();
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [user, screen, selectedCircleId, circleDetailIdForPoll, circleMemberCountForPoll]);

  useEffect(() => {
    if (screen !== "circle-detail" || !selectedCircleId || !user) return;
    let cancelled = false;
    (async () => {
      try {
        await markCircleLastSeen(selectedCircleId);
        if (cancelled) return;
        setCircleUnseenById((prev) => ({
          ...prev,
          [selectedCircleId]: { ...prev[selectedCircleId], unseenOthers: 0 },
        }));
        void refreshCircleUnseenBadges();
      } catch (e) {
        console.warn("Circles: markCircleLastSeen failed", e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [screen, selectedCircleId, user, refreshCircleUnseenBadges]);

  useEffect(() => {
    circleDetailActivityWatermarkRef.current = null;
    setCircleDetailShowNewActivityBar(false);
  }, [selectedCircleId]);

  const reloadMyCircles = useCallback(async ({ silent = false } = {}) => {
    if (!user) return;
    const myNonce = ++reloadCirclesFetchNonceRef.current;
    const showSpinner = !silent;
    if (showSpinner) {
      setCirclesLoading(true);
      setCirclesError("");
    }
    try {
      const rows = await fetchMyCircles();
      if (myNonce !== reloadCirclesFetchNonceRef.current) return;
      setCirclesList((prev) => {
        const fpNew = fingerprintMyCirclesList(rows);
        const fpPrev = fingerprintMyCirclesList(prev);
        if (fpNew === fpPrev) return prev;
        return rows;
      });
      setCirclesLoaded(true);
    } catch (e) {
      if (myNonce !== reloadCirclesFetchNonceRef.current) return;
      if (silent) {
        console.warn("Circles: fetchMyCircles silent refresh failed", e);
      } else {
        console.error("Circles: fetchMyCircles failed", e);
        setCirclesError(e?.message || "Could not load your circles.");
      }
    } finally {
      if (showSpinner) {
        setCirclesLoading(false);
      }
    }
  }, [user]);

  // Initial load once the user is signed in and the circles page is reachable.
  useEffect(() => {
    if (!user) {
      setCirclesList([]);
      setCirclesLoaded(false);
      reloadCirclesFetchNonceRef.current += 1;
      return;
    }
    if (circlesLoaded) return;
    void reloadMyCircles({ silent: false });
  }, [user, circlesLoaded, reloadMyCircles]);

  // Returning to Circles main: unseen badges + silent list reconcile (`docs/PERFORMANCE-CIRCLE-CACHE.md` step 3).
  useEffect(() => {
    if (!user) return;
    if (screen !== "circles") return;
    if (!circlesLoaded) return;
    void refreshCircleUnseenBadges();
    void reloadMyCircles({ silent: true });
  }, [screen, user, circlesLoaded, refreshCircleUnseenBadges, reloadMyCircles]);

  const activeCirclesCount = circlesList.length;
  const eligibleZeroCirclesNudge = useMemo(() => {
    if (!user || !circlesLoaded || !pendingInvitesLoaded) return false;
    const meta = user.user_metadata ?? {};
    const onboardingDone =
      meta.onboarding_complete === true ||
      meta.onboarding_complete === "true" ||
      Object.keys(userRatings).length > 0;
    if (!onboardingDone) return false;
    if (Object.keys(userRatings).length < 1) return false;
    return !circlesList.some((c) => c?.status === "active");
  }, [user, userRatings, circlesList, circlesLoaded, pendingInvitesLoaded]);

  /** Reset circle nudges once they belong to any active circle. */
  useEffect(() => {
    if (!circlesList.some((c) => c?.status === "active")) return;
    try {
      localStorage.removeItem(NO_CIRCLES_DETAIL_RATING_NUDGE_COUNT_KEY);
      localStorage.removeItem(ZERO_CIRCLES_HOME_MODAL_LAST_AT_MS_KEY);
      localStorage.removeItem(ZERO_CIRCLES_LIST_BANNER_NEVER_KEY);
      sessionStorage.removeItem(ZERO_CIRCLES_LIST_BANNER_DISMISSED_SESSION_KEY);
    } catch {
      /* ignore */
    }
    setZeroCirclesBannerNever(false);
    setZeroCirclesBannerSessionDismissed(false);
    setZeroCirclesHomeNudgeModalOpen(false);
  }, [circlesList]);

  useEffect(() => {
    if (!user) {
      setZeroCirclesBannerNever(false);
      setZeroCirclesBannerSessionDismissed(false);
      setZeroCirclesHomeNudgeModalOpen(false);
      return;
    }
    try {
      setZeroCirclesBannerNever(localStorage.getItem(ZERO_CIRCLES_LIST_BANNER_NEVER_KEY) === "1");
      setZeroCirclesBannerSessionDismissed(
        sessionStorage.getItem(ZERO_CIRCLES_LIST_BANNER_DISMISSED_SESSION_KEY) === "1",
      );
    } catch {
      setZeroCirclesBannerNever(false);
      setZeroCirclesBannerSessionDismissed(false);
    }
  }, [user]);

  useEffect(() => {
    postOnboardingHelpOpenRef.current = postOnboardingHelpOpen;
  }, [postOnboardingHelpOpen]);

  useEffect(() => {
    if (!user) return;
    if (screen !== "circles") return;
    if (!eligibleZeroCirclesNudge) return;
    if (!circlesLoaded || !pendingInvitesLoaded) return;
    if (postOnboardingHelpOpen) return;
    if (noCirclesAfterDetailRatingModal) return;
    if (showCreateCircleSheet) return;
    if (publishRatingModal) return;

    const delayMs = 450;
    const timer = window.setTimeout(() => {
      if (postOnboardingHelpOpenRef.current) return;
      if (screen !== "circles") return;
      const lastMs = readZeroCirclesHomeModalLastAtMs();
      if (lastMs != null && Date.now() - lastMs < ZERO_CIRCLES_HOME_MODAL_COOLDOWN_MS) return;
      writeZeroCirclesHomeModalLastAtMs(Date.now());
      setZeroCirclesHomeNudgeModalOpen(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    user,
    screen,
    eligibleZeroCirclesNudge,
    circlesLoaded,
    pendingInvitesLoaded,
    postOnboardingHelpOpen,
    noCirclesAfterDetailRatingModal,
    showCreateCircleSheet,
    publishRatingModal,
  ]);

  useEffect(() => {
    if (screen !== "circles") setZeroCirclesHomeNudgeModalOpen(false);
  }, [screen]);

  const atCircleCap = activeCirclesCount >= CIRCLE_CAP;
  /** Pending invites merged into the main list; hidden entirely at max circles (passdown). */
  const listInvitesShown = atCircleCap ? [] : pendingInvites;

  const circleNameById = useMemo(() => {
    const map = new Map();
    for (const c of circlesList) {
      if (c?.id) map.set(c.id, c.name);
    }
    return map;
  }, [circlesList]);

  const publishModalCircles = useMemo(
    () => circlesList.filter((c) => c?.status === "active"),
    [circlesList],
  );

  /** For “Forward”: active circles other than the source (current circle) — not toggles for the current group. */
  const publishModalForwardDestinations = useMemo(() => {
    const m = publishRatingModal;
    if (!m || m.mode !== "forward" || !m.forwardFromCircleId) return null;
    return publishModalCircles.filter((c) => c.id !== m.forwardFromCircleId);
  }, [publishModalCircles, publishRatingModal]);

  function openCreateCircleSheet() {
    if (atCircleCap) return;
    setCreateCircleName("");
    setCreateCircleDescription("");
    setCreateCircleVibe("Mixed Bag");
    setCreateCircleError("");
    setShowCreateCircleSheet(true);
  }

  function closeCreateCircleSheet() {
    if (createCircleSubmitting) return;
    setShowCreateCircleSheet(false);
    setCreateCircleError("");
  }

  async function submitCreateCircle() {
    if (!user || createCircleSubmitting) return;
    const nameCheck = validateCircleName(createCircleName);
    if (!nameCheck.ok) {
      setCreateCircleError(nameCheck.error);
      return;
    }
    if (createCircleDescription.length > CIRCLE_DESCRIPTION_MAX) {
      setCreateCircleError(`Description must be ${CIRCLE_DESCRIPTION_MAX} characters or fewer.`);
      return;
    }
    if (atCircleCap) {
      setCreateCircleError("You're at the 10-circle limit. Leave one to create another.");
      return;
    }
    setCreateCircleSubmitting(true);
    setCreateCircleError("");
    try {
      const fresh = await createCircle({
        name: nameCheck.name,
        description: createCircleDescription,
        vibe: createCircleVibe,
        creatorId: user.id,
      });
      setCirclesList((prev) => [fresh, ...prev]);
      setShowCreateCircleSheet(false);
      setCreateCircleName("");
      setCreateCircleDescription("");
      setCreateCircleVibe("Mixed Bag");
    } catch (e) {
      console.error("Circles: createCircle failed", e);
      setCreateCircleError(e?.message || "Could not create circle. Please try again.");
    } finally {
      setCreateCircleSubmitting(false);
    }
  }

  function openEditCircleSheet(circle, { closeInfo = false } = {}) {
    if (!circle?.id) return;
    if (!isCircleModerator(circle, user?.id) || circle.status !== "active") return;
    if (closeInfo) setShowCircleInfoSheet(false);
    setEditCircleId(circle.id);
    setEditCircleName(circle.name || "");
    setEditCircleDescription(circle.description || "");
    setEditCircleVibe(circle.vibe && VIBES.some((v) => v.id === circle.vibe) ? circle.vibe : "Mixed Bag");
    setEditCircleError("");
    setShowEditCircleSheet(true);
  }

  function closeEditCircleSheet() {
    if (editCircleSubmitting) return;
    setShowEditCircleSheet(false);
    setEditCircleId(null);
    setEditCircleError("");
  }

  async function submitEditCircle() {
    if (!user || !editCircleId || editCircleSubmitting) return;
    const nameCheck = validateCircleName(editCircleName);
    if (!nameCheck.ok) {
      setEditCircleError(nameCheck.error);
      return;
    }
    if (editCircleDescription.length > CIRCLE_DESCRIPTION_MAX) {
      setEditCircleError(`Description must be ${CIRCLE_DESCRIPTION_MAX} characters or fewer.`);
      return;
    }
    setEditCircleSubmitting(true);
    setEditCircleError("");
    try {
      await updateCircle({
        circleId: editCircleId,
        name: nameCheck.name,
        description: editCircleDescription,
        vibe: editCircleVibe,
      });
      const nextName = nameCheck.name;
      const nextDesc = editCircleDescription.trim() || "";
      setCirclesList((prev) =>
        prev.map((c) =>
          c.id === editCircleId
            ? { ...c, name: nextName, description: nextDesc, vibe: editCircleVibe }
            : c
        )
      );
      setCircleDetailData((d) => {
        if (!d || d.id !== editCircleId) return d;
        const next = { ...d, name: nextName, description: nextDesc, vibe: editCircleVibe };
        setCircleDetailCache(editCircleId, next);
        return next;
      });
      setShowEditCircleSheet(false);
      setEditCircleId(null);
    } catch (e) {
      console.error("Circles: updateCircle failed", e);
      setEditCircleError(e?.message || "Could not save changes. Please try again.");
    } finally {
      setEditCircleSubmitting(false);
    }
  }

  function openCircleDetail(circleId) {
    if (!circleId) return;
    setSelectedCircleId(circleId);
    setCircleDetailData(peekCircleDetailCache(circleId));
    setCircleDetailError("");
    setLeaveCircleError("");
    setCircleStripPayload(peekRecentStripCache(circleId));
    setCircleStripError("");
    setCircleStripExtraMovies(new Map());
    setScreen("circle-detail");
  }

  function backFromCircleDetail() {
    setSelectedCircleId(null);
    setCircleDetailData(null);
    setCircleDetailError("");
    setLeaveCircleError("");
    setLeaveConfirmCircle(null);
    setShowCircleInfoSheet(false);
    setCircleInfoNamesById({});
    setCircleStripPayload(null);
    setCircleStripError("");
    setCircleStripExtraMovies(new Map());
    setScreen("circles");
  }

  // Load circle detail when entering the detail screen (SWR: instant cache + background refetch).
  useEffect(() => {
    if (screen !== "circle-detail") return;
    if (!selectedCircleId) return;
    let cancelled = false;
    const cid = selectedCircleId;
    const baselineFp = fingerprintCircleDetail(peekCircleDetailCache(cid));
    const hadDetailCache = Boolean(baselineFp);
    setCircleDetailLoading(!hadDetailCache);
    setCircleDetailError("");
    (async () => {
      try {
        const detail = await fetchCircleDetail(cid);
        if (cancelled) return;
        if (!detail) {
          setCircleDetailError("This circle is no longer available.");
          setCircleDetailData(null);
          invalidateCircleSwrCaches(cid);
        } else {
          setCircleDetailCache(cid, detail);
          if (fingerprintCircleDetail(detail) !== baselineFp) {
            setCircleDetailData(peekCircleDetailCache(cid));
          }
        }
      } catch (e) {
        if (cancelled) return;
        console.error("Circles: fetchCircleDetail failed", e);
        setCircleDetailError(e?.message || "Could not load circle.");
      } finally {
        if (!cancelled) setCircleDetailLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [screen, selectedCircleId]);

  useEffect(() => {
    setCircleStripExtraMovies(new Map());
    setCircleRecentPhoneIndex(0);
    circleRecentEarlierScrollPreserveRef.current = null;
    circleRecentEarlierSkipCenterOnceRef.current = false;
  }, [selectedCircleId]);

  useEffect(() => {
    const n = Array.isArray(circleStripPayload?.titles) ? circleStripPayload.titles.length : 0;
    setCircleRecentPhoneIndex((i) => (n <= 0 ? 0 : Math.min(Math.max(0, i), n - 1)));
  }, [circleStripPayload]);

  useLayoutEffect(() => {
    const stage = circleRecentPhoneStageRef.current;
    if (!stage) return;
    stage.querySelectorAll("[data-phone-slide], .circle-recent-phone__add").forEach((el) => {
      el.style.transition = "none";
      el.style.transform = "";
    });
    const slide = circleRecentPhoneSlideRef.current;
    slide.animating = false;
    slide.dragging = false;
    slide.dx = 0;
    slide.axis = null;
  }, [circleRecentPhoneIndex]);

  useEffect(() => {
    setCircleRatingsView("recent");
    setCircleGridAllPayload(null);
    setCircleGridAllLoading(false);
    setCircleGridAllLoadingMore(false);
    setCircleGridAllError("");
    setCircleGridTopPayload(null);
    setCircleGridTopLoading(false);
    setCircleGridTopLoadingMore(false);
    setCircleGridTopError("");
  }, [selectedCircleId]);

  // Phase C: circle rated strip (Edge + RPC) — first page only; see loadCircleStripMore.
  useEffect(() => {
    if (screen !== "circle-detail" || !selectedCircleId || !user) {
      return;
    }
    const cid = selectedCircleId;
    if (circleStripRefreshKeySweepRef.current !== circleRatedRefreshKey) {
      invalidateCircleRecentStripCache(cid);
      invalidateCircleGridCaches(cid);
      circleStripRefreshKeySweepRef.current = circleRatedRefreshKey;
    }
    let cancelled = false;
    const baselineFp = fingerprintRecentStripPayload(peekRecentStripCache(cid));
    const hadStripCache = Boolean(baselineFp);
    if (!hadStripCache) {
      setCircleStripPayload(null);
    }
    setCircleStripLoadingMore(false);
    setCircleStripLoading(!hadStripCache);
    setCircleStripError("");
    (async () => {
      try {
        const data = await fetchCircleRatedTitles({
          circleId: cid,
          limit: CIRCLE_STRIP_INITIAL,
          offset: 0,
          view: "recent",
        });
        if (cancelled) return;
        let w = null;
        try {
          w = await getCircleOthersActivityWatermark(cid);
        } catch (we) {
          console.warn("Circles: activity watermark after strip", we);
        }
        if (cancelled) return;
        circleDetailActivityWatermarkRef.current = w;
        setCircleDetailShowNewActivityBar(false);
        setCircleRecentStripCache(cid, data);
        if (fingerprintRecentStripPayload(data) !== baselineFp) {
          setCircleStripPayload(peekRecentStripCache(cid));
        }
      } catch (e) {
        if (cancelled) return;
        console.error("Circles: fetchCircleRatedTitles failed", e);
        setCircleStripError(e?.message || "Could not load circle titles.");
        setCircleStripPayload(null);
        invalidateCircleRecentStripCache(cid);
      } finally {
        if (!cancelled) setCircleStripLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [screen, selectedCircleId, user, circleRatedRefreshKey]);

  useEffect(() => {
    if (!publishRatingModal) {
      setPublishModalSelection(new Set());
      setPublishModalError("");
      return;
    }
    let cancelled = false;
    if (publishRatingModal.mode === "forward") {
      setPublishModalSelection(new Set());
    } else if (publishRatingModal.mode === "manage") {
      fetchRatingCircleShareIds(publishRatingModal.movieId)
        .then((ids) => {
          if (!cancelled) setPublishModalSelection(new Set(ids));
        })
        .catch((e) => {
          if (!cancelled) setPublishModalError(e?.message || "Could not load.");
        });
    } else {
      setPublishModalSelection(new Set(publishRatingModal.defaultCircleIds || []));
    }
    return () => {
      cancelled = true;
    };
  }, [publishRatingModal]);

  useEffect(() => {
    if (screen !== "circle-detail" || !selectedCircleId || !user) return;
    if (circleRatingsView !== "all") return;
    const cid = selectedCircleId;
    let cancelled = false;

    const mergedPeek = peekCircleGridMergedCache(cid, "all");
    const baselineFp = fingerprintRecentStripPayload(mergedPeek);
    const hadMergedCache = Boolean(baselineFp);

    if (hadMergedCache) {
      setCircleGridAllPayload(peekCircleGridMergedCache(cid, "all"));
    } else {
      setCircleGridAllPayload(null);
    }
    setCircleGridAllLoading(!hadMergedCache);
    setCircleGridAllError("");
    (async () => {
      try {
        const limit = circleGridSilentRecacheAskLimit("all", mergedPeek);
        const data = await fetchCircleRatedTitles({
          circleId: cid,
          limit,
          offset: 0,
          view: "all",
        });
        if (cancelled) return;
        const fpRemote = fingerprintRecentStripPayload(data);
        if (fpRemote !== baselineFp) {
          setCircleGridMergedCache(cid, "all", data);
          setCircleGridAllPayload(peekCircleGridMergedCache(cid, "all"));
        }
      } catch (e) {
        if (cancelled) return;
        console.error("Circles: fetchCircleRatedTitles (all) failed", e);
        if (!hadMergedCache) {
          setCircleGridAllError(e?.message || "Could not load titles.");
          setCircleGridAllPayload(null);
          invalidateCircleGridCacheSingle(cid, "all");
        }
      } finally {
        if (!cancelled) setCircleGridAllLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [screen, selectedCircleId, user, circleRatingsView, circleRatedRefreshKey]);

  useEffect(() => {
    if (screen !== "circle-detail" || !selectedCircleId || !user) return;
    if (circleRatingsView !== "top") return;
    const cid = selectedCircleId;
    let cancelled = false;

    const mergedPeek = peekCircleGridMergedCache(cid, "top");
    const baselineFp = fingerprintRecentStripPayload(mergedPeek);
    const hadMergedCache = Boolean(baselineFp);

    if (hadMergedCache) {
      setCircleGridTopPayload(peekCircleGridMergedCache(cid, "top"));
    } else {
      setCircleGridTopPayload(null);
    }
    setCircleGridTopLoading(!hadMergedCache);
    setCircleGridTopError("");
    (async () => {
      try {
        const limit = circleGridSilentRecacheAskLimit("top", mergedPeek);
        const data = await fetchCircleRatedTitles({
          circleId: cid,
          limit,
          offset: 0,
          view: "top",
        });
        if (cancelled) return;
        const fpRemote = fingerprintRecentStripPayload(data);
        if (fpRemote !== baselineFp) {
          setCircleGridMergedCache(cid, "top", data);
          setCircleGridTopPayload(peekCircleGridMergedCache(cid, "top"));
        }
      } catch (e) {
        if (cancelled) return;
        console.error("Circles: fetchCircleRatedTitles (top) failed", e);
        if (!hadMergedCache) {
          setCircleGridTopError(e?.message || "Could not load titles.");
          setCircleGridTopPayload(null);
          invalidateCircleGridCacheSingle(cid, "top");
        }
      } finally {
        if (!cancelled) setCircleGridTopLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [screen, selectedCircleId, user, circleRatingsView, circleRatedRefreshKey]);

  async function loadCircleStripMore() {
    if (!selectedCircleId || !user || circleStripLoadingMore || circleStripLoading) return;
    const prev = circleStripPayload;
    if (!prev || prev.gated) return;
    const cur = Array.isArray(prev.titles) ? prev.titles : [];
    const offset = cur.length;
    if (offset >= CIRCLE_STRIP_MAX || !prev.has_more) return;

    const scrollerBefore = circleRecentStripRef.current;
    circleRecentEarlierScrollPreserveRef.current = scrollerBefore
      ? {
          prevScrollLeft: scrollerBefore.scrollLeft,
          prevScrollWidth: scrollerBefore.scrollWidth,
          prevTitlesLen: cur.length,
          circleId: selectedCircleId,
        }
      : null;
    setCircleStripLoadingMore(true);
    setCircleStripError("");
    try {
      const data = await fetchCircleRatedTitles({
        circleId: selectedCircleId,
        limit: CIRCLE_STRIP_PAGE,
        offset,
        view: "recent",
      });
      setCircleStripPayload((p) => {
        const base = p || {};
        const merged = [
          ...(Array.isArray(base.titles) ? base.titles : []),
          ...(Array.isArray(data.titles) ? data.titles : []),
        ];
        return {
          ...data,
          titles: merged,
          total_eligible: data.total_eligible ?? base.total_eligible,
          has_more: Boolean(data.has_more),
        };
      });
    } catch (e) {
      circleRecentEarlierScrollPreserveRef.current = null;
      circleRecentEarlierSkipCenterOnceRef.current = true;
      console.error("Circles: loadCircleStripMore failed", e);
      setCircleStripError(e?.message || "Could not load more titles.");
    } finally {
      setCircleStripLoadingMore(false);
    }
  }

  const updateCircleRecentScrollLeftHint = useCallback(() => {
    const scroller = circleRecentStripRef.current;
    if (!scroller) {
      setCircleRecentLeftScrollHint(false);
      return;
    }
    const { scrollWidth, clientWidth, scrollLeft } = scroller;
    const canScrollX = scrollWidth - clientWidth > 2;
    setCircleRecentLeftScrollHint(canScrollX && scrollLeft > 4);
  }, []);

  const openWhoPublishedForCircleRow = useCallback(
    (row, titleText, showPoster) => {
      if (!row || !selectedCircleId) return;
      const displayTitle = typeof titleText === "string" ? titleText.trim() : "";
      const mediaType = row.media_type === "tv" ? "tv" : "movie";
      const tmdbId = Number(row.tmdb_id);
      const base = {
        displayTitle,
        mediaType,
        tmdbId,
        showPoster: showPoster || null,
      };
      setReviewNote(null);
      setWhoPublishedModal({ ...base, status: "loading" });
      void (async () => {
        try {
          const [pubRows, reviewRows] = await Promise.all([
            fetchCircleTitlePublisherLines({
              circleId: selectedCircleId,
              tmdbId: row.tmdb_id,
              mediaType: row.media_type,
            }),
            fetchCircleTitleReviews({
              circleId: selectedCircleId,
              tmdbId: row.tmdb_id,
              mediaType: row.media_type,
            }).catch((err) => {
              console.warn("Rated by reviews:", err?.message || err);
              return [];
            }),
          ]);
          const rows = publishedShowLines(attachReviewBodies(pubRows, reviewRows));
          setWhoPublishedModal({ ...base, status: "ok", rows });
        } catch (e) {
          setWhoPublishedModal({
            ...base,
            status: "err",
            message: e?.message || "Couldn’t load list.",
          });
        }
      })();
    },
    [selectedCircleId],
  );

  const openCircleReviewsForRow = useCallback(
    (row, titleText) => {
      if (!row || !selectedCircleId) return;
      const mediaType = row.media_type === "tv" ? "tv" : "movie";
      const tmdbId = Number(row.tmdb_id);
      const displayTitle = typeof titleText === "string" ? titleText.trim() : "";
      setReviewNote(null);
      setCircleReviewsModal({ status: "loading", displayTitle, seasonFilter: null, index: 0, reviews: [] });
      void (async () => {
        try {
          const all = await fetchCircleTitleReviews({
            circleId: selectedCircleId,
            tmdbId,
            mediaType,
          });
          const reviews = (all || []).filter((r) => {
            const sn = r?.season_number == null ? 0 : Number(r.season_number);
            return !(Number.isInteger(sn) && sn >= 1);
          });
          setCircleReviewsModal({ status: "ok", displayTitle, seasonFilter: null, index: 0, reviews });
        } catch (e) {
          setCircleReviewsModal({
            status: "err",
            displayTitle,
            seasonFilter: null,
            index: 0,
            reviews: [],
            message: e?.message || "Could not load reviews.",
          });
        }
      })();
    },
    [selectedCircleId],
  );

  useEffect(() => {
    if (!user || screen !== "circle-detail" || !selectedCircleId) {
      setCircleReviewCounts({});
      return undefined;
    }
    let cancelled = false;
    const cid = selectedCircleId;
    void (async () => {
      const counts = await fetchCircleReviewCounts(cid);
      if (!cancelled) setCircleReviewCounts(counts);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, screen, selectedCircleId, circleReviewReloadKey]);

  // Circle Recent: on first load / circle change, scroll so newest title is ~centered; after “Earlier”, preserve scroll across prepended width.
  useLayoutEffect(() => {
    if (screen !== "circle-detail" || circleRatingsView !== "recent" || !circleStripPayload) return;
    if (circleStripLoading) return;
    if (circleStripLoadingMore) return;
    const scroller = circleRecentStripRef.current;
    if (circleRecentEarlierSkipCenterOnceRef.current) {
      circleRecentEarlierSkipCenterOnceRef.current = false;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          updateCircleRecentScrollLeftHint();
        });
      });
      return;
    }
    const preserve = circleRecentEarlierScrollPreserveRef.current;
    if (preserve) {
      const titlesNow = Array.isArray(circleStripPayload.titles) ? circleStripPayload.titles.length : 0;
      const restoreOk =
        selectedCircleId === preserve.circleId && titlesNow > preserve.prevTitlesLen;
      if (restoreOk && scroller) {
        const delta = scroller.scrollWidth - preserve.prevScrollWidth;
        const nextLeft = preserve.prevScrollLeft + delta;
        scroller.scrollLeft = Math.max(0, Math.min(nextLeft, scroller.scrollWidth - scroller.clientWidth));
        circleRecentEarlierScrollPreserveRef.current = null;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            updateCircleRecentScrollLeftHint();
          });
        });
        return;
      }
      circleRecentEarlierScrollPreserveRef.current = null;
    }
    if (!scroller) return;
    const t = Array.isArray(circleStripPayload.titles) ? circleStripPayload.titles : [];
    const center = (el) => {
      if (!el) return;
      const left = el.offsetLeft + el.offsetWidth / 2 - scroller.clientWidth / 2;
      scroller.scrollLeft = Math.max(0, Math.min(left, scroller.scrollWidth - scroller.clientWidth));
    };
    if (t.length === 0) {
      center(circleRecentAddCtaRef.current);
    } else {
      center(circleRecentNewestRef.current);
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        updateCircleRecentScrollLeftHint();
      });
    });
  }, [screen, circleRatingsView, selectedCircleId, circleStripPayload, circleStripLoading, circleStripLoadingMore, circleRatedRefreshKey, updateCircleRecentScrollLeftHint]);

  useEffect(() => {
    if (screen !== "circle-detail" || circleRatingsView !== "recent" || !circleStripPayload || circleStripLoading) {
      setCircleRecentLeftScrollHint(false);
      return;
    }
    const scroller = circleRecentStripRef.current;
    if (!scroller) return;
    const onScroll = () => {
      updateCircleRecentScrollLeftHint();
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(() => {
      onScroll();
    });
    ro.observe(scroller);
    window.addEventListener("resize", onScroll, { passive: true });
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        updateCircleRecentScrollLeftHint();
      });
    });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      ro.disconnect();
      window.removeEventListener("resize", onScroll);
    };
  }, [
    screen,
    circleRatingsView,
    circleStripPayload,
    circleStripLoading,
    updateCircleRecentScrollLeftHint,
  ]);

  async function loadCircleGridAllMore() {
    if (!selectedCircleId || !user || circleGridAllLoadingMore || circleGridAllLoading) return;
    const prev = circleGridAllPayload;
    if (!prev || prev.gated) return;
    const cur = Array.isArray(prev.titles) ? prev.titles : [];
    const offset = cur.length;
    if (!prev.has_more) return;
    setCircleGridAllLoadingMore(true);
    setCircleGridAllError("");
    try {
      const data = await fetchCircleRatedTitles({
        circleId: selectedCircleId,
        limit: CIRCLE_GRID_PAGE,
        offset,
        view: "all",
      });
      setCircleGridAllPayload((p) => {
        const base = p || {};
        const merged = [
          ...(Array.isArray(base.titles) ? base.titles : []),
          ...(Array.isArray(data.titles) ? data.titles : []),
        ];
        const next = {
          ...data,
          titles: merged,
          total_eligible: data.total_eligible ?? base.total_eligible,
          has_more: Boolean(data.has_more),
        };
        setCircleGridMergedCache(selectedCircleId, "all", next);
        return next;
      });
    } catch (e) {
      console.error("Circles: loadCircleGridAllMore failed", e);
      setCircleGridAllError(e?.message || "Could not load more titles.");
    } finally {
      setCircleGridAllLoadingMore(false);
    }
  }

  async function loadCircleGridTopMore() {
    if (!selectedCircleId || !user || circleGridTopLoadingMore || circleGridTopLoading) return;
    const prev = circleGridTopPayload;
    if (!prev || prev.gated) return;
    const cur = Array.isArray(prev.titles) ? prev.titles : [];
    const offset = cur.length;
    if (offset >= CIRCLE_TOP_MAX || !prev.has_more) return;
    setCircleGridTopLoadingMore(true);
    setCircleGridTopError("");
    try {
      const data = await fetchCircleRatedTitles({
        circleId: selectedCircleId,
        limit: CIRCLE_GRID_PAGE,
        offset,
        view: "top",
      });
      setCircleGridTopPayload((p) => {
        const base = p || {};
        const prevTitles = Array.isArray(base.titles) ? base.titles : [];
        const nextChunk = Array.isArray(data.titles) ? data.titles : [];
        const merged = prevTitles.concat(nextChunk).slice(0, CIRCLE_TOP_MAX);
        const next = {
          ...data,
          titles: merged,
          total_eligible: data.total_eligible ?? base.total_eligible,
          has_more: Boolean(data.has_more) && merged.length < CIRCLE_TOP_MAX,
        };
        setCircleGridMergedCache(selectedCircleId, "top", next);
        return next;
      });
    } catch (e) {
      console.error("Circles: loadCircleGridTopMore failed", e);
      setCircleGridTopError(e?.message || "Could not load more titles.");
    } finally {
      setCircleGridTopLoadingMore(false);
    }
  }

  useEffect(() => {
    if (!showCircleInfoSheet || !circleDetailData?.members?.length) {
      if (!showCircleInfoSheet) setCircleInfoNamesById({});
      return;
    }
    let cancelled = false;
    setCircleInfoNamesById({});
    const circleId = circleDetailData.id;
    const ids = circleDetailData.members.map((m) => m.user_id);
    (async () => {
      const { data: rpcRows, error: rpcError } = await supabase.rpc("get_circle_member_names", {
        p_circle_id: circleId,
      });
      if (cancelled) return;
      const next = {};
      if (!rpcError && Array.isArray(rpcRows)) {
        for (const row of rpcRows) {
          if (row?.user_id) {
            next[row.user_id] = typeof row.member_name === "string" ? row.member_name : "";
          }
        }
      }
      const needProfiles = ids.filter((id) => !(id in next));
      if (needProfiles.length) {
        const { data: profs, error: profErr } = await supabase
          .from("profiles")
          .select("id, name")
          .in("id", needProfiles);
        if (cancelled) return;
        if (!profErr && Array.isArray(profs)) {
          for (const p of profs) {
            if (p?.id && !(p.id in next)) {
              next[p.id] = typeof p.name === "string" ? p.name : "";
            }
          }
        }
      }
      setCircleInfoNamesById(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [showCircleInfoSheet, circleDetailData?.id]);

  useEffect(() => {
    if (!showCircleInfoSheet || !circleDetailData?.id) {
      setCircleInfoPendingInvites([]);
      setCircleInfoPendingInvitesLoading(false);
      return;
    }
    if (!isCircleModerator(circleDetailData, user?.id) || circleDetailData.status !== "active") {
      setCircleInfoPendingInvites([]);
      setCircleInfoPendingInvitesLoading(false);
      return;
    }
    let cancelled = false;
    const circleId = circleDetailData.id;
    setCircleInfoPendingInvitesLoading(true);
    (async () => {
      try {
        const rows = await fetchCirclePendingInviteLabels(circleId);
        if (!cancelled) setCircleInfoPendingInvites(rows);
      } catch (e) {
        console.warn("Circles: pending invite labels failed", e);
        if (!cancelled) setCircleInfoPendingInvites([]);
      } finally {
        if (!cancelled) setCircleInfoPendingInvitesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showCircleInfoSheet, circleDetailData, user?.id]);

  useEffect(() => {
    setShowCircleInfoSheet(false);
  }, [selectedCircleId]);

  function requestLeaveCircle(circle) {
    if (!circle) return;
    setLeaveCircleError("");
    setLeaveConfirmCircle(circle);
  }

  function openLeaveFromCircleInfo() {
    setShowCircleInfoSheet(false);
    if (circleDetailData) requestLeaveCircle(circleDetailData);
  }

  function cancelLeaveCircle() {
    if (leaveCircleBusy) return;
    setLeaveConfirmCircle(null);
  }

  async function confirmLeaveCircle() {
    if (!user || !leaveConfirmCircle || leaveCircleBusy) return;
    const target = leaveConfirmCircle;
    setLeaveCircleBusy(true);
    setLeaveCircleError("");
    try {
      await leaveCircle({
        circleId: target.id,
      });
      invalidateCircleSwrCaches(target.id);
      setCirclesList((prev) => prev.filter((c) => c.id !== target.id));
      setLeaveConfirmCircle(null);
      backFromCircleDetail();
    } catch (e) {
      console.error("Circles: leaveCircle failed", e);
      setLeaveCircleError(e?.message || "Could not leave the circle. Please try again.");
    } finally {
      setLeaveCircleBusy(false);
    }
  }

  // ============================================================================================
  // Circles Phase B (v5.1.0) — pending invites + invite-by-email.
  // ============================================================================================

  const reloadPendingInvites = useCallback(async () => {
    if (!user) return;
    setPendingInvitesLoading(true);
    setPendingInvitesError("");
    try {
      const rows = await fetchPendingInvites();
      setPendingInvites(rows);
      setPendingInvitesLoaded(true);
    } catch (e) {
      console.error("Circles: fetchPendingInvites failed", e);
      setPendingInvitesError(e?.message || "Could not load invites.");
    } finally {
      setPendingInvitesLoading(false);
    }
  }, [user]);

  // Initial fetch once signed in; also refresh every time the user lands on the circles list.
  useEffect(() => {
    if (!user) {
      setPendingInvites([]);
      setPendingInvitesLoaded(false);
      return;
    }
    if (!pendingInvitesLoaded) {
      void reloadPendingInvites();
    }
  }, [user, pendingInvitesLoaded, reloadPendingInvites]);

  useEffect(() => {
    if (!user) return;
    if (screen !== "circles") return;
    if (!pendingInvitesLoaded) return;
    void reloadPendingInvites();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  /* Claim runs after preview + session — {@link circleJoinClaimAttemptedRef} avoids duplicate starts per token.
   * Do not list `circleJoinModel.busy` in deps (would cancel in-flight claim via cleanup).
   * StrictMode double-mount: cleanup must reset {@link circleJoinClaimAttemptedRef} and use generation (not a boolean
   * `cancelled`) so the second mount can start claim and stale async completions never apply. Do not `if (busy) return`
   * — remount can run while `busy === "claim"` from the first invoke’s synchronous setState. */
  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    if (screen !== "circle-join") return;
    if (!user) return;
    const token = circleJoinModel.token;
    const { preview, previewLoading, previewError, claimInviteId, alreadyMember, claimError } =
      circleJoinModel;
    if (!token || previewLoading || previewError || !preview || claimInviteId || alreadyMember || claimError) return;
    if (circleJoinClaimAttemptedRef.current === token) return;
    circleJoinClaimAttemptedRef.current = token;

    const genAtStart = circleJoinClaimGenRef.current;
    void (async () => {
      setCircleJoinModel((m) => ({ ...m, busy: "claim", claimError: "" }));
      try {
        const res = await claimCircleInviteToken({ token });
        if (circleJoinClaimGenRef.current !== genAtStart) return;
        if (res?.already_member) {
          try {
            localStorage.removeItem(PENDING_CIRCLE_INVITE_TOKEN_KEY);
          } catch {
            /* ignore */
          }
          setCircleJoinModel((m) => ({
            ...m,
            busy: null,
            alreadyMember: {
              circleName: res.circle_name || "this circle",
            },
          }));
          return;
        }
        const inviteId = typeof res?.invite_id === "string" ? res.invite_id : "";
        if (!inviteId) {
          setCircleJoinModel((m) => ({
            ...m,
            busy: null,
            claimError: "Could not claim this invite.",
          }));
          circleJoinClaimAttemptedRef.current = null;
          return;
        }
        try {
          localStorage.removeItem(PENDING_CIRCLE_INVITE_TOKEN_KEY);
        } catch {
          /* ignore */
        }
        setCircleJoinModel((m) => ({
          ...m,
          busy: null,
          claimInviteId: inviteId,
          preview: {
            circle_name: res.circle_name || m.preview?.circle_name || "Circle",
            inviter_name: res.inviter_name || m.preview?.inviter_name || "Someone",
          },
        }));
        void reloadPendingInvites();
      } catch (e) {
        if (circleJoinClaimGenRef.current !== genAtStart) return;
        circleJoinClaimAttemptedRef.current = null;
        setCircleJoinModel((m) => ({
          ...m,
          busy: null,
          claimError: e?.message || "Could not claim invite.",
        }));
      }
    })();
    return () => {
      circleJoinClaimGenRef.current += 1;
      circleJoinClaimAttemptedRef.current = null;
    };
  }, [
    screen,
    user,
    circleJoinModel.token,
    circleJoinModel.previewLoading,
    circleJoinModel.previewError,
    circleJoinModel.preview,
    circleJoinModel.claimInviteId,
    circleJoinModel.alreadyMember,
    circleJoinModel.claimError,
    reloadPendingInvites,
  ]);
  /* eslint-enable react-hooks/exhaustive-deps */

  const pendingInvitesCount = pendingInvites.length;

  function openInvitesPanel() {
    setInviteActionError("");
    if (user && !pendingInvitesLoading) void reloadPendingInvites();
    requestAnimationFrame(() => {
      if (listInvitesShown.length > 0 && firstPendingInviteRowRef.current) {
        firstPendingInviteRowRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (atCircleCap && pendingInvitesCount > 0 && capPendingInvitesHintRef.current) {
        capPendingInvitesHintRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }

  function markInviteBusy(inviteId, action) {
    setInviteActionBusy((prev) => ({ ...prev, [inviteId]: action }));
  }

  function clearInviteBusy(inviteId) {
    setInviteActionBusy((prev) => {
      if (!(inviteId in prev)) return prev;
      const next = { ...prev };
      delete next[inviteId];
      return next;
    });
  }

  async function handleAcceptInvite(invite) {
    if (!user || !invite || inviteActionBusy[invite.id]) return;
    setInviteActionError("");
    markInviteBusy(invite.id, "accepting");
    try {
      const res = await acceptCircleInvite({ inviteId: invite.id });
      setPendingInvites((prev) => prev.filter((row) => row.id !== invite.id));
      // Prepend the full circle row so the user sees it in the Circles list immediately.
      const raw = res?.circle;
      if (raw && typeof raw === "object") {
        const members = Array.isArray(raw.circle_members) ? raw.circle_members : [];
        const normalized = {
          id: raw.id,
          name: raw.name,
          description: raw.description ?? "",
          vibe: raw.vibe ?? "Mixed Bag",
          status: raw.status,
          archivedAt: raw.archived_at,
          createdAt: raw.created_at,
          creatorId: raw.creator_id,
          memberCount: members.length,
          members,
        };
        if (normalized.status === "active") {
          setCirclesList((prev) => {
            const without = prev.filter((c) => c.id !== normalized.id);
            return [normalized, ...without];
          });
        }
      }
      setInviteToast({
        tone: "ok",
        text: `Joined ${invite.circleName}.`,
      });
    } catch (e) {
      console.error("Circles: acceptCircleInvite failed", e);
      setInviteActionError(e?.message || "Could not accept that invite.");
    } finally {
      clearInviteBusy(invite.id);
    }
  }

  async function handleDeclineInvite(invite) {
    if (!user || !invite || inviteActionBusy[invite.id]) return;
    setInviteActionError("");
    markInviteBusy(invite.id, "declining");
    try {
      await declineCircleInvite({ inviteId: invite.id });
      setPendingInvites((prev) => prev.filter((row) => row.id !== invite.id));
    } catch (e) {
      console.error("Circles: declineCircleInvite failed", e);
      setInviteActionError(e?.message || "Could not decline that invite.");
    } finally {
      clearInviteBusy(invite.id);
    }
  }

  function goAuthFromCircleJoin(mode) {
    try {
      const t = (circleJoinModel.token || "").trim() || peekPendingCircleInviteToken();
      if (t) localStorage.setItem(PENDING_CIRCLE_INVITE_TOKEN_KEY, t);
    } catch {
      /* ignore */
    }
    authResumeScreenRef.current = "circle-join";
    history.replaceState(null, "", spaUrlWithoutOverlays());
    setAuthMode(mode);
    setAuthError("");
    setAuthNotice("");
    setScreen("auth");
  }

  function finishCircleJoinFlow() {
    try {
      localStorage.removeItem(PENDING_CIRCLE_INVITE_TOKEN_KEY);
    } catch {
      /* ignore */
    }
    history.replaceState(null, "", spaUrlWithoutOverlays());
    circleJoinClaimAttemptedRef.current = null;
    setCircleJoinModel({
      token: "",
      previewLoading: false,
      preview: null,
      previewError: "",
      claimInviteId: null,
      claimError: "",
      alreadyMember: null,
      busy: null,
    });
    setNavTab("home");
    setScreen("circles");
  }

  async function handleCircleJoinAccept() {
    const inviteId = circleJoinModel.claimInviteId;
    if (!user || !inviteId || circleJoinModel.busy) return;
    setCircleJoinModel((m) => ({ ...m, busy: "accept" }));
    try {
      const res = await acceptCircleInvite({ inviteId });
      setPendingInvites((prev) => prev.filter((row) => row.id !== inviteId));
      const raw = res?.circle;
      const circleName =
        circleJoinModel.preview?.circle_name ||
        (raw && typeof raw === "object" ? raw.name : null) ||
        "the circle";
      let nextCircleId = null;
      if (raw && typeof raw === "object") {
        const members = Array.isArray(raw.circle_members) ? raw.circle_members : [];
        const normalized = {
          id: raw.id,
          name: raw.name,
          description: raw.description ?? "",
          vibe: raw.vibe ?? "Mixed Bag",
          status: raw.status,
          archivedAt: raw.archived_at,
          createdAt: raw.created_at,
          creatorId: raw.creator_id,
          memberCount: members.length,
          members,
        };
        if (normalized.status === "active") {
          nextCircleId = normalized.id;
          setCirclesList((prev) => {
            const without = prev.filter((c) => c.id !== normalized.id);
            return [normalized, ...without];
          });
          setSelectedCircleId(normalized.id);
          setCircleDetailData(normalized);
        }
      }
      setInviteToast({
        tone: "ok",
        text: `Joined ${circleName}.`,
      });
      finishCircleJoinFlow();
      if (nextCircleId) setScreen("circle-detail");
    } catch (e) {
      console.error("Circles: join-from-link accept failed", e);
      setCircleJoinModel((m) => ({
        ...m,
        busy: null,
        claimError: e?.message || "Could not join this circle.",
      }));
    }
  }

  async function handleCircleJoinDecline() {
    const inviteId = circleJoinModel.claimInviteId;
    if (!user || !inviteId || circleJoinModel.busy) return;
    setCircleJoinModel((m) => ({ ...m, busy: "decline" }));
    try {
      await declineCircleInvite({ inviteId });
      setPendingInvites((prev) => prev.filter((row) => row.id !== inviteId));
      finishCircleJoinFlow();
    } catch (e) {
      console.error("Circles: join-from-link decline failed", e);
      setCircleJoinModel((m) => ({
        ...m,
        busy: null,
        claimError: e?.message || "Could not decline this invite.",
      }));
    }
  }

  async function openInviteSheet() {
    if (!user || !circleDetailData?.id) return;
    const req = inviteLinkReqRef.current + 1;
    inviteLinkReqRef.current = req;
    setShowCircleInfoSheet(false);
    setInviteShareUrl("");
    setInviteSheetError("");
    setInviteLinkBusy(true);
    setShowInviteSheet(true);
    try {
      const res = await createCircleInviteLink({ circleId: circleDetailData.id });
      if (inviteLinkReqRef.current !== req) return;
      const tok =
        (typeof res?.invite_token === "string" && res.invite_token) ||
        (res?.invite && typeof res.invite.invite_token === "string" ? res.invite.invite_token : "");
      if (!tok) throw new Error("Could not create invite link.");
      setInviteShareUrl(buildCircleInviteShareUrl(tok));
    } catch (e) {
      if (inviteLinkReqRef.current !== req) return;
      setInviteSheetError(e?.message || "Could not create invite link.");
    } finally {
      if (inviteLinkReqRef.current === req) setInviteLinkBusy(false);
    }
  }

  function closeInviteSheet() {
    inviteLinkReqRef.current += 1;
    setInviteLinkBusy(false);
    setShowInviteSheet(false);
    setInviteShareUrl("");
    setInviteSheetError("");
  }

  async function submitShareInviteLink() {
    if (!user || inviteLinkBusy || !inviteShareUrl) return;
    const name = inviterDisplayNameForShare(profileName, user);
    const msg = buildCircleInviteShareMessage(name, inviteShareUrl);
    setInviteSheetError("");
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        /* Text includes the URL. A separate `url` field drops the words on iOS. */
        await navigator.share({
          title: `Join ${name}'s circle on Cinemastro`,
          text: msg,
        });
      } else if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(msg);
        setInviteToast({ tone: "ok", text: "Invite message copied. Paste it into any app." });
      } else {
        setInviteToast({ tone: "warn", text: msg });
      }
      setShowInviteSheet(false);
      setInviteShareUrl("");
      setInviteSheetError("");
    } catch (e) {
      const errName = e?.name || "";
      const errMsg = e?.message || "Could not share the link.";
      const canceled =
        errName === "AbortError" ||
        String(errMsg).includes("AbortError") ||
        String(errMsg).toLowerCase().includes("share canceled") ||
        String(errMsg).toLowerCase().includes("share cancelled");
      if (!canceled) setInviteSheetError(errMsg);
    }
  }

  // Auto-dismiss the transient toast after ~3.2s.
  useEffect(() => {
    if (!inviteToast) return;
    const t = setTimeout(() => setInviteToast(null), 3200);
    return () => clearTimeout(t);
  }, [inviteToast]);

  const shouldShowSecondaryRegionPage = Boolean(activeSecondaryRegionKey);
  /** v4.0.8: `home` retired as a screen; `circles` is the landing. Kept `home` out of the set so
   *  lingering `setScreen("home")` (any we missed) would visibly fail instead of silently rendering
   *  nothing. */
  const primaryNavScreens = new Set([
    "circles",
    "new-this-week",
    "circle-detail",
    "pulse",
    "in-theaters",
    "streaming-page",
    "your-picks",
    "secondary-region",
    "discover",
    "profile",
    "watchlist",
    "rated",
    "mood-picker",
    "mood-results",
    "about",
    "help",
  ]);
  const menuItems = [
    { id: "circles", label: "Circles" },
    { id: "your-picks", label: "Your Picks" },
    { id: "pulse", label: "Pulse" },
    { id: "in-theaters", label: "In Theaters" },
    { id: "streaming-page", label: "Streaming" },
    { id: "watchlist", label: "Watchlist" },
    { id: "about", label: "About" },
    ...(shouldShowSecondaryRegionPage
      ? [{ id: "secondary-region", label: V130_SECONDARY_HOME_TITLE[secondaryRegionKey] ?? "Region" }]
      : []),
  ];
  // v5.0.0: keep the "Circles" section link highlighted while the user is drilled into a circle.
  const activeSectionId = screen === "discover" ? null : screen === "circle-detail" ? "circles" : screen;

  /** Leaving title detail via top nav (not browser back): drop overlay URL + selection without `history.back()`. */
  function clearDetailOverlayToNavigate() {
    if (!selectedMovie) return;
    if (detailHistoryPushedRef.current) {
      history.replaceState(null, "", spaUrlWithoutOverlays());
      detailHistoryPushedRef.current = false;
    }
    detailReturnScreenRef.current = null;
    setSelected(null);
    setDetailEditRating(false);
    setDetailClearRatingConfirm(false);
    setDetailClearRatingErr("");
    setDetailRateEntry(null);
  }

  /** Discover → pick a title → rate; `goBack` / after submit returns to this circle. */
  function openDiscoverFromCircleForRating() {
    if (!selectedCircleId || !circleDetailData || circleDetailData.status !== "active") return;
    rateTitleReturnCircleIdRef.current = selectedCircleId;
    clearDetailOverlayToNavigate();
    setNavTab("discover");
    setScreen("discover");
  }

  function navigatePrimarySection(nextScreen) {
    clearDetailOverlayToNavigate();
    if (nextScreen === "about") {
      if (screen === "privacy" || screen === "terms" || screen === "help") {
        history.replaceState({ cinemastroLegal: true }, "", spaUrlForOverlay({ legal: "about" }));
        legalHistoryPushedRef.current = true;
        setScreen("about");
      } else if (screen !== "about") {
        openLegalPage("about");
      }
      return;
    }
    if (screen === "privacy" || screen === "terms" || screen === "about" || screen === "help") {
      history.replaceState(null, "", spaUrlWithoutOverlays());
      legalHistoryPushedRef.current = false;
      legalReturnScreenRef.current = null;
    }
    if (nextScreen === "pulse") {
      setNavTab("home");
      setScreen("pulse");
      return;
    }
    if (nextScreen === "watchlist") {
      setNavTab("watchlist");
      setScreen("watchlist");
      return;
    }
    /* Primary nav → Circles / Pulse / etc. is not a bottom-tab screen; clear watchlist/mood/profile highlight. */
    setNavTab("home");
    setScreen(nextScreen);
  }

  const showPrimaryNav = Boolean(user && primaryNavScreens.has(screen));

  useEffect(() => {
    if (!showAvatarMenu) return;
    const close = () => setShowAvatarMenu(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [showAvatarMenu]);

  useEffect(() => {
    if (screen !== "watchlist") setWatchlistRowMenuId(null);
  }, [screen]);

  useEffect(() => {
    if (!watchlistRowMenuId) return;
    const close = () => setWatchlistRowMenuId(null);
    const t = window.setTimeout(() => window.addEventListener("click", close), 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("click", close);
    };
  }, [watchlistRowMenuId]);

  useEffect(() => {
    if (!circleRecentStripMenuRowKey) return;
    const close = () => setCircleRecentStripMenuRowKey(null);
    const t = window.setTimeout(() => window.addEventListener("click", close), 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("click", close);
    };
  }, [circleRecentStripMenuRowKey]);

  useEffect(() => {
    if (!circleRecentStripMenuRowKey) return;
    const el = circleRecentStripRef.current;
    if (!el) return;
    const onScroll = () => setCircleRecentStripMenuRowKey(null);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [circleRecentStripMenuRowKey]);

  useEffect(() => {
    setCircleRecentStripMenuRowKey(null);
  }, [selectedCircleId, circleRatingsView, screen]);

  useEffect(
    () => () => {
      if (circleRecentStripLongPressTimerRef.current != null) {
        window.clearTimeout(circleRecentStripLongPressTimerRef.current);
        circleRecentStripLongPressTimerRef.current = null;
      }
    },
    [],
  );

  const watchlistDisplay = useMemo(() => {
    return [...watchlist].sort((a, b) => (a.sort_index ?? 0) - (b.sort_index ?? 0));
  }, [watchlist]);

  useEffect(() => {
    const onPopState = () => {
      if (detailHistoryPushedRef.current) {
        detailHistoryPushedRef.current = false;
        detailReturnScreenRef.current = null;
        setDetailEditRating(false);
        setDetailClearRatingConfirm(false);
        setDetailClearRatingErr("");
        setDetailRateEntry(null);
        setSelected(null);
        /** Underlying `screen` unchanged — omit `setScreen(ret)`. */
        return;
      }
      if (legalHistoryPushedRef.current) {
        legalHistoryPushedRef.current = false;
        const ret = legalReturnScreenRef.current;
        legalReturnScreenRef.current = null;
        if (ret != null) setScreen(ret);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  /** Open detail from shared / bookmarked `?detail=movie-769` once we can resolve the row. */
  useEffect(() => {
    const u = new URL(window.location.href);
    const detailId = u.searchParams.get(SPA_QS_DETAIL);
    if (!detailId || deepLinkDetailAppliedRef.current) return;
    if (!SPA_DEEPLINK_READY_SCREENS.has(screen)) return;
    const movie = movieLookupById.get(detailId);
    if (!movie) return;
    deepLinkDetailAppliedRef.current = true;
    void openDetail(movie, null, { skipHistoryPush: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- openDetail omitted (hoisted); single apply gated by ref
  }, [movieLookupById, screen]);

  /** `/privacy`, `/terms`, `/about`, or legacy `?legal=` when not showing a detail link. */
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get(SPA_QS_DETAIL)) return;
    let legal = pathnameLegalSegment(u.pathname);
    if (!legal) {
      const q = u.searchParams.get(SPA_QS_LEGAL);
      if (q && SPA_LEGAL_SCREENS.has(q)) legal = q;
    }
    if (!legal || deepLinkLegalAppliedRef.current) return;
    if (!SPA_DEEPLINK_READY_SCREENS.has(screen) && screen !== "splash") return;
    deepLinkLegalAppliedRef.current = true;
    legalReturnScreenRef.current = SPA_DEEPLINK_READY_SCREENS.has(screen) ? "circles" : "splash";
    legalHistoryPushedRef.current = false;
    setScreen(legal);
  }, [screen]);

  function clearCircleRecentStripLongPressTimer() {
    if (circleRecentStripLongPressTimerRef.current != null) {
      window.clearTimeout(circleRecentStripLongPressTimerRef.current);
      circleRecentStripLongPressTimerRef.current = null;
    }
  }

  async function unpublishTitleFromCircleStrip(movieId) {
    if (!selectedCircleId || !user) return;
    setCircleStripUnpublishBusy(true);
    try {
      const ids = await fetchRatingCircleShareIds(movieId);
      const next = ids.filter((id) => id !== selectedCircleId);
      await syncRatingCircleShares(movieId, next);
      notifyCircleBadgePush([selectedCircleId], { alert: false });
      setCircleRecentStripMenuRowKey(null);
      setCircleRatedRefreshKey((k) => k + 1);
    } catch (e) {
      setInviteToast({
        tone: "warn",
        text: e?.message || "Could not remove from this circle.",
      });
    } finally {
      setCircleStripUnpublishBusy(false);
    }
  }

  async function toggleWatchlist(movie, opts = {}) {
    const skipGoBack = opts.skipGoBack === true;
    const circleIdForSource =
      opts.circleIdForSource != null ? opts.circleIdForSource : null;
    const alreadySaved = watchlist.find(m => m.id === movie.id);
    const fromCircleContext =
      circleIdForSource != null
        ? Boolean(circleIdForSource)
        : detailReturnScreenRef.current === "circle-detail" && selectedCircleId;
    const sourceCircleId =
      circleIdForSource != null ? circleIdForSource : (fromCircleContext ? selectedCircleId : null);

    if (user && !alreadySaved) {
      if (watchlist.length >= WATCHLIST_MAX) {
        setInviteToast({
          tone: "warn",
          text: `Watchlist is full (${WATCHLIST_MAX} titles). Remove one to add more.`,
        });
        return;
      }
      const [type, tmdbId] = movie.id.split("-");
      const tid = parseInt(tmdbId, 10);
      const { data: rows } = await supabase
        .from("watchlist")
        .select("sort_index")
        .eq("user_id", user.id)
        .order("sort_index", { ascending: false })
        .limit(1);
      const nextSort = (rows?.[0]?.sort_index != null ? Number(rows[0].sort_index) : -1) + 1;
      const row = {
        user_id: user.id,
        tmdb_id: tid,
        media_type: type,
        title: movie.title,
        poster: movie.poster,
        sort_index: nextSort,
      };
      if (sourceCircleId) row.source_circle_id = sourceCircleId;
      const { error: insertErr } = await supabase.from("watchlist").insert(row);
      if (insertErr) {
        setInviteToast({
          tone: "warn",
          text: insertErr.message || "Could not add to watchlist.",
        });
        return;
      }
      setWatchlist((w) => [
        ...w,
        {
          ...movie,
          fromGroup: Boolean(sourceCircleId),
          source_circle_id: sourceCircleId ?? null,
          sort_index: nextSort,
        },
      ]);
      if (!skipGoBack) setTimeout(() => goBack(), 1000);
      return;
    }

    if (user && alreadySaved) {
      const [type, tmdbId] = movie.id.split("-");
      setWatchlist((w) => w.filter((m) => m.id !== movie.id));
      await supabase.from("watchlist").delete().eq("user_id", user.id).eq("tmdb_id", parseInt(tmdbId, 10)).eq("media_type", type);
      return;
    }

    if (!alreadySaved && watchlist.length >= WATCHLIST_MAX) {
      setInviteToast({
        tone: "warn",
        text: `Watchlist is full (${WATCHLIST_MAX} titles). Remove one to add more.`,
      });
      return;
    }

    setWatchlist((w) =>
      alreadySaved
        ? w.filter((m) => m.id !== movie.id)
        : [
            ...w,
            {
              ...movie,
              fromGroup: Boolean(sourceCircleId),
              source_circle_id: sourceCircleId ?? null,
              sort_index: w.reduce((m, x) => Math.max(m, x.sort_index ?? -1), -1) + 1,
            },
          ],
    );
    if (!alreadySaved && !skipGoBack) {
      setTimeout(() => goBack(), 1000);
    }
  }

  function watchlistRowKeys(m) {
    let tid = Number(m?.tmdbId ?? m?.tmdb_id);
    let rawType = String(m?.type || "movie").toLowerCase();
    if (rawType !== "tv") rawType = "movie";
    if (!Number.isFinite(tid) && m?.id != null) {
      const p = parseMediaKey(m.id);
      if (p) {
        tid = p.tmdbId;
        rawType = p.type;
      }
    }
    if (!Number.isFinite(tid)) return null;
    return { tid, mt: rawType === "tv" ? "tv" : "movie" };
  }

  async function swapWatchlistOrder(movieId, direction) {
    if (!user) return;
    const list = [...watchlist].sort((a, b) => (a.sort_index ?? 0) - (b.sort_index ?? 0));
    const i = list.findIndex((m) => m.id === movieId);
    if (i < 0) return;
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return;
    const cur = list[i];
    const other = list[j];
    const curK = watchlistRowKeys(cur);
    const othK = watchlistRowKeys(other);
    if (!curK || !othK) {
      console.warn("Watchlist swap: bad row keys", { cur, other });
      return;
    }
    const a = cur.sort_index ?? i;
    const b = other.sort_index ?? j;
    const uid = user.id;
    const TEMP = 2147483646;
    try {
      // Do not require `.select()` / RETURNING: some RLS setups omit returned rows even when the row updated.
      const { error: e1 } = await supabase
        .from("watchlist")
        .update({ sort_index: TEMP })
        .eq("user_id", uid)
        .eq("tmdb_id", curK.tid)
        .eq("media_type", curK.mt);
      if (e1) throw e1;
      const { error: e2 } = await supabase
        .from("watchlist")
        .update({ sort_index: a })
        .eq("user_id", uid)
        .eq("tmdb_id", othK.tid)
        .eq("media_type", othK.mt);
      if (e2) throw e2;
      const { error: e3 } = await supabase
        .from("watchlist")
        .update({ sort_index: b })
        .eq("user_id", uid)
        .eq("tmdb_id", curK.tid)
        .eq("media_type", curK.mt);
      if (e3) throw e3;
    } catch (e) {
      console.warn("Watchlist reorder failed:", e);
      return;
    }
    setWatchlist((w) => {
      const byId = new Map(w.map((m) => [m.id, { ...m }]));
      const c = byId.get(cur.id);
      const o = byId.get(other.id);
      if (c) c.sort_index = b;
      if (o) o.sort_index = a;
      return w.map((m) => byId.get(m.id) ?? m);
    });
    setWatchlistRowMenuId(null);
  }

  async function moveWatchlistItemToTop(movieId) {
    if (!user) return;
    const list = [...watchlist].sort((a, b) => (a.sort_index ?? 0) - (b.sort_index ?? 0));
    const i = list.findIndex((m) => m.id === movieId);
    if (i <= 0) return;
    const cur = list[i];
    const top = list[0];
    const k = watchlistRowKeys(cur);
    if (!k) {
      console.warn("Watchlist to-top: bad row keys", cur);
      return;
    }
    const newSort = (Number(top.sort_index) || 0) - 1;
    const uid = user.id;
    try {
      const { error } = await supabase
        .from("watchlist")
        .update({ sort_index: newSort })
        .eq("user_id", uid)
        .eq("tmdb_id", k.tid)
        .eq("media_type", k.mt);
      if (error) throw error;
    } catch (e) {
      console.warn("Watchlist reorder failed:", e);
      return;
    }
    setWatchlist((w) =>
      w.map((m) => (m.id === cur.id ? { ...m, sort_index: newSort } : m)),
    );
    setWatchlistRowMenuId(null);
  }

  async function moveWatchlistItemToBottom(movieId) {
    if (!user) return;
    const list = [...watchlist].sort((a, b) => (a.sort_index ?? 0) - (b.sort_index ?? 0));
    const i = list.findIndex((m) => m.id === movieId);
    if (i < 0 || i >= list.length - 1) return;
    const cur = list[i];
    const bot = list[list.length - 1];
    const k = watchlistRowKeys(cur);
    if (!k) {
      console.warn("Watchlist to-bottom: bad row keys", cur);
      return;
    }
    const newSort = (Number(bot.sort_index) || 0) + 1;
    const uid = user.id;
    try {
      const { error } = await supabase
        .from("watchlist")
        .update({ sort_index: newSort })
        .eq("user_id", uid)
        .eq("tmdb_id", k.tid)
        .eq("media_type", k.mt);
      if (error) throw error;
    } catch (e) {
      console.warn("Watchlist reorder failed:", e);
      return;
    }
    setWatchlist((w) =>
      w.map((m) => (m.id === cur.id ? { ...m, sort_index: newSort } : m)),
    );
    setWatchlistRowMenuId(null);
  }

  function toggleMoodOption(cardId, optionId) {
    setMoodSelections(prev => {
      const current = prev[cardId] || [];
      const exists = current.includes(optionId);
      return { ...prev, [cardId]: exists ? current.filter(i => i !== optionId) : [...current, optionId] };
    });
  }

  function advanceMood() {
    const nextStep = moodStep + 1;
    if (nextStep < cardOrder.length) { setMoodStep(nextStep); }
    else { computeMoodResults(); }
  }

  async function computeMoodResults() {
    setScreen("loading-recs");
    const { region, indian_lang, genre, vibe, feel } = moodSelections;
    const currentYear = new Date().getFullYear();
    const params = new URLSearchParams({ language: "en-US", page: "1", sort_by: "popularity.desc" });
    const wantsAnimation = vibe.includes("animation_anime");
    if (!wantsAnimation) params.set("without_genres", DEFAULT_EXCLUDED_GENRE_IDS.join(","));

    let allLangs = [];
    if (region.length > 0 && !region.includes("any")) {
      // Get languages from non-indian regions first
      const nonIndianRegions = region.filter(r => r !== "indian");
      allLangs = nonIndianRegions.flatMap(r => MOOD_CARDS[0].options.find(o => o.id === r)?.languages || []);
      // Add Indian languages if selected
      if (region.includes("indian")) {
        const selectedIndianLangs = indian_lang || [];
        if (selectedIndianLangs.includes("all_indian") || selectedIndianLangs.length === 0) {
          allLangs = [...allLangs, ...ALL_INDIAN_LANGS];
        } else {
          const indianCard = MOOD_CARDS.find(c => c.id === "indian_lang");
          const indianLangs = selectedIndianLangs.flatMap(l => indianCard?.options.find(o => o.id === l)?.languages || []);
          allLangs = [...allLangs, ...indianLangs];
        }
      }
      if (allLangs.length > 0) params.set("with_original_language", allLangs.join("|"));
    }

    if (genre.length > 0) params.set("with_genres", genre.join("|"));
    // TMDB has no "critics" / "hidden gem" lists — approximate with discover filters.
    const wantsHidden = vibe.includes("hidden");
    const wantsShort = vibe.includes("short");
    const wantsVeryRecent = vibe.includes("very_recent");
    const wantsRecent = vibe.includes("recent");
    const wantsModern = vibe.includes("modern");
    const wantsClassic = vibe.includes("classic");
    const wantsAcclaimed = vibe.includes("acclaimed");
    if (wantsShort) params.set("with_runtime.lte", "90"); // quick-watch movies: under 90m
    if (wantsHidden) {
      // Hidden gems: high-rated, consensus-liquidity floor, then local score sorting.
      params.set("sort_by", "vote_average.desc");
      params.set("vote_average.gte", "7.5");
      params.set("vote_count.gte", "100");
    } else if (wantsAcclaimed) {
      params.set("vote_average.gte", "7.5");
      params.set("vote_count.gte", "200");
    }
    // Era precedence (deterministic): modern (3–15y) > very_recent/recent > classic (15y+)
    if (wantsModern) {
      params.set("primary_release_date.gte", `${currentYear - 15}-01-01`);
      params.set("primary_release_date.lte", `${currentYear - 3}-12-31`);
    } else {
      if (wantsVeryRecent) params.set("primary_release_date.gte", `${currentYear - 1}-01-01`);
      else if (wantsRecent) params.set("primary_release_date.gte", `${currentYear - 3}-01-01`);
    }
    if (wantsClassic && !wantsModern && !wantsVeryRecent && !wantsRecent) {
      // Classic = at least 15 years old and broadly validated.
      params.set("primary_release_date.lte", `${currentYear - 15}-12-31`);
      params.set("vote_count.gte", "250");
    }
    if (vibe.includes("family")) params.set("with_genres", [...(genre.length ? genre : []), "10751"].join("|"));

    // Feels (7.0.66): Hollywood-only keyword narrowing. Chips OR within and across; `epic` is param-based.
    // Applied only to the English discover fetch — TMDB keyword tagging is too sparse on regional cinema.
    const feelSelected = region.includes("en") ? (feel || []) : [];
    const feelKeywordIds = [...new Set(
      feelSelected.flatMap((id) => MOOD_FEELS.options.find((o) => o.id === id)?.keywords || []),
    )];
    const wantsEpic = feelSelected.includes("epic");
    const applyFeelsDiscoverParams = (p) => {
      if (feelKeywordIds.length > 0) p.set("with_keywords", feelKeywordIds.join("|"));
      if (wantsEpic) {
        // Epic: big-canvas genres when the user picked none; high engagement floor; long runtime
        // unless Quick watch is also picked (Anything-special card wins, like era precedence).
        if (!p.get("with_genres")) p.set("with_genres", "12|10752|878");
        p.set("vote_count.gte", String(Math.max(300, Number(p.get("vote_count.gte") || "0"))));
        if (!wantsShort) p.set("with_runtime.gte", "140");
      }
    };
    /** TV episode runtimes make a 140-minute floor nonsensical — epic TV keeps genres/votes only. */
    const stripEpicRuntimeForTv = (tvP) => { tvP.delete("with_runtime.gte"); };

    try {
      // If mixing English + other languages, fetch separately and interleave
      const hasEnglish = region.includes("en") || region.includes("any") || region.length === 0;
      const nonEngLangs = allLangs.filter(l => l !== "en");

      let allMovieResults = [], allTVResults = [];

      if (hasEnglish && nonEngLangs.length > 0) {
        const engParams = new URLSearchParams(params);
        engParams.set("with_original_language", "en");
        applyFeelsDiscoverParams(engParams);
        const regParams = new URLSearchParams(params);
        regParams.set("with_original_language", nonEngLangs.join("|"));

        const engTv = tmdbTvParamsFromMovieParams(engParams);
        stripEpicRuntimeForTv(engTv);
        const regTv = tmdbTvParamsFromMovieParams(regParams);
        if (wantsShort) {
          // Quick-watch TV: favor short episodes and ended shows.
          engTv.set("with_runtime.lte", "24");
          regTv.set("with_runtime.lte", "24");
          engTv.set("with_status", "3");
          regTv.set("with_status", "3");
        }
        if (wantsAcclaimed) {
          // Acclaimed can get over-pruned later; fetch deeper pages up front to widen candidate supply.
          const engParamsP2 = new URLSearchParams(engParams); engParamsP2.set("page", "2");
          const engParamsP3 = new URLSearchParams(engParams); engParamsP3.set("page", "3");
          const regParamsP2 = new URLSearchParams(regParams); regParamsP2.set("page", "2");
          const regParamsP3 = new URLSearchParams(regParams); regParamsP3.set("page", "3");
          const engTvP2 = new URLSearchParams(engTv); engTvP2.set("page", "2");
          const engTvP3 = new URLSearchParams(engTv); engTvP3.set("page", "3");
          const regTvP2 = new URLSearchParams(regTv); regTvP2.set("page", "2");
          const regTvP3 = new URLSearchParams(regTv); regTvP3.set("page", "3");
          const [em1, em2, em3, et1, et2, et3, rm1, rm2, rm3, rt1, rt2, rt3] = await Promise.all([
            fetchTMDB(`/discover/movie?${engParams.toString()}`),
            fetchTMDB(`/discover/movie?${engParamsP2.toString()}`),
            fetchTMDB(`/discover/movie?${engParamsP3.toString()}`),
            fetchTMDB(`/discover/tv?${engTv.toString()}`),
            fetchTMDB(`/discover/tv?${engTvP2.toString()}`),
            fetchTMDB(`/discover/tv?${engTvP3.toString()}`),
            fetchTMDB(`/discover/movie?${regParams.toString()}`),
            fetchTMDB(`/discover/movie?${regParamsP2.toString()}`),
            fetchTMDB(`/discover/movie?${regParamsP3.toString()}`),
            fetchTMDB(`/discover/tv?${regTv.toString()}`),
            fetchTMDB(`/discover/tv?${regTvP2.toString()}`),
            fetchTMDB(`/discover/tv?${regTvP3.toString()}`),
          ]);
          allMovieResults = [
            ...(em1.results || []), ...(em2.results || []), ...(em3.results || []),
            ...(rm1.results || []), ...(rm2.results || []), ...(rm3.results || []),
          ].slice(0, 60);
          allTVResults = [
            ...(et1.results || []), ...(et2.results || []), ...(et3.results || []),
            ...(rt1.results || []), ...(rt2.results || []), ...(rt3.results || []),
          ].slice(0, 60);
        } else {
          const [engMovies, engTV, regMovies, regTV] = await Promise.all([
            fetchTMDB(`/discover/movie?${engParams.toString()}`),
            fetchTMDB(`/discover/tv?${engTv.toString()}`),
            fetchTMDB(`/discover/movie?${regParams.toString()}`),
            fetchTMDB(`/discover/tv?${regTv.toString()}`),
          ]);
          // Interleave: 1 English, 1 Regional alternating
          const eM = (engMovies.results || []).slice(0, 10);
          const rM = (regMovies.results || []).slice(0, 10);
          const eT = (engTV.results || []).slice(0, 10);
          const rT = (regTV.results || []).slice(0, 10);
          for (let i = 0; i < 10; i++) {
            if (eM[i]) allMovieResults.push({ ...eM[i], _lang: "en" });
            if (rM[i]) allMovieResults.push({ ...rM[i], _lang: "reg" });
            if (eT[i]) allTVResults.push({ ...eT[i], _lang: "en" });
            if (rT[i]) allTVResults.push({ ...rT[i], _lang: "reg" });
          }
        }
      } else {
        applyFeelsDiscoverParams(params);
        const tvParams = tmdbTvParamsFromMovieParams(params);
        stripEpicRuntimeForTv(tvParams);
        if (wantsShort) {
          tvParams.set("with_runtime.lte", "24");
          tvParams.set("with_status", "3");
        }
        if (wantsHidden || wantsAcclaimed) {
          const movieP2 = new URLSearchParams(params); movieP2.set("page", "2");
          const movieP3 = new URLSearchParams(params); movieP3.set("page", "3");
          const tvP2 = new URLSearchParams(tvParams); tvP2.set("page", "2");
          const tvP3 = new URLSearchParams(tvParams); tvP3.set("page", "3");
          const [m1, m2, m3, t1, t2, t3] = await Promise.all([
            fetchTMDB(`/discover/movie?${params.toString()}`),
            fetchTMDB(`/discover/movie?${movieP2.toString()}`),
            fetchTMDB(`/discover/movie?${movieP3.toString()}`),
            fetchTMDB(`/discover/tv?${tvParams.toString()}`),
            fetchTMDB(`/discover/tv?${tvP2.toString()}`),
            fetchTMDB(`/discover/tv?${tvP3.toString()}`),
          ]);
          const perTypeCap = wantsAcclaimed ? 60 : 30;
          allMovieResults = [...(m1.results || []), ...(m2.results || []), ...(m3.results || [])].slice(0, perTypeCap);
          allTVResults = [...(t1.results || []), ...(t2.results || []), ...(t3.results || [])].slice(0, perTypeCap);
        } else {
          const [movieData, tvData] = await Promise.all([
            fetchTMDB(`/discover/movie?${params.toString()}`),
            fetchTMDB(`/discover/tv?${tvParams.toString()}`),
          ]);
          allMovieResults = (movieData.results || []).slice(0, 10);
          allTVResults = (tvData.results || []).slice(0, 10);
        }
      }
      const normalize = (item, type) => ({
        id: `${type}-${item.id}`, tmdbId: item.id, type,
        title: item.title || item.name,
        year: (item.release_date || item.first_air_date || "").slice(0, 4),
        releaseDate: tmdbReleaseDateString(item),
        synopsis: item.overview || "",
        poster: item.poster_path ? `${TMDB_IMG}${item.poster_path}` : null,
        backdrop: item.backdrop_path ? `${TMDB_IMG_BACKDROP}${item.backdrop_path}` : null,
        tmdbRating: Math.round((item.vote_average || 0) * 10) / 10 || 7,
        voteCount: Number(item.vote_count || 0),
        genreIds: item.genre_ids || [],
        language: item.original_language || "en",
        popularity: item.popularity,
        hiddenBaseScore: (Math.round((item.vote_average || 0) * 10) / 10 * 2) - Number(item.popularity || 0),
        originCountries: Array.isArray(item.origin_country)
          ? item.origin_country.filter(c => typeof c === "string").map(c => c.toUpperCase())
          : Array.isArray(item.production_countries)
            ? item.production_countries.map(c => c?.iso_3166_1).filter(c => typeof c === "string").map(c => c.toUpperCase())
            : [],
      });
      let combined = [
        ...allMovieResults.slice(0, 10).map(m => normalize(m, "movie")),
        ...allTVResults.slice(0, 10).map(m => normalize(m, "tv")),
      ];
      if (feelSelected.length > 0 && combined.length < 6) {
        // Feel keywords + genre + era stacked too thin — relax the keyword/runtime narrowing but keep
        // genre/era/acclaim intent, then pad with deduped close picks.
        const relaxed = new URLSearchParams(params);
        relaxed.delete("with_keywords");
        relaxed.delete("with_runtime.gte");
        const relaxedTv = tmdbTvParamsFromMovieParams(relaxed);
        const [mRelax, tRelax] = await Promise.all([
          fetchTMDB(`/discover/movie?${relaxed.toString()}`),
          fetchTMDB(`/discover/tv?${relaxedTv.toString()}`),
        ]);
        const seenIds = new Set(combined.map((m) => m.id));
        const pad = [
          ...(mRelax.results || []).slice(0, 8).map((m) => normalize(m, "movie")),
          ...(tRelax.results || []).slice(0, 8).map((m) => normalize(m, "tv")),
        ].filter((m) => !seenIds.has(m.id));
        combined = [...combined, ...pad];
      }
      if (combined.length === 0) {
        const fallbackWithoutGenres = wantsAnimation
          ? ""
          : `&without_genres=${DEFAULT_EXCLUDED_GENRE_IDS.join(",")}`;
        const [mFb, tFb] = await Promise.all([
          fetchTMDB(`/discover/movie?language=en-US&page=1&sort_by=popularity.desc${fallbackWithoutGenres}`),
          fetchTMDB(`/discover/tv?language=en-US&page=1&sort_by=popularity.desc${fallbackWithoutGenres}`),
        ]);
        combined = [
          ...(mFb.results || []).slice(0, 8).map(m => normalize(m, "movie")),
          ...(tFb.results || []).slice(0, 8).map(m => normalize(m, "tv")),
        ];
      }
      const needsCountryHydration = Array.isArray(region) && (region.includes("en") || region.includes("indian"));
      if (needsCountryHydration) {
        combined = await Promise.all(combined.map(async (m) => {
          if (Array.isArray(m.originCountries) && m.originCountries.length > 0) return m;
          try {
            const detail = await fetchTMDB(`/${m.type}/${m.tmdbId}?language=en-US`);
            const originCountries = Array.isArray(detail?.origin_country)
              ? detail.origin_country.filter(c => typeof c === "string").map(c => c.toUpperCase())
              : Array.isArray(detail?.production_countries)
                ? detail.production_countries.map(c => c?.iso_3166_1).filter(c => typeof c === "string").map(c => c.toUpperCase())
                : [];
            return { ...m, originCountries };
          } catch {
            return m;
          }
        }));
      }
      const documentarySelected = Array.isArray(genre) && genre.includes(99);
      combined = filterCatalogExcludedTitles(combined).filter((m) => passesMoodRegionFilter(m, region));
      if (!documentarySelected) {
        combined = combined.filter((m) => !isDocumentaryLike(m));
      }
      if (wantsHidden) {
        combined = [...combined]
          .filter((m) => Number(m.voteCount || 0) >= 100)
          .sort((a, b) => (Number(b.hiddenBaseScore || 0) - Number(a.hiddenBaseScore || 0)))
          .slice(0, 50);
      }
      if (wantsAcclaimed && combined.length < 10) {
        // Refill pass: keep acclaimed intent but soften vote floor to avoid tiny result sets.
        const refillParams = new URLSearchParams(params);
        refillParams.set("vote_count.gte", "100");
        const refillTvParams = tmdbTvParamsFromMovieParams(refillParams);
        const refillMovieP2 = new URLSearchParams(refillParams); refillMovieP2.set("page", "2");
        const refillTvP2 = new URLSearchParams(refillTvParams); refillTvP2.set("page", "2");
        const [m1, m2, t1, t2] = await Promise.all([
          fetchTMDB(`/discover/movie?${refillParams.toString()}`),
          fetchTMDB(`/discover/movie?${refillMovieP2.toString()}`),
          fetchTMDB(`/discover/tv?${refillTvParams.toString()}`),
          fetchTMDB(`/discover/tv?${refillTvP2.toString()}`),
        ]);
        const refill = [
          ...((m1.results || []).slice(0, 14)).map((m) => normalize(m, "movie")),
          ...((m2.results || []).slice(0, 14)).map((m) => normalize(m, "movie")),
          ...((t1.results || []).slice(0, 14)).map((m) => normalize(m, "tv")),
          ...((t2.results || []).slice(0, 14)).map((m) => normalize(m, "tv")),
        ];
        const seenIds = new Set(combined.map((m) => m.id));
        const refillFiltered = filterCatalogExcludedTitles(refill)
          .filter((m) => !seenIds.has(m.id))
          .filter((m) => passesMoodRegionFilter(m, region))
          .filter((m) => documentarySelected || !isDocumentaryLike(m));
        combined = [...combined, ...refillFiltered].slice(0, 30);
      }
      function scoreMoodFromTmdb() {
        const seen = new Set(Object.keys(userRatings));
        let pool = combined.filter(m => !seen.has(m.id));
        if (pool.length === 0) pool = combined.slice();
        const base = pool
          .map(m => ({
            movie: m,
            predicted: m.tmdbRating,
            low: Math.max(1, m.tmdbRating - 1),
            high: Math.min(10, m.tmdbRating + 1),
            confidence: "low",
            neighborCount: 0,
          }));
        return wantsHidden
          ? base.sort((a, b) => (Number(b.movie.hiddenBaseScore || 0) - Number(a.movie.hiddenBaseScore || 0)))
          : base.sort((a, b) => b.predicted - a.predicted);
      }
      let scored = [];
      if (user && !wantsHidden) {
        const { data, error } = await invokeMatch({ action: "mood", userRatings, catalogue, movies: combined, vibe });
        if (!error && data?.scored?.length) scored = data.scored;
        else {
          if (error) console.warn("mood match function:", error.message);
          scored = scoreMoodFromTmdb();
        }
      } else {
        scored = scoreMoodFromTmdb();
      }
      if (scored.length < 10) {
        // Safety net: if edge scoring comes back thin, top up locally from the same candidate pool.
        const localBackfill = scoreMoodFromTmdb();
        const seenRecIds = new Set(scored.map((r) => r?.movie?.id).filter(Boolean));
        for (const rec of localBackfill) {
          const id = rec?.movie?.id;
          if (!id || seenRecIds.has(id)) continue;
          scored.push(rec);
          seenRecIds.add(id);
          if (scored.length >= 10) break;
        }
      }
      setMoodResults(pickMoodMix(scored, 7, 3));
    } catch (e) { console.error(e); setMoodResults([]); }
    setScreen("mood-results");
  }

  function resetMood() {
    setMoodStep(0);
    setMoodSelections({ region: [], indian_lang: [], genre: [], vibe: [], feel: [] });
    setMoodGenreTab("genre");
    setMoodResults([]);
    setScreen("mood-picker");
  }

  function selectToWatch(movieId) {
    const movie = catalogue.find(m => m.id === movieId) || moodResults.find((r) => r.movie.id === movieId)?.movie;
    const inWl = watchlist.some((m) => m.id === movieId);
    if (movie && !inWl && watchlist.length >= WATCHLIST_MAX) {
      setInviteToast({
        tone: "warn",
        text: `Watchlist is full (${WATCHLIST_MAX} titles). Remove one to add more.`,
      });
      return;
    }
    setSelectedToWatch((prev) => ({ ...prev, [movieId]: !prev[movieId] }));
    if (movie && !inWl) void toggleWatchlist(movie);
  }

  const inWatchlist = (id) => watchlist.some(m => m.id === id);
  const confToneLabel = (c) => c === "high" ? "High" : c === "medium" ? "Medium" : "Low";
  const shouldShowPredictionRange = (pred) => {
    if (!pred) return false;
    return formatScore(pred.low) !== formatScore(pred.high);
  };
  const obMovie = obMovies[obStep];
  const headerDisplayName = useMemo(() => {
    if (profileName && profileName.trim()) return profileName.trim();
    const meta = user?.user_metadata?.name;
    if (typeof meta === "string" && meta.trim()) return meta.trim();
    const local = user?.email?.split("@")[0];
    if (local) return local;
    return "there";
  }, [profileName, user]);

  const headerInitial = useMemo(() => {
    const s = headerDisplayName;
    const ch = s && s.length > 0 ? s.charAt(0) : "";
    if (ch) return ch.toUpperCase();
    return user?.email?.[0]?.toUpperCase() || "?";
  }, [headerDisplayName, user?.email]);

  useEffect(() => {
    if (screen !== "profile" || !user || showProfileDisplayNameEditor) return;
    setProfileNameDraft(
      (profileName && profileName.trim()) ||
        (typeof user.user_metadata?.name === "string" && user.user_metadata.name.trim()) ||
        user.email?.split("@")[0] ||
        "",
    );
  }, [screen, user, profileName, showProfileDisplayNameEditor]);

  useEffect(() => {
    if (screen !== "profile") setShowProfileDisplayNameEditor(false);
  }, [screen]);

  async function persistProfileDisplayName() {
    if (!user) return;
    setProfileDisplayNameFormError("");
    const trimmed = profileNameDraft.trim();
    if (trimmed.length < CIRCLE_NAME_MIN) {
      setProfileDisplayNameFormError(`Display name must be at least ${CIRCLE_NAME_MIN} characters.`);
      return;
    }
    if (trimmed.length > PROFILE_DISPLAY_NAME_MAX) {
      setProfileDisplayNameFormError(`Display name must be at most ${PROFILE_DISPLAY_NAME_MAX} characters.`);
      return;
    }
    if (trimmed === headerDisplayName) {
      setShowProfileDisplayNameEditor(false);
      return;
    }

    setProfileNameSaveBusy(true);
    try {
      const { error } = await supabase.from("profiles").update({ name: trimmed }).eq("id", user.id);
      if (error) {
        setProfileDisplayNameFormError(`Could not save display name: ${error.message}`);
        return;
      }
      const { data: authData, error: authErr } = await supabase.auth.updateUser({ data: { name: trimmed } });
      if (authErr) console.warn("updateUser metadata name:", authErr.message);
      if (authData?.user) setUser(authData.user);
      setProfileName(trimmed);
      setProfileDisplayNameFormError("");
      setShowProfileDisplayNameEditor(false);
    } finally {
      setProfileNameSaveBusy(false);
    }
  }

  function openProfileDisplayNameEditor() {
    setProfileDisplayNameFormError("");
    setProfileNameDraft(
      (profileName && profileName.trim()) ||
        (typeof user?.user_metadata?.name === "string" && user.user_metadata.name.trim()) ||
        user?.email?.split("@")[0] ||
        "",
    );
    setShowProfileDisplayNameEditor(true);
  }

  /** Rated list: one line per whole-title score (no season label) plus one line per rated season. */
  const catalogueById = new Map(catalogue.map((m) => [m.id, m]));
  const ratedMovies = buildRatedLines({
    wholeMap: userShowRatings,
    seasonMapByKey: userSeasonRatings,
    movieById: catalogueById,
    seasonsByTmdbId: tvSeasonsByTmdbId,
  });
  /** Profile Avg: one number per title (season mean for TV shows scored by season). */
  const ratedTitleScores = Object.entries(userRatings)
    .filter(([id]) => catalogueById.has(id))
    .map(([, s]) => Number(s))
    .filter(Number.isFinite);

  const ratedSearchLower = ratedSearchQuery.trim().toLowerCase();
  const filteredRatedMovies = ratedSearchLower
    ? ratedMovies.filter(({ movie }) => (movie.title || "").toLowerCase().includes(ratedSearchLower))
    : ratedMovies;

  /** Streaming → Series: one horizontal card per show. Poster is the current season, then the show poster. */
  function streamingSeriesPosterSrc(movie) {
    const seasons = tvSeasonsByTmdbId[Number(movie?.tmdbId)];
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const current = currentAiredSeason(seasons, todayIso);
    if (current?.posterPath) return posterSrcThumb(current.posterPath);
    return movie?.poster ? posterSrcThumb(movie.poster) : null;
  }

  function renderStreamingSeriesStrip(recs) {
    return (
      <div className="strip">
        {recs.map((rec) => {
          const poster = streamingSeriesPosterSrc(rec.movie);
          return (
            <div className="strip-card" key={rec.movie.id} onClick={() => openDetail(rec.movie, rec)}>
              <div className="strip-poster">
                <StripPosterImage src={poster} title={rec.movie.title} alt={rec.movie.title} />
                <StripPosterBadge movie={rec.movie} predicted={rec.predicted} predictedNeighborCount={recNeighborCount(rec)} />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  const navProps = {
    navTab,
    setNavTab,
    setScreen,
    setMoodStep,
    setMoodSelections,
    setMoodResults,
    onSignOut: handleSignOut,
    clearDetailForBottomNav: clearDetailOverlayToNavigate,
    onOpenHelp: () => openLegalPage("help"),
    circlesBottomNavActive: screen === "circles" || screen === "circle-detail",
    onNavigateCircles: () => navigatePrimarySection("circles"),
    suppressBecauseDetailOverlay: Boolean(selectedMovie),
  };

  function AccountAvatarMenu() {
    return (
      <div className="avatar-wrap">
        <div
          className="avatar"
          onClick={(e) => {
            e.stopPropagation();
            setShowAvatarMenu(v => !v);
          }}
        >
          {headerInitial}
        </div>
        {showAvatarMenu && (
          <div className="avatar-menu" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              className="avatar-menu-btn"
              onClick={() => {
                setShowAvatarMenu(false);
                setNavTab("profile");
                setScreen("profile");
              }}
            >
              Profile
            </button>
            <button
              type="button"
              className="avatar-menu-btn"
              onClick={() => {
                setShowAvatarMenu(false);
                openLegalPage("help");
              }}
            >
              Help
            </button>
            <button
              type="button"
              className="avatar-menu-btn danger"
              onClick={() => {
                setShowAvatarMenu(false);
                handleSignOut();
              }}
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    );
  }

  const circleJoinOpenAppToken = (
    circleJoinModel.token ||
    (typeof window !== "undefined" ? readJoinInviteTokenFromPath(window.location.pathname) : "") ||
    ""
  ).trim();
  const circleJoinOpenAppHref =
    screen === "circle-join" && shouldShowOpenInNativeApp() && circleJoinOpenAppToken
      ? openInNativeAppJoinHref(circleJoinOpenAppToken)
      : "";

  return (
    <div className="viewport-shell">
      <div
        className={`app${showPrimaryNav ? " app--primary-nav" : ""}`}
      >
        {showPrimaryNav && (
          <AppPrimaryNav
            menuItems={menuItems}
            activeSectionId={activeSectionId}
            onNavigateSection={navigatePrimarySection}
            onDiscover={() => {
              clearDetailOverlayToNavigate();
              setNavTab("discover");
              setScreen("discover");
            }}
            onHome={goHome}
            discoverActive={screen === "discover"}
            onDetailBack={selectedMovie ? goBack : undefined}
          />
        )}

      {/* LOGGED-OUT HOMEPAGE — hidden until auth confirms there is no session. */}
      {screen === "splash" && (
        publicLandingReady && !user ? (
          weekendHomeScreen() === "new-this-week" ? (
            <NewThisWeekPage
              region="US"
              signedIn={false}
              viewerKey="guest"
              fetchTmdb={fetchTMDB}
              services={streamingPageServicesForRegion("US")}
              posterSrc={posterSrcThumb}
              posterHeroSrc={posterSrcDetail}
              posterBadge={(movie) => (
                <StripPosterBadge movie={movie} predicted={null} predictedNeighborCount={0} />
              )}
              onSignIn={() => {
                authResumeScreenRef.current = "splash";
                setAuthMode("signin");
                setAuthError("");
                setAuthNotice("");
                setScreen("auth");
              }}
              onGetStarted={() => {
                authResumeScreenRef.current = "splash";
                setAuthMode("signup");
                setAuthError("");
                setAuthNotice("");
                setScreen("auth");
              }}
              onSettled={releaseHomeFeed}
            />
          ) : (
          <LoggedOutLanding
            loadPosterRow={loadLoggedOutPosterRow}
            onSettled={releaseHomeFeed}
            onSignIn={() => {
              authResumeScreenRef.current = "splash";
              setAuthMode("signin");
              setAuthError("");
              setAuthNotice("");
              setScreen("auth");
            }}
            onGetStarted={() => {
              authResumeScreenRef.current = "splash";
              setAuthMode("signup");
              setAuthError("");
              setAuthNotice("");
              setScreen("auth");
            }}
          />
          )
        ) : (
          <StartupCover stalled={startupStalled} onRetry={() => window.location.reload()} />
        )
      )}

      {/* AUTH */}
      {screen === "auth" && (
        <div className="auth">
          <button type="button" className="auth-back" onClick={() => {
            const ret = authResumeScreenRef.current;
            authResumeScreenRef.current = "splash";
            setScreen(ret === "circle-join" ? "circle-join" : "splash");
          }}
          >← Back</button>
          <div className="auth-inner">
            <div className="auth-title">
              {authMode === "signup" ? "Create account" : authMode === "confirm-signup" ? "Confirm your email" : authMode === "reset" || authMode === "reset-code" ? "Reset password" : "Welcome back"}
            </div>
            <div className="auth-sub">
              {authMode === "signup"
                ? "Join Cinemastro to get personalised picks"
                : authMode === "confirm-signup"
                  ? "Enter the code we emailed to finish creating your account"
                  : authMode === "reset-code"
                    ? "Enter the code we emailed and choose a new password"
                    : authMode === "reset"
                      ? "Set a new password for your account"
                      : "Sign in to your Cinemastro account"}
            </div>
            {authNotice && <div className="auth-note">{authNotice}</div>}
            {authError && <div className="auth-error">{authError}</div>}
            {authMode === "signup" && (
              <div className="auth-field">
                <label className="auth-label">Your name</label>
                <input
                  className="auth-input"
                  type="text"
                  name="display-name"
                  autoComplete="name"
                  placeholder="e.g. Alex"
                  required
                  minLength={CIRCLE_NAME_MIN}
                  maxLength={PROFILE_DISPLAY_NAME_MAX}
                  value={authName}
                  onChange={e => setAuthName(e.target.value)}
                />
              </div>
            )}
            {authMode === "confirm-signup" || authMode === "reset-code" ? (
              <>
                <div className="auth-field">
                  <label className="auth-label">Email</label>
                  <input className="auth-input auth-input--readonly" type="email" value={authOtpEmail} readOnly tabIndex={-1} aria-readonly="true" />
                </div>
                <div className="auth-field">
                  <label className="auth-label">Code</label>
                  <input
                    className="auth-input auth-input--otp"
                    type="text"
                    name="one-time-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    maxLength={10}
                    placeholder="6-digit code"
                    value={authOtp}
                    onChange={e => setAuthOtp(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  />
                </div>
              </>
            ) : (
              <div className="auth-field">
                <label className="auth-label">Email</label>
                <input className="auth-input" type="email" placeholder="you@example.com" value={authEmail} onChange={e => setAuthEmail(e.target.value)} />
              </div>
            )}
            {authMode !== "confirm-signup" && (
            <div className="auth-field">
              <label className="auth-label">{authMode === "reset" || authMode === "reset-code" ? "New password" : "Password"}</label>
              <div className="auth-password-wrap">
                <input
                  className="auth-input auth-input--password"
                  type={authPasswordVisible ? "text" : "password"}
                  name={authMode === "signin" ? "password" : "new-password"}
                  autoComplete={authMode === "signin" ? "current-password" : "new-password"}
                  placeholder="Min. 6 characters"
                  value={authPassword}
                  onChange={e => setAuthPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setAuthPasswordVisible(v => !v)}
                  aria-label={authPasswordVisible ? "Hide password" : "Show password"}
                >
                  {authPasswordVisible ? (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3.98 8.223A10.477 10.477 0 001.934 12C3.215 16.44 7.292 19.5 12 19.5c.992 0 1.94-.152 2.835-.428" />
                      <path d="M6.228 6.228A10.45 10.45 0 0112 4.5c4.708 0 8.785 3.06 10.066 7.477a10.465 10.465 0 01-2.55 4.004" />
                      <path d="M9.53 9.53A3 3 0 0012 15a3 3 0 002.53-4.47" />
                      <path d="M6 6L18 18" />
                    </svg>
                  ) : (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                      <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
            )}
            {authMode === "signup" && (
            <div className="auth-field">
              <label className="auth-label">Confirm password</label>
              <div className="auth-password-wrap">
                <input
                  className="auth-input auth-input--password"
                  type={authPasswordConfirmVisible ? "text" : "password"}
                  name="confirm-password"
                  autoComplete="new-password"
                  placeholder="Min. 6 characters"
                  value={authPasswordConfirm}
                  onChange={e => setAuthPasswordConfirm(e.target.value)}
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setAuthPasswordConfirmVisible(v => !v)}
                  aria-label={authPasswordConfirmVisible ? "Hide password" : "Show password"}
                >
                  {authPasswordConfirmVisible ? (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3.98 8.223A10.477 10.477 0 001.934 12C3.215 16.44 7.292 19.5 12 19.5c.992 0 1.94-.152 2.835-.428" />
                      <path d="M6.228 6.228A10.45 10.45 0 0112 4.5c4.708 0 8.785 3.06 10.066 7.477a10.465 10.465 0 01-2.55 4.004" />
                      <path d="M9.53 9.53A3 3 0 0012 15a3 3 0 002.53-4.47" />
                      <path d="M6 6L18 18" />
                    </svg>
                  ) : (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                      <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
            )}
            {authMode === "signin" && (
              <div className="auth-link-row">
                <button type="button" className="auth-link-btn" onClick={handleForgotPassword} disabled={authLoading}>Forgot password?</button>
              </div>
            )}
            {(authMode === "confirm-signup" || authMode === "reset-code") && (
              <div className="auth-link-row">
                <button type="button" className="auth-link-btn" onClick={handleResendEmailOtp} disabled={authLoading}>Resend code</button>
              </div>
            )}
            <button
              className="auth-btn"
              disabled={authLoading}
              onClick={
                authMode === "signup"
                  ? handleSignUp
                  : authMode === "confirm-signup" || authMode === "reset-code"
                    ? handleVerifyEmailOtp
                    : authMode === "reset"
                      ? handleUpdatePassword
                      : handleSignIn
              }
            >
              {authLoading
                ? "Please wait…"
                : authMode === "signup"
                  ? "Create Account"
                  : authMode === "confirm-signup"
                    ? "Confirm"
                    : authMode === "reset" || authMode === "reset-code"
                      ? "Update Password"
                      : "Sign In"}
            </button>
            {authMode === "confirm-signup" && (
              <div className="auth-switch">
                Wrong email? <span onClick={() => { setAuthMode("signup"); setAuthOtp(""); setAuthError(""); setAuthNotice(""); }}>Start over</span>
              </div>
            )}
            {authMode === "reset-code" && (
              <div className="auth-switch">
                Remembered it? <span onClick={() => { setAuthMode("signin"); setAuthOtp(""); setAuthPassword(""); setAuthError(""); setAuthNotice(""); }}>Back to sign in</span>
              </div>
            )}
            {(authMode === "signup" || authMode === "signin") && (
              <div className="auth-switch">
                {authMode === "signup"
                  ? <>Already have an account? <span onClick={() => { setAuthMode("signin"); setAuthError(""); setAuthNotice(""); }}>Sign in</span></>
                  : <>New to Cinemastro? <span onClick={() => { setAuthMode("signup"); setAuthError(""); setAuthNotice(""); }}>Create account</span></>}
              </div>
            )}
          </div>
        </div>
      )}

      {screen === "circle-join" && (
        <div className="auth circle-join-flow">
          <div className="auth-inner">
            <img className="circle-join-card" src="/cinemastro-invite-card.png" alt="cinemastro.com" />
            <div className="auth-title">Circle invite</div>
            {circleJoinOpenAppHref ? (
              <>
                <a className="auth-btn auth-open-app" href={circleJoinOpenAppHref}>
                  Open in Cinemastro
                </a>
                <div className="auth-or">or continue here</div>
              </>
            ) : null}
            {circleJoinModel.previewLoading && (
              <div className="auth-sub">Checking your invite…</div>
            )}
            {(circleJoinModel.previewError || circleJoinModel.claimError) && (
              <>
                <div className="auth-error">{circleJoinModel.previewError || circleJoinModel.claimError}</div>
                <button type="button" className="auth-btn" onClick={() => finishCircleJoinFlow()}>
                  Close
                </button>
                {circleJoinModel.claimError && (
                  <button
                    type="button"
                    className="auth-link-btn"
                    style={{ marginTop: 12, display: "block" }}
                    onClick={() => {
                      circleJoinClaimAttemptedRef.current = null;
                      setCircleJoinModel((m) => ({
                        ...m,
                        claimError: "",
                        busy: null,
                      }));
                    }}
                  >
                    Try again
                  </button>
                )}
              </>
            )}
            {!circleJoinModel.previewLoading &&
              !circleJoinModel.previewError &&
              !circleJoinModel.claimError &&
              circleJoinModel.preview &&
              !circleJoinModel.alreadyMember &&
              !circleJoinModel.claimInviteId &&
              !user && (
              <>
                <div className="auth-sub">
                  <strong>{circleJoinModel.preview.inviter_name}</strong>
                  {" "}invited you to join{" "}
                  <strong>{circleJoinModel.preview.circle_name}</strong>
                  {" "}on Cinemastro.
                </div>
                <button type="button" className="auth-btn" onClick={() => goAuthFromCircleJoin("signin")}>
                  Log in
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ marginTop: 10, width: "100%" }}
                  onClick={() => goAuthFromCircleJoin("signup")}
                >
                  Create an account
                </button>
              </>
            )}
            {!circleJoinModel.previewLoading &&
              !circleJoinModel.previewError &&
              circleJoinModel.busy === "claim" &&
              user && (
              <div className="auth-sub">Connecting invite to your account…</div>
            )}
            {circleJoinModel.alreadyMember && (
              <>
                <div className="auth-sub">
                  You&apos;re already a member of{" "}
                  <strong>{circleJoinModel.alreadyMember.circleName}</strong>.
                </div>
                <button type="button" className="auth-btn" onClick={() => finishCircleJoinFlow()}>
                  OK
                </button>
              </>
            )}
            {!circleJoinModel.previewLoading &&
              !circleJoinModel.previewError &&
              !circleJoinModel.claimError &&
              circleJoinModel.claimInviteId &&
              circleJoinModel.preview &&
              user && (
              <>
                <div className="auth-sub">
                  <strong>{circleJoinModel.preview.inviter_name}</strong>
                  {" "}invited you to{" "}
                  <strong>{circleJoinModel.preview.circle_name}</strong>.
                </div>
                <button
                  type="button"
                  className="auth-btn"
                  disabled={Boolean(circleJoinModel.busy)}
                  onClick={() => void handleCircleJoinAccept()}
                >
                  {circleJoinModel.busy === "accept" ? "Joining…" : "Join"}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ marginTop: 10, width: "100%" }}
                  disabled={Boolean(circleJoinModel.busy)}
                  onClick={() => void handleCircleJoinDecline()}
                >
                  {circleJoinModel.busy === "decline" ? "Declining…" : "Decline"}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* WHERE YOU WATCH — before cinema preference */}
      {screen === "pref-region" && (
        <div className="pref">
          <div className="pref-step">Step 1 of {obRegion === "IN" ? 2 : 3}</div>
          <div className="pref-title">Where you watch</div>
          <div className="pref-sub">Selecting this shows titles for your region in <span className="region-hint-section">In Theaters</span>, <span className="region-hint-section">Pulse</span>, and <span className="region-hint-section">Streaming</span> sections.</div>
          <div className="settings-provider-grid">
            {AVAILABILITY_REGION_OPTIONS.map(r => (
              <button
                key={r.id}
                type="button"
                className={`settings-provider-pill ${obRegion === r.id ? "selected" : ""}`}
                aria-pressed={obRegion === r.id}
                onClick={() => selectOnboardingRegion(r.id)}
              >
                {r.label}
              </button>
            ))}
          </div>
          {obRegion === "IN" ? (
            <>
              <div className="profile-settings-label" style={{ marginTop: 24 }}>Languages to show first</div>
              <p className="settings-providers-hint">Selected languages lead the India list. Leave none selected to show Hindi, Tamil, Telugu, Malayalam, Kannada, Bengali, and Marathi together.</p>
              <div className="settings-provider-grid">
                {SHOW_LANGUAGE_FIRST_OPTIONS.map(lang => (
                  <button
                    key={lang.id}
                    type="button"
                    className={`settings-provider-pill ${obLangFirst.includes(lang.id) ? "selected" : ""}`}
                    aria-pressed={obLangFirst.includes(lang.id)}
                    onClick={() => toggleOnboardingLangFirst(lang.id)}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <button className="pref-btn" style={{ marginTop: 32 }} disabled={obRegionSaving} onClick={() => void confirmOnboardingRegion()}>
            {obRegionSaving ? "Saving…" : "Continue →"}
          </button>
        </div>
      )}

      {/* CINEMA PREFERENCE — PRIMARY */}
      {screen === "pref-primary" && (
        <div className="pref">
          <div className="pref-step">Step 2 of {obRegion === "IN" ? 2 : 3}</div>
          <div className="pref-title">{obRegion === "IN" ? "What other cinema do you watch?" : "What do you mainly watch?"}</div>
          <div className="pref-sub">{obRegion === "IN" ? "Indian cinema is already included. Add one, or skip." : "This helps us pick the right titles for you to rate"}</div>
          <div className="pref-options">
            {obRegion === "IN" ? (
              <>
                <div
                  role="button"
                  tabIndex={0}
                  className={`pref-option ${cinemaPreference === "hollywood" ? "selected" : ""}`}
                  onClick={() => setCinemaPreference("hollywood")}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setCinemaPreference("hollywood"); } }}
                >
                  <div className="pref-option-icon">🌍</div>
                  <div className="pref-option-text">
                    <div className="pref-option-label">Hollywood / English</div>
                    <div className="pref-option-desc">US & UK films and TV shows</div>
                  </div>
                </div>
                <div
                  role="button"
                  tabIndex={0}
                  className={`pref-option ${cinemaPreference === "other" ? "selected" : ""}`}
                  onClick={() => setCinemaPreference("other")}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setCinemaPreference("other"); } }}
                >
                  <div className="pref-option-icon">🌏</div>
                  <div className="pref-option-text">
                    <div className="pref-option-label">Other cinemas</div>
                    <div className="pref-option-desc">Asian, Korean, and more</div>
                  </div>
                </div>
                <div
                  role="button"
                  tabIndex={0}
                  className={`pref-option ${cinemaPreference === "skip" ? "selected" : ""}`}
                  onClick={() => setCinemaPreference("skip")}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setCinemaPreference("skip"); } }}
                >
                  <div className="pref-option-text">
                    <div className="pref-option-label">Skip</div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div
                  role="button"
                  tabIndex={0}
                  className={`pref-option ${cinemaPreference === "hollywood" ? "selected" : ""}`}
                  onClick={() => setCinemaPreference("hollywood")}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setCinemaPreference("hollywood"); } }}
                >
                  <div className="pref-option-icon">🌍</div>
                  <div className="pref-option-text">
                    <div className="pref-option-label">Mainly Hollywood / English</div>
                    <div className="pref-option-desc">US & UK films and TV shows</div>
                  </div>
                </div>
                <div
                  role="button"
                  tabIndex={0}
                  className={`pref-option ${cinemaPreference === "mix" ? "selected" : ""}`}
                  onClick={() => setCinemaPreference("mix")}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setCinemaPreference("mix"); } }}
                >
                  <div className="pref-option-icon">🌏</div>
                  <div className="pref-option-text">
                    <div className="pref-option-label">A mix of languages</div>
                    <div className="pref-option-desc">I also enjoy other world cinema</div>
                  </div>
                </div>
              </>
            )}
          </div>
          {catalogue.length === 0 && (
            <p className="pref-sub" style={{ marginTop: 16, color: "#888" }}>
              {catalogueBootstrapDone
                ? (
                  <>
                    Couldn’t load titles. Check your connection, then{" "}
                    <button
                      type="button"
                      className="auth-link-btn"
                      disabled={catalogueRetryBusy}
                      onClick={() => void retryInitialCatalogueFetch()}
                    >
                      {catalogueRetryBusy ? "Retrying…" : "try again"}
                    </button>
                    .
                  </>
                )
                : "Loading catalogue…"}
            </p>
          )}
          <button className="pref-btn" disabled={!cinemaPreference || catalogue.length === 0} onClick={confirmPrimaryPreference}>
            Continue →
          </button>
        </div>
      )}

      {/* CINEMA PREFERENCE — SECONDARY */}
      {screen === "pref-secondary" && (
        <div className="pref">
          {obRegion === "IN" ? null : <div className="pref-step">Step 3 of 3</div>}
          <div className="pref-title">{obRegion === "IN" ? "Which other cinema?" : "Which other cinema do you love?"}</div>
          <div className="pref-sub">{obRegion === "IN" ? "Indian cinema is already included. Pick one more." : "Pick one — you can always explore more later"}</div>
          <div className="pref-grid">
            {(obRegion === "IN" ? OTHER_CINEMA_OPTIONS.filter((opt) => opt.id !== "hi") : OTHER_CINEMA_OPTIONS).map(opt => (
              <div key={opt.id}
                className={`pref-grid-option ${otherCinema === opt.id ? "selected" : ""}`}
                onClick={() => setOtherCinema(opt.id)}>
                <div className="pref-grid-icon">{opt.flag}</div>
                <div className="pref-grid-label">{opt.label}</div>
              </div>
            ))}
          </div>
          <button className="pref-btn" disabled={!otherCinema} onClick={confirmSecondaryPreference}>
            Let's go 🎬
          </button>
        </div>
      )}

      {/* LOADING CATALOGUE */}
      {screen === "loading-catalogue" && (
        <StartupCover stalled={startupStalled} onRetry={() => window.location.reload()} />
      )}

      {/* FETCHING */}
      {screen === "fetching" && (
        <div className="loading">
          <div className="loading-ring" />
          <div className="loading-title">Loading titles…</div>
          <div className="loading-sub">Fetching movies & shows</div>
        </div>
      )}
      {screen === "fetching" && catalogue.length > 0 && (() => { setTimeout(() => setScreen("onboarding"), 100); return null; })()}

      {/* ONBOARDING */}
      {screen === "onboarding" && !obMovie && (
        <div className="loading">
          <div className="loading-ring" />
          <div className="loading-title">Preparing titles…</div>
          <div className="loading-sub">One moment</div>
        </div>
      )}
      {screen === "onboarding" && obMovie && (
        <div className="onboarding">
          <div className="ob-header">
            <TopbarBrandCluster onPress={goHome} community={siteStats?.community} ratings={siteStats?.ratings} />
            <div className="ob-step">Step {obStep + 1} of {obMovies.length}</div>
            <div className="ob-title">Rate what you've seen</div>
            <div className="ob-subtitle">Creating your tastometer</div>
          </div>
          <div className="ob-dots">
            {obMovies.map((_, i) => (
              <div key={i} className={`ob-dot ${i < obStep ? "done" : i === obStep ? "active" : ""}`} />
            ))}
          </div>
          <div className="card-area">
            <div className="movie-card" key={obStep}>
              <div className="card-poster">
                {obMovie.poster ? (
                  <img src={posterSrcDetail(obMovie.poster)} alt={obMovie.title} loading="eager" decoding="async" />
                ) : (
                  <div className="card-poster-fallback">🎬</div>
                )}
                <div className="card-type-badge">{obMovie.type === "movie" ? "Movie" : "TV Show"}</div>
                {obMovie.language !== "en" && (
                  <div className="card-lang-badge">
                    {onboardingLanguageFlag(obMovie.language)}
                  </div>
                )}
              </div>
              <div className="card-info">
                <div className="card-title">{obMovie.title}</div>
                <div className="card-year">{obMovie.year}</div>
              </div>
            </div>
          </div>
          <div className="rating-area">
            <div className="rating-row">
              <div className="rating-q">Your rating</div>
            </div>
            <RatingScoreChips
              value={sliderVal}
              touched={sliderTouched}
              onPick={(v) => { setSliderVal(v); setSliderTouched(true); }}
            />
            <div className="ob-actions">
              <button className="btn-confirm" onClick={confirmRating} disabled={!sliderTouched}>Confirm Rating</button>
              <button className="btn-skip" onClick={advanceOb}>Haven't seen it</button>
            </div>
          </div>
        </div>
      )}

      {/* LOADING RECS */}
      {screen === "loading-recs" && (
        <div className="loading">
          <div className="loading-ring" />
          <div className="loading-title">Using your tastometer to predict</div>
          <div className="loading-sub">Scoring titles for you</div>
        </div>
      )}

      {screen === "new-this-week" && (
        <div className="home">
          <NewThisWeekPage
            region={availabilityRegion === "IN" || availabilityRegion === "CA" ? availabilityRegion : "US"}
            signedIn
            viewerKey={user?.id || "guest"}
            fetchTmdb={fetchTMDB}
            services={streamingPageServicesForRegion(availabilityRegion)}
            languageFirst={availabilityRegion === "IN" ? showLanguageFirst : EMPTY_LANGUAGE_FIRST}
            posterSrc={posterSrcThumb}
            posterHeroSrc={posterSrcDetail}
            posterBadge={(movie) => (
              <StripPosterBadge movie={movie} predicted={null} predictedNeighborCount={0} />
            )}
            onOpenTitle={(movie) => openDetail(movie, null)}
            onSettled={releaseHomeFeed}
          />
          <BottomNav {...navProps} />
        </div>
      )}

      {screen === "circles" && (
        <div className="home">
          <div className="discover">
            <div className="discover-header circles-header">
              <div className="circles-header-row">
                <div className="circles-header-copy">
                  <div className="discover-title">Circles</div>
                  <div className="circles-count-sub">
                    {activeCirclesCount} of {CIRCLE_CAP} circles
                  </div>
                </div>
                <div className="circles-header-actions">
                  <button
                    type="button"
                    className={`circles-bell${pendingInvitesCount > 0 ? " circles-bell--active" : ""}`}
                    aria-label={
                      pendingInvitesCount > 0
                        ? `Pending invites (${pendingInvitesCount}). Scroll to invites in list.`
                        : "Pending invites"
                    }
                    title={
                      pendingInvitesCount > 0
                        ? `${pendingInvitesCount} pending — jump to invites in list`
                        : "No pending invites"
                    }
                    onClick={openInvitesPanel}
                    disabled={!user}
                  >
                    <span aria-hidden="true">🔔</span>
                    {pendingInvitesCount > 0 ? (
                      <span className="circles-bell-count">
                        {pendingInvitesCount > 99 ? "99+" : pendingInvitesCount}
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    className="circles-new-btn"
                    onClick={openCreateCircleSheet}
                    disabled={atCircleCap || circlesLoading || !user}
                  >
                    + New Circle
                  </button>
                </div>
              </div>
              {atCircleCap && (
                <div className="circles-cap-banner">
                  You're at the {CIRCLE_CAP}-circle limit. Leave one to create or join another.
                </div>
              )}
              {atCircleCap && pendingInvitesCount > 0 ? (
                <div
                  ref={capPendingInvitesHintRef}
                  className="circles-pending-at-cap-hint"
                  role="status"
                >
                  You have {pendingInvitesCount} pending invite{pendingInvitesCount === 1 ? "" : "s"}.
                  {" "}
                  Leave a circle to accept or decline them in your list.
                </div>
              ) : null}
              {circlesError && (
                <div className="circles-error-banner">{circlesError}</div>
              )}
              {inviteActionError && (
                <div className="circles-error-banner">{inviteActionError}</div>
              )}
              {pendingInvitesError && (
                <div className="circles-error-banner">{pendingInvitesError}</div>
              )}
              {eligibleZeroCirclesNudge &&
              circlesLoaded &&
              pendingInvitesLoaded &&
              !zeroCirclesBannerNever &&
              !zeroCirclesBannerSessionDismissed ? (
                <div className="circles-zero-nudge-banner" role="region" aria-label="Circles and recommendations">
                  <p className="circles-zero-nudge-banner__text">
                    Circles help Cinemastro tune picks using who you watch with. Create one anytime — they stay private
                    to your group.
                  </p>
                  <div className="circles-zero-nudge-banner__actions">
                    <button
                      type="button"
                      className="circles-btn-primary circles-zero-nudge-banner__btn"
                      onClick={() => {
                        openCreateCircleSheet();
                      }}
                      disabled={atCircleCap || !user}
                    >
                      Create circle
                    </button>
                    <button type="button" className="circles-btn-ghost" onClick={dismissZeroCirclesListBannerForSession}>
                      Dismiss
                    </button>
                    <button type="button" className="circles-btn-ghost" onClick={neverShowZeroCirclesListBanner}>
                      Don&apos;t show again
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            {circlesLoading && !circlesLoaded && listInvitesShown.length === 0 ? (
              <div className="circles-skeleton">
                <div className="circles-skeleton-card" />
                <div className="circles-skeleton-card" />
                <div className="circles-skeleton-card" />
              </div>
            ) : circlesLoaded && pendingInvitesLoaded && activeCirclesCount === 0 && listInvitesShown.length === 0 ? (
              <div className="circles-empty">
                <div className="circles-empty-title">Create your first circle</div>
                <div className="circles-empty-sub">
                  Circles are private groups where your taste, ratings, and picks flow together.
                </div>
                <div className="circles-empty-slots" aria-hidden="true">
                  {Array.from({ length: CIRCLE_CAP }).map((_, i) => (
                    <div className="circles-empty-slot" key={i} />
                  ))}
                </div>
                <button
                  type="button"
                  className="circles-new-btn circles-new-btn--lg"
                  onClick={openCreateCircleSheet}
                  disabled={!user}
                >
                  + Create a circle
                </button>
              </div>
            ) : activeCirclesCount > 0 || listInvitesShown.length > 0 ? (
              <div className="circles-list">
                {listInvitesShown.map((invite, inviteIdx) => {
                  const meta = vibeMeta(invite.circleVibe);
                  const busy = inviteActionBusy[invite.id];
                  return (
                    <div
                      key={invite.id}
                      ref={inviteIdx === 0 ? firstPendingInviteRowRef : undefined}
                      className="invite-card invite-card--list"
                      style={{ "--vibe-accent": meta.accent, "--vibe-tint": meta.tint }}
                    >
                      <div className="invite-card__tint" aria-hidden="true" />
                      <div className="invite-card__body">
                        <div className="invite-card__sender">
                          <span className="invite-card__sender-name">{invite.inviterName}</span>
                          <span className="invite-card__sender-verb"> invited you to</span>
                        </div>
                        <div className="invite-card__circle-name">{invite.circleName}</div>
                        <div className="invite-card__meta-row">
                          <span className="circle-card__vibe-badge">{meta.id}</span>
                          <span className="circle-card__members">
                            {invite.memberCount} {invite.memberCount === 1 ? "member" : "members"}
                          </span>
                        </div>
                        <div className="invite-card__actions">
                          <button
                            type="button"
                            className="circles-btn-ghost"
                            onClick={() => void handleDeclineInvite(invite)}
                            disabled={Boolean(busy)}
                          >
                            {busy === "declining" ? "Declining…" : "Decline"}
                          </button>
                          <button
                            type="button"
                            className="circles-btn-primary"
                            onClick={() => void handleAcceptInvite(invite)}
                            disabled={Boolean(busy)}
                          >
                            {busy === "accepting" ? "Joining…" : "Accept"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {circlesList.map((circle) => {
                  const meta = vibeMeta(circle.vibe);
                  const unseenN = Math.max(0, Number(circleUnseenById[circle.id]?.unseenOthers) || 0);
                  const lastActivityLabel = formatCircleListLastActivity(circleUnseenById[circle.id]?.latest);
                  let cardAria = `Open ${circle.name}`;
                  if (lastActivityLabel) cardAria += `. Last activity ${lastActivityLabel}`;
                  if (unseenN > 0) {
                    cardAria += `. ${unseenN === 1 ? "1 new" : `${unseenN} new`} from your circle`;
                  }
                  return (
                    <div
                      key={circle.id}
                      className="circle-card"
                      style={{
                        "--vibe-accent": meta.accent,
                        "--vibe-tint": meta.tint,
                      }}
                    >
                      <div className="circle-card__tint" aria-hidden="true" />
                      <div className="circle-card__row">
                        <button
                          type="button"
                          className="circle-card__open"
                          aria-label={cardAria}
                          onClick={() => openCircleDetail(circle.id)}
                        >
                          <div className="circle-card__body">
                            <div className="circle-card__top">
                              <div className="circle-card__name">{circle.name}</div>
                            </div>
                            {circle.description && (
                              <div className="circle-card__desc">{circle.description}</div>
                            )}
                            <div className="circle-card__meta-row">
                              <span className="circle-card__vibe-badge">{meta.id}</span>
                              <span className="circle-card__members">
                                {circle.memberCount} {circle.memberCount === 1 ? "member" : "members"}
                              </span>
                            </div>
                          </div>
                        </button>
                        {lastActivityLabel || unseenN > 0 ? (
                          <div className="circle-card__trail">
                            {lastActivityLabel ? (
                              <span className="circle-card__last-activity" title="Latest rating shared to this circle">
                                {lastActivityLabel}
                              </span>
                            ) : null}
                            {unseenN > 0 ? (
                              <div
                                className="circle-card__unseen"
                                title="New from other members"
                                aria-hidden="true"
                              >
                                <span className="circle-card__unseen-num">
                                  {unseenN > 99 ? "99+" : unseenN}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="circles-skeleton">
                <div className="circles-skeleton-card" />
                <div className="circles-skeleton-card" />
                <div className="circles-skeleton-card" />
              </div>
            )}
          </div>
          <BottomNav {...navProps} />
        </div>
      )}

      {/* Circles — circle detail: hero + Phase C rated strips + invite / leave */}
      {screen === "circle-detail" && (
        <div className="home">
          <div className="discover">
            <div className="circles-detail-shell">
              {circleDetailLoading && !circleDetailData ? (
                <>
                  <div className="circles-detail-topbar">
                    <button
                      type="button"
                      className="circles-detail-back-circle"
                      onClick={backFromCircleDetail}
                      aria-label="Back to circles"
                    >
                      <span className="circles-detail-back-circle__glyph" aria-hidden="true">&lt;</span>
                    </button>
                  </div>
                  <div className="circles-detail-loading">Loading…</div>
                </>
              ) : circleDetailError ? (
                <>
                  <div className="circles-detail-topbar">
                    <button
                      type="button"
                      className="circles-detail-back-circle"
                      onClick={backFromCircleDetail}
                      aria-label="Back to circles"
                    >
                      <span className="circles-detail-back-circle__glyph" aria-hidden="true">&lt;</span>
                    </button>
                  </div>
                  <div className="circles-detail-error-wrap">
                    <div className="circles-error-banner">{circleDetailError}</div>
                  </div>
                </>
              ) : circleDetailData ? (
                (() => {
                  const meta = vibeMeta(circleDetailData.vibe);
                  const mc = circleDetailData.memberCount;
                  const initials = circleAvatarInitials(circleDetailData.name);
                  return (
                    <div
                      className="circle-hero circle-hero--detail"
                      style={{
                        "--vibe-accent": meta.accent,
                        "--vibe-tint": meta.tint,
                      }}
                    >
                      <div className="circle-hero__tint" aria-hidden="true" />
                      <div className="circle-hero__top-bar circle-hero__top-bar--detail-chat">
                        <div className="circle-hero__top-bar-side circle-hero__top-bar-side--left">
                          <button
                            type="button"
                            className="circles-detail-back-circle"
                            onClick={backFromCircleDetail}
                            aria-label="Back to circles"
                          >
                            <span className="circles-detail-back-circle__glyph" aria-hidden="true">&lt;</span>
                          </button>
                        </div>
                        <div className="circle-hero__top-bar-center">
                          <button
                            type="button"
                            className="circle-hero__identity circle-hero__identity--open-info"
                            onClick={() => setShowCircleInfoSheet(true)}
                            aria-label={`Circle info for ${circleDetailData.name}`}
                          >
                            <div className="circle-hero__avatar" aria-hidden="true">
                              <span className="circle-hero__avatar-initials">{initials}</span>
                            </div>
                            <div className="circle-hero__identity-text">
                              <div className="circle-hero__title-line">
                                <span className="circle-hero__name circle-hero__name--top-bar">{circleDetailData.name}</span>
                              </div>
                              <div className="circle-hero__subtitle-members">
                                <span className="circle-hero__members-icon" aria-hidden="true">
                                  <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    width="15"
                                    height="15"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.75"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  >
                                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                                    <circle cx="9" cy="7" r="4" />
                                    <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
                                  </svg>
                                </span>
                                <span className="circle-hero__members-num">{mc}</span>
                                <span className="circle-hero__members-label">
                                  {mc === 1 ? "member" : "members"}
                                </span>
                              </div>
                            </div>
                          </button>
                        </div>
                        <div className="circle-hero__top-bar-side circle-hero__top-bar-side--right">
                          <button
                            type="button"
                            className="circle-hero__info-btn circle-hero__info-btn--icon"
                            onClick={() => setShowCircleInfoSheet(true)}
                            aria-label="Circle info"
                          >
                            <span className="circle-hero__info-btn-i" aria-hidden="true">
                              i
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : null}
            </div>

            {circleDetailData && (
              <div className="circle-detail-body">
                {(() => {
                  const mc = circleDetailData.memberCount;
                  if (mc < 2) {
                    return (
                      <div className="circle-detail-placeholder">
                        <div className="circle-detail-placeholder__title">Ratings in this circle</div>
                        <div className="circle-detail-placeholder__text">
                          Once you have at least two members, you can publish titles here. Each pick appears
                          when a member has shared that rating to this circle — with a group score and
                          your personal prediction.
                        </div>
                      </div>
                    );
                  }
                  const ratingsTabs = (
                    <div className="section-header circle-detail-strip-header circle-detail-strip-header--tabs">
                      <div className="circle-detail-ratings-spacer" aria-hidden="true" />
                      <div className="circle-detail-ratings-tabs" role="tablist" aria-label="Circle ratings views">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={circleRatingsView === "recent"}
                          className={`circle-detail-ratings-tab${circleRatingsView === "recent" ? " circle-detail-ratings-tab--active" : ""}`}
                          onClick={() => setCircleRatingsView("recent")}
                        >
                          Recent
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={circleRatingsView === "all"}
                          className={`circle-detail-ratings-tab${circleRatingsView === "all" ? " circle-detail-ratings-tab--active" : ""}`}
                          onClick={() => setCircleRatingsView("all")}
                        >
                          All
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={circleRatingsView === "top"}
                          className={`circle-detail-ratings-tab${circleRatingsView === "top" ? " circle-detail-ratings-tab--active" : ""}`}
                          onClick={() => setCircleRatingsView("top")}
                        >
                          Top
                        </button>
                      </div>
                    </div>
                  );
                  const titles = Array.isArray(circleStripPayload?.titles) ? circleStripPayload.titles : [];
                  const stripTitlesOrdered = titles.length > 0 ? [...titles].reverse() : [];
                  const phoneFocusIndex =
                    titles.length === 0
                      ? 0
                      : Math.min(Math.max(0, circleRecentPhoneIndex), titles.length - 1);
                  const circleRowSeason = (row) => {
                    const sn = row.season_number != null ? Number(row.season_number) : null;
                    if (sn == null) return { seasonNumber: null, season: null };
                    const season =
                      (tvSeasonsByTmdbId[Number(row.tmdb_id)] || []).find((s) => s.seasonNumber === sn) || null;
                    return { seasonNumber: sn, season };
                  };
                  const circleRowKey = (row) =>
                    `${String(row.media_type)}-${Number(row.tmdb_id)}${
                      row.season_number != null ? `-s${Number(row.season_number)}` : ""
                    }`;
                  const renderStripRow = (row, isNewest) => {
                    const movie = circleStripResolveMovie(row, movieLookupById, circleStripExtraMovies);
                    const rowKey = circleRowKey(row);
                    const showRow = row.show_row ?? row;
                    const predDetail = circleStripPredictionForDetail(showRow);
                    const distinctRaters = Number(row.distinct_circle_raters ?? 0);
                    const { seasonNumber, season } = circleRowSeason(row);
                    if (!movie) {
                      return (
                        <div
                          className="strip-card strip-card--circle-pending"
                          key={rowKey}
                          ref={isNewest ? circleRecentNewestRef : null}
                        >
                          <div className="strip-poster strip-poster--circle-recent">
                            <div className="strip-poster-fallback">🎬</div>
                          </div>
                        </div>
                      );
                    }
                    const inWatchlist = Boolean(watchlist.find((m) => m.id === movie.id));
                    const hasUserRating = userRatings[movie.id] != null;
                    const userPublishedHere =
                      showRow.viewer_score != null && Number.isFinite(Number(showRow.viewer_score));
                    const stripPosterSrc =
                      seasonNumber != null
                        ? seasonRowPosterSrc(season, movie.poster)
                        : movie.poster
                          ? posterSrcThumb(movie.poster)
                          : null;
                    const onStripCardPointerDown = (e) => {
                      if (e.button !== 0) return;
                      const el = e.target;
                      if (el.closest?.(".strip-card__menu-btn")) return;
                      if (el.closest?.(".circle-recent-strip-menu")) return;
                      if (el.closest?.(".circle-score-foot")) return;
                      circleRecentStripLongPressStartRef.current = { x: e.clientX, y: e.clientY };
                      clearCircleRecentStripLongPressTimer();
                      circleRecentStripLongPressTimerRef.current = window.setTimeout(() => {
                        circleRecentStripLongPressTimerRef.current = null;
                        circleRecentStripSuppressClickRef.current = true;
                        setCircleRecentStripMenuRowKey(rowKey);
                      }, 520);
                    };
                    const onStripCardPointerMove = (e) => {
                      if (circleRecentStripLongPressTimerRef.current == null) return;
                      const { x, y } = circleRecentStripLongPressStartRef.current;
                      const dx = e.clientX - x;
                      const dy = e.clientY - y;
                      if (dx * dx + dy * dy > 100) {
                        clearCircleRecentStripLongPressTimer();
                      }
                    };
                    const onStripCardPointerEnd = () => {
                      clearCircleRecentStripLongPressTimer();
                    };
                    const openStripMenu = (e) => {
                      e.stopPropagation();
                      setCircleRecentStripMenuRowKey((k) => (k === rowKey ? null : rowKey));
                    };
                    const closeStripMenu = () => setCircleRecentStripMenuRowKey(null);
                    return (
                      <div
                        className="strip-card strip-card--circle-recent"
                        key={rowKey}
                        ref={isNewest ? circleRecentNewestRef : null}
                        tabIndex={0}
                        role="group"
                        aria-label={`${movie?.title || "Title"}${
                          seasonNumber != null ? `, Season ${seasonNumber}` : ""
                        }. Open details, or use the score row for who rated in this circle.`}
                        onPointerDown={onStripCardPointerDown}
                        onPointerMove={onStripCardPointerMove}
                        onPointerUp={onStripCardPointerEnd}
                        onPointerLeave={onStripCardPointerEnd}
                        onPointerCancel={onStripCardPointerEnd}
                        onClick={(e) => {
                          const el = e.target;
                          if (el.closest?.(".strip-card__menu-btn")) return;
                          if (el.closest?.(".circle-recent-strip-menu")) return;
                          if (el.closest?.(".circle-score-foot")) return;
                          if (el.closest?.(".circle-strip-below-title-scores--tappable")) return;
                          if (circleRecentStripSuppressClickRef.current) {
                            circleRecentStripSuppressClickRef.current = false;
                            return;
                          }
                          openDetail(movie, predDetail);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            if (e.target !== e.currentTarget) return;
                            openDetail(movie, predDetail);
                          }
                        }}
                      >
                        <button
                          type="button"
                          className="strip-card__menu-btn"
                          aria-label="Title actions"
                          aria-haspopup="true"
                          aria-expanded={circleRecentStripMenuRowKey === rowKey}
                          onClick={openStripMenu}
                        >
                          ⋯
                        </button>
                        {circleRecentStripMenuRowKey === rowKey ? (
                          <div
                            className="circle-recent-strip-menu"
                            role="menu"
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="circle-recent-strip-menu__item"
                              role="menuitem"
                              onClick={() => {
                                closeStripMenu();
                                openDetail(movie, predDetail);
                              }}
                            >
                              Details
                            </button>
                            <button
                              type="button"
                              className="circle-recent-strip-menu__item"
                              role="menuitem"
                              onClick={() => {
                                closeStripMenu();
                                if (hasUserRating) {
                                  openDetail(movie, predDetail, { startEditing: true });
                                } else {
                                  openDetail(movie, predDetail);
                                }
                              }}
                            >
                              {hasUserRating ? "Rerate" : "Rate"}
                            </button>
                            <button
                              type="button"
                              className="circle-recent-strip-menu__item"
                              role="menuitem"
                              disabled={!inWatchlist && watchlist.length >= WATCHLIST_MAX}
                              onClick={() => {
                                closeStripMenu();
                                void toggleWatchlist(movie, {
                                  skipGoBack: true,
                                  circleIdForSource: selectedCircleId,
                                });
                              }}
                            >
                              {inWatchlist ? "Delete from watchlist" : "Add to watchlist"}
                            </button>
                            {hasUserRating ? (
                              <button
                                type="button"
                                className="circle-recent-strip-menu__item"
                                role="menuitem"
                                onClick={() => {
                                  closeStripMenu();
                                  setPublishRatingModal({
                                    movieId: movie.id,
                                    mode: "forward",
                                    forwardFromCircleId: selectedCircleId,
                                  });
                                }}
                              >
                                Forward
                              </button>
                            ) : null}
                            {userPublishedHere ? (
                              <button
                                type="button"
                                className="circle-recent-strip-menu__item circle-recent-strip-menu__item--danger"
                                role="menuitem"
                                disabled={circleStripUnpublishBusy}
                                onClick={() => {
                                  void unpublishTitleFromCircleStrip(movie.id);
                                }}
                              >
                                {circleStripUnpublishBusy ? "Removing…" : "Remove from circle"}
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                        <div className="strip-poster strip-poster--circle-recent">
                          <StripPosterImage src={stripPosterSrc} title={movie?.title} alt="" />
                          {posterSeasonMark(seasonNumber) ? (
                            <div className="poster-inside-meta">{posterSeasonMark(seasonNumber)}</div>
                          ) : null}
                        </div>
                        <CircleScoreFoot
                          variant="strip"
                          rated={distinctRaters}
                          members={mc}
                          reviewCount={circleCardReviewCount(circleReviewCounts, row)}
                          onWhoRated={() => openWhoPublishedForCircleRow(row, movie?.title, movie?.poster)}
                          onOpenReviews={() => openCircleReviewsForRow(row, movie?.title)}
                        >
                          <CircleStripRingCineBelowTitle
                            groupRating={row.group_rating}
                            attachedFoot={Boolean(formatCircleRaterOutOf(distinctRaters, mc))}
                            onWhoPublished={() => openWhoPublishedForCircleRow(row, movie?.title, movie?.poster)}
                          />
                        </CircleScoreFoot>
                      </div>
                    );
                  };
                  const phonePosterSrc = (row, movie, size) => {
                    const { seasonNumber, season } = circleRowSeason(row);
                    if (seasonNumber != null) return seasonRowPosterSrc(season, movie?.poster);
                    if (!movie?.poster) return null;
                    return size === "detail" ? posterSrcDetail(movie.poster) : posterSrcThumb(movie.poster);
                  };
                  const renderPhoneRecent = () => {
                    const focusRow = titles[phoneFocusIndex] || null;
                    const olderRow = titles[phoneFocusIndex + 1] || null;
                    const newerRow = phoneFocusIndex > 0 ? titles[phoneFocusIndex - 1] || null : null;
                    const canLoadEarlier =
                      !olderRow
                      && Boolean(circleStripPayload?.has_more)
                      && titles.length < CIRCLE_STRIP_MAX
                      && titles.length > 0;
                    const focusMovie = focusRow
                      ? circleStripResolveMovie(focusRow, movieLookupById, circleStripExtraMovies)
                      : null;
                    const olderMovie = olderRow
                      ? circleStripResolveMovie(olderRow, movieLookupById, circleStripExtraMovies)
                      : null;
                    const newerMovie = newerRow
                      ? circleStripResolveMovie(newerRow, movieLookupById, circleStripExtraMovies)
                      : null;
                    const focusSeason = focusRow ? circleRowSeason(focusRow) : { seasonNumber: null };
                    const predDetail = focusRow
                      ? circleStripPredictionForDetail(focusRow.show_row ?? focusRow)
                      : null;
                    const distinctRaters = Number(focusRow?.distinct_circle_raters ?? 0);
                    const openFocus = () => {
                      if (focusMovie) openDetail(focusMovie, predDetail);
                    };
                    const goOlder = () => {
                      if (olderRow) {
                        setCircleRecentPhoneIndex(phoneFocusIndex + 1);
                        return;
                      }
                      if (!canLoadEarlier || circleStripLoadingMore) return;
                      void (async () => {
                        await loadCircleStripMore();
                        setCircleRecentPhoneIndex((i) => i + 1);
                      })();
                    };
                    const goNewer = () => {
                      if (phoneFocusIndex > 0) setCircleRecentPhoneIndex(phoneFocusIndex - 1);
                    };
                    const phoneSlideReduced = () =>
                      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
                    const setPhoneSlideX = (x, animate) => {
                      const stage = circleRecentPhoneStageRef.current;
                      if (!stage) return;
                      const motion = animate && !phoneSlideReduced() ? "transform 240ms ease" : "none";
                      stage.querySelectorAll("[data-phone-slide]").forEach((el) => {
                        el.style.transition = motion;
                        el.style.transform = x ? `translateX(${x}px)` : "";
                      });
                    };
                    const commitPhoneSlide = (direction) => {
                      const slide = circleRecentPhoneSlideRef.current;
                      const stage = circleRecentPhoneStageRef.current;
                      if (slide.animating) return;
                      const canMove = direction > 0 ? Boolean(olderRow || canLoadEarlier) : phoneFocusIndex > 0;
                      if (!canMove) {
                        setPhoneSlideX(0, true);
                        slide.dx = 0;
                        return;
                      }
                      const current = stage?.querySelector(".circle-recent-phone__latest");
                      const incoming =
                        direction > 0
                          ? stage?.querySelector(
                              ".circle-recent-phone__peek:not(.circle-recent-phone__peek--newer):not(.circle-recent-phone__peek--spacer)"
                            )
                          : stage?.querySelector(".circle-recent-phone__peek--newer");
                      if (!stage || !current || !incoming) {
                        if (direction > 0) goOlder();
                        else goNewer();
                        return;
                      }
                      slide.animating = true;
                      const dx = slide.dx;
                      const currentBox = current.getBoundingClientRect();
                      const incomingBox = incoming.getBoundingClientRect();
                      const targetX =
                        currentBox.left + currentBox.width / 2 - dx - (incomingBox.left + incomingBox.width / 2 - dx);
                      setPhoneSlideX(targetX, true);
                      window.setTimeout(() => {
                        if (direction > 0) goOlder();
                        else goNewer();
                      }, phoneSlideReduced() ? 0 : 240);
                    };
                    const onPhoneStagePointerDown = (e) => {
                      if (e.pointerType === "mouse" && e.button !== 0) return;
                      const slide = circleRecentPhoneSlideRef.current;
                      if (slide.animating) return;
                      slide.pointerId = e.pointerId;
                      slide.startX = e.clientX;
                      slide.startY = e.clientY;
                      slide.dx = 0;
                      slide.dragging = true;
                      slide.axis = null;
                      slide.suppressClick = false;
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                    };
                    const onPhoneStagePointerMove = (e) => {
                      const slide = circleRecentPhoneSlideRef.current;
                      if (!slide.dragging || slide.pointerId !== e.pointerId || slide.animating) return;
                      const dx = e.clientX - slide.startX;
                      const dy = e.clientY - slide.startY;
                      if (!slide.axis) {
                        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
                        slide.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
                      }
                      if (slide.axis !== "x") return;
                      e.preventDefault();
                      let next = dx;
                      if (dx > 0 && !olderRow && !canLoadEarlier) next = dx * 0.28;
                      if (dx < 0 && phoneFocusIndex === 0) next = dx * 0.28;
                      slide.dx = next;
                      slide.suppressClick = Math.abs(next) > 8;
                      setPhoneSlideX(next, false);
                    };
                    const onPhoneStagePointerUp = (e) => {
                      const slide = circleRecentPhoneSlideRef.current;
                      if (!slide.dragging || (slide.pointerId != null && slide.pointerId !== e.pointerId)) return;
                      slide.dragging = false;
                      slide.pointerId = null;
                      const dx = slide.dx;
                      const dy = e.clientY - slide.startY;
                      if (slide.axis !== "x" || Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) {
                        slide.suppressClick = Math.abs(dx) > 8;
                        slide.dx = 0;
                        setPhoneSlideX(0, true);
                        return;
                      }
                      slide.suppressClick = true;
                      if (dx > 0) commitPhoneSlide(1);
                      else commitPhoneSlide(-1);
                    };
                    const onPhoneStagePointerCancel = (e) => {
                      const slide = circleRecentPhoneSlideRef.current;
                      if (!slide.dragging || (slide.pointerId != null && slide.pointerId !== e.pointerId)) return;
                      slide.dragging = false;
                      slide.pointerId = null;
                      slide.dx = 0;
                      setPhoneSlideX(0, true);
                    };
                    const addBtn =
                      circleDetailData.status === "active" ? (
                        <button
                          key="circle-recent-phone-add"
                          type="button"
                          className="circle-recent-phone__add"
                          onClick={openDiscoverFromCircleForRating}
                          aria-label="Add a title for this circle. Opens Discover."
                        >
                          <span className="circle-add-rate-bubble" aria-hidden="true">+</span>
                        </button>
                      ) : (
                        <div
                          key="circle-recent-phone-add"
                          className="circle-recent-phone__add circle-recent-phone__add--spacer"
                          aria-hidden="true"
                        />
                      );
                    if (!focusRow) {
                      return (
                        <div className="circle-recent-phone">
                          <div className="circle-recent-phone__stage circle-recent-phone__stage--empty">
                            {addBtn}
                          </div>
                        </div>
                      );
                    }
                    const focusSrc = phonePosterSrc(focusRow, focusMovie, "detail");
                    const olderSrc = olderRow ? phonePosterSrc(olderRow, olderMovie, "thumb") : null;
                    const newerSrc = newerRow ? phonePosterSrc(newerRow, newerMovie, "thumb") : null;
                    const atListEnd = phoneFocusIndex === 0;
                    return (
                      <div className="circle-recent-phone">
                        {circleDetailShowNewActivityBar && selectedCircleId && circleDetailData.status === "active" ? (
                          <div className="circle-recent-phone__activity" role="status" aria-live="polite">
                            <span>New activity</span>
                            <button
                              type="button"
                              className="circle-recent-phone__activity-btn"
                              onClick={() => {
                                setCircleRatedRefreshKey((k) => k + 1);
                              }}
                            >
                              Refresh
                            </button>
                          </div>
                        ) : null}
                        <div
                          ref={circleRecentPhoneStageRef}
                          className="circle-recent-phone__stage"
                          onPointerDown={onPhoneStagePointerDown}
                          onPointerMove={onPhoneStagePointerMove}
                          onPointerUp={onPhoneStagePointerUp}
                          onPointerCancel={onPhoneStagePointerCancel}
                        >
                          {olderRow || canLoadEarlier ? (
                            <button
                              type="button"
                              className="circle-recent-phone__peek"
                              data-phone-slide=""
                              onClick={() => {
                                if (circleRecentPhoneSlideRef.current.suppressClick) return;
                                commitPhoneSlide(1);
                              }}
                              disabled={canLoadEarlier && circleStripLoadingMore}
                              aria-label={
                                olderRow
                                  ? `Previous recent title${olderMovie?.title ? `, ${olderMovie.title}` : ""}`
                                  : circleStripLoadingMore
                                    ? "Loading earlier titles"
                                    : "Load earlier titles"
                              }
                            >
                              {olderSrc ? (
                                <img src={olderSrc} alt="" />
                              ) : (
                                <span className="circle-recent-phone__peek-fallback" aria-hidden="true">
                                  {canLoadEarlier ? "←" : "🎬"}
                                </span>
                              )}
                            </button>
                          ) : (
                            <div className="circle-recent-phone__peek circle-recent-phone__peek--spacer" aria-hidden="true" />
                          )}
                          <div
                            className="circle-recent-phone__latest"
                            data-phone-slide=""
                            tabIndex={0}
                            role="button"
                            aria-label={`${focusMovie?.title || "Title"}${
                              focusSeason.seasonNumber != null ? `, Season ${focusSeason.seasonNumber}` : ""
                            }. Open details.`}
                            onClick={() => {
                              if (circleRecentPhoneSlideRef.current.suppressClick) return;
                              openFocus();
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                openFocus();
                              }
                            }}
                          >
                            <StripPosterImage
                              src={focusSrc}
                              title={focusMovie?.title}
                              alt=""
                            />
                            {posterSeasonMark(focusSeason.seasonNumber) ? (
                              <div className="poster-inside-meta">{posterSeasonMark(focusSeason.seasonNumber)}</div>
                            ) : null}
                          </div>
                          {atListEnd ? (
                            addBtn
                          ) : (
                            <button
                              key="circle-recent-phone-newer"
                              type="button"
                              className="circle-recent-phone__peek circle-recent-phone__peek--newer"
                              data-phone-slide=""
                              onClick={() => {
                                if (circleRecentPhoneSlideRef.current.suppressClick) return;
                                commitPhoneSlide(-1);
                              }}
                              aria-label={`Next recent title${newerMovie?.title ? `, ${newerMovie.title}` : ""}`}
                            >
                              {newerSrc ? (
                                <img src={newerSrc} alt="" />
                              ) : (
                                <span className="circle-recent-phone__peek-fallback" aria-hidden="true">
                                  🎬
                                </span>
                              )}
                            </button>
                          )}
                        </div>
                        <div className="circle-recent-phone__meta">
                          <CircleScoreFoot
                            variant="strip"
                            rated={distinctRaters}
                            members={mc}
                            reviewCount={circleCardReviewCount(circleReviewCounts, focusRow)}
                            onWhoRated={() =>
                              openWhoPublishedForCircleRow(focusRow, focusMovie?.title, focusMovie?.poster)
                            }
                            onOpenReviews={() => openCircleReviewsForRow(focusRow, focusMovie?.title)}
                          >
                            <CircleStripRingCineBelowTitle
                              groupRating={focusRow.group_rating}
                              attachedFoot={Boolean(formatCircleRaterOutOf(distinctRaters, mc))}
                              onWhoPublished={() =>
                                openWhoPublishedForCircleRow(focusRow, focusMovie?.title, focusMovie?.poster)
                              }
                            />
                          </CircleScoreFoot>
                        </div>
                      </div>
                    );
                  };
                  const renderCircleAllTopListRow = (row) => {
                    const movie = circleStripResolveMovie(row, movieLookupById, circleStripExtraMovies);
                    const rowKey = circleRowKey(row);
                    const predDetail = circleStripPredictionForDetail(row.show_row ?? row);
                    const { seasonNumber, season } = circleRowSeason(row);
                    if (!movie || movie.posterOnly) {
                      const pendingPoster = movie?.poster ? posterSrcThumb(movie.poster) : null;
                      return (
                        <div key={rowKey} className="circle-rated-list-row circle-rated-list-row--pending">
                          <div className="wl-list-thumb">
                            {pendingPoster ? (
                              <img src={pendingPoster} alt="" loading="lazy" decoding="async" />
                            ) : (
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  height: "100%",
                                  fontSize: 22,
                                }}
                              >
                                🎬
                              </div>
                            )}
                          </div>
                          <div className="wl-list-text">
                            <div className="wl-list-title">Loading…</div>
                            <div className="circle-rated-list-ratings circle-rated-list-ratings--empty">—</div>
                          </div>
                        </div>
                      );
                    }
                    const year =
                      seasonNumber != null && season?.airYear
                        ? season.airYear
                        : formatCircleListYear(movie, tvStripMetaByTmdbId);
                    const titleLineFull = seasonNumber != null
                      ? `${movie.title} · ${year} · S${seasonNumber}`
                      : `${movie.title} · ${year}`;
                    const listPosterSrc =
                      seasonNumber != null
                        ? seasonRowPosterSrc(season, movie.poster)
                        : movie.poster
                          ? posterSrcThumb(movie.poster)
                          : null;
                    return (
                      <div
                        key={rowKey}
                        role="group"
                        tabIndex={0}
                        className="circle-rated-list-row"
                        aria-label={`${movie?.title || "Title"}${
                          seasonNumber != null ? `, Season ${seasonNumber}` : ""
                        }. Open details, or use the circle score row to see who rated in this group.`}
                        onClick={(e) => {
                          if (e.target?.closest?.(".circle-who-published-hit")) return;
                          if (e.target?.closest?.(".circle-score-foot")) return;
                          openDetail(movie, predDetail);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            if (e.target !== e.currentTarget) return;
                            openDetail(movie, predDetail);
                          }
                        }}
                      >
                        <div className="wl-list-thumb">
                          {listPosterSrc ? (
                            <img src={listPosterSrc} alt="" loading="lazy" decoding="async" />
                          ) : (
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                height: "100%",
                                fontSize: 22,
                              }}
                            >
                              🎬
                            </div>
                          )}
                        </div>
                        <div className="wl-list-text">
                          <div className="wl-list-title circle-list-all-top__title" title={titleLineFull}>
                            {movie.title}
                          </div>
                          <div className="circle-list-all-top__type-year" aria-label="Year">
                            {seasonNumber != null ? `${year} · S${seasonNumber}` : year}
                          </div>
                          <CircleAllTopRatingsLine
                            row={row}
                            onWhoPublished={() => openWhoPublishedForCircleRow(row, movie?.title, movie?.poster)}
                          />
                          <CircleScoreFoot
                            variant="list"
                            rated={Number(row.distinct_circle_raters ?? 0)}
                            members={mc}
                            reviewCount={circleCardReviewCount(circleReviewCounts, row)}
                            onWhoRated={() => openWhoPublishedForCircleRow(row, movie?.title, movie?.poster)}
                            onOpenReviews={() => openCircleReviewsForRow(row, movie?.title)}
                          />
                        </div>
                      </div>
                    );
                  };
                  const showLoadMore =
                    circleStripPayload
                    && !circleStripPayload.gated
                    && circleStripPayload.has_more
                    && titles.length < CIRCLE_STRIP_MAX;
                  const showSearchHint =
                    circleStripPayload
                    && !circleStripPayload.gated
                    && (circleStripPayload.total_eligible ?? 0) > CIRCLE_STRIP_MAX
                    && titles.length >= CIRCLE_STRIP_MAX
                    && !circleStripPayload.has_more;
                  const allTitles = Array.isArray(circleGridAllPayload?.titles) ? circleGridAllPayload.titles : [];
                  const topTitles = Array.isArray(circleGridTopPayload?.titles) ? circleGridTopPayload.titles : [];
                  const showAllMore =
                    circleGridAllPayload
                    && !circleGridAllPayload.gated
                    && circleGridAllPayload.has_more;
                  const showTopMore =
                    circleGridTopPayload
                    && !circleGridTopPayload.gated
                    && circleGridTopPayload.has_more
                    && topTitles.length < CIRCLE_TOP_MAX;
                  const gridSkel = (
                    <div className="circle-rated-list circle-rated-list--skel" aria-hidden="true">
                      {[1, 2, 3, 4, 5, 6].map((i) => (
                        <div key={i} className="circle-rated-list-skel-row">
                          <div className="circle-rated-list-skel-thumb" />
                          <div className="circle-rated-list-skel-lines">
                            <div className="circle-rated-list-skel-line circle-rated-list-skel-line--title" />
                            <div className="circle-rated-list-skel-line circle-rated-list-skel-line--ty" />
                            <div className="circle-rated-list-skel-line circle-rated-list-skel-line--meta" />
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                  const emptyRated = (
                    <div className="empty-box circle-detail-strip-empty">
                      <div className="empty-text">Nothing published in this circle yet.</div>
                      <div className="empty-sub">When members rate and choose to share here, those picks appear in these views.</div>
                    </div>
                  );
                  const recentStripActiveEmptyCopy =
                    titles.length === 0 && circleDetailData.status === "active" ? (
                      <div className="empty-box circle-detail-strip-empty circle-detail-recent-empty-copy">
                        <div className="empty-text">Nothing published here yet.</div>
                        <div className="empty-sub">Rate a title, then use Publish to circles to show it here (there&apos;s no backfill).</div>
                      </div>
                    ) : null;
                  const newActivityOnOtherTab =
                    circleDetailShowNewActivityBar && selectedCircleId
                    && (circleRatingsView === "all" || circleRatingsView === "top") ? (
                      <div className="circle-new-activity-bar--other-tab" role="status" aria-live="polite">
                        <span className="circle-new-activity-bar--other-tab__text">New activity</span>
                        <button
                          type="button"
                          className="circle-new-activity-bar--other-tab__btn"
                          onClick={() => {
                            setCircleRatedRefreshKey((k) => k + 1);
                          }}
                        >
                          Refresh
                        </button>
                      </div>
                    ) : null;
                  return (
                    <>
                      <div className="circle-detail-strip-wrap">
                        <div className="section circle-detail-strip-section">
                          {ratingsTabs}
                          {newActivityOnOtherTab}
                          {circleRatingsView === "recent" && circleStripError ? (
                            <div className="circles-error-banner" role="alert">{circleStripError}</div>
                          ) : null}
                          {circleRatingsView === "all" && circleGridAllError ? (
                            <div className="circles-error-banner" role="alert">{circleGridAllError}</div>
                          ) : null}
                          {circleRatingsView === "top" && circleGridTopError ? (
                            <div className="circles-error-banner" role="alert">{circleGridTopError}</div>
                          ) : null}
                          {circleRatingsView === "recent" && circleStripLoading && !circleStripPayload ? (
                            <SkeletonStrip count={6} />
                          ) : null}
                          {circleRatingsView === "all" && circleGridAllLoading && circleGridAllPayload == null ? gridSkel : null}
                          {circleRatingsView === "top" && circleGridTopLoading && circleGridTopPayload == null ? gridSkel : null}
                          {circleRatingsView === "recent" && circleStripPayload && !circleStripLoading ? (
                            titles.length === 0 && circleDetailData.status !== "active" ? (
                              emptyRated
                            ) : (
                              <>
                                {recentStripActiveEmptyCopy}
                                {renderPhoneRecent()}
                                <div className="circle-detail-recent-strip-outer">
                                  {circleRecentLeftScrollHint ? (
                                    <div
                                      className="circle-recent-scroll-hint"
                                      aria-hidden="true"
                                      title="Scroll for earlier titles"
                                    >
                                      <span className="circle-recent-scroll-hint__bubble" aria-hidden>←</span>
                                    </div>
                                  ) : null}
                                  <div
                                    ref={circleRecentStripRef}
                                    className={`strip strip--circle-recent${
                                      titles.length === 0
                                        ? " strip--circle-recent--solo-cta"
                                        : ""
                                    }`}
                                  >
                                  {showLoadMore && (
                                    <button
                                      type="button"
                                      className="strip-card strip-card--circle-more"
                                      onClick={() => void loadCircleStripMore()}
                                      disabled={circleStripLoadingMore}
                                      aria-label={
                                        circleStripLoadingMore ? "Loading earlier titles" : "Load earlier titles"
                                      }
                                    >
                                      <div className="strip-poster circle-strip-more-poster">
                                        {circleStripLoadingMore ? (
                                          <span className="circle-strip-more-spinner">Loading…</span>
                                        ) : (
                                          <span className="circle-strip-more-arrow" aria-hidden>←</span>
                                        )}
                                      </div>
                                      <div className="strip-title">Earlier</div>
                                    </button>
                                  )}
                                  {stripTitlesOrdered.map((row, i) =>
                                    renderStripRow(row, i === stripTitlesOrdered.length - 1)
                                  )}
                                  {circleDetailShowNewActivityBar && selectedCircleId && circleDetailData.status === "active" ? (
                                    <div className="strip-card strip-card--circle-new-activity" role="status" aria-live="polite">
                                      <div className="strip-poster strip-poster--circle-new-activity">
                                        <span className="circle-new-activity-strip__label">New</span>
                                        <button
                                          type="button"
                                          className="circle-new-activity-strip__btn"
                                          onClick={() => {
                                            setCircleRatedRefreshKey((k) => k + 1);
                                          }}
                                        >
                                          Refresh
                                        </button>
                                      </div>
                                      <div className="strip-title strip-title--circle-new-activity">Activity</div>
                                    </div>
                                  ) : null}
                                  {circleDetailData.status === "active" && (
                                    <button
                                      type="button"
                                      className="strip-card strip-card--circle-add-rate"
                                      ref={circleRecentAddCtaRef}
                                      onClick={openDiscoverFromCircleForRating}
                                      aria-label="Add a title for this circle. Opens Discover."
                                    >
                                      <div className="strip-poster strip-poster--circle-add-rate-slot" aria-hidden="true">
                                        <span className="circle-add-rate-bubble">+</span>
                                      </div>
                                    </button>
                                  )}
                                </div>
                                </div>
                              </>
                            )
                          ) : null}
                          {circleRatingsView === "all" && circleGridAllPayload && !circleGridAllLoading ? (
                            allTitles.length === 0 ? (
                              emptyRated
                            ) : (
                              <>
                                <div className="circle-rated-list">{allTitles.map(renderCircleAllTopListRow)}</div>
                                {showAllMore ? (
                                  <button
                                    type="button"
                                    className="circle-rated-grid-more"
                                    onClick={() => void loadCircleGridAllMore()}
                                    disabled={circleGridAllLoadingMore}
                                  >
                                    {circleGridAllLoadingMore ? "Loading…" : "More"}
                                  </button>
                                ) : null}
                              </>
                            )
                          ) : null}
                          {circleRatingsView === "top" && circleGridTopPayload && !circleGridTopLoading ? (
                            topTitles.length === 0 ? (
                              emptyRated
                            ) : (
                              <>
                                <div className="circle-rated-list">{topTitles.map(renderCircleAllTopListRow)}</div>
                                {showTopMore ? (
                                  <button
                                    type="button"
                                    className="circle-rated-grid-more"
                                    onClick={() => void loadCircleGridTopMore()}
                                    disabled={circleGridTopLoadingMore}
                                  >
                                    {circleGridTopLoadingMore ? "Loading…" : "More"}
                                  </button>
                                ) : null}
                              </>
                            )
                          ) : null}
                        </div>
                      </div>
                      {showSearchHint && circleRatingsView === "recent" ? (
                        <div className="circle-strip-cap-hint">
                          Showing {CIRCLE_STRIP_MAX} recent titles in this circle. For anything else, search by title in Discover.
                          <div>
                            <button type="button" onClick={openDiscoverFromCircleForRating}>
                              Open Discover
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </>
                  );
                })()}
              </div>
            )}
          </div>
          <BottomNav {...navProps} />
        </div>
      )}

      {/* Circle info — centered modal over circle detail (not bottom sheet) */}
      {showCircleInfoSheet && circleDetailData && (
        <div className="circles-modal-root" role="dialog" aria-modal="true" aria-label="Circle info">
          <button
            type="button"
            className="circles-modal-backdrop"
            aria-label="Close"
            onClick={() => setShowCircleInfoSheet(false)}
          />
          <div className="circles-modal-panel circles-modal-panel--circle-info">
            <button
              type="button"
              className="circles-modal-close circles-modal-close--circle-info"
              aria-label="Close"
              onClick={() => setShowCircleInfoSheet(false)}
            >
              ×
            </button>
            <div className="circles-modal-head-centered">
              <h2 className="circles-modal-title circles-modal-title--circle-info">Circle info</h2>
              <div className="circles-modal-sub circles-modal-sub--circle-info-name">{circleDetailData.name}</div>
            </div>
            <div className="circle-info-roster">
            <div className="circle-info-member-list">
              {[...(circleDetailData.members || [])]
                .sort((a, b) => {
                  const rank = (r) => (r === "admin" ? 0 : 1);
                  const dr = rank(a.role) - rank(b.role);
                  if (dr !== 0) return dr;
                  const na = (circleInfoNamesById[a.user_id] || "").trim() || String(a.user_id);
                  const nb = (circleInfoNamesById[b.user_id] || "").trim() || String(b.user_id);
                  return na.localeCompare(nb);
                })
                .map((m) => {
                  const isYou = user?.id === m.user_id;
                  const rawName = (circleInfoNamesById[m.user_id] || "").trim();
                  const label = isYou
                    ? "You"
                    : rawName || `…${String(m.user_id).slice(0, 8)}`;
                  const isAdminMember = m.role === "admin";
                  const roleLabel = isAdminMember ? "Host" : "Member";
                  return (
                    <div className="circle-info-member-row" key={m.id || `${m.user_id}`}>
                      <span className="circle-info-member-name">{label}</span>
                      <span
                        className={`circle-info-member-badge${
                          isAdminMember ? " circle-info-member-badge--with-star" : ""
                        }`}
                      >
                        <span className="circle-info-member-badge-text">{roleLabel}</span>
                        {isAdminMember ? (
                          <span
                            className="circle-info-member-star"
                            aria-label="Host"
                            title="Host"
                          >
                            ★
                          </span>
                        ) : null}
                      </span>
                    </div>
                  );
                })}
            </div>
            {isCircleModerator(circleDetailData, user?.id) &&
              circleDetailData.status === "active" &&
              (circleInfoPendingInvitesLoading || circleInfoPendingInvites.length > 0) && (
                <div className="circle-info-pending-invites" aria-label="Pending invites">
                  <div className="circle-info-pending-invites-heading">Invites pending</div>
                  {circleInfoPendingInvitesLoading ? (
                    <div className="circle-info-pending-invites-loading">Loading…</div>
                  ) : (
                    <div className="circle-info-pending-invites-list">
                      {circleInfoPendingInvites.map((row) => (
                        <div
                          className="circle-info-pending-invite-row"
                          key={row.inviteId || row.invitedUserId}
                        >
                          <span className="circle-info-pending-invite-name">{row.displayLabel}</span>
                          <span className="circle-info-pending-invite-status">Pending</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="circle-info-actions">
            {isCircleModerator(circleDetailData, user?.id) && circleDetailData.status === "active" && (
              <div className="circle-info-invite-block">
                <button
                  type="button"
                  className="circle-invite-btn circle-invite-btn--modal circle-invite-btn--primary-fill"
                  onClick={openInviteSheet}
                  disabled={circleDetailData.memberCount >= CIRCLE_MEMBER_CAP}
                >
                  + Invite more
                </button>
                {circleDetailData.memberCount >= CIRCLE_MEMBER_CAP && (
                  <p className="circle-info-invite-cap">This circle is full ({CIRCLE_MEMBER_CAP}/{CIRCLE_MEMBER_CAP}).</p>
                )}
                <div className="circle-info-actions-divider" aria-hidden="true" />
                <button
                  type="button"
                  className="circle-invite-btn circle-invite-btn--modal"
                  onClick={() => openEditCircleSheet(circleDetailData, { closeInfo: true })}
                >
                  Edit name & description
                </button>
              </div>
            )}
            <button
              type="button"
              className="circle-leave-btn circle-info-modal-leave"
              onClick={openLeaveFromCircleInfo}
              disabled={leaveCircleBusy}
            >
              Leave circle
            </button>
            </div>
          </div>
        </div>
      )}

      {whoPublishedModal ? (
        <div
          className="circles-modal-root"
          role="dialog"
          aria-modal="true"
          aria-labelledby={whoPublishedModal.displayTitle ? "who-published-film-title" : undefined}
          aria-label={whoPublishedModal.displayTitle ? undefined : "Rated by in this circle"}
        >
          <button
            type="button"
            className="circles-modal-backdrop"
            aria-label="Close"
            onClick={() => { setWhoPublishedModal(null); setReviewNote(null); }}
          />
          <div className="circles-modal-panel who-published-modal-panel">
            <div className="who-published-modal-header">
              <button
                type="button"
                className="circles-modal-close who-published-modal-close"
                aria-label="Close"
                onClick={() => { setWhoPublishedModal(null); setReviewNote(null); }}
              >
                ×
              </button>
              {whoPublishedModal.displayTitle ? (
                <h2 className="who-published-modal-film-title" id="who-published-film-title">
                  {whoPublishedModal.displayTitle}
                </h2>
              ) : null}
              <p className="who-published-modal-byline">Rated by</p>
            </div>
            {whoPublishedModal.status === "loading" ? (
              <div className="who-published-modal-body who-published-modal-body--loading">Loading…</div>
            ) : whoPublishedModal.status === "err" ? (
              <div className="who-published-modal-body who-published-modal-error" role="alert">
                {whoPublishedModal.message}
              </div>
            ) : (whoPublishedModal.rows || []).length === 0 ? (
              <p className="who-published-modal-empty">No one in this group has a published rating for this title yet.</p>
            ) : (
              <ul className="who-published-modal-list" aria-label="Member scores in this circle">
                {(whoPublishedModal.rows || []).map((r) => {
                  const isYou = r.user_id && user?.id && r.user_id === user.id;
                  const name = isYou
                    ? "You"
                    : (r.member_name || "").trim() || "Member";
                  const sn = r.season_number != null ? Number(r.season_number) : null;
                  const rowKey = `${r.user_id}-${sn ?? "show"}`;
                  const titleNamesSeason = sn != null
                    && String(whoPublishedModal.displayTitle || "").includes(`Season ${sn}`);
                  const label = sn != null && !titleNamesSeason ? `${name} · S${sn}` : name;
                  return (
                    <li key={rowKey} className="who-published-modal-row">
                      <span className="who-published-modal-name">{label}</span>
                      <span className="who-published-modal-score">
                        <ReviewNoteButton name={label} body={r.review_body} onOpen={setReviewNote} />
                        {formatScore(Number(r.score))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <button
              type="button"
              className="circle-invite-btn circle-invite-btn--modal who-published-modal-close-cta"
              onClick={() => { setWhoPublishedModal(null); setReviewNote(null); }}
            >
              Close
            </button>
          </div>
        </div>
      ) : null}

      {titleCirclesWindowOpen && selectedMovie?.movie && titleCircleShares?.movieId === selectedMovie.movie.id ? (
        <div
          className="circles-modal-root"
          role="dialog"
          aria-modal="true"
          aria-labelledby="in-your-circles-film-title"
        >
          <button
            type="button"
            className="circles-modal-backdrop"
            aria-label="Close"
            onClick={() => { setTitleCirclesWindowOpen(false); setReviewNote(null); }}
          />
          <div className="circles-modal-panel who-published-modal-panel in-your-circles-modal-panel">
            <div className="who-published-modal-header">
              <button
                type="button"
                className="circles-modal-close who-published-modal-close"
                aria-label="Close"
                onClick={() => { setTitleCirclesWindowOpen(false); setReviewNote(null); }}
              >
                ×
              </button>
              <h2 className="who-published-modal-film-title" id="in-your-circles-film-title">
                {selectedMovie.movie.title}
              </h2>
              <p className="who-published-modal-byline">
                {titleCircleShareHeading(
                  titleCircleShareOthersCount(titleCircleShares.lines, user?.id),
                  titleCircleShares.circleCount,
                )}
              </p>
            </div>
            <ul className="who-published-modal-list in-your-circles-modal-list" aria-label="Published scores in your circles">
              {(titleCircleShares.lines || []).filter((r) => !(user?.id && r.user_id === user.id)).map((r) => {
                const sn = r.season_number != null ? Number(r.season_number) : null;
                const person = (r.member_name || "").trim() || "Member";
                const name = sn != null ? `${person} · S${sn}` : person;
                const showCircle = titleCircleShares.circleCount > 1 && (r.circleNames || []).length > 0;
                const circleBit = showCircle ? r.circleNames.join(" · ") : "";
                const rowKey = `${r.user_id}-${sn ?? "show"}`;
                return (
                  <li key={rowKey} className="who-published-modal-row">
                    <span className="in-your-circles-name">
                      <span className="who-published-modal-name">{name}</span>
                      {circleBit ? <span className="in-your-circles-circle">{circleBit}</span> : null}
                    </span>
                    <span className="who-published-modal-score">
                      <ReviewNoteButton name={name} body={r.review_body} onOpen={setReviewNote} />
                      {formatScore(Number(r.score))}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}

      {circleReviewsModal ? (
        <div className="circles-modal-root" role="dialog" aria-modal="true" aria-label="Reviews">
          <button
            type="button"
            className="circles-modal-backdrop"
            aria-label="Close"
            onClick={() => setCircleReviewsModal(null)}
          />
          <div className="circles-modal-panel who-published-modal-panel">
            <div className="who-published-modal-header">
              <button
                type="button"
                className="circles-modal-close who-published-modal-close"
                aria-label="Close"
                onClick={() => setCircleReviewsModal(null)}
              >
                ×
              </button>
              {circleReviewsModal.displayTitle ? (
                <h2 className="who-published-modal-film-title">{circleReviewsModal.displayTitle}</h2>
              ) : null}
              <p className="who-published-modal-byline">Reviews</p>
            </div>
            {circleReviewsModal.status === "loading" ? (
              <div className="who-published-modal-body who-published-modal-body--loading">Loading…</div>
            ) : circleReviewsModal.status === "err" ? (
              <div className="who-published-modal-body who-published-modal-error" role="alert">
                {circleReviewsModal.message}
              </div>
            ) : (circleReviewsModal.reviews || []).length === 0 ? (
              <p className="who-published-modal-empty">No review to show.</p>
            ) : (
              (() => {
                const reviews = circleReviewsModal.reviews;
                const index = Math.min(circleReviewsModal.index || 0, reviews.length - 1);
                const review = reviews[index];
                const isYou = review.user_id && user?.id && review.user_id === user.id;
                const person = isYou ? "You" : ((review.member_name || "").trim() || "Member");
                const sn = review.season_number == null ? null : Number(review.season_number);
                const showSeason = sn != null && (circleReviewsModal.seasonFilter == null);
                const name = showSeason ? `${person} · S${sn}` : person;
                return (
                  <div className="circle-review-reader">
                    <div className="circle-review-pager">
                      <button
                        type="button"
                        aria-label="Previous review"
                        disabled={index <= 0}
                        onClick={() => setCircleReviewsModal((prev) => prev ? { ...prev, index: index - 1 } : prev)}
                      >
                        &lt;
                      </button>
                      <span>{index + 1} of {reviews.length}</span>
                      <button
                        type="button"
                        aria-label="Next review"
                        disabled={index >= reviews.length - 1}
                        onClick={() => setCircleReviewsModal((prev) => prev ? { ...prev, index: index + 1 } : prev)}
                      >
                        &gt;
                      </button>
                    </div>
                    <div className="circle-review-reader__name">{name}</div>
                    <p className="circle-review-reader__body">{review.body}</p>
                  </div>
                );
              })()
            )}
            <button
              type="button"
              className="circle-invite-btn circle-invite-btn--modal who-published-modal-close-cta"
              onClick={() => setCircleReviewsModal(null)}
            >
              Close
            </button>
          </div>
        </div>
      ) : null}

      {reviewNote ? (
        <div className="review-note-pop" role="dialog" aria-modal="true" aria-label={`Review by ${reviewNote.name}`}>
          <button type="button" className="review-note-pop__backdrop" aria-label="Close review" onClick={() => setReviewNote(null)} />
          <div className="review-note-pop__card">
            <button type="button" className="review-note-pop__close" aria-label="Close review" onClick={() => setReviewNote(null)}>×</button>
            <div className="review-note-pop__name">{reviewNote.name}</div>
            <p className="review-note-pop__body">{reviewNote.body}</p>
          </div>
        </div>
      ) : null}

      {/* Create Circle bottom sheet */}
      {showCreateCircleSheet && (
        <div className="circles-sheet-root" role="dialog" aria-modal="true" aria-label="Create a circle">
          <button
            type="button"
            className="circles-sheet-backdrop"
            aria-label="Close"
            onClick={closeCreateCircleSheet}
          />
          <div className="circles-sheet">
            <div className="circles-sheet-handle" aria-hidden="true" />
            <div className="circles-sheet-title">New circle</div>
            <div className="circles-sheet-sub">Private by default. You can invite up to {CIRCLE_MEMBER_CAP} members.</div>

            <div className="circles-field">
              <label className="circles-field-label">
                Name <span className="circles-field-required">*</span>
              </label>
              <input
                className="circles-input"
                type="text"
                maxLength={CIRCLE_NAME_MAX}
                placeholder="e.g. Friday movie night"
                value={createCircleName}
                onChange={(e) => setCreateCircleName(e.target.value)}
                disabled={createCircleSubmitting}
                autoFocus
              />
              <div className="circles-field-count">
                {createCircleName.length}/{CIRCLE_NAME_MAX}
              </div>
            </div>

            <div className="circles-field">
              <label className="circles-field-label">Description</label>
              <textarea
                className="circles-textarea"
                maxLength={CIRCLE_DESCRIPTION_MAX}
                placeholder="What's this circle about? (optional)"
                value={createCircleDescription}
                onChange={(e) => setCreateCircleDescription(e.target.value)}
                disabled={createCircleSubmitting}
                rows={2}
              />
              <div className="circles-field-count">
                {createCircleDescription.length}/{CIRCLE_DESCRIPTION_MAX}
              </div>
            </div>

            <div className="circles-field">
              <label className="circles-field-label">Vibe</label>
              <select
                className="circles-input"
                value={createCircleVibe}
                onChange={(e) => setCreateCircleVibe(e.target.value)}
                disabled={createCircleSubmitting}
              >
                {VIBES.map((v) => (
                  <option key={v.id} value={v.id}>{v.id}</option>
                ))}
              </select>
            </div>

            {createCircleError && <div className="circles-error-banner">{createCircleError}</div>}

            <div className="circles-sheet-actions">
              <button
                type="button"
                className="circles-btn-ghost"
                onClick={closeCreateCircleSheet}
                disabled={createCircleSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="circles-btn-primary"
                onClick={submitCreateCircle}
                disabled={createCircleSubmitting || !createCircleName.trim()}
              >
                {createCircleSubmitting ? "Creating…" : "Create circle"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditCircleSheet && (
        <div className="circles-sheet-root" role="dialog" aria-modal="true" aria-label="Edit circle">
          <button
            type="button"
            className="circles-sheet-backdrop"
            aria-label="Close"
            onClick={closeEditCircleSheet}
          />
          <div className="circles-sheet">
            <div className="circles-sheet-handle" aria-hidden="true" />
            <div className="circles-sheet-title">Edit circle</div>
            <div className="circles-sheet-sub">Name, description, and vibe. Other members will see the updates.</div>

            <div className="circles-field">
              <label className="circles-field-label">
                Name <span className="circles-field-required">*</span>
              </label>
              <input
                className="circles-input"
                type="text"
                maxLength={CIRCLE_NAME_MAX}
                placeholder="e.g. Friday movie night"
                value={editCircleName}
                onChange={(e) => setEditCircleName(e.target.value)}
                disabled={editCircleSubmitting}
                autoFocus
              />
              <div className="circles-field-count">
                {editCircleName.length}/{CIRCLE_NAME_MAX}
              </div>
            </div>

            <div className="circles-field">
              <label className="circles-field-label">Description</label>
              <textarea
                className="circles-textarea"
                maxLength={CIRCLE_DESCRIPTION_MAX}
                placeholder="What's this circle about? (optional)"
                value={editCircleDescription}
                onChange={(e) => setEditCircleDescription(e.target.value)}
                disabled={editCircleSubmitting}
                rows={2}
              />
              <div className="circles-field-count">
                {editCircleDescription.length}/{CIRCLE_DESCRIPTION_MAX}
              </div>
            </div>

            <div className="circles-field">
              <label className="circles-field-label">Vibe</label>
              <select
                className="circles-input"
                value={editCircleVibe}
                onChange={(e) => setEditCircleVibe(e.target.value)}
                disabled={editCircleSubmitting}
              >
                {VIBES.map((v) => (
                  <option key={v.id} value={v.id}>{v.id}</option>
                ))}
              </select>
            </div>

            {editCircleError && <div className="circles-error-banner">{editCircleError}</div>}

            <div className="circles-sheet-actions">
              <button
                type="button"
                className="circles-btn-ghost"
                onClick={closeEditCircleSheet}
                disabled={editCircleSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="circles-btn-primary"
                onClick={() => void submitEditCircle()}
                disabled={editCircleSubmitting || !editCircleName.trim()}
              >
                {editCircleSubmitting ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Phase B: invite-by-email composer sheet (host = admin, circle-detail). */}
      {showInviteSheet && circleDetailData && (
        <div className="circles-sheet-root" role="dialog" aria-modal="true" aria-label="Invite others">
          <button
            type="button"
            className="circles-sheet-backdrop"
            aria-label="Close"
            onClick={closeInviteSheet}
          />
          <div className="circles-sheet">
            <div className="circles-sheet-handle" aria-hidden="true" />
            <div className="circles-sheet-title circles-invite-title">Invite others</div>
            <div className="circles-sheet-sub circles-invite-note">
              Share a Link to your friends to join this circle. They need to open the link, sign in, and tap Join. This link expires in 7 days.
            </div>
            {inviteLinkBusy && <div className="circles-sheet-sub">Getting your link…</div>}
            {inviteSheetError && <div className="circles-error-banner">{inviteSheetError}</div>}
            <div className="circles-invite-pills">
              <button
                type="button"
                className="circles-invite-pill circles-invite-pill--on"
                onClick={() => void submitShareInviteLink()}
                disabled={inviteLinkBusy || !inviteShareUrl}
              >
                Click here to Share link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Phase B: transient toast for invite-send / invite-accept feedback. */}
      {inviteToast && (
        <div
          className={`circles-toast circles-toast--${inviteToast.tone}`}
          role="status"
          aria-live="polite"
        >
          {inviteToast.text}
        </div>
      )}

      {/* Leave circle confirmation */}
      {leaveConfirmCircle && (
        <div className="circles-sheet-root" role="dialog" aria-modal="true" aria-label="Leave circle">
          <button
            type="button"
            className="circles-sheet-backdrop"
            aria-label="Cancel"
            onClick={cancelLeaveCircle}
          />
          <div className="circles-confirm">
            <div className="circles-confirm-title">Leave this circle?</div>
            <div className="circles-confirm-text">
              {(leaveConfirmCircle.memberCount ?? 0) > 1
                ? "You'll leave this circle. Picks you published only in this group are removed here. Your ratings on your account stay the same. Hosts stay; up to three longest-joined members can manage invites and circle details."
                : "You're the only member. Leaving deletes this circle for everyone — pending invites and shared picks for the group go away."}
            </div>
            {leaveCircleError && <div className="circles-error-banner">{leaveCircleError}</div>}
            <div className="circles-sheet-actions">
              <button
                type="button"
                className="circles-btn-ghost"
                onClick={cancelLeaveCircle}
                disabled={leaveCircleBusy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="circles-btn-danger"
                onClick={confirmLeaveCircle}
                disabled={leaveCircleBusy}
              >
                {leaveCircleBusy ? "Leaving…" : "Leave circle"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteAccountSheet && (
        <div
          className="circles-sheet-root"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-sheet-title"
        >
          <button
            type="button"
            className="circles-sheet-backdrop"
            aria-label="Cancel"
            onClick={closeDeleteAccountSheet}
          />
          <div className="circles-confirm delete-account-sheet">
            <div className="circles-confirm-title" id="delete-account-sheet-title">
              Delete your account?
            </div>
            <div className="circles-confirm-text">
              This cannot be undone.
            </div>
            <ul className="delete-account-bullets">
              <li>Circles with only you are deleted.</li>
              <li>Circles with other members stay. Hosting moves to the next host.</li>
              <li>Your ratings and watchlist are permanently deleted. They will no longer show in circles or be used for recommendations.</li>
            </ul>
            <p className="delete-account-legal-note">
              We may keep limited records if required for fraud prevention, investigations, or the law.
            </p>
            <label className="delete-account-confirm-label" htmlFor="delete-account-confirm-input">
              Type {DELETE_CONFIRM_WORD} to confirm
            </label>
            <input
              id="delete-account-confirm-input"
              type="text"
              className="auth-input"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={deleteAccountConfirmText}
              onChange={(e) => setDeleteAccountConfirmText(e.target.value)}
              disabled={deleteAccountBusy}
              aria-label={`Type ${DELETE_CONFIRM_WORD} to confirm`}
            />
            {deleteAccountError ? (
              <div className="auth-error delete-account-sheet-error">{deleteAccountError}</div>
            ) : null}
            <div className="circles-sheet-actions">
              <button
                type="button"
                className="circles-btn-ghost"
                onClick={closeDeleteAccountSheet}
                disabled={deleteAccountBusy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="circles-btn-danger"
                onClick={() => {
                  void confirmDeleteAccount();
                }}
                disabled={deleteAccountBusy || !isDeleteAccountConfirm(deleteAccountConfirmText)}
              >
                {deleteAccountBusy ? "Deleting…" : "Delete account"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Zero active circles — Circles tab modal (2-day cooldown; deferred past post-onboarding help). */}
      {zeroCirclesHomeNudgeModalOpen ? (
        <div className="circles-modal-root" role="dialog" aria-modal="true" aria-label="Circles and your picks">
          <button
            type="button"
            className="circles-modal-backdrop"
            aria-label="Close"
            onClick={dismissZeroCirclesHomeNudgeModal}
          />
          <div className="circles-modal-panel">
            <div className="circles-modal-header">
              <h2 className="circles-modal-title">Circles tune your picks</h2>
              <button
                type="button"
                className="circles-modal-close"
                aria-label="Close"
                onClick={dismissZeroCirclesHomeNudgeModal}
              >
                ×
              </button>
            </div>
            <p className="circles-modal-sub">
              You&apos;re not in a circle yet. Private circles let Cinemastro see who you watch with and tune
              recommendations — without flooding your profile.
            </p>
            <div className="circles-sheet-actions">
              <button type="button" className="circles-btn-ghost" onClick={dismissZeroCirclesHomeNudgeModal}>
                Maybe later
              </button>
              <button
                type="button"
                className="circles-btn-primary"
                onClick={openCreateCircleFromZeroCirclesHomeNudgeModal}
                disabled={atCircleCap || !user}
              >
                Create circle
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* No active circles — nudge after first-time rating from title detail (capped). */}
      {noCirclesAfterDetailRatingModal ? (
        <div className="circles-modal-root" role="dialog" aria-modal="true" aria-label="Create a circle">
          <button
            type="button"
            className="circles-modal-backdrop"
            aria-label="Close"
            onClick={cancelNoCirclesAfterDetailRatingModal}
          />
          <div className="circles-modal-panel">
            <div className="circles-modal-header">
              <h2 className="circles-modal-title">Circles</h2>
              <button
                type="button"
                className="circles-modal-close"
                aria-label="Close"
                onClick={cancelNoCirclesAfterDetailRatingModal}
              >
                ×
              </button>
            </div>
            <p className="circles-modal-sub">
              You&apos;re not in any circle yet. Create a circle and invite friends to join so you can share picks and
              collaborate.
            </p>
            <div className="circles-sheet-actions">
              <button type="button" className="circles-btn-ghost" onClick={cancelNoCirclesAfterDetailRatingModal}>
                Cancel
              </button>
              <button
                type="button"
                className="circles-btn-primary"
                onClick={openCreateCircleFromNoCirclesAfterDetailRatingModal}
                disabled={atCircleCap || !user}
              >
                Create circle
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Publish rating to circles (first-time rate or manage) */}
      {publishRatingModal && (
        <div className="circles-modal-root" role="dialog" aria-modal="true" aria-label="Publish to circles">
          <button
            type="button"
            className="circles-modal-backdrop"
            aria-label="Close"
            onClick={cancelPublishRatingModal}
          />
          <div className="circles-modal-panel">
            <div className="circles-modal-header">
              <h2 className="circles-modal-title">
                {publishRatingModal.mode === "forward"
                  ? "Forward to circles"
                  : publishRatingModal.mode === "manage"
                    ? "Circles for this title"
                    : "Publish to circles"}
              </h2>
              <button
                type="button"
                className="circles-modal-close"
                aria-label="Close"
                onClick={cancelPublishRatingModal}
              >
                ×
              </button>
            </div>
            <p className="circles-modal-sub">
              {publishRatingModal.mode === "forward"
                ? "Add this title to other groups. It stays in the circle you’re in; only new group picks are added."
                : publishRatingModal.mode === "manage"
                  ? "Choose which groups see this title with your score. Your rating stays the same everywhere."
                  : "Pick which groups see this title. You can skip and add circles later from the title detail."}
            </p>
            {publishRatingModal.mode === "forward" && (publishModalForwardDestinations == null || publishModalForwardDestinations.length === 0) ? (
              <p className="circles-modal-sub">You’re not in any other active circles. Join or create one to forward.</p>
            ) : publishModalCircles.length === 0 ? (
              <p className="circles-modal-sub">You’re not in any active circles yet.</p>
            ) : (
              <div className="publish-rating-circle-list">
                {(publishRatingModal.mode === "forward" && publishModalForwardDestinations != null
                  ? publishModalForwardDestinations
                  : publishModalCircles
                ).map((c) => (
                  <label key={c.id} className="publish-rating-circle-row">
                    <input
                      type="checkbox"
                      checked={publishModalSelection.has(c.id)}
                      onChange={() => togglePublishCirclePick(c.id)}
                    />
                    <span>{c.name}</span>
                  </label>
                ))}
              </div>
            )}
            {publishModalError ? <div className="circles-error-banner">{publishModalError}</div> : null}
            <div className="circles-sheet-actions">
              <button
                type="button"
                className="circles-btn-ghost"
                onClick={cancelPublishRatingModal}
                disabled={publishModalBusy}
              >
                {publishRatingModal.mode === "afterRate" ? "Skip" : "Cancel"}
              </button>
              <button
                type="button"
                className="circles-btn-primary"
                disabled={
                  publishModalBusy ||
                  (publishRatingModal.mode === "forward"
                    ? false
                    : publishModalCircles.length === 0)
                }
                onClick={() => void completePublishRatingModal([...publishModalSelection])}
              >
                {publishModalBusy ? "Saving…" : "Done"}
              </button>
            </div>
          </div>
        </div>
      )}

      {screen === "pulse" && (
        <PulsePage
          PageShell={PageShell}
          BottomNav={BottomNav}
          SkeletonStrip={SkeletonStrip}
          StripPosterBadge={StripPosterBadge}
          pulseCatalogReady={pulseCatalogReady}
          pulseIndia={pulseRegion === "IN"}
          pulseCanada={pulseRegion === "CA"}
          pulseTrendingRecsResolved={pulseTrendingRecsResolved}
          pulsePopularRecsResolved={pulsePopularRecsResolved}
          openDetail={openDetail}
          posterSrcThumb={posterSrcThumb}
          PosterInsideMeta={PosterInsideMeta}
          tvStripMetaByTmdbId={tvStripMetaByTmdbId}
          recNeighborCount={recNeighborCount}
          userRatings={userRatings}
          startDefaultRateMore={startDefaultRateMore}
          navProps={navProps}
        />
      )}

      {screen === "in-theaters" && (
        <InTheatersPage
          PageShell={PageShell}
          BottomNav={BottomNav}
          StripPosterBadge={StripPosterBadge}
          theaterRecs={theaterRecs}
          inTheatersPagePopularRecsResolved={inTheatersPagePopularRecsResolved}
          showRegionKeys={showRegionKeys}
          availabilityRegion={availabilityRegion}
          showLanguageFirst={showLanguageFirst}
          openDetail={openDetail}
          posterSrcThumb={posterSrcThumb}
          PosterInsideMeta={PosterInsideMeta}
          tvStripMetaByTmdbId={tvStripMetaByTmdbId}
          recNeighborCount={recNeighborCount}
          userRatings={userRatings}
          startDefaultRateMore={startDefaultRateMore}
          navProps={navProps}
        />
      )}

      {screen === "streaming-page" && (
        <div className="home">
          <PageShell
            title="Streaming"
            subtitle="New & popular — optional service filter (profile picks apply only in Your Picks). Scored for your taste."
          >
            <div className="section" style={{ paddingTop: 0 }}>
              <div className="section-header section-header--choices">
                <div className="section-title">Now Streaming</div>
                <div className="choice-line choice-line--beside">
                  <div className="choice-boxes">
                    <select
                      id="streaming-page-service"
                      className={`choice-box choice-box--menu${streamingPageProviderId != null ? " choice-box--on" : ""}`}
                      aria-label="Filter by streaming service"
                      value={streamingPageProviderId == null ? "" : String(streamingPageProviderId)}
                      onChange={(e) => {
                        const v = e.target.value;
                        setStreamingPageProviderId(v === "" ? null : Number(v));
                      }}
                    >
                      <option value="">All services</option>
                      {streamingPageServicesForRegion(availabilityRegion).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <button type="button" className={`choice-box${streamingTab === "tv" ? " choice-box--on" : ""}`} onClick={() => setStreamingTab("tv")}>
                      Series
                    </button>
                    <button type="button" className={`choice-box${streamingTab === "movie" ? " choice-box--on" : ""}`} onClick={() => setStreamingTab("movie")}>
                      Movies
                    </button>
                    <StreamingGenreMenu active={streamingPageIncludedHidableGenreIds.length > 0}>
                    <summary className={`streaming-page-genre-summary${streamingPageIncludedHidableGenreIds.length > 0 ? " streaming-page-genre-summary--active" : ""}`}>
                      Genres
                      {streamingPageIncludedHidableGenreIds.length > 0 ? ` · ${streamingPageIncludedHidableGenreIds.length}` : ""}
                    </summary>
                    <div className="streaming-page-genre-panel">
                      <div className="streaming-page-genre-hint">
                        Animation, documentary, reality &amp; kids are hidden by default (family stays). Check to include.
                      </div>
                      {STREAMING_PAGE_GENRE_TOGGLE_OPTIONS.map((opt) => (
                        <label key={opt.id} className="streaming-page-genre-option">
                          <input
                            type="checkbox"
                            checked={streamingPageIncludedHidableGenreIds.includes(opt.id)}
                            onChange={() => toggleStreamingPageIncludedGenre(opt.id)}
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                    </StreamingGenreMenu>
                  </div>
                </div>
              </div>
              {showStreamingStripsSkeleton ? (
                <SkeletonStrip />
              ) : streamingDisplayNowRecs.length === 0 ? (
                <div className="empty-box">
                  <div className="empty-text">
                    {streamingPageProviderId != null
                      ? `No ${streamingTab === "movie" ? "movies" : "series"} in this discover view for that service (${availabilityRegionLabel(availabilityRegion)}, subscription) — try All services or another.`
                      : `No streaming ${streamingTab === "movie" ? "movies" : "series"} right now`}
                  </div>
                </div>
              ) : streamingTab === "tv" ? (
                renderStreamingSeriesStrip(streamingDisplayNowRecs)
              ) : (
                <div className="strip">
                  {streamingDisplayNowRecs.map((rec) => (
                    <div className="strip-card" key={rec.movie.id} onClick={() => openDetail(rec.movie, rec)}>
                      <div className="strip-poster">
                        <StripPosterImage src={rec.movie.poster ? posterSrcThumb(rec.movie.poster) : ""} title={rec.movie.title} alt={rec.movie.title} />
                        <PosterInsideMeta movie={rec.movie} tvMetaByTmdbId={tvStripMetaByTmdbId} />
                        <StripPosterBadge movie={rec.movie} predicted={rec.predicted} predictedNeighborCount={recNeighborCount(rec)} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="section">
              <div className="section-header">
                <div className="section-title">Popular this week</div>
              </div>
              {showStreamingStripsSkeleton ? (
                <SkeletonStrip />
              ) : streamingDisplayPopularRecs.length === 0 ? (
                <div className="empty-box">
                  <div className="empty-text">
                    {streamingPageProviderId != null
                      ? `No ${streamingTab === "movie" ? "movies" : "series"} in this discover view for that service (${availabilityRegionLabel(availabilityRegion)}, subscription) — try All services or another.`
                      : `No streaming ${streamingTab === "movie" ? "movies" : "series"} right now`}
                  </div>
                </div>
              ) : streamingTab === "tv" ? (
                renderStreamingSeriesStrip(streamingDisplayPopularRecs)
              ) : (
                <div className="strip">
                  {streamingDisplayPopularRecs.map((rec) => (
                    <div className="strip-card" key={rec.movie.id} onClick={() => openDetail(rec.movie, rec)}>
                      <div className="strip-poster">
                        <StripPosterImage src={rec.movie.poster ? posterSrcThumb(rec.movie.poster) : ""} title={rec.movie.title} alt={rec.movie.title} />
                        <PosterInsideMeta movie={rec.movie} tvMetaByTmdbId={tvStripMetaByTmdbId} />
                        <StripPosterBadge movie={rec.movie} predicted={rec.predicted} predictedNeighborCount={recNeighborCount(rec)} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {Object.keys(userRatings).length === 0 &&
              streamingDisplayNowRecs.length + streamingDisplayPopularRecs.length > 0 && (
                <div className="section">
                  <div className="no-recs" style={{ marginTop: 0, border: "none", padding: "0 0 8px" }}>
                    <div className="no-recs-text" style={{ fontSize: 12 }}>Rate a few titles for tighter predictions</div>
                    <button className="btn-confirm" style={{ marginTop: 12, width: "100%" }} onClick={startDefaultRateMore}>
                      Rate More Titles
                    </button>
                  </div>
                </div>
              )}
          </PageShell>
          <BottomNav {...navProps} />
        </div>
      )}

      {screen === "your-picks" && (
        <div className="home">
          <PageShell title="Your Picks" subtitle="Curated for your taste">
            {circlePicksVisible.length > 0 && (
              <div className="section" style={{ paddingTop: 0 }}>
                <div className="section-header">
                  <div className="section-title">From your circles</div>
                </div>
                <div className="strip">
                  {circlePicksVisible.map((row) => {
                    const movie = row.movie;
                    const title = movie?.title || "Title";
                    return (
                      <div
                        className="strip-card"
                        key={row.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${title}, from your circles, ${formatScore(row.score)}`}
                        onClick={() => { if (movie) openDetail(movie, null); }}
                        onKeyDown={(e) => {
                          if ((e.key === "Enter" || e.key === " ") && movie) {
                            e.preventDefault();
                            openDetail(movie, null);
                          }
                        }}
                      >
                        <div className="strip-poster">
                          <StripPosterImage src={movie?.poster ? posterSrcThumb(movie.poster) : ""} title={movie?.title} alt="" />
                          {movie ? <PosterInsideMeta movie={movie} tvMetaByTmdbId={tvStripMetaByTmdbId} /> : null}
                          <div
                            className="strip-badge"
                            style={{ color: "#f97316" }}
                            title="Average of your circle scores"
                          >
                            <span className="strip-badge-score">{formatScore(row.score)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {/* Strips: score badge bottom-right; ✨/📈 icon-only pill bottom-left. */}
            {(hasYourPicksStripSource || yourPicksLoading) && (
              <div className="section" style={{ paddingTop: circlePicksVisible.length > 0 ? undefined : 0 }}>
                <div className="section-header">
                  <div className="section-title">Cinemastro recommends</div>
                  {hasYourPicksStripSource && (
                    <button
                      type="button"
                      className="section-meta your-picks-refresh"
                      aria-label="Refresh Your Picks list"
                      onClick={() => setTopPickOffset((p) => p + 1)}
                    >
                      ↻ Refresh
                    </button>
                  )}
                </div>
                {moreForYouStrip.length > 0 ? (
                  <div className="strip">
                    {moreForYouStrip.map((row) => (
                      <div
                        className="strip-card"
                        key={row.rec.movie.id}
                        role="button"
                        tabIndex={0}
                        aria-label={row.kind === "pick" ? `${row.rec.movie.title}, personal pick` : `${row.rec.movie.title}, popular recommendation`}
                        onClick={() => openDetail(row.rec.movie, row.rec)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(row.rec.movie, row.rec); } }}
                      >
                        <div className="strip-poster">
                          <StripPosterImage src={row.rec.movie.poster ? posterSrcThumb(row.rec.movie.poster) : ""} title={row.rec.movie.title} alt="" />
                          <span
                            className={`strip-kind-icon ${row.kind === "pick" ? "strip-kind-icon--pick" : "strip-kind-icon--pop"}`}
                            aria-hidden
                            title={row.kind === "pick" ? "Personal pick" : "Popular pool"}
                          >
                            {row.kind === "pick" ? "✨" : "📈"}
                          </span>
                          <PosterInsideMeta movie={row.rec.movie} tvMetaByTmdbId={tvStripMetaByTmdbId} />
                          <StripPosterBadge
                            movie={row.rec.movie}
                            predicted={row.rec.predicted}
                            predictedNeighborCount={recNeighborCount(row.rec)}
                            preferPersonalPredicted
                          />
                        </div>
                      </div>
                    ))}
                    {hasYourPicksStripSource &&
                      yourPicksBatchStep < yourPicksMaxBatchSteps && (
                      <button
                        type="button"
                        className="strip-card strip-card--circle-more"
                        aria-label={`Show more picks (${Math.min(
                          YOUR_PICKS_BATCH_SIZE,
                          Math.min(yourPicksTotalCandidates, YOUR_PICKS_VISIBLE_MAX) - yourPicksVisibleCap,
                        )} more)`}
                        onClick={() =>
                          setYourPicksBatchStep((s) => Math.min(yourPicksMaxBatchSteps, s + 1))}
                      >
                        <div className="strip-poster circle-strip-more-poster">
                          <span className="circle-strip-more-arrow" aria-hidden>→</span>
                        </div>
                        <div className="strip-title">More</div>
                      </button>
                    )}
                    {hasYourPicksStripSource &&
                      yourPicksBatchStep >= yourPicksMaxBatchSteps && (
                      <div
                        className="strip-card strip-card--your-picks-mood"
                        role="region"
                        aria-label="Try Mood for more suggestions"
                      >
                        <div className="strip-poster circle-strip-more-poster your-picks-mood-poster">
                          <div className="your-picks-mood-inner">
                            <p className="your-picks-mood-copy">
                              You&apos;ve opened every batch in this list — try Mood for a different angle on your taste.
                            </p>
                            <button
                              type="button"
                              className="your-picks-mood-cta"
                              onClick={() => {
                                setMoodStep(0);
                                setMoodSelections({ region: [], indian_lang: [], genre: [], vibe: [], feel: [] });
                                setMoodResults([]);
                                setNavTab("mood");
                                setScreen("mood-picker");
                              }}
                            >
                              Try Mood
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <SkeletonStrip showKind count={YOUR_PICKS_BATCH_SIZE} />
                )}
              </div>
            )}
            {!hasYourPicksStripSource && !yourPicksLoading && circlePicksReady && circlePicksVisible.length === 0 && (
              <div className="section">
                <div className="no-recs">
                  <div className="no-recs-text">Predictions will show here after your first catalogue load and ratings.<br />Browse <strong>In Theaters</strong> or <strong>Streaming</strong> to get started.</div>
                </div>
              </div>
            )}
          </PageShell>
          <BottomNav {...navProps} />
        </div>
      )}

      {screen === "secondary-region" && availabilityRegion !== "IN" && (
        <SecondaryRegionPage
          PageShell={PageShell}
          BottomNav={BottomNav}
          StripPosterBadge={StripPosterBadge}
          SkeletonStrip={SkeletonStrip}
          pageTitle={V130_SECONDARY_HOME_TITLE[secondaryRegionKey] ?? "Region"}
          pageSubtitle={
            secondaryRegionKey === "indian"
              ? "US theaters and India (TMDB) streaming for this taste — scored for you"
              : "US theaters & streaming for this taste — scored for you"
          }
          hasValidSecondaryProfile={Boolean(secondaryRegionKey && V130_SECONDARY_REGION_IDS.includes(secondaryRegionKey))}
          segmentTheatersKey={SECONDARY_BLOCK_THEATERS}
          segmentStreamingKey={SECONDARY_BLOCK_STREAMING}
          secondaryBlockSegment={secondaryBlockSegment}
          onSelectTheatersSegment={() => setSecondaryBlockSegment(SECONDARY_BLOCK_THEATERS)}
          onSelectStreamingSegment={() => setSecondaryBlockSegment(SECONDARY_BLOCK_STREAMING)}
          secondaryRegionKey={secondaryRegionKey}
          secondaryRegionStreamingProviderId={secondaryRegionStreamingProviderId}
          onStreamingProviderIdChange={setSecondaryRegionStreamingProviderId}
          streamingServiceOptions={streamingServicesForSecondaryBlock(secondaryRegionKey)}
          secondaryBlockStreamingTab={secondaryBlockStreamingTab}
          onSelectStreamingTabTv={() => setSecondaryBlockStreamingTab("tv")}
          onSelectStreamingTabMovie={() => setSecondaryBlockStreamingTab("movie")}
          secondaryStripReady={secondaryStripReady}
          showSecondaryRefillEmptySkeleton={showSecondaryRefillEmptySkeleton}
          secondaryActiveRawRows={secondaryActiveRawRows}
          secondaryStripRecsVisible={secondaryStripRecsVisible}
          secondaryTheaterRecsVisible={secondaryTheaterRecsVisible}
          secondaryStreamingRecsVisible={secondaryStreamingRecsVisible}
          openDetail={openDetail}
          posterSrcThumb={posterSrcThumb}
          PosterInsideMeta={PosterInsideMeta}
          tvStripMetaByTmdbId={tvStripMetaByTmdbId}
          recNeighborCount={recNeighborCount}
          userRatings={userRatings}
          startDefaultRateMore={startDefaultRateMore}
          navProps={navProps}
        />
      )}

      {/* HOME screen retired in v4.0.8 — primary landing is now Circles. What's hot + Secondary Region
          have migrated off Home: What's hot removed entirely (Pulse / In Theaters already cover
          trending / theatrical), Secondary Region lives on its own page above. */}

      {/* RATE MORE */}
      {screen === "rate-more" && rateMoreMovie && (
        <div className="onboarding">
          <div className="ob-header">
            <TopbarBrandCluster onPress={goHome} community={siteStats?.community} ratings={siteStats?.ratings} />
            <div className="ob-step">Rating {obStep + 1}</div>
            <div className="ob-title">Rate Similar titles</div>
            <div className="ob-subtitle">{rateMoreContextMovieId ? "Improve this prediction" : "Improve your recommendations"}</div>
          </div>
          <div className="card-area">
            <div className="movie-card" key={obStep}>
              <div className="card-poster">
                {rateMoreMovie.poster ? (
                  <img src={posterSrcDetail(rateMoreMovie.poster)} alt={rateMoreMovie.title} loading="eager" decoding="async" />
                ) : (
                  <div className="card-poster-fallback">🎬</div>
                )}
                <div className="card-type-badge">{rateMoreMovie.type === "movie" ? "Movie" : "TV Show"}</div>
              </div>
              <div className="card-info">
                <div className="card-title">{rateMoreMovie.title}</div>
                <div className="card-year">{rateMoreMovie.year}</div>
              </div>
            </div>
          </div>
          <div className="rating-area">
            <div className="rating-row">
              <div className="rating-q">Your rating</div>
            </div>
            <RatingScoreChips
              value={sliderVal}
              touched={sliderTouched}
              onPick={(v) => { setSliderVal(v); setSliderTouched(true); }}
            />
            <div className="ob-actions">
              <button className="btn-confirm" onClick={() => { confirmRating(); setSliderVal(7); setSliderTouched(false); }} disabled={!sliderTouched}>Confirm Rating</button>
              <button className="btn-skip" onClick={() => advanceOb()}>Skip</button>
            </div>
            <button className="btn-ghost" style={{ width: "100%", marginTop: 12 }} onClick={() => { void markOnboardingComplete(); exitRateMoreFlow(); }}>Done for now</button>
          </div>
        </div>
      )}

      {/* DISCOVER */}
      {screen === "discover" && (
        <div className="discover">
          <div className="discover-header">
            <div className="discover-title">Discover</div>
            <form
              className="search-box"
              onSubmit={e => {
                e.preventDefault();
                suggestSeqRef.current += 1;
                setSearchSuggest([]);
                const q = searchQuery.trim();
                setAppliedSearchQuery(q);
                if (q.length < 2) { setSearchResults([]); setSearchError(""); }
              }}
            >
              <button type="submit" className="search-submit-btn" aria-label="Search">
                <span className="search-icon">🔍</span>
              </button>
              <input
                ref={discoverSearchInputRef}
                className={`search-input${searchQuery.length > 0 ? " search-input--with-clear" : ""}`}
                type="search"
                enterKeyHint="search"
                placeholder="Search any movie or show…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                autoComplete="off"
              />
              {searchQuery.length > 0 ? (
                <button
                  type="button"
                  className="search-clear-btn"
                  aria-label="Clear search"
                  onClick={() => clearDiscoverSearch()}
                >
                  ×
                </button>
              ) : null}
            </form>
            {searchSuggest.length > 0 ? (
              <ul className="search-suggest" aria-label="Matching titles">
                {searchSuggest.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="search-suggest-row"
                      onClick={() => openDiscoverSuggestion(item)}
                    >
                      <span className="search-suggest-title">{item.title}</span>
                      <span className="search-suggest-kind">{item.type === "tv" ? "TV" : "Movie"}{item.year ? ` · ${item.year}` : ""}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="filter-row">
            {FILTERS.map(f => (
              <button key={f} className={`filter-pill ${activeFilter === f ? "active" : ""}`} onClick={() => setActiveFilter(f)}>{f}</button>
            ))}
          </div>
          {searching && <div className="search-status">Searching…</div>}
          {!searching && appliedSearchQuery.length >= 2 && !searchError && (
            <div className="search-status">{discoverItems.length} result{discoverItems.length !== 1 ? "s" : ""} for "{appliedSearchQuery}"</div>
          )}
          {discoverItems.length === 0 && !searching ? (
            <div className="disc-empty">
              <div className="disc-empty-text">
                {searchError
                  ? searchError
                  : appliedSearchQuery.length >= 2
                    ? `No results for "${appliedSearchQuery}"`
                    : "Type a title and tap search"}
              </div>
            </div>
          ) : (
            <div className="disc-grid">
              {discoverItems.map(m => {
                const rec = recMap[m.id];
                const myRating = userRatings[m.id];
                const discBd = stripBadgeDisplay(m, myRating, rec?.predicted ?? null, cinemastroAvgByKey, recNeighborCount(rec));
                const discMeter =
                  discBd.pillClass === "strip-badge--cinemastro" &&
                  discBd.cinemastroCount != null &&
                  discBd.cinemastroCount >= 1;
                return (
                  <div className="disc-card" key={m.id} onClick={() => openDetail(m, rec)}>
                    <div className="disc-poster">
                      <StripPosterImage src={m.poster ? posterSrcThumb(m.poster) : ""} title={m.title} alt={m.title} />
                      <div className="disc-badge">
                        {myRating ? <span className="disc-rated-badge">★ {myRating}</span>
                          : discBd.text === "—"
                            ? <span className="disc-unseen-badge">Unrated</span>
                            : (
                              <span
                                className={`disc-pred-badge${discBd.pillClass === "strip-badge--cinemastro" ? " disc-community-badge--cinemastro" : ""}${discBd.pillClass === "strip-badge--predicted" ? " disc-pred-badge--predicted" : ""}${discMeter ? " disc-pred-badge--with-meter" : ""}`}
                                title={discBd.title || undefined}
                              >
                                <span className="disc-pred-badge-score">{discBd.text}</span>
                                {discMeter ? (
                                  <CinemastroVoteMeter count={discBd.cinemastroCount} className="cinemastro-vote-meter--disc" />
                                ) : null}
                              </span>
                            )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <BottomNav {...navProps} />
        </div>
      )}

      {/* MOOD PICKER */}
      {screen === "mood-picker" && currentMoodCard && (
        <div className="mood">
          <div className="mood-header">
            <button className="mood-back" onClick={() => { setNavTab("home"); setScreen(weekendHomeScreen()); }}>← Back</button>
            <div className="mood-step">Card {moodStep + 1} of {totalCards}</div>
            <div className="mood-title">{moodShowingFeels ? MOOD_FEELS.title : currentMoodCard.title}</div>
            <div className="mood-subtitle">{moodShowingFeels ? MOOD_FEELS.subtitle : currentMoodCard.subtitle}</div>
          </div>
          <div className="mood-dots">
            {cardOrder.map((_, i) => <div key={i} className={`mood-dot ${i < moodStep ? "done" : i === moodStep ? "active" : ""}`} />)}
          </div>
          {moodFeelsAvailable && (
            <div className="mood-tab-row" role="tablist" aria-label="Pick by genre or by feel">
              <button
                type="button"
                role="tab"
                aria-selected={moodGenreTab === "genre"}
                className={`mood-tab ${moodGenreTab === "genre" ? "active" : ""}`}
                onClick={() => setMoodGenreTab("genre")}
              >
                Genres{(moodSelections.genre || []).length > 0 ? ` · ${moodSelections.genre.length}` : ""}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={moodGenreTab === "feels"}
                className={`mood-tab ${moodGenreTab === "feels" ? "active" : ""}`}
                onClick={() => setMoodGenreTab("feels")}
              >
                Feels{(moodSelections.feel || []).length > 0 ? ` · ${moodSelections.feel.length}` : ""}
              </button>
            </div>
          )}
          <div className="mood-options">
            {moodShowingFeels
              ? MOOD_FEELS.options.map(opt => (
                <button key={opt.id}
                  className={`mood-option mood-option--feel ${(moodSelections.feel || []).includes(opt.id) ? "selected" : ""}`}
                  onClick={() => toggleMoodOption("feel", opt.id)}>
                  <span className="mood-option-label">{opt.label}</span>
                  {opt.sub && <span className="mood-option-sub">{opt.sub}</span>}
                </button>
              ))
              : currentMoodCard.options.map(opt => (
                <button key={opt.id}
                  className={`mood-option${moodCardKey === "genre" ? " mood-option--genre" : ""} ${(moodSelections[moodCardKey] || []).includes(opt.id) ? "selected" : ""}`}
                  onClick={() => toggleMoodOption(moodCardKey, opt.id)}>
                  {opt.label}
                </button>
              ))}
          </div>
          <div className="mood-actions">
            <button className="mood-next" onClick={advanceMood}>
              {moodStep < totalCards - 1 ? "Next →" : "Find my matches 🎯"}
            </button>
            <button
              className="mood-skip"
              onClick={() => {
                // The genre card hosts both tabs — skipping it clears genre and feel picks together.
                setMoodSelections(prev => (moodCardKey === "genre"
                  ? { ...prev, genre: [], feel: [] }
                  : { ...prev, [moodCardKey]: [] }));
                advanceMood();
              }}
            >
              Skip this card
            </button>
          </div>
          <BottomNav {...navProps} />
        </div>
      )}

      {/* MOOD RESULTS */}
      {screen === "mood-results" && (
        <div className="mood-results">
          <div className="mood-results-header">
            <button className="mood-results-back" onClick={resetMood}>←</button>
            <div className="mood-results-title">Tonight's picks</div>
          </div>
          {moodResults.length === 0 ? (
            <div className="mood-no-results">
              <div className="mood-no-results-text">No matches found.<br /><br />Try skipping some filters or broadening your choices.</div>
              <button className="mood-next" style={{ margin: "20px 24px 0", width: "calc(100% - 48px)" }} onClick={resetMood}>Try again</button>
            </div>
          ) : (
            <div className="mood-results-grid">
              {moodResults.map(rec => (
                <div className="mood-result-card" key={rec.movie.id}>
                  <div className="mood-result-poster">
                    {rec.movie.backdrop || rec.movie.poster
                      ? <img src={moodCardBackdropOrPosterSrc(rec)} alt={rec.movie.title} loading="lazy" decoding="async" />
                      : <div className="mood-result-poster-fallback">🎬</div>}
                    <div className="mood-result-overlay" />
                    <div className="mood-result-type">{rec.movie.type === "movie" ? "Movie" : "TV"}</div>
                    {(() => {
                      const mbd = stripBadgeDisplay(rec.movie, userRatings[rec.movie.id], rec.predicted, cinemastroAvgByKey, recNeighborCount(rec));
                      const moodMeter =
                        mbd.pillClass === "strip-badge--cinemastro" &&
                        mbd.cinemastroCount != null &&
                        mbd.cinemastroCount >= 1;
                      return (
                        <div
                          className={`mood-result-badge${mbd.pillClass === "strip-badge--cinemastro" ? " mood-result-badge--cinemastro" : ""}${mbd.pillClass === "strip-badge--predicted" ? " mood-result-badge--predicted" : ""}${moodMeter ? " mood-result-badge--with-meter" : ""}`}
                          title={mbd.title || undefined}
                        >
                          <span className="mood-result-badge-score">{mbd.text}</span>
                          {moodMeter ? (
                            <CinemastroVoteMeter count={mbd.cinemastroCount} className="cinemastro-vote-meter--mood" />
                          ) : null}
                        </div>
                      );
                    })()}
                  </div>
                  <div className="mood-result-info">
                    <div className="mood-result-title">{rec.movie.title}</div>
                    <div className="mood-result-meta">
                      {rec.movie.year} · Predicted {formatScore(rec.predicted)} ({formatScore(rec.low)}–{formatScore(rec.high)})
                      {Number.isFinite(Number(rec.movie.voteCount)) ? ` · ${formatPublicStat(Number(rec.movie.voteCount))} votes` : ""}
                    </div>
                    <div className="mood-result-synopsis">{(rec.movie.synopsis || "").slice(0, 100)}…</div>
                    <div className="mood-result-actions">
                      <button
                        type="button"
                        className={`btn-select-watch ${(inWatchlist(rec.movie.id) || selectedToWatch[rec.movie.id]) ? "selected" : ""}`}
                        disabled={!inWatchlist(rec.movie.id) && watchlist.length >= WATCHLIST_MAX}
                        title={
                          !inWatchlist(rec.movie.id) && watchlist.length >= WATCHLIST_MAX
                            ? `Watchlist full (${WATCHLIST_MAX}). Remove a title first.`
                            : undefined
                        }
                        onClick={() => selectToWatch(rec.movie.id)}
                      >
                        {(inWatchlist(rec.movie.id) || selectedToWatch[rec.movie.id]) ? "✓ In Watchlist" : "🎬 Select to Watch"}
                      </button>
                      <button className="btn-detail" onClick={() => openDetail(rec.movie, rec)}>Details</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <BottomNav {...navProps} />
        </div>
      )}

      {/* RATED */}
      {screen === "rated" && (
        <div className="discover">
          <div className="page-topbar">
            <TopbarBrandCluster onPress={goHome} community={siteStats?.community} ratings={siteStats?.ratings} />
            <div />
            <AccountAvatarMenu />
          </div>
          <div className="discover-header">
            <button type="button" className="mood-back" style={{ marginBottom: 8 }} onClick={() => { setRatedSearchQuery(""); setScreen("profile"); }}>← Profile</button>
            <div className="discover-title">Your Ratings</div>
          </div>
          {ratedMovies.length === 0 ? (
            <div className="disc-empty"><div className="disc-empty-text">You haven&apos;t rated anything yet</div></div>
          ) : (
            <>
              <div className="rated-search-wrap">
                <div className="search-box">
                  <span className="search-icon">🔍</span>
                  <input
                    className="search-input"
                    type="search"
                    placeholder="Search your rated titles…"
                    value={ratedSearchQuery}
                    onChange={e => setRatedSearchQuery(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                {ratedSearchQuery.trim() && (
                  <div className="search-status" style={{ paddingTop: 6 }}>
                    {filteredRatedMovies.length} result{filteredRatedMovies.length !== 1 ? "s" : ""}
                  </div>
                )}
              </div>
              {filteredRatedMovies.length === 0 ? (
                <div className="disc-empty"><div className="disc-empty-text">No titles match &quot;{ratedSearchQuery.trim()}&quot;</div></div>
              ) : (
                <div className="profile-section" style={{ paddingTop: 4 }}>
                  {filteredRatedMovies.map(({ lineKey, movie, score, seasonNumber, season }) => {
                    const isSeason = seasonNumber != null;
                    const thumb = isSeason ? seasonRowPosterSrc(season, movie.poster) : (movie.poster ? posterSrcThumb(movie.poster) : null);
                    const seasonYear = isSeason ? (season?.airYear || movie.year || "—") : null;
                    const seasonEp = isSeason && season?.episodeCount
                      ? ` · ${season.episodeCount} Episode${season.episodeCount === 1 ? "" : "s"}`
                      : "";
                    return (
                      <div className="rated-list-item" key={lineKey} onClick={() => openDetail(movie, recMap[movie.id])}>
                        <div className="rated-thumb">
                          {thumb ? <img src={thumb} alt={movie.title} loading="lazy" decoding="async" /> : <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", fontSize: 20 }}>🎬</div>}
                        </div>
                        <div className="rated-info">
                          <div className="rated-info-title">{movie.title}</div>
                          <div className="rated-info-meta">
                            {isSeason
                              ? `TV · ${seasonYear} · S${seasonNumber}${seasonEp}`
                              : `${movie.type === "movie" ? "Movie" : "TV"} · ${movie.year}`}
                          </div>
                        </div>
                        <div className="rated-row-actions">
                          <div className="rated-score-pill">{score}</div>
                          <button
                            type="button"
                            className="rated-rerate-btn"
                            onClick={e => {
                              e.stopPropagation();
                              openDetail(movie, recMap[movie.id], isSeason ? {} : { startEditing: true });
                            }}>
                            Rerate
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
          <BottomNav {...navProps} />
        </div>
      )}

      {/* PROFILE */}
      {screen === "profile" && (
        <div className="profile">
          <div className="profile-top">
            <div className="profile-avatar">{headerInitial}</div>
            <div className="profile-top-text">
              <button
                type="button"
                className="profile-name profile-name-btn"
                onClick={openProfileDisplayNameEditor}
                aria-label={`Edit display name (${headerDisplayName})`}
              >
                {headerDisplayName}
              </button>
              <div className="profile-stats-inline">
                <button
                  type="button"
                  className="profile-stat-chip"
                  onClick={() => { setRatedSearchQuery(""); setScreen("rated"); }}
                >
                  Rated {Object.keys(userRatings).length}
                </button>
                <span className="profile-stat-chip">
                  Avg {ratedTitleScores.length > 0 ? (ratedTitleScores.reduce((s, x) => s + x, 0) / ratedTitleScores.length).toFixed(1) : "—"}
                </span>
                <span className="profile-stat-chip">Matches {recommendations.length}</span>
              </div>
            </div>
          </div>
          <div className="profile-settings">
            <div className="profile-settings-title">Account settings</div>
            {profileSettingsError && <div className="auth-error" style={{ marginBottom: 12 }}>{profileSettingsError}</div>}
            <div className="profile-settings-stack">
            <section className="profile-settings-card">
              <h3 className="profile-settings-label profile-settings-heading">Text size</h3>
              <p className="settings-providers-hint">Small is the size you see now. Medium and Large enlarge titles, scores, names, overviews, and circle names. Posters, pills, the bottom menu, and buttons stay the same.</p>
              <div className="settings-provider-grid" role="group" aria-label="Text size">
                {TEXT_SIZE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`settings-provider-pill ${textSize === opt.id ? "selected" : ""}`}
                    aria-pressed={textSize === opt.id}
                    onClick={() => setTextSize(writeTextSize(opt.id))}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>
            <section className="profile-settings-card">
              <h3 className="profile-settings-label profile-settings-heading">Where you watch</h3>
              <p className="settings-providers-hint">Selecting this shows titles for your region in <span className="region-hint-section">In Theaters</span>, <span className="region-hint-section">Pulse</span>, and <span className="region-hint-section">Streaming</span> sections.</p>
              <div className="settings-provider-grid">
                {AVAILABILITY_REGION_OPTIONS.map(r => (
                  <button
                    key={r.id}
                    type="button"
                    className={`settings-provider-pill ${availabilityRegion === r.id ? "selected" : ""}`}
                    aria-pressed={availabilityRegion === r.id}
                    onClick={() => persistAvailabilityRegion(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              {availabilityRegion === "IN" ? (
                <>
                  <h4 className="profile-settings-label profile-settings-heading profile-settings-subheading">Languages to show first</h4>
                  <p className="settings-providers-hint">Selected languages lead the India list. Leave none selected to show Hindi, Tamil, Telugu, Malayalam, Kannada, Bengali, and Marathi together.</p>
                  <div className="settings-provider-grid">
                    {SHOW_LANGUAGE_FIRST_OPTIONS.map(lang => (
                      <button
                        key={lang.id}
                        type="button"
                        className={`settings-provider-pill ${showLanguageFirst.includes(lang.id) ? "selected" : ""}`}
                        aria-pressed={showLanguageFirst.includes(lang.id)}
                        onClick={() => toggleShowLanguageFirst(lang.id)}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
            </section>
            <section className="profile-settings-card">
              <h3 className="profile-settings-label profile-settings-heading">Streaming services</h3>
              <p className="settings-providers-hint">Selecting any below will show titles only for those services. Select none to show all streaming services titles.</p>
              <div className="settings-provider-grid">
                {profileStreamingServicesForRegion(availabilityRegion).map(s => (
                  <button
                    key={s.id}
                    type="button"
                    className={`settings-provider-pill ${selectedStreamingProviderIds.includes(s.id) ? "selected" : ""}`}
                    onClick={() => toggleStreamingProvider(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </section>
            <section className="profile-settings-card">
              <h3 className="profile-settings-label profile-settings-heading">Genres to show</h3>
              <p className="settings-providers-hint">Recommendations in Home use TMDB genres. A title appears if it has at least one of the genres you select. Leave none selected to show all genres — including animation.</p>
              <div className="settings-genre-actions">
                <button type="button" className="settings-genre-action-btn" onClick={() => persistShowGenreIds(PROFILE_GENRE_OPTIONS.map(g => g.id))}>Select all</button>
                <button type="button" className="settings-genre-action-btn" onClick={() => persistShowGenreIds([])}>Clear (all genres)</button>
              </div>
              <div className="settings-provider-grid">
                {PROFILE_GENRE_OPTIONS.map(g => (
                  <button
                    key={g.id}
                    type="button"
                    className={`settings-provider-pill ${showGenreIds.includes(g.id) ? "selected" : ""}`}
                    onClick={() => toggleShowGenre(g.id)}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </section>
            <section className="profile-settings-card">
              <h3 className="profile-settings-label profile-settings-heading">Regions to show</h3>
              <p className="settings-providers-hint">Recommendations in Home can be narrowed by original language buckets like Hollywood, Indian, and Asian cinema. Leave none selected to show all regions.</p>
              <div className="settings-genre-actions">
                <button type="button" className="settings-genre-action-btn" onClick={() => persistShowRegionKeys(PROFILE_REGION_OPTIONS.map(r => r.id))}>Select all</button>
                <button type="button" className="settings-genre-action-btn" onClick={() => persistShowRegionKeys([])}>Clear (all regions)</button>
              </div>
              <div className="settings-provider-grid">
                {PROFILE_REGION_OPTIONS.map(r => (
                  <button
                    key={r.id}
                    type="button"
                    className={`settings-provider-pill ${showRegionKeys.includes(r.id) ? "selected" : ""}`}
                    onClick={() => toggleShowRegion(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </section>
            {/* V1.3.0: Optional second home-market strip (Now Playing); primary flow stays US / Hollywood. */}
            {availabilityRegion !== "IN" && (
            <section className="profile-settings-card">
              <h3 className="profile-settings-label profile-settings-heading">Home — second region (optional)</h3>
              <p className="settings-providers-hint">
                Adds a Region block on Now Playing with <strong>In Theaters</strong> / <strong>Streaming</strong> tabs; under Streaming, <strong>Series</strong> and <strong>Movies</strong>. Primary US strips stay above. “None” hides the block.
              </p>
              <div className="settings-provider-grid">
                <button
                  type="button"
                  className={`settings-provider-pill ${secondaryRegionKey == null ? "selected" : ""}`}
                  onClick={() => persistSecondaryRegionKey(null)}
                >
                  None
                </button>
                {PROFILE_REGION_OPTIONS.filter((r) => r.id !== "hollywood").map((r) => (
                  <button
                    key={`v13-sec-${r.id}`}
                    type="button"
                    className={`settings-provider-pill ${secondaryRegionKey === r.id ? "selected" : ""}`}
                    onClick={() => persistSecondaryRegionKey(r.id)}
                  >
                    {V130_SECONDARY_HOME_TITLE[r.id] ?? r.label}
                  </button>
                ))}
              </div>
            </section>
            )}
            <section className="profile-settings-card">
              <h3 className="profile-settings-label profile-settings-heading">Email</h3>
              <div className="profile-settings-email">{user?.email || "—"}</div>
            </section>
            <section className="profile-settings-card">
              <h3 className="profile-settings-label profile-settings-heading">Account</h3>
              <p className="settings-providers-hint">
                Permanently deletes your ratings, watchlist, and sign-in. Circles with other members stay; hosting moves to the next host.
              </p>
              <button
                type="button"
                className="profile-delete-account-btn"
                onClick={openDeleteAccountSheet}
              >
                Delete account
              </button>
            </section>
            </div>
          </div>
          {showProfileDisplayNameEditor && (
            <div
              className="circles-sheet-root"
              role="dialog"
              aria-modal="true"
              aria-labelledby="profile-display-name-sheet-title"
            >
              <button
                type="button"
                className="circles-sheet-backdrop"
                aria-label="Close"
                onClick={() => setShowProfileDisplayNameEditor(false)}
              />
              <div className="circles-sheet profile-display-name-sheet">
                <div className="circles-sheet-handle" aria-hidden />
                <h2 id="profile-display-name-sheet-title" className="circles-sheet-title">
                  Edit display name
                </h2>
                <p className="circles-sheet-sub">
                  At least {CIRCLE_NAME_MIN} characters; shown in Circles and invites.
                </p>
                {profileDisplayNameFormError ? (
                  <div className="auth-error profile-display-name-sheet-error">{profileDisplayNameFormError}</div>
                ) : null}
                <input
                  type="text"
                  className="auth-input"
                  autoComplete="name"
                  maxLength={PROFILE_DISPLAY_NAME_MAX}
                  value={profileNameDraft}
                  onChange={(e) => setProfileNameDraft(e.target.value)}
                  aria-label="Display name"
                />
                <div className="circles-sheet-actions">
                  <button
                    type="button"
                    className="circles-btn-ghost"
                    onClick={() => setShowProfileDisplayNameEditor(false)}
                    disabled={profileNameSaveBusy}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="circles-btn-primary"
                    disabled={profileNameSaveBusy}
                    onClick={() => {
                      void persistProfileDisplayName();
                    }}
                  >
                    {profileNameSaveBusy ? "Saving…" : "Save"}
                  </button>
                </div>
              </div>
            </div>
          )}
          <BottomNav {...navProps} />
        </div>
      )}

      {screen === "watchlist" && (
        <div className="profile watchlist-screen">
          <div className="watchlist-page-intro">
            <div className="discover-title">Watchlist</div>
            <div className="section-meta">
              {watchlist.length} / {WATCHLIST_MAX} {watchlist.length === 1 ? "title" : "titles"}
            </div>
          </div>
          <div className="section profile-watchlist-section">
            {watchlist.length === 0 ? (
              <div className="empty-box">
                <div className="empty-text">Save titles from detail to watch later</div>
              </div>
            ) : (
              <div className="wl-list">
                {watchlistDisplay.map((m, rowIndex) => {
                  const canMoveUp = rowIndex > 0;
                  const canMoveDown = rowIndex < watchlistDisplay.length - 1;
                  return (
                  <div className="wl-list-row" key={m.id}>
                    <button
                      type="button"
                      className="wl-list-row__main"
                      onClick={() => openDetail(m, recMap[m.id])}
                    >
                      <div className="wl-list-thumb">
                        {m.poster ? (
                          <img src={posterSrcThumb(m.poster)} alt="" loading="lazy" decoding="async" />
                        ) : (
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", fontSize: 22 }}>🎬</div>
                        )}
                      </div>
                      <div className="wl-list-text">
                        <div className="wl-list-title">{m.title}</div>
                        <div className="wl-list-meta">{formatWatchlistMetaLine(m)}</div>
                        {m.fromGroup ? <div className="wl-from-group" style={{ marginTop: 6 }}>Group</div> : null}
                      </div>
                    </button>
                    <div className="wl-list-row__more">
                      <button
                        type="button"
                        className="wl-list-row__more-btn"
                        aria-label="Watchlist actions"
                        onClick={(e) => {
                          e.stopPropagation();
                          setWatchlistRowMenuId((id) => (id === m.id ? null : m.id));
                        }}
                      >
                        <span aria-hidden="true">⋯</span>
                      </button>
                      {watchlistRowMenuId === m.id ? (
                        <div className="wl-list-row__menu" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="wl-list-row__menu-item"
                            onClick={() => {
                              setWatchlistRowMenuId(null);
                              openDetail(m, recMap[m.id]);
                            }}
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            className="wl-list-row__menu-item"
                            disabled={!canMoveUp}
                            onClick={() => {
                              if (!canMoveUp) return;
                              void moveWatchlistItemToTop(m.id);
                            }}
                          >
                            ⇈ Top
                          </button>
                          <button
                            type="button"
                            className="wl-list-row__menu-item"
                            disabled={!canMoveUp}
                            onClick={() => {
                              if (!canMoveUp) return;
                              void swapWatchlistOrder(m.id, "up");
                            }}
                          >
                            ↑ Up
                          </button>
                          <button
                            type="button"
                            className="wl-list-row__menu-item"
                            disabled={!canMoveDown}
                            onClick={() => {
                              if (!canMoveDown) return;
                              void swapWatchlistOrder(m.id, "down");
                            }}
                          >
                            ↓ Down
                          </button>
                          <button
                            type="button"
                            className="wl-list-row__menu-item"
                            disabled={!canMoveDown}
                            onClick={() => {
                              if (!canMoveDown) return;
                              void moveWatchlistItemToBottom(m.id);
                            }}
                          >
                            ⇊ Bottom
                          </button>
                          <button
                            type="button"
                            className="wl-list-row__menu-item"
                            onClick={() => {
                              setWatchlistRowMenuId(null);
                              void toggleWatchlist(m);
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
          <BottomNav {...navProps} />
        </div>
      )}

      {screen === "privacy" && (
        <Suspense fallback={<LegalLazyFallback />}>
          <LegalPagePrivacy
            onBack={closeLegalPage}
            signedIn={Boolean(user)}
            onDeleteAccount={user ? openDeleteAccountSheet : undefined}
          />
        </Suspense>
      )}
      {screen === "terms" && (
        <Suspense fallback={<LegalLazyFallback />}>
          <LegalPageTerms onBack={closeLegalPage} />
        </Suspense>
      )}
      {screen === "about" && (
        <Suspense fallback={<LegalLazyFallback />}>
          <AboutPage
            PageShell={PageShell}
            BottomNav={user ? BottomNav : undefined}
            navProps={user ? { ...navProps, navTab: "home" } : undefined}
            showBack={!showPrimaryNav}
            appVersion={APP_VERSION}
            usersCount={siteStats?.community}
            ratingsCount={siteStats?.ratings}
            onBack={closeLegalPage}
            onPrivacy={() => openLegalPage("privacy")}
            onTerms={() => openLegalPage("terms")}
            onHelp={() => openLegalPage("help")}
          />
        </Suspense>
      )}
      {screen === "help" && <HelpFullPage onBack={closeLegalPage} />}

      {/* Title detail: fixed shell below primary nav — underlying route stays mounted for strip scroll. */}
      {selectedMovie && (() => {
        const { movie, prediction, predictionLoading } = selectedMovie;
        const showPredSkeleton = Boolean(predictionLoading);
        const myRating = userRatings[movie.id];
        /** Whole-title score control (TV: whole-show row only; season scores live in the Seasons block). */
        const myShowRating = userShowRatings[movie.id];
        const detailSeasonScores = movie.type === "tv" ? userSeasonRatings[movie.id] : undefined;
        const detailHasSeasonScores = Boolean(detailSeasonScores && Object.keys(detailSeasonScores).length > 0);
        /** A season score is the show score until the person also scores the whole show. */
        const seasonDerivedShowScore =
          movie.type === "tv" && myShowRating == null && detailHasSeasonScores && myRating != null && Number.isFinite(Number(myRating))
            ? Number(myRating)
            : null;
        const reviewUnlocked = myShowRating != null || seasonDerivedShowScore != null;
        const detailSeasons = movie.type === "tv" ? tvSeasonsByTmdbId[Number(movie.tmdbId)] : undefined;
        const detailMediaKey = mediaIdKey(movie);
        const detailCinemastroEntry = detailMediaKey != null ? cinemastroAvgByKey[detailMediaKey] : undefined;
        const detailCinemastroAvg = cinemastroEntryAvg(detailCinemastroEntry);
        const detailCinemastroCount = cinemastroEntryCount(detailCinemastroEntry);
        const detailHasCinemastro =
          typeof detailCinemastroAvg === "number" &&
          Number.isFinite(detailCinemastroAvg) &&
          (detailCinemastroCount ?? 0) >= 1;
        const detailTmdbNum = movie.tmdbRating != null && Number.isFinite(Number(movie.tmdbRating)) ? Number(movie.tmdbRating) : null;
        const heroBackdropSrc = movie.backdrop || movie.poster || null;
        const showRateMorePill =
          detailRateEntry === "discover" &&
          !myRating &&
          hasPersonalPrediction(prediction) &&
          !showPredSkeleton;
        const hasFactsBar = Boolean(
          detailMeta.certification ||
            detailMeta.releaseLabel ||
            detailMeta.runtimeLabel ||
            detailMeta.genresLine ||
            detailMeta.languageLabel,
        );
        const savedTitleReview = userTitleReviews[movie.id] || "";
        const seasonReviewMap = movie.type === "tv" ? (userSeasonReviews[movie.id] || {}) : {};
        const hasAnyReview = Boolean(savedTitleReview) || Object.keys(seasonReviewMap).length > 0;
        const clearRatingMessage = hasAnyReview
          ? (detailHasSeasonScores
            ? "This title will be removed from every circle you published it to. Your score and your review will both be deleted, and your season scores will be cleared."
            : "This title will be removed from every circle you published it to. Your score and your review will both be deleted.")
          : (detailHasSeasonScores
            ? "This title will be removed from every circle you published it to, and your show rating and season scores will be cleared."
            : "This title will be removed from every circle you published it to, and your rating will be cleared.");
        const confInlineClass =
          prediction?.confidence === "high"
            ? "detail-score-conf-inline--high"
            : prediction?.confidence === "medium"
              ? "detail-score-conf-inline--medium"
              : "detail-score-conf-inline--low";
        const detailInTheatersPool =
          movie.type === "movie" &&
          movie.tmdbId != null &&
          (inTheaters.some((m) => m.tmdbId === movie.tmdbId) ||
            inTheatersPopularRanked.some((m) => m.tmdbId === movie.tmdbId) ||
            secondaryTheaterRows.some((m) => m.tmdbId === movie.tmdbId));
        const updatingRating = Boolean(detailEditRating && reviewUnlocked);
        const reviewDraftTrimmed = normalizeReviewBody(detailReviewDraft);
        const reviewUnchanged = reviewDraftTrimmed === savedTitleReview.trim();
        function closeRateTabs() {
          setDetailRateOpen(false);
          setDetailEditRating(false);
          setDetailRateTab("rating");
          setDetailClearRatingConfirm(false);
          setDetailClearRatingErr("");
          setDetailReviewErr("");
          setDetailReviewDraft(userTitleReviews[movie.id] || "");
          if (myShowRating != null) {
            setDetailRating(myShowRating);
            setDetailTouched(true);
          }
        }
        function openRateTabs() {
          setDetailReviewErr("");
          setDetailRateTab(seasonDerivedShowScore != null && myShowRating == null ? "review" : "rating");
          setDetailClearRatingConfirm(false);
          setDetailClearRatingErr("");
          setDetailReviewDraft(savedTitleReview);
          if (myShowRating != null) {
            setDetailEditRating(true);
            setDetailRateOpen(false);
            setDetailRating(myShowRating);
            setDetailTouched(true);
          } else if (seasonDerivedShowScore != null) {
            setDetailEditRating(true);
            setDetailRateOpen(false);
            setDetailRating(seasonDerivedShowScore);
            setDetailTouched(false);
          } else {
            setDetailEditRating(false);
            setDetailRateOpen(true);
            setDetailRating(7);
            setDetailTouched(false);
          }
        }
        async function submitDetailScore() {
          setDetailReviewErr("");
          setDetailReviewBusy(true);
          try {
            const savingReview = !updatingRating && Boolean(reviewDraftTrimmed);
            const ok = updatingRating
              ? await addRating(movie.id, detailRating, {
                skipPublishModal: true,
                afterDetailRatingUpdate: true,
              })
              : await addRating(movie.id, detailRating, {
                pendingNavigate: "back",
                navigateDelayMs: 800,
                afterDetailSubmit: true,
                deferNavigate: savingReview,
              });
            if (!ok) {
              setDetailReviewErr("Could not save rating.");
              return;
            }
            if (savingReview) {
              try {
                await saveMyReview(movie, null, reviewDraftTrimmed);
              } catch (e) {
                setDetailReviewErr(e?.message || "Could not save review.");
                setDetailEditRating(true);
                setDetailRateOpen(false);
                setDetailRateTab("review");
                return;
              }
              if (ratingSaveFollowUpRef.current === "navigate") {
                setTimeout(() => goBack(), 800);
              }
            }
            setDetailRateOpen(false);
            setDetailEditRating(false);
            setDetailClearRatingConfirm(false);
          } finally {
            setDetailReviewBusy(false);
          }
        }
        async function submitDetailReview() {
          setDetailReviewErr("");
          setDetailReviewBusy(true);
          try {
            await saveMyReview(movie, null, detailReviewDraft);
            setDetailRateOpen(false);
            setDetailEditRating(false);
          } catch (e) {
            setDetailReviewErr(e?.message || "Could not save review.");
          } finally {
            setDetailReviewBusy(false);
          }
        }
        async function clearDetailReview() {
          setDetailReviewErr("");
          setDetailReviewBusy(true);
          try {
            await clearMyReview(movie, null);
            setDetailReviewDraft("");
          } catch (e) {
            setDetailReviewErr(e?.message || "Could not clear review.");
          } finally {
            setDetailReviewBusy(false);
          }
        }
        return (
          <div className="detail-overlay-root">
          <div className="detail">
            {!showPrimaryNav ? (
              <div className="page-topbar">
                <TopbarBrandCluster onPress={goHome} community={siteStats?.community} ratings={siteStats?.ratings} />
                <div />
                <AccountAvatarMenu />
              </div>
            ) : null}
            <div className="detail-hero">
              <div className="detail-hero-backdrop">
                {heroBackdropSrc ? (
                  <img src={heroBackdropSrc} alt="" loading="eager" fetchPriority="high" decoding="async" />
                ) : (
                  <div className="detail-hero-backdrop-fallback" aria-hidden>🎬</div>
                )}
                <div className="d-overlay" />
                {movie.poster ? (
                  <div className="detail-hero-poster--float">
                    <img src={posterSrcDetail(movie.poster)} alt="" loading="eager" decoding="async" />
                  </div>
                ) : null}
              </div>
              <div className="detail-hero-band">
                <div className="detail-hero-copy">
                  <div className="d-type-genre">
                    <span className="d-type-pill">{movie.type === "movie" ? "Movie" : "TV Show"}</span>
                  </div>
                  <h1 className="d-title">
                    {movie.title}
                    {movie.year ? <span className="d-title-year"> ({movie.year})</span> : null}
                  </h1>
                </div>
              </div>
            </div>
            <div className="detail-content-wrap">
              <div className="d-body">
                {showPredSkeleton ? (
                  <div className="detail-score-skel-inline" aria-busy="true" aria-label="Loading prediction">
                    <div className="skel-line skel-line-title" style={{ width: "55%" }} />
                    <div className="skel-line skel-line-meta" style={{ width: "40%" }} />
                  </div>
                ) : (
                  <div className="detail-score-block">
                    <div className="detail-score-lbl detail-score-lbl--left">
                      {myRating != null && Number.isFinite(Number(myRating)) ? "You rated" : "For you"}
                    </div>
                    <div className="detail-score-lbl detail-score-lbl--right">{detailHasCinemastro ? "Cinemastro" : "TMDB"}</div>
                    <div className="detail-score-divider-v" aria-hidden="true" />
                    <div className="detail-score-val--left">
                      {myRating != null && Number.isFinite(Number(myRating)) ? (
                        <div className="detail-score-values-line">
                          <span className="detail-inline-score-val detail-inline-score-val--yours">{formatScore(Number(myRating))}</span>
                        </div>
                      ) : hasPersonalPrediction(prediction) ? (
                        <div className="detail-score-val-cluster">
                          <span className="detail-inline-score-val detail-inline-score-val--pred">{formatScore(prediction.predicted)}</span>
                          <div className="detail-score-meta-stack">
                            {shouldShowPredictionRange(prediction) ? (
                              <span className="detail-score-side-meta">
                                {formatScore(prediction.low)}–{formatScore(prediction.high)}
                              </span>
                            ) : null}
                            <span className={`detail-score-conf-inline ${confInlineClass}`}>{confToneLabel(prediction.confidence)}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="detail-score-values-line">
                          <span className="detail-inline-score-val detail-inline-score-val--muted">TBD</span>
                          <span className="detail-score-side-meta">Rate more to predict.</span>
                        </div>
                      )}
                    </div>
                    <div className="detail-score-val--right">
                      {detailHasCinemastro ? (
                        <div className="detail-score-val-cluster">
                          <span className="detail-inline-score-val">{formatScore(detailCinemastroAvg)}</span>
                          <div className="detail-score-meta-stack">
                            <CinemastroVoteMeter count={detailCinemastroCount} className="cinemastro-vote-meter--detail-stack" />
                          </div>
                        </div>
                      ) : detailTmdbNum != null ? (
                        <div className="detail-score-values-line">
                          <span className="detail-inline-score-val">{formatScore(detailTmdbNum)}</span>
                        </div>
                      ) : (
                        <div className="detail-score-values-line">
                          <span className="detail-inline-score-val detail-inline-score-val--muted">—</span>
                          <span className="detail-score-side-meta">No score yet</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {inWatchlist(movie.id)
                  ? (() => {
                      const wl = watchlist.find((w) => w.id === movie.id);
                      if (!wl?.fromGroup && !wl?.source_circle_id) return null;
                      const circleLabel = wl.source_circle_id ? circleNameById.get(wl.source_circle_id) : null;
                      return (
                        <div className="detail-watchlist-source">
                          {circleLabel ? `Watchlist · from ${circleLabel}` : "Watchlist · from a circle"}
                        </div>
                      );
                    })()
                  : null}
                {hasFactsBar ? (
                  <div className="detail-facts-bar">
                    {detailMeta.certification ||
                    detailMeta.releaseLabel ||
                    detailMeta.runtimeLabel ||
                    detailMeta.languageLabel ? (
                      <div className="detail-facts-row">
                        {detailMeta.certification ? (
                          <span className="detail-facts-cert">{detailMeta.certification}</span>
                        ) : null}
                        {detailMeta.certification &&
                        (detailMeta.releaseLabel || detailMeta.runtimeLabel || detailMeta.languageLabel) ? (
                          <span className="detail-facts-sep">·</span>
                        ) : null}
                        {detailMeta.releaseLabel ? <span>{detailMeta.releaseLabel}</span> : null}
                        {detailMeta.releaseLabel && (detailMeta.runtimeLabel || detailMeta.languageLabel) ? (
                          <span className="detail-facts-sep">·</span>
                        ) : null}
                        {detailMeta.runtimeLabel ? <span>{detailMeta.runtimeLabel}</span> : null}
                        {detailMeta.runtimeLabel && detailMeta.languageLabel ? (
                          <span className="detail-facts-sep">·</span>
                        ) : null}
                        {!detailMeta.runtimeLabel &&
                        detailMeta.languageLabel &&
                        (detailMeta.certification || detailMeta.releaseLabel) ? (
                          <span className="detail-facts-sep">·</span>
                        ) : null}
                        {detailMeta.languageLabel ? <span>{detailMeta.languageLabel}</span> : null}
                      </div>
                    ) : null}
                    {detailMeta.genresLine ? <div className="detail-facts-genres">{detailMeta.genresLine}</div> : null}
                  </div>
                ) : null}
                {showRateMorePill ? (
                  <div className="detail-rate-pill-wrap">
                    <button
                      type="button"
                      className="d-rate-now-btn d-rate-now-btn--center"
                      disabled={rateSimilarLoading}
                      onClick={() => { void handleRateNowForPrediction(movie); }}
                    >
                      {rateSimilarLoading
                        ? "Loading..."
                        : prediction.confidence === "high"
                          ? "Rate more"
                          : "Rate to refine"}
                    </button>
                    {rateSimilarError ? <div className="d-pred-improve-err">{rateSimilarError}</div> : null}
                  </div>
                ) : null}
                <div
                  className={`detail-rate-section${
                    !reviewUnlocked && detailRateEntry !== "circle" ? " detail-rate-section--card" : ""
                  }`}
                >
                  {reviewUnlocked && !detailEditRating ? (
                    <div className="rated-box rated-box--compact" style={{ marginTop: 20 }}>
                      <div className="rated-label">
                        {seasonDerivedShowScore != null
                          ? `Show rating ${formatScore(seasonDerivedShowScore)} saved ✓`
                          : movie.type === "tv" && detailHasSeasonScores
                            ? `Whole-show rating ${formatScore(Number(myShowRating))} saved ✓`
                            : "Your rating saved ✓"}
                      </div>
                      {hasPersonalPrediction(prediction) && <div className="rated-pred">Predicted was {formatScore(prediction.predicted)} ({formatScore(prediction.low)}–{formatScore(prediction.high)})</div>}
                      <button type="button" className="btn-full btn-full-dark detail-rate-pill" style={{ marginTop: 16, width: "100%" }}
                        onClick={openRateTabs}>
                        Change rating and review
                      </button>
                      {detailReviewErr && !detailEditRating ? (
                        <p className="detail-clear-rating-err">{detailReviewErr}</p>
                      ) : null}
                      {user && publishModalCircles.length > 0 ? (
                        <button
                          type="button"
                          className="btn-full btn-full-dark"
                          style={{ marginTop: 10, width: "100%" }}
                          onClick={() => {
                            setPublishRatingModal({
                              movieId: movie.id,
                              mode: "manage",
                              pendingNavigate: "none",
                              defaultCircleIds: [],
                            });
                          }}
                        >
                          Publish to circles…
                        </button>
                      ) : null}
                    </div>
                  ) : reviewUnlocked && detailEditRating ? (
                    <div className="detail-rate-section--slider" style={{ marginTop: 20 }}>
                      <div className="d-rate-label">
                        {detailClearRatingConfirm
                          ? "Clear your rating?"
                          : seasonDerivedShowScore != null && myShowRating == null
                            ? "Rate the whole show (optional)"
                            : "Update your rating"}
                      </div>
                      {detailClearRatingConfirm ? (
                        <div className="detail-clear-rating-confirm">
                          <p className="detail-clear-rating-confirm-msg">
                            {clearRatingMessage}
                          </p>
                          <div className="d-actions">
                            <button
                              type="button"
                              className="btn-full-danger"
                              disabled={detailClearRatingBusy || !user}
                              onClick={() => {
                                setDetailClearRatingErr("");
                                setDetailClearRatingBusy(true);
                                void (async () => {
                                  try {
                                    await clearMyRatingForMovieId(movie.id);
                                    setDetailEditRating(false);
                                    setDetailRateOpen(false);
                                    setDetailClearRatingConfirm(false);
                                    setDetailReviewDraft("");
                                    setDetailRating(7);
                                    setDetailTouched(false);
                                  } catch (e) {
                                    setDetailClearRatingErr(e?.message || "Could not clear rating.");
                                  } finally {
                                    setDetailClearRatingBusy(false);
                                  }
                                })();
                              }}
                            >
                              {detailClearRatingBusy ? "Removing…" : "Remove rating"}
                            </button>
                            <button
                              type="button"
                              className="btn-full btn-full-dark"
                              disabled={detailClearRatingBusy}
                              onClick={() => {
                                setDetailClearRatingConfirm(false);
                                setDetailClearRatingErr("");
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                          {detailClearRatingErr ? (
                            <p className="detail-clear-rating-err">{detailClearRatingErr}</p>
                          ) : null}
                        </div>
                      ) : (
                        <>
                          <div className="rate-review-tabs" role="tablist" aria-label="Rating and review">
                            <button type="button" role="tab" aria-selected={detailRateTab === "rating"} onClick={() => setDetailRateTab("rating")}>Rating</button>
                            <button type="button" role="tab" aria-selected={detailRateTab === "review"} onClick={() => setDetailRateTab("review")}>Review</button>
                          </div>
                          {detailRateTab === "review" ? (
                            <>
                              <textarea
                                className="review-text"
                                maxLength={REVIEW_MAX_CHARS}
                                value={detailReviewDraft}
                                placeholder="Your review"
                                disabled={detailReviewBusy || !reviewUnlocked}
                                onChange={(e) => setDetailReviewDraft(e.target.value)}
                              />
                              <ReviewAgreement />
                              <div className="review-count">{REVIEW_MAX_CHARS - detailReviewDraft.length} left</div>
                              <div className="d-actions detail-rate-actions">
                                <button
                                  type="button"
                                  className="btn-full btn-full-gold"
                                  disabled={detailReviewBusy || !reviewUnlocked || Boolean(reviewBodyError(detailReviewDraft)) || reviewUnchanged}
                                  onClick={() => { void submitDetailReview(); }}
                                >
                                  {detailReviewBusy ? "Saving…" : "Save new"}
                                </button>
                                <button type="button" className="btn-full btn-full-dark" disabled={detailReviewBusy} onClick={closeRateTabs}>
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  className="btn-full-danger"
                                  disabled={detailReviewBusy || !savedTitleReview}
                                  onClick={() => { void clearDetailReview(); }}
                                >
                                  Clear review
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              <RatingScoreChips
                                variant="detail"
                                value={detailRating}
                                touched={detailTouched}
                                onPick={(v) => { setDetailRating(v); setDetailTouched(true); }}
                              />
                              <div className="d-actions detail-rate-actions">
                                <button
                                  type="button"
                                  className="btn-full btn-full-gold"
                                  disabled={!detailTouched || detailReviewBusy}
                                  onClick={() => { void submitDetailScore(); }}
                                >
                                  {detailReviewBusy ? "Saving…" : "Save new"}
                                </button>
                                <button type="button" className="btn-full btn-full-dark" disabled={detailReviewBusy} onClick={closeRateTabs}>
                                  Cancel
                                </button>
                                {myShowRating != null ? (
                                  <button
                                    type="button"
                                    className="btn-full-danger"
                                    disabled={!user || detailReviewBusy}
                                    onClick={() => {
                                      setDetailClearRatingConfirm(true);
                                      setDetailClearRatingErr("");
                                    }}
                                  >
                                    Clear rating
                                  </button>
                                ) : null}
                              </div>
                            </>
                          )}
                          {detailReviewErr ? <p className="detail-clear-rating-err">{detailReviewErr}</p> : null}
                        </>
                      )}
                    </div>
                  ) : !reviewUnlocked ? (
                    <div className="detail-rate-section--slider" style={{ marginTop: 20 }}>
                      <div className="detail-rate-pills">
                        <button type="button" className="btn-full btn-full-gold detail-rate-pill" onClick={openRateTabs}>
                          Submit your rating & review
                        </button>
                        <button
                          type="button"
                          className={`btn-full btn-full-dark detail-rate-pill ${inWatchlist(movie.id) ? "saved-style" : ""}`}
                          disabled={detailRateOpen}
                          onClick={() => { if (!detailRateOpen) toggleWatchlist(movie); }}
                        >
                          {inWatchlist(movie.id) ? "✓ Saved" : "+ Watchlist"}
                        </button>
                      </div>
                      {detailRateOpen ? (
                        <div className="rate-review-panel">
                          <div className="rate-review-tabs" role="tablist" aria-label="Rating and review">
                            <button type="button" role="tab" aria-selected={detailRateTab === "rating"} onClick={() => setDetailRateTab("rating")}>Rating</button>
                            <button type="button" role="tab" aria-selected={detailRateTab === "review"} onClick={() => setDetailRateTab("review")}>Review</button>
                          </div>
                          {detailRateTab === "review" ? (
                            <>
                              <textarea
                                className="review-text"
                                maxLength={REVIEW_MAX_CHARS}
                                value={detailReviewDraft}
                                placeholder="Your review"
                                disabled={!detailTouched || detailReviewBusy}
                                readOnly={!detailTouched}
                                aria-disabled={!detailTouched}
                                onChange={(e) => { if (detailTouched) setDetailReviewDraft(e.target.value); }}
                              />
                              {!detailTouched ? <p className="detail-clear-rating-err">Select a rating first.</p> : null}
                              <ReviewAgreement />
                              <div className="review-count">{REVIEW_MAX_CHARS - detailReviewDraft.length} left</div>
                              <div className="d-actions detail-rate-actions">
                                <button
                                  type="button"
                                  className="btn-full btn-full-gold"
                                  disabled={!detailTouched || detailReviewBusy || Boolean(reviewBodyError(detailReviewDraft))}
                                  onClick={() => { void submitDetailScore(); }}
                                >
                                  {detailReviewBusy ? "Saving…" : "Save"}
                                </button>
                                <button type="button" className="btn-full btn-full-dark" disabled={detailReviewBusy} onClick={closeRateTabs}>
                                  Cancel
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              <RatingScoreChips
                                variant="detail"
                                value={detailRating}
                                touched={detailTouched}
                                onPick={(v) => { setDetailRating(v); setDetailTouched(true); }}
                              />
                              <div className="d-actions detail-rate-actions">
                                <button
                                  type="button"
                                  className="btn-full btn-full-gold"
                                  disabled={!detailTouched || detailReviewBusy}
                                  onClick={() => { void submitDetailScore(); }}
                                >
                                  {detailReviewBusy ? "Saving…" : "Save"}
                                </button>
                                <button type="button" className="btn-full btn-full-dark" disabled={detailReviewBusy} onClick={closeRateTabs}>
                                  Cancel
                                </button>
                              </div>
                            </>
                          )}
                          {detailReviewErr ? <p className="detail-clear-rating-err">{detailReviewErr}</p> : null}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {(() => {
                  if (titleCircleShares?.movieId !== movie.id) return null;
                  const othersRated = titleCircleShareOthersCount(titleCircleShares.lines, user?.id);
                  if (othersRated < 1) return null;
                  return (
                    <button
                      type="button"
                      className="rated-box rated-box--compact detail-circles-block"
                      onClick={() => setTitleCirclesWindowOpen(true)}
                    >
                      <div className="rated-label">
                        {titleCircleShareHeading(othersRated, titleCircleShares.circleCount)}
                      </div>
                      <div className="detail-circles-hint">Click to view</div>
                    </button>
                  );
                })()}
                <div className="detail-people-panel detail-overview-panel">
                  <h2 className="d-overview-heading d-overview-heading--panel">Overview</h2>
                  {detailMeta.tagline ? <p className="d-tagline">{detailMeta.tagline}</p> : null}
                  <div className="d-synopsis">{movie.synopsis}</div>
                </div>
                {detailMeta.castLine ? (
                  <div className="detail-people-panel">
                    <h2 className="d-overview-heading d-overview-heading--panel">Cast</h2>
                    <p className="detail-people-panel-body">{detailMeta.castLine}</p>
                    <FullCastCrew
                      key={movie.id}
                      embedded
                      movieTitle={movie.title}
                      mediaType={movie.type === "tv" ? "tv" : "movie"}
                      currentTmdbId={movie.tmdbId}
                      credits={detailCredits}
                      fetchTmdb={fetchTMDB}
                      onOpenTitle={openDetail}
                    />
                  </div>
                ) : (
                  <FullCastCrew
                    key={movie.id}
                    movieTitle={movie.title}
                    mediaType={movie.type === "tv" ? "tv" : "movie"}
                    currentTmdbId={movie.tmdbId}
                    credits={detailCredits}
                    fetchTmdb={fetchTMDB}
                    onOpenTitle={openDetail}
                  />
                )}
                {detailMeta.leadHeading && detailMeta.leadNamesLine ? (
                  <div className="detail-people-panel">
                    <h2 className="d-overview-heading d-overview-heading--panel">{detailMeta.leadHeading}</h2>
                    <p className="detail-people-panel-body">{detailMeta.leadNamesLine}</p>
                  </div>
                ) : null}
                <div className="detail-wtw-wrap">
                  <WhereToWatch
                    tmdbId={movie.tmdbId}
                    type={movie.type}
                    watchRegion={availabilityRegion}
                    movieTitle={movie.title}
                    movieYear={movie.year}
                    showTheatricalShowtimesFallback={detailInTheatersPool}
                  />
                </div>
                {movie.type === "tv" ? (
                  <div className="detail-seasons">
                    <div className="detail-seasons__head">
                      <h2 className="d-overview-heading d-overview-heading--panel">Seasons</h2>
                      {user && detailHasSeasonScores && publishModalCircles.length > 0 ? (
                        <button
                          type="button"
                          className="season-score__btn"
                          onClick={() => {
                            setPublishRatingModal({
                              movieId: movie.id,
                              mode: "manage",
                              pendingNavigate: "none",
                              defaultCircleIds: [],
                            });
                          }}
                        >
                          Publish to circles…
                        </button>
                      ) : null}
                    </div>
                    {detailHasSeasonScores && myRating != null ? (
                      <div className="detail-seasons__hint">
                        Your show score is the average of your season scores: {formatScore(Number(myRating))}
                      </div>
                    ) : null}
                    {detailSeasons === undefined ? (
                      <div className="detail-seasons__hint">Loading seasons…</div>
                    ) : detailSeasons.length === 0 ? (
                      <div className="detail-seasons__hint">No season list on TMDB for this show.</div>
                    ) : (
                      <TvSeasonRowsList
                        key={movie.id}
                        seasons={detailSeasons}
                        showPoster={movie.poster}
                        seasonScores={detailSeasonScores}
                        canRate={Boolean(user)}
                        onSave={(n, score) => saveSeasonRating(movie, n, score)}
                        onClear={(n) => clearSeasonRating(movie, n)}
                      />
                    )}
                  </div>
                ) : null}
              </div>
            </div>
            <BottomNav {...navProps} suppressBecauseDetailOverlay={false} />
          </div>
          </div>
        );
        })()}
      </div>
      {postOnboardingHelpOpen && user ? (
        <PostOnboardingHelpTour
          step={postOnboardingHelpStep}
          onStepChange={(n) => setPostOnboardingHelpStep(n)}
          onSkip={() => { void dismissPostOnboardingHelpTour(); }}
          onFullHelp={() => { void openFullHelpFromPostOnboardingTour(); }}
          onFinish={() => { void dismissPostOnboardingHelpTour(); }}
        />
      ) : null}
    </div>
  );
}