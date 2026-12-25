# Hòa Ma Toán CRM

[Website](https://thick-gold.vercel.app) · [API](https://thick-mohinhhoa.vercel.app/api/v1) · [Kiểm tra TiDB](https://thick-gold.vercel.app/api/v1/ready)

| Thư mục | Vai trò |
| --- | --- |
| frontend | React và Vite, dự án Vercel `thick` |
| backend | Express, các API và kiểm thử, dự án Vercel `thick-mohinhhoa` |
| html/index.html | Chọn mở website dùng API hoặc chạy bản mẫu ngoại tuyến. Bản mẫu lưu riêng trong trình duyệt, không dùng để nhập dữ liệu thật hoặc thanh toán. |

## Chạy tại máy cá nhân

Dùng Node.js 24 hoặc 26. Sao chép `backend/.env.example` thành `backend/.env` và điền cấu hình riêng. Với database trống, chạy `backend/database/database_production.sql` trước. Không nhập lại seed trên database đang dùng.

```sh
cd backend
npm ci
npm run db:setup
npm test
npm start
```

Trong cửa sổ terminal khác, chạy `cd frontend`, `npm ci`, rồi `npm run dev`. Mở địa chỉ Vite hiển thị. Frontend và backend dùng chung các quy tắc nghiệp vụ trong `backend/src/crm/domain.mjs`. Giữ cả hai thư mục khi build.

## Vận hành

- Vercel dùng Root Directory `frontend` với Vite và bật quyền đọc mã nguồn ngoài thư mục gốc để lấy module dùng chung. Root Directory của Express là `backend`.
- Trình duyệt gọi `/api/v1` trên cùng tên miền. Vite chuyển đến cổng 3000 ở máy cá nhân. Vercel chuyển tới `thick-mohinhhoa.vercel.app`. Cookie HttpOnly dùng cho đăng nhập và gia hạn.
- Chỉ cấu hình DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, JWT_SECRET và CORS_ORIGIN ở backend. Dùng TLS với TiDB Cloud. Không commit bí mật.
- `/health` kiểm tra tiến trình và `/ready` kiểm tra truy vấn cơ sở dữ liệu. `GET /api/v1/crm` tải dữ liệu theo quyền. `POST /api/v1/crm/actions` xác thực từng thao tác và kiểm tra phiên bản trước khi ghi.
- `npm run db:setup` bổ sung bảng `crm_workspace` trong `hoa_ma_toan_crm` để lưu phiên bản, trường mở rộng và các nghiệp vụ chưa có bảng riêng, như ca trực và đề xuất. Không xóa dữ liệu cũ. Cách tải dữ liệu hiện phù hợp cho bản demo nhỏ.
- Dữ liệu demo cũ được quy về Nguyễn Chí Thanh. Quản trị viên quản lý toàn hệ thống và có thể gán cơ sở cho nhân viên trong Cài đặt. Cần gán cơ sở thật trước khi sử dụng chính thức.
- Tên đăng nhập hoặc email được lấy từ bảng users. Vai trò tutor hiển thị là giáo viên. Học sinh xem dữ liệu qua phụ huynh. Với phụ huynh mới, quản trị viên cần xác minh quan hệ trước khi chọn Cài đặt → Tài khoản & phân quyền → Liên kết học viên.
- Để bật email OTP, đặt RESEND_API_KEY và OTP_FROM (địa chỉ gửi đã xác minh) trong môi trường backend. Nếu chưa cấu hình, hệ thống không gửi mã. Dùng chức năng đặt lại mật khẩu của quản trị viên. Chỉ bật thanh toán QR sau khi quản trị viên xác minh tài khoản nhận tiền trong Cài đặt.
- Dùng `node scripts/smoke.js` trong backend để kiểm thử với dữ liệu thử tạm thời và rollback. Không chạy lại seed. Trước khi dùng dữ liệu cá nhân thật, đổi mật khẩu demo cũ đã xuất hiện trong lịch sử Git và rà soát quyền truy cập.

Các tệp SQL nâng cấp cũ chỉ dùng để tham khảo khi di chuyển từ bản trước. Kiểm tra từng thay đổi trước khi áp dụng.

## Đối soát sau cập nhật

- Chạy `npm run db:setup` trong backend trước khi phát hành. Migration thêm trạng thái đi muộn, mã buổi, liên kết điểm với điểm danh, thời điểm thanh toán và đăng nhập. Giữ riêng điểm cũ chưa xác định được buổi.
- Phiếu gắn với hóa đơn đã chốt bị khóa. Thu học phí yêu cầu học viên đang có lớp. Hóa đơn cũ thiếu thời điểm thu dùng thời điểm ghi nhận sẵn có.
- Sổ điểm dùng mã học viên và mã buổi. Lưu nháp chưa gửi cho phụ huynh. Đi muộn tính là tham dự. Sổ cũ chỉ để tra cứu.
- Báo cáo theo tháng Việt Nam tính từ dữ liệu hiện có và ghi nhận thay đổi trạng thái, cơ sở từ ngày cập nhật. Không thể tái tạo các sự kiện chưa từng lưu. Ban giám đốc đặt chỉ tiêu ghi danh và doanh thu từng cơ sở ở Báo cáo.
