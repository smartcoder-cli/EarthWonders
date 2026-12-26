/**
 * Smart Cascading Tile Loader, Circuit Breaker & Fast Tile Fallback Resampler
 *
 * Core goals:
 * 1. Resolve ArcGIS placeholder tiles, 403s, CORS blocks, or 404s in remote regions (e.g. Machu Picchu).
 * 2. Trip a domain-level circuit breaker after repeated 403 / TypeError (CORS) failures so we stop hammering
 *    a blocked host and avoid endless same-domain fallback & console error storms.
 * 3. Route failed or circuit-broken requests to a live-verified secondary satellite source
 *    (EOX Sentinel-2 Cloudless 2020) and finally to bundled local z=0..1 fallback tiles so the globe is never black.
 *
 * Performance architecture:
 * 1. Zero-overhead Pass-through:
 *    Normal HD satellite tiles (HTTP 200, non-text error page, Content-Length > 3500 bytes) return the native Response untouched.
 * 2. Bounded Timeout & Transient Retry:
 *    Attach an independent AbortController timeout to external tile requests, retry once on timeout/408/429/5xx
 *    (with cache: "reload" on suspected CORS/cache-poisoning TypeError), and skip retrying hard 403/404 responses.
 * 3. Cascading Failover:
 *    Primary host -> Ancestor resample (only while primary circuit is closed) -> Secondary Sentinel-2 -> Local z=0..1 tiles.
 */

export interface TileCoords {
  baseUrl: string;
  z: number;
  y: number;
  x: number;
  search: string;
}

export interface TileProviderOptions {
  /** Timeout (ms) for a single external tile fetch (default 9000ms) */
  timeoutMs?: number;
  /** Fast retry count for transient network errors or HTTP 408/429/5xx (default 1) */
  retryCount?: number;
  /** Base retry backoff delay in ms (default 280ms) */
  retryDelayMs?: number;
  /** Consecutive 403 / CORS TypeError count required to trip a host circuit breaker (default 5) */
  circuitFailureThreshold?: number;
  /** Base URL prefix for Vite static assets (defaults to import.meta.env.BASE_URL or "/") */
  localBaseUrl?: string;
  /** Optional custom resample callback (for injection in headless unit tests) */
  resampleTile?: (coords: TileCoords, originalFetch: typeof fetch, signal: AbortSignal | null) => Promise<ArrayBuffer | null>;
}

export const PRIMARY_IMAGERY_HOST = "server.arcgisonline.com";

/**
 * Live-verified secondary public satellite imagery (EOX Sentinel-2 Cloudless 2020, EPSG:3857).
 * Attribution: "Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH" (CC-BY 4.0).
 */
export const SECONDARY_SATELLITE_TEMPLATE =
  "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg";
export const SECONDARY_SATELLITE_MAX_ZOOM = 15;
export const LOCAL_FALLBACK_MAX_ZOOM = 1;

const TILE_URL_PATTERN = /(https?:\/\/[^\/]+(?:\/[^\/]+)*\/tile\/)(\d+)\/(\d+)\/(\d+)(\?.*)?$/i;

const DEFAULT_TILE_TIMEOUT_MS = 9000;
const DEFAULT_TRANSIENT_RETRIES = 1;
const DEFAULT_RETRY_DELAY_MS = 280;
const DEFAULT_CIRCUIT_FAILURE_THRESHOLD = 5;

interface HostCircuitState {
  failures: number;
  open: boolean;
  warned: boolean;
  retryAt?: number;
}

const hostCircuits = new Map<string, HostCircuitState>();

function getOrCreateCircuit(host: string): HostCircuitState {
  let state = hostCircuits.get(host);
  if (!state) {
    state = { failures: 0, open: false, warned: false };
    hostCircuits.set(host, state);
  }
  return state;
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function recordHostSuccess(host: string): void {
  if (!host) return;
  const state = hostCircuits.get(host);
  if (state) {
    state.failures = 0;
  }
}

function recordHostHardFailure(host: string, threshold: number, reason: string): boolean {
  if (!host) return false;
  const state = getOrCreateCircuit(host);
  state.failures += 1;
  if (!state.open && state.failures >= threshold) {
    state.open = true;
    state.retryAt = Date.now() + 30_000;
    if (!state.warned) {
      state.warned = true;
      console.warn(
        `[EarthWonders] Tile host "${host}" circuit opened after ${state.failures} consecutive failures (${reason}). Falling back to secondary satellite imagery / local tiles.`,
      );
    }
  }
  return state.open;
}

// Reserve one real tile request per cool-down. Stay open until it succeeds.
async function probeIfDue(host: string, url: string, request: typeof fetch, signal: AbortSignal | null | undefined, timeout: number) {
  const state = hostCircuits.get(host);
  if (!state?.open || Date.now() < (state.retryAt ?? Infinity)) return null;
  state.retryAt = Infinity;
  try {
    const res = await fetchOnceWithTimeout(request, url, { cache: "reload" }, signal, timeout);
    if (res.status !== 200 || isNonImageContentType(res.headers.get("content-type"))) return null;
    const bytes = await res.arrayBuffer();
    if (signal?.aborted || isPlaceholderTile(bytes) || isErrorPayloadText(bytes)) return null;
    if (hostCircuits.get(host) === state) hostCircuits.delete(host);
    return new Response(bytes, { headers: res.headers });
  } catch {
    if (signal?.aborted) throw createAbortError();
    return null;
  } finally {
    state.retryAt = Date.now() + (signal?.aborted ? 0 : 30_000);
  }
}

export function isTileHostCircuitOpen(host: string): boolean {
  return Boolean(hostCircuits.get(host.toLowerCase())?.open);
}

export function isPrimaryTileHostCircuitOpen(): boolean {
  return isTileHostCircuitOpen(PRIMARY_IMAGERY_HOST);
}

export function resetTileCircuitBreakers(): void {
  hostCircuits.clear();
}

export function getSecondaryTileUrl(z: number, y: number, x: number): string {
  return SECONDARY_SATELLITE_TEMPLATE
    .replace("{z}", String(z))
    .replace("{y}", String(y))
    .replace("{x}", String(x));
}

export function getLocalFallbackTileUrl(z: number, y: number, x: number, baseUrl?: string): string {
  const rawBase =
    baseUrl ??
    (typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.BASE_URL === "string"
      ? import.meta.env.BASE_URL
      : "/");
  const normalizedBase = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
  return `${normalizedBase}earth-fallback/${z}/${y}/${x}.jpg`;
}

// Cache decoded parent satellite bitmaps for instant resampling of sibling child tiles (LRU-bounded to cap memory)
const MAX_PARENT_BITMAP_CACHE = 96;
const parentBitmapCache = new Map<string, ImageBitmap>();
const inFlightParentFetches = new Map<string, Promise<ImageBitmap | null>>();

function setParentBitmapCache(key: string, bitmap: ImageBitmap): void {
  if (parentBitmapCache.has(key)) {
    parentBitmapCache.delete(key);
  } else if (parentBitmapCache.size >= MAX_PARENT_BITMAP_CACHE) {
    const oldestKey = parentBitmapCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldestBitmap = parentBitmapCache.get(oldestKey);
      parentBitmapCache.delete(oldestKey);
      oldestBitmap?.close?.();
    }
  }
  parentBitmapCache.set(key, bitmap);
}

export function clearParentBitmapCache(): void {
  for (const bitmap of parentBitmapCache.values()) {
    bitmap?.close?.();
  }
  parentBitmapCache.clear();
  inFlightParentFetches.clear();
}

export function parseTileUrl(url: string): TileCoords | null {
  const match = url.match(TILE_URL_PATTERN);
  if (!match) return null;
  return {
    baseUrl: match[1],
    z: parseInt(match[2], 10),
    y: parseInt(match[3], 10),
    x: parseInt(match[4], 10),
    search: match[5] ?? "",
  };
}

export function makeTileUrl(baseUrl: string, z: number, y: number, x: number, search = ""): string {
  return `${baseUrl}${z}/${y}/${x}${search}`;
}

function coordKey(baseUrl: string, z: number, y: number, x: number): string {
  return `${baseUrl}${z}/${y}/${x}`;
}

// Known exact byte sizes of placeholder tiles
const PLACEHOLDER_EXACT_SIZES = new Set([2521, 1033, 2419, 2568, 2816]);

/**
 * Fast 32-bit FNV-1a hash, replacing a bulky legacy MD5 implementation.
 */
export function fastHash32(buffer: ArrayBuffer): number {
  const bytes = new Uint8Array(buffer);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Check whether tile bytes match a known ArcGIS missing-data placeholder or empty payload.
 */
export function isPlaceholderTile(buffer: ArrayBuffer): boolean {
  const byteLen = buffer.byteLength;
  if (byteLen === 0 || PLACEHOLDER_EXACT_SIZES.has(byteLen)) {
    return true;
  }
  if (byteLen <= 3500) {
    const text = new TextDecoder("latin1").decode(new Uint8Array(buffer, 0, Math.min(byteLen, 1024)));
    if (
      text.includes("not yet available") ||
      text.includes("Map data not yet") ||
      text.includes("No Data Available")
    ) {
      return true;
    }
  }
  return false;
}

export function isNonImageContentType(contentType: string | null | undefined): boolean {
  if (!contentType) return false;
  const lower = contentType.toLowerCase();
  return (
    lower.includes("text/") ||
    lower.includes("application/json") ||
    lower.includes("application/xml") ||
    lower.includes("application/xhtml")
  );
}

function isErrorPayloadText(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength === 0 || buffer.byteLength > 3500) return false;
  const sample = new TextDecoder("latin1")
    .decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 256)))
    .trimStart()
    .toLowerCase();
  return (
    sample.startsWith("<html") ||
    sample.startsWith("<!doctype") ||
    sample.startsWith("<?xml") ||
    sample.startsWith('{"error"')
  );
}

function isHardCircuitFailureError(err: unknown): err is TypeError {
  return err instanceof TypeError;
}

export function shouldRetryTileStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

/**
 * Build ancestor zoom fallback order (covering high, mid, and low levels down to z >= 1 so z <= 10 horizon tiles still have fallback).
 */
export function buildFallbackLevels(z: number): number[] {
  if (!Number.isFinite(z) || z <= 0) return [];

  const candidates =
    z > 16
      ? [16, 15, 14, 12]
      : [z - 1, z - 2, z - 3, z - 5];

  const unique: number[] = [];
  for (const lvl of candidates) {
    if (lvl >= 0 && lvl < z && !unique.includes(lvl)) {
      unique.push(lvl);
    }
  }
  return unique;
}

function createAbortError(): DOMException {
  return new DOMException("The user aborted a request.", "AbortError");
}

function createTimeoutError(timeoutMs: number): Error {
  const err = new Error(`Tile fetch timed out after ${timeoutMs}ms`);
  err.name = "TimeoutError";
  return err;
}

function sleepWithSignal(ms: number, signal: AbortSignal | null | undefined): Promise<void> {
  if (signal?.aborted) return Promise.reject(createAbortError());
  if (ms <= 0) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchOnceWithTimeout(
  originalFetch: typeof fetch,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  callerSignal: AbortSignal | null | undefined,
  timeoutMs: number,
): Promise<Response> {
  if (callerSignal?.aborted) {
    throw createAbortError();
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onCallerAbort = () => {
    controller?.abort();
  };

  if (controller) {
    callerSignal?.addEventListener("abort", onCallerAbort, { once: true });
    if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    }
  }

  try {
    const nextInit: RequestInit = controller
      ? { ...(init ?? {}), signal: controller.signal }
      : (init ?? {});
    const response = await originalFetch(input, nextInit);
    if (response.status !== 200 || !response.body) return response;
    // Keep cancellation and timeout active through body download.
    const bytes = await response.arrayBuffer();
    return new Response(bytes, { headers: response.headers, status: response.status, statusText: response.statusText });
  } catch (err) {
    if (callerSignal?.aborted) {
      throw createAbortError();
    }
    if (timedOut) {
      throw createTimeoutError(timeoutMs);
    }
    throw err;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    callerSignal?.removeEventListener("abort", onCallerAbort);
  }
}

/**
 * Fetch a decoded bitmap for an ancestor tile (with in-memory LRU cache and in-flight request coalescing).
 */
async function getAncestorBitmap(
  baseUrl: string,
  z: number,
  y: number,
  x: number,
  search: string,
  originalFetch: typeof fetch,
  timeoutMs: number,
): Promise<ImageBitmap | null> {
  const key = coordKey(baseUrl, z, y, x);
  const cached = parentBitmapCache.get(key);
  if (cached) {
    parentBitmapCache.delete(key);
    parentBitmapCache.set(key, cached);
    return cached;
  }

  const inFlight = inFlightParentFetches.get(key);
  if (inFlight) return inFlight;

  const fetchPromise = (async () => {
    try {
      const url = makeTileUrl(baseUrl, z, y, x, search);
      const res = await fetchOnceWithTimeout(originalFetch, url, undefined, null, timeoutMs);
      if (res.status !== 200 || isNonImageContentType(res.headers.get("content-type"))) {
        return null;
      }
      const buf = await res.arrayBuffer();
      if (isPlaceholderTile(buf)) return null;

      const mime = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
      const blob = new Blob([buf], { type: mime });
      const bitmap = await createImageBitmap(blob, {
        premultiplyAlpha: "none",
        colorSpaceConversion: "none",
      });
      setParentBitmapCache(key, bitmap);
      return bitmap;
    } catch {
      return null;
    } finally {
      inFlightParentFetches.delete(key);
    }
  })();

  inFlightParentFetches.set(key, fetchPromise);
  return fetchPromise;
}

let supportsOffscreenCanvas2D: boolean | null = null;
function checkOffscreenCanvas2DSupport(): boolean {
  if (supportsOffscreenCanvas2D !== null) return supportsOffscreenCanvas2D;
  try {
    if (typeof OffscreenCanvas !== "undefined") {
      const testCanvas = new OffscreenCanvas(1, 1);
      supportsOffscreenCanvas2D = Boolean(testCanvas.getContext("2d"));
      return supportsOffscreenCanvas2D;
    }
  } catch {
    // ignore
  }
  supportsOffscreenCanvas2D = false;
  return false;
}

/**
 * Crop the target quadtree quadrant from an ancestor bitmap and upscale-resample into a 256x256 tile.
 */
async function resampleFromBitmap(
  ancestorBitmap: ImageBitmap,
  childZ: number,
  childY: number,
  childX: number,
  ancestorZ: number,
): Promise<ArrayBuffer> {
  const depth = childZ - ancestorZ;
  const scale = 2 ** depth;
  const subW = ancestorBitmap.width / scale;
  const subH = ancestorBitmap.height / scale;
  const subX = (childX % scale) * subW;
  const subY = (childY % scale) * subH;

  const useOffscreen = checkOffscreenCanvas2DSupport();
  const canvas = useOffscreen ? new OffscreenCanvas(256, 256) : document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error("Canvas context failed");

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(ancestorBitmap, subX, subY, subW, subH, 0, 0, 256, 256);

  if (useOffscreen && "convertToBlob" in canvas) {
    const blob = await (canvas as OffscreenCanvas).convertToBlob({
      type: "image/jpeg",
      quality: 0.88,
    });
    return await blob.arrayBuffer();
  }

  return new Promise<ArrayBuffer>((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob(
      (b) => (b ? b.arrayBuffer().then(resolve, reject) : reject(new Error("toBlob failed"))),
      "image/jpeg",
      0.88,
    );
  });
}

/**
 * For missing, placeholder, or failed tiles, check cached ancestor bitmaps first (0ms), then fetch and resample up the zoom chain.
 */
async function synthesizeFallbackTile(
  coords: TileCoords,
  originalFetch: typeof fetch,
  signal: AbortSignal | null | undefined,
  timeoutMs: number,
): Promise<ArrayBuffer | null> {
  const { baseUrl, z, y, x, search } = coords;

  // 1. Check whether any nearby ancestor bitmap is already cached in memory (0ms zero-network fallback)
  const minCachedAncestor = Math.max(0, z - 6);
  for (let pz = z - 1; pz >= minCachedAncestor; pz--) {
    if (signal?.aborted) return null;
    const scale = 2 ** (z - pz);
    const px = Math.floor(x / scale);
    const py = Math.floor(y / scale);
    const cached = parentBitmapCache.get(coordKey(baseUrl, pz, py, px));
    if (cached) {
      parentBitmapCache.delete(coordKey(baseUrl, pz, py, px));
      parentBitmapCache.set(coordKey(baseUrl, pz, py, px), cached);
      try {
        return await resampleFromBitmap(cached, z, y, x, pz);
      } catch {
        // fallback to network fetch below
      }
    }
  }

  // 2. Try fetching and decoding progressively coarser ancestor zooms
  const targetLevels = buildFallbackLevels(z);
  for (const pz of targetLevels) {
    if (signal?.aborted) return null;
    const scale = 2 ** (z - pz);
    const px = Math.floor(x / scale);
    const py = Math.floor(y / scale);

    const ancestor = await getAncestorBitmap(baseUrl, pz, py, px, search, originalFetch, timeoutMs);
    if (ancestor && !signal?.aborted) {
      try {
        return await resampleFromBitmap(ancestor, z, y, x, pz);
      } catch {
        // Continue trying the next coarser zoom level
      }
    }
  }

  return null;
}

async function fetchSecondarySatelliteTile(
  coords: TileCoords,
  originalFetch: typeof fetch,
  signal: AbortSignal | null | undefined,
  timeoutMs: number,
  threshold: number,
): Promise<Response | null> {
  const secondaryHost = getHostname(SECONDARY_SATELLITE_TEMPLATE);


  const targetZ = Math.min(coords.z, SECONDARY_SATELLITE_MAX_ZOOM);
  const scale = 2 ** (coords.z - targetZ);
  const targetY = Math.floor(coords.y / scale);
  const targetX = Math.floor(coords.x / scale);
  const secondaryUrl = getSecondaryTileUrl(targetZ, targetY, targetX);

  try {
    const res = isTileHostCircuitOpen(secondaryHost)
      ? await probeIfDue(secondaryHost, secondaryUrl, originalFetch, signal, timeoutMs)
      : await fetchOnceWithTimeout(originalFetch, secondaryUrl, undefined, signal, timeoutMs);
    if (!res) return null;
    if (res.status === 200 && !isNonImageContentType(res.headers.get("content-type"))) {
      recordHostSuccess(secondaryHost);
      if (targetZ === coords.z) {
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 0 && !isErrorPayloadText(buf)) {
          return new Response(buf, {
            status: 200,
            statusText: "OK",
            headers: {
              "Content-Type": res.headers.get("content-type") || "image/jpeg",
              "Content-Length": String(buf.byteLength),
              "X-Earth-Wonders-Fallback": "secondary",
            },
          });
        }
      } else {
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 0 && !isErrorPayloadText(buf)) {
          if (typeof createImageBitmap === "function") {
            const bitmap = await createImageBitmap(new Blob([buf], { type: "image/jpeg" }), {
              premultiplyAlpha: "none",
              colorSpaceConversion: "none",
            });
            try {
              const resampled = await resampleFromBitmap(bitmap, coords.z, coords.y, coords.x, targetZ);
              return new Response(resampled, {
                status: 200,
                statusText: "OK",
                headers: {
                  "Content-Type": "image/jpeg",
                  "Content-Length": String(resampled.byteLength),
                  "X-Earth-Wonders-Fallback": "secondary-resampled",
                },
              });
            } finally {
              bitmap.close?.();
            }
          }
          return new Response(buf, {
            status: 200,
            statusText: "OK",
            headers: {
              "Content-Type": res.headers.get("content-type") || "image/jpeg",
              "Content-Length": String(buf.byteLength),
              "X-Earth-Wonders-Fallback": "secondary",
            },
          });
        }
      }
    } else if (res.status === 403) {
      recordHostHardFailure(secondaryHost, threshold, "HTTP 403");
    }
  } catch (err) {
    if ((err instanceof DOMException && err.name === "AbortError") || signal?.aborted) {
      throw createAbortError();
    }
    if (isHardCircuitFailureError(err)) {
      recordHostHardFailure(secondaryHost, threshold, err.message || "TypeError/CORS");
    }
  }

  return null;
}

function decodeBase64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function fetchLocalFallbackTile(
  coords: TileCoords,
  _originalFetch: typeof fetch,
  signal: AbortSignal | null | undefined,
  _timeoutMs: number,
  _localBaseUrl?: string,
): Promise<Response | null> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const localZ = Math.min(coords.z, LOCAL_FALLBACK_MAX_ZOOM);
  const scale = 2 ** (coords.z - localZ);
  const localY = Math.floor(coords.y / scale);
  const localX = Math.floor(coords.x / scale);

  try {
    const { EARTH_FALLBACK_TILES_BASE64 } = await import("./earthFallbackData");
    const b64 = EARTH_FALLBACK_TILES_BASE64[`${localZ}/${localY}/${localX}`];
    if (!b64) {
      return null;
    }
    const buf = decodeBase64ToArrayBuffer(b64);
    if (buf.byteLength === 0) {
      return null;
    }

    if (localZ < coords.z && typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(new Blob([buf], { type: "image/jpeg" }), {
          premultiplyAlpha: "none",
          colorSpaceConversion: "none",
        });
        try {
          const resampled = await resampleFromBitmap(bitmap, coords.z, coords.y, coords.x, localZ);
          return new Response(resampled, {
            status: 200,
            statusText: "OK",
            headers: {
              "Content-Type": "image/jpeg",
              "Content-Length": String(resampled.byteLength),
              "X-Earth-Wonders-Fallback": "local-resampled",
            },
          });
        } finally {
          bitmap.close?.();
        }
      } catch {
        // Fallback to raw local ancestor bytes below
      }
    }

    return new Response(buf, {
      status: 200,
      statusText: "OK",
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(buf.byteLength),
        "X-Earth-Wonders-Fallback": "local",
      },
    });
  } catch (err) {
    if ((err instanceof DOMException && err.name === "AbortError") || signal?.aborted) {
      throw createAbortError();
    }
    return null;
  }
}

/**
 * Create a fetch handler with timeout control, circuit breaker, secondary satellite failover,
 * local z=0..1 tile fallback, and full-range ancestor resampling.
 */
export function createTileFetchHandler(
  originalFetch: typeof fetch,
  options: TileProviderOptions = {},
): typeof fetch {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TILE_TIMEOUT_MS;
  const retryCount = Math.max(0, options.retryCount ?? DEFAULT_TRANSIENT_RETRIES);
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
  const circuitThreshold = Math.max(1, options.circuitFailureThreshold ?? DEFAULT_CIRCUIT_FAILURE_THRESHOLD);
  const localBaseUrl = options.localBaseUrl;
  const resampleFn = options.resampleTile;

  return async function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : (input as Request).url;

    const coords = parseTileUrl(url);
    if (!coords) {
      return originalFetch(input, init);
    }

    const signal = init?.signal ?? (typeof Request !== "undefined" && input instanceof Request ? input.signal : null);
    if (signal?.aborted) {
      throw createAbortError();
    }

    const host = getHostname(url);

    // If the primary host circuit breaker is open, bypass it completely (secondary -> local fallback)
    if (isTileHostCircuitOpen(host)) {
      const recovered = await probeIfDue(host, url, originalFetch, signal, timeoutMs);
      if (recovered) return recovered;
      const secondaryRes = await fetchSecondarySatelliteTile(coords, originalFetch, signal, timeoutMs, circuitThreshold);
      if (secondaryRes) return secondaryRes;

      const localRes = await fetchLocalFallbackTile(coords, originalFetch, signal, timeoutMs, localBaseUrl);
      if (localRes) return localRes;

      throw new Error(`Tile host circuit open and all fallbacks failed: ${url}`);
    }

    let lastRes: Response | null = null;
    let rawBuf: ArrayBuffer | null = null;
    let lastError: unknown = null;
    let sawHardFailure = false;

    for (let attempt = 0; attempt <= retryCount; attempt++) {
      try {
        const attemptInit =
          attempt > 0 && sawHardFailure
            ? { ...(init ?? {}), cache: "reload" as RequestCache }
            : init;
        const res = await fetchOnceWithTimeout(originalFetch, input, attemptInit, signal, timeoutMs);
        lastRes = res;

        if (res.status === 200) {
          const contentType = res.headers.get("content-type");
          const lenHeader = res.headers.get("content-length");
          const len = lenHeader ? parseInt(lenHeader, 10) : 0;

          // (A) Skip placeholder checks for normal HD satellite imagery
          if (len > 3500 && !isNonImageContentType(contentType)) {
            recordHostSuccess(host);
            return res;
          }

          // (B) Inspect body of small or unknown-length responses to catch placeholders and HTTP 200 text/JSON error pages
          rawBuf = await res.arrayBuffer();
          if (
            rawBuf.byteLength > 0 &&
            !isNonImageContentType(contentType) &&
            !isPlaceholderTile(rawBuf) &&
            !isErrorPayloadText(rawBuf)
          ) {
            recordHostSuccess(host);
            return new Response(rawBuf, {
              status: 200,
              statusText: "OK",
              headers: res.headers,
            });
          }

          // Placeholder or text error page hit: skip retrying the same URL and fall back to ancestor resampling
          break;
        }

        // (C) 403 Forbidden: count toward circuit breaker and immediately fall back to secondary/local
        if (res.status === 403) {
          sawHardFailure = true;
          recordHostHardFailure(host, circuitThreshold, "HTTP 403");
          break;
        }

        // (D) 404 usually indicates a permanently missing tile; skip retry and go straight to ancestor resampling
        if (res.status === 404) {
          break;
        }

        // (E) Transient server errors (408/425/429/5xx): retry after a short backoff
        if (shouldRetryTileStatus(res.status) && attempt < retryCount) {
          await sleepWithSignal(retryDelayMs * (attempt + 1), signal);
          continue;
        }
        break;
      } catch (err) {
        if ((err instanceof DOMException && err.name === "AbortError") || signal?.aborted) {
          throw createAbortError();
        }
        lastError = err;
        if (isHardCircuitFailureError(err)) {
          sawHardFailure = true;
          const tripped = recordHostHardFailure(host, circuitThreshold, err.message || "TypeError/CORS");
          if (tripped) break;
        }
        if (attempt < retryCount) {
          await sleepWithSignal(retryDelayMs * (attempt + 1), signal);
          continue;
        }
      }
    }

    if (signal?.aborted) {
      throw createAbortError();
    }

    // Only attempt same-host ancestor resampling if the primary host circuit is still closed and this wasn't a hard 403/CORS failure
    if (!isTileHostCircuitOpen(host) && !sawHardFailure) {
      const synthesizedBuf = resampleFn
        ? await resampleFn(coords, originalFetch, signal ?? null)
        : await synthesizeFallbackTile(coords, originalFetch, signal, timeoutMs);

      if (synthesizedBuf) {
        return new Response(synthesizedBuf, {
          status: 200,
          statusText: "OK",
          headers: {
            "Content-Type": "image/jpeg",
            "Content-Length": String(synthesizedBuf.byteLength),
            "X-Earth-Wonders-Fallback": "resampled",
          },
        });
      }
    }

    // Fail over to secondary public satellite imagery (EOX Sentinel-2 Cloudless)
    const secondaryRes = await fetchSecondarySatelliteTile(coords, originalFetch, signal, timeoutMs, circuitThreshold);
    if (secondaryRes) {
      return secondaryRes;
    }

    // Final safety net: bundled local z=0..1 fallback tiles (never black globe)
    const localRes = await fetchLocalFallbackTile(coords, originalFetch, signal, timeoutMs, localBaseUrl);
    if (localRes) {
      return localRes;
    }

    if (lastRes && (lastRes.status === 404 || rawBuf !== null)) {
      return rawBuf !== null
        ? new Response(rawBuf, {
            status: lastRes.status,
            statusText: lastRes.statusText,
            headers: lastRes.headers,
          })
        : lastRes;
    }

    if (lastError !== null) {
      throw lastError;
    }
    throw new Error(`Failed to load tile (${lastRes?.status ?? "unknown"}): ${url}`);
  };
}

let providerInstalled = false;

/**
 * Install the smart tile provider fetch interceptor.
 */
export function installTileProvider(options: TileProviderOptions = {}): void {
  if (providerInstalled || typeof window === "undefined") return;
  providerInstalled = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = createTileFetchHandler(originalFetch, options);

  console.info("✨ [EarthWonders] 增强版卫星瓦片超时保护、熔断降级、备用卫星源与本地兜底瓦片层已就绪。");
}
