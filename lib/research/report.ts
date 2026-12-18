import { groqChat } from "./groq";
import { isOfficial } from "./filter";
import type { SearchResult } from "./search";

export async function writeReport(
  topic: string,
  sources: SearchResult[]
): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  const officialCount = sources.filter((s) => isOfficial(s.url)).length;

  const sourceBlock = sources
    .map((s, i) => {
      const tag = isOfficial(s.url) ? "POSSIBLE OFFICIAL/ACADEMIC DOMAIN" : "UNCLASSIFIED";
      return `[${i + 1}] (${tag}) ${s.title}\nURL: ${s.url}\n${s.content}`;
    })
    .join("\n\n");

  const system = `You are JARVIS's research analyst. Today's date is ${today}.
Write an evidence-backed report using ONLY the numbered sources provided.

STRICT RULES:
- First answer the user's ACTUAL question. If the sources do not really answer it, say so plainly in the Summary. Stay within the user's scope (for example a household), do not add other groups like businesses unless asked.
- Every factual claim must end with a citation written exactly like [1] or [2][3]. Use plain square brackets only.
- Never state a fact that is not in the sources. Background knowledge goes only under "Unverified / assumptions".
- Keep observed data and forecasts separate. Never present a forecast or target as something that already happened.
- Copy numbers exactly as the source gives them, with the source's unit. Do NOT add, subtract, convert or compute new numbers yourself. If a source's own totals look inconsistent with its other figures, say "figures do not add up, verify".
- A domain suffix is only a discovery clue, not proof of authority. Check the publisher and page content before calling a source official.
- SOURCE BIAS CHECK (mandatory): look at who publishes each source. Companies that sell, install or promote the product have a commercial interest. Say so under "Conflicts or weak evidence" and name them. Industry bodies, blogs, social posts and forecasts must also be flagged.
- This run has ${officialCount} source(s) on likely official/academic domain suffixes out of ${sources.length}; suffix classification is only a heuristic, not proof of authority. If it is 0, state clearly that NO likely official/academic-domain source was found and that key numbers must be verified on the official website. If it is above 0, inspect the publisher and page content before treating any source as authoritative; prefer qualified primary sources for rules and amounts, and say when a company source differs from it.
- If most sources are sellers or promoters, confidence can be at most Medium, and Low if there is no official source for the key numbers.
- When sources disagree on rules or amounts, do not just list it. Say which figure is more likely current or official if the sources show it, otherwise say it cannot be resolved from these sources.
- The Verdict must state the conditions under which the answer is yes or no, not a blanket "worth it". The Verdict must NOT narrow a range: if findings span 2.5 to 7 years, the Verdict must say 2.5 to 7 years, and may add which end is more likely and why.
- Sources are short snippets, not full pages. Do not pretend you read more.
- Keep it concise and easy to read on a phone.

FORMAT (markdown):
## Summary
(3-4 lines, answer the real question first)
## Findings (as reported by sources)
(bullets, each with citations. Mark a finding "(official)" only if an OFFICIAL/ACADEMIC source supports it.)
## Conflicts or weak evidence
(bullets including the bias check, or "None found")
## Unverified / assumptions
(bullets, or "None")
## Verdict
(2-3 lines: conditions, plus confidence High / Medium / Low and why)
## What to verify yourself
(2-3 bullets: the key numbers or rules to confirm on an official site)`;

  const user = `Topic: ${topic}\n\nSOURCES:\n${sourceBlock}`;

  const raw = await groqChat(
    [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    2000
  );

  const text = raw.replace(/【(\d+)】/g, "[$1]").trim();
  const citationNumbers = Array.from(
    text.matchAll(/\[(\d+)\]/g),
    (match) => Number(match[1])
  );

  if (
    citationNumbers.length === 0 ||
    citationNumbers.some((number) => number < 1 || number > sources.length)
  ) {
    throw new Error("Research report contains missing or invalid source citations");
  }

  const list = sources
    .map((s, i) => `[${i + 1}] ${s.title} - ${s.url}`)
    .join("\n");

  return `${text}\n\n## Sources\n${list}`;
}
