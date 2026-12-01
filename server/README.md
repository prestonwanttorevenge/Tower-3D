# Tower 3D — Reference API Server

Reference API server cho DevFest Tower 3D, hỗ trợ:
- Bật/tắt **`OPEN` / `LOCKED`** toàn sự kiện bởi Admin (tự động lưu điểm khi khóa giữa chừng).
- Bảng xếp hạng **Top 10** thời gian thực (`/api/leaderboard`).
- Mốc điểm nhận quà **`prizeMinScore`**, xác thực thiết bị (`deviceId` + `fpHash`), chống gian lận telemetry và mã đổi quà `DF-XXXX` (1 lần/thiết bị).

> Tài liệu bàn giao đầy đủ để team Backend triển khai trên AWS xem tại [`../AWS_BACKEND_HANDOFF.md`](../AWS_BACKEND_HANDOFF.md).

## Cấu hình biến môi trường

Copy `.env.example` thành `.env` (file `.env` đã nằm trong `.gitignore`, không push lên Git):

```env
PORT=8080
ADMIN_PIN=CHANGE_ME
# ADMIN_TOKEN_SECRET=CHANGE_ME_RANDOM_HEX
CORS_ORIGIN=*
USE_FIRESTORE=false
```

## Chạy thử local & chạy test

```bash
cd server
npm install
npm run dev
```

Chạy kiểm tra TypeScript, build và test tích hợp API:

```bash
cd server
npm run lint
npm run build
npm test
```

Ở thư mục gốc frontend, đặt `VITE_API_URL=http://localhost:8080` trong `.env.development.local` để kết nối frontend với server local (nếu bỏ trống `VITE_API_URL`, frontend chạy Local Demo mode trên `localStorage` và đọc PIN từ `VITE_LOCAL_ADMIN_PIN` trong `.env.development.local`).
