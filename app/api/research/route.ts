import { NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/security/requireSameOrigin";
import {
  readJsonLimited,
  RequestBodyTooLargeError,
} from "@/lib/security/readJsonLimited";
import { rateLimit } from "@/lib/security/rateLimit";
import { requireUser } from "@/lib/supabase/require-user";
import { getSearchProvider } from "@/lib/research/search";
import type { SearchResponse } from "@/lib/research/search";
import { planResearch } from "@/lib/research/planner";
import { cleanResults } from "@/lib/research/filter";
import { writeReport } from "@/lib/research/report";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
};

function response(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: PRIVATE_HEADERS,
  });
}

function validateTopic(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const topic = value.trim();
  return topic.length >= 3 && topic.length <= 200 ? topic : null;
}

async function collect(topic: string, withReport: boolean) {
  const plan = await planResearch(topic);
  const provider = getSearchProvider();

  const searches: Promise<SearchResponse>[] = plan.queries
    .slice(0, 2)
    .map((query) => provider.search(query, 5));

  if (plan.officialQuery && plan.officialDomains.length > 0) {
    searches.push(
      provider.search(
        plan.officialQuery,
        4,
        plan.officialDomains
      ).catch((): SearchResponse => ({
        provider: provider.name,
        query: plan.officialQuery!,
        results: [],
      }))
    );
  }

  const responses = await Promise.all(searches);
  const sources = cleanResults(
    responses.flatMap((item) => item.results),
    8
  );

  let report: string | null = null;
  let reportStatus: "completed" | "not_requested" | "unavailable" =
    withReport ? "unavailable" : "not_requested";

  if (withReport && sources.length > 0) {
    try {
      report = await writeReport(topic, sources);
      reportStatus = "completed";
    } catch (error) {
      console.error("[JARVIS] report generation failed:", String(error));
    }
  }

  return {
    topic,
    plan,
    creditsUsed: searches.length,
    sources,
    report,
    reportStatus,
    sourceCount: sources.length,
  };
}

async function authorize(req: Request) {
  const auth = await requireUser(req);

  if (!auth) {
    return { error: response({ error: "Unauthorized" }, 401) };
  }

  if (!rateLimit(`research:${auth.user.id}`, 5, 60_000)) {
    return {
      error: response(
        { error: "Research limit reached. Please try again later." },
        429
      ),
    };
  }

  return { auth };
}

export async function POST(req: Request) {
  if (!requireSameOrigin(req)) {
    return response({ error: "Forbidden" }, 403);
  }

  let body: unknown;

  try {
    body = await readJsonLimited(req, 8 * 1024);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return response({ error: "Request too large" }, 413);
    }
    return response({ error: "Invalid JSON request" }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return response({ error: "Invalid request body" }, 400);
  }

  const payload = body as {
    topic?: unknown;
    report?: unknown;
  };

  const topic = validateTopic(payload.topic);

  if (!topic) {
    return response(
      { error: "topic must be 3-200 characters" },
      400
    );
  }

  if (
    payload.report !== undefined &&
    typeof payload.report !== "boolean"
  ) {
    return response({ error: "Invalid report option" }, 400);
  }

  try {
    const access = await authorize(req);
    if ("error" in access) return access.error;

    const data = await collect(topic, payload.report !== false);
    return response(data);
  } catch (error) {
    console.error("[JARVIS] research failed:", String(error));
    return response(
      { error: "Research service temporarily unavailable" },
      502
    );
  }
}

export async function GET(req: Request) {
  const origin = req.headers.get("origin");

  if (origin && !requireSameOrigin(req)) {
    return response({ error: "Forbidden" }, 403);
  }

  const params = new URL(req.url).searchParams;
  const topic = validateTopic(params.get("topic"));

  if (!topic) {
    return response(
      { error: "Use ?topic=your-topic (3-200 characters)" },
      400
    );
  }

  try {
    const access = await authorize(req);
    if ("error" in access) return access.error;

    const data = await collect(topic, params.get("report") === "1");

    if (params.get("format") === "text" && data.report) {
      return new Response(data.report, {
        headers: {
          ...PRIVATE_HEADERS,
          "Content-Type": "text/plain; charset=utf-8",
        },
      });
    }

    return response(data);
  } catch (error) {
    console.error("[JARVIS] research failed:", String(error));
    return response(
      { error: "Research service temporarily unavailable" },
      502
    );
  }
}
