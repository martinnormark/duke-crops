import { expect, test } from "bun:test";
import {
  byIssuer,
  cliContext,
  contextPanel,
  estimatePrompt,
  inputSize,
  scale,
  totalInput,
} from "../src/context";

test("the comparison counts whole windows at the boundaries", () => {
  for (const tokens of [200000, 200001]) {
    expect(contextPanel({ analysis: inputSize(tokens, 0) }, [])).toContain(
      "200,000 tokens (our assumed smart zone for frontier LLMs)",
    );
  }
  expect(scale(200000).chunks).toBe(1);
  expect(scale(200001).chunks).toBe(2);
  expect(scale(4000000).label).toBe("100.0% of 4M");
  expect(cliContext(inputSize(2117362, 2300659))).toContain("52.9% of 4M · 11");
});

test("issuer estimates accumulate across forms and periods", () => {
  expect(
    byIssuer([
      { ticker: "A", tokens: 10 },
      { ticker: "B", tokens: 12 },
      { ticker: "A", tokens: 7 },
    ]),
  ).toEqual([
    ["A", 17],
    ["B", 12],
  ]);
  expect(estimatePrompt("1234", "12345678")).toBe(3);
});

test("only analysis occupies the gauge and missing usage is explicit", () => {
  const analysis = inputSize(200000, 250000);
  const editor = inputSize(0, 1234);
  expect(totalInput(analysis, editor)).toEqual({
    tokens: 201234,
    estimated: true,
  });
  const rows = [{ ticker: "<ABC>", tokens: 250000 }];
  const html = contextPanel({ analysis, editor }, rows);
  expect(html).toContain("Both requests · ≈ 201,234 input tokens");
  expect(html).toContain("5.0% of 4M");
  expect(html).toContain("&lt;ABC&gt;");
  expect(contextPanel({ analysis }, rows)).toContain("usage unavailable");
  expect(contextPanel({ analysis }, rows)).not.toContain("Both requests");
});
