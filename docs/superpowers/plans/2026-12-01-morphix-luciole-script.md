# Morphix LucioleScript Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `morphix install-integration` cài một mục `Morphix` vào menu Scripts của Luciole. Bấm vào mục này sẽ mở vòng tròn chọn việc.

**Architecture:** Thêm `ComponentId::LucioleScript`, đi cùng đường xử lý với `CajaScript` (một file, dùng lại `nautilus_script_body`). Sửa `create_missing_dirs` để thư mục Morphix tạo luôn có quyền `0755`, vì Luciole bỏ qua script nằm trong thư mục cho nhóm ghi vào.

**Tech Stack:** Rust, cargo test.

**Spec:** `docs/superpowers/specs/2026-12-01-morphix-luciole-script-design.md`

## Global Constraints

- Đường dẫn script: `<XDG_DATA_HOME>/luciole/scripts/Morphix`, quyền `0755`.
- Khoá JSON: `luciole_script`. Tên chương trình kiểm trong PATH: `luciole`. Tên hiển thị: `Luciole`.
- Không đổi menu của Nautilus, Nemo, Caja, Dolphin và Thunar.
- Comment trong code viết bằng tiếng Việt, kiểu `WHY ...` như code xung quanh.

## Review Focus

- Umask `0002` (máy dev này đang dùng): thư mục `luciole` và `luciole/scripts` do Morphix tạo phải có quyền `0755`. Test ở Task 1.
- Thư mục `luciole/scripts` mà Luciole đã tạo sẵn thì Morphix không được đổi quyền. Morphix chỉ chmod thư mục do chính nó tạo. Test ở Task 1.
- Máy không có `luciole` trong PATH: báo `NotApplicable` và không tạo gì. Test ở Task 2.
- Gỡ cài đặt xoá cả thư mục do Morphix tạo, giống Caja. Test ở Task 2.

---

### Task 1: Thư mục Morphix tạo có quyền 0755

**Files:**
- Modify: `crates/morphix-cli/src/integration/files.rs` (`create_missing_dirs`, khoảng dòng 166)
- Test: module test của `files.rs`. Nếu file chưa có `mod tests`, thêm `#[cfg(all(test, unix))] mod tests` ở cuối file.

- [ ] **Step 1: Viết test hỏng**

`publish_dirs_created_are_not_group_writable`: tempdir, `publish_file(&dir.join("a/b/f"), b"x", 0o755, &mut Transaction::new())`, dùng cách tạo Transaction của code hiện có. Assert `mode(dir/a) & 0o7777 == 0o755` và `mode(dir/a/b) & 0o7777 == 0o755`.
`existing_dir_mode_is_kept`: tạo trước `dir/a` với quyền `0o775`, publish `dir/a/f`, assert `dir/a` vẫn là `0o775`.

- [ ] **Step 2: Chạy và thấy hỏng**

Run: `cargo test -p morphix-cli --lib publish_dirs_created`
Expected: FAIL với mode `0o775` (umask máy này là `0002`). Nếu máy có umask `022` thì test này qua ngay. Ghi lại điều đó rồi làm tiếp.

- [ ] **Step 3: Sửa `create_missing_dirs`**

Sau `fs::create_dir_all(dir)?`, gọi `set_mode(path, 0o755)?` cho từng thư mục trong `missing`. Thêm 1 dòng comment WHY: Luciole và KDE bỏ qua file nằm trong thư mục cho nhóm ghi vào.

- [ ] **Step 4: Chạy lại test**

Run: `cargo test -p morphix-cli`
Expected: tất cả PASS.

- [ ] **Step 5: Commit**

`git commit -m "fix(integration): create managed dirs as 0755 regardless of umask"`

### Task 2: ComponentId::LucioleScript

**Files:**
- Modify: `crates/morphix-cli/src/integration/report.rs` (enum, `as_str`, doc comment)
- Modify: `crates/morphix-cli/src/integration/mod.rs` (`ALL_COMPONENTS` thành `[_; 17]`, `INSTALLABLE_COMPONENTS` thành `[_; 15]`, thêm vào cuối)
- Modify: `crates/morphix-cli/src/integration/linux.rs` (`location`, `desired_file`, `file_manager_of`, và mọi `match` liệt kê đủ id mà compiler báo)
- Test: `crates/morphix-cli/tests/integration.rs`

**Interfaces:**
- Produces: `ComponentId::LucioleScript`, serde `"luciole_script"`.

- [ ] **Step 1: Viết test hỏng**

Cập nhật các danh sách id cố định trong `tests/integration.rs`: `INSTALLABLE` (khoảng dòng 78), `every_component_and_status_name_matches_the_contract` (thêm `"luciole_script"` vào danh sách JSON) và `no_autostart_leaves_out_only_the_autostart_component`. Thêm id mới vào cuối mỗi danh sách.
Thêm test `luciole_script_installs_one_morphix_entry_and_uninstalls_cleanly` (`#[cfg(unix)]`). Dùng `static_menu_session(f, &["luciole"], false)` và `linux_with`, rồi kiểm:
  - `install(LucioleScript)` trả `Installed`.
  - File `root/data/luciole/scripts/Morphix` có nội dung đúng bằng `nautilus_script_body(&binaries.morphix)` và quyền `0o755`.
  - Thư mục `root/data/luciole` và `root/data/luciole/scripts` có quyền `0o755`.
  - `inspect` trả `AlreadyInstalled` hoặc trạng thái "đã cài" mà Caja đang dùng (xem test Caja).
  - `uninstall` trả `Removed`, sau đó `root/data/luciole` không còn tồn tại.
Thêm test `luciole_script_is_not_applicable_without_luciole`: dùng `static_menu_session(f, &["nautilus"], false)`, rồi kiểm `install(LucioleScript)` trả `NotApplicable` với message chứa `"Luciole"`, và `root/data/luciole` không tồn tại.

- [ ] **Step 2: Chạy và thấy hỏng**

Run: `cargo test -p morphix-cli --test integration luciole`
Expected: lỗi biên dịch `no variant LucioleScript`.

- [ ] **Step 3: Cài đặt**

- `location`: `roots.data_home.join("luciole").join("scripts").join(NAUTILUS_SCRIPT_NAME)`.
- `desired_file`: giống nhánh `CajaScript`. Thêm comment WHY: Luciole truyền file đã chọn qua argv.
- `file_manager_of`: `ComponentId::LucioleScript => Some(("luciole", "Luciole"))`.

- [ ] **Step 4: Chạy toàn bộ test**

Run: `cargo test -p morphix-cli && cargo clippy -p morphix-cli --all-targets -- -D warnings`
Expected: PASS, không có warning.

- [ ] **Step 5: Thử thật trên máy dev**

Run: `PATH="$SCRATCH/bin:$PATH" XDG_DATA_HOME=$SCRATCH/data cargo run -q -p morphix-cli -- install-integration --dry-run`, trong đó `$SCRATCH/bin/luciole` là một file rỗng.
Expected: report có dòng `luciole_script` với trạng thái `missing`.

- [ ] **Step 6: Commit**

`git commit -m "feat(integration): add Luciole scripts menu entry"`
