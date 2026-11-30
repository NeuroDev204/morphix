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
