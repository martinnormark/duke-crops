const [objective, ...queries] = Bun.argv.slice(2);
const key = process.env.PARALLEL_API_KEY;
if (!key || !objective || !queries.length)
  throw new Error('Set PARALLEL_API_KEY and run bun src/parallel.ts "objective" "query" ...');

const response = await fetch("https://api.parallel.ai/v1beta/search", {
  method: "POST",
  headers: { "x-api-key": key, "Content-Type": "application/json" },
  body: JSON.stringify({
    objective, search_queries: queries, mode: "one-shot",
    excerpts: { max_chars_per_result: 3000 },
  }),
});
if (!response.ok) throw new Error(`Parallel Search returned ${response.status}`);
console.log(JSON.stringify(await response.json(), null, 2));
export {};
