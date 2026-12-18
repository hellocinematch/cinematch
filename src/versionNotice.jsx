import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import packageJson from "../package.json";

const DISMISS_KEY = "cinemastro_version_notice";
const LIVE_SITE = "https://www.cinemastro.com/version.json";
const APP_STORE = "https://apps.apple.com/us/app/cinemastro/id6796027034";
const PLAY_STORE = "https://play.google.com/store/apps/details?id=com.cinemastro.app";

function versionParts(value) {
  return String(value || "")
    .split(".")
    .map((part) => {
      const n = parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

/** True when `live` is a later release than `current`. */
export function isNewerVersion(live, current) {
  const a = versionParts(live);
  const b = versionParts(current);
  const count = Math.max(a.length, b.length);
  for (let i = 0; i < count; i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export default function VersionNotice() {
  const [offered, setOffered] = useState("");
  const native = Capacitor.isNativePlatform();
  const platform = native ? Capacitor.getPlatform() : "web";

  useEffect(() => {
    let cancelled = false;
    const url = native ? LIVE_SITE : `${import.meta.env.BASE_URL}version.json`;
    fetch(url, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled || !data || typeof data !== "object") return;
        const next = native ? data.store : data.version;
        if (typeof next !== "string" || !next.trim()) return;
        const version = next.trim();
        if (!isNewerVersion(version, packageJson.version)) return;
        try {
          if (localStorage.getItem(DISMISS_KEY) === version) return;
        } catch {
          /* private mode */
        }
        setOffered(version);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [native]);

  if (!offered) return null;

  const message = native
    ? platform === "ios"
      ? "A new version is in the App Store."
      : "A new version is in Google Play."
    : "A new version is ready.";

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, offered);
    } catch {
      /* private mode */
    }
    setOffered("");
  }

  return (
    <div className="version-notice" role="status">
      <p>{message}</p>
      {native ? (
        <a className="version-notice__action" href={platform === "ios" ? APP_STORE : PLAY_STORE}>
          Update
        </a>
      ) : (
        <button type="button" className="version-notice__action" onClick={() => window.location.reload()}>
          Reload
        </button>
      )}
      <button type="button" className="version-notice__dismiss" aria-label="Dismiss" onClick={dismiss}>
        ×
      </button>
    </div>
  );
}
