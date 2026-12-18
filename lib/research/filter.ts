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

// Exact publisher families maintained by the application. A match identifies
// the domain family, not the authenticity or accuracy of an individual page.
const KNOWN_PRIMARY_DOMAINS = [
  "openai.com",
  "anthropic.com",
  "ai.google.dev",
  "cloud.google.com",
  "deepmind.google",
  "groq.com",
  "mistral.ai",
  "cohere.com",
  "perplexity.ai",
];

export type SourceType = "likely-official" | "other-publisher";
export type AuthorityClass =
  | "known-primary-domain"
  | "government-domain-hint"
  | "academic-domain-hint"
  | "other-publisher";

export interface CleanSearchResult extends SearchResult {
  domain: string;
  sourceType: SourceType;
  authorityClass: AuthorityClass;
}

export function hostOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

export function classifyAuthority(url: string): AuthorityClass {
  const host = hostOf(url);
  if (!host) return "other-publisher";

  if (KNOWN_PRIMARY_DOMAINS.some((domain) => hostMatches(host, domain))) {
    return "known-primary-domain";
  }

  if (
    host === "gov.in" || host.endsWith(".gov.in") ||
    host === "nic.in" || host.endsWith(".nic.in") ||
    host === "gov" || host.endsWith(".gov")
  ) {
    return "government-domain-hint";
  }

  if (host.endsWith(".edu") || host.endsWith(".ac.in")) {
    return "academic-domain-hint";
  }

  return "other-publisher";
}

/** Backward-compatible discovery hint. It is not proof of authority. */
export function isOfficial(url: string): boolean {
  const authority = classifyAuthority(url);
  return authority === "government-domain-hint" ||
    authority === "academic-domain-hint";
}

function siteKey(host: string): string {
  const parts = host.split(".");
  const suffix = parts.slice(-2).join(".");
  const lastThree = parts.slice(-3).join(".");
  return MULTI_PART_SUFFIXES.includes(suffix) ? lastThree : suffix;
}

/** Stable publisher family; known providers collapse all subdomains to their registered family. */
export function publisherKey(url: string): string | null {
  const host = hostOf(url);
  if (!host) return null;
  return (
    KNOWN_PRIMARY_DOMAINS.find((domain) => hostMatches(host, domain)) ??
    siteKey(host)
  );
}

function isBlocked(url: string): boolean {
  const host = hostOf(url);
  if (!host) return true;
  return BLOCKED_DOMAINS.some((domain) => hostMatches(host, domain));
}

function canonicalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";

    for (const key of [...url.searchParams.keys()]) {
      const lower = key.toLowerCase();
      if (
        lower.startsWith("utm_") ||
        ["gclid", "fbclid", "mc_cid", "mc_eid", "ref", "source"].includes(lower)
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
    const content = result.content.replace(/\s+/g, " ").trim().slice(0, 6000);
    if (!title || !content) continue;

    const authorityClass = classifyAuthority(normalizedUrl);
    candidates.push({
      title,
      url: normalizedUrl,
      content,
      score,
      publishedDate: result.publishedDate ?? null,
      contentType: result.contentType ?? "search-snippet",
      domain,
      authorityClass,
      sourceType: isOfficial(normalizedUrl) ? "likely-official" : "other-publisher",
    });
  }

  const authorityWeight: Record<AuthorityClass, number> = {
    "known-primary-domain": 0.16,
    "government-domain-hint": 0.12,
    "academic-domain-hint": 0.08,
    "other-publisher": 0,
  };

  candidates.sort(
    (a, b) =>
      (b.score + authorityWeight[b.authorityClass]) -
      (a.score + authorityWeight[a.authorityClass])
  );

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
