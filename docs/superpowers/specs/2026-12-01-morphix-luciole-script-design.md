# Morphix: menu chuột phải cho Luciole (Noctalia)

## Vì sao

Người dùng chạy CachyOS với Umbriel và Noctalia, dùng Luciole làm trình quản lý file. Menu Morphix đã chạy được trong Nautilus, nhưng chưa có trong Luciole vì Morphix chưa có thành phần nào cho Luciole.

## Luciole cho thêm mục vào menu như thế nào (docs.noctalia.dev/luciole/scripts)

- Mỗi file thực thi trong `$XDG_DATA_HOME/luciole/scripts/` là một mục trong menu chuột phải **Scripts**.
- File đang chọn được truyền vào script qua argv. Từ menu nền (không chọn file nào), script nhận 0 tham số.
- Luciole không hiện thư mục con, chỉ hiện tối đa 64 mục và không lọc theo loại file.
- Thư mục `scripts`, thư mục cha `luciole` và file script phải do người dùng sở hữu, và nhóm hay người khác không được ghi vào. Nếu sai, Luciole bỏ qua mà không báo lỗi.

## Các cách đã cân nhắc

- **A (đã chọn): một mục `Morphix`.** Mục này chạy `morphix menu -- "$@"` để mở vòng tròn, và vòng tròn chỉ hiện việc hợp với loại file đang chọn. Menu Nautilus, Nemo, Caja, Dolphin và Thunar giữ nguyên.
- B: liệt kê phẳng mọi việc. Bỏ vì có hàng chục mục, file nào cũng thấy hết, và dễ vượt giới hạn 64.
- C: A cộng vài việc hay dùng. Bỏ vì mấy việc đó vẫn hiện với cả file không hợp.

## Thiết kế

- Thêm `ComponentId::LucioleScript` (khoá JSON `luciole_script`) vào `ALL_COMPONENTS` và `INSTALLABLE_COMPONENTS`.
- Đường dẫn: `data_home/luciole/scripts/Morphix`. Nội dung là `nautilus_script_body`, chế độ `0755`, giống hệt `CajaScript`.
- `file_manager_of` trả `("luciole", "Luciole")`, nên thành phần chỉ được cài khi có lệnh `luciole` trong PATH. Nếu không có, report ghi "không có Luciole trên máy".
- Cài, gỡ, kiểm (`doctor`), phát hiện file cũ (stale) và xung đột dùng đường chung của `install_file`, `uninstall_file` và `inspect_file`.
- Thư mục do Morphix tạo bị bỏ bit ghi của nhóm và người khác (`& !0o022`), để Luciole không bỏ qua; umask chặt hơn (077) vẫn giữ nguyên.

## Ngoài phạm vi

- Không đổi menu của các trình quản lý file khác.
- Menu nền gọi script mà không truyền file thì script báo lỗi ra stderr rồi thoát, giống Caja hiện nay.

## Chưa kiểm

- Vòng tròn trên compositor Umbriel. Trên Wayland, vòng tròn có thể hiện ở giữa màn hình.
