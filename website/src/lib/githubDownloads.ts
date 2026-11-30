export const MIN_PUBLIC_DOWNLOADS = 50;
export const DOWNLOAD_CACHE_KEY = "morphix:gh-downloads:v1";
export const DOWNLOAD_CACHE_TTL_MS = 15 * 60 * 1000;

const RELEASES_API_URL =
  "https://api.github.com/repos/NeuroDev204/morphix/releases?per_page=100";
const TRACKED_ASSETS = new Set([
  "MorphixSetup.exe",
  "morphix-x86_64-linux.tar.gz",
]);

export interface GitHubReleaseAsset {
  name?: string;
  download_count?: unknown;
}

export interface GitHubRelease {
  draft?: boolean;
  assets?: GitHubReleaseAsset[];
}

interface CachedDownloads {
  total: number;
  fetchedAt: number;
}

export function sumReleaseDownloads(releases: GitHubRelease[]): number {
  let total = 0;
  for (const release of releases) {
    if (release?.draft) continue;
    const assets = Array.isArray(release?.assets) ? release.assets : [];
    for (const asset of assets) {
      if (!asset?.name || !TRACKED_ASSETS.has(asset.name)) continue;
      const count = asset.download_count;
      if (typeof count === "number" && Number.isFinite(count) && count > 0) {
        total += Math.floor(count);
      }
    }
  }
  return total;
}

function readCachedTotal(
  storage: Pick<Storage, "getItem" | "setItem"> | null,
  nowMs: number
): number | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(DOWNLOAD_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDownloads>;
    if (
      typeof parsed.total === "number" &&
      Number.isFinite(parsed.total) &&
      parsed.total >= 0 &&
      typeof parsed.fetchedAt === "number" &&
      Number.isFinite(parsed.fetchedAt) &&
      nowMs - parsed.fetchedAt >= 0 &&
      nowMs - parsed.fetchedAt < DOWNLOAD_CACHE_TTL_MS
    ) {
      return parsed.total;
    }
  } catch {
    return null;
  }
  return null;
}

function writeCachedTotal(
  storage: Pick<Storage, "getItem" | "setItem"> | null,
  total: number,
  nowMs: number
): void {
  if (!storage) return;
  try {
    const payload: CachedDownloads = { total, fetchedAt: nowMs };
    storage.setItem(DOWNLOAD_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Bỏ qua khi trình duyệt khóa localStorage hoặc đầy bộ nhớ đệm.
  }
}

export async function fetchPublicDownloadCount(options?: {
  fetchFn?: typeof fetch;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  now?: () => number;
  minThreshold?: number;
}): Promise<number | null> {
  const fetchFn = options?.fetchFn ?? fetch;
  const nowFn = options?.now ?? (() => Date.now());
  const minThreshold = options?.minThreshold ?? MIN_PUBLIC_DOWNLOADS;
  let storage: Pick<Storage, "getItem" | "setItem"> | null = null;
  if (options && "storage" in options) {
    storage = options.storage ?? null;
  } else if (typeof window !== "undefined") {
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
  }

  const nowMs = nowFn();
  const cachedTotal = readCachedTotal(storage, nowMs);
  if (cachedTotal !== null) {
    return cachedTotal >= minThreshold ? cachedTotal : null;
  }

  try {
    const response = await fetchFn(RELEASES_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (!Array.isArray(data)) return null;
    const total = sumReleaseDownloads(data as GitHubRelease[]);
    writeCachedTotal(storage, total, nowFn());
    return total >= minThreshold ? total : null;
  } catch {
    return null;
  }
}
