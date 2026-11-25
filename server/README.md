# Tower 3D — Booth Verification API (Cloud Run + Firestore)

API server kiểm soát giới hạn lượt theo thiết bị (`BOOTH` mode) và chế độ chơi tự do sau 15h (`FREE_PLAY` mode), đồng thời xác thực telemetry ván chơi và cấp mã đổi quà `DF-XXXX`.

## Chạy thử local (không cần tài khoản GCP)

```bash
cd server
npm install
npm run dev
```

Mặc định server chạy ở `http://localhost:8080` dùng `MemoryStore` và `ADMIN_PIN=2026`.
Ở thư mục gốc frontend, đặt `VITE_API_URL=http://localhost:8080` trong `.env.local` để kết nối frontend với server (nếu bỏ trống `VITE_API_URL`, frontend tự chạy bằng Local Demo mode trên `localStorage`).

## Deploy lên Google Cloud Run + Firestore

1. Bật **Firestore (Native mode)** và **Cloud Run** trong Google Cloud Project.
2. Deploy trực tiếp từ thư mục `server/`:

```bash
gcloud run deploy tower-3d-booth-api \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --set-env-vars "USE_FIRESTORE=true,ADMIN_PIN=THAY_PIN_BI_MAT_CUA_BAN,CORS_ORIGIN=https://your-frontend-domain"
```

3. Lấy URL Cloud Run vừa tạo và đặt vào `.env.production` của frontend:

```env
VITE_API_URL=https://tower-3d-booth-api-xxxxx-as.a.run.app
```
