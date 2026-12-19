# Gemini Scroll Position Saver

Userscript dành cho Violentmonkey và Tampermonkey. Lưu dấu tại vị trí đọc trên các trang HTTP/HTTPS có thể cuộn. Riêng chat Gemini vẫn tự lưu và khôi phục vị trí đọc.

## Cài đặt

1. Cài [Violentmonkey](https://violentmonkey.github.io/get-it/) hoặc [Tampermonkey](https://www.tampermonkey.net/). Chỉ bật một bản script trong một tiện ích.
2. [Cài hoặc cập nhật từ GitHub](https://raw.githubusercontent.com/ph433/userscripts/main/scripts/gemini-scroll-saver/gemini-scroll-saver.user.js). Kiểm tra tên và quyền rồi xác nhận trong tiện ích. Nếu trình duyệt chỉ hiện văn bản, hãy sao chép toàn bộ mã vào trình biên tập của tiện ích và lưu.
3. Tải lại tab Gemini. Nếu trình duyệt yêu cầu, vào trang quản lý tiện ích, chọn tiện ích vừa cài, bật quyền chạy userscript và cho phép truy cập các trang bạn muốn dùng. Bản 1.2.0 khai báo `http://*/*` và `https://*/*`. Giữ tên và namespace cũ khi nâng cấp để dùng lại dấu Gemini.

## Cập nhật

Từ bản 1.0.1, tiện ích kiểm tra phiên bản và tải mã từ cùng một tệp trên nhánh `main`. Bật kiểm tra cập nhật trong trình quản lý userscript để nhận phiên bản mới theo lịch của tiện ích. Nếu đang dùng 1.0.0, hãy thử kiểm tra cập nhật thủ công. Nếu tiện ích chưa nhận bản mới, mở liên kết cài đặt ở trên và cập nhật bản hiện tại. Không cần gỡ bản cũ. Sao lưu các chỉnh sửa mã cá nhân trước khi cập nhật.

## Đọc và mở dấu

Bấm nút ở cạnh phải để mở danh sách. Chọn **Tất cả** hoặc lọc **Chat này / Trang này**.

- **Nhóm xanh lá** là URL đang xem. Chọn một dấu **Sẵn sàng** để cuộn tới đoạn đã lưu. Con số % là vị trí khi lưu dấu, không phải phần trăm tải trang.
- **Nhóm xanh dương** là URL khác. **Mở chat** và **Mở trang** chỉ chuyển tới liên kết trong cùng tab. Ở trang đích, mở lại danh sách và chọn dấu muốn đọc. Gemini cũng bỏ qua việc tự khôi phục trong lần mở đó.
- Dấu mới phân biệt toàn bộ URL, kể cả tham số sau `?` và phần sau `#`. Trình duyệt có thể tự cuộn đến một mục mà URL trỏ tới. Dấu Gemini đời cũ được đối chiếu theo đường dẫn chat và tài khoản đã lưu.

| Trạng thái | Hành động |
| --- | --- |
| Sẵn sàng | Nội dung và vùng cuộn cho phép nhảy tới vị trí. |
| Đang tải | Chờ trang dựng nội dung. Trạng thái tự cập nhật khi danh sách đang mở. |
| Chưa thấy đoạn / Chưa tải đủ | Trên web thường, cuộn để tải thêm rồi chọn dấu. Trong Gemini, bấm dấu để script thử tải lịch sử. |
| Chưa cuộn được | Chọn lại khi chat đã có thanh cuộn. |

Trong Gemini, nút ba chấm và thanh động báo đang tìm. Bấm nút hoặc cuộn tay để dừng. Dấu ✓ báo đã lưu hoặc đã tới vị trí. Dấu ≈ báo vị trí tạm tính, không ghi đè vị trí đọc cũ. Khi Gemini báo hết lịch sử hoặc bạn cuộn tay tại vị trí tạm tính, script dừng và hiện hướng dẫn.

## Trang web thông thường

Cuộn đến đoạn cần đọc, mở nút dấu trang, nhập tên nếu muốn và chọn **Lưu**. Script ưu tiên thanh cuộn cả trang, rồi tìm khung đọc chính. Trang ngắn chưa có vùng cuộn không hiện nút. Nếu trang dài thêm, nút sẽ hiện khi script nhận ra khung cuộn.

Không tự lưu lịch sử đọc ngoài chat Gemini. Script không chạy trong iframe. Trang có nhiều khung cuộn, nội dung ảo hóa, Shadow DOM đóng, trình đọc PDF riêng hoặc trang bị trình duyệt chặn userscript có thể không hoạt động như mong muốn.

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
- Có thể xóa hai khóa Gemini trên trong mục lưu trữ của script nếu tiện ích hỗ trợ. Tắt script chỉ ngừng chạy, không xóa dữ liệu đã lưu.
- `scroll_page_bookmarks` lưu tối đa 200 URL web gần nhất, mỗi URL tối đa 20 dấu. Dấu mới lưu URL đầy đủ, tiêu đề trang, tên dấu, tọa độ và mã băm của đoạn nếu có. Tránh lưu liên kết chứa mã đăng nhập hay thông tin nhạy cảm. Dấu dùng chung trong cùng hồ sơ và trình quản lý userscript.
- Khi chọn **Mở chat**, script tạm ghi ID chat đích vào `sessionStorage` khi đang ở Gemini hoặc khóa `gemini_scroll_from_web` trong kho tiện ích khi đi từ website khác. ID được lấy ra khi đến đúng chat. Dấu mở từ website khác có thể bị tab khác cùng mở chat đó nhận trước.
- Vị trí được ghi sau 500 ms không cuộn hoặc sớm hơn khi rời chat, ẩn tab hay tải lại. Riêng khi tự khôi phục vị trí đọc mà không chọn dấu, script kiểm tra lại khoảng 1,5 giây để xử lý khi Gemini tự kéo xuống đáy. Nếu thiếu lịch sử, script thử cuộn lên đầu tối đa khoảng 5,5 giây. Khi kích thước vùng đọc thay đổi hoặc không tải được đủ nội dung, script dùng tỷ lệ.
- Tọa độ có thể lệch khi Gemini thay đổi bố cục, chỉ dựng một phần lịch sử, tải ảnh chậm hoặc sửa nội dung phía trên. Script không tìm lại đoạn văn theo từ khóa. Cấu trúc DOM của Gemini có thể thay đổi. Khi cần cập nhật bộ chọn, kiểm tra các hằng LIST, MESSAGE và COMPOSER.
- Bản thử trên trang cài đặt dùng hai bài đọc mẫu và bộ nhớ cục bộ riêng. Dữ liệu thử không chuyển qua Gemini.
