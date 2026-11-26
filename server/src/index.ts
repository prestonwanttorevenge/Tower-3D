import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {
  DeviceRecord,
  EventConfig,
  EventMode,
  RunRecord,
  RunTelemetry,
  buildLeaderboard,
  generateClaimCode,
  getAltitudeAtFloor,
  getBestLandmarkId,
  getDeviceRankFloor,
  getDeviceRankScore,
  toPublicConfig,
  validateRunTelemetry,
} from './rules.js';
import { BoothStore, FirestoreStore, MemoryStore } from './store.js';

export interface ServerOptions {
  store?: BoothStore;
  adminPin?: string;
  corsOrigin?: string;
}

export function createApp(options: ServerOptions = {}) {
  const adminPin = options.adminPin ?? process.env.ADMIN_PIN ?? '2026';
  const corsOrigin = options.corsOrigin ?? process.env.CORS_ORIGIN ?? '*';
  const store: BoothStore =
    options.store ??
    (process.env.USE_FIRESTORE === 'true'
      ? new FirestoreStore(process.env.GCP_PROJECT_ID)
      : new MemoryStore());

  const app = express();
  app.use(cors({ origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((s) => s.trim()) }));
  app.use(express.json({ limit: '64kb' }));

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    const pin = String(req.headers['x-admin-pin'] || '');
    if (pin !== adminPin) {
      res.status(401).json({ error: 'Unauthorized admin PIN', code: 'UNAUTHORIZED' });
      return;
    }
    next();
  };

  app.get('/health', (_req, res) => {
    res.json({ ok: true, firestore: process.env.USE_FIRESTORE === 'true' });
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
      const { deviceId, fpHash, nickname, accessCode } = req.body as {
        deviceId?: string;
        fpHash?: string;
        nickname?: string;
        accessCode?: string;
      };

      const cleanId = String(deviceId || '').trim().slice(0, 80);
      const cleanFp = String(fpHash || '').trim().slice(0, 64);
      const cleanName = String(nickname || '').trim().slice(0, 28);

      if (!cleanId || !cleanName) {
        res.status(400).json({ error: 'deviceId and nickname are required', code: 'NICKNAME_REQUIRED' });
        return;
      }

      const config = await store.getConfig();
      if (
        config.mode === 'FREE_PLAY' &&
        config.freePlayCode.trim() &&
        String(accessCode || '').trim().toUpperCase() !== config.freePlayCode.trim().toUpperCase()
      ) {
        res.status(403).json({ error: 'Invalid access code', code: 'INVALID_ACCESS_CODE' });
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
          attemptsUsed: 0,
          bonusAttempts: 0,
          bestScore: 0,
          bestFloor: 0,
          bestAltitudeMeters: 0,
          bestLandmarkId: null,
          leaderboardScore: 0,
          leaderboardFloor: 0,
          leaderboardAltitudeMeters: 0,
          leaderboardLandmarkId: null,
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
        device.duplicateFp = device.duplicateFp || hasDuplicateFp;
        device.updatedAt = now;
      }

      let effectiveMode: EventMode = config.mode;
      if (config.mode === 'BOOTH') {
        const allowed = config.maxAttempts + device.bonusAttempts;
        const isOfficialBoothRun = !device.claimed && device.attemptsUsed < allowed;
        effectiveMode = isOfficialBoothRun ? 'BOOTH' : 'FREE_PLAY';
        if (isOfficialBoothRun) {
          device.attemptsUsed += 1;
        }
      }

      const runId = `run_${crypto.randomUUID()}`;
      const run: RunRecord = {
        runId,
        deviceId: cleanId,
        fpHash: cleanFp,
        nickname: cleanName,
        mode: effectiveMode,
        startedAt: now,
        finishedAt: null,
        telemetry: null,
        valid: true,
        flagReason: null,
      };

      await Promise.all([store.saveDevice(device), store.createRun(run)]);

      res.json({
        runId,
        attemptNumber: device.attemptsUsed,
        maxAttempts: config.maxAttempts + device.bonusAttempts,
        mode: effectiveMode,
        device,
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
      } else {
        if (
          run.mode === 'BOOTH' &&
          !device.claimed &&
          (telemetry.score > device.bestScore ||
            (telemetry.score === device.bestScore && telemetry.floor > device.bestFloor))
        ) {
          device.bestScore = telemetry.score;
          device.bestFloor = telemetry.floor;
          device.bestAltitudeMeters = getAltitudeAtFloor(telemetry.floor);
          device.bestLandmarkId = getBestLandmarkId(telemetry.floor);
        }

        const curRankScore = getDeviceRankScore(device);
        const curRankFloor = getDeviceRankFloor(device);
        if (
          telemetry.score > curRankScore ||
          (telemetry.score === curRankScore && telemetry.floor > curRankFloor)
        ) {
          device.leaderboardScore = telemetry.score;
          device.leaderboardFloor = telemetry.floor;
          device.leaderboardAltitudeMeters = getAltitudeAtFloor(telemetry.floor);
          device.leaderboardLandmarkId = getBestLandmarkId(telemetry.floor);
        }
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
      res.json(buildLeaderboard(devices, deviceId));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message, code: 'LEADERBOARD_ERROR' });
    }
  });

  app.post('/api/admin/login', requireAdmin, (_req, res) => {
    res.json({ ok: true });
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
      const next: EventConfig = {
        mode: body.mode === 'FREE_PLAY' ? 'FREE_PLAY' : body.mode === 'BOOTH' ? 'BOOTH' : current.mode,
        maxAttempts: Math.max(1, Math.min(20, Number(body.maxAttempts ?? current.maxAttempts) || 3)),
        prizeMinScore: Math.max(0, Number(body.prizeMinScore ?? current.prizeMinScore) || 0),
        freePlayCode:
          typeof body.freePlayCode === 'string'
            ? body.freePlayCode.trim().slice(0, 24)
            : current.freePlayCode,
      };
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

  app.post('/api/admin/devices/:deviceId/grant-attempt', requireAdmin, async (req, res) => {
    try {
      const device = await store.getDevice(req.params.deviceId);
      if (!device) {
        res.status(404).json({ error: 'Device not found', code: 'NOT_FOUND' });
        return;
      }
      device.bonusAttempts += 1;
      device.updatedAt = Date.now();
      await store.saveDevice(device);
      res.json(device);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message, code: 'GRANT_ERROR' });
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

  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8080);
  const app = createApp();
  app.listen(port, () => {
    console.log(`Tower 3D Booth Server listening on port ${port}`);
  });
}
