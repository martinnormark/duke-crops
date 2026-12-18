import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publish } from "../src/publish";

test("the archive keeps stable URLs, leads with new issues and links back home", () => {
  const dir = mkdtempSync(join(tmpdir(), "crop-report-"));
  const site = join(dir, "docs");
  const read = (name: string) => readFileSync(join(site, name), "utf8");
  try {
    const draft = (title: string, audio = "") =>
      writeFileSync(
        join(dir, "newspaper.html"),
        `<section data-input="2117362" data-estimated="false"></section><header><div class="strip label"><span>Today</span><span>3 SEC filings</span></div></header>
    <img width="900" height="600" alt="Cover for ${title}" src="data:image/webp;base64,${Buffer.from(title).toString("base64")}">
    <div>The lead &nbsp; / &nbsp; Markets</div><h1>${title}</h1><p>Deck</p>${audio}`,
      );
    draft("First", '<audio controls data-duration="2:55"></audio>');
    expect(() => publish(dir, "../escape", site)).toThrow();
    const first = publish(dir, "first", site);
    expect(read("index.html")).toContain("Read or listen · 2:55");
    draft("Second");
    publish(dir, "second", site);
    expect(read("index.html").match(/Read or listen · 2:55/g)).toHaveLength(1);
    draft("Revised &amp; checked");
    expect(publish(dir, "first", site)).toBe(first);
    const index = read("index.html");
    expect(index).not.toContain("Read or listen");
    expect(index).toContain("2 issues");
    expect(index).not.toContain('class="meter"');
    expect(
      index.match(
        /<small class="metadata">.*Today.*3 SEC filings.*<span>2,117,362 input tokens<\/span>.*<\/small>/g,
      ),
    ).toHaveLength(2);
    expect(index).toContain("<h1>Second</h1>");
    expect(index).toContain('alt="Cover for Second"');
    expect(read("brokers.webp")).toBe("Second");
    expect(index).toContain("<h2>Revised &amp; checked</h2>");
    expect(read("issues/001-first.html")).toContain('href="../index.html"');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
