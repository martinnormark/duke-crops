#!/usr/bin/env bun
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { byIssuer, cliContext, count, describe, estimatePrompt, inputSize, scale, totalInput } from "./context";
import { commission } from "./edition";
import { newspaper } from "./newspaper";
import type { FilingRef } from "./edgar";
import { listFilings } from "./edgar";
import type { PackedFiling } from "./pack";
import { checkQuotes, checkTerms, fitBudget, packAll } from "./pack";
import type { Preset } from "./prompts";
import { PRESETS, system, taskFor } from "./prompts";
import { SAVANT_MODEL, savant } from "./savant";

const USAGE = `duke-crops: whole sets of SEC filings in one Savant request

  duke-crops <preset> --tickers A,B,... [--forms 10-K,10-Q,8-K] [options]

Presets
  history      one company, every filing: dropped threads, reversals, people, timeline
  risk-drift   periodic reports over time: risks added, removed, reworded, come true
  peer-risks   several companies: common risks, conflicts, outliers, boilerplate ranking
  topic        several companies or periods on one subject (--topic "...")
  custom       your own question (--task FILE)

Options
  --tickers A,B  companies (one is fine)
  --forms F,G    forms to read (default: 8-K for history, 10-K otherwise)
  --per N        latest N filings per company and form (default: all in the date range)
  --since DATE   filed on or after YYYY-MM-DD
  --until DATE   filed on or before YYYY-MM-DD
  --topic TEXT   subject of the topic preset
  --task FILE    replace the preset's question with the text of FILE
  --budget N     estimated filing token budget (default 3000000); oldest filings dropped first
  --effort E     low | high | max (default low)
  --newspaper    edit the answer with a second SubQ call into newspaper.html
  --dry-run      fetch and pack only, no model call: sizes in manifest.json
  --out DIR      run folder (default runs/<name>-<time>)

Env: SEC_USER_AGENT (contact, SEC requires it), SUBQ_API_KEY.`;

const log = (line: string) => process.stderr.write(`${line}\n`);


function effortOf(value: string): "low" | "high" | "max" {
  if (value === "low" || value === "high" || value === "max") {
    return value;
  }
  throw new Error(`--effort must be low, high or max, not ${value}`);
}

function presetOf(value: string | undefined): Preset | null {
  return PRESETS.find((p) => p === value) ?? null;
}

const list = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

async function collect(input: {
  tickers: string[];
  forms: string[];
  per?: number;
  since?: string;
  until?: string;
}): Promise<FilingRef[]> {
  const refs: FilingRef[] = [];
  for (const ticker of input.tickers) {
    for (const form of input.forms) {
      const listed = await listFilings({
        ticker,
        form,
        since: input.since,
        until: input.until,
      });
      const taken = input.per ? listed.refs.slice(0, input.per) : listed.refs;
      refs.push(...taken);
      if (taken.length === 0) {
        log(
          `WARNING ${ticker.toUpperCase()}: no ${form} in range. A ticker follows its current registrant only; a company reorganised under a new filer starts over.`
        );
      }
      log(
        `${ticker.toUpperCase()} (${listed.sicDescription}): ${taken.length} of ${listed.refs.length} ${form}, ${taken.at(-1)?.filingDate ?? "-"} to ${taken[0]?.filingDate ?? "-"}`
      );
    }
  }
  return refs;
}

const manifestRows = (filings: PackedFiling[]) =>
  filings.map((f) => ({
    ticker: f.ref.ticker,
    accession: f.ref.accession,
    form: f.ref.form,
    filed: f.ref.filingDate,
    items: f.ref.items,
    docs: f.docs,
    tokens: f.tokens,
  }));

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      tickers: { type: "string" },
      ticker: { type: "string" },
      forms: { type: "string" },
      form: { type: "string" },
      since: { type: "string" },
      until: { type: "string" },
      per: { type: "string" },
      topic: { type: "string" },
      budget: { type: "string", default: "3000000" },
      effort: { type: "string", default: "low" },
      task: { type: "string" },
      out: { type: "string" },
      newspaper: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const preset = presetOf(positionals[0]);
  if (!preset) {
    log(USAGE);
    process.exit(positionals[0] ? 1 : 0);
  }
  const tickers = list(values.tickers ?? values.ticker);
  if (tickers.length === 0) {
    throw new Error("--tickers is needed");
  }
  const defaultForm = preset === "history" ? "8-K" : "10-K";
  const forms = list(values.forms ?? values.form ?? defaultForm);
  const effort = effortOf(values.effort);
  const task = values.task
    ? await Bun.file(values.task).text()
    : taskFor(preset, values.topic);

  const refs = await collect({
    tickers,
    forms,
    per: values.per ? Number(values.per) : undefined,
    since: values.since,
    until: values.until,
  });
  if (refs.length === 0) {
    throw new Error("No filings found");
  }
  const packed = await packAll(refs, (done, total) => {
    if (done % 25 === 0 || done === total) {
      log(`fetched ${done}/${total}`);
    }
  });
  const { kept, dropped } = fitBudget(packed, Number(values.budget));
  const tokens = kept.reduce((sum, f) => sum + f.tokens, 0);
  const droppedTokens = dropped.reduce((sum, f) => sum + f.tokens, 0);
  const issuers = byIssuer(manifestRows(kept));
  const filingCount = (n: number) => `${count(n)} filing${n === 1 ? "" : "s"}`;
  log(
    [
      `filing tokens  estimated before budget: ${count(tokens + droppedTokens)} (${filingCount(packed.length)}, ${scale(tokens + droppedTokens).label})`,
      `kept           ${count(tokens)} (${filingCount(kept.length)}) · dropped ${count(droppedTokens)} (${filingCount(dropped.length)})`,
      ...issuers.map(([name, n]) => `  ${name.padEnd(12)} ${count(n)} estimated filing tokens`),
    ].join("\n")
  );

  // Question before and after: it is far from either end in a multi-million token prompt.
  const user = `${task}\n\n<filings>\n${kept.map((f) => f.text).join("\n")}\n</filings>\n\n${task}`;
  const instructions = system(forms.join(", "), tickers.length);
  const estimatedPromptTokens = estimatePrompt(instructions, user);
  if (kept.length) {
    log(`prompt estimate  ${cliContext(inputSize(0, estimatedPromptTokens))}`);
  } else {
    log("No filings fit the budget. No input will be sent.");
  }
  const who =
    tickers.length <= 4
      ? tickers.join("-").toUpperCase()
      : `${tickers.length}co`;
  const stamp = new Date().toISOString().slice(0, 16).replaceAll(/[:T-]/g, "");
  const out = path.resolve(
    values.out ?? `runs/${preset}-${who}-${forms.join("+")}-${stamp}`
  );
  mkdirSync(out, { recursive: true });
  writeFileSync(
    path.join(out, "manifest.json"),
    JSON.stringify(
      {
        preset,
        tickers: tickers.map((t) => t.toUpperCase()),
        forms,
        topic: values.topic,
        model: SAVANT_MODEL,
        effort,
        estimatedTokens: tokens,
        estimatedRangeTokens: tokens + droppedTokens,
        estimatedPromptTokens: kept.length ? estimatedPromptTokens : 0,
        estimatedTokensByIssuer: Object.fromEntries(issuers),
        kept: manifestRows(kept),
        dropped: manifestRows(dropped),
      },
      null,
      1
    )
  );
  writeFileSync(path.join(out, "task.md"), task);
  writeFileSync(path.join(out, "refs.json"), JSON.stringify(kept.map(f => f.ref)));
  if (values["dry-run"]) {
    writeFileSync(path.join(out, "prompt.txt"), user);
    log(`dry run, prompt in ${out}/prompt.txt`);
    return;
  }

  if (!kept.length) throw new Error("No filings fit --budget. Increase the budget to run the analysis.");
  log(`calling ${SAVANT_MODEL} (effort ${effort})...`);
  let shown = 0;
  const result = await savant({
    system: instructions,
    user,
    effort,
    onProgress: (chars) => {
      if (chars - shown >= 2000) {
        shown = chars;
        process.stderr.write(".");
      }
    },
  });
  process.stderr.write("\n");
  const quotes = checkQuotes(result.content, kept);
  const terms = checkTerms(result.content, kept);
  const analysis = inputSize(result.promptTokens, estimatedPromptTokens);
  const { content, ...call } = result;
  writeFileSync(path.join(out, "answer.md"), content);
  writeFileSync(
    path.join(out, "result.json"),
    JSON.stringify({ call, quotes, terms }, null, 1)
  );
  if (!result.ok) {
    log(`FAILED ${result.status}: ${result.error ?? ""}`);
    process.exit(1);
  }
  log(
    [
      `analysis       ${cliContext(analysis)} (cached ${count(result.cachedTokens)})`,
      `output tokens  ${count(result.completionTokens)} (reasoning ${count(result.reasoningTokens)})`,
      `time           ${(result.latencyMs / 1000).toFixed(0)} s, first token ${((result.firstTokenMs ?? 0) / 1000).toFixed(0)} s, attempts ${result.attempts}`,
      `list price     $${result.listCostUsd.toFixed(3)}`,
      `quotes         ${quotes.found}/${quotes.total} in the cited filing, ${quotes.wrongFiling} in another filing, ${quotes.missing.length} nowhere, ${quotes.withEllipsis} with ellipsis, ${quotes.uncited} not cited`,
      `term claims    ${terms.correct}/${terms.total} confirmed by text search, ${terms.wrong.length} wrong`,
      `answer         ${out}/answer.md`,
    ].join("\n")
  );
  if (values.newspaper) {
    log(`editing newspaper with ${SAVANT_MODEL}...`);
    const { content: draft, ...editor } = await commission(content, kept, effort);
    writeFileSync(path.join(out, "editor.json"), JSON.stringify({ editor, draft }, null, 2));
    if (!editor.ok) {
      throw new Error(`Newspaper failed (${editor.status}): ${editor.error ?? ""}`);
    }
    const editorial = inputSize(editor.promptTokens, editor.estimatedPromptTokens);
    log(`editor         ${describe(editorial)} (cached ${count(editor.cachedTokens)})`);
    log(`both requests  ${describe(totalInput(analysis, editorial))}`);
    const { html, omitted } = newspaper(draft, kept, SAVANT_MODEL, {analysis, editor: editorial});
    writeFileSync(path.join(out, "newspaper.html"), html);
    if (omitted.length) {
      log(`Omitted ledger rows with unmatched quotes: ${omitted.join(", ")}`);
    }
    log(`editor cost    $${editor.listCostUsd.toFixed(3)}
newspaper      ${out}/newspaper.html`);
  }
}

await main();
