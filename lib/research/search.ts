export interface SearchResult {
  title: string;
  url: string;
  content: string;
  score: number;
  publishedDate?: string | null;
  contentType?: "search-snippet" | "extracted-page";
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

    const includeRawContent = process.env.TAVILY_INCLUDE_RAW_CONTENT === "true";
    const payload: Record<string, unknown> = {
      query: query.slice(0, 300),
      topic: "general",
      search_depth: "basic",
      max_results: Math.min(Math.max(maxResults, 1), 5),
      include_answer: false,
      include_images: false,
      // Raw extraction is opt-in because Tavily may charge per page read.
      include_raw_content: includeRawContent ? "markdown" : false,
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
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
    } catch {
      throw new Error("Tavily request timed out or network failed");
    }

    if (!res.ok) {
      if (res.status === 429) throw new Error("TAVILY_QUOTA_LIMIT");
      if (res.status >= 500) throw new Error("Tavily service unavailable");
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
      .map((item) => {
        const rawContent =
          typeof item.raw_content === "string" ? item.raw_content.trim() : "";
        const snippet =
          typeof item.content === "string" ? item.content.trim() : "";
        const extracted = rawContent.length > 0;

        return {
          title: String(item.title ?? "").slice(0, 240),
          url: String(item.url ?? ""),
          content: (extracted ? rawContent : snippet).slice(0, 6000),
          score: Number(item.score ?? 0),
          publishedDate:
            typeof item.published_date === "string"
              ? item.published_date
              : null,
          contentType: extracted ? "extracted-page" : "search-snippet",
        };
      });

    return { provider: "tavily", query, results };
  },
};

export function getSearchProvider(): SearchProvider {
  return tavilyProvider;
}
