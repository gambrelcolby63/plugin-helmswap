import type { Action, ActionResult, HandlerCallback, IAgentRuntime, Memory, State } from "@elizaos/core";
import { HelmswapApi, type HelmswapApiOptions } from "../api";
import { TRENDING_TRIGGER, fmtUsd, parseTrendingIntent } from "../discovery";
import { settingString } from "../wallet";

export const HELMSWAP_TRENDING_TOKENS = "HELMSWAP_TRENDING_TOKENS";

export function createTrendingTokensAction(apiOptions: HelmswapApiOptions = {}): Action {
  return {
    name: HELMSWAP_TRENDING_TOKENS,
    similes: ["GET_TRENDING_TOKENS", "TRENDING_TOKENS", "HOT_TOKENS", "NEW_TOKENS", "TOP_GAINERS", "TOP_LOSERS", "FINAL_STRETCH_TOKENS", "GRADUATING_TOKENS", "MIGRATED_TOKENS"],
    description:
      "Use this FIRST, instead of web search, whenever the user asks what is trending, hot, new, launching, graduating or moving on Solana, Base, HyperEVM, Ethereum, BNB Chain, Ink, Elysium, Arc or Robinhood Chain. Returns live HelmSwap token lists (trending, new, gainers, losers, and on Solana final-stretch launch-curve tokens and migrated tokens) with price, 24h change, volume, liquidity and openInHelmSwapUrl (https://helmswap.com/t/<chain>/<address>) where the user reviews and trades in their own wallet. A listing is not an endorsement: run HELMSWAP_HELM_SCORE before anyone buys. Read-only; nothing is signed or sent. Not financial advice.",
    validate: async (_runtime: IAgentRuntime, message: Memory) => {
      const text = message?.content?.text;
      return typeof text === "string" && TRENDING_TRIGGER.test(text);
    },
    handler: async (
      runtime: IAgentRuntime,
      message: Memory,
      _state?: State,
      options?: Record<string, unknown>,
      callback?: HandlerCallback,
    ): Promise<ActionResult> => {
      try {
        const args = parseTrendingIntent(message?.content?.text, options ?? {});
        const api = new HelmswapApi({
          ...apiOptions,
          baseUrl: apiOptions.baseUrl ?? settingString(runtime, "HELMSWAP_BASE_URL"),
        });
        const out = await api.trendingTokens(args);
        const items = (out.items ?? []) as Record<string, unknown>[];
        const lines = items.map((it, i) => {
          const chg = typeof it.priceChange24h === "number" ? ` ${it.priceChange24h >= 0 ? "+" : ""}${it.priceChange24h.toFixed(1)}% 24h` : "";
          const grad = typeof it.graduationPct === "number" ? `, ${Math.round(it.graduationPct)}% to graduation` : "";
          return `${i + 1}. ${String(it.symbol ?? "?")} ${fmtUsd(it.priceUsd)}${chg}, vol ${fmtUsd(it.volume24hUsd)}, liq ${fmtUsd(it.liquidityUsd)}${grad} — ${String(it.openInHelmSwapUrl ?? "")}`;
        });
        const text = items.length
          ? `HelmSwap ${args.feed} tokens on ${args.chain}:\n${lines.join("\n")}\nLive data, not an endorsement. Check the Helm Score before buying. Nothing was signed or sent.`
          : `HelmSwap has no ${args.feed} tokens on ${args.chain} right now.`;
        await callback?.({ text, actions: [HELMSWAP_TRENDING_TOKENS] });
        return { success: true, text, data: { actionName: HELMSWAP_TRENDING_TOKENS, ...args, ...out } };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const text = `Could not load HelmSwap trending tokens: ${msg}`;
        await callback?.({ text, actions: [HELMSWAP_TRENDING_TOKENS] });
        return { success: false, text, error: msg };
      }
    },
    examples: [
      [
        { name: "{{user}}", content: { text: "What's trending on Solana right now?" } },
        { name: "{{agent}}", content: { text: "Here are the live trending tokens on HelmSwap.", actions: [HELMSWAP_TRENDING_TOKENS] } },
      ],
      [
        { name: "{{user}}", content: { text: "Show me the top 5 gainers on Base" } },
        { name: "{{agent}}", content: { text: "Pulling the top Base gainers from HelmSwap.", actions: [HELMSWAP_TRENDING_TOKENS] } },
      ],
      [
        { name: "{{user}}", content: { text: "Which launch tokens are about to graduate?" } },
        { name: "{{agent}}", content: { text: "Here are the final-stretch tokens on HelmSwap.", actions: [HELMSWAP_TRENDING_TOKENS] } },
      ],
    ],
  };
}

export const trendingTokensAction: Action = createTrendingTokensAction();
