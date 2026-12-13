import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * EDGAR over its public endpoints only (no key). SEC asks for a contact
 * User-Agent and at most 10 requests a second; this stays near 6.
 */
const CACHE_DIR = path.resolve(process.env.CONTEXTMAX_CACHE ?? ".cache/edgar");
const MIN_GAP_MS = 160;

export type FilingRef = {
  cik: number;
  ticker: string;
  company: string;
  accession: string;
  form: string;
  filingDate: string;
  reportDate: string;
  /** 8-K item numbers, e.g. "2.02,9.01". */
  items: string;
  primaryDocument: string;
};

export type FilingDoc = {
  type: string;
  filename: string;
  description: string;
  body: string;
};

function userAgent(): string {
  const value = process.env.SEC_USER_AGENT;
  if (!value) {
    throw new Error(
      'SEC_USER_AGENT is not set. SEC requires a contact, e.g. SEC_USER_AGENT="my-app name@example.com"'
    );
  }
  return value;
}

let nextSlot = 0;
async function slot(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + MIN_GAP_MS;
  if (at > now) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, at - now);
    });
  }
}

async function cachedText(url: string, cacheName: string): Promise<string> {
  const file = path.join(CACHE_DIR, cacheName);
  if (existsSync(file)) {
    return readFileSync(file, "utf-8");
  }
  for (let attempt = 1; ; attempt++) {
    await slot();
    const response = await fetch(url, {
      headers: { "User-Agent": userAgent(), "Accept-Encoding": "gzip" },
    });
    if (response.ok) {
      const text = await response.text();
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, text);
      return text;
    }
    if (attempt >= 4 || ![429, 500, 502, 503].includes(response.status)) {
      throw new Error(`EDGAR ${response.status} for ${url}`);
    }
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 2000 * attempt);
    });
  }
}

type TickerRow = { cik_str: number; ticker: string; title: string };

export async function resolveTicker(
  ticker: string
): Promise<{ cik: number; ticker: string; company: string }> {
  const raw = await cachedText(
    "https://www.sec.gov/files/company_tickers.json",
    "company_tickers.json"
  );
  const rows = Object.values(JSON.parse(raw) as Record<string, TickerRow>);
  const wanted = ticker.toUpperCase();
  const row = rows.find((r) => r.ticker.toUpperCase() === wanted);
  if (!row) {
    throw new Error(`Unknown ticker ${ticker}`);
  }
  return { cik: row.cik_str, ticker: wanted, company: row.title };
}

type Columns = {
  accessionNumber: string[];
  form: string[];
  filingDate: string[];
  reportDate: string[];
  items: string[];
  primaryDocument: string[];
};

type Submissions = {
  name: string;
  sic: string;
  sicDescription: string;
  filings: { recent: Columns; files: { name: string }[] };
};

/** Every filing of the company of one form, newest first. */
export async function listFilings(input: {
  ticker: string;
  form: string;
  since?: string;
  until?: string;
}): Promise<{ refs: FilingRef[]; sic: string; sicDescription: string }> {
  const { cik, ticker, company } = await resolveTicker(input.ticker);
  const cik10 = String(cik).padStart(10, "0");
  const main = JSON.parse(
    await cachedText(
      `https://data.sec.gov/submissions/CIK${cik10}.json`,
      `submissions/CIK${cik10}.json`
    )
  ) as Submissions;
  const pages: Columns[] = [main.filings.recent];
  for (const file of main.filings.files) {
    pages.push(
      JSON.parse(
        await cachedText(
          `https://data.sec.gov/submissions/${file.name}`,
          `submissions/${file.name}`
        )
      ) as Columns
    );
  }
  const refs: FilingRef[] = [];
  for (const page of pages) {
    page.accessionNumber.forEach((accession, i) => {
      const filingDate = page.filingDate[i] ?? "";
      if (
        page.form[i] !== input.form ||
        (input.since && filingDate < input.since) ||
        (input.until && filingDate > input.until)
      ) {
        return;
      }
      refs.push({
        cik,
        ticker,
        company,
        accession,
        form: input.form,
        filingDate,
        reportDate: page.reportDate[i] ?? "",
        items: page.items[i] ?? "",
        primaryDocument: page.primaryDocument[i] ?? "",
      });
    });
  }
  refs.sort((a, b) => b.filingDate.localeCompare(a.filingDate));
  return { refs, sic: main.sic, sicDescription: main.sicDescription };
}

/** The complete submission text file: every document of the filing, one request. */
export async function fetchSubmission(ref: FilingRef): Promise<FilingDoc[]> {
  const flat = ref.accession.replaceAll("-", "");
  const raw = await cachedText(
    `https://www.sec.gov/Archives/edgar/data/${ref.cik}/${flat}/${ref.accession}.txt`,
    `filings/${ref.cik}/${ref.accession}.txt`
  );
  return splitSubmission(raw);
}

export function splitSubmission(raw: string): FilingDoc[] {
  const docs: FilingDoc[] = [];
  for (const block of raw.split("<DOCUMENT>").slice(1)) {
    const head = block.slice(0, block.indexOf("<TEXT>"));
    const tag = (name: string) =>
      new RegExp(`<${name}>([^\\n\\r]*)`).exec(head)?.[1]?.trim() ?? "";
    const start = block.indexOf("<TEXT>");
    const end = block.lastIndexOf("</TEXT>");
    if (start === -1) {
      continue;
    }
    docs.push({
      type: tag("TYPE"),
      filename: tag("FILENAME"),
      description: tag("DESCRIPTION"),
      body: block.slice(start + 6, end === -1 ? undefined : end),
    });
  }
  return docs;
}
