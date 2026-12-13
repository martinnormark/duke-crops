/**
 * Filing HTML to plain text. Deliberately simple: the model reads the text,
 * nothing downstream depends on structure. Tables become " | " rows.
 */
const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  bull: "*",
  reg: "(R)",
  trade: "(TM)",
  sect: "§",
  copy: "(C)",
  pound: "GBP ",
  yen: "JPY ",
  euro: "EUR ",
};

const CP1252: Record<number, string> = {
  128: "EUR",
  133: "...",
  145: "'",
  146: "'",
  147: '"',
  148: '"',
  149: "*",
  150: "-",
  151: "-",
  153: "(TM)",
};

function decodeEntities(text: string): string {
  return text.replaceAll(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith("#")) {
      const code =
        name[1]?.toLowerCase() === "x"
          ? Number.parseInt(name.slice(2), 16)
          : Number.parseInt(name.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10_ff_ff) {
        return " ";
      }
      // Filings write Windows-1252 bytes as numeric entities (&#146; is an apostrophe).
      const cp1252 = CP1252[code];
      if (cp1252 !== undefined) {
        return cp1252;
      }
      // Typographic quotes, dashes and nbsp to ASCII, so quotes can be matched.
      if (code === 160 || code === 8201 || code === 8194 || code === 8195) {
        return " ";
      }
      if (code === 8216 || code === 8217) {
        return "'";
      }
      if (code === 8220 || code === 8221) {
        return '"';
      }
      if (code === 8211 || code === 8212) {
        return "-";
      }
      return String.fromCodePoint(code);
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** Page numbers and running headers that land in the middle of sentences. */
const PAGE_FURNITURE =
  /^(?:(?:page\s+)?\d{1,3}(?:\s+of\s+\d{1,3})?|-\s*\d{1,3}\s*-|table of contents)$/i;

export function htmlToText(html: string): string {
  const stripped = html
    .replaceAll(/<ix:header[\s\S]*?<\/ix:header>/gi, " ")
    .replaceAll(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replaceAll(/<!--[\s\S]*?-->/g, " ")
    .replaceAll(/<\/t[dh]>/gi, " | ")
    .replaceAll(/<\/(tr|p|div|h[1-6]|li|table)>|<br\s*\/?>/gi, "\n")
    .replaceAll(/<[^>]+>/g, "");
  return normalize(decodeEntities(stripped))
    .split("\n")
    .map((line) => line.replaceAll(/(\s*\|\s*)+$/g, "").trim())
    .filter((line) => line.length > 0 && !/^[\s|]*$/.test(line))
    .filter((line) => !PAGE_FURNITURE.test(line))
    .join("\n");
}

/** Same folding for filing text and for quotes checked against it. */
export function normalize(text: string): string {
  return text
    .replaceAll(/[  -​ ]/g, " ")
    .replaceAll(/[‘’]/g, "'")
    .replaceAll(/[“”]/g, '"')
    .replaceAll(/[‐-―]/g, "-")
    .replaceAll(/[ \t\f\r]+/g, " ")
    .replaceAll(/ ?\n ?/g, "\n")
    .replaceAll(/\n{2,}/g, "\n");
}

/** For containment checks: all whitespace and table bars folded to one space. */
export function squash(text: string): string {
  return normalize(text)
    .replaceAll(/[\s|]+/g, " ")
    .replaceAll('"', "'")
    .trim()
    .toLowerCase();
}

/** Rough count for packing only; the API's own count is reported after the call. */
export const estimateTokens = (text: string): number =>
  Math.ceil(text.length / 4);
