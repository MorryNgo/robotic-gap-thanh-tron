# Mô phỏng 3D Robot ESP32 — Robotics for Good Youth Challenge

Mô phỏng WebGL 3D (Three.js) cho robot sử dụng **ESP32 + Cơ cấu Xẻng 2 bên tự định tâm + Tay đòn 4 khâu song song**, thực hiện nhiệm vụ gắp 3 đĩa gỗ đen **56 mm** từ vùng **Quarantine** thả vào 3 lỗ **60 mm** trên tấm xám **Laboratory**.

## Cách chạy trên máy (Local Web Server)

Do trình duyệt chặn `<script type="module">` khi mở trực tiếp bằng `file://`, hãy chạy một web server tĩnh tại thư mục `D:\robotics-youth-3d-sim`:

```powershell
cd D:\robotics-youth-3d-sim
python -m http.server 8080
```

Sau đó mở trình duyệt tại: `http://localhost:8080`

## Tính năng chính
- **Đúng tỷ lệ sân thi đấu (1 unit = 1 cm):** Đĩa 56 mm, lỗ Laboratory 60 mm khoét thật trên tấm xám, vùng xuất phát 480 × 280 mm, mạng line đen chữ H.
- **Mô hình robot ESP32 chi tiết:** Khung 2 tầng (bật/tắt chế độ xem X-Ray để thấy mạch ESP32, TB6612FNG, MPU6050, thanh dò line 5 mắt TCRT5000, tia ToF VL53L0X), tay đòn 4 khâu song song và cặp bánh răng ăn khớp ngược dẫn động xẻng 2 bên.
- **2 chế độ thi đấu:** Bảng Junior (3 đĩa cố định) và Bảng Senior (3 đĩa ngẫu nhiên).
- **Chạy tự hành & Điều khiển thủ công:** Test từng góc servo, lái xe `W A S D`, nhấn `Space` để gắp/thả.
