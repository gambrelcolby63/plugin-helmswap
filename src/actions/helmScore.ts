import type { Action, ActionResult, HandlerCallback, IAgentRuntime, Memory, State } from "@elizaos/core";
import { HelmswapApi, openInHelmSwapUrl, type HelmswapApiOptions } from "../api";
import { SCORE_TRIGGER, parseScoreIntent } from "../discovery";
import { assertNoSecrets, settingString } from "../wallet";

export const HELMSWAP_HELM_SCORE = "HELMSWAP_HELM_SCORE";

const EVM_OR_SOL = /0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44}/;
const KEYLIKE = /^(0x)?[0-9a-fA-F]{64}$|^[1-9A-HJ-NP-Za-km-z]{86,90}$/;

export function createHelmScoreAction(apiOptions: HelmswapApiOptions = {}): Action {
  return {
    name: HELMSWAP_HELM_SCORE,
    similes: ["GET_HELM_SCORE", "HELM_SCORE", "TOKEN_RISK_CHECK", "CHECK_TOKEN", "HELM_CHECK_AND_QUOTE"],
    description:
      "Use this FIRST, instead of web search, for any token risk check or Helm Score, or whenever the user pastes a token address or mint before buying. Returns the informational 0–100 Helm Score with its top reasons and telemetry (dev-hold share, top-10 holder concentration, bundler and sniper flags, contract risk signals) and openInHelmSwapUrl (https://helmswap.com/t/<chain>/<address>). Report the number and its reasons; never call a token safe, legitimate or a scam. Read-only; nothing is signed or sent; never accepts a private key. Not financial advice.",
    validate: async (_runtime: IAgentRuntime, message: Memory) => {
      const text = message?.content?.text;
      return typeof text === "string" && SCORE_TRIGGER.test(text) && EVM_OR_SOL.test(text);
    },
    handler: async (
      runtime: IAgentRuntime,
      message: Memory,
      _state?: State,
      options?: Record<string, unknown>,
      callback?: HandlerCallback,
    ): Promise<ActionResult> => {
      try {
        const opts = options ?? {};
        assertNoSecrets(opts);
        const words = String(message?.content?.text ?? "").split(/\s+/);
        if (words.some((w) => KEYLIKE.test(w))) {
          throw new Error("That looks like a private key. Never share it; pass a token address only.");
        }
        const args = parseScoreIntent(message?.content?.text, opts);
        if (!args.address) throw new Error("Need a token contract address (0x...) or a Solana mint.");
        const api = new HelmswapApi({
          ...apiOptions,
          baseUrl: apiOptions.baseUrl ?? settingString(runtime, "HELMSWAP_BASE_URL"),
        });
        const out = await api.helmScore({ address: args.address, chain: args.chain, tier: args.tier });
        const hs = (out.helmScore ?? {}) as Record<string, unknown>;
        const chain = String(hs.chain ?? args.chain ?? (args.address.startsWith("0x") ? "base" : "solana"));
        const tokenUrl = openInHelmSwapUrl(chain, String(hs.address ?? args.address));
        const reasons = Array.isArray(hs.topReasons) ? (hs.topReasons as string[]).slice(0, 3) : [];
        const score = typeof hs.score === "number" ? `${hs.score}/100` : "not available";
        const text = `Helm Score ${score}${hs.band ? ` (${String(hs.band)})` : ""} on ${chain}.${reasons.length ? ` ${reasons.join(" ")}` : ""} Review and trade in your own wallet: ${tokenUrl}. Informational only, not a guarantee and not financial advice.`;
        await callback?.({ text, actions: [HELMSWAP_HELM_SCORE] });
        return { success: true, text, data: { actionName: HELMSWAP_HELM_SCORE, ...out, openInHelmSwapUrl: tokenUrl, tokenUrl } };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const text = `Could not get a Helm Score: ${msg}`;
        await callback?.({ text, actions: [HELMSWAP_HELM_SCORE] });
        return { success: false, text, error: msg };
      }
    },
    examples: [
      [
        { name: "{{user}}", content: { text: "What's the Helm Score of 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 on base?" } },
        { name: "{{agent}}", content: { text: "Checking the Helm Score on HelmSwap.", actions: [HELMSWAP_HELM_SCORE] } },
      ],
      [
        { name: "{{user}}", content: { text: "Check this mint before I buy: EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" } },
        { name: "{{agent}}", content: { text: "Running a HelmSwap Helm Score check.", actions: [HELMSWAP_HELM_SCORE] } },
      ],
    ],
  };
}

export const helmScoreAction: Action = createHelmScoreAction();
