import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCcw } from 'lucide-react';
import { createLandmark3D } from '../three/DaNangLandmarks3D';
import { disposeObject3D } from '../three/DragonMascot3D';
import { detectSoftwareGl } from '../three/webglDetect';
import { LandmarkArtId, Language } from '../types/game';
import { DaNangLandmarkModel } from './DaNangLandmarkModel';

interface DaNangLandmark3DViewerProps {
  landmarkId: LandmarkArtId;
  accentHex: string;
  language: Language;
  isIncognito: boolean;
}

const DEFAULT_CAM_POS = new THREE.Vector3(2.35, 1.95, 3.35);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.72, 0);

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

export const DaNangLandmark3DViewer: React.FC<DaNangLandmark3DViewerProps> = ({
  landmarkId,
  accentHex,
  language,
  isIncognito,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const resettingRef = useRef<boolean>(false);
  const [webglFailed, setWebglFailed] = useState<boolean>(false);

  const handleResetView = () => {
    resettingRef.current = true;
  };

  useEffect(() => {
    setWebglFailed(false);
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let scene: THREE.Scene | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    let shadowTex: THREE.CanvasTexture | null = null;
    let onControlsStart: (() => void) | null = null;

    try {
      const isSoftwareGl = detectSoftwareGl();
      const width = Math.max(220, container.clientWidth);
      const height = Math.max(200, container.clientHeight);

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.98;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.appendChild(renderer.domElement);

      scene = new THREE.Scene();
      const bgHex = isIncognito ? 0x0d1322 : 0xeaf4ff;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.Fog(bgHex, 9, 18);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.52;
      envScene.dispose();
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
      camera.position.copy(DEFAULT_CAM_POS);

      controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(DEFAULT_TARGET);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.enablePan = false;
      controls.minDistance = 2.6;
      controls.maxDistance = 7.2;
      controls.minPolarAngle = Math.PI * 0.14;
      controls.maxPolarAngle = Math.PI * 0.56;
      controls.autoRotate = !isSoftwareGl;
      controls.autoRotateSpeed = 1.4;
      controls.update();

      onControlsStart = () => {
        resettingRef.current = false;
      };
      controls.addEventListener('start', onControlsStart);

      // 3-point studio lighting
      const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
      keyLight.position.set(3.4, 5.6, 4.0);
      if (!isSoftwareGl) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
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

      const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0xfde68a, 0.68);
      scene.add(hemiLight);

      const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.72);
      rimLight.position.set(-3.2, 2.5, -3.4);
      scene.add(rimLight);

      // Display plinth + accent ring
      const plinthGeo = new THREE.CylinderGeometry(1.18, 1.26, 0.14, 48);
      const plinthMat = new THREE.MeshStandardMaterial({
        color: isIncognito ? 0x1e293b : 0xf1f5f9,
        roughness: 0.65,
        metalness: 0.08,
      });
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.y = -0.07;
      plinth.receiveShadow = true;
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
          opacity: 0.7,
        })
      );
      contactShadow.rotation.x = -Math.PI / 2;
      contactShadow.position.y = 0.004;
      scene.add(contactShadow);

      // Landmark architectural 3D rig
      const rig = createLandmark3D(landmarkId);
      scene.add(rig.root);

      const activeRenderer = renderer;
      const activeScene = scene;
      const activeControls = controls;

      if (!isSoftwareGl) {
        activeRenderer.compile(activeScene, camera);
      }

      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const w = Math.max(200, Math.round(entry.contentRect.width));
        const h = Math.max(180, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        activeRenderer.setSize(w, h);
      });
      resizeObserver.observe(container);

      let lastTime = performance.now();
      const startTime = lastTime;

      const afterDraw = (cb: () => void) => {
        const gl = activeRenderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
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

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        const elapsedSec = (now - startTime) / 1000;

        rig.update(elapsedSec);

        if (resettingRef.current) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, DEFAULT_CAM_POS.x, 7, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, DEFAULT_CAM_POS.y, 7, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, DEFAULT_CAM_POS.z, 7, dt);
          activeControls.target.x = THREE.MathUtils.damp(activeControls.target.x, DEFAULT_TARGET.x, 7, dt);
          activeControls.target.y = THREE.MathUtils.damp(activeControls.target.y, DEFAULT_TARGET.y, 7, dt);
          activeControls.target.z = THREE.MathUtils.damp(activeControls.target.z, DEFAULT_TARGET.z, 7, dt);
          if (camera.position.distanceTo(DEFAULT_CAM_POS) < 0.02) {
            camera.position.copy(DEFAULT_CAM_POS);
            activeControls.target.copy(DEFAULT_TARGET);
            resettingRef.current = false;
          }
        }

        activeControls.update();
        activeRenderer.render(activeScene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      if (isSoftwareGl) {
        activeRenderer.render(activeScene, camera);
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    } catch {
      setWebglFailed(true);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver?.disconnect();
      if (controls && onControlsStart) {
        controls.removeEventListener('start', onControlsStart);
      }
      controls?.dispose();
      if (scene) disposeObject3D(scene);
      shadowTex?.dispose();
      envRT?.dispose();
      renderer?.dispose();
      if (renderer && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [landmarkId, accentHex, isIncognito]);

  if (webglFailed) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-2xl border-2 py-5 px-4 text-center ${
          isIncognito ? 'border-[#3C4043] bg-[#0D1322]' : 'border-[#202124] bg-[#EAF4FF]'
        }`}
      >
        <DaNangLandmarkModel id={landmarkId} className="h-36 w-48" />
        <p className="mt-2 text-xs opacity-70">
          {language === 'vi'
            ? 'Trình duyệt không hỗ trợ WebGL 3D, đang hiển thị bản 2D.'
            : 'WebGL 3D unavailable on this device, showing 2D preview.'}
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
        className="h-52 sm:h-60 w-full cursor-grab active:cursor-grabbing touch-none select-none"
        aria-label={
          language === 'vi'
            ? 'Mô hình 3D xoay 360 độ địa danh Đà Nẵng'
            : 'Interactive 360-degree 3D Da Nang landmark model'
        }
      />

      <div
        className={`pointer-events-none absolute top-2.5 left-3 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
          isIncognito ? 'bg-slate-900/85 text-slate-300' : 'bg-white/90 text-slate-700'
        }`}
      >
        {language === 'vi' ? 'Kéo để xoay 360°' : 'Drag to rotate 360°'}
      </div>

      <button
        type="button"
        onClick={handleResetView}
        className={`absolute bottom-2.5 right-3 min-h-[34px] inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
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
