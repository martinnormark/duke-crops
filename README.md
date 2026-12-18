# duke-crops

[Read The Crop Report](https://martinnormark.github.io/duke-crops/) · [Create and publish an issue](#create-and-publish-an-issue) · [Run a batch](#run-a-batch) · [FinanceBench studies](examples/financebench/README.md)

Put a whole set of SEC filings into **one** model request and ask what only shows across all of them: what a company stopped saying, which risks appeared, disappeared or came true, where peers contradict each other, who is silent on what everyone else discloses.

No chunking, no retrieval, no index. The filings come straight from EDGAR, go complete into a single [Subquadratic Savant](https://subq.ai) request (4M-token context), and every quote in the answer is then looked up in the filing it cites, without a model.

```bash
bun install
export SEC_USER_AGENT="my-app name@example.com"   # SEC requires a contact
export SUBQ_API_KEY=...                            # https://console.subq.ai

# ten banks, latest 10-K each: common risks, conflicts, outliers (2.1M tokens)
bun run src/cli.ts peer-risks --tickers JPM,BAC,C,WFC,GS,MS,USB,PNC,TFC,COF --forms 10-K --per 1
```

## Run a batch

Start with the [12 sector questions and peer groups](examples/financebench/plan.json).
After setup above, run one study from the repository root.

```bash
# Preview the filings and estimated tokens. No SubQ calls.
bun run batch examples/financebench/plan.json demo-2026 --only bank-liquidity --until 2026-12-15

# Repeat with --generate to request the analysis and newspaper draft.
bun run batch examples/financebench/plan.json demo-2026 --only bank-liquidity --until 2026-12-15 --generate
```

Open `runs/batch/demo-2026/bank-liquidity/draft/newspaper.html`.
Omit `--only bank-liquidity` to process the entire plan sequentially.
Use a fresh batch name and cutoff for a new quarter. Generation stops at local drafts.

**[Batch guide](examples/financebench/BATCH.md)** covers writing questions, sizing each study for 2–3 million input tokens, recovering from failures, checking evidence and publishing reviewed issues.

## Create and publish an issue

In Codex, call `$crop-report Find a timely question using Parallel AI and publish the next issue after review.`
For a preview, specify `draft only`. Set `SEC_USER_AGENT` in .env for the CLI’s EDGAR fetch.
Parallel AI (`PARALLEL_API_KEY`) only proposes topics and angles. Supply a specific question to skip discovery.
Every issue uses the CLI to fetch and pack filings. Verify news and market data directly with the publisher or exchange.
The [topic skill](.agents/skills/crop-report/SKILL.md) targets **2–3 million input tokens in one SubQ Savant analysis** (`SUBQ_API_KEY`).
It starts with a 2.72M filing budget, checks the retained filings in a dry run and expands relevant history or peers as needed.
Verify actual analysis usage in `result.json` under `call.promptTokens`. The editorial pass is separate. Direct reporting is opt-in.
It requires a custom WebP illustration, linked news, and two independent approvals.
Edit the [writing guide](.agents/skills/crop-report/references/writing.md) and
[evidence guide](.agents/skills/crop-report/references/evidence.md) to change what reviewers check.
The manual commands below do not run the reviewers.


**1. Generate a draft.** Install Bun and run the setup above through the two
exports. From the repository root, add `--newspaper` to any preset and choose
a fresh output directory. For example, to compare airline fuel costs, run

```bash
bun run src/cli.ts topic --tickers DAL,UAL,AAL --forms 10-Q --per 2 \
  --topic "Fuel costs, hedging and pricing power" --newspaper --out runs/airline-fuel
```

The usual analysis runs first. A second billed SubQ request edits the comparison
and filing index into a newspaper using the same model and effort. The original
answer and checks remain available if editing fails. `editor.json` contains the
editorial draft and separate usage details. Dry runs skip both calls.

**2. Review locally.** Open `runs/airline-fuel/newspaper.html` in a browser.
Check each figure, interpretation and source link against the filings. Correct
the HTML before publishing, keeping its markup intact. The renderer rejects
unknown accessions and drops ledger rows whose quoted text fails normalized
matching in the cited filing. It cannot verify the surrounding claims.
The chart counts a literal phrase in the packed documents by issuer or, for one
issuer, filing date. It disappears if there are no matches.

**3. Add it to the archive.** Run this from an up-to-date checkout of main.

```bash
bun run issue runs/airline-fuel airline-fuel
```

The second argument is a lowercase URL slug. A new slug gets the next issue
number and the lead spot on the home page. Reusing a slug **replaces that
issue** at the same address. Open `docs/index.html` locally and check the new
link and the return link. This step makes no API calls.

**4. Publish to GitHub Pages.** Review the staged files, then commit and push.

```bash
git add docs/
git diff --cached --stat
git commit -m "Publish the airline fuel issue"
git push origin main
```

GitHub Pages serves `main` → `/docs`. Once the Pages build finishes in
[Actions](https://github.com/martinnormark/duke-crops/actions), check the
[live front page](https://martinnormark.github.io/duke-crops/). For a fork,
select **Settings → Pages → Deploy from a branch → main → /docs** once.
Keep `.env`, the EDGAR cache and run directories out of the published site.

## Why one request

Retrieval finds passages that look like the question. These questions are about passages that are *not there*, or that only mean something next to forty others:

- A target that appears in eight earnings releases and then never again. Nothing in the later filings says "we dropped it".
- A risk factor worded "could" for three years that becomes "has" in the fourth.
- The one bank of ten that does not mention what the other nine do.
- A sentence in one company's 10-Q that is incompatible with a sentence in a competitor's.

To answer them the model has to hold every filing at once. The sets below run from 0.65M to 2.1M input tokens in a single call; a 200k-token model can read one bank's 10-K (about 210k to 300k tokens) and nothing else.

## How it uses Savant

One streamed chat completion per run (`src/savant.ts`, model `subq-savant-1.4`). The whole set is the user message: every filing complete inside a `<filing company accession form filed>` element, with the question before and after the filings. No other model is involved; the checks afterwards are string searches.

## Queries

| Preset | Asks for | Typical set |
| --- | --- | --- |
| `history` | Dropped threads, reversals, changed definitions, people, patterns, timeline | One company, every 8-K, or 8-K + 10-Q + 10-K over years |
| `risk-drift` | Risks added, removed, reworded, come true, stale; who moved first | One or several companies, many 10-Qs and 10-Ks |
| `peer-risks` | Common risks, conflicting statements, outliers and absences, concrete against boilerplate | Many companies, latest 10-K or 10-Qs |
| `topic` | Positions, agreements, disagreements, numbers, silence, change over time on `--topic "..."` | Many companies, several periods |
| `custom` | Your own question, `--task question.md` | Anything |

```bash
# every 8-K Apple has filed since 1996, with the press releases
bun run src/cli.ts history --tickers AAPL

# how seven chip makers' risk disclosures moved over their last four 10-Qs
bun run src/cli.ts risk-drift --tickers NVDA,AMD,INTC,QCOM,AVGO,MU,TXN --forms 10-Q --per 4

# one company's risk factors through seven years of 10-Ks and 10-Qs
bun run src/cli.ts risk-drift --tickers NVDA --forms 10-K,10-Q --since 2019-01-01

# what ten retailers say about tariffs across three quarters
bun run src/cli.ts topic --tickers WMT,TGT,COST,HD,LOW,BBY,DG,DLTR,TJX,ROST --forms 10-Q --per 3 \
  --topic "tariffs and trade policy: stated exposure, sourcing countries, price increases, margin impact, mitigation"

# everything Boeing filed since 2019
bun run src/cli.ts history --tickers BA --forms 10-K,10-Q,8-K --since 2019-01-01

# size a set without calling the model
bun run src/cli.ts peer-risks --tickers AAPL,MSFT,NVDA --forms 10-K --per 1 --dry-run
```

Options: `--per N` (latest N filings per company and form), `--since` / `--until`, `--budget` (default 3,000,000 input tokens; the oldest filings are dropped first and listed in the manifest), `--effort low|high|max`, `--dry-run`, `--newspaper`, `--out DIR`. `bun run src/cli.ts` prints them all.

Each run writes a folder: `manifest.json` (every filing kept or dropped, with its size), `task.md` (the question), `answer.md`, `result.json` (tokens, timings, price, checks).

## How much context a query needs

Every preset reports estimated filing tokens for the full selection before the
budget, the retained and dropped totals, and the retained total per issuer.
The prompt estimate adds the system message, task and filing delimiters.
Use `--dry-run` to see these sizes without spending tokens. The manifest saves
`estimatedRangeTokens`, `estimatedTokens` (kept filings), `estimatedTokensByIssuer`
and `estimatedPromptTokens`.

After a request, the CLI uses the API's input count, including cached tokens
once. A missing count falls back to an estimate marked ≈. With `--newspaper`,
the CLI and the issue’s **Input breakdown** show the analysis, editorial input
and combined total. The date and filing count on each issue and archive link appear alongside the combined input total. The first four issues only have recorded analysis counts.

The gauge inside each issue measures the analysis prompt against a 4,000,000-token
Savant window. Each division represents 200,000 tokens. For example, the
[banking issue](https://martinnormark.github.io/duke-crops/issues/002-apple-card.html) (December 15, 2026 · 10 SEC filings)
used 2,117,362 input tokens in one request. A 200,000-token window would need
at least 11 parts, even before reserving room for answers or repeating instructions.
The separate editing request uses its own window.

Measured on the runs in [`examples/`](examples) and on dry runs, December 2026. "Actual" is the input token count the API reported; "estimated" is characters / 4, which the tool uses for packing and which ran 2.5% to 17% above actual on periodic reports.

**Per filing**

| Filing | Tokens |
| --- | --- |
| One 8-K with its press release (Apple, average of 235) | about 3,300 |
| One 10-Q, Apple | about 21,000 (estimated) |
| One 10-Q, retailer (average of 30) | about 22,000 |
| One 10-Q, chip maker (average of 28) | about 38,000 |
| One 10-K, Microsoft (average of 17 years) | about 81,000 (estimated) |
| One 10-K, large bank (average of 10) | about 212,000 |
| One 10-K, JPMorgan | about 302,000 (estimated) |

**Per query**

| Query | Filings | Input tokens | Fits in 200k | 1M | 4M |
| --- | --- | --- | --- | --- | --- |
| 10 retailers × 3 10-Qs, tariffs | 30 | 649,129 actual | no | yes | yes |
| Apple, every 8-K 1996 to 2026 | 235 | 781,591 actual | no | yes | yes |
| 7 chip makers × 4 10-Qs, risk drift | 28 | 1,071,606 actual | no | no | yes |
| Nvidia 10-K + 10-Q since 2019, risk drift | 32 | 1,295,059 actual | no | no | yes |
| Microsoft, 10-Ks since 2010 | 17 | 1,379,124 estimated | no | no | yes |
| 5 hyperscalers × 3 10-Ks + 3 10-Qs, AI capex | 30 | 1,871,612 actual | no | no | yes |
| Nvidia 10-K + 10-Q since 2016 | 44 | 1,933,095 estimated | no | no | yes |
| Boeing 10-K + 10-Q + 8-K since 2019 | 147 | 2,092,436 actual | no | no | yes |
| 10 banks, latest 10-K | 10 | 2,117,362 actual | no | no | yes |
| 29 large caps, latest 10-K | 29 | 3,203,687 estimated | no | no | yes, near the default budget |

Rules of thumb: a sector's latest 10-Ks fit up to about 30 industrial or tech companies, or about 14 large banks. One company's complete periodic reports fit for 10 to 15 years. Quarterly reports are cheap: 100 of them is 2M to 4M tokens.

## Results

Six runs, all on the first attempt, about $1.00 at list price in total. The answers are in [`examples/`](examples) as the model wrote them, unedited, next to their manifests and checks.

| Run | Input tokens | Output | Time | First token | List price |
| --- | --- | --- | --- | --- | --- |
| [Ten banks, 10-K, peer risks](examples/r1-banks-10k/answer.md) | 2,117,362 | 31,850 | 701 s | 652 s | $0.228 |
| [Seven chip makers, 4 × 10-Q, risk drift](examples/r2-semis-10q/answer.md) | 1,071,606 | 33,357 | 432 s | 382 s | $0.124 |
| [Ten retailers, 3 × 10-Q, tariffs](examples/r3-retail-tariffs/answer.md) | 649,129 | 30,363 | 634 s | 554 s | $0.080 |
| [Nvidia since 2019, risk drift](examples/r4-nvda-drift/answer.md) | 1,295,059 | 37,854 | 515 s | 485 s | $0.148 |
| [Five hyperscalers, AI capex](examples/r5-ai-capex/answer.md) | 1,871,612 | 11,667 | 203 s | 147 s | $0.193 |
| [Boeing since 2019, history](examples/r6-boeing-history/answer.md) | 2,092,436 | 27,555 | 279 s | 226 s | $0.223 |

Time to first token was 2.5 to 11 minutes and did not follow input size. Plan for a batch job, not a chat.

### What it found

Each of these was checked by hand against the filing.

- **A risk that came true** (chip makers). Intel, 10-Q filed 2026-07-24: "a disruption of that facility could have a significant adverse impact on our business". Intel, 10-Q filed 2026-10-30: "In mid-October 2026, an accident at our manufacturing facility in Kiryat Gat, Israel resulted in employee casualties and injuries and halted manufacturing operations at the facility."
- **A number that moved between quarters** (chip makers). AMD's maximum exposure under guarantees of partners' data-center leases: $4.1 billion in the 10-Q filed 2026-08-05, $7.7 billion in the one filed 2026-11-04.
- **A dropped thread** (Boeing). "We continue to plan to increase the production rate to 57 per month in 2019" (10-K filed 2019-02-08); by the 10-K filed 2021-02-01 it is "we had planned to".
- **A possibility becoming a charge** (Nvidia). Export-control language in the 10-K filed 2024-02-21, "we may be unable to sell our inventory of such products", then on 2025-05-28 "we incurred a $4.5 billion charge in the first quarter of fiscal year 2026 associated with H20 excess inventory and purchase obligations".
- **Who says what nobody else does** (banks). Truist is the only one of ten with a $452 million overdraft class action; Truist's rate sensitivity changed sign year over year.
- **Comparable numbers pulled from 30 filings** (retailers). Home Depot had received about $740 million of IEEPA tariff refunds by 2026-11-01; Dollar General is the only one of ten that uses the words "price increases".
- **Earlier run, Apple's 8-Ks.** The "net cash neutral" target is in eight releases, last on 2022-01-27, and never again. Revenue guidance ends on 2020-01-28. In 2006 a release said no material adjustment was expected; fifteen days later the company said it would likely restate.

### What it got wrong

Also checked by hand. The model's quotes are almost never invented, but what it builds on them is often wrong, most often by giving a sentence to the wrong company or filing.

- Banks: "only COF and USB name the GENIUS Act". Citi and Goldman name it too. A Regulation II "conflict" gave JPMorgan a sentence that is Capital One's.
- Chip makers: Nvidia's "effectively foreclosed from competing in China" was called stale text still present on 2026-12-09. It is in the three earlier filings and was removed in that one: the opposite finding.
- Retailers: a "disagreement inside TJX's own filing" mixed TJX's figures with Ross's. "Costco never mentions IEEPA" although its 10-Q discloses four class actions about IEEPA refunds.
- Hyperscalers: "we may have over-built" appears in quotation marks and is the model's own wording.
- Boeing: a board-vote "contradiction" assembled from two different years' meetings; several first and last dates off by years.

Roughly one in three of the specific cross-filing claims spot-checked was wrong. Treat an answer as leads to verify, and use the checks below to see which to verify first.

## The checks

Both run after the call, with no model (`src/pack.ts`).

**Quote check.** The model must support each claim as `"exact words" [accession-number]`. Each quote is searched in the text of the filing it cites: found there, found in another filing (a misattribution), or found nowhere.

**Term check.** For "these companies mention it, those do not" claims the model must end with lines like `- "IEEPA" | mention: HD, LOW, TGT | absent: COST`. Each company's filings are searched for the term.

| Run | Quotes in the cited filing | In another filing | Nowhere | Term claims confirmed |
| --- | --- | --- | --- | --- |
| Ten banks | 24 of 26 | 2 | 0 | 30 of 30 |
| Seven chip makers | 64 of 69 | 4 | 1 | 49 of 49 |
| Ten retailers | 58 of 63 | 4 | 1 | 48 of 50 |
| Nvidia since 2019 | 48 of 49 | 1 | 0 | not applicable |
| Five hyperscalers | 23 of 30 | 5 | 2 | 14 of 15 |
| Boeing since 2019 | 50 of 79 | 24 | 5 | not applicable |

What these numbers do and do not say:

- Most of the wrong claims above were ones the quote check had already flagged as "in another filing" or "nowhere". It is a good pointer to where the answer went wrong.
- A clean term check does not confirm the answer. The model chooses which claims to submit and tends to pick safe ones: the banks run scored 30 of 30 while the wrong GENIUS Act claim was never submitted. In the retailers run it did catch the Costco error.
- The quote check is lenient in two places. A quote in a table row passes if it is in any filing named on that row. A quote with an ellipsis is matched piece by piece (and counted).
- It is strict in one: a quote of a table cell, or one with a word dropped from the middle, counts as "nowhere" although the content is in the filing. Of the nine "nowhere" quotes, most were table cells or rewordings and at least two were the model's own words.
- Long histories attribute worst: Boeing's 147 filings put 24 of 79 quotes on the wrong filing, about a third of those on the same day's or the neighbouring period's filing.

## Limits

- Filing HTML is flattened to text with regular expressions (`src/text.ts`): tables become ` | ` rows, page numbers and running headers are dropped. It is not a parser and has only been spot-checked on real filings.
- A ticker follows its current registrant only. A company reorganised under a new filer (Exxon Mobil in 2026) loses its earlier filings; the tool warns when a company has no filing of a form.
- 10-K sets include EX-13 (some banks keep risk factors and MD&A there); 8-K sets include EX-99. Other exhibits are not read.
- Free and paid Savant keys have a concurrent request limit; the client waits out 429s for up to about 15 minutes.
- EDGAR responses are cached in `.cache/edgar/`; requests are spaced to about six a second, under SEC's limit of ten.

## Development

```bash
bun test
bunx tsc --noEmit
```

MIT. Built for the [Contextmaxxing Competition](https://subq.ai/contextmax). From the people behind Wall Street Dukes.
