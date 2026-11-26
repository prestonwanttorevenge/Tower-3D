import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Loader2, RotateCcw } from 'lucide-react';
import { detectSoftwareGl } from '../three/webglDetect';
import { LandmarkArtId, Language } from '../types/game';
import { DaNangLandmarkModel } from './DaNangLandmarkModel';

interface DaNangLandmark3DViewerProps {
  landmarkId: LandmarkArtId;
  accentHex: string;
  language: Language;
  isIncognito: boolean;
}

interface ModelTuning {
  yaw?: number;
  scale?: number;
  metalness?: number;
  roughness?: number;
  envMapIntensity?: number;
}

const LANDMARK_3D_TUNING: Partial<Record<LandmarkArtId, ModelTuning>> = {
  han_bridge: { yaw: 0.45, scale: 1.04, metalness: 0.2, roughness: 0.48, envMapIntensity: 0.8 },
  carp_dragon: { yaw: 0.35, scale: 1.02, metalness: 0.05, roughness: 0.42, envMapIntensity: 0.75 },
  dragon_bridge: { yaw: Math.PI * 0.42, scale: 1.14, metalness: 0.24, roughness: 0.38, envMapIntensity: 0.88 },
  linh_ung: { yaw: 0.22, scale: 1.02, metalness: 0.04, roughness: 0.46, envMapIntensity: 0.7 },
  admin_center: { yaw: 0.3, scale: 1.02, metalness: 0.26, roughness: 0.32, envMapIntensity: 0.9 },
  ban_co_peak: { yaw: 0.4, scale: 1.04, metalness: 0.03, roughness: 0.72, envMapIntensity: 0.6 },
  golden_bridge: { yaw: 0.35, scale: 1.1, metalness: 0.14, roughness: 0.58, envMapIntensity: 0.75 },
};

const DEFAULT_CAM_POS = new THREE.Vector3(2.15, 1.85, 3.15);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.72, 0);

// In-memory session cache so toggling 2D/3D or revisiting landmarks on mobile never re-fetches .glb
const glbBufferCache = new Map<string, Promise<ArrayBuffer>>();

function fetchGlbBuffer(url: string): Promise<ArrayBuffer> {
  const cached = glbBufferCache.get(url);
  if (cached) return cached;

  const promise = fetch(url).then((res) => {
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return res.arrayBuffer();
  });

  promise.catch(() => {
    glbBufferCache.delete(url);
  });
  glbBufferCache.set(url, promise);
  return promise;
}

function createSkyBackdropTexture(isIncognito: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, c.height);
    if (isIncognito) {
      grad.addColorStop(0, '#090f1d');
      grad.addColorStop(0.55, '#142038');
      grad.addColorStop(1, '#1f2e4a');
    } else {
      grad.addColorStop(0, '#a8d4ff');
      grad.addColorStop(0.58, '#e6f2ff');
      grad.addColorStop(1, '#fff6e8');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.12)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeLoadedScene(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        materials.add(m);
        const std = m as THREE.MeshStandardMaterial;
        [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap, std.emissiveMap].forEach(
          (tex) => {
            if (tex) textures.add(tex);
          }
        );
      });
    }
  });

  geometries.forEach((g) => g.dispose());
  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
}

export const DaNangLandmark3DViewer: React.FC<DaNangLandmark3DViewerProps> = ({
  landmarkId,
  accentHex,
  language,
  isIncognito,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const resettingRef = useRef<boolean>(false);
  const defaultTargetRef = useRef<THREE.Vector3>(DEFAULT_TARGET.clone());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [isTouchDevice] = useState<boolean>(() =>
    typeof window !== 'undefined' ? Boolean(window.matchMedia?.('(pointer: coarse)').matches) : false
  );

  const handleResetView = () => {
    resettingRef.current = true;
  };

  useEffect(() => {
    setIsLoading(true);
    setLoadFailed(false);
    defaultTargetRef.current.copy(DEFAULT_TARGET);
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;
    let isTabHidden = typeof document !== 'undefined' && document.hidden;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let scene: THREE.Scene | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    let skyTex: THREE.CanvasTexture | null = null;
    let shadowTex: THREE.CanvasTexture | null = null;
    let onControlsStart: (() => void) | null = null;
    let onVisibilityChange: (() => void) | null = null;

    try {
      const isSoftwareGl = detectSoftwareGl();
      const width = Math.max(220, container.clientWidth);
      const height = Math.max(190, container.clientHeight);
      const isCoarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
      const isCompactMobile = width < 480 || isCoarsePointer;

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: isCompactMobile ? 'default' : 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isCompactMobile ? 1.5 : 2)
      );
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = isIncognito ? 1.08 : 1.16;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.appendChild(renderer.domElement);

      scene = new THREE.Scene();
      const bgHex = isIncognito ? 0x0d1322 : 0xeaf4ff;
      skyTex = createSkyBackdropTexture(isIncognito);
      scene.background = skyTex;
      scene.fog = new THREE.Fog(bgHex, 10, 20);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = isIncognito ? 0.65 : 0.78;
      envScene.dispose();
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(isCompactMobile ? 36 : 34, width / height, 0.1, 40);
      camera.position.copy(DEFAULT_CAM_POS);

      controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(DEFAULT_TARGET);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.enablePan = false;
      controls.minDistance = 2.4;
      controls.maxDistance = 7.0;
      controls.minPolarAngle = Math.PI * 0.14;
      controls.maxPolarAngle = Math.PI * 0.56;
      controls.autoRotate = !isSoftwareGl;
      controls.autoRotateSpeed = 1.4;
      controls.update();

      onControlsStart = () => {
        resettingRef.current = false;
      };
      controls.addEventListener('start', onControlsStart);

      // Balanced daylight / studio lighting with front-left fill so un-normaled GLBs render colorful & sharp
      const ambientLight = new THREE.AmbientLight(0xffffff, isIncognito ? 0.42 : 0.58);
      scene.add(ambientLight);

      const keyLight = new THREE.DirectionalLight(0xfff6e5, isIncognito ? 1.75 : 2.25);
      keyLight.position.set(3.6, 5.8, 4.2);
      if (!isSoftwareGl) {
        const shadowSize = isCompactMobile ? 512 : 1024;
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(shadowSize, shadowSize);
        keyLight.shadow.camera.near = 1;
        keyLight.shadow.camera.far = 16;
        keyLight.shadow.camera.left = -2.4;
        keyLight.shadow.camera.right = 2.4;
        keyLight.shadow.camera.top = 2.8;
        keyLight.shadow.camera.bottom = -2.2;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.02;
      }
      scene.add(keyLight);

      const hemiLight = new THREE.HemisphereLight(
        isIncognito ? 0x60a5fa : 0xe0f2fe,
        isIncognito ? 0x1e293b : 0xf3e5d0,
        isIncognito ? 0.85 : 1.25
      );
      scene.add(hemiLight);

      const fillLight = new THREE.DirectionalLight(0xf0f9ff, isIncognito ? 0.6 : 0.85);
      fillLight.position.set(-3.8, 2.2, 3.2);
      scene.add(fillLight);

      const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
      rimLight.position.set(-2.8, 3.0, -3.8);
      scene.add(rimLight);

      // Display plinth + landmark accent ring
      const plinthGeo = new THREE.CylinderGeometry(1.18, 1.26, 0.14, 48);
      const plinthMat = new THREE.MeshStandardMaterial({
        color: isIncognito ? 0x1e293b : 0xf8fafc,
        roughness: 0.55,
        metalness: 0.04,
      });
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.y = -0.07;
      plinth.receiveShadow = !isSoftwareGl;
      scene.add(plinth);

      const accentColor = new THREE.Color(accentHex || '#4285F4');
      const plinthRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.2, 0.022, 10, 56),
        new THREE.MeshStandardMaterial({
          color: accentColor,
          roughness: 0.35,
          metalness: 0.25,
        })
      );
      plinthRing.rotation.x = Math.PI / 2;
      plinthRing.position.y = -0.002;
      scene.add(plinthRing);

      shadowTex = createRadialShadowTexture();
      const contactShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(2.1, 2.1),
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.68,
        })
      );
      contactShadow.rotation.x = -Math.PI / 2;
      contactShadow.position.y = 0.004;
      scene.add(contactShadow);

      const activeRenderer = renderer;
      const activeScene = scene;
      const activeControls = controls;

      // Load real textured GLB model from public/models/<landmarkId>.glb via cached ArrayBuffer
      const baseUrl =
        ((import.meta as unknown as { env?: Record<string, string> }).env?.BASE_URL || '/').replace(
          /\/?$/,
          '/'
        );
      const modelUrl = `${baseUrl}models/${landmarkId}.glb`;
      const loader = new GLTFLoader();
      const tuning = LANDMARK_3D_TUNING[landmarkId] ?? {};
      const maxAniso = Math.min(
        isCompactMobile ? 4 : 8,
        activeRenderer.capabilities.getMaxAnisotropy()
      );

      void fetchGlbBuffer(modelUrl)
        .then((buf) => {
          if (disposed) return;
          loader.parse(
            buf.slice(0),
            '',
            (gltf) => {
              if (disposed) {
                disposeLoadedScene(gltf.scene);
                return;
              }

              const pivot = new THREE.Group();
              const modelRoot = gltf.scene;

              modelRoot.traverse((obj) => {
                if (obj instanceof THREE.Mesh) {
                  // GLBs omit vertex normals; compute smooth normals so lighting & colors shade cleanly
                  if (!obj.geometry.getAttribute('normal')) {
                    obj.geometry.computeVertexNormals();
                  }
                  obj.castShadow = !isSoftwareGl;
                  obj.receiveShadow = !isSoftwareGl;
                  const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                  mats.forEach((m) => {
                    if (!m) return;
                    const std = m as THREE.MeshStandardMaterial;
                    // glTF defaults omitted metallicFactor to 1.0 (zero diffuse color); override to realistic PBR
                    std.metalness = tuning.metalness ?? 0.12;
                    std.roughness = tuning.roughness ?? 0.52;
                    std.envMapIntensity = tuning.envMapIntensity ?? 0.75;
                    std.flatShading = false;
                    if (std.map) {
                      std.map.colorSpace = THREE.SRGBColorSpace;
                      std.map.anisotropy = maxAniso;
                      std.map.needsUpdate = true;
                    }
                    std.needsUpdate = true;
                  });
                }
              });

              const box = new THREE.Box3().setFromObject(modelRoot);
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              box.getSize(size);
              box.getCenter(center);

              const maxXZ = Math.max(size.x, size.z, 0.01);
              const uniformScale =
                Math.min(2.05 / maxXZ, 1.52 / Math.max(size.y, 0.01)) * (tuning.scale ?? 1);
              modelRoot.scale.setScalar(uniformScale);
              modelRoot.position.set(
                -center.x * uniformScale,
                -box.min.y * uniformScale + 0.005,
                -center.z * uniformScale
              );

              const scaledH = size.y * uniformScale;
              const idealTargetY = Math.max(0.26, Math.min(0.82, scaledH * 0.5));
              defaultTargetRef.current.set(0, idealTargetY, 0);
              activeControls.target.copy(defaultTargetRef.current);
              activeControls.update();

              if (tuning.yaw) {
                pivot.rotation.y = tuning.yaw;
              }
              pivot.add(modelRoot);
              activeScene.add(pivot);

              if (!isSoftwareGl) {
                activeRenderer.compile(activeScene, camera);
              }
              // Paint loaded mesh before hiding loading badge
              activeRenderer.render(activeScene, camera);
              setIsLoading(false);
            },
            () => {
              if (!disposed) {
                setIsLoading(false);
                setLoadFailed(true);
              }
            }
          );
        })
        .catch(() => {
          if (!disposed) {
            setIsLoading(false);
            setLoadFailed(true);
          }
        });

      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const w = Math.max(200, Math.round(entry.contentRect.width));
        const h = Math.max(180, Math.round(entry.contentRect.height));
        camera.fov = w < 480 || isCoarsePointer ? 36 : 34;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        activeRenderer.setSize(w, h);
      });
      resizeObserver.observe(container);

      let lastTime = performance.now();

      const afterDraw = (cb: () => void) => {
        const gl = activeRenderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed || isTabHidden) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const scheduleNextTick = () => {
        if (disposed || isTabHidden) return;
        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      const tick = () => {
        if (disposed || isTabHidden) return;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        if (resettingRef.current) {
          const target = defaultTargetRef.current;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, DEFAULT_CAM_POS.x, 7, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, DEFAULT_CAM_POS.y, 7, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, DEFAULT_CAM_POS.z, 7, dt);
          activeControls.target.x = THREE.MathUtils.damp(activeControls.target.x, target.x, 7, dt);
          activeControls.target.y = THREE.MathUtils.damp(activeControls.target.y, target.y, 7, dt);
          activeControls.target.z = THREE.MathUtils.damp(activeControls.target.z, target.z, 7, dt);
          if (camera.position.distanceTo(DEFAULT_CAM_POS) < 0.02) {
            camera.position.copy(DEFAULT_CAM_POS);
            activeControls.target.copy(target);
            resettingRef.current = false;
          }
        }

        activeControls.update();
        activeRenderer.render(activeScene, camera);
        scheduleNextTick();
      };

      onVisibilityChange = () => {
        isTabHidden = document.hidden;
        if (isTabHidden) {
          cancelAnimationFrame(frameId);
          clearTimeout(frameId);
        } else if (!disposed) {
          lastTime = performance.now();
          scheduleNextTick();
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);

      if (!isTabHidden) {
        if (isSoftwareGl) {
          activeRenderer.render(activeScene, camera);
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      }
    } catch {
      setIsLoading(false);
      setLoadFailed(true);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (onVisibilityChange) {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      resizeObserver?.disconnect();
      if (controls && onControlsStart) {
        controls.removeEventListener('start', onControlsStart);
      }
      controls?.dispose();
      if (scene) disposeLoadedScene(scene);
      skyTex?.dispose();
      shadowTex?.dispose();
      envRT?.dispose();
      renderer?.dispose();
      if (renderer && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [landmarkId, accentHex, isIncognito]);

  if (loadFailed) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-2xl border-2 py-4 px-4 text-center h-48 sm:h-60 ${
          isIncognito ? 'border-[#3C4043] bg-[#0D1322]' : 'border-[#202124] bg-[#EAF4FF]'
        }`}
      >
        <DaNangLandmarkModel id={landmarkId} className="h-32 sm:h-36 w-44 sm:w-48" />
        <p className="mt-2 text-xs font-medium opacity-75">
          {language === 'vi'
            ? 'Mô hình 3D đang được cập nhật — đang hiển thị bản 2D.'
            : '3D model coming soon — showing 2D preview.'}
        </p>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border-2 ${
        isIncognito ? 'border-[#3C4043] bg-[#0D1322]' : 'border-[#202124] bg-[#EAF4FF]'
      }`}
    >
      <div
        ref={mountRef}
        className="h-48 sm:h-60 w-full cursor-grab active:cursor-grabbing touch-none select-none"
        aria-label={
          language === 'vi'
            ? 'Mô hình 3D xoay 360 độ địa danh Đà Nẵng'
            : 'Interactive 360-degree 3D Da Nang landmark model'
        }
      />

      {isLoading && (
        <div
          className={`pointer-events-none absolute inset-0 flex items-center justify-center ${
            isIncognito ? 'bg-[#0D1322]/70' : 'bg-[#EAF4FF]/70'
          }`}
        >
          <div
            className={`inline-flex items-center gap-2 rounded-full border-2 px-3.5 py-1.5 text-xs font-bold ${
              isIncognito
                ? 'border-[#9AA0A6] bg-[#161B26] text-[#E8EAED]'
                : 'border-[#202124] bg-white text-[#202124]'
            }`}
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4285F4]" />
            <span>{language === 'vi' ? 'Đang tải mô hình 3D...' : 'Loading 3D model...'}</span>
          </div>
        </div>
      )}

      <div
        className={`pointer-events-none absolute top-2.5 left-3 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
          isIncognito ? 'bg-slate-900/85 text-slate-300' : 'bg-white/90 text-slate-700'
        }`}
      >
        {isTouchDevice
          ? language === 'vi'
            ? 'Vuốt để xoay · Chụm để phóng'
            : 'Swipe to rotate · Pinch to zoom'
          : language === 'vi'
            ? 'Kéo để xoay 360°'
            : 'Drag to rotate 360°'}
      </div>

      <button
        type="button"
        onClick={handleResetView}
        className={`absolute bottom-2.5 right-3 min-h-[36px] inline-flex items-center gap-1.5 rounded-full border-2 px-3.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
          isIncognito
            ? 'border-[#9AA0A6] bg-[#161B26] text-[#E8EAED] hover:bg-[#3C4043]'
            : 'border-[#202124] bg-white text-[#202124] hover:bg-[#F1F3F4]'
        }`}
      >
        <RotateCcw className="h-3 w-3" />
        <span>{language === 'vi' ? 'Góc chuẩn' : 'Reset'}</span>
      </button>
    </div>
  );
};
