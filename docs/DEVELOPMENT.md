# Phát triển và phát hành

## Cấu trúc

```text
scripts/
  gemini-scroll-saver/
    gemini-scroll-saver.user.js
    README.md
    CHANGELOG.md
    demo/
    tests/
tools/
  manage.py
  test_manage.py
docs/
  DEVELOPMENT.md
```

Mỗi thư mục trong `scripts/` dùng một mã định danh viết thường, ví dụ `gemini-scroll-saver`. Tệp cài đặt cùng tên là mã nguồn duy nhất. Công cụ đóng gói sao chép nguyên vẹn tệp này. Thư mục `demo/` và `tests/` là tùy chọn. Các tệp `tests/test_*.py` chạy theo thứ tự tên.

## Nguồn cập nhật

Lệnh `new` điền cả `@updateURL` và `@downloadURL` theo đường dẫn GitHub Raw của từng tệp trên `main`. Lệnh `check` kiểm tra hai trường này khi đóng gói. Nếu chuyển kho hoặc đổi tên thư mục, cập nhật hàm `update_url` trong `tools/manage.py`, metadata, bài kiểm thử và các liên kết cài đặt. Giữ đường dẫn cũ trong thời gian chuyển đổi để bản đang cài có thể nhận địa chỉ mới.

Khi tăng `@version` trên `main`, tiện ích có thể nhận bản mới ngay cả khi chưa có GitHub Release. Hãy chạy kiểm thử trước khi hợp nhất. Không dùng địa chỉ `releases/latest` chung vì các script phát hành độc lập.

## Thiết lập kiểm thử

Từ thư mục gốc của kho, chạy `python -m venv .venv`. Kích hoạt môi trường bằng `.\.venv\Scripts\Activate.ps1` trên PowerShell hoặc `source .venv/bin/activate` trên macOS và Linux.

```bash
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
python tools/test_manage.py
python tools/manage.py test
```

Để chỉ chạy một script, thêm mã định danh sau `test`. Ví dụ, `python tools/manage.py test gemini-scroll-saver` kiểm tra thao tác cuộn trên trang mô phỏng Gemini, trình xem mã nguồn và các tệp tải xuống. Bộ thử không cần đăng nhập. Hãy kiểm tra thêm trên Gemini thật khi thay đổi bộ chọn DOM hoặc thao tác gửi.

## Thêm hoặc sửa script

1. Đồng bộ `main` và tách nhánh ngắn hạn.
2. Sửa tệp `.user.js` hoặc tạo bộ khung bằng lệnh `new`. Dùng phạm vi `@match` hẹp nhất phù hợp và chỉ cấp các quyền `@grant` cần thiết.
3. Khi chuẩn bị bản mới, tăng `@version` theo dạng `X.Y.Z` và thêm tiêu đề tương ứng như `## 1.0.1` vào `CHANGELOG.md` của script đó. Giữ ổn định `@name` và `@namespace` để tiện ích nhận diện bản cập nhật.
4. Cập nhật tài liệu và bảng danh mục nếu cần. Chạy kiểm thử, xem kỹ diff trước khi commit.

```bash
git switch main
git pull --ff-only
git switch -c fix/gemini-restore
# Sửa mã và cập nhật changelog trước khi tiếp tục
python tools/manage.py test gemini-scroll-saver
git add scripts/gemini-scroll-saver
git diff --cached
git commit -m "fix(gemini-scroll-saver): restore position after delayed rendering"
git push -u origin fix/gemini-restore
```

Mở pull request trên GitHub và hợp nhất vào `main` khi kiểm thử đạt. Không commit token, cookie, nhật ký có nội dung chat hoặc ảnh chứa thông tin cá nhân. Thư mục `dist/` được tạo lại khi đóng gói và không đưa vào Git.

## Phát hành riêng một script

Mỗi tag có dạng `<id>/vX.Y.Z`. Ví dụ dưới đây dành cho một bản mới sau khi đã cập nhật metadata và changelog lên 1.0.1, hợp nhất và đồng bộ nhánh `main`.

```bash
git switch main
git pull --ff-only
python tools/manage.py test gemini-scroll-saver
python tools/manage.py build --tag gemini-scroll-saver/v1.0.1
git tag -a gemini-scroll-saver/v1.0.1 -m "Gemini Scroll Position Saver 1.0.1"
git push origin gemini-scroll-saver/v1.0.1
```

Kiểm tra mục Actions và Releases trên GitHub. Mỗi bản phát hành gồm tệp `.user.js`, ZIP chỉ chứa mã cài đặt cùng hai tài liệu của script và `SHA256SUMS`. Khi cần kiểm tra tệp đã tải, tính SHA-256 bằng `Get-FileHash` trên PowerShell hoặc `sha256sum` trên Linux và đối chiếu với `SHA256SUMS`.

Nếu tác vụ phát hành bị gián đoạn trước khi tạo release, vào **Actions → Userscripts → Run workflow**, chọn nhánh `main` và nhập tag đã có vào `release_tag`. GitHub sẽ kiểm thử và đóng gói từ chính commit của tag. Để trống trường này nếu chỉ muốn kiểm thử.

Nếu cần phát hành bằng GitHub CLI đã đăng nhập, hãy xác nhận các tệp được xây dựng từ đúng commit trước khi chạy lệnh sau.

```bash
gh release create gemini-scroll-saver/v1.0.1 --verify-tag --title "Gemini Scroll Position Saver 1.0.1" --notes-file scripts/gemini-scroll-saver/CHANGELOG.md dist/gemini-scroll-saver/gemini-scroll-saver.user.js dist/gemini-scroll-saver/gemini-scroll-saver.zip dist/gemini-scroll-saver/SHA256SUMS
```
