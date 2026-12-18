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

function hostOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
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

export function isOfficial(url: string): boolean {
  const host = hostOf(url);
  if (!host) return false;

  return (
    host === "gov.in" || host.endsWith(".gov.in") ||
    host === "nic.in" || host.endsWith(".nic.in") ||
    host === "gov" || host.endsWith(".gov") ||
    host.endsWith(".edu") || host.endsWith(".ac.in")
  );
}

export function cleanResults(
  results: SearchResult[],
  limit = 8
): SearchResult[] {
  const seenUrls = new Set<string>();
  const candidates: SearchResult[] = [];

  for (const result of results) {
    const host = hostOf(result.url);
    if (!host || isBlocked(result.url)) continue;

    const normalizedUrl = result.url.split("#")[0].replace(/\/$/, "");
    if (seenUrls.has(normalizedUrl)) continue;
    seenUrls.add(normalizedUrl);

    const score = Number.isFinite(result.score) ? result.score : 0;

    candidates.push({
      title: result.title.replace(/\s+/g, " ").trim().slice(0, 120),
      url: result.url,
      content: result.content.replace(/\s+/g, " ").trim().slice(0, 1200),
      score: score + (isOfficial(result.url) ? 0.15 : 0),
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  // First pass: one result per publisher.
  const selected: SearchResult[] = [];
  const selectedSites = new Set<string>();
  const remaining: SearchResult[] = [];

  for (const item of candidates) {
    const host = hostOf(item.url)!;
    const key = siteKey(host);

    if (!selectedSites.has(key) && selected.length < limit) {
      selected.push(item);
      selectedSites.add(key);
    } else {
      remaining.push(item);
    }
  }

  // Second pass: fill remaining slots if diversity is limited.
  return [...selected, ...remaining].slice(0, limit);
}
