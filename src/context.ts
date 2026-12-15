import { estimateTokens } from "./text";

const windowSize = 4_000_000;
const comparisonSize = 200_000;
export const count = (n: number) => n.toLocaleString("en-US");
export type Input = { tokens: number; estimated: boolean };
type FilingSize = { ticker: string; tokens: number };
export type Usage = { analysis: Input; editor?: Input };

export function estimatePrompt(system: string, user: string) {
  return estimateTokens(system) + estimateTokens(user);
}

export function inputSize(reported: number, fallback: number): Input {
  return reported > 0
    ? { tokens: reported, estimated: false }
    : { tokens: fallback, estimated: true };
}

export function totalInput(a: Input, b: Input): Input {
  return { tokens: a.tokens + b.tokens, estimated: a.estimated || b.estimated };
}

export function describe(input: Input) {
  return `${input.estimated ? "≈ " : ""}${count(input.tokens)} input tokens`;
}

export function issueTokens({ analysis, editor }: Usage) {
  const input = editor ? totalInput(analysis, editor) : analysis;
  return `${input.estimated ? "≈ " : ""}${count(input.tokens)} ${editor ? "total" : "analysis"} input tokens`;
}

export function byIssuer(rows: FilingSize[]) {
  const sums = new Map<string, number>();
  for (const { ticker, tokens } of rows) {
    sums.set(ticker, (sums.get(ticker) ?? 0) + tokens);
  }
  return [...sums].sort((a, b) => b[1] - a[1]);
}

export function scale(tokens: number) {
  const percent = (tokens * 100) / windowSize;
  const chunks = Math.ceil(tokens / comparisonSize);
  return {
    percent,
    label: `${percent > 0 && percent < 0.1 ? "<0.1" : percent.toFixed(1)}% of 4M`,
    chunks,
  };
}

export function cliContext(input: Input) {
  const { label, chunks } = scale(input.tokens);
  return `${describe(input)} · ${label} · ${count(chunks)} × 200k window${chunks === 1 ? "" : "s"} minimum`;
}

export function meter(tokens: number) {
  const width = Math.min(100, scale(tokens).percent);
  return `<span class="meter" aria-hidden="true"><i style="width:${width}%"></i></span>`;
}

export function contextPanel({ analysis, editor }: Usage, rows: FilingSize[]) {
  const { label, chunks } = scale(analysis.tokens);
  const sizes = byIssuer(rows);
  const sum = rows.reduce((acc, row) => acc + row.tokens, 0);
  const comparison =
    chunks > 1
      ? `At 200,000 tokens per window, the same input would need at least <strong>${count(chunks)} parts</strong>.`
      : "This input also fits in a 200,000-token window.";
  return `<section class="context" aria-label="Analysis input" data-input="${analysis.tokens}" data-estimated="${analysis.estimated}">
  <div><div class="label">One analysis request</div>
  <strong class="quantity">${describe(analysis)}</strong>
  <small>${count(rows.length)} SEC filing${rows.length === 1 ? "" : "s"} · ${count(sizes.length)} issuer${sizes.length === 1 ? "" : "s"} · ${analysis.estimated ? "Estimated" : "API reported"}</small></div>
  <div><div class="scale"><b>${Bun.escapeHTML(label)}</b><span>SubQ Savant · 4,000,000 tokens</span></div>
  ${meter(analysis.tokens)}
  <small>${comparison}</small></div>
  <details><summary>Input breakdown</summary>
  <p>Analysis · ${describe(analysis)}<br>Editorial pass · ${editor ? describe(editor) : "usage unavailable"}${editor ? `<br><strong>Both requests · ${describe(totalInput(analysis, editor))}</strong>` : ""}</p>
  <small>The gauge measures the analysis prompt alone. Each division represents 200,000 tokens. The editor reads the comparison separately. Estimates use roughly four characters per token.</small>
  <div class="label">Filing text by issuer · estimated tokens</div>
  ${sizes.map(([name, n]) => `<div class="bar">${Bun.escapeHTML(name)}<span><i style="width:${sum ? (n * 100) / sum : 0}%"></i></span><b>${count(n)}</b></div>`).join("")}
  <small>${count(sum)} estimated filing tokens before instructions. API tokenization can differ.</small>
  </details></section>`;
}
