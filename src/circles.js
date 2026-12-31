// Circles — Phase A helpers.
// All calls hit supabase directly (no Edge functions yet). RLS policies live in
// supabase/migrations/20260422120000_circles_schema.sql.
//
// Active-circle user cap and member-per-circle cap are enforced here / in the
// server-side policies (cap math is UI-level in phase A; Phase B's send-circle-invite
// Edge function re-validates before minting new memberships).

import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { attachReviewBodies, fetchCircleTitleReviews } from "./ratingReviews.js";
import { publishedShowLines } from "./seasonRatings.js";

/** Maximum active circles per user. Archived circles don't count. */
export const CIRCLE_CAP = 10;

/** Maximum members per circle. Enforced in send/accept Edge (Phase B). */
export const CIRCLE_MEMBER_CAP = 25;

/** Vibe catalog — values match the `check` constraint on circles.vibe. Accent + tint match the
 *  design tokens from Architechture/cinemastro-circles-requirements.md §8. */
export const VIBES = [
  { id: "Mixed Bag",   accent: "#e8c96a", tint: "#3a2a0a" },
  { id: "Arthouse",    accent: "#6ab4e8", tint: "#0a1a2a" },
  { id: "Family",      accent: "#6ae8a8", tint: "#0a2a1a" },
  { id: "Horror",      accent: "#e86a6a", tint: "#2a0a0a" },
  { id: "Sci-Fi",      accent: "#a86ae8", tint: "#1a0a2a" },
  { id: "Documentary", accent: "#e8a86a", tint: "#2a1a0a" },
  { id: "Drama",       accent: "#e8e86a", tint: "#2a2a0a" },
  { id: "Comedy",      accent: "#6ae8e8", tint: "#0a2a2a" },
  { id: "Thriller",    accent: "#e86ab4", tint: "#2a0a1a" },
];

const VIBE_BY_ID = new Map(VIBES.map((v) => [v.id, v]));
const DEFAULT_VIBE = VIBES[0];

export function vibeMeta(vibeId) {
  if (!vibeId) return DEFAULT_VIBE;
  return VIBE_BY_ID.get(vibeId) ?? DEFAULT_VIBE;
}

/** Circle display name: letters (any script), spaces, hyphen, apostrophe; digits only after a leading letter; 2–32 chars after trim. */
export const CIRCLE_NAME_MIN = 2;
export const CIRCLE_NAME_MAX = 32;
export const CIRCLE_DESCRIPTION_MAX = 100;

/** After trim: first char letter, rest letters/digits/space/'/- only; max length enforced separately. */
const CIRCLE_NAME_CHARS_RE = /^[\p{L}][\p{L}0-9'\- ]{0,31}$/u;

/** Normalize pasted smart quotes / dashes; trim ends only. */
export function normalizeCircleNameInput(raw) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/\u2019/g, "'")
    .replace(/\u2018/g, "'")
    .replace(/[\u2010\u2011\u2012\u2013\u2014]/g, "-")
    .trim();
}

/**
 * @returns {{ ok: true, name: string } | { ok: false, error: string }}
 */
export function validateCircleName(raw) {
  const s = normalizeCircleNameInput(raw);
  if (!s) {
    return { ok: false, error: "Give your circle a name." };
  }
  if (s.length < CIRCLE_NAME_MIN) {
    return { ok: false, error: "Use at least 2 characters." };
  }
  if (s.length > CIRCLE_NAME_MAX) {
    return { ok: false, error: `Use at most ${CIRCLE_NAME_MAX} characters.` };
  }
  if (!CIRCLE_NAME_CHARS_RE.test(s)) {
    return {
      ok: false,
      error:
        "Use letters, spaces, hyphens, and apostrophes. Numbers only after a letter. No emoji or symbols.",
    };
  }
  return { ok: true, name: s };
}

/** Shown when `circles_active_name_lower_trim_unique` rejects insert/update (Postgres 23505). */
export const CIRCLE_NAME_TAKEN_MESSAGE = "That circle name is already taken.";

function isPgUniqueViolation(err) {
  if (!err) return false;
  if (String(err.code) === "23505") return true;
  const hint = `${err.details ?? ""} ${err.message ?? ""}`;
  return /circles_active_name_lower_trim_unique/i.test(hint);
}

/** Two-letter placeholder initials for circle avatar (Unicode letters; duplicates if only one). */
export function circleAvatarInitials(name) {
  const s = String(name ?? "").trim();
  if (!s) return "?";
  const letters = s.match(/\p{L}/gu);
  if (!letters || letters.length === 0) return "?";
  const a = letters[0];
  const b = letters.length >= 2 ? letters[1] : letters[0];
  return (a + b).toLocaleUpperCase();
}

/** Active circles the user **belongs to** — backed by Postgres **`get_my_circles()`** RPC so the list is not driven by
 *  **`creator can read own circle`** without membership (which yielded empty nested **`circle_members`** under RLS). */
export async function fetchMyCircles() {
  const { data, error } = await supabase.rpc("get_my_circles");
  if (error) throw error;
  if (data == null) return [];
  const rows = Array.isArray(data) ? data : [];
  return rows.map(normalizeCircleRow);
}

export async function fetchCircleDetail(circleId) {
  const { data, error } = await supabase
    .from("circles")
    .select(`
      id,
      name,
      description,
      vibe,
      status,
      archived_at,
      created_at,
      creator_id,
      circle_members ( id, user_id, role, joined_at )
    `)
    .eq("id", circleId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return normalizeCircleRow(data);
}

function normalizeCircleRow(row) {
  const members = Array.isArray(row.circle_members) ? row.circle_members : [];
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    vibe: row.vibe ?? "Mixed Bag",
    status: row.status,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    creatorId: row.creator_id,
    memberCount: members.length,
    members,
  };
}

/** Two sequential inserts. The seed membership RLS policy lets the second insert pass. If it fails
 *  we best-effort roll the circle row back so we don't leave orphan circles. */
export async function createCircle({ name, description, vibe, creatorId }) {
  const validation = validateCircleName(name);
  if (!validation.ok) throw new Error(validation.error);
  const trimmedName = validation.name;
  const trimmedDescription = (description || "").trim();
  if (trimmedDescription.length > CIRCLE_DESCRIPTION_MAX) {
    throw new Error(`Description must be ${CIRCLE_DESCRIPTION_MAX} characters or fewer.`);
  }
  const vibeId = vibe && VIBE_BY_ID.has(vibe) ? vibe : "Mixed Bag";

  const { data: inserted, error: insertErr } = await supabase
    .from("circles")
    .insert({
      name: trimmedName,
      description: trimmedDescription || null,
      vibe: vibeId,
      creator_id: creatorId,
    })
    .select("id, name, description, vibe, status, archived_at, created_at, creator_id")
    .single();
  if (insertErr) {
    if (isPgUniqueViolation(insertErr)) throw new Error(CIRCLE_NAME_TAKEN_MESSAGE);
    throw insertErr;
  }

  const { error: memberErr } = await supabase
    .from("circle_members")
    .insert({
      circle_id: inserted.id,
      user_id: creatorId,
      role: "admin",
    });
  if (memberErr) {
    await supabase.from("circles").delete().eq("id", inserted.id);
    throw memberErr;
  }

  return normalizeCircleRow({
    ...inserted,
    circle_members: [{ user_id: creatorId, role: "admin" }],
  });
}

/** Active circle only; RLS: circle moderator (`is_circle_moderator`). */
export async function updateCircle({ circleId, name, description, vibe }) {
  const validation = validateCircleName(name);
  if (!validation.ok) throw new Error(validation.error);
  const trimmedName = validation.name;
  const trimmedDescription = (description || "").trim();
  if (trimmedDescription.length > CIRCLE_DESCRIPTION_MAX) {
    throw new Error(`Description must be ${CIRCLE_DESCRIPTION_MAX} characters or fewer.`);
  }
  const vibeId = vibe && VIBE_BY_ID.has(vibe) ? vibe : "Mixed Bag";
  const { data, error } = await supabase
    .from("circles")
    .update({
      name: trimmedName,
      description: trimmedDescription || null,
      vibe: vibeId,
    })
    .eq("id", circleId)
    .select("id, name, description, vibe, status, archived_at, created_at, creator_id")
    .maybeSingle();
  if (error) {
    if (isPgUniqueViolation(error)) throw new Error(CIRCLE_NAME_TAKEN_MESSAGE);
    throw new Error(error.message || "Could not update circle.");
  }
  if (!data) throw new Error("Could not update circle.");
  return data;
}

/** Leave flow — RPC `leave_circle`: last member deletes the circle (cascade); else membership removed and roles resynced. */
export async function leaveCircle({ circleId }) {
  const { data, error: rpcErr } = await supabase.rpc("leave_circle", { p_circle_id: circleId });
  if (rpcErr) throw new Error(rpcErr.message || "Could not leave circle.");
  return data;
}

function parseMovieIdForShare(movieId) {
  const [media_type, tmdbStr] = (movieId || "").split("-");
  const tmdb_id = parseInt(tmdbStr, 10);
  if (!media_type || !Number.isFinite(tmdb_id)) {
    throw new Error("Invalid title.");
  }
  return { media_type, tmdb_id };
}

/** Circle ids where this title is published (current user). */
export async function fetchRatingCircleShareIds(movieId) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { media_type, tmdb_id } = parseMovieIdForShare(movieId);
  const { data, error } = await supabase
    .from("rating_circle_shares")
    .select("circle_id")
    .eq("user_id", user.id)
    .eq("tmdb_id", tmdb_id)
    .eq("media_type", media_type);
  if (error) throw new Error(error.message || "Could not load circle picks.");
  return (data || []).map((r) => r.circle_id).filter(Boolean);
}

/** Replace publish set for this title: `circleIds` is the full desired set (diffed against DB). */
export async function syncRatingCircleShares(movieId, circleIds) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in required.");
  const { media_type, tmdb_id } = parseMovieIdForShare(movieId);
  const ids = [...new Set((circleIds || []).filter(Boolean))];

  const { data: existing, error: selErr } = await supabase
    .from("rating_circle_shares")
    .select("circle_id")
    .eq("user_id", user.id)
    .eq("tmdb_id", tmdb_id)
    .eq("media_type", media_type);
  if (selErr) throw new Error(selErr.message || "Could not sync circles.");

  const existingSet = new Set((existing || []).map((r) => r.circle_id));
  const targetSet = new Set(ids);
  const toRemove = [...existingSet].filter((id) => !targetSet.has(id));
  const toAdd = [...targetSet].filter((id) => !existingSet.has(id));

  if (toRemove.length > 0) {
    const { error: delErr } = await supabase
      .from("rating_circle_shares")
      .delete()
      .eq("user_id", user.id)
      .eq("tmdb_id", tmdb_id)
      .eq("media_type", media_type)
      .in("circle_id", toRemove);
    if (delErr) throw new Error(delErr.message || "Could not update circles.");
  }
  if (toAdd.length > 0) {
    const rows = toAdd.map((circle_id) => ({
      user_id: user.id,
      tmdb_id,
      media_type,
      circle_id,
    }));
    const { error: insErr } = await supabase.from("rating_circle_shares").insert(rows);
    if (insErr) throw new Error(insErr.message || "Could not publish to circles.");
  }
}

/** TMDB poster path from a stored poster URL or bare path. Null when it is not a TMDB path. */
export function tmdbPosterPathFromPoster(poster) {
  if (poster == null || poster === "") return null;
  const s = String(poster).trim();
  if (!s) return null;
  const cdn = s.match(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)(\/[^?\s]+)$/i);
  if (cdn) return cdn[1];
  const proxy = s.match(/^\/tmdb-images\/t\/p\/(?:w\d+|original)(\/[^?\s]+)$/i);
  if (proxy) return proxy[1];
  if (/^\/[^/\s][^?\s]*$/.test(s)) return s;
  return null;
}

/**
 * Store the poster path on saved circle titles after publish.
 * No-op until `20261231180000_circle_saved_title_poster_path.sql` is applied.
 */
export async function saveCircleSavedTitlePoster(movieId, poster) {
  const path = tmdbPosterPathFromPoster(poster);
  if (!path) return;
  const { media_type, tmdb_id } = parseMovieIdForShare(movieId);
  const { error } = await supabase.rpc("save_circle_saved_title_poster", {
    p_media_type: media_type,
    p_tmdb_id: tmdb_id,
    p_poster_path: path,
  });
  if (error) {
    const msg = error.message || "";
    if (msg.includes("Could not find the function") || msg.includes("schema cache")) return;
    console.warn("Could not save circle poster path", msg);
  }
}

/** Add shares only (no deletes). Used for “Forward” from a circle so the source circle is never removed. */
export async function addRatingCircleShares(movieId, circleIds) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in required.");
  const { media_type, tmdb_id } = parseMovieIdForShare(movieId);
  const want = [...new Set((circleIds || []).filter(Boolean))];
  if (want.length === 0) return;

  const { data: existing, error: selErr } = await supabase
    .from("rating_circle_shares")
    .select("circle_id")
    .eq("user_id", user.id)
    .eq("tmdb_id", tmdb_id)
    .eq("media_type", media_type);
  if (selErr) throw new Error(selErr.message || "Could not load circles.");

  const have = new Set((existing || []).map((r) => r.circle_id));
  const toAdd = want.filter((id) => !have.has(id));
  if (toAdd.length === 0) return;

  const rows = toAdd.map((circle_id) => ({
    user_id: user.id,
    tmdb_id,
    media_type,
    circle_id,
  }));
  const { error: insErr } = await supabase.from("rating_circle_shares").insert(rows);
  if (insErr) throw new Error(insErr.message || "Could not add to circles.");
}

export function currentUserRole(circle, userId) {
  if (!circle || !userId) return null;
  const row = (circle.members || []).find((m) => m.user_id === userId);
  return row?.role ?? null;
}

/** True if the user is a circle host (**creator** or **admin**). */
export function isCircleModerator(circle, userId) {
  const role = currentUserRole(circle, userId);
  return role === "admin" || role === "creator";
}

// =================================================================================================
// Phase B (v5.1.0) — invites. Sending and accepting go through Edge functions because they need
// service-role writes into other users' circle_members rows and/or auth.users lookups. Declining
// stays a client-direct update (the recipient's own invite row is RLS-writable).
// =================================================================================================

/** Ordered by newest first. Backed by the `get_my_pending_invites()` SECURITY DEFINER RPC so
 *  we can pre-join circles + profiles without fighting their SELECT RLS. */
/** Pending in-app invites for a circle (moderators only). One row per invite; label = name or email. */
export async function fetchCirclePendingInviteLabels(circleId) {
  if (!circleId) return [];
  const { data, error } = await supabase.rpc("get_circle_pending_invite_labels", {
    p_circle_id: circleId,
  });
  if (error) throw error;
  return (data || []).map((row) => ({
    inviteId: row.invite_id,
    invitedUserId: row.invited_user_id,
    displayLabel:
      typeof row.display_label === "string" && row.display_label.trim()
        ? row.display_label.trim()
        : "Invite pending",
  }));
}

export async function fetchPendingInvites() {
  const { data, error } = await supabase.rpc("get_my_pending_invites");
  if (error) throw error;
  return (data || []).map((row) => ({
    id: row.invite_id,
    circleId: row.circle_id,
    createdAt: row.created_at,
    circleName: row.circle_name,
    circleVibe: row.circle_vibe ?? "Mixed Bag",
    circleStatus: row.circle_status,
    circleArchivedAt: row.circle_archived_at,
    memberCount: Number(row.member_count) || 0,
    inviterId: row.inviter_id,
    inviterName: row.inviter_name || "Someone",
  }));
}

/** Edge functions return JSON `{ error: string }` on 4xx/5xx. `supabase-js` surfaces that as
 *  `FunctionsHttpError` with a generic message — the real string lives on `error.context`
 *  (the Response). Parse it so the invite sheet shows the server message, not "non-2xx". */
async function invokeCirclesEdge(fnName, body) {
  const { data, error } = await supabase.functions.invoke(fnName, { body });
  if (error) {
    let msg = error.message || `Request failed (${fnName}).`;
    if (error instanceof FunctionsHttpError && error.context) {
      try {
        const errBody = await error.context.json();
        if (errBody && typeof errBody === "object" && typeof errBody.error === "string") {
          msg = errBody.error;
        }
      } catch {
        // Non-JSON body or empty — keep generic msg
      }
    }
    throw new Error(msg);
  }
  if (data && typeof data === "object" && "error" in data && typeof data.error === "string") {
    throw new Error(data.error);
  }
  return data;
}

/** Sends (or resurrects) an invite for `invitedEmail` to `circleId`. If the recipient is at the
 *  Active-circle user cap: the Edge function auto-declines (spec §3.2) — we surface that as a
 *  dedicated status on the returned object so the UI can show the right toast. */
export async function sendCircleInvite({ circleId, invitedEmail }) {
  const email = (invitedEmail || "").trim();
  if (!email) throw new Error("Enter an email address.");
  return invokeCirclesEdge("send-circle-invite", {
    circle_id: circleId,
    invited_email: email,
  });
}

/** localStorage key — preserved through email/password auth until the invite is claimed. */
export const PENDING_CIRCLE_INVITE_TOKEN_KEY = "pendingCircleInviteToken";

/** Parse `/join/:token` path segment (leading/trailing slashes tolerated). */
export function readJoinInviteTokenFromPath(pathname) {
  const raw = String(pathname || "").trim().replace(/\/+$/, "");
  const m = raw.match(/^\/join\/([^/]+)$/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** Words sent with a circle link. The host’s name stays in the sentence. */
export function buildCircleInviteShareMessage(inviterName, url) {
  const name = String(inviterName || "").replace(/[\r\n]+/g, " ").trim() || "Someone";
  const link = String(url || "").trim();
  return `Join ${name}'s circle on Cinemastro.\nThis link expires in 7 days.\n${link}`;
}

/**
 * Canonical share URL for a circle invite token.
 * Uses **`VITE_PUBLIC_SITE_URL`** when set, else **`window.location.origin`**, else **`https://www.cinemastro.com`**.
 */
export function buildCircleInviteShareUrl(token) {
  const t = (token || "").trim();
  if (!t) return "";
  let base = import.meta.env.VITE_PUBLIC_SITE_URL;
  if (typeof base !== "string" || !base.trim()) {
    if (typeof window !== "undefined" && window.location?.origin) {
      base = window.location.origin;
    } else {
      base = "https://www.cinemastro.com";
    }
  }
  base = String(base).trim().replace(/\/+$/, "");
  return `${base}/join/${encodeURIComponent(t)}`;
}

/** Anonymous-friendly preview for `/join/:token` (Edge uses service role). */
export async function previewCircleInviteLink({ token }) {
  const t = (token || "").trim();
  if (!t) throw new Error("Missing invite.");
  return invokeCirclesEdge("preview-circle-invite-link", { token });
}

/** Attach the signed-in person to a link. A share link stays open for the next person. Requires session. */
export async function claimCircleInviteToken({ token }) {
  const t = (token || "").trim();
  if (!t) throw new Error("Missing invite.");
  return invokeCirclesEdge("claim-circle-invite-token", { token });
}

/** Host-only: mint `invite_token` row (Edge). */
export async function createCircleInviteLink({ circleId }) {
  const id = (circleId || "").trim();
  if (!id) throw new Error("Missing circle.");
  return invokeCirclesEdge("create-circle-invite-link", { circle_id: id });
}

/** Accepts a pending invite. Returns the full circle row (with members[]) so the caller can
 *  prepend it to the list without a refetch. */
export async function acceptCircleInvite({ inviteId }) {
  if (!inviteId) throw new Error("Missing invite.");
  return invokeCirclesEdge("accept-circle-invite", { invite_id: inviteId });
}

/** First page size for circle strip; subsequent pages use {@link CIRCLE_STRIP_PAGE}. Max rows server-side: {@link CIRCLE_STRIP_MAX}. */
export const CIRCLE_STRIP_INITIAL = 10;
export const CIRCLE_STRIP_PAGE = 5;
export const CIRCLE_STRIP_MAX = 20;

/** All / Top grid: page size (matches Discover-style first paint). Top view max rows: {@link CIRCLE_TOP_MAX}. */
export const CIRCLE_GRID_PAGE = 10;
/** Max rows to request in one silent All-grid reconciler (offset 0); avoids huge payloads. */
export const CIRCLE_GRID_MERGED_RECACHE_MAX = 80;
export const CIRCLE_TOP_MAX = 25;

const CIRCLE_RATED_RPC = {
  recent: "get_circle_rated_strip",
  all: "get_circle_rated_all_grid",
  top: "get_circle_rated_top_grid",
};

function normalizeCircleRatedRpcPayload(data, fallbackMsg) {
  const strip = data && typeof data === "object" ? data : null;
  if (!strip) throw new Error(fallbackMsg || "Could not load circle titles.");
  const titles = Array.isArray(strip.titles) ? strip.titles : [];
  return {
    ok: true,
    member_count: Number(strip.member_count ?? 0),
    gated: Boolean(strip.gated),
    total_eligible: Number(strip.total_eligible ?? 0),
    has_more: Boolean(strip.has_more),
    titles: titles.map((t) => ({ ...t, prediction: null })),
  };
}

/** Circle rated titles: `view` recent (horizontal strip RPC), all (grid), or top (grid, cap 25).
 *  After `20261231120000_circle_saved_titles.sql`, those RPCs read `circle_saved_titles` and then
 *  calculate this circle's ratings. After `20261231180000_circle_saved_title_poster_path.sql`,
 *  each title also returns `poster_path`. Edge + RPC fallback. Until that SQL is applied, the RPCs
 *  still gather titles on demand. */
// -------------------------------------------------------------------------------------------------
// Circle activity badges (5.6.33): per-user last_seen in DB; counts = others' rating_circle_shares
// with created_at > last_seen. See supabase/migrations/20260527120000_circle_member_last_seen.sql
// -------------------------------------------------------------------------------------------------

function jsonRpcTimestamp(v) {
  if (v == null) return null;
  if (typeof v === "string") return v;
  return String(v);
}

/**
 * @returns {Promise<Array<{ circleId: string, unseenOthers: number, latestShareAt: string | null }>>}
 */
export async function fetchMyCircleUnseenActivity() {
  const { data, error } = await supabase.rpc("get_my_circle_unseen_counts");
  if (error) throw new Error(error.message || "Could not load circle activity.");
  const root = data && typeof data === "object" ? data : null;
  const rows = root?.rows;
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => {
      const latestAnyone = jsonRpcTimestamp(r?.latest_share_at);
      const latestOthers = jsonRpcTimestamp(r?.latest_others_share_at);
      return {
        circleId: r?.circle_id,
        unseenOthers: Number(r?.unseen_others) || 0,
        latestShareAt: latestAnyone ?? latestOthers,
      };
    })
    .filter((r) => r.circleId);
}

/** Call when the user opens a circle (list badge clears; server stores last_seen). */
export async function markCircleLastSeen(circleId) {
  const id = (circleId || "").trim();
  if (!id) return;
  const { error } = await supabase.rpc("mark_circle_last_seen", { p_circle_id: id });
  if (error) throw new Error(error.message || "Could not mark circle as seen.");
}

/**
 * @returns {Promise<string | null>} ISO time of the newest other member’s share in the circle, or null.
 */
export async function getCircleOthersActivityWatermark(circleId) {
  const id = (circleId || "").trim();
  if (!id) return null;
  const { data, error } = await supabase.rpc("get_circle_others_activity_watermark", {
    p_circle_id: id,
  });
  if (error) throw new Error(error.message || "Could not read activity time.");
  if (data == null) return null;
  if (data instanceof Date) return data.toISOString();
  return String(data);
}

/**
 * Who published (Circles 3b): members who published this title to the circle, with scores.
 * @param {{ circleId: string, tmdbId: number, mediaType: string }} args
 * @returns {Promise<Array<{ user_id: string, member_name: string, score: number }>>}
 */
export async function fetchCircleTitlePublishers({ circleId, tmdbId, mediaType }) {
  const cid = (circleId || "").trim();
  if (!cid) throw new Error("Missing circle.");
  const tid = Number(tmdbId);
  if (!Number.isFinite(tid)) throw new Error("Missing title.");
  const mt = mediaType === "tv" ? "tv" : "movie";
  const { data, error } = await supabase.rpc("get_circle_title_publishers", {
    p_circle_id: cid,
    p_tmdb_id: Math.floor(tid),
    p_media_type: mt,
  });
  if (error) throw new Error(error.message || "Could not load who published.");
  if (data == null) return [];
  return Array.isArray(data) ? data : [];
}

/**
 * Circle "Rated by" lines (7.0.115): one line per whole-show score (`season_number` null) plus one per
 * rated season. Falls back to {@link fetchCircleTitlePublishers} (one line per member) before the
 * season migration is applied.
 * @returns {Promise<Array<{ user_id: string, member_name: string, season_number: number | null, score: number }>>}
 */
export async function fetchCircleTitlePublisherLines({ circleId, tmdbId, mediaType }) {
  const cid = (circleId || "").trim();
  if (!cid) throw new Error("Missing circle.");
  const tid = Number(tmdbId);
  if (!Number.isFinite(tid)) throw new Error("Missing title.");
  const mt = mediaType === "tv" ? "tv" : "movie";
  const { data, error } = await supabase.rpc("get_circle_title_publisher_lines", {
    p_circle_id: cid,
    p_tmdb_id: Math.floor(tid),
    p_media_type: mt,
  });
  if (error) {
    if (error.message?.includes("not a member")) throw new Error(error.message);
    const rows = await fetchCircleTitlePublishers({ circleId: cid, tmdbId: tid, mediaType: mt });
    return rows.map((r) => ({ ...r, season_number: null }));
  }
  if (data == null) return [];
  return Array.isArray(data) ? data : [];
}

/**
 * Merge published lines for one title across the viewer's circles.
 * Each person appears once. A show score is the average of that person's seasons when
 * any season is scored. `circleNames` lists every shared circle they published it in.
 * @param {Array<{ name: string, rows: Array<{ user_id?: string, member_name?: string, season_number?: number | null, score?: number }> }>} circleResults
 */
export function mergePublishedLinesAcrossCircles(circleResults) {
  const map = new Map();
  for (const { name, rows } of circleResults || []) {
    const circleName = (name || "").trim();
    for (const row of rows || []) {
      const score = Number(row?.score);
      if (!Number.isFinite(score)) continue;
      const seasonRaw = row?.season_number;
      const seasonNumber = seasonRaw == null ? null : Number(seasonRaw);
      if (seasonNumber != null && (!Number.isInteger(seasonNumber) || seasonNumber < 1)) continue;
      const userId = row?.user_id || "";
      const key = `${userId}|${seasonNumber ?? "show"}`;
      let group = map.get(key);
      if (!group) {
        group = {
          user_id: row?.user_id || "",
          member_name: row?.member_name || "",
          season_number: seasonNumber,
          score,
          circleNames: [],
        };
        map.set(key, group);
      }
      const reviewBody = typeof row?.review_body === "string" ? row.review_body.trim() : "";
      if (reviewBody && !group.review_body) group.review_body = reviewBody;
      if (circleName && !group.circleNames.includes(circleName)) group.circleNames.push(circleName);
    }
  }
  return publishedShowLines([...map.values()]);
}

/** People other than the viewer who published this title. One person counts once, even across seasons. */
export function titleCircleShareOthersCount(lines, viewerId) {
  const seen = new Set();
  let count = 0;
  for (const line of lines || []) {
    const id = line?.user_id || "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (viewerId && id === viewerId) continue;
    count += 1;
  }
  return count;
}

/** "2 ratings from your circles", or "1 rating from your circle" when there is one of either. */
export function titleCircleShareHeading(count, circleCount) {
  const n = Number(count) || 0;
  const ratings = n === 1 ? "1 rating" : `${n} ratings`;
  const where = Number(circleCount) > 1 ? "circles" : "circle";
  return `${ratings} from your ${where}`;
}

/**
 * Published ratings for this title in every active circle the viewer belongs to.
 * Private (unpublished) ratings are not returned. Empty when they have no circles
 * or nobody has published the title.
 * @returns {Promise<{ circleCount: number, lines: Array }>}
 */
export async function fetchPublishedLinesAcrossMyCircles({ tmdbId, mediaType }) {
  const circles = (await fetchMyCircles()).filter((c) => c?.status === "active" && c?.id);
  if (circles.length === 0) return { circleCount: 0, lines: [] };
  const circleResults = await Promise.all(
    circles.map(async (circle) => {
      try {
        const rows = await fetchCircleTitlePublisherLines({
          circleId: circle.id,
          tmdbId,
          mediaType,
        });
        let reviews = [];
        try {
          reviews = await fetchCircleTitleReviews({
            circleId: circle.id,
            tmdbId,
            mediaType,
          });
        } catch (reviewErr) {
          if (!String(reviewErr?.message || "").includes("not a member")) {
            console.warn("In your circles: could not read reviews", reviewErr?.message || reviewErr);
          }
        }
        return { name: circle.name, rows: attachReviewBodies(rows, reviews) };
      } catch (e) {
        if (String(e?.message || "").includes("not a member")) return { name: circle.name, rows: [] };
        console.warn("In your circles: could not read one circle", e?.message || e);
        return { name: circle.name, rows: [] };
      }
    }),
  );
  return { circleCount: circles.length, lines: mergePublishedLinesAcrossCircles(circleResults) };
}

export async function fetchCircleRatedTitles({ circleId, limit, offset, view = "recent" }) {
  const id = (circleId || "").trim();
  if (!id) throw new Error("Missing circle.");
  const v = view === "all" || view === "top" ? view : "recent";
  const pLimit =
    limit ??
    (v === "recent" ? CIRCLE_STRIP_INITIAL : CIRCLE_GRID_PAGE);
  const pOffset = offset ?? 0;
  const body = { circle_id: id, p_limit: pLimit, p_offset: pOffset, view: v };
  try {
    return await invokeCirclesEdge("get-circle-rated-titles", body);
  } catch (e) {
    const msg = e?.message || "";
    if (msg.includes("not a member") || msg.includes("Unauthorized")) throw e;
    console.warn("fetchCircleRatedTitles: Edge failed, trying RPC-only (no CF predictions)", msg);
    const rpcName = CIRCLE_RATED_RPC[v];
    const { data, error } = await supabase.rpc(rpcName, {
      p_circle_id: id,
      p_limit: pLimit,
      p_offset: pOffset,
    });
    if (error) throw new Error(error.message || msg || "Could not load circle titles.");
    return normalizeCircleRatedRpcPayload(data, msg);
  }
}

const CIRCLE_PICKS_PAGE = 50;
const CIRCLE_PICKS_PAGE_CAP = 4;

/**
 * Titles other members have published in the user's circles, highest first.
 * Each circle contributes its average. A title in more than one circle uses the average of those scores.
 * A circle where this user already has a score is left out. At most four pages per circle.
 */
export async function fetchMyUnratedCirclePicks() {
  const circles = (await fetchMyCircles()).filter((c) => c?.status === "active" && c?.id);
  const byKey = new Map();
  await Promise.all(
    circles.map(async (circle) => {
      let offset = 0;
      for (let page = 0; page < CIRCLE_PICKS_PAGE_CAP; page += 1) {
        const { data, error } = await supabase.rpc("get_circle_rated_all_grid", {
          p_circle_id: circle.id,
          p_limit: CIRCLE_PICKS_PAGE,
          p_offset: offset,
        });
        if (error) {
          console.warn("Your Picks circles:", error.message);
          return;
        }
        const payload = normalizeCircleRatedRpcPayload(data);
        if (payload.gated) return;
        for (const t of payload.titles) {
          if (t.viewer_score != null && Number.isFinite(Number(t.viewer_score))) continue;
          const score = Number(t.group_rating);
          const tmdbId = Number(t.tmdb_id);
          const mediaType = String(t.media_type || "").toLowerCase();
          if (!Number.isFinite(score) || !Number.isFinite(tmdbId)) continue;
          if (mediaType !== "movie" && mediaType !== "tv") continue;
          const key = `${mediaType}-${tmdbId}`;
          let bucket = byKey.get(key);
          if (!bucket) {
            bucket = { mediaType, tmdbId, scores: [] };
            byKey.set(key, bucket);
          }
          bucket.scores.push(score);
        }
        if (!payload.has_more || payload.titles.length === 0) return;
        offset += payload.titles.length;
      }
    }),
  );
  const picks = [];
  for (const bucket of byKey.values()) {
    const avg = bucket.scores.reduce((sum, n) => sum + n, 0) / bucket.scores.length;
    picks.push({
      mediaType: bucket.mediaType,
      tmdbId: bucket.tmdbId,
      score: Math.round(avg * 10) / 10,
    });
  }
  picks.sort((a, b) => b.score - a.score || a.tmdbId - b.tmdbId);
  return picks;
}

/** Decline runs directly under the "recipient can respond to invite" UPDATE policy. No Edge. */
export async function declineCircleInvite({ inviteId }) {
  if (!inviteId) throw new Error("Missing invite.");
  const { error } = await supabase
    .from("circle_invites")
    .update({ status: "declined", responded_at: new Date().toISOString() })
    .eq("id", inviteId);
  if (error) throw error;
}
