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
