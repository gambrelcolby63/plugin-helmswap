import type { Plugin } from "@elizaos/core";
import { createGetQuoteAction, getQuoteAction, HELMSWAP_GET_QUOTE } from "./actions/getQuote";
import { createSwapAction, swapAction, HELMSWAP_SWAP, type SwapActionOptions } from "./actions/swap";
import { assertNoSecrets } from "./wallet";

export { HelmswapApi, HelmswapApiError, DEFAULT_HELMSWAP_BASE_URL, HELMSWAP_KEY_DOCS } from "./api";
export { HELMSWAP_GET_QUOTE, createGetQuoteAction, getQuoteAction } from "./actions/getQuote";
export { HELMSWAP_SWAP, createSwapAction, swapAction } from "./actions/swap";
export type { SwapActionOptions } from "./actions/swap";
export type { HelmswapWallet, SignAndSend, BuiltSwap } from "./wallet";

const description =
  "Quote and swap tokens through HelmSwap. The API returns an unsigned transaction; the agent's own wallet signs and sends it. The plugin never holds keys.";

export function createHelmswapPlugin(options: SwapActionOptions = {}): Plugin {
  assertNoSecrets(options as Record<string, unknown>);
  return {
    name: "helmswap",
    description,
    actions: [createGetQuoteAction(options), createSwapAction(options)],
  };
}

export const helmswapPlugin: Plugin = {
  name: "helmswap",
  description,
  actions: [getQuoteAction, swapAction],
};

export default helmswapPlugin;
