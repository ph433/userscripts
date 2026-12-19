# Gemini Scroll Position Saver

Userscript dành cho Violentmonkey và Tampermonkey trên https://gemini.google.com/.

## Cài đặt

1. Cài [Violentmonkey](https://violentmonkey.github.io/get-it/) hoặc [Tampermonkey](https://www.tampermonkey.net/). Chỉ bật một bản script trong một tiện ích.
2. [Cài hoặc cập nhật từ GitHub](https://raw.githubusercontent.com/ph433/userscripts/main/scripts/gemini-scroll-saver/gemini-scroll-saver.user.js). Kiểm tra tên và quyền rồi xác nhận trong tiện ích. Nếu trình duyệt chỉ hiện văn bản, hãy sao chép toàn bộ mã vào trình biên tập của tiện ích và lưu.
3. Tải lại tab Gemini. Nếu trình duyệt yêu cầu, vào trang quản lý tiện ích, chọn tiện ích vừa cài, bật quyền chạy userscript và cho phép truy cập gemini.google.com.

## Cập nhật

Từ bản 1.0.1, tiện ích kiểm tra phiên bản và tải mã từ cùng một tệp trên nhánh `main`. Bật kiểm tra cập nhật trong trình quản lý userscript để nhận phiên bản mới theo lịch của tiện ích. Nếu đang dùng 1.0.0, hãy thử kiểm tra cập nhật thủ công. Nếu tiện ích chưa nhận bản mới, mở liên kết cài đặt ở trên và cập nhật bản hiện tại. Không cần gỡ bản cũ. Sao lưu các chỉnh sửa mã cá nhân trước khi cập nhật.

## Dấu trang giữa các cuộc trò chuyện

Bấm nút dấu trang bên phải. **Tất cả** xếp chat hiện tại lên đầu. **Chat này** chỉ hiện các dấu của chat đang mở.

1. Ở chat A, chọn dòng có nhãn **Mở chat** để mở chat B trong cùng tab. Hãy lưu nội dung đang soạn trước. Lần này script để Gemini tự đặt vị trí ban đầu, kể cả khi chat B đã có vị trí đọc tự lưu.
2. Ở chat B, mở lại danh sách và chọn dấu muốn đọc. Chỉ lúc này script mới cuộn đến dấu. Bạn có thể chọn một dấu khác trong chat B. Nếu chat chưa cuộn được, hãy chọn lại khi nội dung đã tải đủ.

Bạn cũng có thể mở danh sách từ trang tạo chat. Khi mở chat bình thường hoặc nhấn F5, script vẫn khôi phục vị trí đọc đã lưu.

Dấu ✓ xanh xuất hiện trong khoảng 1,6 giây sau khi lưu hoặc khi script đã xác nhận vị trí cuộn. Ba chấm báo đang tìm vị trí. Script tự cuộn lên để Gemini tải lịch sử, chờ chỉ báo tải ở đầu chat biến mất và tìm lại dấu sau mỗi đợt. Bấm nút ba chấm hoặc cuộn tay để dừng.

Ký hiệu ≈ cho biết vị trí chỉ là ước tính. Script không ghi đè vị trí đọc cũ và vẫn có thể căn lại nếu Gemini tải thêm tin nhắn. Khi Gemini báo hết lịch sử mà chưa thấy dấu hoặc khi bạn cuộn tay lúc chưa tìm thấy đoạn gốc, script hủy yêu cầu và hiện hướng dẫn. Hãy tự cuộn lên để tải thêm rồi bấm nút dấu trang để chọn lại dấu. Dấu cũ chỉ cho vị trí ước tính. Hãy lưu lại dấu ở đoạn muốn đọc để tăng độ chính xác. Nếu bạn bật chế độ giảm chuyển động, nút vẫn đổi biểu tượng và màu.

## Thử ngay trên Gemini

- Mở chat A đủ dài để có thanh cuộn. Cuộn đến giữa một câu trả lời, đợi khoảng nửa giây rồi nhấn F5. Script sẽ tìm lại tọa độ cũ khi danh sách tin nhắn xuất hiện.
- Chuyển sang chat B, cuộn đến đoạn khác rồi trở về A. Mỗi ID có một vị trí tự động riêng. Các đường dẫn dạng `/app/ID` và `/u/1/app/ID` đều được hỗ trợ. Ở trang tạo chat chưa có ID, script không ghi vị trí.
- Bấm biểu tượng dấu trang bên phải, nhập tên nếu muốn rồi bấm **Lưu**. Chọn một dấu trong chat hiện tại để quay lại hoặc bấm **×** cạnh tên để xóa. Mỗi chat có tối đa 20 dấu. Để ẩn nút, đổi `SHOW_BOOKMARKS = true` thành `SHOW_BOOKMARKS = false` trong mã và tải lại.
- Gửi một tin nhắn mới bằng Enter hoặc nút Gửi. Script xóa vị trí tự động của chat hiện tại và để Gemini tự cuộn đến câu trả lời. Các dấu thủ công còn nguyên. Shift+Enter chỉ xuống dòng.
- Bạn có thể cuộn ngay để ngắt quá trình khôi phục.

## Dữ liệu và giới hạn

Script dùng kho dữ liệu của tiện ích. Script đọc đoạn văn trên máy để tính mã băm cho dấu mới, lưu mã băm và độ lệch thay vì nguyên văn, không gửi dữ liệu ra mạng và không yêu cầu khóa API. Khi nhận phím Enter, script kiểm tra ô soạn tin có nội dung hay không ngay trên máy. Việc xóa vị trí dựa trên thao tác gửi, do đó vị trí tự động có thể mất nếu sau đó Gemini báo gửi thất bại.

- `gemini_scroll_data` chứa ID chat, tọa độ, tỷ lệ cuộn, thời điểm lưu, phạm vi cuộn và kích thước vùng đọc. Mỗi lần khởi động, script xóa vị trí tự động cũ hơn 30 ngày. Kho này giữ tối đa 200 chat gần nhất theo thời điểm ghi.
- `gemini_scroll_bookmarks` chứa các tọa độ và tên dấu bạn nhập. Mỗi dấu mới ghi thêm tiền tố đường dẫn tài khoản, ví dụ `/u/2/app/`. Dấu cũ dùng tài khoản đang mở. Người dùng chung hồ sơ trình duyệt và tiện ích có thể thấy tên các dấu. Dấu thủ công không hết hạn sau 30 ngày. Kho này giữ tối đa 200 chat có dấu được chỉnh sửa gần nhất. Tránh dùng thông tin nhạy cảm làm tên dấu.
- Có thể xóa hai khóa trên trong mục lưu trữ của script nếu tiện ích hỗ trợ. Tắt script chỉ ngừng chạy, không xóa dữ liệu đã lưu.
- Khi chọn **Mở chat**, script chỉ ghi ID chat đích vào `sessionStorage` của tab để bỏ qua khôi phục tự động cho lần mở này. Script xóa ID đó khi tới đúng chat. Tên dấu và tọa độ ở lại trong kho của tiện ích.
- Vị trí được ghi sau 500 ms không cuộn hoặc sớm hơn khi rời chat, ẩn tab hay tải lại. Riêng khi tự khôi phục vị trí đọc mà không chọn dấu, script kiểm tra lại khoảng 1,5 giây để xử lý khi Gemini tự kéo xuống đáy. Nếu thiếu lịch sử, script thử cuộn lên đầu tối đa khoảng 5,5 giây. Khi kích thước vùng đọc thay đổi hoặc không tải được đủ nội dung, script dùng tỷ lệ.
- Tọa độ có thể lệch khi Gemini thay đổi bố cục, chỉ dựng một phần lịch sử, tải ảnh chậm hoặc sửa nội dung phía trên. Script không tìm lại đoạn văn theo từ khóa. Cấu trúc DOM của Gemini có thể thay đổi. Khi cần cập nhật bộ chọn, kiểm tra các hằng LIST, MESSAGE và COMPOSER.
- Bản thử trên trang cài đặt dùng hai bài đọc mẫu và bộ nhớ cục bộ riêng. Dữ liệu thử không chuyển qua Gemini.
