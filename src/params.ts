export const NATIVE_DECIMALS: Record<string, number> = {
  SOL: 9,
  ETH: 18,
  BNB: 18,
};

export const CHAIN_ALIASES: Record<string, "solana" | number> = {
  solana: "solana",
  sol: "solana",
  base: 8453,
  bnb: 56,
  bsc: 56,
  eth: 1,
  ethereum: 1,
  robinhood: 4663,
  ink: 57073,
  hyperevm: 999,
  elysium: 99901,
  arc: 5042,
};

export type SwapParams = {
  chain: "solana" | number;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  slippageBps?: number;
};

export function parseChain(raw?: string): "solana" | number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const alias = CHAIN_ALIASES[trimmed.toLowerCase()];
  return alias;
}

export function toBaseUnits(amount: string, tokenIn: string): string {
  const trimmed = amount.trim();
  if (/^\d+$/.test(trimmed)) return trimmed;
  const decimals = NATIVE_DECIMALS[tokenIn.toUpperCase()];
  if (decimals === undefined) {
    throw new Error(
      "Non-integer amountIn needs a native symbol (SOL, ETH, or BNB) or a whole-token amount already converted to base units.",
    );
  }
  const [whole, frac = ""] = trimmed.split(".");
  if (!/^\d+$/.test(whole) || !/^\d*$/.test(frac)) {
    throw new Error("amountIn must be a positive number");
  }
  const fracPadded = (frac + "0".repeat(decimals)).slice(0, decimals);
  const raw = `${whole}${fracPadded}`.replace(/^0+/, "");
  if (!raw) {
    throw new Error("amountIn must be greater than zero");
  }
  return raw;
}

const INTENT =
  /\b(quote|swap|trade|exchange)\s+([\d.]+)\s+(\S+)\s+(?:to|for)\s+(\S+)(?:\s+on\s+(\S+))?/i;

export function parseSwapIntent(
  text: string | undefined,
  options: Record<string, unknown> = {},
): Partial<SwapParams> {
  const fromText = text ? INTENT.exec(text) : null;
  const chainRaw =
    (typeof options.chain === "string" || typeof options.chain === "number"
      ? String(options.chain)
      : undefined) ?? fromText?.[5];
  const tokenIn =
    (typeof options.tokenIn === "string" && options.tokenIn) || fromText?.[3];
  const tokenOut =
    (typeof options.tokenOut === "string" && options.tokenOut) || fromText?.[4];
  const amountRaw =
    (typeof options.amountIn === "string" || typeof options.amountIn === "number"
      ? String(options.amountIn)
      : undefined) ?? fromText?.[2];
  const slippage =
    typeof options.slippageBps === "number" ? options.slippageBps : undefined;

  const chain = parseChain(chainRaw) ?? (tokenIn?.toUpperCase() === "SOL" ? "solana" : 8453);
  return {
    ...(chain !== undefined ? { chain } : {}),
    ...(tokenIn ? { tokenIn } : {}),
    ...(tokenOut ? { tokenOut } : {}),
    ...(amountRaw && tokenIn ? { amountIn: toBaseUnits(amountRaw, tokenIn) } : {}),
    ...(slippage !== undefined ? { slippageBps: slippage } : {}),
  };
}

export function requireSwapParams(partial: Partial<SwapParams>): SwapParams {
  if (!partial.tokenIn || !partial.tokenOut || !partial.amountIn || partial.chain === undefined) {
    throw new Error(
      "Need tokenIn, tokenOut, amountIn, and optionally a chain (for example: swap 0.01 SOL to <mint> on solana).",
    );
  }
  return partial as SwapParams;
}

export function quoteQuery(params: SwapParams): Record<string, string | number | undefined> {
  if (params.chain === "solana") {
    return {
      chain: "solana",
      inputMint: params.tokenIn.toUpperCase() === "SOL" ? "So11111111111111111111111111111111111111112" : params.tokenIn,
      outputMint: params.tokenOut.toUpperCase() === "SOL" ? "So11111111111111111111111111111111111111112" : params.tokenOut,
      amount: params.amountIn,
      slippageBps: params.slippageBps,
    };
  }
  return {
    chainId: params.chain,
    tokenIn: params.tokenIn,
    tokenOut: params.tokenOut,
    amountIn: params.amountIn,
    slippageBps: params.slippageBps,
  };
}

export function buildBody(
  params: SwapParams,
  quote: Record<string, unknown>,
  user: string,
): Record<string, unknown> {
  if (params.chain === "solana") {
    const q = quoteQuery(params);
    return {
      chain: "solana",
      inputMint: q.inputMint,
      outputMint: q.outputMint,
      amount: params.amountIn,
      user,
      quoteTicket: quote.quoteTicket,
      ...(params.slippageBps !== undefined ? { slippageBps: params.slippageBps } : {}),
    };
  }
  return {
    chainId: params.chain,
    tokenIn: params.tokenIn,
    tokenOut: params.tokenOut,
    amountIn: params.amountIn,
    recipient: user,
    quoteTicket: quote.quoteTicket,
    ...(params.slippageBps !== undefined ? { slippageBps: params.slippageBps } : {}),
  };
}

export function summarizeQuote(quote: Record<string, unknown>) {
  const inner = (quote.quote ?? {}) as Record<string, unknown>;
  const fee = (inner.fee ?? quote.fee) as Record<string, unknown> | undefined;
  return {
    expectedOut: inner.netOutAmount ?? quote.quotedOutNet,
    minOut: inner.minNetOutAmount,
    fee,
  };
}
