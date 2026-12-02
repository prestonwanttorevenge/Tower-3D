import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type http from 'node:http';
import { createApp } from './index.js';
import { FileStore, MemoryStore } from './store.js';
import type { RunTelemetry } from './rules.js';

function makeTelemetry(overrides: Partial<RunTelemetry> = {}): RunTelemetry {
  return {
    floor: 3,
    score: 12,
    perfectCount: 1,
    maxCombo: 1,
    dropsCount: 3,
    durationMs: 3000,
    devfestCycles: 0,
    goldenHits: 0,
    stormCleared: 0,
    beatHits: 0,
    ...overrides,
  };
}

describe('Tower 3D Booth API', () => {
  const adminPin = 'test-secret-pin';
  let server: http.Server;
  let baseUrl = '';
  let store: MemoryStore;
  let adminToken = '';

  before(async () => {
    store = new MemoryStore();
    const app = createApp({ store, adminPin });
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  async function api(path: string, init?: RequestInit) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
    const body = await res.json();
    return { status: res.status, body };
  }

  function adminHeaders() {
    return { Authorization: `Bearer ${adminToken}` };
  }

  it('verifies admin PIN on login, issues Bearer token, and rejects invalid tokens', async () => {
    const unconfiguredApp = createApp({ store: new MemoryStore(), adminPin: '' });
    const unconfiguredSrv = unconfiguredApp.listen(0);
    await new Promise<void>((resolve) => unconfiguredSrv.once('listening', () => resolve()));
    const unconfiguredPort = (unconfiguredSrv.address() as AddressInfo).port;
    const unconfiguredRes = await fetch(`http://127.0.0.1:${unconfiguredPort}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: 'anything' }),
    });
    assert.equal(unconfiguredRes.status, 503);
    await new Promise<void>((resolve) => unconfiguredSrv.close(() => resolve()));

    const badLogin = await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ pin: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const noTokenOverview = await api('/api/admin/overview');
    assert.equal(noTokenOverview.status, 401);

    const rawPinOverview = await api('/api/admin/overview', {
      headers: { 'x-admin-pin': adminPin },
    });
    assert.equal(rawPinOverview.status, 401);

    const badTokenOverview = await api('/api/admin/overview', {
      headers: { Authorization: 'Bearer fake.invalid.token' },
    });
    assert.equal(badTokenOverview.status, 401);

    const goodLogin = await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ pin: adminPin }),
    });
    assert.equal(goodLogin.status, 200);
    assert.equal(goodLogin.body.ok, true);
    assert.equal(typeof goodLogin.body.token, 'string');
    assert.ok(goodLogin.body.token.length > 20);
    assert.equal(goodLogin.body.expiresIn, 28800);
    adminToken = goodLogin.body.token;

    const authedOverview = await api('/api/admin/overview', {
      headers: adminHeaders(),
    });
    assert.equal(authedOverview.status, 200);
  });

  it('allows free runs when OPEN, saves score, and tracks prize eligibility', async () => {
    const cfg = await api('/api/admin/config', {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ status: 'OPEN', prizeMinScore: 10 }),
    });
    assert.equal(cfg.status, 200);
    assert.equal(cfg.body.status, 'OPEN');
    assert.equal(cfg.body.prizeMinScore, 10);

    const start = await api('/api/runs/start', {
      method: 'POST',
      body: JSON.stringify({ deviceId: 'dev-1', fpHash: 'fp-1', nickname: 'Alice' }),
    });
    assert.equal(start.status, 200);
    assert.equal(start.body.device.runsPlayed, 1);

    const finish = await api('/api/runs/finish', {
      method: 'POST',
      body: JSON.stringify({
        runId: start.body.runId,
        deviceId: 'dev-1',
        telemetry: makeTelemetry({ floor: 3, score: 12, dropsCount: 3 }),
      }),
    });
    assert.equal(finish.status, 200);
    assert.equal(finish.body.valid, true);
    assert.equal(finish.body.device.bestScore, 12);

    // Finish is idempotent
    const finishAgain = await api('/api/runs/finish', {
      method: 'POST',
      body: JSON.stringify({
        runId: start.body.runId,
        deviceId: 'dev-1',
        telemetry: makeTelemetry({ floor: 3, score: 99, dropsCount: 3 }),
      }),
    });
    assert.equal(finishAgain.status, 200);
    assert.equal(finishAgain.body.device.bestScore, 12);

    const overview = await api('/api/admin/overview', {
      headers: adminHeaders(),
    });
    assert.equal(overview.status, 200);
    assert.equal(overview.body.stats.eligibleUnclaimedCount, 1);
  });

  it('blocks new runs with 423 when LOCKED, but saves in-progress runs including 0-floor stops', async () => {
    const inFlight = await api('/api/runs/start', {
      method: 'POST',
      body: JSON.stringify({ deviceId: 'dev-2', fpHash: 'fp-2', nickname: 'Bob' }),
    });
    assert.equal(inFlight.status, 200);

    const zeroFloorInFlight = await api('/api/runs/start', {
      method: 'POST',
      body: JSON.stringify({ deviceId: 'dev-zero', fpHash: 'fp-zero', nickname: 'Zero' }),
    });
    assert.equal(zeroFloorInFlight.status, 200);

    const lockRes = await api('/api/admin/config', {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ status: 'LOCKED' }),
    });
    assert.equal(lockRes.status, 200);
    assert.equal(lockRes.body.status, 'LOCKED');

    const blockedStart = await api('/api/runs/start', {
      method: 'POST',
      body: JSON.stringify({ deviceId: 'dev-3', fpHash: 'fp-3', nickname: 'Charlie' }),
    });
    assert.equal(blockedStart.status, 423);
    assert.equal(blockedStart.body.code, 'GAME_LOCKED');

    const finishWhileLocked = await api('/api/runs/finish', {
      method: 'POST',
      body: JSON.stringify({
        runId: inFlight.body.runId,
        deviceId: 'dev-2',
        telemetry: makeTelemetry({ floor: 2, score: 8, dropsCount: 2 }),
      }),
    });
    assert.equal(finishWhileLocked.status, 200);
    assert.equal(finishWhileLocked.body.valid, true);
    assert.equal(finishWhileLocked.body.device.bestScore, 8);

    const finishZero = await api('/api/runs/finish', {
      method: 'POST',
      body: JSON.stringify({
        runId: zeroFloorInFlight.body.runId,
        deviceId: 'dev-zero',
        telemetry: makeTelemetry({ floor: 0, score: 0, perfectCount: 0, maxCombo: 0, dropsCount: 0 }),
      }),
    });
    assert.equal(finishZero.status, 200);
    assert.equal(finishZero.body.valid, true);

    // Re-open for remaining tests
    await api('/api/admin/config', {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ status: 'OPEN' }),
    });
  });

  it('strictly caps leaderboard at Top 10 while returning myEntry outside Top 10', async () => {
    await api('/api/admin/reset', {
      method: 'POST',
      headers: adminHeaders(),
    });

    for (let i = 1; i <= 12; i++) {
      const s = await api('/api/runs/start', {
        method: 'POST',
        body: JSON.stringify({
          deviceId: `lb-dev-${i}`,
          fpHash: `lb-fp-${i}`,
          nickname: `Player ${i}`,
        }),
      });
      await api('/api/runs/finish', {
        method: 'POST',
        body: JSON.stringify({
          runId: s.body.runId,
          deviceId: `lb-dev-${i}`,
          telemetry: makeTelemetry({ floor: 3, score: i * 5, perfectCount: 0, dropsCount: 3 }),
        }),
      });
    }

    const lb = await api('/api/leaderboard?deviceId=lb-dev-1');
    assert.equal(lb.status, 200);
    assert.equal(lb.body.entries.length, 10);
    assert.equal(lb.body.totalPlayers, 12);
    assert.equal(lb.body.entries[0].score, 60);
    assert.equal(lb.body.entries[9].score, 15);
    assert.equal(lb.body.myEntry?.rank, 12);
    assert.equal(lb.body.myEntry?.score, 5);
  });

  it('detects duplicate fpHash, flags impossible scores, and toggles claim state', async () => {
    const first = await api('/api/runs/start', {
      method: 'POST',
      body: JSON.stringify({ deviceId: 'fp-a', fpHash: 'shared-fp', nickname: 'First' }),
    });
    assert.equal(first.body.device.duplicateFp, false);

    const second = await api('/api/runs/start', {
      method: 'POST',
      body: JSON.stringify({ deviceId: 'fp-b', fpHash: 'shared-fp', nickname: 'Second' }),
    });
    assert.equal(second.body.device.duplicateFp, true);

    const cheated = await api('/api/runs/finish', {
      method: 'POST',
      body: JSON.stringify({
        runId: second.body.runId,
        deviceId: 'fp-b',
        telemetry: makeTelemetry({ floor: 2, score: 500, dropsCount: 2 }),
      }),
    });
    assert.equal(cheated.body.valid, false);
    assert.equal(cheated.body.flagReason, 'IMPOSSIBLE_SCORE');
    assert.equal(cheated.body.device.flagged, true);

    const claim = await api('/api/admin/devices/fp-a/claim', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ claimed: true }),
    });
    assert.equal(claim.status, 200);
    assert.equal(claim.body.claimed, true);
    assert.ok(claim.body.claimedAt);
  });

  it('persists config, devices, and runs across FileStore reloads', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tower3d-filestore-'));
    const dbPath = path.join(tmpDir, 'booth-db.json');
    try {
      const store1 = new FileStore(dbPath);
      await store1.setConfig({ status: 'LOCKED', prizeMinScore: 45 });
      await store1.saveDevice({
        deviceId: 'fs-dev-1',
        fpHash: 'fs-fp-1',
        nickname: 'Tester',
        claimCode: 'DF-ABCD',
        runsPlayed: 1,
        bestScore: 50,
        bestFloor: 14,
        bestAltitudeMeters: 9,
        bestLandmarkId: 'han_bridge',
        claimed: false,
        claimedAt: null,
        duplicateFp: false,
        flagged: false,
        flagReason: null,
        createdAt: 1000,
        updatedAt: 2000,
      });
      await store1.createRun({
        runId: 'fs-run-1',
        deviceId: 'fs-dev-1',
        fpHash: 'fs-fp-1',
        nickname: 'Tester',
        startedAt: 1000,
        finishedAt: 2000,
        telemetry: makeTelemetry({ floor: 14, score: 50, dropsCount: 14 }),
        valid: true,
        flagReason: null,
      });

      const store2 = new FileStore(dbPath);
      const cfg = await store2.getConfig();
      const dev = await store2.getDevice('fs-dev-1');
      const run = await store2.getRun('fs-run-1');
      assert.equal(cfg.status, 'LOCKED');
      assert.equal(cfg.prizeMinScore, 45);
      assert.equal(dev?.claimCode, 'DF-ABCD');
      assert.equal(dev?.bestScore, 50);
      assert.equal(run?.valid, true);
      assert.equal(await store2.countRuns(), 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('serves SPA fallback for /, /admin, /leaderboard while returning 404 JSON for unknown /api/*', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tower3d-static-'));
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><title>Tower3D</title>', 'utf8');
    const spaApp = createApp({ store: new MemoryStore(), adminPin, staticDir: tmpDir });
    const spaSrv = spaApp.listen(0);
    await new Promise<void>((resolve) => spaSrv.once('listening', () => resolve()));
    const spaPort = (spaSrv.address() as AddressInfo).port;
    try {
      for (const route of ['/', '/admin', '/leaderboard']) {
        const res = await fetch(`http://127.0.0.1:${spaPort}${route}`);
        assert.equal(res.status, 200);
        const html = await res.text();
        assert.match(html, /Tower3D/);
      }
      const api404 = await fetch(`http://127.0.0.1:${spaPort}/api/does-not-exist`);
      assert.equal(api404.status, 404);
      const body = (await api404.json()) as { code?: string };
      assert.equal(body.code, 'NOT_FOUND');
    } finally {
      await new Promise<void>((resolve) => spaSrv.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
