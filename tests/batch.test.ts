import { expect, test } from "bun:test";
import { checkSize, studies } from "../src/batch";
import plan from "../examples/financebench/plan.json";

const sample = { tickers: "A,B", per: 3, question: "Who gained share?" };

test("the published plan supports a single study or the full series", () => {
  expect(studies(plan)).toHaveLength(12);
  expect(studies(plan, "food-pricing")).toEqual([["food-pricing", plan["food-pricing"]]]);
  expect(() => studies(plan, "food")).toThrow();
  expect(() => studies(plan, "")).toThrow();
});

test("reject unsafe names, duplicated peers and empty questions", () => {
  expect(() => studies({ "../draft": sample })).toThrow();
  expect(() => studies({ bad: { ...sample, tickers: "A,A" } })).toThrow();
  expect(() => studies({ bad: { ...sample, question: " " } })).toThrow();
});

test("check the retained filings before calling SubQ", () => {
  const kept = ["A", "B"].map(ticker => ({ ticker, tokens: 1250000 }));
  const manifest = { kept, estimatedTokens: 2500000 };
  expect(() => checkSize(sample, manifest)).not.toThrow();
  expect(() => checkSize(sample, { ...manifest, kept: kept.slice(1) })).toThrow("Missing");
  expect(() => checkSize(sample, { ...manifest, estimatedTokens: 2100000 })).toThrow("Below");
  expect(() => checkSize(sample, { ...manifest, kept: [...kept, {ticker: "B", tokens: 5}] })).toThrow("short");
});
