/** Intent parsing for the read-only discovery actions (trending tokens, Helm Score). */
export const TRENDING_CHAINS = ["solana", "base", "hyperevm", "ethereum", "bnb", "ink", "elysium", "arc", "robinhood"] as const;
export const TRENDING_FEEDS = ["trending", "new", "final-stretch", "migrated", "gainers", "losers"] as const;

const CHAIN_WORDS: [RegExp, string][] = [
  [/\b(solana|sol)\b/i, "solana"],
  [/\bbase\b/i, "base"],
  [/\b(hyperevm|hyperliquid evm|hype)\b/i, "hyperevm"],
  [/\b(ethereum|eth mainnet|mainnet)\b/i, "ethereum"],
  [/\b(bnb|bsc|bnb chain)\b/i, "bnb"],
  [/\bink\b/i, "ink"],
  [/\belysium\b/i, "elysium"],
  [/\barc\b/i, "arc"],
  [/\b(robinhood|robinhood chain)\b/i, "robinhood"],
];

export const TRENDING_TRIGGER =
  /\b(trending|hot|hottest|new (tokens?|coins?|launch(es)?|pairs?)|newest|launch(ing|es)?|graduat(ing|ed|ion)|final[- ]stretch|bonding|migrat(ed|ing)|gainers?|losers?|movers?|pumping|top tokens?|what('s| is) moving)\b/i;

export const SCORE_TRIGGER = /\b(helm ?score|score|risk|risky|rug|honeypot|check|audit|legit|safe|safety|red flags?)\b/i;

const EVM_ADDR = /\b0x[0-9a-fA-F]{40}\b/;
const SOL_ADDR = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/;

export function chainFromText(text: string | undefined): string | undefined {
  if (!text) return undefined;
  for (const [re, slug] of CHAIN_WORDS) if (re.test(text)) return slug;
  return undefined;
}

export function parseTrendingIntent(text: string | undefined, options: Record<string, unknown> = {}) {
  const t = text ?? "";
  let feed: string = "trending";
  if (/final[- ]stretch|graduating|bonding|about to graduate|close to graduat/i.test(t)) feed = "final-stretch";
  else if (/\b(migrated|graduated|just graduated)\b/i.test(t)) feed = "migrated";
  else if (/\bgainers?\b|\bup the most\b|\bpumping\b/i.test(t)) feed = "gainers";
  else if (/\blosers?\b|\bdown the most\b|\bdumping\b/i.test(t)) feed = "losers";
  else if (/\b(new|newest|fresh|just launched|launch(es|ing)?)\b/i.test(t)) feed = "new";
  const optFeed = typeof options.feed === "string" && (TRENDING_FEEDS as readonly string[]).includes(options.feed) ? options.feed : undefined;
  const optChain = typeof options.chain === "string" && (TRENDING_CHAINS as readonly string[]).includes(options.chain.toLowerCase()) ? options.chain.toLowerCase() : undefined;
  const finalFeed = optFeed ?? feed;
  const chain = optChain ?? chainFromText(t) ?? "solana";
  const m = /\btop\s+(\d{1,2})\b|\b(\d{1,2})\s+(tokens?|coins?)\b/i.exec(t);
  const rawLimit = typeof options.limit === "number" ? options.limit : m ? Number(m[1] ?? m[2]) : 10;
  const limit = Math.max(1, Math.min(20, Math.floor(rawLimit)));
  return { chain: finalFeed === "final-stretch" || finalFeed === "migrated" ? "solana" : chain, feed: finalFeed, limit };
}

export function parseScoreIntent(text: string | undefined, options: Record<string, unknown> = {}) {
  const t = text ?? "";
  const optAddr = typeof options.address === "string" ? options.address.trim() : undefined;
  const evm = EVM_ADDR.exec(t)?.[0];
  const sol = evm ? undefined : SOL_ADDR.exec(t)?.[0];
  const address = optAddr || evm || sol;
  const chain = (typeof options.chain === "string" && options.chain) || chainFromText(t) || (address ? (address.startsWith("0x") ? undefined : "solana") : undefined);
  const tier = options.tier === "fast" || /\b(fast|quick)\b/i.test(t) ? "fast" : undefined;
  return { address, chain, tier } as { address?: string; chain?: string; tier?: "fast" };
}

export function fmtUsd(n: unknown): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "n/a";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toPrecision(3)}`;
}
