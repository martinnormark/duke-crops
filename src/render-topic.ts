import { join } from "node:path";
import { inputSize, type Usage } from "./context";
import { packAll } from "./pack";
import { newspaper } from "./newspaper";

const dir = Bun.argv[2];
if (!dir) throw new Error("Usage: bun src/render-topic.ts runs/<slug>");
const file = (name: string) => Bun.file(join(dir, name));
const edition = await file("edition.json").json();
const webp = Buffer.from(await file("cover.webp").arrayBuffer());
if (webp.toString("ascii", 0, 4) !== "RIFF" || webp.toString("ascii", 8, 12) !== "WEBP" ||
    typeof edition.alt !== "string" || !edition.alt.trim() ||
    !edition.story?.some((p: { news?: unknown[] }) => p.news?.length))
  throw new Error("Topic issues require cover.webp, alt and a dated news link");

const refs = await file("refs.json").json();
const manifest = await file("manifest.json").json();
const filings = await packAll(refs);
if (!filings.length || filings.length !== manifest.kept.length || filings.some(
  (f, i) => f.ref.accession !== manifest.kept[i].accession || f.tokens !== manifest.kept[i].tokens,
)) throw new Error("Packed filings differ from the analysis manifest");

const direct = Bun.argv.includes("--direct");
let usage: Usage | null = null;
if (!direct) {
  const { call } = await file("result.json").json();
  if (!call.ok) throw new Error("Incomplete analysis");
  usage = { analysis: inputSize(call.promptTokens, manifest.estimatedPromptTokens) };
  if (await file("editor.json").exists()) {
    const { editor } = await file("editor.json").json();
    if (editor.ok) usage.editor = inputSize(editor.promptTokens, editor.estimatedPromptTokens);
  }
}
const { html, omitted } = newspaper(JSON.stringify(edition), filings, direct ? "Codex" : manifest.model, usage, {
  webp, alt: edition.alt,
});
if (omitted.length) throw new Error(`Unmatched ledger quotes: ${omitted.join(", ")}`);
await Bun.write(file("newspaper.html"), html);
