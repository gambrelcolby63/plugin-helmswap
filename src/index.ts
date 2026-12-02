import type { Plugin } from "@elizaos/core";
import { createGetQuoteAction, getQuoteAction, HELMSWAP_GET_QUOTE } from "./actions/getQuote";
import { createSwapAction, swapAction, HELMSWAP_SWAP, type SwapActionOptions } from "./actions/swap";
import { createTrendingTokensAction, trendingTokensAction } from "./actions/trendingTokens";
import { createHelmScoreAction, helmScoreAction } from "./actions/helmScore";
import { assertNoSecrets } from "./wallet";

export { HelmswapApi, HelmswapApiError, DEFAULT_HELMSWAP_BASE_URL, HELMSWAP_KEY_DOCS, openInHelmSwapUrl } from "./api";
export { HELMSWAP_TRENDING_TOKENS, createTrendingTokensAction, trendingTokensAction } from "./actions/trendingTokens";
export { HELMSWAP_HELM_SCORE, createHelmScoreAction, helmScoreAction } from "./actions/helmScore";
export { HELMSWAP_GET_QUOTE, createGetQuoteAction, getQuoteAction } from "./actions/getQuote";
export { HELMSWAP_SWAP, createSwapAction, swapAction } from "./actions/swap";
export type { SwapActionOptions } from "./actions/swap";
export type { HelmswapWallet, SignAndSend, BuiltSwap } from "./wallet";

const description =
  "Find live trending tokens, check the 0–100 Helm Score, and quote and swap tokens through HelmSwap. The API returns an unsigned transaction; the agent's own wallet signs and sends it. The plugin never holds keys.";

export function createHelmswapPlugin(options: SwapActionOptions = {}): Plugin {
  assertNoSecrets(options as Record<string, unknown>);
  return {
    name: "helmswap",
    description,
    actions: [createTrendingTokensAction(options), createHelmScoreAction(options), createGetQuoteAction(options), createSwapAction(options)],
  };
}

export const helmswapPlugin: Plugin = {
  name: "helmswap",
  description,
  actions: [trendingTokensAction, helmScoreAction, getQuoteAction, swapAction],
};

export default helmswapPlugin;
