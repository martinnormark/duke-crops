import { describe, issueTokens } from "./context";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// The newspaper renderer already escapes these fields. Only accept text nodes.
function summary(html: string) {
  function field(re: RegExp) {
    const value = html.match(re)?.[1];
    if (!value)
      throw new Error("Expected a generated Crop Report newspaper.html");
    return value;
  }
  const input = {
    tokens: Number(field(/data-input="(\d+)"/)),
    estimated: field(/data-estimated="(true|false)"/) === "true",
  };
  return {
    input,
    tokens:
      html.match(/class="issue-tokens">([^<]+)</)?.[1] ??
      issueTokens({ analysis: input }),
    headline: field(/<h1>([^<]+)<\/h1>/),
    deck: field(/<\/h1>\s*<p>([^<]+)<\/p>/),
    section: field(/The lead &nbsp; \/ &nbsp; ([^<]+)</),
    date: field(/class="strip label"><span>([^<]+)</),
    count: field(/<(?:span|b)>(\d+ SEC filings?)<\//),
  };
}

export function publish(run: string, slug: string, root = "docs") {
  if (!slugPattern.test(slug))
    throw new Error("Use a lowercase hyphenated slug");
  const source = readFileSync(join(run, "newspaper.html"), "utf8");
  summary(source);
  const dir = join(root, "issues");
  mkdirSync(dir, { recursive: true });
  const archive = readdirSync(dir).filter((name) =>
    /^\d+-[a-z0-9-]+\.html$/.test(name),
  );
  const existing = archive.find(
    (name) => name.replace(/^\d+-/, "") === slug + ".html",
  );
  const number = Math.max(0, ...archive.map((name) => parseInt(name))) + 1;
  const file = existing ?? `${String(number).padStart(3, "0")}-${slug}.html`;
  const page = source.replace(
    "<header>",
    '<header><nav style="margin-bottom:10px"><a href="../index.html">← All issues</a></nav>',
  );
  writeFileSync(join(dir, file), page);
  if (!existing) archive.push(file);
  const asset = (name: string) => readFileSync(new URL(name, import.meta.url));
  let cover = asset("./brokers.webp");
  let alt = "Two brokers examining an orange";
  const issues = archive
    .sort((a, b) => parseInt(b) - parseInt(a))
    .map((name, i) => {
      const html = readFileSync(join(dir, name), "utf8");
      const { headline, deck, section, date, count, tokens } = summary(html);
      if (i === 0) {
        // Use the lead issue's own illustration, including when revising a back issue.
        const image = html.match(
          /<img [^>]*alt="([^"]*)" src="data:image\/webp;base64,([A-Za-z0-9+/=]+)"/,
        );
        if (image?.[2]) {
          cover = Buffer.from(image[2], "base64");
          alt = image[1] ?? "";
        }
      }
      const duration = html.match(/<audio\b[^>]*data-duration="(\d+:[0-5]\d)"/)?.[1];
      const heading = i ? "h2" : "h1";
      return `<a href="issues/${name}" class="${i ? "item" : "lead"}">
      <div><div class="label">No. ${name.split("-")[0]} &nbsp; / &nbsp; ${section}</div>
      <${heading}>${headline}</${heading}><p>${deck}</p>
      <small class="metadata"><span>${date}</span> <span>${count}</span> <span>${tokens}</span></small>
      <b class="label">${duration ? `▶ Read or listen · ${duration}` : "Read issue"} →</b></div>
${i ? "" : `<img src="brokers.webp" width="900" height="600" alt="${alt}">`}
    </a>`;
    });
  writeFileSync(join(root, "brokers.webp"), cover);
  writeFileSync(join(root, ".nojekyll"), "");
  writeFileSync(
    join(root, "index.html"),
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Crop Report — SEC filing comparisons</title>
<style>${asset("./newspaper.css")}
.metadata {display:flex;flex-wrap:wrap;gap:2px 14px;overflow:hidden}
.metadata > * {position:relative}
.metadata > * + *::before {content:"·";position:absolute;left:-9px}
main a {font:inherit;color:inherit;text-decoration:none}
main a:is(:hover,:focus) :is(h1,h2) {text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:.1em}
main a:hover,main a:focus {color:inherit}
.archive {display:grid;grid-template-columns:repeat(3,1fr);margin:26px 0;gap:32px 0}
.item {padding:0 24px;border-left:1px solid var(--rule)}
.item:nth-child(3n+1){padding-left:0;border:0}
.item h2 {font-size:clamp(28px,2.7vw,36px)}
.item p {font-size:18px}
@media(max-width:760px){.archive{display:block;margin:0}.item{display:block;border:0;border-bottom:1px solid var(--rule);padding:24px 0}}
</style></head>
<body><header>
<div class="mast"><em>“A dollar says<br>you missed it.”</em><strong>The Crop Report</strong><em>Philadelphia<br>Price one dollar</em></div>
<div class="strip label"><span>SEC filing comparisons</span><span>◆ &nbsp; Duke Crops &nbsp; ◆</span><span>${issues.length} issue${issues.length === 1 ? "" : "s"}</span></div>
</header><main>${issues.shift()}<div class="archive">${issues.join("\n")}</div></main>
<footer>THE CROP REPORT &nbsp; ◆ &nbsp; Based on public SEC filings · AI-assisted reporting · <a href="https://github.com/martinnormark/duke-crops">Source &amp; methodology</a></footer>
</body></html>`,
  );
  return join(dir, file);
}

if (import.meta.main) {
  const [, , run, slug] = process.argv;
  if (!run || !slug) throw new Error("Usage: bun run issue RUN_DIRECTORY SLUG");
  const file = publish(run, slug);
  console.log("Prepared", file, "and docs/index.html");
  console.log("Analysis:", describe(summary(readFileSync(file, "utf8")).input));
}
