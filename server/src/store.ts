import { Firestore } from '@google-cloud/firestore';
import {
  DEFAULT_EVENT_CONFIG,
  DeviceRecord,
  EventConfig,
  RunRecord,
  toPublicConfig,
} from './rules.js';

export interface BoothStore {
  getConfig(): Promise<EventConfig>;
  setConfig(config: EventConfig): Promise<void>;
  getDevice(deviceId: string): Promise<DeviceRecord | null>;
  saveDevice(device: DeviceRecord): Promise<void>;
  listDevices(): Promise<DeviceRecord[]>;
  findDevicesByFpHash(fpHash: string): Promise<DeviceRecord[]>;
  createRun(run: RunRecord): Promise<void>;
  getRun(runId: string): Promise<RunRecord | null>;
  saveRun(run: RunRecord): Promise<void>;
  countRuns(): Promise<number>;
  resetAll(): Promise<void>;
}

export class MemoryStore implements BoothStore {
  private config: EventConfig = { ...DEFAULT_EVENT_CONFIG };
  private devices = new Map<string, DeviceRecord>();
  private runs = new Map<string, RunRecord>();

  async getConfig(): Promise<EventConfig> {
    return { ...this.config };
  }

  async setConfig(config: EventConfig): Promise<void> {
    this.config = toPublicConfig(config);
  }

  async getDevice(deviceId: string): Promise<DeviceRecord | null> {
    const dev = this.devices.get(deviceId);
    return dev ? { ...dev } : null;
  }

  async saveDevice(device: DeviceRecord): Promise<void> {
    this.devices.set(device.deviceId, { ...device });
  }

  async listDevices(): Promise<DeviceRecord[]> {
    return Array.from(this.devices.values())
      .map((d) => ({ ...d }))
      .sort((a, b) => b.bestScore - a.bestScore);
  }

  async findDevicesByFpHash(fpHash: string): Promise<DeviceRecord[]> {
    return Array.from(this.devices.values())
      .filter((d) => d.fpHash === fpHash)
      .map((d) => ({ ...d }));
  }

  async createRun(run: RunRecord): Promise<void> {
    this.runs.set(run.runId, { ...run });
  }

  async getRun(runId: string): Promise<RunRecord | null> {
    const r = this.runs.get(runId);
    return r ? { ...r } : null;
  }

  async saveRun(run: RunRecord): Promise<void> {
    this.runs.set(run.runId, { ...run });
  }

  async countRuns(): Promise<number> {
    return this.runs.size;
  }

  async resetAll(): Promise<void> {
    this.devices.clear();
    this.runs.clear();
  }
}

export class FirestoreStore implements BoothStore {
  private db: Firestore;
  private readonly configDocPath = 'booth_config/current';
  private readonly devicesCol = 'booth_devices';
  private readonly runsCol = 'booth_runs';

  constructor(projectId?: string) {
    this.db = new Firestore(projectId ? { projectId } : undefined);
  }

  async getConfig(): Promise<EventConfig> {
    const snap = await this.db.doc(this.configDocPath).get();
    if (!snap.exists) {
      await this.db.doc(this.configDocPath).set(DEFAULT_EVENT_CONFIG);
      return { ...DEFAULT_EVENT_CONFIG };
    }
    return toPublicConfig({
      ...DEFAULT_EVENT_CONFIG,
      ...(snap.data() as Partial<EventConfig>),
    });
  }

  async setConfig(config: EventConfig): Promise<void> {
    await this.db.doc(this.configDocPath).set(toPublicConfig(config));
  }

  async getDevice(deviceId: string): Promise<DeviceRecord | null> {
    const snap = await this.db.collection(this.devicesCol).doc(deviceId).get();
    return snap.exists ? (snap.data() as DeviceRecord) : null;
  }

  async saveDevice(device: DeviceRecord): Promise<void> {
    await this.db.collection(this.devicesCol).doc(device.deviceId).set(device);
  }

  async listDevices(): Promise<DeviceRecord[]> {
    const snap = await this.db.collection(this.devicesCol).orderBy('bestScore', 'desc').get();
    return snap.docs.map((d) => d.data() as DeviceRecord);
  }

  async findDevicesByFpHash(fpHash: string): Promise<DeviceRecord[]> {
    const snap = await this.db.collection(this.devicesCol).where('fpHash', '==', fpHash).get();
    return snap.docs.map((d) => d.data() as DeviceRecord);
  }

  async createRun(run: RunRecord): Promise<void> {
    await this.db.collection(this.runsCol).doc(run.runId).set(run);
  }

  async getRun(runId: string): Promise<RunRecord | null> {
    const snap = await this.db.collection(this.runsCol).doc(runId).get();
    return snap.exists ? (snap.data() as RunRecord) : null;
  }

  async saveRun(run: RunRecord): Promise<void> {
    await this.db.collection(this.runsCol).doc(run.runId).set(run);
  }

  async countRuns(): Promise<number> {
    const snap = await this.db.collection(this.runsCol).count().get();
    return snap.data().count;
  }

  async resetAll(): Promise<void> {
    const [devSnap, runSnap] = await Promise.all([
      this.db.collection(this.devicesCol).get(),
      this.db.collection(this.runsCol).get(),
    ]);
    const batch = this.db.batch();
    devSnap.docs.forEach((doc) => batch.delete(doc.ref));
    runSnap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
}
