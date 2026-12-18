import { contextPanel, issueTokens, type Usage } from "./context";
import { readFileSync } from "node:fs";
import { parseEdition } from "./edition";
import type { PackedFiling } from "./pack";
import { squash } from "./text";

const escape = Bun.escapeHTML;

function termChart(term: string, filings: PackedFiling[]) {
  const peers = new Set(filings.map((f) => f.ref.ticker)).size > 1;
  const literal = squash(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`,
    "gu",
  );
  const counts = new Map<string, number>();
  for (const { ref, text } of filings) {
    const key = peers ? ref.ticker : ref.filingDate;
    const body = squash(text.replace(/<\/?(?:filing|document)\b[^>]*>/g, " "));
    counts.set(
      key,
      (counts.get(key) ?? 0) + (body.match(pattern)?.length ?? 0),
    );
  }
  const rows = [...counts].sort(([a, x], [b, y]) =>
    peers ? y - x : b.localeCompare(a),
  );
  const max = Math.max(...counts.values());
  if (!max) return "";
  return `<figure>
    <figcaption class="label">The word count</figcaption>
    <h2>“${escape(term)}”</h2>
    <small>Mentions by ${peers ? "issuer" : "filing date"}${rows.length > 10 ? (peers ? " · top 10" : " · latest 10") : ""}</small>
    ${rows
      .slice(0, 10)
      .map(
        ([label, n]) =>
          `<div class="bar">${escape(label)}<span><i style="width:${(100 * n) / max}%"></i></span><b>${n}</b></div>`,
      )
      .join("")}
    <small>Literal matches across included documents, ignoring case. Filing lengths vary.</small>
  </figure>`;
}

export function newspaper(
  content: string,
  filings: PackedFiling[],
  model: string,
  usage: Usage | null,
  cover?: { webp: Buffer; alt: string },
) {
  const e = parseEdition(content, filings);
  const byId = new Map(filings.map((f) => [f.ref.accession, f]));
  const cite = (id: string) => {
    const { ticker, cik, filingDate, form } = byId.get(id)!.ref;
    const url = `https://www.sec.gov/Archives/edgar/data/${cik}/${id.replaceAll("-", "")}/${id}-index.html`;
    return `<a href="${escape(url)}">${escape(ticker)} · ${escape(form)} ↗<br>${escape(filingDate)}</a>`;
  };
  const omitted: string[] = [];
  const ledger = e.ledger
    .map(({ accession, finding, quote }) => {
      const q = squash(quote);
      const matches = q && squash(byId.get(accession)!.text).includes(q);
      if (quote && !matches) {
        omitted.push(accession);
        return "";
      }
      return `<tr><th scope="row">${cite(accession)}</th><td>${escape(finding)}
      ${matches ? `<q>${escape(quote)}</q>` : ""}</td></tr>`;
    })
    .join("");
  const date = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const css = readFileSync(new URL("./newspaper.css", import.meta.url), "utf8");
  const art = cover?.webp.toString("base64") ?? readFileSync(
    new URL("./brokers.webp", import.meta.url),
    "base64",
  );
  const size = filings.reduce((sum, f) => sum + f.tokens, 0);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(e.headline)} — The Crop Report</title><style>${css}</style></head>
<body>
<header>
  <div class="mast"><em>“A dollar says<br>you missed it.”</em><strong>The Crop Report</strong><em>Philadelphia<br>Price one dollar</em></div>
  <div class="strip label"><span>${date}</span><b>${filings.length} SEC filing${filings.length === 1 ? "" : "s"}</b><span class="issue-tokens">${usage ? issueTokens(usage) : `≈ ${size.toLocaleString("en-US")} filing tokens`}</span></div>
</header>
<main>
<section class="lead">
  <div><div class="label">The lead &nbsp; / &nbsp; ${escape(e.section)}</div>
  <h1>${escape(e.headline)}</h1><p>${escape(e.deck)}</p></div>
  <img width="900" height="600" alt="${escape(cover?.alt ?? "Two brokers examining an orange under a magnifier")}" src="data:image/webp;base64,${art}">
</section>
${usage ? contextPanel(usage, filings.map(f => ({ ticker: f.ref.ticker, tokens: f.tokens }))) :
  `<section class="refs" data-input="${size}" data-estimated="true"><small>Source material · SEC filings retrieved from EDGAR and linked reporting. Token estimate covers filing text only.</small></section>`}
<div class="columns">
<article>
  <div class="label">From the trading floor</div>
  ${e.story
    .map(
      (p) => `<section><h2>${escape(p.title)}</h2><p>${escape(p.body)}</p>
  <div class="refs">${p.sources.map(cite).join("")}${(p.news ?? []).map(
    ({ label, url }) => `<a href="${escape(url)}">${escape(label)} ↗</a>`,
  ).join("")}</div></section>`,
    )
    .join("")}
</article>
<aside>
  ${termChart(e.term, filings)}
  <section class="bet"><div class="label">The one-dollar wager</div>
  <h2>I'll take that bet.</h2><p>${escape(e.caseFor)}</p>
  <h2>Care to reconsider?</h2><p>${escape(e.caseAgainst)}</p></section>
  <section><div class="label">To settle the bet</div><p>${escape(e.watch)}</p></section>
</aside>
</div>
${
  ledger
    ? `<table><caption>The disclosure ledger</caption>
<thead><tr><th>SEC source</th><th>Finding &amp; supporting language</th></tr></thead>
<tbody>${ledger}</tbody></table>`
    : ""
}
</main>
<footer>THE CROP REPORT &nbsp; ◆ &nbsp; AI analysis by ${escape(model)}. Quoted excerpts matched against filing text. Interpretations and figures require independent review.</footer>
</body></html>`;
  return { html, omitted };
}
