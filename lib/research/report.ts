import { groqChat } from "./groq";
import { isOfficial } from "./filter";
import type { SearchResult } from "./search";

function validateReportCitations(text: string, sourceCount: number): void {
  const citations = Array.from(
    text.matchAll(/\[(\d+)\]/g),
    (match) => Number(match[1])
  );

  if (
    citations.length === 0 ||
    citations.some((number) => number < 1 || number > sourceCount)
  ) {
    throw new Error("Research report contains missing or invalid source citations");
  }

  const findings = text.match(
    /## Findings[\s\S]*?(?=\n## |$)/
  )?.[0];

  if (findings) {
    const bullets = findings
      .split("\n")
      .filter((line) => /^\s*[-*]\s+/.test(line));

    if (
      bullets.some(
        (line) => !/\[\d+\]/.test(line)
      )
    ) {
      throw new Error("A research finding is missing its source citation");
    }
  }

  const summary = text.match(
    /## Summary[\s\S]*?(?=\n## |$)/
  )?.[0];

  if (summary) {
    const summaryBullets = summary
      .split("\n")
      .filter((line) => /^\s*[-*]\s+/.test(line));

    if (
      summaryBullets.length === 0 ||
      summaryBullets.some((line) => !/\[\d+\]/.test(line))
    ) {
      throw new Error("A summary bullet is missing its source citation");
    }
  }
}

export async function writeReport(
  topic: string,
  sources: SearchResult[]
): Promise<string> {
  if (!sources.length) {
    throw new Error("Cannot write a report without sources");
  }

  const today = new Date().toISOString().slice(0, 10);
  const likelyOfficialCount = sources.filter((s) => isOfficial(s.url)).length;

  const sourceBlock = sources
    .map((s, i) => {
      const label = isOfficial(s.url)
        ? "LIKELY OFFICIAL DOMAIN - AUTHORITY NOT VERIFIED"
        : "OTHER PUBLISHER - AUTHORITY NOT VERIFIED";

      return [
        `[${i + 1}] ${label}`,
        `Title: ${s.title}`,
        `Domain: ${new URL(s.url).hostname}`,
        `URL: ${s.url}`,
        `Published date: ${s.publishedDate || "Not supplied by search provider"}`,
        `Search relevance score: ${Number.isFinite(s.score) ? s.score.toFixed(3) : "unknown"}`,
        `Search snippet (not necessarily full page): ${s.content}`,
      ].join("\n");
    })
    .join("\n\n");

  const system = `You are JARVIS, a careful evidence analyst. Today's date is ${today}.

Use ONLY the supplied search results. You have NOT necessarily read the full webpages. Treat snippets as incomplete evidence.

RESEARCH RULES:
1. Answer the user's actual question first. Preserve its scope, location, timeframe and constraints.
2. Every factual sentence in Summary and every bullet in Findings MUST end with one or more citations such as [1] or [2][3].
3. Cite only sources that actually contain evidence for the statement. A source mentioning the topic is not automatically support.
4. Never invent facts, dates, figures, quotations, URLs, publisher identities or source contents.
5. Copy numerical values and units exactly. Do not calculate, convert or silently reconcile conflicting numbers.
6. Separate observed facts, estimates, targets, forecasts and opinions.
7. A domain suffix is NOT proof of government or academic authority. The label "LIKELY OFFICIAL DOMAIN" is only a search clue. Do not call a source official unless the supplied title/snippet establishes the publisher and its authority.
8. Identify commercial conflicts only when the supplied information supports that conclusion. Do not assume every non-government publisher is a seller.
9. Identify sources that are outdated, incomplete, promotional, secondary, or based on unsupported claims when evidence permits.
10. Explain contradictions explicitly. If they cannot be resolved from the supplied snippets, say so.
11. Never imply that search snippets are complete webpages or that you independently verified a claim.
12. Confidence must reflect evidence quality, relevance, source independence, recency and agreement. With no clearly authoritative primary source for a critical rule/number, confidence cannot be High.
13. If evidence is insufficient, say what is missing instead of filling gaps with general knowledge.

There are ${sources.length} sources; ${likelyOfficialCount} have likely official/academic domain suffixes. This count is a heuristic, NOT a verified authority count.

FORMAT (Markdown):
## Summary
Answer the actual question in 2-4 concise bullet points. Every factual bullet MUST end with citation(s), such as [1] or [2][3]. Do not write uncited prose in Summary. If evidence is insufficient, say so with citations.

## Findings
- One evidence-based finding per bullet, with citation(s).
- Include dates, units and conditions exactly as supplied.

## Conflicts or weak evidence
- Explain conflicting evidence, missing context, possible bias and source limitations.
- If none can be established, say "No clear conflict identified in the supplied snippets."

## Unverified / assumptions
- List important unknowns and assumptions. Do not present them as facts.

## Verdict
Give a conditional answer, not a blanket recommendation. State confidence: High / Medium / Low and explain why.

## What to verify next
- List the most important facts to confirm from primary sources or full documents.`;

  const raw = await groqChat(
    [
      { role: "system", content: system },
      {
        role: "user",
        content: `Research question: ${topic.slice(0, 200)}\n\nSOURCE MATERIAL:\n${sourceBlock}`,
      },
    ],
    5000
  );

  const text = raw.replace(/【(\d+)】/g, "[$1]").trim();
  validateReportCitations(text, sources.length);

  const list = sources
    .map((s, i) => {
      const date = s.publishedDate ? ` | Published: ${s.publishedDate}` : "";
      const label = isOfficial(s.url) ? "Likely official-domain" : "Other publisher";
      return `[${i + 1}] ${s.title} (${label}; ${s.url})${date}`;
    })
    .join("\n");

  return `${text}\n\n## Sources\n${list}`;
}
