import { groqChat } from "./groq";

export interface ResearchPlan {
  queries: string[];
  officialQuery: string | null;
  officialDomains: string[];
}

function cleanDomain(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const host = value.trim().toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0]
    .split(":")[0];

  if (
    host.length > 253 ||
    !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)
  ) return null;

  return host;
}

function fallbackPlan(topic: string): ResearchPlan {
  return {
    queries: [topic.trim().slice(0, 150)],
    officialQuery: null,
    officialDomains: [],
  };
}

export async function planResearch(topic: string): Promise<ResearchPlan> {
  const safeTopic = topic.trim().slice(0, 200);
  const today = new Date().toISOString().slice(0, 10);

  try {
    const text = await groqChat([
      {
        role: "system",
        content: `You are a search query planner. Date: ${today}.
Return ONLY valid JSON:
{"queries":["query 1","query 2"],"official_query":"query or empty","official_domains":["domain"]}

Rules:
- Generate at most 2 distinct, complementary search queries.
- Query 1 should directly investigate the user's question.
- Query 2 should investigate a different important angle, such as risks, costs, evidence, or comparisons.
- Preserve the user's exact geographic and time context.
- Do not add a current-date restriction unless the question needs current information.
- Add an official-source search only when a relevant official source is reasonably identifiable.
- Only use plausible, relevant domains. Never invent a domain.
- Do not answer the research question.
- Keep queries concise.`,
      },
      { role: "user", content: safeTopic },
    ], 500);

    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return fallbackPlan(safeTopic);

    const obj = JSON.parse(match[0]);

    const rawQueries = Array.isArray(obj.queries) ? obj.queries : [];
    const seenQueries = new Set<string>();

    const queries = rawQueries
      .filter((q: unknown): q is string =>
        typeof q === "string" && q.trim().length >= 3
      )
      .map((q: string) => q.trim().replace(/\s+/g, " ").slice(0, 150))
      .filter((q: string) => {
        const key = q.toLowerCase();
        if (seenQueries.has(key)) return false;
        seenQueries.add(key);
        return true;
      })
      .slice(0, 2);

    const rawDomains: unknown[] = Array.isArray(obj.official_domains)
      ? obj.official_domains
      : [];

    const domains = [...new Set(
      rawDomains
        .map(cleanDomain)
        .filter((d: string | null): d is string => d !== null)
    )].slice(0, 5);

    const officialQuery =
      typeof obj.official_query === "string" &&
      obj.official_query.trim().length >= 3
        ? obj.official_query.trim().replace(/\s+/g, " ").slice(0, 150)
        : null;

    if (!queries.length) return fallbackPlan(safeTopic);

    return {
      queries,
      officialQuery: domains.length ? officialQuery : null,
      officialDomains: domains,
    };
  } catch {
    return fallbackPlan(safeTopic);
  }
}
