/**
 * appUpdater.js
 * ---------------------------------------------------------------------------
 * Cross-platform Built-In App Updater for FF2E Character Builder.
 *
 * - Queries GitHub Releases API for the newest published release.
 * - Compares semver cleanly against package.json version.
 * - Automatically detects the matching installer asset for the user's device:
 *     * Windows -> Setup .exe (fallback Portable .exe)
 *     * macOS   -> .dmg
 *     * Linux   -> .AppImage
 *     * Android -> -android.apk
 * - On Electron Desktop (via window.ff2eUpdater IPC bridge), downloads the
 *   installer right inside the app with live progress and launches it.
 * - On Android / Web (or while repo is private), provides direct one-click
 *   download / Releases page links without crashing.
 * ---------------------------------------------------------------------------
 */

import packageJson from "../../package.json";

export const REPO_OWNER = "JadeUNID";
export const REPO_NAME = "ff2e-builder";
export const RELEASES_PAGE_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`;
export const LATEST_RELEASE_API_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;

export function getCurrentAppVersion() {
  return String(packageJson?.version || "0.0.0").replace(/^v/i, "");
}

/**
 * Compares two semver strings (e.g. "0.13.0" vs "0.12.0").
 * Returns >0 if a > b, <0 if a < b, 0 if equal.
 */
export function compareSemver(a, b) {
  const pa = String(a || "0.0.0")
    .replace(/^v/i, "")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0.0.0")
    .replace(/^v/i, "")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export function detectClientPlatform() {
  if (typeof window !== "undefined" && window.ff2eUpdater?.platform) {
    return window.ff2eUpdater.platform; // "win32" | "darwin" | "linux"
  }
  if (typeof navigator === "undefined") return "web";
  const ua = String(navigator.userAgent || "").toLowerCase();
  if (ua.includes("android")) return "android";
  if (ua.includes("iphone") || ua.includes("ipad")) return "ios";
  if (ua.includes("win")) return "win32";
  if (ua.includes("mac")) return "darwin";
  if (ua.includes("linux")) return "linux";
  return "web";
}

export function isElectronDesktop() {
  return typeof window !== "undefined" && Boolean(window.ff2eUpdater?.isElectron);
}

/**
 * Picks the best matching release asset for the user's current OS/device.
 */
export function pickAssetForPlatform(assets = [], platform = detectClientPlatform()) {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const lowerMatch = (pred) =>
    assets.find((a) => pred(String(a?.name || "").toLowerCase()));

  if (platform === "win32") {
    return (
      lowerMatch((n) => n.endsWith(".exe") && n.includes("setup")) ||
      lowerMatch((n) => n.endsWith(".exe")) ||
      null
    );
  }
  if (platform === "darwin") {
    return lowerMatch((n) => n.endsWith(".dmg")) || null;
  }
  if (platform === "linux") {
    return lowerMatch((n) => n.endsWith(".appimage")) || null;
  }
  if (platform === "android") {
    return lowerMatch((n) => n.endsWith(".apk")) || null;
  }
  return null;
}

/**
 * Checks GitHub Releases for a newer version.
 * Returns a clean status object:
 *   {
 *     status: "update-available" | "up-to-date" | "private-or-unreachable" | "error",
 *     currentVersion,
 *     latestVersion,
 *     releaseName,
 *     releaseUrl,
 *     releaseNotes,
 *     publishedAt,
 *     matchedAsset,
 *     platform,
 *     message
 *   }
 */
export async function checkForAppUpdates() {
  const currentVersion = getCurrentAppVersion();
  const platform = detectClientPlatform();

  try {
    const resp = await fetch(LATEST_RELEASE_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store"
    });

    if (resp.status === 404 || resp.status === 403) {
      return {
        status: "private-or-unreachable",
        currentVersion,
        latestVersion: null,
        releaseUrl: RELEASES_PAGE_URL,
        platform,
        message:
          "Automatic release lookup activates as soon as the GitHub repository is public. Until then, tap 'Open Releases Page' to grab the latest build."
      };
    }

    if (!resp.ok) {
      return {
        status: "error",
        currentVersion,
        latestVersion: null,
        releaseUrl: RELEASES_PAGE_URL,
        platform,
        message: `Update check returned HTTP ${resp.status}. You can still check the Releases page directly.`
      };
    }

    const data = await resp.json();
    const latestVersion = String(data.tag_name || "").replace(/^v/i, "");
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const matchedAsset = pickAssetForPlatform(assets, platform);
    const hasUpdate = latestVersion && compareSemver(latestVersion, currentVersion) > 0;

    return {
      status: hasUpdate ? "update-available" : "up-to-date",
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      releaseName: data.name || `v${latestVersion}`,
      releaseUrl: data.html_url || RELEASES_PAGE_URL,
      releaseNotes: String(data.body || "").trim(),
      publishedAt: data.published_at || null,
      matchedAsset: matchedAsset
        ? {
            name: matchedAsset.name,
            downloadUrl: matchedAsset.browser_download_url,
            size: matchedAsset.size || 0
          }
        : null,
      platform,
      message: hasUpdate
        ? `Version v${latestVersion} is available (you are on v${currentVersion}).`
        : `You are up to date on v${currentVersion}!`
    };
  } catch (err) {
    return {
      status: "error",
      currentVersion,
      latestVersion: null,
      releaseUrl: RELEASES_PAGE_URL,
      platform,
      message: `Could not reach GitHub (${err?.message || "Offline"}).`
    };
  }
}

/**
 * Triggers downloading & launching the matched update asset:
 * - On Electron Desktop: downloads into temp folder with progress & opens the installer.
 * - On Android / Web: opens the direct installer URL (or Releases page).
 */
export async function installOrDownloadUpdate(updateInfo, onProgress) {
  const url =
    updateInfo?.matchedAsset?.downloadUrl ||
    updateInfo?.releaseUrl ||
    RELEASES_PAGE_URL;
  const fileName = updateInfo?.matchedAsset?.name || "FF2E-Builder-Update";

  if (isElectronDesktop() && updateInfo?.matchedAsset?.downloadUrl) {
    let unsub = null;
    if (typeof onProgress === "function" && window.ff2eUpdater.onDownloadProgress) {
      unsub = window.ff2eUpdater.onDownloadProgress(onProgress);
    }
    try {
      const result = await window.ff2eUpdater.downloadAndLaunchAsset({
        url,
        fileName
      });
      return result;
    } finally {
      if (typeof unsub === "function") unsub();
    }
  }

  if (typeof window !== "undefined") {
    if (window.ff2eUpdater?.openExternal) {
      await window.ff2eUpdater.openExternal(url);
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }
  return { ok: true, openedInBrowser: true };
}
