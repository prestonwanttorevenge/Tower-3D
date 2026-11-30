const DEVICE_ID_KEY = 'stacklab_device_id_v1';
const COOKIE_KEY = 'stacklab_did';
const IDB_NAME = 'stacklab_device_db';
const IDB_STORE = 'identity';

let cachedDeviceId: string | null = null;
let pendingDeviceId: Promise<string> | null = null;
let cachedFpHash: string | null = null;
let pendingFpHash: Promise<string> | null = null;

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function readCookie(name: string): string | null {
  try {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

function writeCookie(name: string, value: string): void {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; max-age=2592000; path=/; SameSite=Lax`;
  } catch {
    // ignore
  }
}

function readIdbDeviceId(): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction(IDB_STORE, 'readonly');
          const getReq = tx.objectStore(IDB_STORE).get(DEVICE_ID_KEY);
          getReq.onsuccess = () => resolve(typeof getReq.result === 'string' ? getReq.result : null);
          getReq.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeIdbDeviceId(id: string): void {
  if (typeof indexedDB === 'undefined') return;
  try {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(id, DEVICE_ID_KEY);
      } catch {
        // ignore
      }
    };
  } catch {
    // ignore
  }
}

export async function getOrCreateDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  if (pendingDeviceId) return pendingDeviceId;

  pendingDeviceId = (async () => {
    let lsId: string | null = null;
    try {
      lsId = localStorage.getItem(DEVICE_ID_KEY);
    } catch {
      lsId = null;
    }

    const cookieId = readCookie(COOKIE_KEY);
    const idbId = await readIdbDeviceId();

    const resolved = lsId || idbId || cookieId || generateUuid();

    try {
      if (lsId !== resolved) localStorage.setItem(DEVICE_ID_KEY, resolved);
    } catch {
      // ignore
    }
    if (cookieId !== resolved) writeCookie(COOKIE_KEY, resolved);
    if (idbId !== resolved) writeIdbDeviceId(resolved);

    cachedDeviceId = resolved;
    return resolved;
  })().finally(() => {
    pendingDeviceId = null;
  });

  return pendingDeviceId;
}

function getWebGlRenderer(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl || !(gl instanceof WebGLRenderingContext)) return 'no-webgl';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      return String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    }
    return String(gl.getParameter(gl.RENDERER) || '');
  } catch {
    return 'unknown';
  }
}

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export async function getDeviceFingerprintHash(): Promise<string> {
  if (cachedFpHash) return cachedFpHash;
  if (pendingFpHash) return pendingFpHash;

  pendingFpHash = (async () => {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const scr = typeof screen !== 'undefined' ? screen : null;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const raw = [
      scr ? `${scr.width}x${scr.height}x${window.devicePixelRatio || 1}` : '0x0',
      tz,
      nav?.language || '',
      nav?.platform || '',
      String(nav?.hardwareConcurrency || 0),
      getWebGlRenderer(),
    ].join('|');

    let resolved: string;
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
        resolved = Array.from(new Uint8Array(buf))
          .slice(0, 8)
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      } else {
        resolved = fnv1aHex(raw);
      }
    } catch {
      resolved = fnv1aHex(raw);
    }

    cachedFpHash = resolved;
    return resolved;
  })().finally(() => {
    pendingFpHash = null;
  });

  return pendingFpHash;
}
