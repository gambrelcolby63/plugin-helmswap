import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { HelmswapApi, HelmswapApiError } from "../src/api";
import { parseSwapIntent, toBaseUnits, quoteQuery, buildBody } from "../src/params";
import { createHelmswapPlugin } from "../src/index";
import { defaultSignAndSend, getWalletAddress } from "../src/wallet";
import { createSwapAction } from "../src/actions/swap";
import { createGetQuoteAction } from "../src/actions/getQuote";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockFetch(handler: (url: string, init?: RequestInit) => unknown) {
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.url;
    const result = (await handler(url, init)) as { status?: number; body: unknown };
    return new Response(JSON.stringify(result.body), {
      status: result.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

test("parses a solana quote intent into base units", () => {
  const parsed = parseSwapIntent(`quote 0.01 SOL to ${USDC} on solana`);
  assert.equal(parsed.chain, "solana");
  assert.equal(parsed.tokenIn, "SOL");
  assert.equal(parsed.tokenOut, USDC);
  assert.equal(parsed.amountIn, "10000000");
  assert.equal(toBaseUnits("0.01", "SOL"), "10000000");
});

test("quote request uses Solana params and does not send a key by default", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  mockFetch((url, init) => {
    calls.push({ url, init });
    return {
      body: {
        ok: true,
        quoteTicket: { sig: "ticket" },
        quote: { netOutAmount: "1", minNetOutAmount: "1", fee: { disclosed: true, feeBps: 25 } },
      },
    };
  });

  const action = createGetQuoteAction();
  const result = await action.handler(
    { getSetting: () => undefined } as any,
    { content: { text: `quote 0.01 SOL to ${USDC} on solana` } } as any,
  );

  assert.equal(result?.success, true);
  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.searchParams.get("chain"), "solana");
  assert.equal(url.searchParams.get("amount"), "10000000");
  assert.equal((calls[0].init?.headers as any)["X-Helm-Key"], undefined);
  assert.match(String(result?.data && (result.data as any).expectedOut), /1/);
});

test("API errors include status and code", async () => {
  mockFetch(() => ({
    status: 429,
    body: { ok: false, error: "Too many requests", code: "RATE_LIMIT" },
  }));
  await assert.rejects(
    () => new HelmswapApi().quote({ chain: "solana" }),
    (err: any) => {
      assert.equal(err instanceof HelmswapApiError, true);
      assert.equal(err.status, 429);
      assert.equal(err.code, "RATE_LIMIT");
      return true;
    },
  );
});

test("createHelmswapPlugin refuses key material", () => {
  assert.throws(
    () => createHelmswapPlugin({ privateKey: "x" } as any),
    /does not accept "privateKey"/,
  );
});

test("solana swap requires an API key and a wallet, then signs the built tx", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  mockFetch((url, init) => {
    calls.push({ url, init });
    if (String(url).includes("/api/v1/quote")) {
      return { body: { ok: true, quoteTicket: { sig: "ticket" }, quote: { netOutAmount: "2", minNetOutAmount: "1" } } };
    }
    return { body: { ok: true, tx: { transactionBase64: "AQID" } } };
  });

  const action = createSwapAction();
  const missingKey = await action.handler(
    { getSetting: () => undefined, getService: () => undefined } as any,
    { content: { text: `swap 0.01 SOL to ${USDC} on solana` } } as any,
  );
  assert.equal(missingKey?.success, false);
  assert.match(String(missingKey?.error), /HELMSWAP_API_KEY/);

  const signed: string[] = [];
  const wallet = {
    getAddress: async () => "11111111111111111111111111111111",
    sendRawTransaction: async (tx: string) => {
      signed.push(tx);
      return { hash: "sig123" };
    },
  };
  const action2 = createSwapAction({ wallet, apiKey: "hsk_testkey" });
  const result = await action2.handler(
    { getSetting: () => undefined } as any,
    { content: { text: `swap 0.01 SOL to ${USDC} on solana` } } as any,
  );
  assert.equal(result?.success, true);
  assert.equal((result?.data as any).hash, "sig123");
  assert.equal(signed[0], "AQID");
  const build = calls.find((c) => String(c.url).includes("build-tx"));
  const body = JSON.parse(String(build?.init?.body));
  assert.equal(body.chain, "solana");
  assert.equal(body.user, "11111111111111111111111111111111");
  assert.equal(body.quoteTicket.sig, "ticket");
  assert.equal((build?.init?.headers as any)["X-Helm-Key"], "hsk_testkey");
});

test("defaultSignAndSend uses the wallet address helpers", async () => {
  const addr = await getWalletAddress(
    { publicKey: { toBase58: () => "Addr111" } },
    "solana",
  );
  assert.equal(addr, "Addr111");
  const hash = await defaultSignAndSend(
    { sendRawTransaction: async () => ({ signature: "abc" }) },
    { chain: "solana", solanaTx: { transactionBase64: "AA==" } },
  );
  assert.equal(hash, "abc");
});

test("quoteQuery and buildBody for EVM use chainId and recipient", () => {
  const params = {
    chain: 8453 as const,
    tokenIn: "ETH",
    tokenOut: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    amountIn: "1000000000000000",
  };
  const q = quoteQuery(params);
  assert.equal(q.chainId, 8453);
  assert.equal(q.tokenIn, "ETH");
  const body = buildBody(params, { quoteTicket: { sig: "t" } }, "0x0000000000000000000000000000000000000001");
  assert.equal(body.recipient, "0x0000000000000000000000000000000000000001");
  assert.equal(body.chainId, 8453);
});
