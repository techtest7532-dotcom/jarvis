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
    .split("/")[0];

  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) ? host : null;
}

function fallbackPlan(topic: string): ResearchPlan {
  return {
    queries: [topic.slice(0, 150)],
    officialQuery: null,
    officialDomains: [],
  };
}

export async function planResearch(topic: string): Promise<ResearchPlan> {
  const today = new Date().toISOString().slice(0, 10);

  try {
    const text = await groqChat([
      {
        role: "system",
        content: `You are a search query planner. Date: ${today}.
Return ONLY JSON:
{"queries":["query 1","query 2"],"official_query":"query or empty","official_domains":["domain"]}

Rules:
- Exactly 2 short, distinct searches.
- Preserve the user's actual question and geographic context.
- For personal decisions, investigate costs and risks.
- Add a current official-source search when relevant.
- Only use domains you are confident exist.
- Never invent statistics or answers.`,
      },
      { role: "user", content: topic.slice(0, 200) },
    ], 500);

    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return fallbackPlan(topic);

    const obj = JSON.parse(match[0]);

    const queries = (Array.isArray(obj.queries) ? obj.queries : [])
      .filter((q: unknown) => typeof q === "string" && q.trim())
      .map((q: string) => q.trim().slice(0, 150))
      .slice(0, 2);

    const domains = (Array.isArray(obj.official_domains)
      ? obj.official_domains : [])
      .map(cleanDomain)
      .filter((d: string | null): d is string => d !== null)
      .slice(0, 5);

    const officialQuery =
      typeof obj.official_query === "string" && obj.official_query.trim()
        ? obj.official_query.trim().slice(0, 150)
        : null;

    if (!queries.length) return fallbackPlan(topic);

    return {
      queries,
      officialQuery: domains.length ? officialQuery : null,
      officialDomains: domains,
    };
  } catch {
    return fallbackPlan(topic);
  }
}
