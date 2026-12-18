import type { SearchResult } from "./search";

const BLOCKED_DOMAINS = [
  "facebook.com", "instagram.com", "tiktok.com", "pinterest.com",
  "twitter.com", "x.com", "quora.com", "threads.com", "threads.net",
  "scribd.com", "linkedin.com", "translate.google.com",
];

const MULTI_PART_SUFFIXES = [
  "co.uk", "org.uk", "com.au", "net.au", "co.in",
  "firm.in", "net.in", "org.in", "com.br", "co.nz",
];

export type SourceType =
  | "likely-official"
  | "other-publisher";

export interface CleanSearchResult extends SearchResult {
  domain: string;
  sourceType: SourceType;
}

export function hostOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (parsed.username || parsed.password) return null;
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function siteKey(host: string): string {
  const parts = host.split(".");
  const suffix = parts.slice(-2).join(".");
  const lastThree = parts.slice(-3).join(".");
  return MULTI_PART_SUFFIXES.includes(suffix) ? lastThree : suffix;
}

function isBlocked(url: string): boolean {
  const host = hostOf(url);
  if (!host) return true;

  return BLOCKED_DOMAINS.some(
    (domain) => host === domain || host.endsWith("." + domain)
  );
}

/**
 * Domain suffixes are discovery hints only. This does NOT verify
 * government ownership, academic status, or publisher authority.
 */
export function isOfficial(url: string): boolean {
  const host = hostOf(url);
  if (!host) return false;

  return (
    host === "gov.in" ||
    host.endsWith(".gov.in") ||
    host === "nic.in" ||
    host.endsWith(".nic.in") ||
    host === "gov" ||
    host.endsWith(".gov") ||
    host.endsWith(".edu") ||
    host.endsWith(".ac.in")
  );
}

function canonicalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;

    url.hash = "";

    for (const key of [...url.searchParams.keys()]) {
      if (
        key.toLowerCase().startsWith("utm_") ||
        ["gclid", "fbclid", "mc_cid", "mc_eid", "ref", "source"].includes(
          key.toLowerCase()
        )
      ) {
        url.searchParams.delete(key);
      }
    }

    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString();
  } catch {
    return null;
  }
}

export function cleanResults(
  results: SearchResult[],
  limit = 8
): CleanSearchResult[] {
  const seenUrls = new Set<string>();
  const candidates: CleanSearchResult[] = [];

  for (const result of results) {
    const domain = hostOf(result.url);
    const normalizedUrl = canonicalUrl(result.url);

    if (!domain || !normalizedUrl || isBlocked(result.url)) continue;
    if (seenUrls.has(normalizedUrl)) continue;
    seenUrls.add(normalizedUrl);

    const score = Number.isFinite(result.score)
      ? Math.min(Math.max(result.score, 0), 1)
      : 0;

    const title = result.title.replace(/\s+/g, " ").trim().slice(0, 180);
    const content = result.content.replace(/\s+/g, " ").trim().slice(0, 1800);

    if (!title || !content) continue;

    candidates.push({
      title,
      url: normalizedUrl,
      content,
      score,
      publishedDate: result.publishedDate ?? null,
      domain,
      sourceType: isOfficial(normalizedUrl)
        ? "likely-official"
        : "other-publisher",
    });
  }

  candidates.sort((a, b) => {
    const authorityA = a.sourceType === "likely-official" ? 0.08 : 0;
    const authorityB = b.sourceType === "likely-official" ? 0.08 : 0;
    return (b.score + authorityB) - (a.score + authorityA);
  });

  const selected: CleanSearchResult[] = [];
  const selectedSites = new Set<string>();
  const remaining: CleanSearchResult[] = [];

  for (const item of candidates) {
    const key = siteKey(item.domain);

    if (!selectedSites.has(key) && selected.length < limit) {
      selected.push(item);
      selectedSites.add(key);
    } else {
      remaining.push(item);
    }
  }

  return [...selected, ...remaining].slice(0, limit);
}
