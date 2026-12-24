-- Migration 13/12/2026: phiếu thu chờ phụ huynh thanh toán.
-- Trước đây tạo hóa đơn là cộng ngay vào contracts.paid_amount, nên mọi hóa đơn cũ đều đã được tính là đã thu.
-- Đánh dấu chúng 'paid' để bước xác nhận mới không cộng lần nữa. Chạy MỘT LẦN, trước khi dùng bản backend mới. Sao lưu trước khi chạy.
-- Cài mới thì không cần file này.
USE hoa_ma_toan_crm;

UPDATE invoices SET status = 'paid' WHERE status <> 'paid';
