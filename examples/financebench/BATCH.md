# Make a series of Crop Report issues

The [December 2026 series](README.md) covered 97 companies in 12 issues.
Use [plan.json](plan.json) as a starting point. The [filing index](filings.csv)
records the exact original selection. A fresh run selects filings again and can differ.

## 1. Start with one question

Run commands from the repository root. Install Bun, run `bun install`, and
set `SEC_USER_AGENT` to a real application name and contact email. For generation,
also set `SUBQ_API_KEY`. Bun loads these from a local `.env` file if you prefer.
See [.env.example](../../.env.example). Keep credentials out of Git.

```bash
mkdir -p runs
cp examples/financebench/plan.json runs/plan.json
bun run batch runs/plan.json demo-2026 --only bank-liquidity --until 2026-12-15
```

This downloads filings from EDGAR. The bank example originally kept 28 filings
from seven issuers, about 2.68 million estimated tokens. Check
`runs/batch/demo-2026/bank-liquidity/preview/manifest.json` for the companies,
filing dates and dropped documents. Search `preview/prompt.txt` for the filing
text and exact question. Neither step requires SubQ.

## 2. Design a new study

Edit `runs/plan.json`. Keep only the entries you want or replace the file
with a JSON object like this one.

```json
{
  "builder-incentives": {
    "tickers": "DHI,KBH,LEN,LGIH,MHO,MTH,NVR,PHM,TOL",
    "per": 6,
    "question": "Did mortgage subsidies buy lasting order growth? Compare net orders per community, cancellations, deliveries and gross margins. Separate mortgage subsidiary effects and compare matched quarters."
  }
}
```

Use a lowercase key with optional hyphens, unique uppercase tickers separated
by commas and a positive integer `per`. The limit applies to each form for
each issuer. Six means up to six 10-Ks and six 10-Qs per company.

For ideas, choose a metric from [FinanceBench](https://huggingface.co/datasets/PatronusAI/financebench)
and turn it into a comparison that could reverse a headline. For example, a
question about free cash flow becomes “Which software companies improved cash
margins while diluting shareholders?” Ask a sector specialist for the peer
group, a skeptical analyst for a counterexample and an accountant for the
denominator and timing traps. Record the dataset revision and question IDs
in your research notes. Use the filings for the evidence.

The runner adds instructions for matched periods, a peer table, calculations,
source excerpts, missing evidence and a measurable test for the next filing.

## 3. Size and generate

Choose a new batch name and pin a filing-date cutoff. Without `--until` the
runner uses the current UTC date. Omit `--only` to run every entry in file order.

```bash
bun run batch runs/plan.json winter-2026 --until 2026-12-15
# Inspect each preview before sending the whole batch.
bun run batch runs/plan.json winter-2026 --until 2026-12-15 --generate
```

The CLI packs recent whole filings first with a 2.72 million estimated token
budget. The runner skips a study if fewer than 2.45 million estimated tokens
remain, a peer is missing, or a retained filing has fewer than 1,000 estimated
tokens. Increase `per` or add relevant peers if short. If an issuer was dropped,
narrow the group. Check that the retained periods support your question.
The estimates are approximate. Verify actual usage after generation.

Each study uses a fresh temporary EDGAR cache. Allow disk space for one
study’s raw filings plus all saved prompts. Generation repeats the preview,
then uses the same cache for the analysis and editor. Both SubQ requests
can incur charges. The batch runs one study at a time to reduce rate limits.

**Resume** by repeating the same command with the same date and plan.
Completed drafts are skipped. The CLI retries temporary errors. After a
persistent 429, wait for capacity and rerun with `--only` and the study key.
A failed study sets a nonzero exit status. Check the log for other failures.
If an answer exists without a newspaper, the runner preserves it. Inspect
`draft/answer.md` and `draft/editor.json` if present. A fresh batch name
reruns both calls. Use a fresh name whenever changing an existing draft’s settings.

## 4. Review the draft

For the builder example, open `runs/batch/winter-2026/builder-incentives/draft/newspaper.html`.

- Check `call.promptTokens` in `draft/result.json` and `editor.promptTokens` in
  `draft/editor.json`. The issue shows both counts. Aim for 2–3 million
  analysis tokens and check the combined total separately.
- Read the quote checks in `result.json`. Search `preview/prompt.txt` by accession
  and compare each published claim with the source, including table headers,
  periods, units, signs and segment scope. Recalculate ratios and differences.
- Open the SEC links. Check the strongest counterexample and the next-quarter
  test. Correct the draft HTML before archiving. Quote matching alone cannot
  validate a calculation or interpretation.

## 5. Archive and publish

Start on an up-to-date `main`. Choose a **new URL slug** for every new issue.
Reusing a slug replaces that issue. Run the archive command once per reviewed
draft, with the intended lead story last.

```bash
bun run issue runs/batch/winter-2026/builder-incentives/draft builder-incentives-winter-2026
bun test
bun run typecheck
git status --short
git add docs/
git diff --cached --stat
git diff --cached --check
```

Open `docs/index.html` locally. Follow each new headline and the return link.
Check the staged files, then publish the reviewed archive.

```bash
git commit -m "Publish the winter Crop Report series"
git push origin main
```

Wait for the [Pages build](https://github.com/martinnormark/duke-crops/actions).
Check the [live archive](https://martinnormark.github.io/duke-crops/) and each
new issue. Keep raw runs, credentials and caches out of the published site.
