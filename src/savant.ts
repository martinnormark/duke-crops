import { estimatePrompt } from "./context";
/** Subquadratic Savant, OpenAI-style chat completions, streamed. https://docs.subq.ai */
export const SAVANT_MODEL = process.env.SUBQ_MODEL ?? "subq-savant-1.4";
/** USD per 1M tokens, list price. */
const PRICE = { input: 0.1, cachedInput: 0.01, output: 0.5 };
const RETRYABLE = new Set([429, 500, 502, 503, 504, 529]);
/** About 15 minutes of waiting for a free slot. */
const MAX_BUSY_WAITS = 220;

export type SavantResult = {
  ok: boolean;
  status: number;
  error?: string;
  attempts: number;
  /** 429s waited out before a slot was free. */
  busyWaits: number;
  latencyMs: number;
  firstTokenMs?: number;
  content: string;
  finishReason?: string;
  estimatedPromptTokens: number;
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  listCostUsd: number;
};

type Usage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number };
  completion_tokens_details?: { reasoning_tokens?: number };
};

type StreamEvent = {
  usage?: Usage;
  choices?: {
    delta?: { content?: string; reasoning?: string };
    finish_reason?: string | null;
  }[];
};

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

export async function savant(input: {
  system: string;
  user: string;
  effort?: "low" | "high" | "max";
  maxTokens?: number;
  onProgress?: (chars: number) => void;
}): Promise<SavantResult> {
  const key = process.env.SUBQ_API_KEY;
  if (!key) {
    throw new Error("SUBQ_API_KEY is not set (https://console.subq.ai)");
  }
  const url = `${(process.env.SUBQ_BASE_URL ?? "https://api.subq.ai/v1").replace(/\/$/, "")}/chat/completions`;
  const body = JSON.stringify({
    model: SAVANT_MODEL,
    messages: [
      { role: "system", content: input.system },
      { role: "user", content: input.user },
    ],
    reasoning_effort: input.effort ?? "low",
    ...(input.maxTokens ? { max_tokens: input.maxTokens } : {}),
    stream: true,
    stream_options: { include_usage: true },
  });
  const result: SavantResult = {
    ok: false,
    status: 0,
    attempts: 0,
    busyWaits: 0,
    latencyMs: 0,
    content: "",
    estimatedPromptTokens: estimatePrompt(input.system, input.user),
    promptTokens: 0,
    cachedTokens: 0,
    completionTokens: 0,
    reasoningTokens: 0,
    listCostUsd: 0,
  };
  const maxAttempts = 5;
  let busyWaits = 0;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const started = performance.now();
    result.attempts = attempt;
    result.busyWaits = busyWaits;
    result.content = "";
    result.error = undefined;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body,
        signal: AbortSignal.timeout(1_500_000),
      });
      result.status = response.status;
      if (!response.ok || !response.body) {
        const refused = await response.text();
        result.error = refused.slice(0, 800);
        result.latencyMs = performance.now() - started;
        // A full concurrency limit (other callers on the key) clears within seconds:
        // short waits, not counted against the attempts kept for real failures.
        if (response.status === 429 && busyWaits < MAX_BUSY_WAITS) {
          busyWaits++;
          attempt--;
          await sleep(3000 + Math.random() * 2000);
          continue;
        }
        if (RETRYABLE.has(response.status) && attempt < maxAttempts) {
          await sleep(Math.min(120_000, 8000 * 2 ** attempt));
          continue;
        }
        return result;
      }
      let usage: Usage = {};
      let buffer = "";
      let done = false;
      const decoder = new TextDecoder();
      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) {
            continue;
          }
          const data = line.slice(5).trim();
          if (data === "[DONE]") {
            done = true;
            continue;
          }
          const event = JSON.parse(data) as StreamEvent;
          usage = event.usage ?? usage;
          const choice = event.choices?.[0];
          if (choice?.delta?.content) {
            result.firstTokenMs ??= performance.now() - started;
            result.content += choice.delta.content;
            input.onProgress?.(result.content.length);
          }
          if (choice?.finish_reason) {
            result.finishReason = choice.finish_reason;
          }
        }
      }
      if (!done) {
        throw new Error("stream ended before [DONE]");
      }
      result.latencyMs = performance.now() - started;
      result.promptTokens = usage.prompt_tokens ?? 0;
      result.cachedTokens = usage.prompt_tokens_details?.cached_tokens ?? 0;
      result.completionTokens = usage.completion_tokens ?? 0;
      result.reasoningTokens =
        usage.completion_tokens_details?.reasoning_tokens ?? 0;
      result.listCostUsd =
        ((result.promptTokens - result.cachedTokens) * PRICE.input +
          result.cachedTokens * PRICE.cachedInput +
          result.completionTokens * PRICE.output) /
        1e6;
      result.ok = true;
      return result;
    } catch (error) {
      result.error = String(error).slice(0, 800);
      result.latencyMs = performance.now() - started;
      if (attempt < maxAttempts) {
        await sleep(10_000 * attempt);
      }
    }
  }
  return result;
}
