import { expect, test } from "bun:test";
import { splitSubmission } from "../src/edgar";
import { newspaper } from "../src/newspaper";
import type { PackedFiling } from "../src/pack";
import { checkQuotes, checkTerms, fitBudget } from "../src/pack";
import { htmlToText } from "../src/text";

const filing = (
  ticker: string,
  accession: string,
  text: string,
  filed = "2026-01-01"
): PackedFiling => ({
  ref: {
    cik: 1,
    ticker,
    company: ticker,
    accession,
    form: "10-K",
    filingDate: filed,
    reportDate: filed,
    items: "",
    primaryDocument: "a.htm",
  },
  docs: ["10-K"],
  text,
  tokens: Math.ceil(text.length / 4),
});

test("submission text splits into typed documents", () => {
  const docs = splitSubmission(
    "<DOCUMENT>\n<TYPE>8-K\n<SEQUENCE>1\n<FILENAME>a.htm\n<TEXT>\n<p>x</p>\n</TEXT>\n</DOCUMENT>\n<DOCUMENT>\n<TYPE>EX-99.1\n<TEXT>\nplain\n</TEXT>\n</DOCUMENT>"
  );
  expect(docs.map((d) => [d.type, d.filename])).toEqual([
    ["8-K", "a.htm"],
    ["EX-99.1", ""],
  ]);
});

test("html flattens, entities fold, page numbers drop", () => {
  const text = htmlToText(
    "<html><body><p>The Company&#146;s limitation on growth</p><p>3</p><p>Table of Contents</p><p>in total assets &#8220;was&#8221; removed</p><table><tr><td>Net sales</td><td>100</td></tr></table></body></html>"
  );
  expect(text).toBe(
    "The Company's limitation on growth\nin total assets \"was\" removed\nNet sales | 100"
  );
});

test("quotes are looked up in the cited filing", () => {
  const filings = [
    filing("AAA", "0000000001-26-000001", "We expect revenue to grow strongly next year."),
    filing("BBB", "0000000002-26-000001", "Demand for office space continues to be stagnant."),
  ];
  const check = checkQuotes(
    `"We expect revenue to grow strongly next year." [0000000001-26-000001]
     "Demand for office space continues to be stagnant." [AAA 0000000001-26-000001]
     "We expect revenue ... strongly next year." [0000000001-26-000001]
     "This sentence is in no filing at all." [0000000002-26-000001]`,
    filings
  );
  expect(check).toMatchObject({
    total: 4,
    found: 2,
    wrongFiling: 1,
    withEllipsis: 1,
  });
  expect(check.missing).toHaveLength(1);
});

test("term claims are checked by text search per company", () => {
  const filings = [
    filing("AAA", "0000000001-26-000001", "Risks from quantum computing."),
    filing("BBB", "0000000002-26-000001", "Risks from weather."),
  ];
  const check = checkTerms(
    `## Term check\n- "quantum computing" | mention: AAA | absent: BBB\n- "weather" | mention: AAA, BBB | absent: none\n- "x-ray" | mention: ZZZ | absent: AAA`,
    filings
  );
  expect(check.total).toBe(5);
  expect(check.correct).toBe(4);
  expect(check.wrong).toEqual([
    { term: "weather", ticker: "AAA", claimed: "mention" },
  ]);
  expect(check.unknownTickers).toEqual(["ZZZ"]);
});

test("budget keeps the newest filings", () => {
  const filings = [
    filing("AAA", "1", "x".repeat(400), "2020-01-01"),
    filing("AAA", "2", "x".repeat(400), "2025-01-01"),
  ];
  const { kept, dropped } = fitBudget(filings, 150);
  expect(kept.map((f) => f.ref.accession)).toEqual(["2"]);
  expect(dropped.map((f) => f.ref.accession)).toEqual(["1"]);
});

test("quotes in a table row are checked against the accessions on that row", () => {
  const filings = [
    filing("AAA", "0000000001-26-000001", "We expect revenue to grow strongly next year."),
    filing("BBB", "0000000002-26-000001", "Demand for office space continues to be stagnant."),
  ];
  const check = checkQuotes(
    `| 2026-01-01 | "We expect revenue to grow strongly next year." | 0000000001-26-000001 |
| growth | "We expect revenue to grow strongly next year." (2026) | "Demand for office space continues to be stagnant." (2026) | 0000000001-26-000001 → 0000000002-26-000001 |
| 2026-01-01 | "Demand for office space continues to be stagnant." | 0000000001-26-000001 |
The filing says "We expect revenue to grow strongly next year." somewhere.
## Term check
- "a term that is longer than twenty characters" | mention: AAA | absent: BBB`,
    filings
  );
  expect(check).toMatchObject({ total: 4, found: 3, wrongFiling: 1, uncited: 1 });
});

const id = "0000000001-26-000001";
const usage = { analysis: {tokens: 123, estimated: false} };
const copy = {
  section: "Risk",
  headline: "<script>unsafe()</script>",
  deck: "Changes over time",
  term: "AI",
  story: [{ title: "Changes", body: "A & B", sources: [id] }],
  caseFor: "Growth",
  caseAgainst: "Costs",
  watch: "Next quarter",
  ledger: [{ accession: id, finding: "Costs rose", quote: "AI costs rose" }],
};

test("newspaper escapes copy and counts whole terms in document text", () => {
  const { html, omitted } = newspaper(
    JSON.stringify(copy),
    [
      filing(
        "AI",
        id,
        '<filing company="AI">AI costs rose. Paid for ai.</filing>',
      ),
      filing("B", "other", "Ai"),
    ],
    "model", { ...usage, editor: { tokens: 77, estimated: false } },
  );
  expect(omitted).toEqual([]);
  expect(html).toContain('<b>2 SEC filings</b><span class="issue-tokens">200 input tokens</span>');
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>");
  expect(html).toContain("<q>AI costs rose</q>");
  expect(html).toContain(`/1/${id.replaceAll("-", "")}/${id}-index.html`);
  expect(html).toContain("<b>2</b>");
  expect(html).toContain("width:50%");
});

test("wrong-filing quotes are excluded and unknown sources fail closed", () => {
  const filings = [
    filing("A", id, "expenses"),
    filing("B", "other", "AI costs rose"),
  ];
  const { html, omitted } = newspaper(JSON.stringify(copy), filings, "model", usage);
  expect(omitted).toEqual([id]);
  expect(html).not.toContain("Costs rose");
  expect(html).not.toContain("<table>");
  expect(() => newspaper(JSON.stringify(copy), [], "model", usage)).toThrow(
    "unknown accession",
  );
  expect(() => newspaper("{}", filings, "model", usage)).toThrow();
});

test("topic issues escape art and news, reject unsafe links and distinguish direct reporting", () => {
  const render = (url: string) => newspaper(JSON.stringify({
    ...copy,
    story: [{ ...copy.story[0], news: [{ label: "News & Co.", url }] }],
  }), [filing("A", id, "AI costs rose")], "Codex", null,
  { webp: Buffer.from("abc"), alt: 'Rack "A"' });
  expect(() => render("javascript:alert(1)")).toThrow();
  const { html } = render("https://example.org/article");
  expect(html).toContain('href="https://example.org/article">News &amp; Co.');
  expect(html).toContain('alt="Rack &quot;A&quot;" src="data:image/webp;base64,YWJj"');
  expect(html).toContain("filing tokens");
  expect(html).toContain("SEC filings retrieved from EDGAR");
  expect(html).not.toContain("Parallel AI");
  expect(html).not.toContain("One analysis request");
});
