# userscripts

Các tiện ích nhỏ cho **Violentmonkey** và **Tampermonkey**. Mỗi script chạy độc lập, có hướng dẫn, lịch sử thay đổi và phiên bản riêng.

| Script | Chức năng | Cài đặt |
| --- | --- | --- |
| [Gemini Scroll Position Saver](scripts/gemini-scroll-saver/) | Lưu dấu trên trang HTTP/HTTPS có thể cuộn, nhận biết vị trí đã tải đủ và tự lưu vị trí đọc trong chat Gemini. | [Cài bản trên main](https://raw.githubusercontent.com/ph433/userscripts/main/scripts/gemini-scroll-saver/gemini-scroll-saver.user.js) |

## Cài một script

1. Cài [Violentmonkey](https://violentmonkey.github.io/get-it/) hoặc [Tampermonkey](https://www.tampermonkey.net/).
2. Chọn liên kết cài đặt ở bảng trên. Kiểm tra tên miền và các quyền được yêu cầu, rồi chọn **Install**. Nếu trình duyệt chỉ hiển thị văn bản, hãy sao chép toàn bộ mã vào một script mới trong tiện ích và lưu.
3. Tải lại trang mà script hỗ trợ. Tiện ích có thể kiểm tra phiên bản và tải mã từ nhánh `main` theo lịch cập nhật của bạn.

Để giữ một phiên bản cố định, tải tệp `.user.js` từ [Releases](https://github.com/ph433/userscripts/releases) và tắt cập nhật tự động cho riêng script đó.

## Phát triển trên máy cá nhân

Cài Git, Node.js 22 trở lên và Python 3.11 trở lên. Nếu đã tạo thư mục trống `Documents/GitHub/userscripts`, mở Terminal trong thư mục đó và chạy hai lệnh sau.

```bash
git clone https://github.com/ph433/userscripts.git .
python tools/manage.py check
```

Nếu đã clone trước đó, dùng `git pull --ff-only origin main` để đồng bộ. Trên macOS và Linux, dùng `python3` nếu máy không có lệnh `python`.

### Tạo script mới

```bash
python tools/manage.py new reader-mode --name "Reader Mode" --match "https://example.com/*"
```

Lệnh này tạo `scripts/reader-mode/` chứa mã mẫu, README và changelog. Thay tên miền ví dụ bằng trang đích, viết chức năng rồi thêm một dòng vào bảng trên. Công cụ từ chối ghi đè thư mục đã có.

### Các lệnh thường dùng

| Lệnh | Công dụng |
| --- | --- |
| `python tools/manage.py check` | Kiểm tra cú pháp JavaScript, metadata và phiên bản trong changelog của mọi script. |
| `python tools/manage.py build gemini-scroll-saver` | Tạo tệp cài, ZIP và SHA-256 trong `dist/gemini-scroll-saver/`. |
| `python scripts/gemini-scroll-saver/demo/serve.py` | Mở máy chủ thử nghiệm tại http://127.0.0.1:3000. |
| `python tools/manage.py test` | Đóng gói rồi chạy các bài kiểm thử của từng script sau khi đã cài Playwright. |

Đọc [hướng dẫn quản lý phiên bản](docs/DEVELOPMENT.md) để thiết lập kiểm thử, làm việc với nhánh Git và phát hành riêng từng script.
