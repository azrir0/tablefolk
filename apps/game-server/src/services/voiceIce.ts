export interface VoiceIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export type VoiceTurnProvider = "cloudflare" | "metered" | "static" | "stun-only";

export interface VoiceIceConfigResult {
  iceServers: VoiceIceServer[];
  hasTurn: boolean;
  provider: VoiceTurnProvider;
}

export const DEFAULT_STUN_SERVERS: VoiceIceServer[] = [
  {
    urls: [
      "stun:stun.l.google.com:19302",
      "stun:stun1.l.google.com:19302",
      "stun:stun.cloudflare.com:3478",
    ],
  },
];

interface CachedTurnEntry {
  fingerprint: string;
  servers: VoiceIceServer[];
  provider: Exclude<VoiceTurnProvider, "static" | "stun-only">;
  expiresAt: number;
}

let cachedDynamicTurn: CachedTurnEntry | null = null;
let inflightFetch: Promise<CachedTurnEntry | null> | null = null;

export function clearVoiceIceCache(): void {
  cachedDynamicTurn = null;
  inflightFetch = null;
}

function hasTurnUrl(servers: VoiceIceServer[]): boolean {
  return servers.some((entry) => {
    const urls = Array.isArray(entry.urls) ? entry.urls : [entry.urls];
    return urls.some((u) => /^turns?:/i.test(u.trim()));
  });
}

/**
 * Browsers (Chrome/Firefox) reject port 53 candidates as unsafe ports.
 * Strip `:53` URLs when alternative ports (3478 / 80 / 443 / 5349) are present.
 */
function stripUnsafePort53(entry: VoiceIceServer): VoiceIceServer {
  if (!Array.isArray(entry.urls)) return entry;
  const filtered = entry.urls.filter((u) => !/:53($|\?)/i.test(u.trim()));
  return {
    ...entry,
    urls: filtered.length > 0 ? filtered : entry.urls,
  };
}

function normalizeServerList(raw: unknown): VoiceIceServer[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
  const out: VoiceIceServer[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawUrls = rec.urls ?? rec.url;
    let urls: string | string[] | null = null;
    if (typeof rawUrls === "string" && rawUrls.trim()) {
      urls = rawUrls.trim();
    } else if (Array.isArray(rawUrls)) {
      const cleaned = rawUrls
        .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
        .map((u) => u.trim());
      if (cleaned.length > 0) urls = cleaned;
    }
    if (!urls) continue;

    const entry: VoiceIceServer = { urls };
    if (typeof rec.username === "string" && rec.username) {
      entry.username = rec.username;
    }
    if (typeof rec.credential === "string" && rec.credential) {
      entry.credential = rec.credential;
    }
    out.push(stripUnsafePort53(entry));
  }
  return out;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCloudflareTurn(
  tokenId: string,
  apiToken: string,
  fetchImpl: typeof fetch
): Promise<VoiceIceServer[]> {
  const endpoint = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(
    tokenId
  )}/credentials/generate-ice-servers`;
  const res = await fetchWithTimeout(
    endpoint,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl: 3600 }),
    },
    4500,
    fetchImpl
  );
  if (!res.ok) {
    throw new Error(`Cloudflare TURN API returned ${res.status}`);
  }
  const data = (await res.json()) as { iceServers?: unknown };
  return normalizeServerList(data?.iceServers ?? data);
}

async function fetchMeteredTurn(
  apiUrl: string,
  fetchImpl: typeof fetch
): Promise<VoiceIceServer[]> {
  const res = await fetchWithTimeout(
    apiUrl,
    {
      method: "GET",
      headers: { Accept: "application/json" },
    },
    4500,
    fetchImpl
  );
  if (!res.ok) {
    throw new Error(`Metered TURN API returned ${res.status}`);
  }
  const data = (await res.json()) as { iceServers?: unknown } | unknown[];
  const raw = Array.isArray(data) ? data : data?.iceServers;
  return normalizeServerList(raw);
}

function resolveMeteredApiUrl(env: Record<string, string | undefined>): string | null {
  const explicitUrl = env.METERED_TURN_API_URL?.trim();
  if (explicitUrl) return explicitUrl;

  const domainRaw = env.METERED_TURN_DOMAIN?.trim();
  const apiKey = env.METERED_TURN_API_KEY?.trim();
  if (!domainRaw || !apiKey) return null;

  const stripped = domainRaw.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const host = stripped.includes(".") ? stripped : `${stripped}.metered.live`;
  return `https://${host}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`;
}

function resolveStaticTurn(env: Record<string, string | undefined>): VoiceIceServer | null {
  const turnUrlRaw = env.TURN_URL?.trim();
  if (!turnUrlRaw) return null;
  const urls = turnUrlRaw
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  if (urls.length === 0) return null;
  return stripUnsafePort53({
    urls,
    ...(env.TURN_USERNAME?.trim() ? { username: env.TURN_USERNAME.trim() } : {}),
    ...(env.TURN_CREDENTIAL?.trim() ? { credential: env.TURN_CREDENTIAL.trim() } : {}),
  });
}

/**
 * Resolves STUN + optional TURN ICE server credentials for WebRTC voice chat.
 * Supports (in priority order, all $0 free-tier friendly):
 * 1. Cloudflare Realtime TURN (CF_TURN_TOKEN_ID + CF_TURN_API_TOKEN — 1,000 GB/mo free)
 * 2. Metered.ca TURN API (METERED_TURN_DOMAIN + METERED_TURN_API_KEY, or METERED_TURN_API_URL)
 * 3. Static TURN credentials (TURN_URL + TURN_USERNAME + TURN_CREDENTIAL)
 * Always includes redundant public STUN servers as direct P2P fallback.
 */
export async function resolveVoiceIceServers(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<VoiceIceConfigResult> {
  const cfTokenId = env.CF_TURN_TOKEN_ID?.trim() || "";
  const cfApiToken = env.CF_TURN_API_TOKEN?.trim() || "";
  const meteredUrl = resolveMeteredApiUrl(env);
  const staticTurn = resolveStaticTurn(env);

  const dynamicProvider: "cloudflare" | "metered" | null =
    cfTokenId && cfApiToken ? "cloudflare" : meteredUrl ? "metered" : null;
  const fingerprint =
    dynamicProvider === "cloudflare"
      ? `cf:${cfTokenId}:${cfApiToken.slice(-6)}`
      : dynamicProvider === "metered"
        ? `metered:${meteredUrl}`
        : "";

  let dynamicServers: VoiceIceServer[] = [];
  let resolvedProvider: VoiceTurnProvider = "stun-only";

  if (dynamicProvider) {
    const now = Date.now();
    if (
      cachedDynamicTurn &&
      cachedDynamicTurn.fingerprint === fingerprint &&
      cachedDynamicTurn.expiresAt > now
    ) {
      dynamicServers = cachedDynamicTurn.servers;
      resolvedProvider = cachedDynamicTurn.provider;
    } else {
      if (!inflightFetch) {
        inflightFetch = (async (): Promise<CachedTurnEntry | null> => {
          try {
            const servers =
              dynamicProvider === "cloudflare"
                ? await fetchCloudflareTurn(cfTokenId, cfApiToken, fetchImpl)
                : await fetchMeteredTurn(meteredUrl!, fetchImpl);
            if (!hasTurnUrl(servers)) {
              throw new Error(`${dynamicProvider} TURN response contained no TURN relay URLs`);
            }
            const ttlMs = dynamicProvider === "cloudflare" ? 30 * 60 * 1000 : 10 * 60 * 1000;
            const entry: CachedTurnEntry = {
              fingerprint,
              servers,
              provider: dynamicProvider,
              expiresAt: Date.now() + ttlMs,
            };
            cachedDynamicTurn = entry;
            return entry;
          } catch (err) {
            console.warn(
              `[TableFolk Voice] Failed to fetch ${dynamicProvider} TURN credentials:`,
              err instanceof Error ? err.message : err
            );
            return null;
          } finally {
            inflightFetch = null;
          }
        })();
      }
      const fetched = await inflightFetch;
      if (fetched) {
        dynamicServers = fetched.servers;
        resolvedProvider = fetched.provider;
      }
    }
  }

  const iceServers: VoiceIceServer[] = [...DEFAULT_STUN_SERVERS, ...dynamicServers];
  if (staticTurn) {
    iceServers.push(staticTurn);
    if (resolvedProvider === "stun-only") {
      resolvedProvider = "static";
    }
  }

  const hasTurn = hasTurnUrl(iceServers);
  if (!hasTurn) {
    resolvedProvider = "stun-only";
  }

  return {
    iceServers,
    hasTurn,
    provider: resolvedProvider,
  };
}
