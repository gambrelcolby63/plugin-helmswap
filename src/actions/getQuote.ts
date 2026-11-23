import type {
  Action,
  ActionResult,
  HandlerCallback,
  IAgentRuntime,
  Memory,
  State,
} from "@elizaos/core";
import { HelmswapApi, type HelmswapApiOptions } from "../api";
import { parseSwapIntent, requireSwapParams, quoteQuery, summarizeQuote } from "../params";
import { settingString } from "../wallet";

export const HELMSWAP_GET_QUOTE = "HELMSWAP_GET_QUOTE";

export function createGetQuoteAction(apiOptions: HelmswapApiOptions = {}): Action {
  return {
    name: HELMSWAP_GET_QUOTE,
    similes: ["HELMSWAP_QUOTE", "QUOTE_SWAP", "GET_SWAP_QUOTE"],
    description:
      "Get a HelmSwap quote for a token swap. Returns the expected output, the minimum output, and the disclosed fee. Nothing is signed or sent.",
    validate: async (_runtime: IAgentRuntime, message: Memory) => {
      const text = message?.content?.text;
      return typeof text === "string" && /\b(quote|swap|trade|exchange)\b/i.test(text);
    },
    handler: async (
      runtime: IAgentRuntime,
      message: Memory,
      _state?: State,
      options?: Record<string, unknown>,
      callback?: HandlerCallback,
    ): Promise<ActionResult> => {
      try {
        const params = requireSwapParams(
          parseSwapIntent(message?.content?.text, options ?? {}),
        );
        const api = new HelmswapApi({
          ...apiOptions,
          baseUrl: apiOptions.baseUrl ?? settingString(runtime, "HELMSWAP_BASE_URL"),
          apiKey: apiOptions.apiKey ?? settingString(runtime, "HELMSWAP_API_KEY"),
        });
        const quote = await api.quote(quoteQuery(params));
        const summary = summarizeQuote(quote);
        const text = `HelmSwap quote: expected out ${summary.expectedOut}, min out ${summary.minOut}. A fee is disclosed in the quote. Nothing was signed or sent.`;
        await callback?.({ text, actions: [HELMSWAP_GET_QUOTE] });
        return {
          success: true,
          text,
          data: { actionName: HELMSWAP_GET_QUOTE, params, ...summary },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const text = `Could not get a HelmSwap quote: ${msg}`;
        await callback?.({ text, actions: [HELMSWAP_GET_QUOTE] });
        return { success: false, text, error: msg };
      }
    },
    examples: [
      [
        {
          name: "{{user}}",
          content: { text: "Quote 0.01 SOL to EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v on solana" },
        },
        {
          name: "{{agent}}",
          content: { text: "I'll get a HelmSwap quote.", actions: [HELMSWAP_GET_QUOTE] },
        },
      ],
    ],
  };
}

export const getQuoteAction: Action = createGetQuoteAction();
