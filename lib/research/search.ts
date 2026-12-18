export interface SearchResult {
  title: string;
  url: string;
  content: string;
  score: number;
  publishedDate?: string | null;
}

export interface SearchResponse {
  provider: string;
  query: string;
  results: SearchResult[];
}

export interface SearchProvider {
  name: string;
  search(
    query: string,
    maxResults?: number,
    includeDomains?: string[]
  ): Promise<SearchResponse>;
}

const tavilyProvider: SearchProvider = {
  name: "tavily",

  async search(query, maxResults = 5, includeDomains) {
    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) throw new Error("Tavily configuration unavailable");

    const payload: Record<string, unknown> = {
      query: query.slice(0, 300),
      topic: "general",
      search_depth: "basic",
      max_results: Math.min(Math.max(maxResults, 1), 5),
      include_answer: false,
      include_images: false,
    };

    if (includeDomains?.length) {
      payload.include_domains = includeDomains.slice(0, 5);
    }

    let res: Response;

    try {
      res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      });
    } catch {
      throw new Error("Tavily request timed out or network failed");
    }

    if (!res.ok) {
      if (res.status === 429) {
        throw new Error("TAVILY_QUOTA_LIMIT");
      }
      if (res.status >= 500) {
        throw new Error("Tavily service unavailable");
      }
      throw new Error(`Tavily request rejected (${res.status})`);
    }

    let data: unknown;

    try {
      data = await res.json();
    } catch {
      throw new Error("Invalid response from Tavily");
    }

    const rawResults =
      data && typeof data === "object" &&
      Array.isArray((data as Record<string, unknown>).results)
        ? (data as { results: unknown[] }).results
        : [];

    const results: SearchResult[] = rawResults
      .slice(0, 5)
      .filter(
        (item): item is Record<string, unknown> =>
          !!item && typeof item === "object"
      )
      .map((item) => ({
        title: String(item.title ?? ""),
        url: String(item.url ?? ""),
        content: String(item.content ?? ""),
        score: Number(item.score ?? 0),
        publishedDate:
          typeof item.published_date === "string"
            ? item.published_date
            : null,
      }));

    return { provider: "tavily", query, results };
  },
};

export function getSearchProvider(): SearchProvider {
  return tavilyProvider;
}
