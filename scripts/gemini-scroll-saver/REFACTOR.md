# Gemini Scroll Position Saver — Refactor notes

## Mục tiêu
Khôi phục vị trí theo nội dung thực tế, không đoán thời gian tải mạng. Giữ bookmark xuyên chat, dữ liệu cũ và UI Shadow DOM.

## Lịch sử thay đổi
| Commit | Nội dung |
|---|---|
| c72c74f | Neo văn bản + offset cho bookmark, hiệu chỉnh layout |
| 72e0aca | Regression test chèn thêm 700px phía trên anchor sau khi tải |
| 4250e3d | Bỏ deadline tải bookmark, loading trong nút nổi, cho phép hủy |
| b0fdfb0 | StorageRepo, DomLocatorStrategy, AppState, DomAndRouteObserver; bỏ polling |
| 9fb267b | Thay timer JavaScript bằng scrollend, animationend và requestAnimationFrame |

## Kiến trúc
- StorageRepo: đọc/ghi GM storage, fallback localStorage khi API không có; giữ cấu trúc dữ liệu cũ.
- DomLocatorStrategy: ưu tiên danh sách tin nhắn, tìm scroll container và anchor văn bản.
- AppState: INIT, SWITCHING_CHAT, RESTORING, IDLE. Chặn tự lưu ngoài IDLE.
- DomAndRouteObserver: history, popstate, navigation, MutationObserver, ResizeObserver.
- UI: loading vô định trong nút bookmark nổi; tick xanh khi xác nhận vị trí; hủy bằng thao tác người dùng.

## Timer
Source tại 9fb267b không chứa setTimeout hoặc setInterval.
- 80ms tìm DOM -> requestAnimationFrame.
- 500ms debounce lưu -> scrollend; fallback lưu trực tiếp trên scroll.
- 850ms/300ms cửa sổ tương tác -> cờ manual.
- 1600ms feedback -> CSS animation + animationend.
- CSS vẫn có thời lượng animation; không dùng để xác định mạng đã tải xong.
- Kiểm tra một số frame liên tiếp vẫn là heuristic, không phải tín hiệu Gemini đã tải toàn bộ chat.

## Kiểm thử và việc còn lại
- [x] CI của c72c74f đã pass.
- [ ] Xác nhận CI các commit mới, đặc biệt regression test layout shift.
- [ ] Test mạng chậm 30–60 giây và lazy-render.
- [ ] Test SPA tái sử dụng cùng message node (previousMarker có thể giữ trạng thái chờ vô hạn).
- [ ] Test scrollend trên Firefox/Chromium và trường hợp thao tác không tạo scroll.
- [ ] Test khóa ghi khi chuyển chat, hủy, gửi tin nhắn, remount DOM.
- [ ] Test anchor trùng nội dung, nội dung bị sửa, anchor không còn tồn tại.
- [ ] Test late layout shift sau tick xanh, tránh báo thành công quá sớm.
- [ ] Test chat ngắn/rỗng và resize.
- [ ] Kiểm tra hiệu năng observer, giải phóng node không còn kết nối.
- [ ] Hoàn thiện phân tách module: UI vẫn dùng changeBookmarks; các adapter chưa độc lập hoàn toàn.
- [ ] Xem xét smooth scrolling và prefers-reduced-motion; hiện dùng instant để hiệu chỉnh chính xác.
- [ ] Kiểm thử trên Gemini thật bằng Violentmonkey/Tampermonkey.
- [ ] Cập nhật CHANGELOG và bump version sau khi kiểm thử.

## Trạng thái
Đã commit các thay đổi vào main. Chưa xác nhận bản cuối vượt qua CI hoặc hoạt động chính xác trên Gemini thật. Không tuyên bố độ chính xác 100%. Version vẫn 1.1.0.
