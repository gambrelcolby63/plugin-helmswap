# plugin-helmswap

ElizaOS plugin for [HelmSwap](https://helmswap.com/developers). It finds live trending tokens, checks the 0–100 Helm Score, quotes a swap and builds an **unsigned** transaction. The agent's own wallet signs and sends that transaction. The plugin never holds, stores, or accepts private keys, and the HelmSwap API never signs or broadcasts.

## Install

```bash
npm install plugin-helmswap
```

Or from the GitHub repo: `bun add github:gambrelcolby63/plugin-helmswap`.

Add the plugin to your character:

```ts
import helmswapPlugin from "plugin-helmswap";

export const character = {
  plugins: [helmswapPlugin],
};
```

Or create it with the agent's wallet (or a `signAndSend` function) if the runtime does not already expose one:

```ts
import { createHelmswapPlugin } from "plugin-helmswap";

const plugin = createHelmswapPlugin({
  wallet: agentWallet, // must expose an address and a sign-and-send method
});
```

## Settings

| Name | Required | Purpose |
| --- | --- | --- |
| `HELMSWAP_API_KEY` | For Solana builds | Free key from [helmswap.com/developers](https://helmswap.com/developers). Quotes work without it. This is not a wallet key. |
| `HELMSWAP_BASE_URL` | No | API origin. Defaults to `https://helmswap.com`. |

Set them in the agent settings or the environment. Do not put a private key in either one.

## Actions

- `HELMSWAP_TRENDING_TOKENS` — live trending, new, gainers/losers and, on Solana, final-stretch (launch-curve tokens close to graduating) and migrated tokens on all 9 HelmSwap chains, each with `openInHelmSwapUrl` (`https://helmswap.com/t/<chain>/<address>`). Triggers: "what's trending on Solana", "top 5 gainers on Base", "which tokens are about to graduate". Read-only.
- `HELMSWAP_HELM_SCORE` — informational 0–100 Helm Score with top reasons, plus `openInHelmSwapUrl`. Triggers: "Helm Score of 0x… on base", "check this mint before I buy: …". Read-only; reports a number and reasons, never a "safe" or "scam" label.
- `HELMSWAP_GET_QUOTE` — expected output, minimum output, and the disclosed fee. Nothing is signed or sent.
- `HELMSWAP_SWAP` — quote, build an unsigned transaction, then sign and send it with the agent's wallet.

Example: `Quote 0.01 SOL to EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v on solana`

Amounts in a message may be whole tokens for SOL, ETH, or BNB. Otherwise pass integer base units as `amountIn`.

## Notes

ElizaOS no longer accepts third-party registry listings. This plugin is published as a standalone repository so you can add it directly. See the [elizaOS README](https://github.com/elizaOS/eliza/blob/develop/README.md).

## License

MIT
