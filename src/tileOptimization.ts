import type tellux from "tellux";
import { isPrimaryTileHostCircuitOpen } from "./tileProvider";
import type { OptimizedTileset, TilesetPluginLike } from "./types/global";

const DEFAULT_BASE_ERROR_TARGET = 2;
const DEFAULT_BASE_MAX_TILES_PROCESSED = 360;
const DEFAULT_BASE_MAX_JOBS = 12;
const MIN_PARSE_QUEUE_JOBS = 16;
const MIN_OVERLAY_PROCESS_JOBS = 16;
const ORBIT_ERROR_TARGET = 5.5;
const ORBIT_MAX_TILES_PROCESSED = 180;
const ORBIT_MAX_DOWNLOAD_JOBS = 10;
const MIN_LRU_TILE_COUNT = 4_000;
const MAX_LRU_TILE_COUNT = 6_000;
const MIN_LRU_BYTES = 256 * 1024 * 1024;
const MAX_LRU_BYTES = 384 * 1024 * 1024;
const MAX_CONSECUTIVE_RECOVERY_ROUNDS = 4;

let baseErrorTarget = DEFAULT_BASE_ERROR_TARGET;
let baseMaxTilesProcessed = DEFAULT_BASE_MAX_TILES_PROCESSED;
let baseMaxJobs = DEFAULT_BASE_MAX_JOBS;

const configuredTilesets = new WeakSet<object>();

export function getSurfaceTileset(viewer: InstanceType<typeof tellux.Viewer> | null | undefined): OptimizedTileset | undefined {
  if (!viewer) return undefined;
  const untyped = viewer as unknown as { tilesetManager?: { surfaceTileset?: OptimizedTileset } };
  return untyped.tilesetManager?.surfaceTileset;
}

export function getBaseErrorTarget(): number {
  return baseErrorTarget;
}

function getImageOverlayPlugins(tileset: OptimizedTileset): TilesetPluginLike[] {
  if (!Array.isArray(tileset.plugins)) return [];
  return tileset.plugins.filter(
    (plugin) =>
      typeof plugin?.resetFailedOverlays === "function" ||
      plugin?.name === "IMAGE_OVERLAY_PLUGIN" ||
      plugin?.name === "TELLUX_WEBGPU_TERRAIN_OVERLAY_SPLITTING_PLUGIN",
  );
}

/**
 * Build 3D-Tiles download queue priority comparator:
 * Note that 3d-tiles-renderer PriorityQueue sorts via Array.sort then pop()s the tail element first,
 * and ImageOverlayPlugin passes negative timestamps (-performance.now()).
 * Items returning > 0 sit at the tail and dequeue first:
 * - Geometry tiles (no numeric priority -> +Infinity) take precedence over basemap imagery requests;
 * - Among imagery requests, preserve FIFO (earlier items have larger priority closer to 0) so distant/background tiles don't starve.
 */
export function createDownloadPriorityComparator(
  originalCallback: ((a: unknown, b: unknown) => number) | null | undefined,
): (a: unknown, b: unknown) => number {
  return (a: unknown, b: unknown) => {
    const rawA = (a as { priority?: unknown } | null | undefined)?.priority;
    const rawB = (b as { priority?: unknown } | null | undefined)?.priority;
    const keyA = typeof rawA === "number" && Number.isFinite(rawA) ? rawA : Number.POSITIVE_INFINITY;
    const keyB = typeof rawB === "number" && Number.isFinite(rawB) ? rawB : Number.POSITIVE_INFINITY;

    if (keyA !== keyB) {
      return keyA > keyB ? 1 : -1;
    }
    return originalCallback ? originalCallback(a, b) : 0;
  };
}

/**
 * Proactively reset and re-fetch failed tiles and imagery overlays, then wake UpdateOnChangePlugin on the next frame.
 */
export function triggerTilesetRecovery(tileset: OptimizedTileset | undefined): void {
  if (!tileset) return;

  try {
    tileset.resetFailedTiles?.();
  } catch (err) {
    console.debug("resetFailedTiles handled:", err);
  }

  for (const plugin of getImageOverlayPlugins(tileset)) {
    try {
      plugin.resetFailedOverlays?.();
    } catch (err) {
      console.debug("resetFailedOverlays handled:", err);
    }
  }

  tileset.dispatchEvent?.({ type: "needs-update" });
  tileset.dispatchEvent?.({ type: "needs-render" });

  // resetFailedOverlays re-locks textures inside requestAnimationFrame; nudge a render refresh afterward
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      tileset.dispatchEvent?.({ type: "needs-update" });
      tileset.dispatchEvent?.({ type: "needs-render" });
    });
  }
}

function attachFailureRecovery(tileset: OptimizedTileset): void {
  if (configuredTilesets.has(tileset)) return;
  configuredTilesets.add(tileset);

  let consecutiveFailures = 0;
  let recoveryTimer: ReturnType<typeof setTimeout> | null = null;
  let endNudgeSent = false;

  const scheduleRecovery = () => {
    if (
      recoveryTimer !== null ||
      consecutiveFailures >= MAX_CONSECUTIVE_RECOVERY_ROUNDS ||
      isPrimaryTileHostCircuitOpen()
    ) {
      return;
    }
    const delayMs = 1500 * 2 ** consecutiveFailures;
    recoveryTimer = setTimeout(() => {
      recoveryTimer = null;
      if (consecutiveFailures >= MAX_CONSECUTIVE_RECOVERY_ROUNDS || isPrimaryTileHostCircuitOpen()) return;
      consecutiveFailures += 1;
      triggerTilesetRecovery(tileset);
    }, delayMs);
  };

  tileset.addEventListener?.("load-error", () => {
    endNudgeSent = false;
    scheduleRecovery();
  });

  const markProgress = () => {
    consecutiveFailures = 0;
    endNudgeSent = false;
  };
  tileset.addEventListener?.("load-content", markProgress);
  tileset.addEventListener?.("load-model", markProgress);

  tileset.addEventListener?.("tiles-load-end", () => {
    if (endNudgeSent) return;
    endNudgeSent = true;
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        tileset.dispatchEvent?.({ type: "needs-update" });
        tileset.dispatchEvent?.({ type: "needs-render" });
      });
    }
  });

  if (typeof window !== "undefined" && typeof WeakRef !== "undefined") {
    const tilesetRef = new WeakRef(tileset);
    const onOnline = () => {
      const target = tilesetRef.deref();
      if (!target) {
        window.removeEventListener("online", onOnline);
        return;
      }
      consecutiveFailures = 0;
      endNudgeSent = false;
      if (recoveryTimer !== null) {
        clearTimeout(recoveryTimer);
        recoveryTimer = null;
      }
      triggerTilesetRecovery(target);
    };
    window.addEventListener("online", onOnline);
  }
}

/**
 * Configure 3D-Tiles download/parse queue scheduling and failure recovery:
 * 1. Fix background/distant tile starvation caused by inverted negative-timestamp sorting
 * 2. Raise parseQueue concurrency so 5 pending texture fetches don't block all remaining parse slots
 * 3. Moderately raise frustum traversal and GPU memory budgets for dense horizon tiles behind oblique landmarks
 * 4. Listen to load-error and browser online events to bounded-retry failed textures and trigger render updates
 */
export function configureTilesetOptimization(viewer: InstanceType<typeof tellux.Viewer> | null | undefined): void {
  const tileset = getSurfaceTileset(viewer);
  if (!tileset) return;

  baseErrorTarget = Math.max(tileset.errorTarget ?? DEFAULT_BASE_ERROR_TARGET, DEFAULT_BASE_ERROR_TARGET);
  baseMaxTilesProcessed = Math.max(tileset.maxTilesProcessed ?? DEFAULT_BASE_MAX_TILES_PROCESSED, DEFAULT_BASE_MAX_TILES_PROCESSED);
  baseMaxJobs = Math.min(tileset.downloadQueue?.maxJobs ?? DEFAULT_BASE_MAX_JOBS, DEFAULT_BASE_MAX_JOBS);

  tileset.errorTarget = baseErrorTarget;
  tileset.maxTilesProcessed = baseMaxTilesProcessed;

  const dlQueue = tileset.downloadQueue;
  if (dlQueue) {
    dlQueue.maxJobs = baseMaxJobs;
    dlQueue.priorityCallback = createDownloadPriorityComparator(dlQueue.priorityCallback);
  }

  if (tileset.parseQueue) {
    tileset.parseQueue.maxJobs = Math.max(tileset.parseQueue.maxJobs ?? 5, MIN_PARSE_QUEUE_JOBS);
  }

  for (const plugin of getImageOverlayPlugins(tileset)) {
    if (plugin.processQueue) {
      plugin.processQueue.maxJobs = Math.max(plugin.processQueue.maxJobs ?? 10, MIN_OVERLAY_PROCESS_JOBS);
    }
  }

  if (tileset.lruCache) {
    tileset.lruCache.minSize = Math.min(tileset.lruCache.minSize ?? MIN_LRU_TILE_COUNT, MIN_LRU_TILE_COUNT);
    tileset.lruCache.maxSize = Math.min(tileset.lruCache.maxSize ?? MAX_LRU_TILE_COUNT, MAX_LRU_TILE_COUNT);
    tileset.lruCache.minBytesSize = Math.min(tileset.lruCache.minBytesSize ?? MIN_LRU_BYTES, MIN_LRU_BYTES);
    tileset.lruCache.maxBytesSize = Math.min(tileset.lruCache.maxBytesSize ?? MAX_LRU_BYTES, MAX_LRU_BYTES);
  }

  attachFailureRecovery(tileset);
}

/**
 * Dynamically adjust tile detail during flight, then wake queues and run recovery checks on arrival.
 */
export function setTilesetFlightMode(viewer: InstanceType<typeof tellux.Viewer> | null | undefined, isFlying: boolean): void {
  const tileset = getSurfaceTileset(viewer);
  if (!tileset) return;

  tileset.errorTarget = isFlying ? 120 : baseErrorTarget;
  if (!isFlying) {
    triggerTilesetRecovery(tileset);
  }
}

/**
 * Aerial orbit tile scheduling optimization:
 * Keep sufficient network concurrency (10) and traversal budget (180) for steady frame rates without starving distant background tiles.
 */
export function setTilesetOrbitMode(viewer: InstanceType<typeof tellux.Viewer> | null | undefined, isOrbiting: boolean): void {
  const tileset = getSurfaceTileset(viewer);
  if (!tileset) return;

  if (isOrbiting) {
    if (typeof tileset.errorTarget === "number" && tileset.errorTarget < ORBIT_ERROR_TARGET) {
      baseErrorTarget = tileset.errorTarget;
    }
    if (typeof tileset.maxTilesProcessed === "number" && tileset.maxTilesProcessed > ORBIT_MAX_TILES_PROCESSED) {
      baseMaxTilesProcessed = tileset.maxTilesProcessed;
    }
    if (tileset.downloadQueue && typeof tileset.downloadQueue.maxJobs === "number" && tileset.downloadQueue.maxJobs > ORBIT_MAX_DOWNLOAD_JOBS) {
      baseMaxJobs = tileset.downloadQueue.maxJobs;
    }

    tileset.errorTarget = ORBIT_ERROR_TARGET;
    tileset.maxTilesProcessed = Math.max(ORBIT_MAX_TILES_PROCESSED, Math.min(baseMaxTilesProcessed, 240));
    if (tileset.downloadQueue) {
      tileset.downloadQueue.maxJobs = Math.max(ORBIT_MAX_DOWNLOAD_JOBS, Math.min(baseMaxJobs, 12));
    }
    if (tileset.lruCache) {
      tileset.lruCache.minSize = Math.min(tileset.lruCache.minSize ?? MIN_LRU_TILE_COUNT, MIN_LRU_TILE_COUNT);
      tileset.lruCache.maxSize = Math.min(tileset.lruCache.maxSize ?? MAX_LRU_TILE_COUNT, MAX_LRU_TILE_COUNT);
      tileset.lruCache.minBytesSize = Math.min(tileset.lruCache.minBytesSize ?? MIN_LRU_BYTES, MIN_LRU_BYTES);
      tileset.lruCache.maxBytesSize = Math.min(tileset.lruCache.maxBytesSize ?? MAX_LRU_BYTES, MAX_LRU_BYTES);
    }
  } else {
    tileset.errorTarget = baseErrorTarget;
    tileset.maxTilesProcessed = baseMaxTilesProcessed;
    if (tileset.downloadQueue) {
      tileset.downloadQueue.maxJobs = baseMaxJobs;
    }
    tileset.dispatchEvent?.({ type: "needs-update" });
  }
}

/**
 * Wait for the current landmark's map tiles to finish downloading and rendering.
 * Monitors 3D-Tiles downloadQueue and parseQueue, resolving once drained and quiet for quietMs.
 */
export function waitForMapTiles(
  viewer: InstanceType<typeof tellux.Viewer> | null | undefined,
  shouldContinue: () => boolean,
  maxWaitMs = 14_000,
  quietMs = 1_000,
): Promise<void> {
  return new Promise((resolve) => {
    const tileset = getSurfaceTileset(viewer);
    if (!tileset) {
      resolve();
      return;
    }
    const dlQueue = tileset.downloadQueue;
    const parseQueue = tileset?.parseQueue;
    const startedAt = performance.now();
    let quietSince: number | null = null;
    let initialGraceDone = false;

    const timer = globalThis.setInterval(() => {
      const elapsed = performance.now() - startedAt;

      // Allow an initial 350ms grace period so 3D-Tiles can traverse the settled viewport and enqueue the landmark's tiles
      if (!initialGraceDone) {
        if (elapsed < 350) return;
        initialGraceDone = true;
      }

      // Exit immediately if interrupted externally (e.g. tour stopped)
      if (!shouldContinue()) {
        globalThis.clearInterval(timer);
        resolve();
        return;
      }

      const dlItems = dlQueue?.items?.length ?? 0;
      const dlJobs = dlQueue?.currJobs ?? 0;
      const parseItems = parseQueue?.items?.length ?? 0;
      const parseJobs = parseQueue?.currJobs ?? 0;

      // Ready once both download and parse queues have no pending or active work
      if (dlItems === 0 && dlJobs === 0 && parseItems === 0 && parseJobs === 0) {
        if (quietSince === null) {
          quietSince = performance.now();
        }
        if (performance.now() - quietSince >= quietMs) {
          globalThis.clearInterval(timer);
          resolve();
          return;
        }
      } else {
        quietSince = null;
      }

      // Fallback release upon reaching the maximum timeout
      if (elapsed >= maxWaitMs) {
        globalThis.clearInterval(timer);
        resolve();
      }
    }, 120);
  });
}
