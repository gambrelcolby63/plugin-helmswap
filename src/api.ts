export const DEFAULT_HELMSWAP_BASE_URL = "https://helmswap.com";
export const HELMSWAP_KEY_DOCS = "https://helmswap.com/developers";

const SLUG_BY_ID: Record<string, string> = { "8453": "base", "56": "bnb", "1": "ethereum", "4663": "robinhood", "57073": "ink", "999": "hyperevm", "99901": "elysium", "5042": "arc", sol: "solana", bsc: "bnb", eth: "ethereum" };

/** HelmSwap token page where the user reviews and trades in their own wallet: https://helmswap.com/t/<chain>/<address>. */
export function openInHelmSwapUrl(chain: string | number, address: string, origin: string = DEFAULT_HELMSWAP_BASE_URL): string {
  const c = String(chain).trim().toLowerCase();
  return `${origin.replace(/\/+$/, "")}/t/${encodeURIComponent(SLUG_BY_ID[c] ?? c)}/${encodeURIComponent(address.trim())}`;
}

export class HelmswapApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "HelmswapApiError";
  }
}

export type HelmswapApiOptions = {
  baseUrl?: string;
  /** Free bot-tier key, sent as X-Helm-Key. Never a wallet private key. */
  apiKey?: string;
  fetch?: typeof fetch;
};

export class HelmswapApi {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HelmswapApiOptions = {}) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_HELMSWAP_BASE_URL).replace(/\/$/, "");
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetch ?? fetch;
  }

  get hasApiKey() {
    return Boolean(this.apiKey);
  }

  async quote(params: Record<string, string | number | undefined>) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        query.set(key, String(value));
      }
    }
    return this.request("GET", `/api/v1/quote?${query.toString()}`);
  }

  async buildTx(body: Record<string, unknown>) {
    return this.request("POST", "/api/v1/build-tx", body);
  }

  /** Live trending / new / gainers / losers / (Solana) final-stretch and migrated tokens. Read-only, zero-auth. */
  async trendingTokens(args: { chain?: string; feed?: string; limit?: number } = {}) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(args)) if (v !== undefined) clean[k] = v;
    const out = await this.mcpTool("get_trending_tokens", clean);
    const items = Array.isArray(out.items) ? (out.items as Record<string, unknown>[]) : [];
    for (const it of items) {
      if (!it.openInHelmSwapUrl && typeof it.address === "string") {
        it.openInHelmSwapUrl = openInHelmSwapUrl(String(it.chain ?? args.chain ?? "solana"), it.address);
      }
    }
    return { ...out, items };
  }

  /** Informational 0–100 Helm Score with telemetry and a live buy quote. Read-only, zero-auth. */
  async helmScore(args: { address: string; chain?: string; tier?: "fast" | "full"; walletAddress?: string }) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(args)) if (v !== undefined && v !== "") clean[k] = v;
    return this.mcpTool("get_helm_score", clean);
  }

  /** POST <baseUrl>/mcp JSON-RPC tools/call on the public HelmSwap MCP endpoint. The API key is never sent there. */
  async mcpTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const response = await this.fetchImpl(`${this.baseUrl}/mcp`, {
      method: "POST",
      headers: { accept: "application/json, text/event-stream", "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    const text = await response.text();
    let rpc: Record<string, unknown> | null = null;
    try {
      rpc = JSON.parse(text);
    } catch {
      for (const line of text.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        try {
          rpc = JSON.parse(line.slice(5).trim());
        } catch {
          /* skip */
        }
      }
    }
    if (!response.ok || !rpc) {
      throw new HelmswapApiError(`HelmSwap ${name} failed (${response.status})`, response.status || 502);
    }
    if (rpc.error) {
      const e = rpc.error as { message?: string; code?: unknown };
      throw new HelmswapApiError(e.message ?? `HelmSwap ${name} failed`, 502, e.code != null ? String(e.code) : undefined);
    }
    const result = (rpc.result ?? {}) as { isError?: boolean; structuredContent?: unknown; content?: { type?: string; text?: string }[] };
    const msg = (result.content ?? []).find((c) => c?.type === "text")?.text ?? "";
    if (result.isError) throw new HelmswapApiError(msg || `HelmSwap ${name} returned an error`, 400, "TOOL_ERROR");
    if (result.structuredContent && typeof result.structuredContent === "object") {
      return result.structuredContent as Record<string, unknown>;
    }
    try {
      return JSON.parse(msg) as Record<string, unknown>;
    } catch {
      throw new HelmswapApiError(`HelmSwap ${name} returned no structured result`, 502, "NO_RESULT");
    }
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body?: Record<string, unknown>,
  ) {
    const headers: Record<string, string> = { accept: "application/json" };
    if (body) {
      headers["content-type"] = "application/json";
    }
    if (this.apiKey) {
      headers["X-Helm-Key"] = this.apiKey;
    }

    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    let json: Record<string, unknown>;
    try {
      json = (await response.json()) as Record<string, unknown>;
    } catch {
      throw new HelmswapApiError(
        `HelmSwap returned a non-JSON response (${response.status})`,
        response.status,
      );
    }

    if (!response.ok || json?.ok === false) {
      throw new HelmswapApiError(
        (typeof json?.error === "string" && json.error) ||
          `HelmSwap request failed (${response.status})`,
        response.status,
        typeof json?.code === "string" ? json.code : undefined,
      );
    }

    return json;
  }
}
