import type { FilingDoc, FilingRef } from "./edgar";
import { fetchSubmission } from "./edgar";
import { estimateTokens, htmlToText, squash } from "./text";

export type PackedFiling = {
  ref: FilingRef;
  /** Documents kept, e.g. ["8-K", "EX-99.1"]. */
  docs: string[];
  text: string;
  tokens: number;
};

const TEXT_FILE = /\.(htm|html|txt)$/i;

function wanted(doc: FilingDoc, form: string): boolean {
  // Filings before 2001 are plain text with no <FILENAME>.
  if (doc.filename && !TEXT_FILE.test(doc.filename)) {
    return false;
  }
  const head = doc.body.trimStart().slice(0, 20);
  if (head.startsWith("<PDF>") || head.startsWith("begin ")) {
    return false;
  }
  if (doc.type === form || doc.type === `${form}/A`) {
    return true;
  }
  // Some 10-Ks (WFC, USB) only point to the annual report in EX-13 for risk factors and MD&A.
  if (form === "10-K" && doc.type.startsWith("EX-13")) {
    return true;
  }
  // An 8-K says little itself: the release, deck or letter is in EX-99.
  return form === "8-K" && doc.type.startsWith("EX-99");
}

export async function packFiling(ref: FilingRef): Promise<PackedFiling> {
  const all = await fetchSubmission(ref);
  const docs = all.filter((d) => wanted(d, ref.form));
  const parts = docs.map(
    (d) => `<document type="${d.type}">\n${htmlToText(d.body)}\n</document>`
  );
  const items = ref.items ? ` items="${ref.items}"` : "";
  const text = `<filing company="${ref.ticker}" accession="${ref.accession}" form="${ref.form}" filed="${ref.filingDate}"${items}>\n${parts.join("\n")}\n</filing>`;
  return {
    ref,
    docs: docs.map((d) => d.type),
    text,
    tokens: estimateTokens(text),
  };
}

export async function packAll(
  refs: FilingRef[],
  onProgress?: (done: number, total: number) => void
): Promise<PackedFiling[]> {
  const out: PackedFiling[] = Array.from({ length: refs.length });
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < refs.length) {
      const i = next++;
      const ref = refs[i];
      if (ref) {
        out[i] = await packFiling(ref);
        onProgress?.(++done, refs.length);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return out;
}

/** Newest filings first until the budget is full; returned oldest first. */
export function fitBudget(
  filings: PackedFiling[],
  budgetTokens: number
): { kept: PackedFiling[]; dropped: PackedFiling[] } {
  const newestFirst = filings.toSorted((a, b) =>
    b.ref.filingDate.localeCompare(a.ref.filingDate)
  );
  const kept: PackedFiling[] = [];
  const dropped: PackedFiling[] = [];
  let used = 0;
  for (const filing of newestFirst) {
    if (used + filing.tokens <= budgetTokens) {
      kept.push(filing);
      used += filing.tokens;
    } else {
      dropped.push(filing);
    }
  }
  kept.sort(
    (a, b) =>
      a.ref.ticker.localeCompare(b.ref.ticker) ||
      a.ref.filingDate.localeCompare(b.ref.filingDate)
  );
  return { kept, dropped };
}

export type QuoteCheck = {
  total: number;
  found: number;
  /** Quote in another filing than the one cited. */
  wrongFiling: number;
  /** Quotes with an ellipsis, matched piece by piece (the prompt forbids them). */
  withEllipsis: number;
  /** Quotes with no accession number after them or on their line: not checked. */
  uncited: number;
  missing: { accession: string; quote: string }[];
};

const ACCESSION = /\d{10}-\d{2}-\d{6}/g;
const CITED = /^\s*\[(?:[A-Z.-]{1,8},?\s+)?(\d{10}-\d{2}-\d{6})\]/;
const ELLIPSIS = /\.{3,}|\u2026|\[[^\]]*\]/;

/**
 * No model involved: every quote in the answer must be text of the filing it
 * cites. The citation is `"quote" [accession]`, or, as answers put them in
 * tables, any accession number on the same line. Ellipses split a quote into
 * pieces that must each be there.
 */
export function checkQuotes(
  answer: string,
  filings: PackedFiling[]
): QuoteCheck {
  const byAccession = new Map(
    filings.map((f) => [f.ref.accession, squash(f.text)])
  );
  const check: QuoteCheck = {
    total: 0,
    found: 0,
    wrongFiling: 0,
    withEllipsis: 0,
    uncited: 0,
    missing: [],
  };
  const flat = answer.replaceAll(/[\u201c\u201d]/g, '"');
  const body = flat.split(/^##+ Term check/im)[0] ?? "";
  for (const line of body.split("\n")) {
    const onLine = line.match(ACCESSION) ?? [];
    // Odd segments are inside double quotation marks.
    const segments = line.split('"');
    for (let i = 1; i < segments.length - 1; i += 2) {
      const quote = segments[i] ?? "";
      if (quote.length < 20 || quote.length > 800) {
        continue;
      }
      const pieces = quote
        .split(ELLIPSIS)
        .map(squash)
        .filter((p) => p.length >= 12);
      if (pieces.length === 0) {
        continue;
      }
      const direct = CITED.exec(segments[i + 1] ?? "")?.[1];
      const cited = direct ? [direct] : onLine;
      if (cited.length === 0) {
        check.uncited++;
        continue;
      }
      check.total++;
      if (ELLIPSIS.test(quote)) {
        check.withEllipsis++;
      }
      const inText = (text: string | undefined) =>
        text !== undefined && pieces.every((p) => text.includes(p));
      if (cited.some((accession) => inText(byAccession.get(accession)))) {
        check.found++;
      } else if ([...byAccession.values()].some(inText)) {
        check.wrongFiling++;
      } else {
        check.missing.push({ accession: cited[0] ?? "", quote });
      }
    }
  }
  return check;
}

export type TermCheck = {
  /** Company and term pairs the answer made a claim about. */
  total: number;
  correct: number;
  wrong: {
    term: string;
    ticker: string;
    claimed: "mention" | "absent";
  }[];
  /** Tickers in the answer's term lines that are not in the request. */
  unknownTickers: string[];
};

const TERM_LINE =
  /^\s*[-*]\s*"([^"]+)"\s*\|\s*mention(?:s|ed)?:\s*([^|]*)\|\s*absent:\s*(.*)$/gim;

/**
 * No model involved: "who mentions it, who does not" claims, which the answer
 * restates as `- "term" | mention: A, B | absent: C`, checked by searching
 * each company's filings for the term.
 */
export function checkTerms(answer: string, filings: PackedFiling[]): TermCheck {
  const byTicker = new Map<string, string>();
  for (const filing of filings) {
    const ticker = filing.ref.ticker;
    byTicker.set(
      ticker,
      `${byTicker.get(ticker) ?? ""} ${squash(filing.text)}`
    );
  }
  const check: TermCheck = {
    total: 0,
    correct: 0,
    wrong: [],
    unknownTickers: [],
  };
  const flat = answer.replaceAll(/[\u201c\u201d]/g, '"');
  const tickers = (list: string) =>
    list
      .split(/[,;\s]+/)
      .map((t) => t.trim().toUpperCase())
      .filter((t) => /^[A-Z][A-Z.-]{0,7}$/.test(t) && t !== "NONE");
  for (const match of flat.matchAll(TERM_LINE)) {
    const term = squash(match[1] ?? "");
    if (term.length < 3) {
      continue;
    }
    const claims: ["mention" | "absent", string[]][] = [
      ["mention", tickers(match[2] ?? "")],
      ["absent", tickers(match[3] ?? "")],
    ];
    for (const [claimed, list] of claims) {
      for (const ticker of list) {
        const text = byTicker.get(ticker);
        if (text === undefined) {
          check.unknownTickers.push(ticker);
          continue;
        }
        check.total++;
        if (text.includes(term) === (claimed === "mention")) {
          check.correct++;
        } else {
          check.wrong.push({ term: match[1] ?? "", ticker, claimed });
        }
      }
    }
  }
  return check;
}
