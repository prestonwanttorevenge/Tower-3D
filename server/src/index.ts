import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  DeviceRecord,
  EventConfig,
  RunRecord,
  RunTelemetry,
  buildLeaderboard,
  generateClaimCode,
  getAltitudeAtFloor,
  getBestLandmarkId,
  isDevicePrizeEligible,
  toPublicConfig,
  validateRunTelemetry,
} from './rules.js';
import { BoothStore, FileStore, FirestoreStore, MemoryStore } from './store.js';

function loadLocalEnvFile(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env'),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    try {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
      break;
    } catch {
      // ignore malformed env file
    }
  }
}

loadLocalEnvFile();

function safeStringEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const ADMIN_TOKEN_TTL_SEC = 28800;

function signAdminToken(secret: string, ttlSec = ADMIN_TOKEN_TTL_SEC): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', iat, exp: iat + ttlSec })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

function verifyAdminToken(token: string, secret: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [header, payload, sig] = parts;
  if (!header || !payload || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  if (!safeStringEquals(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return (
      parsed.role === 'admin' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

export interface ServerOptions {
  store?: BoothStore;
  adminPin?: string;
  adminTokenSecret?: string;
  corsOrigin?: string;
  staticDir?: string;
}

export function createApp(options: ServerOptions = {}) {
  const adminPin = (options.adminPin ?? process.env.ADMIN_PIN ?? '').trim();
  const tokenSecret =
    (options.adminTokenSecret ?? process.env.ADMIN_TOKEN_SECRET ?? '').trim() ||
    (adminPin
      ? crypto.createHash('sha256').update(`tower3d-admin-token:${adminPin}`).digest('hex')
      : '');
  const corsOrigin = options.corsOrigin ?? process.env.CORS_ORIGIN ?? '*';
  const dataFile = (process.env.DATA_FILE ?? '').trim();
  const store: BoothStore =
    options.store ??
    (process.env.USE_FIRESTORE === 'true'
      ? new FirestoreStore(process.env.GCP_PROJECT_ID)
      : dataFile
        ? new FileStore(dataFile)
        : new MemoryStore());

  const app = express();
  app.use(cors({ origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((s) => s.trim()) }));
  app.use(express.json({ limit: '64kb' }));

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    if (!adminPin || !tokenSecret) {
      res.status(503).json({
        error: 'ADMIN_PIN is not configured on server',
        code: 'ADMIN_PIN_NOT_CONFIGURED',
      });
      return;
    }
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1].trim() : '';
    if (!token || !verifyAdminToken(token, tokenSecret)) {
      res.status(401).json({ error: 'Unauthorized or expired admin token', code: 'UNAUTHORIZED' });
      return;
    }
    next();
  };

  app.get('/health', (_req, res) => {
    const storage =
      store instanceof FirestoreStore ? 'firestore' : store instanceof FileStore ? 'file' : 'memory';
    res.json({ ok: true, storage });
  });

  app.get('/api/session', async (req, res) => {
    try {
      const deviceId = String(req.query.deviceId || '').trim();
      const [config, device] = await Promise.all([
        store.getConfig(),
        deviceId ? store.getDevice(deviceId) : Promise.resolve(null),
      ]);
      res.json({ config: toPublicConfig(config), device });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message, code: 'SESSION_ERROR' });
    }
  });

  app.post('/api/runs/start', async (req, res) => {
    try {
      const { deviceId, fpHash, nickname } = req.body as {
        deviceId?: string;
        fpHash?: string;
        nickname?: string;
      };

      const config = await store.getConfig();
      if (config.status !== 'OPEN') {
        res.status(423).json({ error: 'Game is currently locked', code: 'GAME_LOCKED' });
        return;
      }

      const cleanId = String(deviceId || '').trim().slice(0, 80);
      const cleanFp = String(fpHash || '').trim().slice(0, 64);
      const cleanName = String(nickname || '').trim().slice(0, 28);

      if (!cleanId || !cleanName) {
        res.status(400).json({ error: 'deviceId and nickname are required', code: 'NICKNAME_REQUIRED' });
        return;
      }

      const now = Date.now();
      const fpMatches = cleanFp ? await store.findDevicesByFpHash(cleanFp) : [];
      const hasDuplicateFp = fpMatches.some((d) => d.deviceId !== cleanId);

      let device = await store.getDevice(cleanId);
      if (!device) {
        const all = await store.listDevices();
        const usedCodes = new Set(all.map((d) => d.claimCode));
        let claimCode = generateClaimCode();
        for (let i = 0; i < 20 && usedCodes.has(claimCode); i++) {
          claimCode = generateClaimCode();
        }
        device = {
          deviceId: cleanId,
          fpHash: cleanFp,
          nickname: cleanName,
          claimCode,
          runsPlayed: 1,
          bestScore: 0,
          bestFloor: 0,
          bestAltitudeMeters: 0,
          bestLandmarkId: null,
          claimed: false,
          claimedAt: null,
          duplicateFp: hasDuplicateFp,
          flagged: false,
          flagReason: null,
          createdAt: now,
          updatedAt: now,
        };
      } else {
        device.nickname = cleanName;
        if (cleanFp) device.fpHash = cleanFp;
        device.runsPlayed = (device.runsPlayed ?? 0) + 1;
        device.duplicateFp = device.duplicateFp || hasDuplicateFp;
        device.updatedAt = now;
      }

      const runId = `run_${crypto.randomUUID()}`;
      const run: RunRecord = {
        runId,
        deviceId: cleanId,
        fpHash: cleanFp,
        nickname: cleanName,
        startedAt: now,
        finishedAt: null,
        telemetry: null,
        valid: true,
        flagReason: null,
      };

      await Promise.all([store.saveDevice(device), store.createRun(run)]);

      res.json({
        runId,
        device,
        config: toPublicConfig(config),
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message, code: 'START_RUN_ERROR' });
    }
  });

  app.post('/api/runs/finish', async (req, res) => {
    try {
      const { runId, deviceId, telemetry } = req.body as {
        runId?: string;
        deviceId?: string;
        telemetry?: RunTelemetry;
      };

      if (!runId || !deviceId || !telemetry) {
        res.status(400).json({ error: 'Missing runId, deviceId, or telemetry', code: 'BAD_REQUEST' });
        return;
      }

      const [run, device, config] = await Promise.all([
        store.getRun(runId),
        store.getDevice(deviceId),
        store.getConfig(),
      ]);

      if (!run || !device || run.deviceId !== deviceId) {
        res.status(404).json({ error: 'Run not found', code: 'RUN_NOT_FOUND' });
        return;
      }

      if (run.finishedAt !== null) {
        res.json({
          valid: run.valid,
          flagReason: run.flagReason,
          device,
          config: toPublicConfig(config),
        });
        return;
      }

      const now = Date.now();
      const serverDurationMs = now - run.startedAt;
      const validation = validateRunTelemetry(telemetry, serverDurationMs);

      run.finishedAt = now;
      run.telemetry = telemetry;
      run.valid = validation.valid;
      run.flagReason = validation.flagReason;

      if (!validation.valid) {
        device.flagged = true;
        device.flagReason = validation.flagReason;
      } else if (
        telemetry.score > device.bestScore ||
        (telemetry.score === device.bestScore && telemetry.floor > device.bestFloor)
      ) {
        device.bestScore = telemetry.score;
        device.bestFloor = telemetry.floor;
        device.bestAltitudeMeters = getAltitudeAtFloor(telemetry.floor);
        device.bestLandmarkId = getBestLandmarkId(telemetry.floor);
      }

      device.updatedAt = now;
      await Promise.all([store.saveRun(run), store.saveDevice(device)]);

      res.json({
        valid: validation.valid,
        flagReason: validation.flagReason,
        device,
        config: toPublicConfig(config),
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message, code: 'FINISH_RUN_ERROR' });
    }
  });

  app.get('/api/leaderboard', async (req, res) => {
    try {
      const deviceId = String(req.query.deviceId || '').trim() || undefined;
      const devices = await store.listDevices();
      res.json(buildLeaderboard(devices, deviceId, 10));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message, code: 'LEADERBOARD_ERROR' });
    }
  });

  app.post('/api/admin/login', (req, res) => {
    if (!adminPin || !tokenSecret) {
      res.status(503).json({
        error: 'ADMIN_PIN is not configured on server',
        code: 'ADMIN_PIN_NOT_CONFIGURED',
      });
      return;
    }
    const pin = String(
      (req.body as { pin?: string } | undefined)?.pin ?? req.headers['x-admin-pin'] ?? ''
    );
    if (!safeStringEquals(pin, adminPin)) {
      res.status(401).json({ error: 'Invalid admin PIN', code: 'UNAUTHORIZED' });
      return;
    }
    const token = signAdminToken(tokenSecret);
    res.json({ ok: true, token, expiresIn: ADMIN_TOKEN_TTL_SEC });
  });

  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const [config, devices, runsCount] = await Promise.all([
        store.getConfig(),
        store.listDevices(),
        store.countRuns(),
      ]);
      res.json({
        config,
        devices,
        runsCount,
        stats: {
          totalDevices: devices.length,
          eligibleUnclaimedCount: devices.filter(
            (d) => isDevicePrizeEligible(d, config) && !d.claimed
          ).length,
          claimedCount: devices.filter((d) => d.claimed).length,
          duplicateFpCount: devices.filter((d) => d.duplicateFp).length,
          flaggedCount: devices.filter((d) => d.flagged).length,
        },
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message, code: 'ADMIN_OVERVIEW_ERROR' });
    }
  });

  app.patch('/api/admin/config', requireAdmin, async (req, res) => {
    try {
      const current = await store.getConfig();
      const body = req.body as Partial<EventConfig>;
      const next: EventConfig = toPublicConfig({
        status:
          body.status === 'LOCKED' ? 'LOCKED' : body.status === 'OPEN' ? 'OPEN' : current.status,
        prizeMinScore:
          body.prizeMinScore !== undefined ? body.prizeMinScore : current.prizeMinScore,
      });
      await store.setConfig(next);
      res.json(next);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message, code: 'CONFIG_ERROR' });
    }
  });

  app.post('/api/admin/devices/:deviceId/claim', requireAdmin, async (req, res) => {
    try {
      const device = await store.getDevice(req.params.deviceId);
      if (!device) {
        res.status(404).json({ error: 'Device not found', code: 'NOT_FOUND' });
        return;
      }
      const claimed = Boolean((req.body as { claimed?: boolean })?.claimed ?? true);
      device.claimed = claimed;
      device.claimedAt = claimed ? Date.now() : null;
      device.updatedAt = Date.now();
      await store.saveDevice(device);
      res.json(device);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message, code: 'CLAIM_ERROR' });
    }
  });

  app.post('/api/admin/reset', requireAdmin, async (_req, res) => {
    try {
      await store.resetAll();
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message, code: 'RESET_ERROR' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  const staticDirRaw = (options.staticDir ?? process.env.STATIC_DIR ?? '').trim();
  if (staticDirRaw) {
    const resolvedStaticDir = path.resolve(staticDirRaw);
    const indexHtmlPath = path.join(resolvedStaticDir, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      app.use(
        express.static(resolvedStaticDir, {
          index: false,
          setHeaders: (res, filePath) => {
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (path.basename(filePath) === 'index.html') {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexHtmlPath);
      });
    }
  }

  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8080);
  const app = createApp();
  app.listen(port, () => {
    console.log(`Tower 3D Booth Server listening on port ${port}`);
  });
}
