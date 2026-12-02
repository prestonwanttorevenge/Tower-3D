# DevFest — Tower 3D

Ứng dụng web game sự kiện (React + Vite + Three.js) kèm API server (Express + TypeScript), đóng gói trọn bộ Frontend + Backend trong **1 Docker container** duy nhất.

## Deploy bằng Docker Compose (khuyến nghị)

1. Tạo file `.env` từ mẫu và đặt mã PIN quản trị thật (không commit `.env` lên Git):
   ```bash
   cp .env.example .env
   # Sửa ADMIN_PIN=<mã_bí_mật> trong .env
   ```
2. Build và chạy container (dữ liệu điểm/BXH lưu bền trong volume `tower_data` tại `/data/booth-db.json`):
   ```bash
   docker compose up -d --build
   ```

## Hoặc chạy bằng Docker đơn lẻ

```bash
docker build -t devfest-tower3d .
docker run -d \
  --name devfest-tower3d \
  --restart unless-stopped \
  -p 8080:8080 \
  -e ADMIN_PIN="<mã_bí_mật>" \
  -v tower_data:/data \
  devfest-tower3d
```

## Các đường dẫn sau khi chạy

- Game người chơi: `http://<host>:8080/`
- Màn hình quản trị Admin: `http://<host>:8080/admin` (đăng nhập bằng `ADMIN_PIN`)
- Màn hình chiếu Top 10: `http://<host>:8080/leaderboard`
- Health check: `GET http://<host>:8080/health`

## Cập nhật & Sao lưu dữ liệu

- Cập nhật bản mới (giữ nguyên điểm/BXH trong volume):
  ```bash
  git pull && docker compose up -d --build
  ```
- Lưu ý: `DATA_FILE=/data/booth-db.json` phù hợp cho triển khai **1 container/1 instance** (EC2 hoặc App Runner 1 instance). Nếu scale nhiều replica song song, xem schema PostgreSQL/DynamoDB trong [`AWS_BACKEND_HANDOFF.md`](./AWS_BACKEND_HANDOFF.md).
