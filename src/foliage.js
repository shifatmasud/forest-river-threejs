import * as THREE from 'three';
import {
  SUN_DIRECTION,
  REAL_SCANS,
  getTerrainHeight,
  getRiverCenterX,
  getRiverHalfWidth,
  getRiverSignedDistance,
  createRng,
} from './assets.js';

// =========================================================================
// PHOTOREALISTIC 3D FOREST UNDERSTORY & SMOOTH MOSSY RIVER BOULDERS
//   - High-res 512x512 serrated Boston/sword fern frond CanvasTexture mapped
//     onto 14 curved 3D arched frond strips -> razor-sharp botanical realism
//   - Smoothly rounded subdivided 3D river boulders with real Poly Haven
//     mossy_rock PBR + patchy velvety emerald moss caps
//   - Veined 3D broadleaf tropical rosettes + delicate purple/coral wildflowers
// =========================================================================

function createHighFreqFernFrondTexture() {
  const w = 256, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Central arching rachis stem
  const stemGrad = ctx.createLinearGradient(0, h, 0, 12);
  stemGrad.addColorStop(0, '#2c4a18');
  stemGrad.addColorStop(0.5, '#467422');
  stemGrad.addColorStop(1, '#78aa34');
  ctx.strokeStyle = stemGrad;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h - 4);
  ctx.lineTo(w * 0.5, 14);
  ctx.stroke();

  // 26 pairs of finely serrated pinnae leaflets tapering naturally to the tip
  const pairs = 26;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = h - 22 - t * (h - 42);
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const len = 14 + env * 102;
    const wid = 6.5 + env * 9.0;

    const R = Math.round(44 + t * 56);
    const G = Math.round(56 + t * 50);
    const B = Math.round(16 + t * 14);

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(w * 0.5, y);
      ctx.rotate(side * (-0.18 - t * 0.25));

      const grad = ctx.createLinearGradient(0, 0, side * len, 0);
      grad.addColorStop(0, `rgb(${Math.max(18, R - 14)}, ${Math.max(36, G - 18)}, ${B})`);
      grad.addColorStop(0.65, `rgb(${R}, ${G}, ${B})`);
      grad.addColorStop(1, `rgb(${Math.min(220, R + 34)}, ${Math.min(235, G + 32)}, ${Math.min(130, B + 14)})`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -wid * 0.35);
      // Subtly scalloped/serrated pinna edge
      const steps = 4;
      for (let s = 1; s <= steps; s++) {
        const st = s / steps;
        const px = side * len * st;
        const py = -wid * (1.0 - st * 0.72) * (s % 2 === 1 ? 1.08 : 0.85);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(side * len * 1.04, 0);
      for (let s = steps; s >= 1; s--) {
        const st = s / steps;
        const px = side * len * st;
        const py = wid * (1.0 - st * 0.72) * (s % 2 === 1 ? 1.08 : 0.85);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(0, wid * 0.35);
      ctx.closePath();
      ctx.fill();

      // Delicate midvein highlight
      ctx.strokeStyle = `rgba(${Math.min(255, R + 45)}, ${Math.min(255, G + 48)}, ${Math.min(180, B + 20)}, 0.45)`;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(side * len * 0.88, 0);
      ctx.stroke();

      ctx.restore();
    }
  }

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0) { d[i] = 36; d[i + 1] = 54; d[i + 2] = 18; }
    else if (a < 180) {
      const k = a / 180;
      d[i] = Math.round(36 + (d[i] - 36) * k);
      d[i + 1] = Math.round(54 + (d[i + 1] - 54) * k);
      d[i + 2] = Math.round(18 + (d[i + 2] - 18) * k);
    }
  }
  const tex = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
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

function createBroadleafTexture() {
  const w = 128, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, h, 0, 8);
  grad.addColorStop(0, '#1f2e12');
  grad.addColorStop(0.5, '#3b4e1a');
  grad.addColorStop(1, '#6f7f2a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h - 4);
  ctx.bezierCurveTo(w * 0.06, h * 0.68, w * 0.08, h * 0.28, w * 0.5, 6);
  ctx.bezierCurveTo(w * 0.92, h * 0.28, w * 0.94, h * 0.68, w * 0.5, h - 4);
  ctx.closePath();
  ctx.fill();

  // Central midrib & lateral veins
  ctx.strokeStyle = 'rgba(176, 212, 92, 0.48)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h - 8);
  ctx.lineTo(w * 0.5, 16);
  ctx.stroke();

  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(162, 200, 84, 0.28)';
  for (let i = 1; i <= 7; i++) {
    const y = h - 30 - i * 28;
    const span = Math.sin((i / 8) * Math.PI) * 44;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, y);
    ctx.quadraticCurveTo(w * 0.5 - span * 0.5, y - 8, w * 0.5 - span, y - 20);
    ctx.moveTo(w * 0.5, y);
    ctx.quadraticCurveTo(w * 0.5 + span * 0.5, y - 8, w * 0.5 + span, y - 20);
    ctx.stroke();
  }

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0) { d[i] = 34; d[i + 1] = 48; d[i + 2] = 18; }
    else if (a < 180) {
      const k = a / 180;
      d[i] = Math.round(34 + (d[i] - 34) * k);
      d[i + 1] = Math.round(48 + (d[i + 1] - 48) * k);
      d[i + 2] = Math.round(18 + (d[i + 2] - 18) * k);
    }
  }
  const tex = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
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

function attachBotanicalSSS(mat, sunDirVec, sssHex, strength, windUniforms, canopyBlend = 0.34, specBoost = 0.46) {
  mat.customProgramCacheKey = () => `forest-3d-bot-sss-v5-${canopyBlend.toFixed(2)}-${specBoost.toFixed(2)}`;
  const hazeColor = new THREE.Color('#b6926c');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: sunDirVec.clone() };
    shader.uniforms.uSssCol = { value: new THREE.Color(sssHex) };
    shader.uniforms.uSssAmt = { value: strength };
    shader.uniforms.uCanopyBlend = { value: canopyBlend };
    shader.uniforms.uSpecBoost = { value: specBoost };
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindAmp = windUniforms.uWindAmp;
    shader.uniforms.uHazeColor = { value: hazeColor };
    shader.uniforms.uTime = windUniforms.uTime;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWindAmp;\nuniform float uCanopyBlend;\nvarying vec3 vBotWorldPos;\nvarying vec3 vBotWorldNorm;\nvarying vec3 vBotLocalPos;')
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        #include <beginnormal_vertex>
        vec3 canopyDir = normalize(position - vec3(0.0, 0.14, 0.0) + vec3(0.0, 0.001, 0.0));
        objectNormal = normalize(mix(objectNormal, canopyDir, uCanopyBlend));
      `)
      .replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        vBotLocalPos = position;
        vec3 instOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float bPhase = dot(instOrigin.xz, vec2(0.85, 0.65));
        float sway = smoothstep(0.04, 1.05, max(0.0, position.y)) * (0.14 + uWindAmp * 1.15);
        transformed.x += sin(uTime * 1.38 + bPhase + position.z * 1.6) * 0.075 * sway;
        transformed.z += cos(uTime * 1.08 + bPhase * 1.3 + position.x * 1.6) * 0.055 * sway;
      `)
      .replace('#include <worldpos_vertex>', /* glsl */ `
        #include <worldpos_vertex>
        vBotWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        vBotWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;\nuniform vec3 uSssCol;\nuniform float uSssAmt;\nuniform float uSpecBoost;\nuniform vec3 uHazeColor;\nvarying vec3 vBotWorldPos;\nvarying vec3 vBotWorldNorm;\nvarying vec3 vBotLocalPos;')
      .replace('#include <map_fragment>', /* glsl */ `
        #ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vMapUv );
          vec2 bDx = dFdx( vMapUv * 512.0 );
          vec2 bDy = dFdy( vMapUv * 512.0 );
          float bMip = max( 0.0, 0.5 * log2( max( dot( bDx, bDx ), dot( bDy, bDy ) ) ) );
          sampledDiffuseColor.a = clamp( sampledDiffuseColor.a * ( 1.0 + bMip * 0.12 ), 0.0, 1.0 );
          // Unified IGN stochastic soft-edge feathering + grazing fade + near-camera dissolve
          float bIgn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
          float bCamDist = length( cameraPosition - vBotWorldPos );
          float bNear = smoothstep( 0.55, 1.45, bCamDist );
          vec3 botGeoN = normalize( cross( dFdx( vBotWorldPos ), dFdy( vBotWorldPos ) ) );
          vec3 botViewD = normalize( cameraPosition - vBotWorldPos );
          float botGrazing = smoothstep( 0.16, 0.44, abs( dot( botGeoN, botViewD ) ) );
          float botCov = smoothstep( 0.12, 0.72, sampledDiffuseColor.a ) * botGrazing * bNear;
          if ( botCov < bIgn * 0.80 + 0.10 ) discard;
          sampledDiffuseColor.a = 1.0;
          diffuseColor *= sampledDiffuseColor;
        #endif
      `)
      .replace('#include <normal_fragment_begin>', /* glsl */ `
        #include <normal_fragment_begin>
        // Always orient alpha-cut foliage plane normals toward the camera (zero dark backfaces)
        vec3 viewDirBot = normalize( vViewPosition );
        if ( dot( normal, viewDirBot ) < 0.0 ) normal = -normal;
        normal = normalize( mix( normal, viewDirBot, 0.25 ) );
      `)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        #include <emissivemap_fragment>
        vec3 bV = normalize(cameraPosition - vBotWorldPos);
        vec3 bN = normalize(vBotWorldNorm);
        if (dot(bN, bV) < 0.0) bN = -bN;
        bN = normalize(mix(bN, bV, 0.25));
        float radAO = mix(0.60, 1.05, smoothstep(0.08, 0.56, length(vBotLocalPos - vec3(0.0, 0.14, 0.0))));
        float hAO   = mix(0.56, 1.05, smoothstep(-0.02, 0.42, vBotLocalPos.y));
        float canopyAO = mix(hAO, min(hAO, radAO) * 0.45 + radAO * 0.55, 0.60);
        diffuseColor.rgb *= canopyAO;

        float wrapL = clamp(dot(bN, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        float backL = pow(clamp(dot(bV, -uSunDir), 0.0, 1.0), 2.0) * smoothstep(0.08, 0.90, wrapL);
        float rimL  = pow(1.0 - abs(dot(bN, bV)), 2.0) * smoothstep(0.16, 0.94, wrapL);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.28, 0.24, 0.12) * 0.14 * canopyAO;
        totalEmissiveRadiance += uSssCol * diffuseColor.rgb * (backL * 1.35 + rimL * 0.78) * uSssAmt * canopyAO;
      `)
      .replace('#include <lights_fragment_end>', /* glsl */ `
        #include <lights_fragment_end>
        reflectedLight.directSpecular *= uSpecBoost;
        reflectedLight.indirectSpecular *= (uSpecBoost * 0.55);
      `)
      .replace('#include <fog_fragment>', /* glsl */ `
        #include <fog_fragment>
        float dist = length(cameraPosition - vBotWorldPos);
        float aerial = smoothstep(26.0, 74.0, dist) * 0.54;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHazeColor, aerial);
      `);
  };
}

// 1. Smoothly rounded organic river boulder (subdivision 3, natural water-worn profile)
function build3DRiverBoulderGeo() {
  const geo = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n1 = Math.sin(x * 2.1 + y * 1.5) * Math.cos(z * 1.9 - x * 1.3);
    const n2 = Math.sin(x * 4.2 - z * 3.6 + y * 2.8) * 0.35;
    const ridge = Math.abs(Math.sin(x * 3.1 + z * 2.4)) * 0.12; const disp = 1.0 + n1 * 0.16 + n2 * 0.08 - ridge;
    const yScale = y < 0 ? 0.52 : 0.72;
    pos.setXYZ(i, x * disp * 1.16, y * disp * yScale, z * disp * 0.96);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

// 2. Curved 3D arched frond strips for finely serrated Boston/sword ferns (14 fronds x 4 segs)
function build3DFernGeo() {
  const positions = [], uvs = [], indices = [];
  const rng = createRng(22911);
  const frondCount = 9;

  for (let f = 0; f < frondCount; f++) {
    const inner = f < 5;
    const yaw = (f / frondCount) * Math.PI * 2.0 + (rng() - 0.5) * 0.35;
    const cY = Math.cos(yaw), sY = Math.sin(yaw);
    const rx = cY, rz = -sY;
    const len = (inner ? 0.80 : 1.24) * (0.86 + rng() * 0.28);
    const wid = (inner ? 0.26 : 0.34) * (0.90 + rng() * 0.20);
    const archH = (inner ? 0.54 : 0.40) * (0.88 + rng() * 0.24);
    const segs = 2;
    const base = positions.length / 3;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const dist = t * len;
      const y = Math.sin(t * Math.PI * 0.78) * archH - 0.06 - t * t * 0.14;
      const cx = sY * dist, cz = cY * dist;
      const vLift = wid * 0.18;
      positions.push(
        cx - rx * wid, y + vLift, cz - rz * wid,
        cx,            y,         cz,
        cx + rx * wid, y + vLift, cz + rz * wid
      );
      uvs.push(0.0, t, 0.5, t, 1.0, t);
    }
    for (let s = 0; s < segs; s++) {
      const r0 = base + s * 3;
      const r1 = base + (s + 1) * 3;
      indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 3. Curved 3D Broadleaf Tropical Rosette (veined lanceolate arched blades)
function build3DBroadleafRosetteGeo() {
  const positions = [], uvs = [], indices = [];
  const rng = createRng(55103);
  const leafCount = 8;

  for (let i = 0; i < leafCount; i++) {
    const inner = i < 4;
    const yaw = (i / leafCount) * Math.PI * 2.0 + (rng() - 0.5) * 0.35;
    const cY = Math.cos(yaw), sY = Math.sin(yaw);
    const rx = cY, rz = -sY;
    const len = (inner ? 0.62 : 0.96) * (0.85 + rng() * 0.28);
    const wid = (inner ? 0.18 : 0.24) * (0.88 + rng() * 0.22);
    const archH = (inner ? 0.48 : 0.36) * (0.88 + rng() * 0.24);
    const segs = 2;
    const base = positions.length / 3;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const dist = t * len;
      const y = Math.sin(t * Math.PI * 0.76) * archH - 0.08;
      const cx = sY * dist, cz = cY * dist;
      const cup = wid * 0.22 * Math.sin(t * Math.PI);
      positions.push(
        cx - rx * wid, y + cup, cz - rz * wid,
        cx,            y,       cz,
        cx + rx * wid, y + cup, cz + rz * wid
      );
      uvs.push(0.0, t, 0.5, t, 1.0, t);
    }
    for (let s = 0; s < segs; s++) {
      const r0 = base + s * 3;
      const r1 = base + (s + 1) * 3;
      indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 4. Delicate 3D Wildflower Cluster (tiny violet-purple & coral blossoms)
function build3DWildflowerGeo() {
  const positions = [], colors = [], indices = [];
  const rng = createRng(88421);
  const colStem = new THREE.Color('#2a4e1c');
  const colPetal = new THREE.Color('#ffffff');

  const stalks = 7;
  for (let s = 0; s < stalks; s++) {
    const yaw = (s / stalks) * Math.PI * 2.0 + rng() * 0.5;
    const dist = 0.06 + rng() * 0.24;
    const h = 0.34 + rng() * 0.26;
    const bx = Math.sin(yaw) * dist * 0.4, bz = Math.cos(yaw) * dist * 0.4;
    const tx = Math.sin(yaw) * dist, tz = Math.cos(yaw) * dist;

    const sv = positions.length / 3;
    positions.push(bx - 0.012, -0.08, bz, bx + 0.012, -0.08, bz, tx, h, tz);
    colors.push(colStem.r, colStem.g, colStem.b, colStem.r, colStem.g, colStem.b, colStem.r * 1.2, colStem.g * 1.2, colStem.b * 1.2);
    indices.push(sv, sv + 1, sv + 2);

    const petals = 5;
    const pr = 0.058 + rng() * 0.022;
    const cv = positions.length / 3;
    positions.push(tx, h, tz);
    colors.push(1.0, 0.92, 0.65);
    for (let p = 0; p < petals; p++) {
      const a0 = (p / petals) * Math.PI * 2.0;
      const a1 = a0 + 0.68;
      const pv = positions.length / 3;
      positions.push(
        tx + Math.cos(a0) * pr, h + 0.020, tz + Math.sin(a0) * pr,
        tx + Math.cos(a1) * pr, h + 0.020, tz + Math.sin(a1) * pr
      );
      colors.push(colPetal.r, colPetal.g, colPetal.b, colPetal.r, colPetal.g, colPetal.b);
      indices.push(cv, pv, pv + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createRiverUnderstory(sunDir, windUniforms) {
  const group = new THREE.Group();
  const rng = createRng(63109);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // =========================================================================
  // 1. SMOOTH MOSSY RIVER BOULDERS (Real Poly Haven mossy_rock PBR)
  // =========================================================================
  const boulderGeo = build3DRiverBoulderGeo();
  const boulderMat = new THREE.MeshStandardMaterial({
    map: REAL_SCANS.mossRockDiff,
    normalMap: REAL_SCANS.mossRockNor,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughness: 0.78,
    metalness: 0.02,
  });
  const hazeColor = new THREE.Color('#b6926c');
  boulderMat.customProgramCacheKey = () => 'forest-mossy-boulder-v2';
  boulderMat.onBeforeCompile = (shader) => {
    shader.uniforms.uHazeColor = { value: hazeColor };
    shader.uniforms.uTime = windUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockWorldPos;\nvarying vec3 vRockWorldNorm;')
      .replace('#include <worldpos_vertex>', /* glsl */ `
        #include <worldpos_vertex>
        vRockWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        vRockWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHazeColor;\nvarying vec3 vRockWorldPos;\nvarying vec3 vRockWorldNorm;')
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        // Patchy velvety emerald moss caps on top of warm wet river granite
        float mossPatch = smoothstep(0.28, 0.74, vRockWorldNorm.y) * smoothstep(0.04, 0.36, vRockWorldPos.y);
        float noisePatch = 0.65 + 0.35 * sin(vRockWorldPos.x * 3.8 + vRockWorldPos.z * 2.9);
        vec3 mossCol = vec3(0.14, 0.28, 0.08);
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.72, mossCol, mossPatch * noisePatch * 0.76);
        float wetRock = 1.0 - smoothstep(-0.04, 0.28, vRockWorldPos.y);
        diffuseColor.rgb *= mix(1.0, 0.48, wetRock);
        // Animated golden-emerald underwater caustics dancing across submerged wet boulders!
        float subMask = (1.0 - smoothstep(-0.06, 0.05, vRockWorldPos.y)) * smoothstep(0.15, 0.85, vRockWorldNorm.y);
        float cPat = pow(0.5 + 0.5 * sin(vRockWorldPos.x * 5.2 + sin(vRockWorldPos.z * 4.1 - uTime * 1.15)) * cos(vRockWorldPos.z * 4.6 - uTime * 0.85), 3.0);
        diffuseColor.rgb += vec3(0.42, 0.62, 0.40) * cPat * subMask * 0.55;
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        #include <roughnessmap_fragment>
        float wetR = 1.0 - smoothstep(-0.04, 0.30, vRockWorldPos.y);
        roughnessFactor = mix(roughnessFactor, 0.14, wetR * 0.88);
      `)
      .replace('#include <fog_fragment>', /* glsl */ `
        #include <fog_fragment>
        float dist = length(cameraPosition - vRockWorldPos);
        float aerial = smoothstep(26.0, 74.0, dist) * 0.54;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHazeColor, aerial);
      `);
  };

  const boulderList = [];
  for (let z = 16.5; z >= -26.0; z -= 1.0) {
    const cx = getRiverCenterX(z);
    const hw = getRiverHalfWidth(z);
    for (const side of [-1, 1]) {
      const jitterZ = z + (rng() - 0.5) * 0.72;
      const bankEdge = cx + side * (hw + 0.05 + rng() * 0.85);
      const y = getTerrainHeight(bankEdge, jitterZ);
      const sc = (z > 2.0 ? 0.50 + rng() * 0.62 : 0.36 + rng() * 0.42);
      boulderList.push({
        x: bankEdge, y: Math.max(-0.20, y - sc * 0.28), z: jitterZ,
        sx: sc * (0.92 + rng() * 0.44), sy: sc * (0.62 + rng() * 0.32), sz: sc * (0.85 + rng() * 0.40),
        ry: rng() * Math.PI * 2.0,
      });
      if (rng() > 0.45 && z > -14.0) {
        const upX = cx + side * (hw + 1.15 + rng() * 1.45);
        const upY = getTerrainHeight(upX, jitterZ);
        const sc2 = 0.52 + rng() * 0.70;
        boulderList.push({
          x: upX, y: upY - sc2 * 0.32, z: jitterZ + (rng() - 0.5) * 0.6,
          sx: sc2 * 1.14, sy: sc2 * 0.68, sz: sc2 * 0.94,
          ry: rng() * Math.PI * 2.0,
        });
      }
    }
  }

  const boulderInst = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderList.length);
  boulderInst.frustumCulled = false;
  boulderInst.castShadow = true;
  boulderInst.receiveShadow = true;
  boulderList.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set((rng() - 0.5) * 0.20, b.ry, (rng() - 0.5) * 0.20);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    boulderInst.setMatrixAt(i, dummy.matrix);
    const v = 0.76 + rng() * 0.32;
    tint.setRGB(v * 1.05, v * 0.98, v * 0.90);
    boulderInst.setColorAt(i, tint);
  });
  boulderInst.instanceMatrix.needsUpdate = true;
  if (boulderInst.instanceColor) boulderInst.instanceColor.needsUpdate = true;
  boulderInst.matrixAutoUpdate = false;
  boulderInst.updateMatrix();
  group.add(boulderInst);

  // =========================================================================
  // 2. FINELY SERRATED 3D SWORD FERNS (High-Freq Frond Texture + 3D Arch)
  // =========================================================================
  const fernTex = createHighFreqFernFrondTexture();
  const fernGeo = build3DFernGeo();
  const fernMat = new THREE.MeshStandardMaterial({
    map: fernTex,
    alphaTest: 0.12,
    roughness: 0.60,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  attachBotanicalSSS(fernMat, sunDir, '#d4b84a', 0.88, windUniforms, 0.28, 0.50);

  const fernSpots = [];
  const heroFerns = [
    { x: -3.0, z: 16.4, s: 1.55 }, { x: -4.2, z: 15.2, s: 1.78 }, { x: -2.2, z: 17.2, s: 1.40 },
    { x: -5.0, z: 13.8, s: 1.65 }, { x: -3.8, z: 12.6, s: 1.48 }, { x: -4.6, z: 11.2, s: 1.42 },
    { x:  4.2, z: 15.6, s: 1.45 }, { x:  5.2, z: 13.8, s: 1.55 }, { x:  3.6, z: 11.4, s: 1.38 },
    { x:  4.6, z:  9.6, s: 1.48 }, { x:  3.2, z:  8.2, s: 1.34 },
  ];
  for (const hf of heroFerns) {
    const cx = getRiverCenterX(hf.z);
    const hw = getRiverHalfWidth(hf.z);
    const side = hf.x < 0 ? -1 : 1;
    const x = cx + side * (hw + 0.45 + Math.abs(hf.x) * 0.22);
    const y = getTerrainHeight(x, hf.z);
    fernSpots.push({ x, y: y - 0.10, z: hf.z, s: hf.s });
  }

  for (let i = 0; i < 125; i++) {
    const z = 16.8 - rng() * 44.0;
    const cx = getRiverCenterX(z);
    const hw = getRiverHalfWidth(z);
    const side = (i % 2 === 0) ? -1 : 1;
    const bankOff = 0.45 + Math.pow(rng(), 0.72) * 6.2;
    const x = cx + side * (hw + bankOff);
    if (getRiverSignedDistance(x, z) < 0.22) continue;
    const y = getTerrainHeight(x, z);
    const s = (0.82 + rng() * 0.80) * (z > 4.0 ? 1.15 : 0.94);
    fernSpots.push({ x, y: y - 0.10, z, s });
  }

  const fernInst = new THREE.InstancedMesh(fernGeo, fernMat, fernSpots.length);
  fernInst.frustumCulled = false;
  fernInst.castShadow = true;
  fernInst.receiveShadow = true;
  fernInst.customDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: fernTex,
    alphaTest: 0.12,
  });
  fernSpots.forEach((f, i) => {
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set((rng() - 0.5) * 0.18, rng() * Math.PI * 2.0, (rng() - 0.5) * 0.18);
    dummy.scale.set(f.s, f.s * (0.86 + rng() * 0.28), f.s);
    dummy.updateMatrix();
    fernInst.setMatrixAt(i, dummy.matrix);
    const gBoost = 0.80 + rng() * 0.38;
    tint.setRGB(gBoost * 0.90, gBoost * 0.88, gBoost * 0.66);
    fernInst.setColorAt(i, tint);
  });
  fernInst.instanceMatrix.needsUpdate = true;
  if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
  fernInst.matrixAutoUpdate = false;
  fernInst.updateMatrix();
  group.add(fernInst);

  // =========================================================================
  // 3. VEINED 3D BROADLEAF TROPICAL ROSETTES (Tucked around mossy boulders)
  // =========================================================================
  const rosTex = createBroadleafTexture();
  const rosGeo = build3DBroadleafRosetteGeo();
  const rosMat = new THREE.MeshStandardMaterial({
    map: rosTex,
    alphaTest: 0.12,
    roughness: 0.54,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  attachBotanicalSSS(rosMat, sunDir, '#ccb448', 0.82, windUniforms, 0.34, 0.54);

  const rosSpots = [];
  // Hero sunlit broadleaf rosette fans tucked right above the right-foreground mossy boulders (matches reference!)
  for (const hz of [14.8, 13.2, 11.6, 10.2, 8.8, 7.4, 6.0, 14.0]) {
    const cx = getRiverCenterX(hz);
    const hw = getRiverHalfWidth(hz);
    const rx = cx + hw + 0.45 + (hz % 1.3) * 0.45;
    const ry = getTerrainHeight(rx, hz);
    rosSpots.push({ x: rx, y: ry - 0.08, z: hz, s: 1.05 + (hz % 0.7) * 0.45 });
  }
  for (let i = 0; i < 115; i++) {
    const z = 16.5 - rng() * 42.0;
    const cx = getRiverCenterX(z);
    const hw = getRiverHalfWidth(z);
    const side = (i % 2 === 0) ? 1 : -1;
    const bankOff = 0.32 + Math.pow(rng(), 0.72) * 5.6;
    const x = cx + side * (hw + bankOff);
    if (getRiverSignedDistance(x, z) < 0.18) continue;
    const y = getTerrainHeight(x, z);
    const s = 0.76 + rng() * 0.76;
    rosSpots.push({ x, y: y - 0.09, z, s });
  }

  const rosInst = new THREE.InstancedMesh(rosGeo, rosMat, rosSpots.length);
  rosInst.frustumCulled = false;
  rosInst.castShadow = true;
  rosInst.receiveShadow = true;
  rosInst.customDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: rosTex,
    alphaTest: 0.12,
  });
  rosSpots.forEach((r, i) => {
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set((rng() - 0.5) * 0.16, rng() * Math.PI * 2.0, (rng() - 0.5) * 0.16);
    dummy.scale.set(r.s, r.s * (0.88 + rng() * 0.26), r.s);
    dummy.updateMatrix();
    rosInst.setMatrixAt(i, dummy.matrix);
    const v = 0.78 + rng() * 0.38;
    tint.setRGB(v * 0.88, v * 0.86, v * 0.64);
    rosInst.setColorAt(i, tint);
  });
  rosInst.instanceMatrix.needsUpdate = true;
  if (rosInst.instanceColor) rosInst.instanceColor.needsUpdate = true;
  rosInst.matrixAutoUpdate = false;
  rosInst.updateMatrix();
  group.add(rosInst);

  // =========================================================================
  // 4. DELICATE PURPLE & WARM CORAL WILDFLOWER CLUSTERS ON BOTH BANKS
  // =========================================================================
  const flowGeo = build3DWildflowerGeo();
  const flowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.65,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  attachBotanicalSSS(flowMat, sunDir, '#f0a6ff', 0.72, windUniforms, 0.30, 0.35);

  const flowSpots = [];
  for (let i = 0; i < 48; i++) {
    const z = 14.0 - rng() * 26.0;
    const cx = getRiverCenterX(z);
    const hw = getRiverHalfWidth(z);
    const side = (i % 3 === 0) ? -1 : 1;
    const x = cx + side * (hw + 1.05 + rng() * 3.2);
    if (getRiverSignedDistance(x, z) < 0.45) continue;
    const y = getTerrainHeight(x, z);
    flowSpots.push({ x, y: y - 0.06, z, s: 0.95 + rng() * 0.55, isCoral: rng() > 0.78 });
  }

  const flowInst = new THREE.InstancedMesh(flowGeo, flowMat, flowSpots.length);
  flowInst.frustumCulled = false;
  flowInst.castShadow = true;
  flowInst.receiveShadow = true;
  flowSpots.forEach((f, i) => {
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, rng() * Math.PI * 2.0, 0);
    dummy.scale.setScalar(f.s);
    dummy.updateMatrix();
    flowInst.setMatrixAt(i, dummy.matrix);
    if (f.isCoral) tint.setHex(0xd86048);
    else tint.setHex(rng() > 0.4 ? 0x9b5de5 : 0xb878f0);
    flowInst.setColorAt(i, tint);
  });
  flowInst.instanceMatrix.needsUpdate = true;
  if (flowInst.instanceColor) flowInst.instanceColor.needsUpdate = true;
  flowInst.matrixAutoUpdate = false;
  flowInst.updateMatrix();
  group.add(flowInst);

  return { group };
}
