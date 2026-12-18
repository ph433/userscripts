# Lịch sử thay đổi

## 1.1.2

- Giảm tải `MutationObserver` sau khi đã khôi phục xong và giới hạn thời gian chờ `previousMarker` khi SPA tái sử dụng node.

## 1.1.1

- Chuyển các bộ đếm thời gian sang `scrollend`, `animationend` và `requestAnimationFrame`.
- Sửa lỗi không ghi phản hồi khi khôi phục tự động, giữ vị trí khi trang tự cuộn xuống cuối, hỗ trợ fallback theo tỷ lệ khi lịch sử ngắn lại hoặc đổi chiều cao.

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
