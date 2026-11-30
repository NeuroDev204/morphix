# Thống kê lượt tải & đo hành vi website Morphix: thiết kế

Ngày: 2026-11-30. Phạm vi: `scripts/`, `README.md`, `website/` (Next.js 15, `output: "export"`, deploy Vercel).

## Ý định

Chủ dự án muốn biết mức độ tiếp cận và hành vi tải Morphix qua 3 nhu cầu cùng lúc:
1. **Xem số liệu cá nhân:** theo dõi tổng lượt tải thật theo từng phiên bản / hệ điều hành và lưu lượng truy cập web.
2. **Hiển thị công khai:** tạo bằng chứng xã hội (social proof) trên website và `README.md`.
3. **Đo hành vi người dùng trên website:** biết người dùng bấm tải Windows ở đâu, có copy lệnh cài Linux không, và có dùng thử bộ đổi file trên trình duyệt không.

## Mục tiêu

1. Có script CLI chạy nhanh trong `scripts/` để tổng hợp lượt tải GitHub Releases theo từng tag và theo Windows / Linux.
2. Gắn badge tổng lượt tải GitHub vào `README.md` và hiện số lượt tải trên website khi đạt ngưỡng tối thiểu (`>= 50`).
3. Tích hợp Umami Cloud (không cookie) trên `website/` để đo pageview, nguồn truy cập và 4 sự kiện hành vi chính; cập nhật trang chính sách quyền riêng tư cho khớp.

## Ngoài phạm vi / không làm

- Không gắn telemetry hay analytics vào ứng dụng desktop (`morphix-gui`, `morphix-cli`, `morphix-shell`) hoặc `scripts/install.sh`.
- Không cộng hoặc nhập tay số lượt tải từ Microsoft Store (`.msix` trong Partner Center).
- Không tự dựng backend, database hay server proxy cho link tải.

## Điều làm hỏng tính năng dù chạy được

- Phá vỡ lời hứa cốt lõi "ứng dụng 100% offline, không chứa mã theo dõi".
- Hiển thị công khai con số quá nhỏ (`< 50`) hoặc hiện `0`, `NaN`, thông báo lỗi khi GitHub API bị giới hạn tốc độ (60 req/giờ/IP).
- Đếm trùng lượt tải bằng cách cộng thêm `install.sh` (tự tải `.tar.gz`) hoặc các file `.sha256`.
- Script analytics làm chậm lần vẽ đầu của website hoặc gây lỗi runtime khi dev chưa điền `websiteId`.

## Ràng buộc

- `website/` dùng `output: "export"` (static HTML), không có server API routes.
- GitHub Releases API không xác thực giới hạn 60 request/giờ/IP.
- Chỉ các file cài đặt thật (`MorphixSetup.exe` cho Windows và `morphix-x86_64-linux.tar.gz` cho Linux) mới được tính là lượt tải ứng dụng. Số liệu Linux bao gồm cả cài mới và cập nhật qua `install.sh`.
- AdBlock trên trình duyệt có thể chặn ~10–15% sự kiện web gửi tới Umami, nhưng `download_count` từ server GitHub vẫn phản ánh đúng lượt tải file thật.

## Các phương án đã xét

| Phương án | Đánh đổi | Chọn |
|---|---|---|
| 1. GitHub API + Umami Cloud (no-cookie) + Script CLI | Miễn phí, nhẹ, không cookie; cần 1 tài khoản Umami Cloud; AdBlock có thể chặn một phần event web | **Chủ dự án chọn** |
| 2. GitHub API + Google Analytics 4 (GA4) + Script CLI | Dùng chung Google với AdSense; nhưng GA4 dùng cookie (phải khai báo thêm), nặng và báo cáo chậm hơn | Bỏ |
| 3. Tự dựng Cloudflare Worker + D1 | Tự chủ dữ liệu và cache GitHub API tập trung; nhưng phải vận hành thêm hạ tầng ngoài Vercel | Bỏ |

## Thiết kế

### 1. Script xem số liệu cá nhân (`scripts/download-stats.py`)

- Viết bằng Python 3 stdlib (`urllib.request`, `json`, `os`, `sys`), không cần cài gói ngoài.
- Gọi `https://api.github.com/repos/NeuroDev204/morphix/releases?per_page=100`; tự gắn header `Authorization: Bearer $GITHUB_TOKEN` nếu biến môi trường `GITHUB_TOKEN` có giá trị.
- Với mỗi release, chỉ cộng `download_count` của `MorphixSetup.exe` (Windows) và `morphix-x86_64-linux.tar.gz` (Linux); bỏ qua `install.sh` và các file `.sha256`.
- In bảng tổng hợp theo từng `tag_name` (`Windows`, `Linux`, `Tổng`) và dòng tổng toàn bộ; hỗ trợ cờ `--json` để xuất JSON thô khi cần.
- Đặt logic parse/tổng hợp thành hàm thuần để unit test được bằng `unittest` mà không cần gọi mạng.

### 2. Badge công khai trong `README.md`

- Thêm badge Shields.io ngay dưới tiêu đề `# Morphix` trong `README.md`:
  `https://img.shields.io/github/downloads/NeuroDev204/morphix/total` (link tới `https://github.com/NeuroDev204/morphix/releases`).
- Ghi nhận: badge tổng của Shields.io cộng mọi release asset của repo nên có thể nhỉnh hơn bộ đếm đã lọc trên website; chấp nhận sự chênh lệch nhỏ này để đổi lấy 1 dòng Markdown tự cập nhật.

### 3. Bộ đếm lượt tải công khai trên `website/`

- **Logic & cache (`website/src/lib/githubDownloads.ts`):**
  - Định nghĩa `MIN_PUBLIC_DOWNLOADS = 50`, `CACHE_KEY = "morphix:gh-downloads:v1"`, `CACHE_TTL_MS = 15 * 60 * 1000`.
  - Hàm thuần `sumReleaseDownloads(releases)` chỉ cộng `asset.download_count` khi `asset.name === "MorphixSetup.exe"` hoặc `asset.name === "morphix-x86_64-linux.tar.gz"`.
  - Hàm `fetchPublicDownloadCount()`: đọc cache `localStorage` nếu còn hạn; nếu hết hạn hoặc chưa có thì fetch `https://api.github.com/repos/NeuroDev204/morphix/releases?per_page=100`. Nếu lỗi mạng, HTTP non-2xx (kể cả 403 rate-limit) hoặc tổng `< 50` → trả về `null`.
- **Hiển thị (`website/src/components/DownloadMatrix.tsx`):**
  - Gọi `fetchPublicDownloadCount()` trong `useEffect`. Chỉ render dòng pill/nhãn nhỏ (ví dụ `Đã có X+ lượt tải trên Windows & Linux`) dưới phần mô tả tiêu đề của khối `#tai-ve` khi giá trị khác `null`.
  - Khi giá trị là `null` → không render phần tử, tránh hiện số thấp hoặc placeholder lỗi.
- **Test:** viết unit test trong `website/src/lib/githubDownloads.test.ts` (test hàm `sumReleaseDownloads`, lọc bỏ `.sha256` / `install.sh`, ngưỡng `< 50` và cache); cập nhật script `test` trong `website/package.json` thành `node --test "src/lib/**/*.test.ts"` để chạy cả test cũ lẫn test mới.

### 4. Đo hành vi trên `website/` bằng Umami Cloud

- **Cấu hình (`website/src/constants/analytics.ts`):** theo đúng quy ước của `website/src/constants/ads.ts`:
  ```ts
  export const UMAMI = {
    scriptUrl: "https://cloud.umami.is/script.js",
    websiteId: "",
  };
  ```
  Khi `websiteId` rỗng (dev / chưa cấu hình) thì không nhúng script và không gửi request.
- **Nạp script (`website/src/app/layout.tsx`):** khi `UMAMI.websiteId` khác rỗng, thêm `<Script src={UMAMI.scriptUrl} data-website-id={UMAMI.websiteId} strategy="afterInteractive" />`.
- **Helper (`website/src/lib/analytics.ts`):** xuất `trackEvent(eventName: string, data?: Record<string, string | number>)` gọi `window.umami?.track(eventName, data)` trong `try/catch` (no-op an toàn nếu chưa nạp Umami hoặc bị AdBlock chặn).
- **4 điểm gắn sự kiện:**
  1. `website/src/components/Hero.tsx` (`#btn-hero-win`): `trackEvent("download_windows", { location: "hero", version: DOWNLOADS.version })`.
  2. `website/src/components/DownloadMatrix.tsx` (nút tải `.exe`): `trackEvent("download_windows", { location: "matrix", version: DOWNLOADS.version })`.
  3. `website/src/components/DownloadMatrix.tsx` (`handleCopyCurl`): `trackEvent("copy_linux_curl", { version: DOWNLOADS.version })`.
  4. `website/src/components/DropzonePlayground.tsx` (`handleConvertAllShared` và `handleConvertIndependent` khi bắt đầu chạy chuyển đổi): `trackEvent("web_convert", { mode: "shared" | "independent", count })`.
- **Cập nhật trang riêng tư (`website/src/app/chinh-sach-rieng-tu/page.tsx`):** thêm mục ngắn giải thích website dùng Umami để thống kê lượt truy cập và hành vi bấm nút ẩn danh, **không dùng cookie**; giữ nguyên mục "Ứng dụng Morphix" không thu thập dữ liệu.

## Việc chủ dự án tự làm (ngoài repo)

1. Đăng ký tài khoản miễn phí tại `cloud.umami.is`, thêm website với domain triển khai thực tế của Morphix.
2. Lấy `website-id` điền vào `website/src/constants/analytics.ts`, rồi build/deploy lại website lên Vercel.

## Để lại cho người làm

- Thiết kế kiểu chữ/pill hiển thị số lượt tải trong `DownloadMatrix.tsx` sao cho hài hòa với giao diện hiện có và không làm nhảy bố cục nút tải.
- Kiểm tra chạy thử: `python3 -m unittest` cho `scripts/download-stats.py`, `npm test` và `npm run build` trong `website/`.
