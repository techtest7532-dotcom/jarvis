export interface SearchResult {
  title: string;
  url: string;
  content: string;
  score: number;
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
      search_depth: "basic",
      max_results: Math.min(Math.max(maxResults, 1), 5),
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
      if (res.status === 429) throw new Error("Tavily quota or rate limit reached");
      if (res.status >= 500) throw new Error("Tavily service unavailable");
      throw new Error(`Tavily request rejected (${res.status})`);
    }

    let data: any;

    try {
      data = await res.json();
    } catch {
      throw new Error("Invalid response from Tavily");
    }

    const results: SearchResult[] = (Array.isArray(data.results) ? data.results : [])
      .slice(0, 5)
      .map((item: any) => ({
        title: String(item.title ?? ""),
        url: String(item.url ?? ""),
        content: String(item.content ?? ""),
        score: Number(item.score ?? 0),
      }));

    return { provider: "tavily", query, results };
  },
};

export function getSearchProvider(): SearchProvider {
  return tavilyProvider;
}
