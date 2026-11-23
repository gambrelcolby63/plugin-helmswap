/**
 * Resolve the agent's own wallet and ask it to sign/send.
 * This plugin never accepts, stores, or logs private keys.
 */

const FORBIDDEN = new Set([
  "privateKey",
  "private_key",
  "secretKey",
  "mnemonic",
  "seed",
  "seedPhrase",
  "signer",
]);

export type SignAndSend = (built: BuiltSwap) => Promise<string>;

export type BuiltSwap = {
  chain: "solana" | number;
  evmTx?: { to: string; data: string; value?: string; chainId?: number };
  solanaTx?: { transactionBase64: string };
};

export type HelmswapWallet = {
  getAddress?: (chain?: string | number) => Promise<string> | string;
  getPublicKey?: () => Promise<string> | string;
  address?: string;
  publicKey?: { toBase58?: () => string; toString?: () => string } | string;
  signAndSendTransaction?: (tx: unknown) => Promise<unknown>;
  sendTransaction?: (tx: unknown) => Promise<unknown>;
  sendRawTransaction?: (tx: string) => Promise<unknown>;
};

export function assertNoSecrets(options: Record<string, unknown>): void {
  for (const key of Object.keys(options)) {
    if (FORBIDDEN.has(key)) {
      throw new Error(
        `plugin-helmswap does not accept "${key}". Pass the agent's wallet or a signAndSend function; this plugin never holds keys.`,
      );
    }
  }
}

function asHash(result: unknown): string {
  if (typeof result === "string" && result) return result;
  if (result && typeof result === "object") {
    const o = result as Record<string, unknown>;
    for (const key of ["hash", "signature", "txid", "transaction"]) {
      if (typeof o[key] === "string" && o[key]) return o[key] as string;
    }
  }
  throw new Error("The agent wallet did not return a transaction hash");
}

export async function getWalletAddress(
  wallet: HelmswapWallet,
  chain: "solana" | number,
): Promise<string> {
  if (typeof wallet.getAddress === "function") {
    return String(await wallet.getAddress(chain));
  }
  if (typeof wallet.getPublicKey === "function") {
    return String(await wallet.getPublicKey());
  }
  if (typeof wallet.address === "string" && wallet.address) return wallet.address;
  if (typeof wallet.publicKey === "string" && wallet.publicKey) return wallet.publicKey;
  if (wallet.publicKey && typeof wallet.publicKey === "object") {
    if (typeof wallet.publicKey.toBase58 === "function") return wallet.publicKey.toBase58();
    if (typeof wallet.publicKey.toString === "function") return wallet.publicKey.toString();
  }
  throw new Error("The agent wallet did not provide an address");
}

export async function defaultSignAndSend(
  wallet: HelmswapWallet,
  built: BuiltSwap,
): Promise<string> {
  if (built.chain === "solana") {
    const b64 = built.solanaTx?.transactionBase64;
    if (!b64) throw new Error("HelmSwap did not return a Solana transaction");
    if (typeof wallet.sendRawTransaction === "function") {
      return asHash(await wallet.sendRawTransaction(b64));
    }
    if (typeof wallet.signAndSendTransaction === "function") {
      return asHash(await wallet.signAndSendTransaction(b64));
    }
    if (typeof wallet.sendTransaction === "function") {
      return asHash(await wallet.sendTransaction(b64));
    }
  } else {
    const evm = built.evmTx;
    if (!evm) throw new Error("HelmSwap did not return an EVM transaction");
    if (typeof wallet.signAndSendTransaction === "function") {
      return asHash(await wallet.signAndSendTransaction(evm));
    }
    if (typeof wallet.sendTransaction === "function") {
      return asHash(await wallet.sendTransaction(evm));
    }
  }
  throw new Error(
    "The agent wallet has no sign-and-send method this plugin can call. Pass signAndSend when creating the plugin, or enable the agent wallet plugin.",
  );
}

type RuntimeLike = {
  getService?: (name: string) => unknown;
  getSetting?: (name: string) => unknown;
};

export function resolveWallet(
  runtime: RuntimeLike | undefined,
  explicit?: HelmswapWallet,
): HelmswapWallet | undefined {
  if (explicit) return explicit;
  const service =
    runtime?.getService?.("wallet-backend") ?? runtime?.getService?.("wallet");
  if (service && typeof service === "object") return service as HelmswapWallet;
  return undefined;
}

export function settingString(runtime: RuntimeLike | undefined, key: string): string | undefined {
  const v = runtime?.getSetting?.(key);
  if (typeof v === "string" && v.trim()) return v.trim();
  const env = process.env[key];
  if (typeof env === "string" && env.trim()) return env.trim();
  return undefined;
}
