export const PRESETS = [
  "history",
  "risk-drift",
  "peer-risks",
  "topic",
  "custom",
] as const;
export type Preset = (typeof PRESETS)[number];

const CITE = `Rules:
- Use only the filings given. If the filings do not say, say so.
- Support every claim with an exact quote and its filing, written as "exact words from the filing" [accession-number]. Quotes are copied character for character, at most 40 words, with no ellipsis and no words added. Inside a quote, write any double quotation mark as a single one.
- Attribute carefully: before you write a company or a date next to a quote, look at the company and filed attributes of the <filing> the quote is in.
- Give the filing date with each claim.
- Markdown, no preamble.`;

const TERM_CHECK = `End with a section headed "## Term check". For every claim you made that some companies mention something and others do not, one line in exactly this form:
- "term" | mention: AAA, BBB | absent: CCC, DDD
The term is one word or short phrase that appears literally in the filings of each company under mention and in none of the filings of the companies under absent. Use the ticker symbols of the company attributes. Every company given appears on one side of each line. These lines are checked by text search, so choose terms that decide the claim.`;

export const system = (forms: string, companies: number) =>
  `You are a securities analyst. You are given ${forms} filings of ${companies === 1 ? "one company over many periods" : `${companies} companies`}, complete, each inside a <filing> element that names the company, accession number, form and filing date. You can see all of them at once: use that. The value is in what only shows across the whole set, not in summaries of single filings.\n\n${CITE}`;

const HISTORY = `Read the whole history and report:

1. **Dropped threads**: things the company announced, promised, targeted or guided to, that later filings never mention again or quietly reverse. Name the first filing, and the last filing where it appears.
2. **Reversals and contradictions**: statements in one filing that a later filing contradicts.
3. **Changing definitions**: metrics, segments or non-GAAP measures whose name, definition or presentation changes between filings.
4. **People**: every executive or director arrival and departure, as a table (date, person, role, event, stated reason).
5. **Patterns**: anything recurring or drifting that no single filing shows (timing of announcements, tone, recurring one-off charges).
6. **Timeline**: the 25 most material events, one line each.`;

const RISK_DRIFT = `These are periodic reports over many periods. Follow the risk disclosures (Item 1A Risk Factors, and risk statements in MD&A and legal proceedings) through time, per company:

1. **Risks added**: each risk that appears for the first time after the earliest filing. The filing where it first appears, quoted, and what had happened by then that explains it, if the filings say.
2. **Risks removed**: each risk present in earlier filings that later filings no longer carry. The last filing with it, quoted, and the first filing without it.
3. **Risks reworded**: the same risk stated with materially different strength or specifics over time (for example "could" becoming "has", a hypothetical becoming a named event, a number added or removed). Quote the earlier and the later wording.
4. **Risks that came true**: a risk stated as a possibility in one filing that a later filing reports as having happened.
5. **Stale text**: risk language repeated unchanged across the whole period even though other parts of the filings show the facts changed.
6. If more than one company is given: which company changed a shared risk first, and which followed.

Give each company its own tables, with the filing date in every row.

${TERM_CHECK.replace("some companies mention something and others do not", "a term is present for some companies and absent for others")}`;

const PEER_RISKS = `Compare the risk disclosures of these companies:

1. **Common risk factors**: risks most of them disclose. A table: risk, which companies, and one quote from the company that states it most concretely.
2. **Conflicting statements**: places where two companies say opposite or incompatible things about the same external fact (a regulation, a market, a technology, a supplier, the economy). Quote both sides. If there are few real conflicts, say so and do not pad the list.
3. **Outliers**: a risk only one company discloses, and a common risk that one company conspicuously does not mention. For an absence, say which companies do mention it.
4. **Specific against boilerplate**: for the three most important shared risks, rank the companies from most concrete (numbers, names, events) to most generic.

${TERM_CHECK}`;

const topic = (subject: string) =>
  `Compare what these filings say about: ${subject}

1. **Positions**: per company, what it states about this, with the most concrete quote and its filing date. A table.
2. **Agreements**: statements several companies make in nearly the same way.
3. **Disagreements**: statements of one company that are opposite to or incompatible with a statement of another, or with a later filing of the same company. Quote both sides. If there are none, say so.
4. **Numbers**: every figure a company attaches to this (amounts, percentages, dates, counts), in one table, comparable where possible.
5. **Silence**: companies that say nothing or almost nothing about it, although their peers do.
6. **Change over time**, if a company has more than one filing here: how its statements on this moved from the earliest to the latest.

${TERM_CHECK}`;

export function taskFor(preset: Preset, subject?: string): string {
  if (preset === "history") {
    return HISTORY;
  }
  if (preset === "risk-drift") {
    return RISK_DRIFT;
  }
  if (preset === "peer-risks") {
    return PEER_RISKS;
  }
  if (preset === "topic") {
    if (!subject) {
      throw new Error('topic needs --topic "what to compare"');
    }
    return topic(subject);
  }
  throw new Error("custom needs --task FILE");
}
