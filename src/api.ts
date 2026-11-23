export const DEFAULT_HELMSWAP_BASE_URL = "https://helmswap.com";
export const HELMSWAP_KEY_DOCS = "https://helmswap.com/developers";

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
