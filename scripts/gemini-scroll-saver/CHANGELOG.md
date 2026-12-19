# Lịch sử thay đổi

## 1.2.0

- Mở rộng phạm vi chạy sang HTTP và HTTPS. Ngoài chat Gemini, nút chỉ hiện khi tìm được vùng đọc cuộn dọc. Chỉ lưu dấu web khi người dùng bấm **Lưu**.
- Phân biệt **Chat này / Trang này** với **Chat khác / Trang khác**. Dấu ở URL khác chỉ mở liên kết. Chọn lại dấu tại URL đích để cuộn tới vị trí.
- Hiển thị trạng thái của từng dấu khi nội dung thay đổi. Các dấu Gemini cũ tiếp tục dùng được. Dữ liệu của web thường được lưu riêng.

## 1.1.7

- Chọn **Mở chat** ở dấu của chat khác chỉ mở URL. Script bỏ qua cả vị trí đọc tự lưu trong lần mở đó, kể cả khi Gemini dựng lại khung chat.
- Chọn dấu trong chat đích để cuộn tới đoạn đã lưu. Nếu chưa có vùng cuộn, script hiện hướng dẫn và không hẹn cuộn sau. Mở chat bình thường hoặc tải lại vẫn khôi phục vị trí đọc.

## 1.1.6

- Tự cuộn lên theo từng đợt để tìm dấu trong lịch sử dài. Theo dõi sự kiện cuộn, chỉ báo tải ở đầu danh sách và tin nhắn mới được chèn, kể cả khi khung chat giữ nguyên chiều cao.
- Nếu hết lịch sử mà chưa thấy vị trí hoặc người đọc cuộn tay khi dấu còn ở vị trí ước tính, hủy yêu cầu và hướng dẫn tự cuộn. Tin nhắn tải muộn không kéo người đọc trở lại sau khi hủy.

## 1.1.5

- Sửa lỗi kẹt ở đầu chat với nút ba chấm khi lịch sử ngắn hơn lúc lưu hoặc đoạn văn đã thay đổi. Sau khi đã cuộn lên đầu, script dùng tọa độ còn tới được hoặc tỷ lệ cuộn.
- Hiện ≈ khi vị trí chỉ là ước tính. Script không ghi đè vị trí đọc bằng ước tính và tự căn lại nếu đoạn gốc xuất hiện sau đó. Cuộn tay để ngắt.

## 1.1.4

- Khi mở dấu từ chat khác, tiếp tục tải lịch sử nếu Gemini kéo về đáy trong lúc tìm. Dấu cũ không còn báo thành công theo tỷ lệ của phần lịch sử chưa tải đủ ở cùng chiều rộng.
- Giữ yêu cầu nhảy dấu qua trang chuyển tiếp và chỉ lấy ra khi tới đúng chat.

## 1.1.3

- Từ bản 1.1.0, sửa lỗi nhảy dấu giữa các chat khi Gemini tải thêm lịch sử hoặc thay đổi bố cục. Dấu mới lưu mã băm và độ lệch của đoạn đang đọc. Dấu cũ tiếp tục dùng tọa độ hoặc tỷ lệ.
- Khi mở dấu, theo dõi thay đổi nội dung, kích thước và cuộn. Bấm nút ba chấm hoặc cuộn tay để dừng tìm.

## 1.1.0

- Mở bảng dấu trang ở chế độ **Tất cả**. Chọn **Chat này** để chỉ thấy dấu của cuộc trò chuyện hiện tại.
- Chọn dấu ở chat khác để mở lại đúng cuộc trò chuyện trong cùng tab. Dấu cũ vẫn dùng được.
- Nút dấu trang hiện dấu ✓ xanh khi lưu thành công hoặc khi đã cuộn đến vị trí đích. Khi chờ tải, nút hiện ba chấm. Nếu không thể cuộn đến đích, nút hiện dấu chấm than.
- Khôi phục nút nếu giao diện Gemini dựng lại trang và gỡ nút trong lúc chuyển chat.

## 1.0.1

- Thêm `@updateURL` và `@downloadURL` trỏ tới tệp GitHub Raw của Gemini Scroll Saver trên nhánh `main`.
- Giữ nguyên mã xử lý cuộn, dấu trang và quyền truy cập của 1.0.0.

## 1.0.0

- Ghi vị trí theo ID cuộc trò chuyện và khôi phục sau khi tải lại hoặc đổi chat.
- Chờ dữ liệu tải chậm, dùng tỷ lệ khi đổi kích thước và nhường điều khiển khi người dùng cuộn.
- Giữ tối đa 200 vị trí tự động trong 30 ngày. Khi gửi tin mới, chỉ xóa vị trí tự động của chat hiện tại.
- Hỗ trợ tối đa 20 dấu thủ công mỗi chat và hai chủ đề mẫu để thử trước khi cài.
