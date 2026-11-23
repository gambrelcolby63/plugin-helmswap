import type {
  Action,
  ActionResult,
  HandlerCallback,
  IAgentRuntime,
  Memory,
  State,
} from "@elizaos/core";
import { HelmswapApi, HELMSWAP_KEY_DOCS, type HelmswapApiOptions } from "../api";
import {
  parseSwapIntent,
  requireSwapParams,
  quoteQuery,
  buildBody,
  summarizeQuote,
} from "../params";
import {
  defaultSignAndSend,
  getWalletAddress,
  resolveWallet,
  settingString,
  type HelmswapWallet,
  type SignAndSend,
} from "../wallet";

export const HELMSWAP_SWAP = "HELMSWAP_SWAP";

export type SwapActionOptions = HelmswapApiOptions & {
  wallet?: HelmswapWallet;
  signAndSend?: SignAndSend;
};

export function createSwapAction(actionOptions: SwapActionOptions = {}): Action {
  return {
    name: HELMSWAP_SWAP,
    similes: ["HELMSWAP_TRADE", "SWAP_WITH_HELMSWAP", "TRADE_WITH_HELMSWAP"],
    description:
      "Swap tokens through HelmSwap. HelmSwap returns an unsigned transaction; the agent's own wallet signs and sends it. The API never signs or broadcasts. Building a Solana swap needs a free HELMSWAP_API_KEY from https://helmswap.com/developers.",
    validate: async (_runtime: IAgentRuntime, message: Memory) => {
      const text = message?.content?.text;
      return typeof text === "string" && /\b(swap|trade|exchange)\b/i.test(text);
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
        const apiKey = actionOptions.apiKey ?? settingString(runtime, "HELMSWAP_API_KEY");
        if (params.chain === "solana" && !apiKey) {
          throw new Error(
            `Building a Solana swap needs a free HelmSwap API key. Create one at ${HELMSWAP_KEY_DOCS} and set HELMSWAP_API_KEY.`,
          );
        }
        const wallet = resolveWallet(runtime, actionOptions.wallet);
        if (!wallet && !actionOptions.signAndSend) {
          throw new Error(
            "No agent wallet is available to sign the swap. Enable the agent wallet plugin, or pass wallet / signAndSend when creating this plugin.",
          );
        }

        const api = new HelmswapApi({
          ...actionOptions,
          baseUrl: actionOptions.baseUrl ?? settingString(runtime, "HELMSWAP_BASE_URL"),
          apiKey,
        });
        const quote = await api.quote(quoteQuery(params));
        const impact = quote.priceImpact as { buildable?: boolean; warning?: string } | undefined;
        if (impact?.buildable === false) {
          throw new Error(impact.warning || "HelmSwap refused to build this swap.");
        }

        const user = wallet
          ? await getWalletAddress(wallet, params.chain)
          : typeof options?.user === "string"
            ? options.user
            : "";
        if (!user) {
          throw new Error("Could not read the agent wallet address.");
        }

        const built = await api.buildTx(buildBody(params, quote, user));
        const tx = built.tx as
          | { transactionBase64?: string; to?: string; data?: string; value?: string; chainId?: number }
          | undefined;
        if (!tx) {
          throw new Error("HelmSwap did not return a transaction");
        }

        const payload = {
          chain: params.chain,
          evmTx:
            params.chain === "solana"
              ? undefined
              : { to: String(tx.to), data: String(tx.data), value: tx.value, chainId: tx.chainId ?? params.chain },
          solanaTx:
            params.chain === "solana" ? { transactionBase64: String(tx.transactionBase64) } : undefined,
        };

        const signAndSend = actionOptions.signAndSend;
        const hash = signAndSend
          ? await signAndSend(payload)
          : await defaultSignAndSend(wallet as HelmswapWallet, payload);

        const summary = summarizeQuote(quote);
        const text = `HelmSwap swap submitted: ${hash}. Expected out ${summary.expectedOut}, min out ${summary.minOut}.`;
        await callback?.({ text, actions: [HELMSWAP_SWAP] });
        return {
          success: true,
          text,
          data: { actionName: HELMSWAP_SWAP, hash, params, ...summary },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const text = `Could not complete the HelmSwap swap: ${msg}`;
        await callback?.({ text, actions: [HELMSWAP_SWAP] });
        return { success: false, text, error: msg };
      }
    },
    examples: [
      [
        {
          name: "{{user}}",
          content: { text: "Swap 0.01 SOL to EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v on solana" },
        },
        {
          name: "{{agent}}",
          content: { text: "I'll build the swap and sign it with the agent wallet.", actions: [HELMSWAP_SWAP] },
        },
      ],
    ],
  };
}

export const swapAction: Action = createSwapAction();
