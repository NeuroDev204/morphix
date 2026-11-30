# Morphix Download Analytics & Behavior Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add private CLI download reporting, public GitHub release download counts (README badge + website counter above threshold), and cookie-free Umami web event tracking without adding telemetry to the desktop app.

**Architecture:** A standalone Python 3 CLI script queries GitHub Releases API and summarizes real installer assets (`MorphixSetup.exe` and `morphix-x86_64-linux.tar.gz`). On the static Next.js website (`output: "export"`), a browser-cached GitHub Releases helper conditionally renders the total count when `>= 50`, while a tiny Umami Cloud script + `trackEvent` helper tracks the 4 key user actions and updates the privacy page.

**Tech Stack:** Python 3 stdlib (`urllib.request`, `json`, `unittest`), Next.js 15 (`output: "export"`), React 19, TypeScript 5, Node `node:test`, Shields.io, Umami Cloud.

**Spec:** `docs/superpowers/specs/2026-11-30-morphix-download-analytics-design.md`

## Global Constraints

- Zero telemetry or analytics inside desktop crates (`morphix-gui`, `morphix-cli`, `morphix-shell`) or `scripts/install.sh`.
- Only count `MorphixSetup.exe` (Windows) and `morphix-x86_64-linux.tar.gz` (Linux); exclude `install.sh` and `.sha256` files.
- Exclude Microsoft Store `.msix` / Partner Center counts.
- `website/` must build cleanly under `output: "export"` (static export, no server API routes).
- Public website download counter threshold is `MIN_PUBLIC_DOWNLOADS = 50`; return `null` and render nothing when `< 50` or on fetch/rate-limit error.
- Client-side GitHub API cache TTL is 15 minutes (`900_000` ms) under `localStorage` key `"morphix:gh-downloads:v1"`.
- Umami Cloud (`https://cloud.umami.is/script.js`) must not load or error when `UMAMI.websiteId === ""`; analytics must remain cookie-free.

## Review Focus

- Corrupted or schema-mismatched JSON in `localStorage` (`morphix:gh-downloads:v1`) → treat as cache miss without throwing, and re-fetch cleanly.
- Missing `assets`, negative/non-finite `download_count`, or `draft: true` releases in GitHub API responses → skip drafts and coerce invalid counts to `0` without producing `NaN`.
- GitHub API HTTP 403 rate-limit or network rejection → `fetchPublicDownloadCount` returns `null` without overwriting or throwing unhandled rejections.
- `DropzonePlayground` conversion clicked with 0 convertible files (`filesToProcess.length === 0`) → do not emit `web_convert`.
- `window.umami` absent (AdBlock or empty `websiteId`) or throwing synchronously → `trackEvent` acts as a safe no-op.

---

### Task 1: CLI Download Stats Script & README Badge

**Files:**
- Create: `scripts/download-stats.py`
- Test: `scripts/tests/test_download_stats.py`
- Modify: `README.md:1-6`

**Interfaces:**
- Produces (`scripts/download-stats.py`):
  - `summarize_releases(releases: list[dict]) -> dict` returning `{"releases": [{"tag": str, "windows": int, "linux": int, "total": int}], "totals": {"windows": int, "linux": int, "total": int}}`
  - `format_table(summary: dict) -> str`
  - `fetch_releases(repo: str = "NeuroDev204/morphix", token: str | None = None) -> list[dict]`

- [ ] **Step 1: Write failing unit tests in `scripts/tests/test_download_stats.py`**

```python
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import importlib.util

SPEC = importlib.util.spec_from_file_location(
    "download_stats", Path(__file__).resolve().parents[1] / "download-stats.py"
)
download_stats = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(download_stats)


class TestDownloadStats(unittest.TestCase):
    def test_summarize_counts_only_real_installers_and_skips_drafts(self):
        releases = [
            {
                "tag_name": "v0.1.7",
                "draft": False,
                "assets": [
                    {"name": "MorphixSetup.exe", "download_count": 40},
                    {"name": "MorphixSetup.exe.sha256", "download_count": 12},
                    {"name": "morphix-x86_64-linux.tar.gz", "download_count": 15},
                    {"name": "morphix-x86_64-linux.tar.gz.sha256", "download_count": 5},
                    {"name": "install.sh", "download_count": 30},
                ],
            },
            {
                "tag_name": "v0.1.8-draft",
                "draft": True,
                "assets": [{"name": "MorphixSetup.exe", "download_count": 99}],
            },
        ]
        summary = download_stats.summarize_releases(releases)
        self.assertEqual(
            summary["releases"],
            [{"tag": "v0.1.7", "windows": 40, "linux": 15, "total": 55}],
        )
        self.assertEqual(summary["totals"], {"windows": 40, "linux": 15, "total": 55})

    def test_summarize_handles_missing_assets_and_invalid_counts(self):
        releases = [
            {"tag_name": "v0.1.6", "draft": False},
            {
                "tag_name": "v0.1.5",
                "draft": False,
                "assets": [
                    {"name": "MorphixSetup.exe", "download_count": -3},
                    {"name": "morphix-x86_64-linux.tar.gz", "download_count": None},
                ],
            },
        ]
        summary = download_stats.summarize_releases(releases)
        self.assertEqual(summary["totals"], {"windows": 0, "linux": 0, "total": 0})

    def test_format_table_includes_tags_and_total_row(self):
        summary = {
            "releases": [{"tag": "v0.1.7", "windows": 40, "linux": 15, "total": 55}],
            "totals": {"windows": 40, "linux": 15, "total": 55},
        }
        out = download_stats.format_table(summary)
        self.assertIn("v0.1.7", out)
        self.assertIn("40", out)
        self.assertIn("15", out)
        self.assertIn("55", out)
        self.assertIn("TOTAL", out)


if __name__ == "__main__":
    unittest.main()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m unittest scripts/tests/test_download_stats.py`
Expected: FAIL (`FileNotFoundError` / `AttributeError` because `scripts/download-stats.py` does not exist yet).

- [ ] **Step 3: Implement `scripts/download-stats.py`**

Create `scripts/download-stats.py` using Python 3 stdlib (`argparse`, `json`, `os`, `sys`, `urllib.request`, `urllib.error`) with `summarize_releases(releases: list[dict]) -> dict`, `format_table(summary: dict) -> str`, `fetch_releases(repo: str = "NeuroDev204/morphix", token: str | None = None) -> list[dict]` (setting `User-Agent: morphix-stats` and optional `Authorization: Bearer <token>` from `GITHUB_TOKEN`), and CLI flags `--repo`, `--json`. Non-draft releases only; count only `"MorphixSetup.exe"` (windows) and `"morphix-x86_64-linux.tar.gz"` (linux), clamping non-int or `< 0` counts to `0`. Exit non-zero with a clear stderr message on HTTP/network failure. Make file executable (`chmod +x`).

- [ ] **Step 4: Run tests and CLI `--help` to verify**

Run: `python3 -m unittest scripts/tests/test_download_stats.py && python3 scripts/download-stats.py --help`
Expected: All 3 unit tests PASS and `--help` exits 0 showing `--repo` and `--json`.

- [ ] **Step 5: Add GitHub downloads badge to `README.md`**

Modify `README.md:1-4` right under `# Morphix` to add:
```markdown
[![GitHub Downloads](https://img.shields.io/github/downloads/NeuroDev204/morphix/total?label=Downloads&color=0f766e)](https://github.com/NeuroDev204/morphix/releases)
```

- [ ] **Step 6: Commit**

```bash
git add scripts/download-stats.py scripts/tests/test_download_stats.py README.md
git commit -m "feat: add CLI download stats script and README badge"
```

---

### Task 2: Public Website Download Counter

**Files:**
- Create: `website/src/lib/githubDownloads.ts`
- Test: `website/src/lib/githubDownloads.test.ts`
- Modify: `website/package.json:10`
- Modify: `website/src/components/DownloadMatrix.tsx:1-40`

**Interfaces:**
- Produces (`website/src/lib/githubDownloads.ts`):
  - `export const MIN_PUBLIC_DOWNLOADS = 50;`
  - `export const DOWNLOAD_CACHE_KEY = "morphix:gh-downloads:v1";`
  - `export const DOWNLOAD_CACHE_TTL_MS = 15 * 60 * 1000;`
  - `export interface GitHubReleaseAsset { name?: string; download_count?: unknown }`
  - `export interface GitHubRelease { draft?: boolean; assets?: GitHubReleaseAsset[] }`
  - `export function sumReleaseDownloads(releases: GitHubRelease[]): number`
  - `export function fetchPublicDownloadCount(options?: { fetchFn?: typeof fetch; storage?: Pick<Storage, "getItem" | "setItem"> | null; now?: () => number; minThreshold?: number }): Promise<number | null>`

- [ ] **Step 1: Write failing tests in `website/src/lib/githubDownloads.test.ts`**

```ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  MIN_PUBLIC_DOWNLOADS,
  DOWNLOAD_CACHE_KEY,
  sumReleaseDownloads,
  fetchPublicDownloadCount,
} from "./githubDownloads.ts";

function makeMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

test("sumReleaseDownloads chỉ cộng exe và tarball linux, bỏ qua draft và file phụ", () => {
  const total = sumReleaseDownloads([
    {
      draft: false,
      assets: [
        { name: "MorphixSetup.exe", download_count: 35 },
        { name: "MorphixSetup.exe.sha256", download_count: 20 },
        { name: "morphix-x86_64-linux.tar.gz", download_count: 20 },
        { name: "install.sh", download_count: 50 },
      ],
    },
    {
      draft: true,
      assets: [{ name: "MorphixSetup.exe", download_count: 100 }],
    },
    {
      draft: false,
      assets: [
        { name: "MorphixSetup.exe", download_count: -5 },
        { name: "morphix-x86_64-linux.tar.gz", download_count: Number.NaN },
      ],
    },
  ]);
  assert.equal(total, 55);
});

test("fetchPublicDownloadCount trả null khi dưới ngưỡng MIN_PUBLIC_DOWNLOADS", async () => {
  const storage = makeMemoryStorage();
  const count = await fetchPublicDownloadCount({
    storage,
    now: () => 1_000,
    fetchFn: async () =>
      new Response(
        JSON.stringify([
          { draft: false, assets: [{ name: "MorphixSetup.exe", download_count: MIN_PUBLIC_DOWNLOADS - 1 }] },
        ]),
        { status: 200 }
      ),
  });
  assert.equal(count, null);
});

test("fetchPublicDownloadCount dùng cache còn hạn và bỏ qua cache hỏng", async () => {
  const freshStorage = makeMemoryStorage({
    [DOWNLOAD_CACHE_KEY]: JSON.stringify({ total: 120, fetchedAt: 1_000 }),
  });
  let fetchCalls = 0;
  const cached = await fetchPublicDownloadCount({
    storage: freshStorage,
    now: () => 1_000 + 60_000,
    fetchFn: async () => {
      fetchCalls += 1;
      return new Response("[]", { status: 200 });
    },
  });
  assert.equal(cached, 120);
  assert.equal(fetchCalls, 0);

  const corruptStorage = makeMemoryStorage({ [DOWNLOAD_CACHE_KEY]: "{not-json" });
  const recovered = await fetchPublicDownloadCount({
    storage: corruptStorage,
    now: () => 2_000,
    fetchFn: async () =>
      new Response(
        JSON.stringify([{ draft: false, assets: [{ name: "MorphixSetup.exe", download_count: 75 }] }]),
        { status: 200 }
      ),
  });
  assert.equal(recovered, 75);
});

test("fetchPublicDownloadCount trả null khi bị rate-limit hoặc lỗi mạng", async () => {
  const count403 = await fetchPublicDownloadCount({
    storage: makeMemoryStorage(),
    fetchFn: async () => new Response("rate limited", { status: 403 }),
  });
  assert.equal(count403, null);

  const countErr = await fetchPublicDownloadCount({
    storage: makeMemoryStorage(),
    fetchFn: async () => {
      throw new Error("network down");
    },
  });
  assert.equal(countErr, null);
});
```

- [ ] **Step 2: Update `website/package.json:10` test glob and run tests to verify failure**

Edit `website/package.json` `"test"` script to `"node --test \"src/lib/**/*.test.ts\""`.
Run: `npm --prefix website test`
Expected: FAIL (`Cannot find module './githubDownloads.ts'`).

- [ ] **Step 3: Implement `website/src/lib/githubDownloads.ts`**

Implement `sumReleaseDownloads` and `fetchPublicDownloadCount` matching the interface above:
- Endpoint: `https://api.github.com/repos/NeuroDev204/morphix/releases?per_page=100` with `Accept: application/vnd.github+json`.
- Validate parsed cache payload (`typeof total === "number" && Number.isFinite(total) && typeof fetchedAt === "number"`).
- Write cache `{ total, fetchedAt: now() }` on successful 2xx JSON array response (even if `< 50`, so repeat loads don't keep hitting GitHub API).
- Return `total >= minThreshold ? total : null`; catch any storage/network/JSON errors and return `null`.

- [ ] **Step 4: Run tests to verify pass**

Run: `npm --prefix website test`
Expected: All unit tests in `catalog.test.ts`, `text.test.ts`, and `githubDownloads.test.ts` PASS.

- [ ] **Step 5: Wire public counter into `website/src/components/DownloadMatrix.tsx`**

In `website/src/components/DownloadMatrix.tsx`:
- Add `const [downloadCount, setDownloadCount] = useState<number | null>(null);` and a `useEffect` calling `fetchPublicDownloadCount()` (guarding with `cancelled` flag).
- Inside the centered section header (`DownloadMatrix.tsx:29-39`), when `downloadCount !== null`, render a subtle pill badge below the `<p>` subtitle:
  `Đã có {downloadCount.toLocaleString("vi-VN")}+ lượt tải trên Windows & Linux`.

- [ ] **Step 6: Verify build and tests**

Run: `npm --prefix website test && npm --prefix website run build`
Expected: Tests PASS and static export build (`website/out/`) completes with exit code 0.

- [ ] **Step 7: Commit**

```bash
git add website/package.json website/src/lib/githubDownloads.ts website/src/lib/githubDownloads.test.ts website/src/components/DownloadMatrix.tsx
git commit -m "feat(website): add cached GitHub release download counter"
```

---

### Task 3: Umami Web Event Tracking & Privacy Notice

**Files:**
- Create: `website/src/constants/analytics.ts`
- Create: `website/src/lib/analytics.ts`
- Test: `website/src/lib/analytics.test.ts`
- Modify: `website/src/app/layout.tsx:1-67`
- Modify: `website/src/components/Hero.tsx:1-75`
- Modify: `website/src/components/DownloadMatrix.tsx:17-25,73-81`
- Modify: `website/src/components/DropzonePlayground.tsx:215-264`
- Modify: `website/src/app/chinh-sach-rieng-tu/page.tsx:26-35`

**Interfaces:**
- Produces (`website/src/constants/analytics.ts`):
  - `export const UMAMI: { scriptUrl: string; websiteId: string }`
- Produces (`website/src/lib/analytics.ts`):
  - `export type AnalyticsEventData = Record<string, string | number | boolean>;`
  - `export function trackEvent(eventName: string, data?: AnalyticsEventData, targetWindow?: { umami?: { track?: (name: string, data?: AnalyticsEventData) => void } }): void`

- [ ] **Step 1: Write failing tests in `website/src/lib/analytics.test.ts`**

```ts
import test from "node:test";
import assert from "node:assert/strict";
import { trackEvent } from "./analytics.ts";

test("trackEvent gọi umami.track khi có sẵn", () => {
  const calls: Array<{ name: string; data?: Record<string, string | number | boolean> }> = [];
  trackEvent(
    "download_windows",
    { location: "hero", version: "0.1.7" },
    {
      umami: {
        track: (name, data) => {
          calls.push({ name, data });
        },
      },
    }
  );
  assert.deepEqual(calls, [
    { name: "download_windows", data: { location: "hero", version: "0.1.7" } },
  ]);
});

test("trackEvent an toàn khi thiếu window.umami hoặc umami.track ném lỗi", () => {
  assert.doesNotThrow(() => trackEvent("copy_linux_curl", { version: "0.1.7" }, {}));
  assert.doesNotThrow(() =>
    trackEvent(
      "web_convert",
      { mode: "shared", count: 2 },
      {
        umami: {
          track: () => {
            throw new Error("blocked");
          },
        },
      }
    )
  );
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npm --prefix website test`
Expected: FAIL (`Cannot find module './analytics.ts'`).

- [ ] **Step 3: Create `website/src/constants/analytics.ts` and `website/src/lib/analytics.ts`**

- `website/src/constants/analytics.ts`:
  ```ts
  // Điền websiteId từ dashboard Umami Cloud (để rỗng khi chưa bật sẽ không nạp script).
  export const UMAMI = {
    scriptUrl: "https://cloud.umami.is/script.js",
    websiteId: "",
  };
  ```
- `website/src/lib/analytics.ts`: implement `trackEvent` falling back to `typeof window !== "undefined" ? window : undefined` when `targetWindow` is omitted, wrapping `targetWindow?.umami?.track?.(eventName, data)` in `try/catch`. Declare global `Window.umami` type cleanly.

- [ ] **Step 4: Run tests to verify pass**

Run: `npm --prefix website test`
Expected: All tests PASS.

- [ ] **Step 5: Load Umami script in `website/src/app/layout.tsx` and wire 4 event call sites**

- `website/src/app/layout.tsx`: import `UMAMI` from `@/constants/analytics`; render `{UMAMI.websiteId && <Script src={UMAMI.scriptUrl} data-website-id={UMAMI.websiteId} strategy="afterInteractive" />}`.
- `website/src/components/Hero.tsx`: on `#btn-hero-win` `onClick`, call `trackEvent("download_windows", { location: "hero", version: DOWNLOADS.version })`.
- `website/src/components/DownloadMatrix.tsx`:
  - On Windows `.exe` `<a>` `onClick`, call `trackEvent("download_windows", { location: "matrix", version: DOWNLOADS.version })`.
  - In `handleCopyCurl` (after successful `clipboard.writeText`), call `trackEvent("copy_linux_curl", { version: DOWNLOADS.version })`.
- `website/src/components/DropzonePlayground.tsx`:
  - In `handleConvertAllShared` (before `runConversionLoop`), if `filesToProcess.length > 0`, call `trackEvent("web_convert", { mode: "shared", count: filesToProcess.length })`.
  - In `handleConvertIndependent` (before `runConversionLoop`), if `filesToProcess.length > 0`, call `trackEvent("web_convert", { mode: "independent", count: filesToProcess.length })`.

- [ ] **Step 6: Update privacy notice in `website/src/app/chinh-sach-rieng-tu/page.tsx`**

Add a concise `<h2 className="mt-8 text-lg font-bold text-slate-900">Thống kê lượt truy cập website</h2>` section between "Khối thử đổi file trên website" and "Quảng cáo trên website", explaining that the website uses Umami Analytics to count visits and button clicks anonymously **without cookies** (while the desktop Morphix app still collects zero data).

- [ ] **Step 7: Verify test, lint, and static export build**

Run: `npm --prefix website test && npm --prefix website run lint && npm --prefix website run build`
Expected: Tests PASS, lint exits 0, `next build` produces `website/out/index.html` and `website/out/chinh-sach-rieng-tu.html` without `cloud.umami.is` while `UMAMI.websiteId` is empty.

- [ ] **Step 8: Commit**

```bash
git add website/src/constants/analytics.ts website/src/lib/analytics.ts website/src/lib/analytics.test.ts website/src/app/layout.tsx website/src/components/Hero.tsx website/src/components/DownloadMatrix.tsx website/src/components/DropzonePlayground.tsx website/src/app/chinh-sach-rieng-tu/page.tsx
git commit -m "feat(website): add Umami cookie-free analytics and event tracking"
```

---

## Self-Review Notes

- **Spec coverage:** Task 1 covers CLI script + README badge; Task 2 covers cached GitHub release count + threshold `50` + `DownloadMatrix.tsx` display; Task 3 covers `UMAMI` config, `layout.tsx` conditional `<Script>`, all 4 event call sites, and `/chinh-sach-rieng-tu` update.
- **Type & name consistency:** `sumReleaseDownloads`, `fetchPublicDownloadCount`, `MIN_PUBLIC_DOWNLOADS`, `UMAMI`, and `trackEvent` match across interfaces, tests, and component imports.
