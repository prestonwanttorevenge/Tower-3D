import * as THREE from 'three';
import { LandmarkArtId } from '../types/game';

export interface Landmark3DRig {
  root: THREE.Group;
  update: (elapsedSec: number) => void;
}

function enableShadows(group: THREE.Object3D, cast = true, receive = true): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = cast;
      obj.receiveShadow = receive;
    }
  });
}

function addOrientedCylinder(
  parent: THREE.Object3D,
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  radialSegments = 8
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, Math.max(0.001, len), radialSegments);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function createChessboardTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(0, 0, size, size);
    const pad = 16;
    const cell = (size - pad * 2) / 8;
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#F8FAFC' : '#334155';
        ctx.fillRect(pad + col * cell, pad + r * cell, cell, cell);
      }
    }
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 4;
    ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildHanBridge(): Landmark3DRig {
  const root = new THREE.Group();

  // Blue Han River water disk
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.25,
    metalness: 0.1,
  });
  const water = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.14, 0.04, 48), waterMat);
  water.position.y = 0.02;
  water.receiveShadow = true;
  root.add(water);

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 });
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
  const pylonBlueMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.35,
    metalness: 0.2,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.3,
    metalness: 0.4,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });

  // Fixed approach decks + support piers on left & right banks
  [-0.86, 0.86].forEach((px) => {
    const approach = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.07, 0.3), roadMat);
    approach.position.set(px, 0.34, 0);
    approach.castShadow = true;
    approach.receiveShadow = true;
    root.add(approach);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.03, 0.33), concreteMat);
    trim.position.set(px, 0.3, 0);
    root.add(trim);

    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.26), concreteMat);
    pier.position.set(px * 0.85, 0.16, 0);
    pier.castShadow = true;
    root.add(pier);
  });

  // Central rotating turntable pier
  const turntableBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.3, 24), concreteMat);
  turntableBase.position.y = 0.17;
  turntableBase.castShadow = true;
  root.add(turntableBase);

  const turntableRing = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 24), pylonBlueMat);
  turntableRing.position.y = 0.31;
  root.add(turntableRing);

  // Rotating central swing span group
  const swingGroup = new THREE.Group();
  swingGroup.position.set(0, 0.34, 0);
  root.add(swingGroup);

  const centerDeck = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.07, 0.3), roadMat);
  centerDeck.castShadow = true;
  centerDeck.receiveShadow = true;
  swingGroup.add(centerDeck);

  const deckEdge = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.03, 0.33), concreteMat);
  deckEdge.position.y = -0.04;
  swingGroup.add(deckEdge);

  // Iconic twin vertical blue-white cable-stayed central pylons
  [-0.14, 0.14].forEach((pz) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.92, 0.065), pylonBlueMat);
    leg.position.set(0, 0.44, pz);
    leg.castShadow = true;
    swingGroup.add(leg);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), concreteMat);
    cap.position.set(0, 0.91, pz);
    swingGroup.add(cap);
  });

  const crossBeam1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.34), concreteMat);
  crossBeam1.position.set(0, 0.56, 0);
  swingGroup.add(crossBeam1);

  const crossBeam2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.34), pylonBlueMat);
  crossBeam2.position.set(0, 0.84, 0);
  swingGroup.add(crossBeam2);

  // Stay cables radiating from upper tower to bridge deck
  const cableAnchorsX = [-0.48, -0.34, -0.2, 0.2, 0.34, 0.48];
  const cableHeightsY = [0.85, 0.77, 0.68, 0.68, 0.77, 0.85];
  [-0.14, 0.14].forEach((pz) => {
    cableAnchorsX.forEach((ax, i) => {
      addOrientedCylinder(
        swingGroup,
        new THREE.Vector3(0, cableHeightsY[i], pz),
        new THREE.Vector3(ax, 0.03, pz),
        0.008,
        cableMat,
        6
      );
    });
  });

  // Glowing bridge lamps along edges
  [-0.44, -0.22, 0.22, 0.44].forEach((lx) => {
    [-0.15, 0.15].forEach((lz) => {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), lampMat);
      lamp.position.set(lx, 0.075, lz);
      swingGroup.add(lamp);
    });
  });

  return {
    root,
    update: (t) => {
      // Smoothly demonstrate Han River Bridge's 90-degree swing mechanism
      swingGroup.rotation.y = Math.sin(t * 0.65) * 0.42;
    },
  };
}

function buildCarpDragon(): Landmark3DRig {
  const root = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });
  const marbleMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.32,
    metalness: 0.08,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.28,
    metalness: 0.45,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.2,
    transparent: true,
    opacity: 0.84,
  });

  // Octagonal riverside pool & tiered pedestal
  const pool = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.1, 0.07, 8), darkStoneMat);
  pool.position.y = 0.035;
  pool.receiveShadow = true;
  root.add(pool);

  const poolWater = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 0.04, 8), waterMat);
  poolWater.position.y = 0.06;
  root.add(poolWater);

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.24, 8), stoneMat);
  plinth.position.y = 0.16;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  root.add(plinth);

  const lotusBase = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 0.12, 16), marbleMat);
  lotusBase.position.y = 0.33;
  lotusBase.castShadow = true;
  root.add(lotusBase);

  // Sculpted S-curved ascending white marble body
  const spineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18, 0.42, 0.08),
    new THREE.Vector3(-0.24, 0.72, -0.05),
    new THREE.Vector3(-0.04, 1.05, 0.04),
    new THREE.Vector3(0.14, 1.38, -0.02),
    new THREE.Vector3(0.06, 1.66, 0.1),
  ]);
  const bodyGeo = new THREE.TubeGeometry(spineCurve, 32, 0.16, 14, false);
  const pos = bodyGeo.attributes.position;
  const v = new THREE.Vector3();
  // Taper thickness lightly near bottom tail and neck
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const tNorm = THREE.MathUtils.clamp((v.y - 0.42) / 1.24, 0, 1);
    const scaleXZ = 0.78 + Math.sin(tNorm * Math.PI) * 0.35;
    const center = spineCurve.getPoint(tNorm);
    v.x = center.x + (v.x - center.x) * scaleXZ;
    v.z = center.z + (v.z - center.z) * scaleXZ;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  bodyGeo.computeVertexNormals();
  const bodyMesh = new THREE.Mesh(bodyGeo, marbleMat);
  bodyMesh.castShadow = true;
  root.add(bodyMesh);

  // Carved dorsal fins along spine
  for (let f = 0; f < 6; f++) {
    const p = spineCurve.getPoint(0.22 + f * 0.12);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), marbleMat);
    fin.position.set(p.x - 0.08, p.y + 0.04, p.z - 0.12);
    fin.rotation.x = -0.65;
    fin.rotation.z = 0.25;
    fin.castShadow = true;
    root.add(fin);
  }

  // Flared carp tail at bottom
  const tailLeft = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 5), marbleMat);
  tailLeft.position.set(-0.28, 0.46, 0.14);
  tailLeft.rotation.z = 1.1;
  tailLeft.rotation.y = 0.3;
  tailLeft.scale.set(0.55, 1, 1);
  tailLeft.castShadow = true;
  root.add(tailLeft);

  const tailRight = tailLeft.clone();
  tailRight.position.set(-0.22, 0.43, -0.02);
  tailRight.rotation.y = -0.5;
  root.add(tailRight);

  // Dragon head + golden crown/whiskers at top
  const headGroup = new THREE.Group();
  headGroup.position.set(0.07, 1.69, 0.14);
  headGroup.rotation.x = -0.18;
  root.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 16), marbleMat);
  cranium.scale.set(1, 0.92, 1.25);
  cranium.castShadow = true;
  headGroup.add(cranium);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.22), marbleMat);
  snout.position.set(0, -0.02, 0.16);
  snout.castShadow = true;
  headGroup.add(snout);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
  [-0.1, 0.1].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 10), eyeMat);
    eye.position.set(ex, 0.05, 0.14);
    headGroup.add(eye);

    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.22, 8), goldMat);
    horn.position.set(ex * 1.1, 0.18, -0.05);
    horn.rotation.x = -0.45;
    horn.rotation.z = -ex * 1.4;
    headGroup.add(horn);
  });

  // Pearl & animated water spray droplets
  const sprayDrops: THREE.Mesh[] = [];
  const sprayCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.07, 1.65, 0.36),
    new THREE.Vector3(0.08, 1.52, 0.62),
    new THREE.Vector3(0.1, 0.95, 0.78),
    new THREE.Vector3(0.11, 0.12, 0.84),
  ]);
  for (let i = 0; i < 12; i++) {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), waterMat);
    root.add(drop);
    sprayDrops.push(drop);
  }

  return {
    root,
    update: (t) => {
      sprayDrops.forEach((drop, idx) => {
        const u = ((t * 0.9 + idx / sprayDrops.length) % 1);
        const pt = sprayCurve.getPoint(u);
        drop.position.copy(pt);
        const s = 0.65 + Math.sin(u * Math.PI) * 0.6;
        drop.scale.setScalar(s);
      });
    },
  };
}

function buildDragonBridge(): Landmark3DRig {
  const root = new THREE.Group();

  const riverMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25 });
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
  const deckTrimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.28,
    metalness: 0.5,
  });
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xef4444,
    emissiveIntensity: 0.95,
    roughness: 0.25,
    transparent: true,
    opacity: 0.88,
  });

  const river = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.16, 0.04, 48), riverMat);
  river.position.y = 0.02;
  river.receiveShadow = true;
  root.add(river);

  // Bridge deck + supporting piers
  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.07, 0.34), roadMat);
  deck.position.y = 0.32;
  deck.castShadow = true;
  deck.receiveShadow = true;
  root.add(deck);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.03, 0.38), deckTrimMat);
  trim.position.y = 0.28;
  root.add(trim);

  [-0.78, -0.26, 0.26, 0.78].forEach((px) => {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.26, 0.3), deckTrimMat);
    pier.position.set(px, 0.15, 0);
    pier.castShadow = true;
    root.add(pier);
  });

  // Iconic undulating golden steel dragon spine arch
  const dragonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.96, 0.38, 0),
    new THREE.Vector3(-0.72, 0.62, 0),
    new THREE.Vector3(-0.46, 0.32, 0),
    new THREE.Vector3(-0.16, 0.76, 0),
    new THREE.Vector3(0.16, 0.32, 0),
    new THREE.Vector3(0.46, 0.72, 0),
    new THREE.Vector3(0.74, 0.36, 0),
    new THREE.Vector3(0.92, 0.68, 0),
  ]);
  const spine = new THREE.Mesh(new THREE.TubeGeometry(dragonCurve, 56, 0.055, 12, false), goldMat);
  spine.castShadow = true;
  root.add(spine);

  // Twin side arch ribs for authentic truss silhouette
  [-0.07, 0.07].forEach((dz) => {
    const ribCurve = new THREE.CatmullRomCurve3(
      dragonCurve.points.map((p) => new THREE.Vector3(p.x, p.y - 0.02, dz))
    );
    const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 48, 0.022, 8, false), goldMat);
    root.add(rib);
  });

  // Golden Dragon Head facing +X
  const headGroup = new THREE.Group();
  headGroup.position.set(0.96, 0.72, 0);
  headGroup.rotation.z = -0.15;
  root.add(headGroup);

  const headBlock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.2), goldMat);
  headBlock.castShadow = true;
  headGroup.add(headBlock);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.15), goldMat);
  snout.position.set(0.16, -0.02, 0);
  headGroup.add(snout);

  const crest = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 5), goldMat);
  crest.position.set(-0.08, 0.14, 0);
  crest.rotation.z = 0.6;
  headGroup.add(crest);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.7 });
  [-0.08, 0.08].forEach((ez) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
    eye.position.set(0.08, 0.05, ez);
    headGroup.add(eye);
  });

  // Stylized tail fin at -X
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 4), goldMat);
  tail.position.set(-1.02, 0.44, 0);
  tail.rotation.z = 0.85;
  root.add(tail);

  // Subtle animated fire breath glow spheres at the dragon mouth
  const firePuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.05 + i * 0.015, 10, 10), flameMat);
    root.add(puff);
    firePuffs.push(puff);
  }

  return {
    root,
    update: (t) => {
      const cycle = (t * 0.7) % 1;
      firePuffs.forEach((puff, idx) => {
        const u = (cycle + idx * 0.16) % 1;
        puff.position.set(1.16 + u * 0.42, 0.67 + Math.sin(u * Math.PI) * 0.12, 0);
        const s = Math.sin(u * Math.PI) * 1.15;
        puff.scale.setScalar(Math.max(0.01, s));
      });
    },
  };
}

function buildLinhUng(): Landmark3DRig {
  const root = new THREE.Group();

  const hillMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.8 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.75 });
  const lotusMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.45 });
  const marbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.25,
    metalness: 0.04,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.5,
  });

  // Layered green Son Tra hillside base
  const hillBase = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.08, 0.22, 24), hillMat);
  hillBase.position.y = 0.11;
  hillBase.receiveShadow = true;
  hillBase.castShadow = true;
  root.add(hillBase);

  const stoneTerrace = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.66, 0.18, 16), rockMat);
  stoneTerrace.position.y = 0.29;
  stoneTerrace.castShadow = true;
  root.add(stoneTerrace);

  // Foliage clusters around slope
  const treePositions = [
    [-0.68, 0.24, 0.34],
    [0.66, 0.25, 0.3],
    [-0.58, 0.26, -0.48],
    [0.54, 0.24, -0.45],
    [0.05, 0.24, -0.72],
  ];
  treePositions.forEach(([tx, ty, tz], idx) => {
    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.16 + (idx % 2) * 0.04, 1),
      hillMat
    );
    bush.position.set(tx, ty, tz);
    bush.castShadow = true;
    root.add(bush);
  });

  // Multi-petal lotus pedestal
  const lotusCore = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.16, 16), lotusMat);
  lotusCore.position.y = 0.46;
  lotusCore.castShadow = true;
  root.add(lotusCore);

  for (let p = 0; p < 12; p++) {
    const angle = (p / 12) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), lotusMat);
    petal.scale.set(0.75, 1.35, 0.45);
    petal.position.set(Math.cos(angle) * 0.3, 0.47, Math.sin(angle) * 0.3);
    petal.lookAt(Math.cos(angle) * 0.7, 0.58, Math.sin(angle) * 0.7);
    root.add(petal);
  }

  // Serene white marble Lady Buddha Lathe silhouette
  const robePoints = [
    new THREE.Vector2(0.0, 0),
    new THREE.Vector2(0.28, 0),
    new THREE.Vector2(0.26, 0.25),
    new THREE.Vector2(0.21, 0.65),
    new THREE.Vector2(0.18, 0.95),
    new THREE.Vector2(0.21, 1.08),
    new THREE.Vector2(0.14, 1.18),
    new THREE.Vector2(0.07, 1.22),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(robePoints, 24), marbleMat);
  body.position.y = 0.54;
  body.castShadow = true;
  root.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 16), marbleMat);
  head.position.y = 1.84;
  head.castShadow = true;
  root.add(head);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.12, 12), marbleMat);
  crown.position.y = 1.96;
  root.add(crown);

  // Arms & nectar vase
  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.22, 6, 10), marbleMat);
  leftArm.position.set(-0.18, 1.5, 0.08);
  leftArm.rotation.z = 0.38;
  leftArm.rotation.x = -0.35;
  root.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.22, 6, 10), marbleMat);
  rightArm.position.set(0.17, 1.54, 0.06);
  rightArm.rotation.z = -0.48;
  rightArm.rotation.x = -0.25;
  root.add(rightArm);

  const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.11, 10), goldMat);
  vase.position.set(-0.14, 1.41, 0.2);
  root.add(vase);

  // Golden Halo ring behind head
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 10, 32), goldMat);
  halo.position.set(0, 1.85, -0.09);
  root.add(halo);

  return {
    root,
    update: (t) => {
      const pulse = 1 + Math.sin(t * 2.2) * 0.04;
      halo.scale.setScalar(pulse);
    },
  };
}

function buildAdminCenter(): Landmark3DRig {
  const root = new THREE.Group();

  const plazaMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.16,
    metalness: 0.42,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.15,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });

  // Coastal plaza podium
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.92, 0.1, 32), plazaMat);
  plaza.position.y = 0.05;
  plaza.receiveShadow = true;
  root.add(plaza);

  const podium = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.24, 24), ringMat);
  podium.position.y = 0.22;
  podium.castShadow = true;
  root.add(podium);

  // Iconic corn-cob / lighthouse bulging-then-tapering profile
  const profile = [
    new THREE.Vector2(0.0, 0),
    new THREE.Vector2(0.28, 0),
    new THREE.Vector2(0.37, 0.42),
    new THREE.Vector2(0.39, 0.8),
    new THREE.Vector2(0.32, 1.18),
    new THREE.Vector2(0.2, 1.5),
    new THREE.Vector2(0.08, 1.66),
    new THREE.Vector2(0.0, 1.66),
  ];
  const towerGlass = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), glassMat);
  towerGlass.position.y = 0.32;
  towerGlass.castShadow = true;
  root.add(towerGlass);

  // Horizontal white structural rings wrapping the corn-cob tower
  const ringHeights = [0.22, 0.45, 0.68, 0.92, 1.15, 1.36, 1.54];
  const ringRadii = [0.34, 0.385, 0.395, 0.375, 0.325, 0.255, 0.165];
  ringHeights.forEach((ry, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(ringRadii[i], 0.016, 8, 28), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.32 + ry;
    root.add(ring);
  });

  // Lighthouse spire & pulsing beacon orb
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.04, 0.26, 10), ringMat);
  spire.position.y = 2.08;
  root.add(spire);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 12), beaconMat);
  beacon.position.y = 2.22;
  root.add(beacon);

  return {
    root,
    update: (t) => {
      beaconMat.emissiveIntensity = 0.6 + Math.sin(t * 3.4) * 0.55;
      towerGlass.rotation.y = t * 0.15;
    },
  };
}

function buildBanCoPeak(): Landmark3DRig {
  const root = new THREE.Group();

  const cragMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.8 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 });
  const boardTex = createChessboardTexture();
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.45 });
  const robeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 });
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    transparent: true,
    opacity: 0.78,
  });

  // Mountain peak rock mound
  const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 1.05, 0.32, 10), cragMat);
  peak.position.y = 0.16;
  peak.receiveShadow = true;
  peak.castShadow = true;
  root.add(peak);

  [
    [-0.65, 0.2, 0.4],
    [0.62, 0.22, -0.32],
    [-0.42, 0.18, -0.62],
  ].forEach(([rx, ry, rz]) => {
    const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), cragMat);
    boulder.position.set(rx, ry, rz);
    boulder.castShadow = true;
    root.add(boulder);

    const shrub = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mossMat);
    shrub.position.set(rx * 0.82, ry + 0.14, rz * 0.82);
    root.add(shrub);
  });

  // Stone Chess Table
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.38, 12), cragMat);
  pedestal.position.y = 0.5;
  pedestal.castShadow = true;
  root.add(pedestal);

  const tabletop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 0.68), [
    marbleMat,
    marbleMat,
    boardMat,
    marbleMat,
    marbleMat,
    marbleMat,
  ]);
  tabletop.position.y = 0.72;
  tabletop.castShadow = true;
  tabletop.receiveShadow = true;
  root.add(tabletop);

  // Miniature chess pieces
  const whitePieceMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
  const blackPieceMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 });
  const pieces = [
    [-0.14, -0.1, true],
    [-0.04, 0.04, true],
    [0.14, 0.12, false],
    [0.05, -0.06, false],
    [-0.12, 0.14, false],
  ] as const;
  pieces.forEach(([px, pz, isWhite]) => {
    const piece = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.036, 0.09, 10),
      isWhite ? whitePieceMat : blackPieceMat
    );
    piece.position.set(px, 0.8, pz);
    piece.castShadow = true;
    root.add(piece);
  });

  // Stone stools + stylized Fairy Elder statue
  [-0.56, 0.56].forEach((sx) => {
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.22, 12), marbleMat);
    stool.position.set(sx, 0.42, 0);
    stool.castShadow = true;
    root.add(stool);
  });

  const elderGroup = new THREE.Group();
  elderGroup.position.set(-0.56, 0.54, 0);
  root.add(elderGroup);
  const elderRobe = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.48, 14), robeMat);
  elderRobe.position.y = 0.24;
  elderRobe.castShadow = true;
  elderGroup.add(elderRobe);
  const elderHead = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), skinMat);
  elderHead.position.y = 0.53;
  elderHead.castShadow = true;
  elderGroup.add(elderHead);
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 8), marbleMat);
  beard.position.set(0.06, 0.42, 0);
  beard.rotation.z = 2.6;
  elderGroup.add(beard);

  // Orbiting mountain clouds
  const clouds: THREE.Group[] = [];
  for (let c = 0; c < 3; c++) {
    const cg = new THREE.Group();
    const p1 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), cloudMat);
    const p2 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), cloudMat);
    p2.position.set(0.12, -0.02, 0.04);
    cg.add(p1, p2);
    cg.castShadow = false;
    root.add(cg);
    clouds.push(cg);
  }

  return {
    root,
    update: (t) => {
      clouds.forEach((cg, idx) => {
        const a = t * 0.35 + (idx * Math.PI * 2) / 3;
        cg.position.set(Math.cos(a) * 0.92, 0.48 + idx * 0.18 + Math.sin(t + idx) * 0.04, Math.sin(a) * 0.92);
      });
    },
  };
}

function buildGoldenBridge(): Landmark3DRig {
  const root = new THREE.Group();

  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });
  const graniteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
  const mossStoneMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
  const goldDeckMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.32,
    metalness: 0.45,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    roughness: 0.25,
    metalness: 0.55,
  });
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    transparent: true,
    opacity: 0.8,
  });

  // Forested Ba Na hillside base
  const mountain = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.22, 24), ridgeMat);
  mountain.position.y = 0.11;
  mountain.receiveShadow = true;
  root.add(mountain);

  // Sweeping curved Golden Bridge walkway arc
  const bridgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.05, 0.84, 0.38),
    new THREE.Vector3(-0.55, 0.94, 0.0),
    new THREE.Vector3(0.0, 0.98, -0.14),
    new THREE.Vector3(0.55, 0.94, 0.0),
    new THREE.Vector3(1.05, 0.84, 0.38),
  ]);

  const segCount = 24;
  for (let i = 0; i < segCount; i++) {
    const u0 = i / segCount;
    const u1 = (i + 1) / segCount;
    const p0 = bridgeCurve.getPoint(u0);
    const p1 = bridgeCurve.getPoint(u1);
    const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
    const tangent = new THREE.Vector3().subVectors(p1, p0);
    const len = tangent.length() + 0.025;

    const seg = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.26), goldDeckMat);
    seg.position.copy(mid);
    seg.rotation.y = Math.atan2(-tangent.z, tangent.x);
    seg.castShadow = true;
    seg.receiveShadow = true;
    root.add(seg);

    // Side golden railings
    if (i % 2 === 0) {
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize().multiplyScalar(0.11);
      [normal, normal.clone().negate()].forEach((n) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 6), railMat);
        post.position.copy(mid).add(n);
        post.position.y += 0.07;
        root.add(post);
      });
    }
  }

  // Two Giant Weathered Stone Hands emerging from mountain slope cradling the bridge
  const buildStoneHand = (hx: number, hz: number, mirrorX: number) => {
    const handGroup = new THREE.Group();
    handGroup.position.set(hx, 0.2, hz);
    root.add(handGroup);

    // Wrist / forearm emerging from mountain
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.62, 12), mossStoneMat);
    wrist.position.set(0, 0.26, 0.08);
    wrist.rotation.x = -0.18;
    wrist.castShadow = true;
    handGroup.add(wrist);

    // Palm cradling bridge underside
    const palm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), graniteMat);
    palm.scale.set(1.25, 0.72, 0.95);
    palm.position.set(0, 0.6, -0.02);
    palm.castShadow = true;
    handGroup.add(palm);

    // 5 curved stone fingers gripping around the walkway
    const fingerOffsets = [-0.14, -0.06, 0.02, 0.1, 0.18];
    fingerOffsets.forEach((fx, idx) => {
      const len = idx === 2 ? 0.28 : 0.23;
      const finger = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.042, len, 6, 8),
        idx % 2 === 0 ? graniteMat : mossStoneMat
      );
      finger.position.set(fx * mirrorX, 0.75, -0.15 + (idx === 4 ? 0.16 : 0));
      finger.rotation.x = idx === 4 ? 0.5 : 0.72;
      finger.rotation.z = -fx * 0.6 * mirrorX;
      finger.castShadow = true;
      handGroup.add(finger);
    });
  };

  buildStoneHand(-0.46, 0.02, 1);
  buildStoneHand(0.46, 0.02, -1);

  // Drifting Ba Na mist clouds
  const clouds: THREE.Mesh[] = [];
  for (let c = 0; c < 5; c++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.14 + (c % 2) * 0.05, 10, 8), cloudMat);
    puff.scale.set(1.5, 0.7, 1.1);
    root.add(puff);
    clouds.push(puff);
  }

  return {
    root,
    update: (t) => {
      clouds.forEach((puff, idx) => {
        const span = 2.4;
        const x = (((t * 0.22 + idx * 0.5) % 1) - 0.5) * span;
        const z = 0.28 + Math.sin(idx * 2.1) * 0.34;
        const y = 0.42 + (idx % 3) * 0.16 + Math.sin(t * 1.1 + idx) * 0.03;
        puff.position.set(x, y, z);
      });
    },
  };
}

export function createLandmark3D(id: LandmarkArtId): Landmark3DRig {
  let rig: Landmark3DRig;
  switch (id) {
    case 'han_bridge':
      rig = buildHanBridge();
      break;
    case 'carp_dragon':
      rig = buildCarpDragon();
      break;
    case 'dragon_bridge':
      rig = buildDragonBridge();
      break;
    case 'linh_ung':
      rig = buildLinhUng();
      break;
    case 'admin_center':
      rig = buildAdminCenter();
      break;
    case 'ban_co_peak':
      rig = buildBanCoPeak();
      break;
    case 'golden_bridge':
      rig = buildGoldenBridge();
      break;
  }
  enableShadows(rig.root);
  return rig;
}
