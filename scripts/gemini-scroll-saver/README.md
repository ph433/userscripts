# Gemini Scroll Position Saver

Userscript dành cho Violentmonkey và Tampermonkey trên https://gemini.google.com/.

## Cài đặt

1. Cài [Violentmonkey](https://violentmonkey.github.io/get-it/) hoặc [Tampermonkey](https://www.tampermonkey.net/). Chỉ bật một bản script trong một tiện ích.
2. [Cài hoặc cập nhật từ GitHub](https://raw.githubusercontent.com/ph433/userscripts/main/scripts/gemini-scroll-saver/gemini-scroll-saver.user.js). Kiểm tra tên và quyền rồi xác nhận trong tiện ích. Nếu trình duyệt chỉ hiện văn bản, hãy sao chép toàn bộ mã vào trình biên tập của tiện ích và lưu.
3. Tải lại tab Gemini. Nếu trình duyệt yêu cầu, vào trang quản lý tiện ích, chọn tiện ích vừa cài, bật quyền chạy userscript và cho phép truy cập gemini.google.com.

## Cập nhật

Từ bản 1.0.1, tiện ích kiểm tra phiên bản và tải mã từ cùng một tệp trên nhánh `main`. Bật kiểm tra cập nhật trong trình quản lý userscript để nhận phiên bản mới theo lịch của tiện ích. Nếu đang dùng 1.0.0, hãy thử kiểm tra cập nhật thủ công. Nếu tiện ích chưa nhận bản mới, mở liên kết cài đặt ở trên và cập nhật bản hiện tại. Không cần gỡ bản cũ. Sao lưu các chỉnh sửa mã cá nhân trước khi cập nhật.

## Dấu trang giữa các cuộc trò chuyện

Mở nút dấu trang bên phải. **Tất cả** hiện các dấu đã lưu trong trình quản lý userscript này và xếp chat hiện tại lên đầu. **Chat này** chỉ hiện các dấu của cuộc trò chuyện đang mở. Chọn một dấu ở chat khác sẽ chuyển sang chat đó trong cùng tab, nên hãy lưu nội dung đang soạn trước. Bạn cũng có thể mở danh sách ở trang tạo chat nếu đã lưu ít nhất một dấu.

Dấu ✓ xanh xuất hiện trong khoảng 1,6 giây sau khi lưu hoặc khi script đã xác nhận vị trí cuộn. Ba chấm báo đang mở chat hoặc cuộn tới vị trí đã tìm được. Nếu chat không hiện đoạn chữ đã lưu, script có thể cuộn gần vị trí cũ và hiện dấu ≈ thay vì ✓. Khi chưa có đủ nội dung để cuộn, nút báo chưa tìm thấy; bấm nút hoặc tự cuộn để dừng dò. Nếu bạn bật chế độ giảm chuyển động, nút vẫn đổi biểu tượng và màu.

## Thử ngay trên Gemini

- Mở chat A đủ dài để có thanh cuộn. Cuộn đến giữa một câu trả lời, đợi thao tác cuộn kết thúc rồi nhấn F5. Script sẽ tìm lại tọa độ cũ khi danh sách tin nhắn xuất hiện.
- Chuyển sang chat B, cuộn đến đoạn khác rồi trở về A. Mỗi ID có một vị trí tự động riêng. Các đường dẫn dạng `/app/ID` và `/u/1/app/ID` đều được hỗ trợ. Ở trang tạo chat chưa có ID, script không ghi vị trí.
- Bấm biểu tượng dấu trang bên phải, nhập tên nếu muốn rồi bấm **Lưu**. Chọn một dòng để quay lại hoặc bấm **×** cạnh tên để xóa. Mỗi chat có tối đa 20 dấu. Để ẩn nút, đổi `SHOW_BOOKMARKS = true` thành `SHOW_BOOKMARKS = false` trong mã và tải lại.
- Gửi một tin nhắn mới bằng Enter hoặc nút Gửi. Script xóa vị trí tự động của chat hiện tại và để Gemini tự cuộn đến câu trả lời. Các dấu thủ công còn nguyên. Shift+Enter chỉ xuống dòng.
- Bạn có thể cuộn ngay để ngắt quá trình khôi phục.

## Dữ liệu và giới hạn

Script dùng kho dữ liệu của tiện ích. Script có thể lưu cục bộ một đoạn chữ tối đa 180 ký tự gần mép trên vùng đọc để tìm lại vị trí khi bố cục đổi. Script không gửi dữ liệu trò chuyện ra mạng và không cần khóa API. Khi nhận phím Enter, script kiểm tra ô soạn tin có nội dung hay không ngay trên máy. Việc xóa vị trí dựa trên thao tác gửi, do đó vị trí tự động có thể mất nếu sau đó Gemini báo gửi thất bại.

- `gemini_scroll_data` chứa ID chat, tọa độ, tỷ lệ cuộn, thời điểm lưu, phạm vi cuộn kích thước vùng đọc và đoạn chữ làm mốc nếu tìm thấy. Mỗi lần khởi động, script xóa vị trí tự động cũ hơn 30 ngày. Kho này giữ tối đa 200 chat gần nhất theo thời điểm ghi.
- `gemini_scroll_bookmarks` chứa các tọa độ và tên dấu bạn nhập. Mỗi dấu mới ghi thêm tiền tố đường dẫn tài khoản, ví dụ `/u/2/app/`. Dấu cũ dùng tài khoản đang mở. Người dùng chung hồ sơ trình duyệt và tiện ích có thể thấy tên các dấu. Dấu thủ công không hết hạn sau 30 ngày. Kho này giữ tối đa 200 chat có dấu được chỉnh sửa gần nhất. Tránh dùng thông tin nhạy cảm làm tên dấu.
- Có thể xóa hai khóa trên trong mục lưu trữ của script nếu tiện ích hỗ trợ. Tắt script chỉ ngừng chạy, không xóa dữ liệu đã lưu.
- Khi chuyển đến dấu ở chat khác, script tạm ghi ID chat và thời điểm của dấu vào `sessionStorage` của tab. Tham chiếu được lấy ra và xóa khi script đọc nó. Tên dấu và tọa độ ở lại trong kho của tiện ích.
- Vị trí được ghi theo sự kiện kết thúc cuộn, hoặc ngay khi cuộn nếu trình duyệt không hỗ trợ sự kiện này. Vị trí chờ ghi cũng được lưu khi rời chat, ẩn tab hoặc tải lại. Script theo dõi nội dung và kích thước trong lúc khôi phục, không đoán thời gian tải bằng bộ hẹn giờ. Dấu ✓ xác nhận vị trí hiện tại, không có nghĩa là Gemini đã tải xong mọi nội dung.
- Tọa độ có thể lệch khi Gemini thay đổi bố cục, chỉ dựng một phần lịch sử, tải ảnh chậm hoặc sửa nội dung phía trên. Khi đang dò dấu trang, nếu đoạn chữ xuất hiện sau thì script có thể cuộn lại đúng chỗ. Vị trí gần đúng không ghi đè dấu trang. Cấu trúc DOM của Gemini có thể thay đổi. Khi cần cập nhật bộ chọn, kiểm tra các hằng LIST, MESSAGE và COMPOSER.
- Bản thử trên trang cài đặt dùng hai bài đọc mẫu và bộ nhớ cục bộ riêng. Dữ liệu thử không chuyển qua Gemini.
