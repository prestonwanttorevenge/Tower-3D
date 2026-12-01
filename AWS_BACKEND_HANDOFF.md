# DevFest Tower 3D — AWS Backend & Cloud Deploy Handoff

Tài liệu bàn giao kỹ thuật cho team **Backend (AWS)** và **Cloud Deploy (Frontend SPA)**.  
Reference implementation chạy thử được viết sẵn tại [`server/`](./server/) (Express + TypeScript + Memory/Firestore store + integration tests).

---

## 1. Kiến trúc tổng quan & Tần suất tải (Polling)

- **Frontend (SPA)**: React + Vite + Three.js, build tĩnh ra `dist/`. Khi set biến môi trường lúc build `VITE_API_URL=https://api.example.com`, frontend gọi thẳng REST API của AWS. (Nếu bỏ trống `VITE_API_URL`, frontend chạy Local Demo trên `localStorage` để dev/test UI).
- **Cơ chế thời gian thực (HTTP Polling)**:
  - Người chơi đang mở game (`/`) poll `GET /api/session` mỗi **2.5s** (chỉ poll khi tab đang active `!document.hidden`) để đồng bộ trạng thái **`OPEN` / `LOCKED`**, mốc điểm quà **`prizeMinScore`**, và trạng thái duyệt quà **`claimed`**.
  - Modal BXH trong game (`LeaderboardModal`) poll `GET /api/leaderboard` mỗi **3s** khi đang mở.
  - Màn hình chiếu sự kiện (`/leaderboard` hoặc `#leaderboard`) poll `GET /api/leaderboard` mỗi **2.5s**.
  - Trang quản trị (`/admin` hoặc `#admin`) poll `GET /api/admin/overview` mỗi **5s**.
- **Ước tính lưu lượng (300–500 người tham dự)**:
  - ~120–200 req/s cho `GET /api/session` và `GET /api/leaderboard` ở lúc cao điểm.
  - Khuyến nghị cache nhẹ `GET /api/leaderboard` (1–2s in-memory/ElastiCache/CloudFront hoặc bảng projection sẵn) và đặt `config` trong memory cache TTL 1s hoặc DynamoDB consistent read nếu dùng Lambda/ECS.

---

## 2. REST API Contract (Bắt buộc khớp 100%)

Base URL: `${VITE_API_URL}` (không có dấu `/` ở cuối).  
Mọi request/response dùng `Content-Type: application/json`.  
Khi lỗi, trả JSON dạng: `{ "error": "Human readable message", "code": "ERROR_CODE" }`.

### 2.1. Health Check
- `GET /health`
- Response `200`: `{ "ok": true }`

### 2.2. Lấy cấu hình & thông tin thiết bị hiện tại
- `GET /api/session?deviceId=<string>&fpHash=<string>`
- Response `200`:
```json
{
  "config": {
    "status": "OPEN",
    "prizeMinScore": 30
  },
  "device": {
    "deviceId": "8f2a...",
    "fpHash": "a1b2c3d4e5f60708",
    "nickname": "Minh Anh",
    "claimCode": "DF-7K9P",
    "runsPlayed": 4,
    "bestScore": 42,
    "bestFloor": 18,
    "bestAltitudeMeters": 13,
    "bestLandmarkId": "carp_dragon",
    "claimed": false,
    "claimedAt": null,
    "duplicateFp": false,
    "flagged": false,
    "flagReason": null,
    "createdAt": 1796140000000,
    "updatedAt": 1796140120000
  }
}
```
> Nếu `deviceId` chưa từng chơi hoặc không truyền lên, `"device": null`.

### 2.3. Bắt đầu ván chơi mới
- `POST /api/runs/start`
- Request body:
```json
{
  "deviceId": "8f2a...",
  "fpHash": "a1b2c3d4e5f60708",
  "nickname": "Minh Anh"
}
```
- Validate & Rules:
  1. Nếu `config.status !== "OPEN"` → **HTTP `423`** với `{ "error": "Game is currently locked", "code": "GAME_LOCKED" }`.
  2. Trim `nickname` (tối đa 28 ký tự) và `deviceId` (tối đa 80 ký tự). Nếu rỗng → **HTTP `400`** `NICKNAME_REQUIRED`.
  3. Kiểm tra trùng phần cứng: tìm các device khác có cùng `fpHash` (`d.deviceId !== deviceId`). Nếu có → đánh dấu `duplicateFp = true`.
  4. Nếu `deviceId` chưa tồn tại: tạo mới với `claimCode` duy nhất dạng `DF-XXXX` (bảng chữ cái `23456789ABCDEFGHJKMNPQRSTUVWXYZ`, bỏ ký tự dễ nhầm `0,1,I,L,O`), `runsPlayed = 1`.
  5. Nếu `deviceId` đã tồn tại: cập nhật `nickname`, `fpHash`, tăng `runsPlayed += 1`, giữ nguyên `claimCode`, `bestScore`, `claimed`, `flagged`.
  6. Tạo `run` với `startedAt = Date.now()` để server tự đo thời lượng thật khi kết thúc ván.
- Response `200`:
```json
{
  "runId": "run_uuid",
  "device": { "...DeviceRecord..." },
  "config": { "status": "OPEN", "prizeMinScore": 30 }
}
```

### 2.4. Kết thúc ván & lưu điểm (quan trọng: hoạt động cả khi `LOCKED`)
- `POST /api/runs/finish`
- Request body:
```json
{
  "runId": "run_uuid",
  "deviceId": "8f2a...",
  "telemetry": {
    "floor": 18,
    "score": 42,
    "perfectCount": 6,
    "maxCombo": 4,
    "dropsCount": 18,
    "durationMs": 24500,
    "devfestCycles": 0,
    "goldenHits": 1,
    "stormCleared": 0,
    "beatHits": 5
  }
}
```
- Rules:
  1. **KHÔNG** chặn endpoint này khi `config.status === "LOCKED"`, vì khi Admin khóa game giữa chừng (lúc mời speaker lên sân khấu), client của người đang chơi sẽ tự động gọi `/api/runs/finish` để lưu điểm đang có!
  2. Nếu không tìm thấy `run` hoặc `run.deviceId !== deviceId` → **HTTP `404`** `RUN_NOT_FOUND`.
  3. **Idempotent**: nếu `run.finishedAt !== null`, trả ngay `200` với kết quả đã lưu trước đó (tránh double-submit khi mạng lag hoặc vừa game over vừa bị khóa).
  4. Chạy `validateRunTelemetry(telemetry, now - run.startedAt)`.
  5. Nếu `!valid`: đánh dấu `run.valid = false`, `device.flagged = true`, `device.flagReason = validation.flagReason`. Không cập nhật `bestScore`.
  6. Nếu `valid`: cập nhật `bestScore`, `bestFloor`, `bestAltitudeMeters`, `bestLandmarkId` nếu `telemetry.score > device.bestScore || (telemetry.score === device.bestScore && telemetry.floor > device.bestFloor)`. (Kể cả thiết bị đã `claimed = true` vẫn được cập nhật `bestScore` để tiếp tục đua Top 10, nhưng `claimed` vẫn giữ `true` nên không nhận quà lần 2).
- Response `200`:
```json
{
  "valid": true,
  "flagReason": null,
  "device": { "...DeviceRecord..." },
  "config": { "status": "OPEN", "prizeMinScore": 30 }
}
```

### 2.5. Bảng xếp hạng Top 10 thời gian thực
- `GET /api/leaderboard?deviceId=<optional>`
- Logic:
  - Lọc các thiết bị `!d.flagged && d.bestScore > 0`.
  - Sắp xếp giảm dần theo `bestScore`, hòa thì `bestFloor` giảm dần, hòa nữa thì `updatedAt` tăng dần (đạt trước xếp trên).
  - Cắt đúng **Top 10** (`entries.slice(0, 10)`).
  - Nếu có truyền `deviceId`, tìm `myEntry` trong toàn bộ danh sách đã xếp hạng (để người đứng hạng #15 vẫn thấy hạng của mình).
- Response `200`:
```json
{
  "entries": [
    {
      "rank": 1,
      "deviceId": "8f2a...",
      "nickname": "Minh Anh",
      "score": 88,
      "floor": 36,
      "altitudeMeters": 146,
      "landmarkId": "linh_ung",
      "claimed": false,
      "updatedAt": 1796140120000
    }
  ],
  "myEntry": { "...LeaderboardEntry hoặc null..." },
  "totalPlayers": 42
}
```

### 2.6. Admin Endpoints (PIN -> Bearer Token)

Luồng xác thực quản trị:
1. Admin nhập PIN trên Frontend → gọi `POST /api/admin/login` với JSON body `{ "pin": "..." }`.
2. Backend kiểm tra `pin` bằng constant-time comparison (`crypto.timingSafeEqual`) với `process.env.ADMIN_PIN` (lưu trên AWS Secrets Manager / SSM Parameter Store).
   - Nếu server chưa cấu hình `ADMIN_PIN` → **HTTP `503`** `ADMIN_PIN_NOT_CONFIGURED`.
   - Nếu sai/thiếu PIN → **HTTP `401`** `UNAUTHORIZED`.
   - Nếu đúng PIN → **HTTP `200`** trả về token (ví dụ JWT HS256 TTL 8 tiếng):
     ```json
     {
       "ok": true,
       "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
       "expiresIn": 28800
     }
     ```
3. Frontend chỉ lưu `token` vào `sessionStorage` (không lưu PIN gốc) và gửi header `Authorization: Bearer <token>` ở tất cả các API `/api/admin/*` bên dưới. Nếu token hết hạn/không hợp lệ, Backend trả **HTTP `401`** `UNAUTHORIZED` để Frontend tự đẩy về màn hình nhập PIN.

1. `POST /api/admin/login`
   - Body: `{ "pin": "your-secret-pin" }`
   - Response `200`: `{ "ok": true, "token": "<jwt>", "expiresIn": 28800 }`
2. `GET /api/admin/overview` *(Header: `Authorization: Bearer <token>`)* → `200`:
   ```json
   {
     "config": { "status": "OPEN", "prizeMinScore": 30 },
     "devices": [ "...DeviceRecord[] sort by bestScore desc..." ],
     "runsCount": 120,
     "stats": {
       "totalDevices": 45,
       "eligibleUnclaimedCount": 12,
       "claimedCount": 8,
       "duplicateFpCount": 2,
       "flaggedCount": 1
     }
   }
   ```
   > `eligibleUnclaimedCount`: số device thỏa `!d.flagged && config.prizeMinScore > 0 && d.bestScore >= config.prizeMinScore && !d.claimed`.
3. `PATCH /api/admin/config` *(Header: `Authorization: Bearer <token>`)*
   - Body (partial): `{ "status"?: "OPEN" | "LOCKED", "prizeMinScore"?: number }`
   - Clamp `prizeMinScore = Math.max(0, Math.floor(Number(...)))` (`0` = tắt tính năng nhận quà).
   - Response `200`: `{ "status": "LOCKED", "prizeMinScore": 30 }`
4. `POST /api/admin/devices/:deviceId/claim` *(Header: `Authorization: Bearer <token>`)*
   - Body: `{ "claimed": true | false }`
   - Cập nhật `claimed`, `claimedAt = claimed ? Date.now() : null`, `updatedAt`.
   - Response `200`: `{ "...DeviceRecord..." }` (hoặc `404 NOT_FOUND`).
5. `POST /api/admin/reset` *(Header: `Authorization: Bearer <token>`)*
   - Xóa toàn bộ `devices` và `runs` (giữ nguyên `config`).
   - Response `200`: `{ "ok": true }`.

---

## 3. Logic Anti-cheat & Tính địa danh (Server-side)

Tham chiếu chi tiết trong [`server/src/rules.ts`](./server/src/rules.ts):

- **Telemetry Validation (`validateRunTelemetry`)**:
  - Mọi số (`floor`, `score`, `perfectCount`, `dropsCount`) phải hữu hạn và `>= 0`. (Lưu ý: `floor = 0, score = 0, dropsCount = 0` phải được tính **HỢP LỆ** để hỗ trợ trường hợp Admin khóa game khi người chơi chưa kịp thả khối nào).
  - `floor <= 300` (vượt → `FLOOR_LIMIT_EXCEEDED`).
  - `perfectCount <= floor && dropsCount === floor` (sai → `DROP_COUNT_MISMATCH`).
  - `serverDurationMs = finishedAt - startedAt`: nếu `floor >= 4 && serverDurationMs < floor * 220` → `IMPOSSIBLE_SPEED`.
  - `score <= floor * 15 + 35` (vượt → `IMPOSSIBLE_SCORE`).
- **Tính độ cao & Landmark trên server** (không tin dữ liệu client gửi lên):
  - Mốc tầng (`LANDMARK_THRESHOLDS`):
    - `han_bridge`: tầng `8` (`4m`)
    - `carp_dragon`: tầng `16` (`10m`)
    - `dragon_bridge`: tầng `24` (`24m`)
    - `linh_ung`: tầng `34` (`140m`)
    - `admin_center`: tầng `44` (`170m`)
    - `ban_co_peak`: tầng `56` (`696m`)
    - `golden_bridge`: tầng `70` (`1414m`)
  - Nội suy tuyến tính giữa 2 mốc gần nhất (`getAltitudeAtFloor`), trên tầng 70 cộng `20m/tầng`.
- **Xác định thiết bị minh bạch**:
  - Client tạo `deviceId` (UUID lưu đồng thời ở `localStorage`, `IndexedDB`, `Cookie`) và `fpHash` (SHA-256 phần cứng màn hình + timezone + hardwareConcurrency + WebGL renderer).
  - Nếu người chơi xóa cookie/tab ẩn danh để chơi lại bằng cùng máy: `deviceId` mới sẽ trùng `fpHash` → server bật `duplicateFp = true` để Admin nhận biết trong tab **Nghi vấn** trước khi bấm duyệt phát quà.

---

## 4. Gợi ý Schema Database trên AWS

### Phương án A: Amazon DynamoDB (Serverless / Lambda + API Gateway)
1. **Bảng `tower3d_config`**
   - PK: `configId` (String, cố định `"current"`)
   - Attributes: `status` (`"OPEN" | "LOCKED"`), `prizeMinScore` (Number), `updatedAt` (Number)
2. **Bảng `tower3d_devices`**
   - PK: `deviceId` (String)
   - Attributes: `fpHash`, `nickname`, `claimCode`, `runsPlayed`, `bestScore`, `bestFloor`, `bestAltitudeMeters`, `bestLandmarkId`, `claimed`, `claimedAt`, `duplicateFp`, `flagged`, `flagReason`, `createdAt`, `updatedAt`
   - **GSI `fpHash-index`**: PK `fpHash` (dùng cho `findDevicesByFpHash`)
   - **GSI `leaderboard-index`**: PK `lbPartition` (giá trị cố định `"ALL"` chỉ gán khi `!flagged && bestScore > 0`), SK `bestScore` (Number) — hoặc Scan nhẹ nếu tổng người chơi < 2.000 rồi sort theo `(bestScore DESC, bestFloor DESC, updatedAt ASC)` trên backend để giữ nguyên tie-breaker.
3. **Bảng `tower3d_runs`**
   - PK: `runId` (String)
   - Attributes: `deviceId`, `fpHash`, `nickname`, `startedAt`, `finishedAt`, `telemetry` (Map), `valid`, `flagReason`
   - Có thể bật TTL `expiresAt` = 7 ngày sau sự kiện.

### Phương án B: PostgreSQL (Amazon RDS / Aurora)
```sql
CREATE TABLE event_config (
  id TEXT PRIMARY KEY DEFAULT 'current',
  status TEXT NOT NULL CHECK (status IN ('OPEN', 'LOCKED')) DEFAULT 'OPEN',
  prize_min_score INTEGER NOT NULL DEFAULT 30 CHECK (prize_min_score >= 0),
  updated_at BIGINT NOT NULL
);

CREATE TABLE devices (
  device_id VARCHAR(80) PRIMARY KEY,
  fp_hash VARCHAR(64) NOT NULL DEFAULT '',
  nickname VARCHAR(28) NOT NULL,
  claim_code VARCHAR(12) NOT NULL UNIQUE,
  runs_played INTEGER NOT NULL DEFAULT 0,
  best_score INTEGER NOT NULL DEFAULT 0,
  best_floor INTEGER NOT NULL DEFAULT 0,
  best_altitude_meters INTEGER NOT NULL DEFAULT 0,
  best_landmark_id VARCHAR(40),
  claimed BOOLEAN NOT NULL DEFAULT FALSE,
  claimed_at BIGINT,
  duplicate_fp BOOLEAN NOT NULL DEFAULT FALSE,
  flagged BOOLEAN NOT NULL DEFAULT FALSE,
  flag_reason VARCHAR(64),
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX idx_devices_fp_hash ON devices (fp_hash) WHERE fp_hash <> '';
CREATE INDEX idx_devices_leaderboard ON devices (best_score DESC, best_floor DESC, updated_at ASC)
  WHERE flagged = FALSE AND best_score > 0;

CREATE TABLE runs (
  run_id VARCHAR(80) PRIMARY KEY,
  device_id VARCHAR(80) NOT NULL REFERENCES devices(device_id) ON DELETE CASCADE,
  fp_hash VARCHAR(64) NOT NULL DEFAULT '',
  nickname VARCHAR(28) NOT NULL,
  started_at BIGINT NOT NULL,
  finished_at BIGINT,
  telemetry JSONB,
  valid BOOLEAN NOT NULL DEFAULT TRUE,
  flag_reason VARCHAR(64)
);
```

---

## 5. Bảo mật & Biến môi trường

- **Tuyệt đối không hardcode `ADMIN_PIN` trong code hay frontend bundle.**
  - Trên AWS Backend: lưu `ADMIN_PIN` trong **AWS Secrets Manager** hoặc **SSM Parameter Store (SecureString)**, truyền vào env `ADMIN_PIN` của Lambda/ECS.
  - Trên Frontend: **không** đặt `VITE_LOCAL_ADMIN_PIN` trong môi trường production build. Chỉ dùng `.env.development.local` khi dev local demo.
- **CORS**: đặt `CORS_ORIGIN` đúng domain Cloud của Frontend (ví dụ `https://tower.devfestdanang.vn`), cho phép header `Content-Type` và `Authorization`, methods `GET, POST, PATCH, OPTIONS`.
- **Rate Limiting**: trên AWS API Gateway, đặt throttle ví dụ `rateLimit = 500`, `burstLimit = 1000` (hoặc WAF rule) cho IP booth Wi-Fi sự kiện dùng chung NAT (lưu ý: 300 người cùng dùng 1 Wi-Fi hội trường sẽ có chung Public IP — **không** chặn quá gắt theo IP!).

---

## 6. Hướng dẫn Deploy Frontend lên Cloud (S3+CloudFront / Amplify / Vercel / Cloudflare Pages)

1. **Build command**:
   ```bash
   npm ci
   npm run build
   ```
   Output directory: `dist`
2. **Environment variables khi build Frontend**:
   - `VITE_API_URL=https://<aws-api-domain>` (không có `/` cuối).
   - Không khai báo `VITE_LOCAL_ADMIN_PIN`.
3. **SPA Routing Fallback (quan trọng cho `/admin` và `/leaderboard`)**:
   - Frontend dùng path `/`, `/admin`, `/leaderboard` (và hỗ trợ cả `#admin`, `#leaderboard`).
   - Cấu hình CloudFront Custom Error Responses (`403` & `404` → `/index.html` trả HTTP `200`), hoặc Vercel/Cloudflare/Amplify rewrite rule `/* -> /index.html (200)` để F5 tại `/admin` hoặc `/leaderboard` không bị 404.
   - Đảm bảo thư mục `dist/models/*.glb` và assets ảnh được phục vụ bình thường với `Cache-Control: public, max-age=31536000, immutable` cho `/assets/*`, còn `index.html` nên để `no-cache` để cập nhật bản build mới ngay lập tức.

---

## 7. Checklist kiểm thử nhanh (Smoke Test sau khi deploy AWS)

```bash
export API="https://your-aws-api.example.com"
export PIN="your-secret-pin"

# 1. Health & Session
curl -s "$API/health"
curl -s "$API/api/session?deviceId=smoke-1&fpHash=fp-1"

# 2. Admin login -> lấy Bearer token, rồi set prize threshold = 20, status = OPEN
TOKEN=$(curl -s -X POST "$API/api/admin/login" \
  -H "Content-Type: application/json" \
  -d "{\"pin\":\"$PIN\"}" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).token))")

curl -s -X PATCH "$API/api/admin/config" \
  -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d '{"status":"OPEN","prizeMinScore":20}'

# 3. Start & Finish run
RUN_ID=$(curl -s -X POST "$API/api/runs/start" \
  -H "Content-Type: application/json" \
  -d '{"deviceId":"smoke-1","fpHash":"fp-1","nickname":"SmokeTest"}' | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).runId))")

curl -s -X POST "$API/api/runs/finish" \
  -H "Content-Type: application/json" \
  -d "{\"runId\":\"$RUN_ID\",\"deviceId\":\"smoke-1\",\"telemetry\":{\"floor\":5,\"score\":25,\"perfectCount\":2,\"maxCombo\":2,\"dropsCount\":5,\"durationMs\":4000,\"devfestCycles\":0,\"goldenHits\":0,\"stormCleared\":0,\"beatHits\":1}}"

# 4. Leaderboard Top 10
curl -s "$API/api/leaderboard?deviceId=smoke-1"

# 5. Lock game -> start must return 423 GAME_LOCKED
curl -s -X PATCH "$API/api/admin/config" \
  -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d '{"status":"LOCKED"}'
curl -i -s -X POST "$API/api/runs/start" \
  -H "Content-Type: application/json" \
  -d '{"deviceId":"smoke-2","fpHash":"fp-2","nickname":"Blocked"}'

# 6. Reset test data & re-open
curl -s -X POST "$API/api/admin/reset" -H "Authorization: Bearer $TOKEN"
curl -s -X PATCH "$API/api/admin/config" \
  -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d '{"status":"OPEN","prizeMinScore":30}'
```
