// Sponsored sidebar card: ad feed, rotation, impressions/clicks and consent.
import { SponsoredBanner, SponsoredFeedAd } from "../types";
import { appendLog } from "./logs";
import { backend } from "@/compat";
import { consentAccept, consentBanner, consentChoices, consentIntro, sidebarSponsored, sidebarSponsoredBody, sidebarSponsoredBy, sidebarSponsoredCta, sidebarSponsoredFrame, sidebarSponsoredMedia, sidebarSponsoredMediaImg, sidebarSponsoredMediaText, sidebarSponsoredNote, sidebarSponsoredTitle, sidebarSponsoredUpgrade } from "../ui/elements";
import { getLaunchContextInstanceId } from "./instances";
import { getLauncherAccountApiBase } from "@/api/launcherAccount";
import { FPS_SHARING_HELP, getSettings, setSettings } from "./settings";
import { makeSwitch } from "../ui/controls";
import { hasPremium } from "./accounts";
import { normalizeHttpsUrl } from "../util/format";
import { state } from "../state";
import { uiState } from "../uiState";

export const SPONSORED_ROTATE_MS = 180_000;

export const SPONSORED_INDEX_KEY = "fishbattery.launcherSponsoredIndex";

export const ADS_API_BASE_PRIMARY = "https://fishbattery-auth-api-production.up.railway.app";

// Ads come only from the Fishbattery API (the configured account API, then the direct Railway
// address). A local API on localhost:3000 is tried in development builds only: in a release it
// would let any program on the player's PC listening on that port fill the ad slot.
export const ADS_API_BASES = [
  ...(import.meta.env.DEV ? ["http://localhost:3000"] : []),
  getLauncherAccountApiBase() || "",
  ADS_API_BASE_PRIMARY
].filter((v, i, a) => !!v && a.indexOf(v) === i);

// The last base that answered, but only if it is still one of the allowed ones (older versions
// could have remembered http://localhost:3000).
export function adsApiBases(): string[] {
  const resolved = String(localStorage.getItem("fishbattery.apiBaseResolved") || "").trim();
  const first = ADS_API_BASES.includes(resolved) ? [resolved] : [];
  return [...first, ...ADS_API_BASES].filter((v, i, a) => a.indexOf(v) === i);
}

export const LAUNCHER_AD_PLACEMENT = "launcher-sidebar";

export const DISCORD_INVITE_URL = "https://discord.gg/yT5zRsRXsf";

export const AD_PRIVACY_URL = "https://fishbattery.app/privacy";

// Has ads free subscription.
export function hasAdsFreeSubscription(): boolean {
  if (hasPremium()) return true;
  return !!state.launcherSubscription?.features?.adsFree;
}

export function getAdsConsent(): "unknown" | "granted" | "denied" {
  return getSettings().adsConsent || "unknown";
}

export function hasAdMeasurementConsent(): boolean {
  return getAdsConsent() === "granted";
}

// Should hide sponsored banner.
export async function shouldHideSponsoredBanner() {
  if (hasAdsFreeSubscription()) return true;
  if (uiState.busy) return true;
  if (uiState.latestDiagnosis?.severity === "critical") return true;
  const currentInstanceId = getLaunchContextInstanceId();
  if (!currentInstanceId) return false;
  try {
    return !!(await backend.launchIsRunning(currentInstanceId));
  } catch {
    return false;
  }
}

// Load sponsored banners from feed.
export async function loadSponsoredBannersFromFeed() {
  const previousId = String(uiState.sponsoredCurrentEntry?.id || "").trim();
  const apiBases = adsApiBases();
  const seen = new Set<string>();
  for (const base of apiBases) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(
        `${base}/v1/ads/feed?placement=${LAUNCHER_AD_PLACEMENT}&limit=5&sessionId=${encodeURIComponent(getAdEventSessionId())}`,
        {
        signal: controller.signal,
        cache: "no-store"
      }
      );
      clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json();
      const ads: SponsoredFeedAd[] = Array.isArray(json?.ads) ? json.ads : [];
      const launcherAds = ads.filter((ad) => {
        if (ad?.active === false) return false;
        if (!Array.isArray(ad?.placements)) return false;
        return ad.placements.includes(LAUNCHER_AD_PLACEMENT) || ad.placements.includes("launcher_sidebar");
      });
      const mapped = launcherAds
        .map((ad, idx) => ({
          id: String(ad.id || `ad-${idx}`).trim(),
          title: String(ad.title || "").trim(),
          body: String(ad.body || "").trim(),
          cta: String(ad.cta || "Learn more").trim(),
          media: String(ad.media || "Sponsor").trim(),
          partner: String(ad.partner || "Partner").trim(),
          imageUrl: String(ad.imageUrl || "").trim() || null,
          mediaBg: String(ad.mediaBg || "").trim() || null,
          embedUrl: normalizeHttpsUrl(String(ad.embedUrl || "")),
          impressionUrl: normalizeHttpsUrl(String(ad.impressionUrl || "")),
          clickUrl: normalizeHttpsUrl(String(ad.clickUrl || "")),
          link: normalizeHttpsUrl(String(ad.link || "")) || ""
        }))
        .filter((ad) => {
          const hasDirectAdEmbed = !!ad.embedUrl;
          const hasCardFallback = !!ad.title && !!ad.body && !!ad.link;
          if (!hasDirectAdEmbed && !hasCardFallback) return false;
          if (seen.has(ad.id || "")) return false;
          seen.add(ad.id || "");
          return true;
        });
      if (mapped.length) {
        localStorage.setItem("fishbattery.apiBaseResolved", base);
        uiState.sponsoredBanners = mapped;
        const preservedIndex = previousId ? mapped.findIndex((x) => String(x.id || "").trim() === previousId) : -1;
        uiState.sponsoredIndex = preservedIndex >= 0 ? preservedIndex : 0;
        uiState.sponsoredCurrentEntry = mapped[uiState.sponsoredIndex] || mapped[0] || null;
        uiState.sponsoredCurrentLink = uiState.sponsoredCurrentEntry?.link || mapped[0].link || "";
        localStorage.setItem(SPONSORED_INDEX_KEY, String(uiState.sponsoredIndex));
        return;
      }
    } catch {
      // try next api base
    }
  }
  uiState.sponsoredBanners = [];
  uiState.sponsoredCurrentEntry = null;
  uiState.sponsoredCurrentLink = "";
}

export function getAdEventSessionId(): string {
  const key = "fishbattery.ads.sessionId";
  let value = String(localStorage.getItem(key) || "").trim().toLowerCase();
  if (!/^[a-z0-9_-]{8,128}$/.test(value)) {
    value = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(key, value);
  }
  return value;
}

export async function postLauncherAdEvent(eventType: "impression" | "click", campaignId: string) {
  const id = String(campaignId || "").trim().toLowerCase();
  if (!id) return;
  const apiBases = adsApiBases();
  const payload = {
    eventType,
    campaignId: id,
    placement: LAUNCHER_AD_PLACEMENT,
    pagePath: "/launcher",
    sessionId: getAdEventSessionId(),
    referrerHost: ""
  };
  for (const base of apiBases) {
    try {
      const response = await fetch(`${base}/v1/ads/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!response.ok) continue;
      localStorage.setItem("fishbattery.apiBaseResolved", base);
      return;
    } catch {
      // try next base
    }
  }
}

export function isSponsoredBannerActivelyRenderable() {
  if (!sidebarSponsored) return false;
  if (document.visibilityState !== "visible") return false;
  const style = window.getComputedStyle(sidebarSponsored);
  if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity || "1") <= 0) {
    return false;
  }
  const rect = sidebarSponsored.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  if (rect.bottom <= 0 || rect.right <= 0) return false;
  if (rect.top >= window.innerHeight || rect.left >= window.innerWidth) return false;
  return true;
}

export function maybeTrackSponsoredImpression(entry: SponsoredBanner | null) {
  if (!hasAdMeasurementConsent() || !entry?.id) return;
  if (!isSponsoredBannerActivelyRenderable()) return;
  if (uiState.sponsoredLastImpressionId === entry.id) return;
  uiState.sponsoredLastImpressionId = entry.id;
  appendLog(`[sponsored] Impression: ${entry.id}`);
  void postLauncherAdEvent("impression", entry.id);
}

// Render sponsored banner state.
export async function renderSponsoredBannerState(advance = false) {
  if (!sidebarSponsored) return;
  if (
    !sidebarSponsoredTitle ||
    !sidebarSponsoredBody ||
    !sidebarSponsoredMediaText ||
    !sidebarSponsoredBy ||
    !sidebarSponsoredMedia ||
    !sidebarSponsoredFrame ||
    !sidebarSponsoredMediaImg ||
    !sidebarSponsoredCta ||
    !sidebarSponsoredNote
  ) {
    return;
  }
  if (hasAdsFreeSubscription()) {
    sidebarSponsored.style.display = "none";
    renderConsentBannerState();
    return;
  }
  sidebarSponsored.style.display = "";
  sidebarSponsoredNote.style.display = "";
  sidebarSponsoredUpgrade.style.display = "";

  if (!uiState.sponsoredBanners.length) {
    sidebarSponsoredBy.textContent = "";
    sidebarSponsoredTitle.textContent = "No sponsored content right now";
    sidebarSponsoredBody.textContent = "Ads help us maintain the launcher. Check back soon.";
    sidebarSponsoredNote.style.display = "none";
    sidebarSponsoredMediaText.textContent = "Your ad here";
    sidebarSponsoredMedia.classList.remove("hasEmbed");
    sidebarSponsoredMedia.classList.remove("hasImage");
    sidebarSponsoredMedia.style.background = "";
    if (sidebarSponsoredFrame.src) sidebarSponsoredFrame.src = "about:blank";
    sidebarSponsoredMediaImg.removeAttribute("src");
    sidebarSponsoredCta.style.display = "none";
    return;
  }

  const hide = await shouldHideSponsoredBanner();
  sidebarSponsored.style.display = hide ? "none" : "";
  if (hide) return;

  const currentId = String(uiState.sponsoredCurrentEntry?.id || "").trim();
  const currentIndexById = currentId
    ? uiState.sponsoredBanners.findIndex((item) => String(item.id || "").trim() === currentId)
    : -1;
  if (currentIndexById >= 0) {
    uiState.sponsoredIndex = currentIndexById;
    uiState.sponsoredCurrentEntry = uiState.sponsoredBanners[currentIndexById];
  } else if (!uiState.sponsoredCurrentEntry) {
    uiState.sponsoredIndex = Math.max(0, Math.min(uiState.sponsoredIndex, uiState.sponsoredBanners.length - 1));
    uiState.sponsoredCurrentEntry = uiState.sponsoredBanners[uiState.sponsoredIndex];
  } else if (advance && uiState.sponsoredBanners.length > 1) {
    uiState.sponsoredIndex = (uiState.sponsoredIndex + 1) % uiState.sponsoredBanners.length;
    uiState.sponsoredCurrentEntry = uiState.sponsoredBanners[uiState.sponsoredIndex];
    localStorage.setItem(SPONSORED_INDEX_KEY, String(uiState.sponsoredIndex));
  }
  const entry = uiState.sponsoredCurrentEntry;
  if (!entry) return;
  const hasEmbed = hasAdMeasurementConsent() && !!entry.embedUrl;
  sidebarSponsoredTitle.textContent = entry.title || "Sponsored";
  sidebarSponsoredBody.textContent = entry.body || "Sponsored content";
  sidebarSponsoredMediaText.textContent = entry.media || "Sponsor";
  sidebarSponsoredBy.textContent = entry.partner || "Partner";
  if (hasEmbed && entry.embedUrl) {
    sidebarSponsoredMedia.classList.add("hasEmbed");
    if (sidebarSponsoredFrame.src !== entry.embedUrl) sidebarSponsoredFrame.src = entry.embedUrl;
  } else {
    sidebarSponsoredMedia.classList.remove("hasEmbed");
    if (sidebarSponsoredFrame.src) sidebarSponsoredFrame.src = "about:blank";
  }
  if (entry.imageUrl) {
    sidebarSponsoredMediaImg.src = entry.imageUrl;
    sidebarSponsoredMedia.classList.add("hasImage");
    if (entry.mediaBg) sidebarSponsoredMedia.style.background = entry.mediaBg;
  } else {
    sidebarSponsoredMediaImg.removeAttribute("src");
    sidebarSponsoredMedia.classList.remove("hasImage");
    sidebarSponsoredMedia.style.background = "";
  }
  const ctaText = entry.cta || "Learn more";
  const ctaTarget = String(entry.link || "").trim();
  sidebarSponsoredCta.style.display = ctaTarget ? "" : "none";
  sidebarSponsoredCta.textContent = ctaText;
  uiState.sponsoredCurrentLink = ctaTarget;
  maybeTrackSponsoredImpression(entry);
}

// The first-start screen ("Before you play") asks each choice until it is answered: players who
// answered the advertising question before FPS sharing existed see it once more, for FPS only.
function consentQuestions() {
  return {
    fps: getSettings().fpsSharing === "unknown",
    ads: !hasAdsFreeSubscription() && getAdsConsent() === "unknown"
  };
}

let consentSwitches: { fps?: HTMLInputElement; ads?: HTMLInputElement } = {};

function consentChoice(title: string, help: string) {
  const row = document.createElement("div");
  row.className = "consentChoice";
  const strong = document.createElement("strong");
  strong.textContent = title;
  // Both start off: nothing is shared or measured until the player turns it on.
  const sw = makeSwitch(false, () => {});
  const p = document.createElement("p");
  p.textContent = help;
  row.append(strong, sw, p);
  consentChoices.appendChild(row);
  return sw.querySelector("input") as HTMLInputElement;
}

export function renderConsentBannerState() {
  if (!consentBanner) return;
  const q = consentQuestions();
  const show = q.fps || q.ads;
  consentBanner.classList.toggle("hidden", !show);
  if (!show) return;
  const key = `${q.fps}-${q.ads}`;
  if (consentChoices.dataset.key === key) return;
  consentChoices.dataset.key = key;
  consentChoices.innerHTML = "";
  consentSwitches = {};
  if (q.fps) consentSwitches.fps = consentChoice("Share FPS from modpacks", FPS_SHARING_HELP);
  if (q.ads) {
    consentSwitches.ads = consentChoice(
      "Advertising cookies",
      "Measure how sponsored cards perform. Sponsored cards still show without them."
    );
  }
  const both = q.fps && q.ads;
  consentAccept.textContent = both ? "Allow both" : "Allow";
  consentIntro.textContent = both
    ? "Choose what Fishbattery may use. You can change both later in Settings → General."
    : "Choose whether Fishbattery may use this. You can change it later in Settings → General.";
}

/** Saves the first-start choices. Returns true when advertising cookies were just allowed. */
export function answerConsent(allowAll: boolean): boolean {
  const q = consentQuestions();
  const patch: { fpsSharing?: "granted" | "denied"; adsConsent?: "granted" | "denied" } = {};
  if (q.fps) patch.fpsSharing = allowAll || consentSwitches.fps?.checked ? "granted" : "denied";
  if (q.ads) patch.adsConsent = allowAll || consentSwitches.ads?.checked ? "granted" : "denied";
  setSettings(patch);
  renderConsentBannerState();
  return patch.adsConsent === "granted";
}

export function ensureSponsoredRotation() {
  if (uiState.sponsoredRotateTimer != null) return;
  uiState.sponsoredRotateTimer = window.setInterval(() => {
    void (async () => {
      await loadSponsoredBannersFromFeed();
      await renderSponsoredBannerState();
    })();
  }, SPONSORED_ROTATE_MS);
}
