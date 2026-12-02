import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { HelmswapApi, HelmswapApiError, openInHelmSwapUrl } from "../src/api";
import { parseTrendingIntent, parseScoreIntent } from "../src/discovery";
import { createHelmswapPlugin, helmswapPlugin } from "../src/index";
import { createTrendingTokensAction } from "../src/actions/trendingTokens";
import { createHelmScoreAction } from "../src/actions/helmScore";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

const MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const runtime = { getSetting: () => undefined } as any;
const msg = (text: string) => ({ content: { text } }) as any;

function rpc(structuredContent: unknown, calls: any[], opts: { isError?: boolean } = {}) {
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body)), headers: init?.headers });
    const result = opts.isError ? { isError: true, content: [{ type: "text", text: "nope" }] } : { content: [], structuredContent };
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });
  }) as typeof fetch;
}

test("parses trending intents", () => {
  assert.deepEqual(parseTrendingIntent("what's trending on base"), { chain: "base", feed: "trending", limit: 10 });
  assert.deepEqual(parseTrendingIntent("top 5 gainers on bnb"), { chain: "bnb", feed: "gainers", limit: 5 });
  assert.equal(parseTrendingIntent("which tokens are about to graduate").feed, "final-stretch");
  assert.equal(parseTrendingIntent("just graduated tokens on base").chain, "solana");
  assert.equal(parseTrendingIntent("new tokens on ink").feed, "new");
});

test("parses score intents", () => {
  assert.deepEqual(parseScoreIntent(`helm score ${TOKEN} on base`), { address: TOKEN, chain: "base", tier: undefined });
  assert.equal(parseScoreIntent(`check ${MINT}`).chain, "solana");
});

test("trending action calls /mcp get_trending_tokens and lists openInHelmSwapUrl", async () => {
  const calls: any[] = [];
  rpc({ feed: "gainers", chain: "base", count: 1, items: [{ symbol: "AAA", name: "A", chain: "base", address: TOKEN, priceUsd: 1.5, priceChange24h: 12.3, volume24hUsd: 2e6, liquidityUsd: 3e5 }], note: "" }, calls);
  const action = createTrendingTokensAction({ apiKey: "secret_test_key" });
  assert.equal(await action.validate(runtime, msg("top gainers on base")), true);
  const res: any = await action.handler(runtime, msg("top 3 gainers on base"), undefined, {}, undefined);
  assert.equal(res.success, true);
  assert.equal(calls[0].url, "https://helmswap.com/mcp");
  assert.deepEqual(calls[0].body.params, { name: "get_trending_tokens", arguments: { chain: "base", feed: "gainers", limit: 3 } });
  assert.equal(calls[0].headers["X-Helm-Key"], undefined);
  assert.match(res.text, new RegExp(`https://helmswap.com/t/base/${TOKEN}`));
  assert.equal(res.data.items[0].openInHelmSwapUrl, openInHelmSwapUrl("base", TOKEN));
});

test("helm score action returns score, reasons and a /t/ link, never a label", async () => {
  const calls: any[] = [];
  rpc({ helmScore: { chain: "base", address: TOKEN, score: 64, band: "Some flags", topReasons: ["Owner can change taxes."] }, quote: null, unsignedSwap: null }, calls);
  const action = createHelmScoreAction();
  assert.equal(await action.validate(runtime, msg(`helm score ${TOKEN}`)), true);
  assert.equal(await action.validate(runtime, msg("helm score please")), false);
  const res: any = await action.handler(runtime, msg(`check ${TOKEN} on base`), undefined, {}, undefined);
  assert.equal(res.success, true);
  assert.equal(calls[0].body.params.name, "get_helm_score");
  assert.match(res.text, /64\/100/);
  assert.match(res.text, new RegExp(`https://helmswap.com/t/base/${TOKEN}`));
  assert.doesNotMatch(res.text, /\b(safe|scam)\b/i);
});

test("helm score refuses key-like input before any request", async () => {
  const calls: any[] = [];
  rpc({}, calls);
  const action = createHelmScoreAction();
  const r1: any = await action.handler(runtime, msg(`check ${"ab".repeat(32)} and ${TOKEN}`), undefined, {}, undefined);
  const r2: any = await action.handler(runtime, msg(`check ${TOKEN}`), undefined, { privateKey: "x" }, undefined);
  assert.equal(r1.success, false);
  assert.equal(r2.success, false);
  assert.equal(calls.length, 0);
});

test("tool errors surface as HelmswapApiError", async () => {
  rpc({}, [], { isError: true });
  await assert.rejects(new HelmswapApi().trendingTokens({}), HelmswapApiError);
});

test("plugin exposes discovery actions alongside the existing ones", () => {
  const names = helmswapPlugin.actions!.map((a) => a.name);
  assert.deepEqual(names, ["HELMSWAP_TRENDING_TOKENS", "HELMSWAP_HELM_SCORE", "HELMSWAP_GET_QUOTE", "HELMSWAP_SWAP"]);
  assert.equal(createHelmswapPlugin().actions!.length, 4);
});
