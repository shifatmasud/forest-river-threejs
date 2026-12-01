import * as THREE from 'three';
import {
  SUN_DIRECTION,
  REAL_SCANS,
  getTerrainHeight,
  getRiverCenterX,
  getRiverHalfWidth,
  createRng,
} from './assets.js';

// =========================================================================
// REAL-DATA BOTANICAL 3D TREE REMODELING
//   - Smooth Catmull-Rom 3D spline trunks & multi-order arching boughs
//   - Leonardo da Vinci cross-section area conservation (r_p^2 ~= sum r_c^2)
//   - Embedded flared branch collars (zero pinched/disconnected V-seams!)
//   - 3D organic bark fissure & root buttress radial vertex displacement
//   - Real Poly Haven bark_willow diffuse/normal PBR + serrated real-textured
//     dense broadleaf canopy crowns
// =========================================================================

function createBotanicalCanopyTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const rng = createRng(91831);

  // Fine dark woody twigs radiating organically
  ctx.strokeStyle = '#281d12';
  ctx.lineCap = 'round';
  for (let t = 0; t < 16; t++) {
    const ang = (t / 16) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const len = 100 + rng() * 125;
    ctx.lineWidth = 2.2 - (t % 3) * 0.4;
    const mx = size * 0.5 + Math.cos(ang + 0.22) * len * 0.52;
    const my = size * 0.5 + Math.sin(ang + 0.22) * len * 0.52;
    const ex = size * 0.5 + Math.cos(ang) * len;
    const ey = size * 0.5 + Math.sin(ang) * len;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.5);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();
  }

  // Dense overlapping serrated deciduous leaves in natural sprigs
  const sprigCenters = 32;
  for (let s = 0; s < sprigCenters; s++) {
    const sr = Math.pow(rng(), 0.65) * 165;
    const sa = (s / sprigCenters) * Math.PI * 2 + (rng() - 0.5) * 0.4;
    const sx = size * 0.5 + Math.cos(sa) * sr;
    const sy = size * 0.5 + Math.sin(sa) * sr;
    const subLeaves = 26;

    for (let i = 0; i < subLeaves; i++) {
      const lr = Math.pow(rng(), 0.55) * 58;
      const la = rng() * Math.PI * 2.0;
      const cx = sx + Math.cos(la) * lr;
      const cy = sy + Math.sin(la) * lr;
      if (Math.hypot(cx - size * 0.5, cy - size * 0.5) > 236) continue;

      const outT = Math.min(1.0, Math.hypot(cx - size * 0.5, cy - size * 0.5) / 228);
      // Taper outer rim leaves smaller & airier so billboard silhouettes melt organically into neighbors
      const rimScale = 1.0 - Math.pow(outT, 2.2) * 0.42;
      const leafLen = (9.5 + rng() * 11.5) * rimScale;
      const leafWid = leafLen * (0.44 + rng() * 0.16);
      const rot = la + (rng() - 0.5) * 0.9;
      const R = Math.round(24 + outT * 62 + (rng() - 0.5) * 18);
      const G = Math.round(42 + outT * 64 + (rng() - 0.5) * 18);
      const B = Math.round(14 + outT * 18 + (rng() - 0.5) * 10);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);

      const grad = ctx.createLinearGradient(-leafLen * 0.4, 0, leafLen * 0.6, 0);
      grad.addColorStop(0, `rgb(${Math.max(12, R - 16)}, ${Math.max(20, G - 20)}, ${Math.max(6, B - 6)})`);
      grad.addColorStop(0.55, `rgb(${R}, ${G}, ${B})`);
      grad.addColorStop(1, `rgb(${Math.min(220, R + 32)}, ${Math.min(224, G + 26)}, ${Math.min(108, B + 10)})`);

      // Serrated toothed deciduous leaf silhouette
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-leafLen * 0.48, 0);
      const teeth = 5;
      for (let th = 1; th <= teeth; th++) {
        const u = th / teeth;
        const env = Math.sin(Math.pow(u, 0.72) * Math.PI);
        const xTip = -leafLen * 0.46 + u * leafLen * 0.96;
        const xVal = xTip - leafLen * 0.08;
        ctx.lineTo(xVal, -leafWid * env * 0.78);
        ctx.lineTo(xTip, -leafWid * env * (1.06 + (th % 2) * 0.12));
      }
      ctx.lineTo(leafLen * 0.58, 0);
      for (let th = teeth; th >= 1; th--) {
        const u = th / teeth;
        const env = Math.sin(Math.pow(u, 0.72) * Math.PI);
        const xTip = -leafLen * 0.46 + u * leafLen * 0.96;
        const xVal = xTip - leafLen * 0.08;
        ctx.lineTo(xTip, leafWid * env * (1.06 + (th % 2) * 0.12));
        ctx.lineTo(xVal, leafWid * env * 0.78);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(${Math.min(255, R + 32)}, ${Math.min(255, G + 36)}, ${Math.min(140, B + 16)}, 0.40)`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-leafLen * 0.44, 0);
      ctx.lineTo(leafLen * 0.44, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Bleed-fill transparent alpha=0 pixels with dark forest olive (40, 62, 24) via DataTexture
  // so Canvas2D premultiplication never zeroes RGB and mipmapping never produces alpha halos during camera motion
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const i = (py * size + px) * 4;
      const rNorm = Math.hypot(px - size * 0.5, py - size * 0.5) / (size * 0.5);
      // Smooth radial feather on outer 20% so individual billboard boundaries disappear when overlapping
      const radMask = rNorm < 0.78 ? 1.0 : Math.max(0.0, 1.0 - (rNorm - 0.78) / 0.22);
      const a = Math.round(d[i + 3] * (0.28 + 0.72 * radMask));
      d[i + 3] = a;
      if (a === 0) {
        d[i] = 40;
        d[i + 1] = 62;
        d[i + 2] = 24;
      } else if (a < 180) {
        const k = a / 180;
        d[i] = Math.round(40 + (d[i] - 40) * k);
        d[i + 1] = Math.round(62 + (d[i + 1] - 62) * k);
        d[i + 2] = Math.round(24 + (d[i + 2] - 24) * k);
      }
    }
  }
  const tex = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  tex.flipY = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.premultiplyAlpha = false;
  tex.needsUpdate = true;
  return tex;
}

// Camera-facing volumetric leaf-tuft cluster: 5 sub-cluster billboards per instance (10 tris total!)
// Every alpha-cut leaf plane ALWAYS faces the camera (zero edge-on slices from any 360° orbit angle!)
// while retaining 3D spherical canopy-lobe normals for volumetric sunlit shading.
function build3DLeafClusterGeo() {
  const positions = [], normals = [], uvs = [], corners = [], indices = [];
  const rng = createRng(44113);
  const cardCount = 2;
  const golden = 2.39996323;

  const quadCorners = [
    [-1, -1], [1, -1], [1, 1], [-1, 1],
  ];
  const quadUvs = [
    [0, 0], [1, 0], [1, 1], [0, 1],
  ];

  for (let i = 0; i < cardCount; i++) {
    const t = i / (cardCount - 1);
    const phi = Math.acos(1.0 - 1.52 * t);
    const theta = i * golden + (rng() - 0.5) * 0.55;
    const rad = i === 0 ? 0.10 : (0.26 + rng() * 0.42);
    const cx = Math.sin(phi) * Math.cos(theta) * rad * 1.18;
    const cy = Math.cos(phi) * rad * 0.88;
    const cz = Math.sin(phi) * Math.sin(theta) * rad * 1.18;

    const halfSize = 0.64 + rng() * 0.18;
    const roll = rng() * Math.PI * 2.0;
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const base = positions.length / 3;
    const n = new THREE.Vector3();

    for (let k = 0; k < 4; k++) {
      const qx = quadCorners[k][0];
      const qy = quadCorners[k][1];
      // Pre-rotated 2D billboard corner offset in view-plane space
      const rx = (qx * cr - qy * sr) * halfSize;
      const ry = (qx * sr + qy * cr) * halfSize;
      // Store sub-cluster 3D center in position; vertex shader expands along camera right/up
      positions.push(cx, cy, cz);
      corners.push(rx, ry);
      // Outward 3D canopy-sphere normal for volumetric shading
      n.set(cx + qx * 0.35, cy + qy * 0.35 + 0.52, cz).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(quadUvs[k][0], quadUvs[k][1]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aCorner', new THREE.Float32BufferAttribute(corners, 2));
  geo.setIndex(indices);
  return geo;
}

// Smooth Catmull-Rom 3D organic bark tube with parallel-transport framing (zero twist kinks!),
// root buttress fluting at base, embedded collar flare at branch junctions, and radial bark fissures
function pushOrganicSplineLimb(positions, normals, uvs, indices, ctrlPts, rStart, rEnd, rings, radialSegs, opts = {}) {
  const { isTrunk = false, collarFlare = 1.0, seed = 0.0, vRepeat = 1.0 } = opts;
  const curve = new THREE.CatmullRomCurve3(ctrlPts, false, 'centripetal', 0.5);
  const sampled = curve.getPoints(rings);

  const baseVert = positions.length / 3;
  const tangents = [];
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    tangents.push(curve.getTangent(t).normalize());
  }

  // Parallel-transport frame (Bishop frame) eliminates sudden twists on curving boughs
  const up = new THREE.Vector3(0, 1, 0);
  const alt = new THREE.Vector3(1, 0, 0);
  const ref = Math.abs(tangents[0].dot(up)) > 0.92 ? alt : up;
  let norm = new THREE.Vector3().crossVectors(tangents[0], ref).normalize();
  let binorm = new THREE.Vector3().crossVectors(tangents[0], norm).normalize();
  const rotAxis = new THREE.Vector3();
  const qStep = new THREE.Quaternion();

  let accumLen = 0.0;
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const p = sampled[r];
    if (r > 0) {
      accumLen += p.distanceTo(sampled[r - 1]);
      rotAxis.crossVectors(tangents[r - 1], tangents[r]);
      const sinA = rotAxis.length();
      if (sinA > 1e-5) {
        rotAxis.divideScalar(sinA);
        const cosA = Math.max(-1, Math.min(1, tangents[r - 1].dot(tangents[r])));
        qStep.setFromAxisAngle(rotAxis, Math.atan2(sinA, cosA));
        norm.applyQuaternion(qStep).normalize();
        binorm.crossVectors(tangents[r], norm).normalize();
      }
    }

    // Allometric exponential taper (realistic biological tapering, thicker near base/collar)
    let rad = rStart * Math.pow(Math.max(0.08, rEnd / Math.max(rStart, 0.01)), Math.pow(t, 0.88));
    // Smooth embedded branch collar flare right at t = 0..0.18
    if (collarFlare > 1.0 && t < 0.22) {
      const cf = Math.pow(1.0 - t / 0.22, 2.0);
      rad *= (1.0 + (collarFlare - 1.0) * cf);
    }
    // Natural organic root buttress flare only in the bottom 16% of main trunks
    const rootEnv = isTrunk ? Math.pow(Math.max(0.0, 1.0 - t / 0.16), 2.0) : 0.0;

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const ang = u * Math.PI * 2.0;
      const ca = Math.cos(ang), sa = Math.sin(ang);

      // 3D bark fissure ridges & gnarly root buttresses displaced directly on the mesh!
      const buttress = rootEnv * (0.28 + 0.26 * Math.sin(ang * 5.0 + seed) + 0.16 * Math.cos(ang * 3.0 - seed * 1.4));
      const barkGroove = (0.045 * Math.sin(ang * 6.0 + accumLen * 0.55 + seed) + 0.025 * Math.cos(ang * 11.0 - accumLen * 1.1)) * (1.0 - t * 0.45);
      const localRad = rad * (1.0 + buttress + barkGroove);

      const nx = norm.x * ca + binorm.x * sa;
      const ny = norm.y * ca + binorm.y * sa;
      const nz = norm.z * ca + binorm.z * sa;

      positions.push(p.x + nx * localRad, p.y + ny * localRad, p.z + nz * localRad);
      normals.push(nx, ny, nz);
      uvs.push(u * 2.6, accumLen * 0.65 * vRepeat);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = baseVert + r * stride + s;
      const b = baseVert + (r + 1) * stride + s;
      const c = baseVert + (r + 1) * stride + (s + 1);
      const d = baseVert + r * stride + (s + 1);
      indices.push(a, b, d, d, b, c);
    }
  }
  return { curve, sampled };
}

export function createForestCanopy(sunDir) {
  const group = new THREE.Group();
  const rng = createRng(4129);

  const windUniforms = {
    uTime: { value: 0.0 },
    uWindAmp: { value: 0.13 },
  };

  const tPos = [], tNor = [], tUv = [], tIdx = [];
  const canopySlots = [];

  // Real-life allometric branching tree builder (Leonardo da Vinci area conservation + continuous splines)
  function addRealForestTree(x, z, height, baseRad, leanX, leanZ, isHero, isFar) {
    const groundY = getTerrainHeight(x, z) - 0.50;
    const seed = x * 1.37 + z * 0.91;
    const towardRiver = x < getRiverCenterX(z) ? 1.0 : -1.0;

    // Order 0: Continuous curved main trunk extending all the way into the upper crown (78% height)
    // so there is NEVER an abrupt chopped-off Y-seam!
    const trunkTopH = height * (0.76 + rng() * 0.10);
    const trunkCtrl = [
      new THREE.Vector3(x, groundY, z),
      new THREE.Vector3(x + leanX * 0.28 + Math.sin(seed) * 0.22, groundY + trunkTopH * 0.28, z + leanZ * 0.25),
      new THREE.Vector3(x + leanX * 0.62 - Math.cos(seed) * 0.26, groundY + trunkTopH * 0.60, z + leanZ * 0.60 + Math.sin(seed * 1.4) * 0.22),
      new THREE.Vector3(x + leanX * 1.05 + Math.sin(seed * 2.1) * 0.35, groundY + trunkTopH, z + leanZ * 1.05),
    ];
    const trunkRings = isFar ? 4 : isHero ? 9 : 6;
    const trunkRadSegs = isFar ? 4 : isHero ? 8 : 5;
    const { curve: trunkCurve } = pushOrganicSplineLimb(
      tPos, tNor, tUv, tIdx,
      trunkCtrl,
      baseRad,
      baseRad * 0.24,
      trunkRings,
      trunkRadSegs,
      { isTrunk: true, seed, vRepeat: isFar ? 0.75 : 1.15 }
    );

    // Order 1: Sweeping curved primary scaffold boughs emerging smoothly from embedded collars along 42%..86% trunk
    const boughCount = isFar ? 2 : isHero ? 5 : 3;
    for (let b = 0; b < boughCount; b++) {
      const bt = isFar ? (0.58 + b * 0.24) : (0.44 + (b / Math.max(1, boughCount - 1)) * 0.42 + (rng() - 0.5) * 0.05);
      const tClamped = Math.max(0.38, Math.min(0.90, bt));
      const pAttach = trunkCurve.getPoint(tClamped);
      const tAttach = trunkCurve.getTangent(tClamped);
      const parentRadAtAttach = baseRad * Math.pow(0.24, Math.pow(tClamped, 0.88));

      // Leonardo da Vinci area-conserving bough radius (~0.52-0.64x parent radius at attachment)
      const bRadStart = parentRadAtAttach * (0.52 + rng() * 0.12);
      const reachRiver = (!isFar && b === 0);
      const bYaw = reachRiver
        ? (towardRiver > 0 ? (Math.PI * 0.5 + (rng() - 0.5) * 0.65) : (-Math.PI * 0.5 + (rng() - 0.5) * 0.65))
        : ((b / boughCount) * Math.PI * 2.0 + seed + rng() * 0.7);

      const dirX = Math.sin(bYaw), dirZ = Math.cos(bYaw);
      const bLen = (isFar ? 2.4 : isHero ? (3.2 + rng() * 2.2) : (2.5 + rng() * 1.6)) * (reachRiver ? 1.05 : 0.95);
      // Natural upward sweep then graceful outward arch (never a straight horizontal stick!)
      const pStart = pAttach.clone().addScaledVector(tAttach, -parentRadAtAttach * 0.35);
      const pMid1 = pAttach.clone().add(new THREE.Vector3(dirX * bLen * 0.34, bLen * (0.34 + rng() * 0.14), dirZ * bLen * 0.34));
      const pMid2 = pAttach.clone().add(new THREE.Vector3(dirX * bLen * 0.72 + (rng() - 0.5) * 0.5, bLen * (0.58 + rng() * 0.18), dirZ * bLen * 0.72 + (rng() - 0.5) * 0.5));
      const pTip  = pAttach.clone().add(new THREE.Vector3(dirX * bLen + (rng() - 0.5) * 0.6, bLen * (0.68 + rng() * 0.22), dirZ * bLen + (rng() - 0.5) * 0.6));

      const { curve: boughCurve } = pushOrganicSplineLimb(
        tPos, tNor, tUv, tIdx,
        [pStart, pMid1, pMid2, pTip],
        bRadStart,
        bRadStart * 0.20,
        isFar ? 4 : 6,
        isFar ? 4 : 5,
        { collarFlare: 1.26, seed: seed + b * 2.3, vRepeat: 0.9 }
      );

      // Order 2: Curved secondary sub-limb forking naturally off primary bough (hero trees)
      if (isHero) {
        const subPt = boughCurve.getPoint(0.55);
        const sYaw = bYaw + (b % 2 === 0 ? 0.68 : -0.68) + (rng() - 0.5) * 0.35;
        const sLen = 1.8 + rng() * 1.4;
        const sMid = subPt.clone().add(new THREE.Vector3(Math.sin(sYaw) * sLen * 0.5, sLen * 0.42, Math.cos(sYaw) * sLen * 0.5));
        const sTip = subPt.clone().add(new THREE.Vector3(Math.sin(sYaw) * sLen, sLen * 0.65, Math.cos(sYaw) * sLen));
        pushOrganicSplineLimb(
          tPos, tNor, tUv, tIdx,
          [subPt, sMid, sTip],
          bRadStart * 0.46,
          bRadStart * 0.12,
          4, 4,
          { collarFlare: 1.22, seed: seed + b * 4.1, vRepeat: 0.7 }
        );
        const inSkyNotchS = (sTip.y > 7.2 && sTip.z > -12.0 && Math.abs(sTip.x - getRiverCenterX(sTip.z)) < 4.4);
        if (!inSkyNotchS) {
          canopySlots.push({
            x: sTip.x, y: sTip.y + 0.25, z: sTip.z,
            scale: 2.55 * (0.88 + rng() * 0.32),
            sunLit: x > 0 ? 1.0 : 0.64,
            priority: 5,
          });
        }
      }

      // Billowy shaped leaf crowns enveloping the primary bough tips & mid-crown
      const inSkyNotchTip = (pTip.y > 7.4 && pTip.z > -12.0 && Math.abs(pTip.x - getRiverCenterX(pTip.z)) < 4.5);
      if (!inSkyNotchTip) {
        canopySlots.push({
          x: pTip.x, y: pTip.y + 0.2, z: pTip.z,
          scale: (isHero ? 3.05 : isFar ? 2.55 : 2.35) * (0.88 + rng() * 0.34),
          sunLit: x > 0 ? 1.0 : 0.68,
          priority: isHero ? 5 : 2,
        });
      }
      if (!isFar) {
        const inSkyNotchMid = (pMid2.y > 7.4 && pMid2.z > -12.0 && Math.abs(pMid2.x - getRiverCenterX(pMid2.z)) < 4.4);
        if (!inSkyNotchMid) {
          canopySlots.push({
            x: pMid2.x, y: pMid2.y + 0.3, z: pMid2.z,
            scale: (isHero ? 2.75 : 2.25) * (0.88 + rng() * 0.30),
            sunLit: x > 0 ? 0.96 : 0.58,
            priority: isHero ? 5 : 2,
          });
        }
      }
    }

    // Crown apex clusters seamlessly capping the top of the curved trunk leader
    const apexPt = trunkCurve.getPoint(1.0);
    const inSkyApex = (apexPt.y > 7.5 && apexPt.z > -12.0 && Math.abs(apexPt.x - getRiverCenterX(apexPt.z)) < 4.2);
    if (!inSkyApex) {
      canopySlots.push({
        x: apexPt.x, y: apexPt.y + 0.5, z: apexPt.z,
        scale: (isHero ? 3.25 : 2.95) * (0.90 + rng() * 0.28),
        sunLit: x > 0 ? 1.0 : 0.72,
        priority: isHero ? 5 : 2,
      });
    }
  }

  // Hero left bank trees (stately curved gnarled trunks framing left side & V-notch)
  const heroLeftSpecs = [
    { z: 14.4, off: 1.9, h: 18.2, r: 0.48, lx:  0.65, lz: -0.4 },
    { z: 10.2, off: 2.1, h: 19.6, r: 0.54, lx:  0.90, lz:  0.3 },
    { z:  5.8, off: 2.0, h: 17.2, r: 0.44, lx:  0.55, lz: -0.3 },
    { z:  1.4, off: 2.4, h: 16.5, r: 0.42, lx:  0.80, lz:  0.4 },
    { z: -3.0, off: 2.1, h: 17.2, r: 0.44, lx:  0.70, lz: -0.2 },
    { z: -7.6, off: 2.3, h: 16.0, r: 0.40, lx:  0.60, lz:  0.2 },
    { z: 12.6, off: 4.9, h: 16.0, r: 0.44, lx:  0.40, lz: -0.3 },
    { z:  7.4, off: 5.3, h: 16.6, r: 0.42, lx: -0.30, lz:  0.3 },
    { z:  2.0, off: 5.6, h: 15.4, r: 0.38, lx:  0.40, lz: -0.3 },
    { z: -4.2, off: 5.0, h: 15.0, r: 0.36, lx:  0.30, lz:  0.2 },
    { z: -9.8, off: 4.8, h: 14.8, r: 0.38, lx:  0.30, lz: -0.2 },
  ];
  for (const s of heroLeftSpecs) {
    const cx = getRiverCenterX(s.z);
    const hw = getRiverHalfWidth(s.z);
    addRealForestTree(cx - hw - s.off, s.z, s.h, s.r, s.lx, s.lz, true, false);
  }

  // Hero right bank trees (pulled back at foreground to open the lush mossy rocky bend!)
  const heroRightSpecs = [
    { z: 14.0, off: 4.8, h: 19.2, r: 0.50, lx: -0.90, lz: -0.3 },
    { z:  9.6, off: 4.2, h: 19.8, r: 0.46, lx: -1.10, lz:  0.3 },
    { z:  5.0, off: 3.4, h: 17.8, r: 0.44, lx: -0.80, lz: -0.3 },
    { z:  0.6, off: 2.2, h: 16.8, r: 0.42, lx: -0.80, lz:  0.3 },
    { z: -3.8, off: 2.4, h: 16.2, r: 0.40, lx: -0.70, lz: -0.2 },
    { z: -8.2, off: 2.1, h: 15.8, r: 0.38, lx: -0.60, lz:  0.2 },
    { z: 11.8, off: 6.2, h: 16.2, r: 0.42, lx: -0.40, lz: -0.3 },
    { z:  6.4, off: 5.8, h: 16.4, r: 0.40, lx:  0.30, lz:  0.3 },
    { z:  1.0, off: 5.4, h: 15.2, r: 0.38, lx: -0.40, lz: -0.2 },
    { z: -5.0, off: 5.0, h: 14.8, r: 0.36, lx: -0.30, lz:  0.2 },
    { z: -10.5, off: 4.8, h: 14.6, r: 0.36, lx: -0.30, lz: -0.2 },
  ];
  for (const s of heroRightSpecs) {
    const cx = getRiverCenterX(s.z);
    const hw = getRiverHalfWidth(s.z);
    addRealForestTree(cx + hw + s.off, s.z, s.h, s.r, s.lx, s.lz, true, false);
  }

  // Extra tall cathedral-forest framing trees along left & right midground banks (h = 18.5..24.0m)
  for (let i = 0; i < 14; i++) {
    const side = (i % 2 === 0) ? -1 : 1;
    const z = 14.5 - (i / 14) * 26.0 + (rng() - 0.5) * 1.8;
    const cx = getRiverCenterX(z);
    const hw = getRiverHalfWidth(z);
    const off = 3.2 + rng() * 4.4;
    const x = cx + side * (hw + off);
    const h = 18.8 + rng() * 5.2;
    const r = 0.36 + rng() * 0.18;
    const beforeLen = canopySlots.length;
    addRealForestTree(x, z, h, r, -side * (0.35 + rng() * 0.45), (rng() - 0.5) * 0.35, false, true);
    for (let k = beforeLen; k < canopySlots.length; k++) {
      canopySlots[k].priority = 5;
      canopySlots[k].scale *= 1.24;
    }
  }

  // Dense tall outer-flank woodland trees filling left & right wings (x = ±10..±30m, h = 16.0..23.5m)
  for (let i = 0; i < 62; i++) {
    const side = (i % 2 === 0) ? -1 : 1;
    const z = 16.5 - (i / 62) * 42.0 + (rng() - 0.5) * 2.2;
    const cx = getRiverCenterX(z);
    const hw = getRiverHalfWidth(z);
    const tier = (i >> 1) % 4; // 4 deep woodland bands outward from the banks
    const off = 6.2 + tier * 4.4 + rng() * 3.4;
    const x = cx + side * (hw + off);
    const h = 16.0 + rng() * 7.5;
    const r = 0.28 + rng() * 0.20;
    const beforeLen = canopySlots.length;
    addRealForestTree(x, z, h, r, -side * (0.25 + rng() * 0.45), (rng() - 0.5) * 0.4, false, true);
    for (let k = beforeLen; k < canopySlots.length; k++) {
      canopySlots[k].priority = 4;
      canopySlots[k].scale *= 1.22;
    }
  }

  // Dense tall receding misty forest corridor closing the distant river bend & wide far wings
  for (let i = 0; i < 104; i++) {
    const z = -10.0 - rng() * 40.0;
    const cx = getRiverCenterX(z);
    const hw = getRiverHalfWidth(z);
    const side = (i % 2 === 0) ? -1 : 1;
    const x = z < -22.0
      ? (cx + (rng() - 0.5) * 40.0)
      : (cx + side * (hw + 1.0 + rng() * 21.5));
    const h = 14.5 + rng() * 8.0;
    const r = 0.20 + rng() * 0.22;
    addRealForestTree(x, z, h, r, (rng() - 0.5) * 0.8, (rng() - 0.5) * 0.5, false, true);
  }

  // Foreground-left overhanging dark leafy bough framing the left bank
  const fgLeftZ = 14.8;
  const fgLeftX = getRiverCenterX(fgLeftZ) - getRiverHalfWidth(fgLeftZ) - 1.1;
  canopySlots.push(
    { x: fgLeftX,       y: 3.1, z: fgLeftZ,       scale: 1.50, sunLit: 0.42, priority: 4 },
    { x: fgLeftX + 0.9, y: 3.7, z: fgLeftZ - 0.8, scale: 1.40, sunLit: 0.48, priority: 4 },
    { x: fgLeftX - 0.7, y: 4.2, z: fgLeftZ + 0.5, scale: 1.55, sunLit: 0.38, priority: 4 }
  );

  // Dense grounded woodland bushes & layered forest-floor shrubs along both banks and deep flanks
  for (let i = 0; i < 260; i++) {
    const z = -30.0 + rng() * 47.0;
    const cx = getRiverCenterX(z);
    const hw = getRiverHalfWidth(z);
    const side = (i % 2 === 0) ? -1 : 1;
    const nearBank = (i % 3 === 0);
    const x = z < -20.0
      ? (cx + (rng() - 0.5) * 32.0)
      : (cx + side * (hw + (nearBank ? (1.8 + rng() * 5.2) : (5.5 + rng() * 17.5))));
    const gy = getTerrainHeight(x, z);
    canopySlots.push({
      x,
      y: gy + 0.65 + rng() * 2.5,
      z,
      scale: 1.65 + rng() * 0.92,
      sunLit: side > 0 ? 0.86 : 0.50,
      priority: nearBank ? 4 : 3,
    });
  }

  canopySlots.sort((a, b) => (b.priority || 0) - (a.priority || 0));

  const trunkGeo = new THREE.BufferGeometry();
  trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  trunkGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNor, 3));
  trunkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
  trunkGeo.setIndex(tIdx);
  trunkGeo.computeVertexNormals();

  const barkMat = new THREE.MeshStandardMaterial({
    map: REAL_SCANS.barkDiff,
    normalMap: REAL_SCANS.barkNor,
    normalScale: new THREE.Vector2(2.2, 2.2),
    color: new THREE.Color('#4a3424'),
    roughness: 0.92,
    metalness: 0.0,
  });
  const hazeColor = new THREE.Color('#c29c76');
  barkMat.customProgramCacheKey = () => 'forest-bark-moss-v5';
  barkMat.onBeforeCompile = (shader) => {
    shader.uniforms.uHazeColor = { value: hazeColor };
    shader.uniforms.uSunDir = { value: sunDir.clone() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBarkWorldPos;\nvarying vec3 vBarkWorldNorm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvBarkWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvBarkWorldNorm = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHazeColor;\nuniform vec3 uSunDir;\nvarying vec3 vBarkWorldPos;\nvarying vec3 vBarkWorldNorm;')
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        // Velvety emerald moss hugging damp lower buttresses and upward-facing bough tops
        float lowMoss = (1.0 - smoothstep(0.3, 3.0, vBarkWorldPos.y)) * smoothstep(-0.2, 0.55, vBarkWorldNorm.y + 0.35);
        float limbMoss = smoothstep(0.55, 0.88, vBarkWorldNorm.y) * 0.45;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.21, 0.06), clamp(lowMoss * 0.50 + limbMoss, 0.0, 0.65));
      `)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        #include <emissivemap_fragment>
        vec3 bN = normalize(vBarkWorldNorm);
        vec3 bV = normalize(cameraPosition - vBarkWorldPos);
        float sunEdge = clamp(dot(bN, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        float rim = pow(1.0 - max(dot(bN, bV), 0.0), 2.5) * smoothstep(0.35, 0.95, sunEdge);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.24, 0.18, 0.12) * 0.24;
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.32) * rim * 1.05;
      `)
      .replace('#include <fog_fragment>', /* glsl */ `
        #include <fog_fragment>
        float dist = length(cameraPosition - vBarkWorldPos);
        float aerial = smoothstep(30.0, 78.0, dist) * 0.58;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHazeColor, aerial);
      `);
  };

  const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  trunkMesh.matrixAutoUpdate = false;
  trunkMesh.updateMatrix();
  group.add(trunkMesh);

  // Dense serrated real-textured 3D canopy clusters
  const leafTex = createBotanicalCanopyTexture();
  const clusterGeo = build3DLeafClusterGeo();
  const canopyMat = new THREE.MeshStandardMaterial({
    map: leafTex,
    normalMap: REAL_SCANS.realLeavesNor,
    normalScale: new THREE.Vector2(0.85, 0.85),
    alphaTest: 0.12,
    roughness: 0.52,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  canopyMat.customProgramCacheKey = () => 'forest-canopy-blended-v10';
  canopyMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: sunDir.clone() };
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindAmp = windUniforms.uWindAmp;
    shader.uniforms.uHazeColor = { value: hazeColor };
    shader.uniforms.uRealLeavesDiff = { value: REAL_SCANS.realLeavesDiff };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCorner;\nuniform float uTime;\nuniform float uWindAmp;\nvarying vec3 vCanWorldPos;\nvarying vec3 vCanWorldNorm;\nvarying vec3 vCanLocalPos;')
      .replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        vCanLocalPos = position + vec3(aCorner.x * 0.5, aCorner.y * 0.5, 0.0);
        vec3 instOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float ph = dot(instOrigin.xz, vec2(0.45, 0.35));
        float amp = uWindAmp * 0.34;
        transformed.x += sin(uTime * 1.15 + ph + position.y * 0.9) * amp;
        transformed.z += cos(uTime * 0.95 + ph * 1.3 + position.x * 0.9) * amp * 0.7;
      `)
      .replace('#include <project_vertex>', /* glsl */ `
        vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          // Extract instance uniform scale to size the camera-facing leaf tuft accurately in view space
          float instScX = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
          float instScY = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
        #else
          float instScX = 1.0;
          float instScY = 1.0;
        #endif
        vec4 worldCenter = modelMatrix * mvPosition;
        mvPosition = viewMatrix * worldCenter;
        // Expand quad strictly in camera view-plane + subtle spherical Z-bulge so billboards intersect trunks, ground & neighbors smoothly!
        mvPosition.xy += vec2(aCorner.x * instScX, aCorner.y * instScY);
        float bulge = max(0.0, 1.0 - dot(aCorner, aCorner) * 0.95);
        mvPosition.z += bulge * 0.34 * instScX;
        gl_Position = projectionMatrix * mvPosition;
      `)
      .replace('#include <worldpos_vertex>', /* glsl */ `
        #include <worldpos_vertex>
        vec3 camRightW = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUpW    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float wScX = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
        float wScY = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
        vCanWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz
                     + camRightW * (aCorner.x * wScX) + camUpW * (aCorner.y * wScY);
        vec3 sphereN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        vec3 toCamN  = normalize(cameraPosition - vCanWorldPos);
        // Always bias normal toward camera while preserving 3D crown-sphere curvature
        vCanWorldNorm = normalize(mix(sphereN, toCamN, 0.32));
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;\nuniform vec3 uHazeColor;\nuniform sampler2D uRealLeavesDiff;\nvarying vec3 vCanWorldPos;\nvarying vec3 vCanWorldNorm;\nvarying vec3 vCanLocalPos;')
      .replace('#include <normal_fragment_begin>', /* glsl */ `
        #include <normal_fragment_begin>
        // Ensure every alpha-cut leaf normal always faces the camera (zero dark flipped backfaces)
        if ( dot( normal, vViewPosition ) < 0.0 ) normal = -normal;
      `)
      .replace('#include <map_fragment>', /* glsl */ `
        #ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vMapUv );
          vec2 mDx = dFdx( vMapUv * 512.0 );
          vec2 mDy = dFdy( vMapUv * 512.0 );
          float mipLevel = max( 0.0, 0.5 * log2( max( dot( mDx, mDx ), dot( mDy, mDy ) ) ) );
          float softA = clamp( sampledDiffuseColor.a * ( 1.0 + mipLevel * 0.16 ), 0.0, 1.0 );
          // Interleaved Gradient Noise (IGN) stochastic soft-edge feathering + near-camera dissolve
          // Eliminates sharp pixelated cutout borders so overlapping canopy & bush billboards blend softly!
          float ignLeaf = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
          float camDistLeaf = length( cameraPosition - vCanWorldPos );
          float nearDissolve = smoothstep( 0.85, 2.35, camDistLeaf );
          float edgeCoverage = smoothstep( 0.12, 0.74, softA ) * nearDissolve;
          if ( edgeCoverage < ignLeaf * 0.82 + 0.10 ) discard;
          sampledDiffuseColor.a = 1.0;
          diffuseColor *= sampledDiffuseColor;
        #endif
      `)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        #include <emissivemap_fragment>
        vec3 photoMicro = texture2D(uRealLeavesDiff, vCanWorldPos.xz * 0.85 + vCanWorldPos.y * 0.42).rgb;
        float photoLuma = dot(photoMicro, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb *= mix(0.84, 1.18, clamp(photoLuma * 1.40, 0.0, 1.0));

        vec3 cV = normalize(cameraPosition - vCanWorldPos);
        vec3 cN = normalize(vCanWorldNorm);
        // Continuous world-space volumetric foliage light/AO field melts adjacent billboards into ONE cohesive bush/canopy mass!
        float worldWave = 0.5 + 0.5 * sin(vCanWorldPos.x * 0.52 + vCanWorldPos.z * 0.38) * cos(vCanWorldPos.y * 0.48 - vCanWorldPos.x * 0.25);
        float worldHeightAO = smoothstep(0.2, 4.8, vCanWorldPos.y);
        float localSoftAO = mix(0.82, 1.06, smoothstep(-0.85, 0.85, vCanLocalPos.y));
        float ao = mix(0.58, 1.08, worldHeightAO * 0.65 + worldWave * 0.35) * localSoftAO;
        diffuseColor.rgb *= ao;

        float wrapL = clamp(dot(cN, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        float backL = pow(clamp(dot(cV, -uSunDir), 0.0, 1.0), 2.0) * smoothstep(0.08, 0.94, wrapL);
        float rimL  = pow(1.0 - abs(dot(cN, cV)), 1.8) * smoothstep(0.18, 0.92, wrapL);
        float rightSunCrown = smoothstep(0.5, 6.5, vCanWorldPos.x) * smoothstep(3.5, 11.0, vCanWorldPos.y);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.88, 0.32) * (backL * 1.45 + rimL * 0.68 + rightSunCrown * 0.88) * ao;
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.28, 0.26, 0.14) * 0.26;
      `)
      .replace('#include <fog_fragment>', /* glsl */ `
        #include <fog_fragment>
        float dist = length(cameraPosition - vCanWorldPos);
        float aerial = smoothstep(30.0, 78.0, dist) * 0.56;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHazeColor, aerial);
      `);
  };

  const maxClusters = canopySlots.length;
  const canopyInst = new THREE.InstancedMesh(clusterGeo, canopyMat, maxClusters);
  canopyInst.frustumCulled = false;
  canopyInst.castShadow = true;
  canopyInst.receiveShadow = true;
  const canopyDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: leafTex,
    alphaTest: 0.40,
  });
  canopyDepthMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCorner;')
      .replace('#include <project_vertex>', /* glsl */ `
        vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          float dScX = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
          float dScY = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
        #else
          float dScX = 1.0;
          float dScY = 1.0;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        mvPosition.xy += vec2(aCorner.x * dScX, aCorner.y * dScY);
        gl_Position = projectionMatrix * mvPosition;
      `);
  };
  canopyInst.customDepthMaterial = canopyDepthMat;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < maxClusters; i++) {
    const slot = canopySlots[i];
    dummy.position.set(slot.x, slot.y, slot.z);
    dummy.rotation.set((rng() - 0.5) * 0.22, rng() * Math.PI * 2.0, (rng() - 0.5) * 0.22);
    const sx = slot.scale * (1.06 + rng() * 0.24);
    const sy = slot.scale * (0.96 + rng() * 0.22);
    const sz = slot.scale * (1.06 + rng() * 0.24);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    canopyInst.setMatrixAt(i, dummy.matrix);

    const warmMix = slot.sunLit * (0.72 + 0.28 * rng());
    tint.setRGB(
      0.92 + warmMix * 0.20,
      0.92 + warmMix * 0.14,
      0.66 + (1.0 - warmMix) * 0.08
    );
    canopyInst.setColorAt(i, tint);
  }
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  canopyInst.matrixAutoUpdate = false;
  canopyInst.updateMatrix();
  group.add(canopyInst);

  // Localized diagonal golden crepuscular sunbeam shafts
  const shaftGeo = new THREE.PlaneGeometry(1.0, 1.0, 1, 1);
  const shaftMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: windUniforms.uTime,
      uBeamGlow: { value: 0.95 },
    },
    vertexShader: /* glsl */ `
      out vec2 vUv;
      out float vFade;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
        vec3 wNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vFade = pow(abs(dot(viewDir, wNorm)), 0.60);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform float uBeamGlow;
      in vec2 vUv;
      in float vFade;
      out vec4 fragColor;

      void main() {
        float across = pow(sin(vUv.x * 3.14159265), 1.65);
        float along = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.16, vUv.y);
        float streak = 0.72 + 0.28 * sin(vUv.x * 16.0 + vUv.y * 2.0 + uTime * 0.14) * cos(vUv.x * 9.0 - uTime * 0.10);
        float alpha = across * along * streak * vFade * 0.175 * uBeamGlow;
        vec3 col = mix(vec3(1.0, 0.66, 0.26), vec3(1.0, 0.82, 0.46), vUv.y);
        fragColor = vec4(col, alpha);
      }
    `,
  });

  const shaftSpecs = [
    { x: -0.8, y: 6.6, z:  4.2, w: 4.4, h: 26.0, rz: -0.96, ry: 0.08 },
    { x:  0.4, y: 6.2, z: -1.8, w: 5.2, h: 27.0, rz: -1.02, ry: 0.06 },
    { x:  1.0, y: 5.8, z: -8.2, w: 5.6, h: 25.0, rz: -0.98, ry: 0.04 },
  ];
  const shaftInst = new THREE.InstancedMesh(shaftGeo, shaftMat, shaftSpecs.length);
  shaftInst.renderOrder = 3;
  shaftInst.frustumCulled = false;
  shaftSpecs.forEach((s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, s.ry, s.rz);
    dummy.scale.set(s.w, s.h, 1.0);
    dummy.updateMatrix();
    shaftInst.setMatrixAt(i, dummy.matrix);
  });
  shaftInst.instanceMatrix.needsUpdate = true;
  shaftInst.matrixAutoUpdate = false;
  shaftInst.updateMatrix();
  group.add(shaftInst);

  return {
    group,
    shaftMesh: shaftInst,
    windUniforms,
    shaftUniforms: shaftMat.uniforms,
    update: (elapsed) => {
      windUniforms.uTime.value = elapsed;
    },
  };
}
