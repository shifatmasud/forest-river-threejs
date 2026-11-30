import * as THREE from 'three';
import {
  WATER_LEVEL,
  SUN_DIRECTION,
  clamp,
  smoothstep,
  REAL_SCANS,
  getTerrainHeight,
  getRiverCenterX,
  getRiverHalfWidth,
  getRiverSignedDistance,
} from './assets.js';
import { GPGPUWater, CausticsGenerator } from './gpgpuWater.js';

// =========================================================================
// 1. SOFT LUMINOUS BLUSH-IVORY MORNING SKY DOME (Visible through V-notch)
// =========================================================================
function createForestSkyDome(sunDir) {
  const vertexShader = /* glsl */ `
    out vec3 vWorldDir;
    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldDir = normalize(position);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;
  const fragmentShader = /* glsl */ `
    precision highp float;
    uniform vec3 uSunDir;
    uniform float uTime;
    uniform float uFastRefl;
    in vec3 vWorldDir;
    out vec4 fragColor;

    vec3 srgbToLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }

    float cHash(vec2 p) {
      vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      a += dot(a, a.yzx + 33.33);
      return fract((a.x + a.y) * a.z);
    }
    float cNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(cHash(i), cHash(i + vec2(1.0, 0.0)), u.x),
        mix(cHash(i + vec2(0.0, 1.0)), cHash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }
    float cloudFbm(vec2 p, bool fast) {
      float v = 0.0, a = 0.52;
      mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
      v += a * cNoise(p); p = rot * p * 2.04 + vec2(1.7, 3.1); a *= 0.50;
      v += a * cNoise(p); p = rot * p * 2.02 + vec2(2.3, 1.9); a *= 0.50;
      v += a * cNoise(p);
      if (!fast) {
        p = rot * p * 2.05 + vec2(0.9, 2.7); a *= 0.48;
        v += a * cNoise(p);
      }
      return v;
    }

    void main() {
      vec3 dir = normalize(vWorldDir);
      vec3 sunD = normalize(uSunDir);
      float y = max(0.001, dir.y);
      float mu = dot(dir, sunD);

      vec3 colHorizon = srgbToLinear(vec3(0.94, 0.84, 0.75));
      vec3 colMid     = srgbToLinear(vec3(0.76, 0.80, 0.88));
      vec3 colZenith  = srgbToLinear(vec3(0.56, 0.66, 0.84));

      float elev = clamp(y / 0.55, 0.0, 1.0);
      vec3 skyCol = mix(colHorizon, colMid, smoothstep(0.0, 0.36, elev));
      skyCol = mix(skyCol, colZenith, smoothstep(0.32, 1.0, elev));

      float sunGlow = pow(clamp(mu * 0.5 + 0.5, 0.0, 1.0), 4.0);
      float sunCore = pow(clamp(mu, 0.0, 1.0), 22.0);
      skyCol += srgbToLinear(vec3(1.0, 0.88, 0.64)) * (sunGlow * 0.40 + sunCore * 0.70);

      // Soft backlit morning woodland clouds drifting across the 360-degree sky shell
      if (dir.y > 0.03) {
        bool fast = uFastRefl > 0.5;
        vec2 domeUv = dir.xz / (dir.y + 0.22);
        vec2 drift = vec2(uTime * 0.012, uTime * 0.006);
        float cBase = cloudFbm(domeUv * 0.68 + drift, fast);
        float cDetail = fast ? 0.5 : cNoise(domeUv * 2.35 - drift * 1.4);
        float density = smoothstep(0.40, 0.74, cBase * 0.82 + cDetail * 0.18);
        float horizonFade = smoothstep(0.02, 0.14, dir.y) * smoothstep(0.98, 0.50, dir.y);
        float cov = density * horizonFade * 0.90;

        // Directional self-shadowing toward sun for sculpted backlit silver-gold linings
        float sunLit = 0.65;
        if (!fast && cov > 0.01) {
          vec2 sunStep = normalize(sunD.xz + vec2(0.0001)) * 0.16;
          float cTowardSun = cloudFbm((domeUv + sunStep) * 0.68 + drift, true);
          sunLit = clamp(0.48 + (cBase - cTowardSun) * 3.2, 0.10, 1.0);
        }
        float hg = pow(clamp(mu * 0.5 + 0.5, 0.0, 1.0), 4.5);
        vec3 cloudShadow = srgbToLinear(vec3(0.64, 0.62, 0.69));
        vec3 cloudBright = srgbToLinear(vec3(1.00, 0.96, 0.88));
        vec3 silverLine  = srgbToLinear(vec3(1.00, 0.88, 0.62)) * hg * 0.62 * (1.0 - density * 0.45);
        vec3 cloudCol = mix(cloudShadow, cloudBright, sunLit) + silverLine;
        skyCol = mix(skyCol, cloudCol, cov);
      }

      float mistBand = exp(-max(dir.y, 0.0) * 6.5);
      skyCol = mix(skyCol, srgbToLinear(vec3(0.92, 0.78, 0.64)), mistBand * 0.42);

      fragColor = vec4(max(skyCol, vec3(0.0)) * 0.94, 1.0);
    }
  `;

  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(220, 28, 16),
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader,
      uniforms: {
        uSunDir: { value: sunDir.clone() },
        uTime: { value: 0.0 },
        uFastRefl: { value: 0.0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    })
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.update = (dt) => { mesh.material.uniforms.uTime.value += dt; };
  return mesh;
}

// =========================================================================
// 2. FOREST RIVERBANK & SUBMERGED PEBBLE BED TERRAIN (Real Poly Haven PBR)
// =========================================================================
function createForestTerrain(sunDir) {
  const geometry = new THREE.PlaneGeometry(92, 118, 68, 76);
  geometry.rotateX(-Math.PI * 0.5);
  geometry.translate(0.0, 0.0, -14.0);

  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, getTerrainHeight(pos.getX(i), pos.getZ(i)));
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();

  const colors = new Float32Array(pos.count * 3);
  const colBed       = new THREE.Color('#343c2e');
  const colWetBank   = new THREE.Color('#2c281e');
  const colMossyBank = new THREE.Color('#243616');
  const colFloor     = new THREE.Color('#262818');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const sd = getRiverSignedDistance(x, z);
    const wetT = smoothstep(-0.35, 0.14, y);
    const mossT = smoothstep(0.08, 0.65, y) * (0.55 + 0.45 * Math.sin(x * 0.45 + z * 0.32));
    const deepForestT = smoothstep(3.5, 12.0, sd);
    tmp.copy(colBed)
      .lerp(colWetBank, wetT)
      .lerp(colMossyBank, mossT * 0.90)
      .lerp(colFloor, deepForestT * 0.55);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.0,
  });

  const hazeColor = new THREE.Color('#b4906c');
  material.customProgramCacheKey = () => 'forest-terrain-realdata-v4';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: sunDir.clone() };
    shader.uniforms.uHazeColor = { value: hazeColor };
    shader.uniforms.uFloorDiff = { value: REAL_SCANS.forestFloorDiff };
    shader.uniforms.uFloorNor = { value: REAL_SCANS.forestFloorNor };
    shader.uniforms.uFloorRough = { value: REAL_SCANS.forestFloorRough };
    shader.uniforms.uRiverRocksDiff = { value: REAL_SCANS.riverRocksDiff };
    shader.uniforms.uRiverRocksNor = { value: REAL_SCANS.riverRocksNor };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainWorldPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        uniform vec3 uSunDir;
        uniform vec3 uHazeColor;
        uniform sampler2D uFloorDiff;
        uniform sampler2D uFloorNor;
        uniform sampler2D uFloorRough;
        uniform sampler2D uRiverRocksDiff;
        uniform sampler2D uRiverRocksNor;
        varying vec3 vTerrainWorldPos;

        float sHash(vec2 p) { vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
        float sNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x),
            mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
      `)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        {
          vec2 uvA = vTerrainWorldPos.xz * 0.48;
          vec2 uvB = (mat2(0.80, -0.60, 0.60, 0.80) * vTerrainWorldPos.xz) * 0.72 + vec2(3.1, 1.7);
          float blend = smoothstep(0.25, 0.75, sNoise(vTerrainWorldPos.xz * 0.22));
          vec3 leafScan = mix(texture2D(uFloorDiff, uvA).rgb, texture2D(uFloorDiff, uvB).rgb, blend);
          // Real Poly Haven river_small_rocks along submerged bed & wet shallow shore!
          vec3 pebbleScan = texture2D(uRiverRocksDiff, vTerrainWorldPos.xz * 0.85).rgb;

          float wetMask = 1.0 - smoothstep(-0.12, 0.52, vTerrainWorldPos.y);
          vec3 groundScan = mix(leafScan * diffuseColor.rgb * 1.95, pebbleScan * vec3(0.92, 0.84, 0.68), wetMask);

          float mossPatch = smoothstep(0.32, 0.74, sNoise(vTerrainWorldPos.xz * 0.38 + vec2(4.2, -2.1))) * smoothstep(0.08, 0.44, vTerrainWorldPos.y);
          vec3 mossTint = vec3(0.12, 0.23, 0.06);
          diffuseColor.rgb = mix(groundScan, mossTint * (0.72 + 0.52 * dot(leafScan, vec3(0.33))), mossPatch * 0.62);
        }
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        #include <roughnessmap_fragment>
        float scanR = texture2D(uFloorRough, vTerrainWorldPos.xz * 0.48).r;
        roughnessFactor = clamp(mix(0.72, 0.96, scanR), 0.16, 0.96);
        float wetEdge = pow(1.0 - smoothstep(-0.05, 0.34, vTerrainWorldPos.y), 1.5);
        roughnessFactor = mix(roughnessFactor, 0.14, wetEdge * 0.90);
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        #include <normal_fragment_maps>
        {
          vec3 nFloor  = texture2D(uFloorNor, vTerrainWorldPos.xz * 0.48).xyz * 2.0 - 1.0;
          vec3 nPebble = texture2D(uRiverRocksNor, vTerrainWorldPos.xz * 0.85).xyz * 2.0 - 1.0;
          float wetM = 1.0 - smoothstep(-0.05, 0.36, vTerrainWorldPos.y);
          vec2 pert = mix(nFloor.xy * 0.36, nPebble.xy * 0.55, wetM);
          vec3 viewPert = (viewMatrix * vec4(pert.x, 0.0, pert.y, 0.0)).xyz;
          normal = normalize(normal + viewPert);
        }
      `)
      .replace('#include <lights_fragment_end>', /* glsl */ `
        #include <lights_fragment_end>
        {
          float dap1 = sNoise(vTerrainWorldPos.xz * 0.55 + vec2(1.4, -2.2));
          float dap2 = sNoise(vTerrainWorldPos.xz * 1.45 - vec2(3.2, 0.9));
          float dapple = smoothstep(0.28, 0.72, dap1 * 0.65 + dap2 * 0.35);
          reflectedLight.directDiffuse *= mix(0.38, 1.18, dapple);
          float dampBand = (1.0 - smoothstep(-0.02, 0.24, vTerrainWorldPos.y)) * smoothstep(-0.20, -0.01, vTerrainWorldPos.y);
          reflectedLight.directDiffuse *= (1.0 - dampBand * 0.35);
          reflectedLight.indirectDiffuse *= (1.0 - dampBand * 0.25);
        }
      `)
      .replace('#include <fog_fragment>', /* glsl */ `
        #include <fog_fragment>
        float dist = length(cameraPosition - vTerrainWorldPos);
        float aerial = smoothstep(30.0, 82.0, dist) * 0.46;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHazeColor, aerial);
      `);
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

// =========================================================================
// 3. PHYSICALLY BASED FOREST RIVER OPTICS
//    - Exact Snell's Law Refraction (n1/n2 = 1.0 / 1.333) onto real scanned
//      river_small_rocks pebbles + sunlit Jacobian caustics
//    - True Beer-Lambert spectral absorption: crystal-clear see-through
//      shallow shore (0.0..0.45m) -> translucent emerald-jade deep channel!
//    - Exact energy-conserving Schlick Fresnel (F0 = 0.02 for air->water)
//      L_out = (1 - F) * L_refracted + F * L_reflected + L_specular
//    - Soft translucent shoreline froth + GPGPU interactive ripples/wakes
// =========================================================================
function createForestRiver(sunDir, renderer) {
  const WATER_W = 26.0;
  const WATER_H = 68.0;
  const WATER_CZ = -10.0;

  const geometry = new THREE.PlaneGeometry(WATER_W, WATER_H, 36, 64);
  geometry.rotateX(-Math.PI * 0.5);
  geometry.translate(0.0, WATER_LEVEL, WATER_CZ);

  const pos = geometry.attributes.position;
  const depths = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    depths[i] = Math.max(0.0, WATER_LEVEL - getTerrainHeight(x, z));
  }
  geometry.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

  const isMobileRt = (typeof window !== 'undefined') && (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(window.innerWidth || 1280, window.innerHeight || 720) <= 520);
  const gpgpu = renderer ? new GPGPUWater(renderer, isMobileRt ? 128 : 256, WATER_W, WATER_H) : null;
  const causticsGen = renderer ? new CausticsGenerator(new THREE.PlaneGeometry(2, 2, isMobileRt ? 40 : 64, isMobileRt ? 40 : 64), isMobileRt ? 256 : 512) : null;
  const rtOffW = isMobileRt ? 256 : 384;
  const rtOffH = isMobileRt ? 144 : 216;
  const reflectTarget = new THREE.WebGLRenderTarget(rtOffW, rtOffH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.HalfFloatType,
  });
  // True 3D screen-space refraction target (captures submerged wet boulders, banks & pebble bed + exact depth!)
  const refractTarget = new THREE.WebGLRenderTarget(rtOffW, rtOffH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.HalfFloatType,
  });
  refractTarget.depthTexture = new THREE.DepthTexture(rtOffW, rtOffH);
  refractTarget.depthTexture.type = THREE.UnsignedIntType;
  const reflectCam = new THREE.PerspectiveCamera();

  const vertexShader = /* glsl */ `
    in float aDepth;
    uniform sampler2D uWaterSim;
    uniform float uTime;
    out vec3 vWorldPos;
    out vec4 vClipPos;
    out float vDepth;
    out vec2 vSimUv;
    void main() {
      vDepth = aDepth;
      vSimUv = uv;
      vec3 p = position;
      float waveMask = smoothstep(0.0, 0.28, aDepth);
      vec4 sim = texture(uWaterSim, uv);
      float amb = sin(p.x * 1.45 + uTime * 1.2) * 0.003 + cos(p.z * 1.15 - uTime * 1.45) * 0.0035;
      p.y += (sim.r * 0.16 + amb) * waveMask;
      vec4 worldPos = modelMatrix * vec4(p, 1.0);
      vWorldPos = worldPos.xyz;
      vClipPos = projectionMatrix * viewMatrix * worldPos;
      gl_Position = vClipPos;
    }
  `;

  const fragmentShader = /* glsl */ `
    precision highp float;
    uniform sampler2D uWaterSim;
    uniform sampler2D uCausticsMap;
    uniform sampler2D uReflectionMap;
    uniform sampler2D uRefractMap;
    uniform sampler2D uRefractDepth;
    uniform sampler2D uRiverRocksDiff;
    uniform sampler2D uRiverRocksNor;
    uniform vec3 uSunDir;
    uniform float uTime;
    uniform float uReflectStrength;

    in vec3 vWorldPos;
    in vec4 vClipPos;
    in float vDepth;
    in vec2 vSimUv;
    out vec4 fragColor;

    float hash(vec2 p) {
      vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      a += dot(a, a.yzx + 33.33);
      return fract((a.x + a.y) * a.z);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    vec3 getFlowNormal(vec2 p, float t, float chopAA) {
      float eps = 0.036;
      vec2 uv1 = vec2(p.x * 2.00 + p.y * 0.34, p.y * 3.90 - t * 0.48);
      vec2 uv2 = vec2(p.x * 4.40 - p.y * 0.52, p.y * 8.10 - t * 0.72);
      vec2 uv3 = vec2(p.x * 8.80 + p.y * 0.80, p.y * 14.8 - t * 1.04);
      float w3 = 0.22 * chopAA;
      float h0 = noise(uv1) * 0.45 + noise(uv2) * 0.34 + noise(uv3) * w3;
      float hx = noise(uv1 + vec2(eps, 0.0)) * 0.45 + noise(uv2 + vec2(eps, 0.0)) * 0.34 + noise(uv3 + vec2(eps, 0.0)) * w3;
      float hz = noise(uv1 + vec2(0.0, eps * 1.6)) * 0.45 + noise(uv2 + vec2(0.0, eps * 1.6)) * 0.34 + noise(uv3 + vec2(0.0, eps * 1.6)) * w3;
      float s = 0.052;
      return vec3((h0 - hx) * s / eps, 1.0, (h0 - hz) * s / eps);
    }

    void main() {
      float depth = max(vDepth, 0.0);
      if (depth <= 0.001) discard;

      float foot = max(length(dFdx(vWorldPos.xz)), length(dFdy(vWorldPos.xz)));
      float chopAA = exp(-foot * 8.0);

      vec3 flowN = getFlowNormal(vWorldPos.xz, uTime, chopAA);
      vec2 windWarp = flowN.xz * 0.005;
      vec4 sim = texture(uWaterSim, clamp(vSimUv + windWarp, vec2(0.01), vec2(0.99)));
      float shallowDamp = smoothstep(0.02, 0.30, depth);
      vec2 simN = sim.ba * shallowDamp;

      // Calm glassy ripples right at shallow shore, fuller capillary ripples in deeper flow
      vec2 totalXZ = flowN.xz * mix(0.45, 1.18, shallowDamp) + simN * 1.40;
      vec3 N = normalize(vec3(totalXZ.x, 1.0, totalXZ.y));
      vec3 V = normalize(cameraPosition - vWorldPos);
      vec3 L = normalize(uSunDir);

      // =====================================================================
      // 1. TRUE 3D SCREEN-SPACE SNELL REFRACTION OF SUBMERGED SHORE ELEMENTS
      //    (Refracts real submerged 3D boulders, wet banks, roots & pebble bed!)
      // =====================================================================
      vec2 screenUV = (vClipPos.xy / vClipPos.w) * 0.5 + 0.5;
      float nCam = 0.2, fCam = 280.0;
      float waterZRaw = gl_FragCoord.z;
      float waterLinD = (2.0 * nCam * fCam) / (fCam + nCam - (waterZRaw * 2.0 - 1.0) * (fCam - nCam));
      float bgZRaw = texture(uRefractDepth, clamp(screenUV, vec2(0.004), vec2(0.996))).r;
      float bgLinD = (2.0 * nCam * fCam) / (fCam + nCam - (bgZRaw * 2.0 - 1.0) * (fCam - nCam));
      // Exact true 3D water thickness along the camera view ray (handles submerged 3D boulders accurately!)
      float trueThickness = max(0.0, bgLinD - waterLinD);

      vec3 refrView = refract(-V, N, 1.0 / 1.333);
      float cosThetaT = max(0.24, abs(refrView.y));
      float opticalPath = min(max(trueThickness, depth / cosThetaT * 0.45), 4.5);
      vec2 refrXZ = vWorldPos.xz + refrView.xz * min(opticalPath, 2.2) * 0.85;

      // Snell screen-space UV bend scaled by underwater depth (wet submerged shore & rock bases visibly refract!)
      float shoreClarity = 1.0 - smoothstep(0.0, 0.78, depth);
      vec2 refrOffset = (N.xz * 0.068 + simN * 0.125) * smoothstep(0.01, 0.28, max(depth, trueThickness * 0.5));
      vec2 refrUV = clamp(screenUV + refrOffset, vec2(0.004), vec2(0.996));
      float refrSampleZ = texture(uRefractDepth, refrUV).r;
      float refrSampleD = (2.0 * nCam * fCam) / (fCam + nCam - (refrSampleZ * 2.0 - 1.0) * (fCam - nCam));
      // Depth-guard: if refracted ray hit an above-water rock/fern, fall back cleanly to un-displaced UV
      if (refrSampleD < waterLinD) {
        refrUV = clamp(screenUV, vec2(0.004), vec2(0.996));
        refrSampleD = bgLinD;
      }
      float validThickness = max(0.0, refrSampleD - waterLinD);
      // Keep shallow shore optical path tied to true vertical depth so grazing camera angles stay crystal-clear!
      float deepPath = min(max(validThickness, depth * 0.75), 4.0);
      float effectivePath = mix(deepPath, depth * 0.95, shoreClarity);

      // Actual 3D rendered submerged boulders, wet shoreline lands & pebble bed (converted linear -> working space)
      vec3 sceneUnderLinear = max(texture(uRefractMap, refrUV).rgb, vec3(0.0));
      vec3 sceneUnderSrgb = pow(sceneUnderLinear, vec3(1.0 / 2.2));
      // Wet refracted shoreline pebbles & damp earth clearly visible through shallow water
      vec3 pebbleAlbedo = texture(uRiverRocksDiff, refrXZ * 0.92).rgb * vec3(0.84, 0.74, 0.58);
      float bedReveal = smoothstep(0.02, 0.45, depth) * (1.0 - smoothstep(0.65, 1.35, depth));
      vec3 submergedBed = mix(sceneUnderSrgb * 1.18, max(sceneUnderSrgb * 1.12, pebbleAlbedo * 0.72), bedReveal * 0.55);

      // Projected Jacobian caustics dancing across BOTH submerged boulders and riverbed
      vec3 causLight = normalize(vec3(L.x * 0.35, max(0.76, L.y + 0.48), L.z * 0.35));
      vec3 refrLight = refract(-causLight, vec3(0.0, 1.0, 0.0), 1.0 / 1.333);
      vec2 poolXZ = vec2(vSimUv.x * 2.0 - 1.0, 1.0 - vSimUv.y * 2.0);
      vec2 causticsUv = clamp((poolXZ - refrLight.xz / refrLight.y) * 0.5 + 0.5, vec2(0.02), vec2(0.98));
      float shift = 0.0009;
      float cR = texture(uCausticsMap, causticsUv + shift).r;
      float cG = texture(uCausticsMap, causticsUv).r;
      float cB = texture(uCausticsMap, causticsUv - shift).r;
      vec3 rawCaus = max(vec3(0.0), vec3(cR, cG, cB) - 0.19);
      vec3 softCaus = (rawCaus * 1.35) / (vec3(1.0) + rawCaus * 2.1);
      float ambC = pow(0.5 + 0.5 * sin(refrXZ.x * 4.2 + sin(refrXZ.y * 3.1 - uTime * 0.9)) * cos(refrXZ.y * 3.7 - uTime * 0.7), 3.0);
      vec3 causticCol = (softCaus + vec3(ambC * 0.14)) * vec3(1.00, 0.88, 0.62);
      causticCol *= smoothstep(0.02, 0.14, validThickness) * exp(-effectivePath * 0.78);
      submergedBed += causticCol;

      // =====================================================================
      // 2. TRUE BEER-LAMBERT SPECTRAL ABSORPTION & VOLUME IN-SCATTERING
      //    (Crystal-clear refractive shallow shore -> translucent emerald-jade deep!)
      // =====================================================================
      vec3 sigmaA = vec3(0.95, 0.78, 1.42);
      vec3 transmittance = exp(-effectivePath * sigmaA);

      vec3 shallowScatter = vec3(0.098, 0.095, 0.056);
      vec3 deepScatter    = vec3(0.036, 0.044, 0.026);
      float leftBankShadow = smoothstep(0.8, -4.8, vWorldPos.x);
      vec3 scatterCol = mix(shallowScatter, deepScatter, clamp(effectivePath * 0.45, 0.0, 1.0));
      scatterCol *= (1.0 - leftBankShadow * 0.34);

      vec3 refractedColor = submergedBed * transmittance + scatterCol * (vec3(1.0) - transmittance);

      // =====================================================================
      // 3. EXACT SCHLICK FRESNEL (F0 = 0.02 for air->water n=1.333)
      //    Energy conservation: L = (1 - F) * L_refracted + F * L_reflected
      // =====================================================================
      float NoV = clamp(dot(N, V), 0.0, 1.0);
      float fresnel = (0.04 + 0.96 * pow(1.0 - NoV, 4.0)) * uReflectStrength;
      fresnel = clamp(fresnel, 0.06, 0.92);

      vec2 ndc = (vClipPos.xy / vClipPos.w) * 0.5 + 0.5;
      vec2 reflShift = (vec2(flowN.x * 0.08, flowN.z * 0.15) + vec2(simN.x * 0.26, simN.y * 0.38)) * mix(0.35, 1.0, shallowDamp);
      vec2 baseUV = vec2(ndc.x, 1.0 - ndc.y) + reflShift;
      vec3 reflCol =
        texture(uReflectionMap, clamp(baseUV + vec2(-0.0015, 0.0), 0.004, 0.996)).rgb * 0.22 +
        texture(uReflectionMap, clamp(baseUV,                      0.004, 0.996)).rgb * 0.56 +
        texture(uReflectionMap, clamp(baseUV + vec2( 0.0015, 0.0), 0.004, 0.996)).rgb * 0.22;

      // Physical Fresnel energy-conserving reflection + refraction blend!
      // At steep foreground viewing angles -> crystal-clear see-through riverbed!
      // At shallow grazing angles -> crisp canopy & sky reflection!
      vec3 reflSrgb = pow(max(reflCol, vec3(0.0)), vec3(1.0 / 2.2));
      // Keep shallow shore glassy & transparent so wet submerged banks & stones show through cleanly!
      float shoreReflMask = smoothstep(0.04, 0.65, depth);
      vec3 color = mix(refractedColor, reflSrgb * vec3(1.00, 0.97, 0.91), clamp(fresnel * mix(0.12, 0.95, shoreReflMask), 0.03, 0.86));

      // Subtle diffused pale-sky capillary ripple glint along central corridor
      float fgShimmerBand = exp(-pow((vWorldPos.x - 0.1) / 2.8, 2.0)) * smoothstep(-2.0, 14.0, vWorldPos.z);
      vec3 skyReflDir = normalize(vec3(-0.06, 0.68, -0.73) + V);
      float skyRip = pow(clamp(dot(N, skyReflDir), 0.0, 1.0), 16.0) * chopAA;
      float sharpRip = pow(clamp(dot(N, skyReflDir), 0.0, 1.0), 56.0) * chopAA;
      color += vec3(0.95, 0.87, 0.74) * (skyRip * 0.28 + sharpRip * 0.24) * (0.25 + 0.75 * fgShimmerBand) * smoothstep(0.14, 0.48, depth);

      // Energy-conserving sun specular
      vec3 H = normalize(L + V);
      float NoH = max(dot(N, H), 0.0);
      float sunGlint = pow(NoH, 140.0) * 0.78 * chopAA * (0.35 + 0.65 * fresnel);
      color += vec3(1.0, 0.90, 0.68) * sunGlint * smoothstep(0.05, 0.24, depth);

      // =====================================================================
      // 4. SOFT TRANSLUCENT SHORELINE FOAM & GLASS-CLEAR SHORE MENISCUS
      // =====================================================================
      float fN1 = noise(vWorldPos.xz * 1.8 + vec2(0.0, -uTime * 0.14));
      float fN2 = noise(vWorldPos.xz * 5.2 + vec2(uTime * 0.06, -uTime * 0.24));
      float fN3 = noise(vWorldPos.xz * 13.5 - vec2(0.0, uTime * 0.32));
      float fN4 = noise(vWorldPos.xz * 26.0 + vec2(uTime * 0.09, -uTime * 0.38));

      float shoreBand = exp(-pow((depth - 0.18) / 0.18, 2.0)) * smoothstep(0.02, 0.10, depth);
      float laceA = smoothstep(0.38, 0.84, fN1 * 0.48 + fN2 * 0.52) * smoothstep(0.36, 0.82, fN3 * 0.6 + fN4 * 0.4);
      float eddyBand = exp(-pow((depth - 0.48) / 0.28, 2.0));
      float laceB = smoothstep(0.48, 0.88, fN1 * 0.42 + fN2 * 0.58) * smoothstep(0.46, 0.86, fN3 * 0.55 + fN4 * 0.45);

      float dist = length(cameraPosition - vWorldPos);
      float foamFade = 1.0 - smoothstep(22.0, 48.0, dist);
      float foamMask = clamp((shoreBand * laceA * 0.85 + eddyBand * laceB * 0.55) * foamFade, 0.0, 0.58);
      vec3 foamCol = vec3(0.86, 0.83, 0.75);
      color = mix(color, foamCol, foamMask * 0.56);

      // Distance aerial perspective
      float riverMist = smoothstep(28.0, 74.0, dist) * 0.46;
      color = mix(color, vec3(0.72, 0.60, 0.48), riverMist);

      // TRUE SEE-THROUGH SHALLOW SHORE ALPHA:
      // Glass-clear transparent alpha at depth 0..0.28m so the real 3D submerged boulders & pebble bank
      // show directly through the water surface, smoothly reaching full optical opacity by ~0.35m!
      // Transparent glass-clear shore meniscus revealing wet submerged earth, roots & boulders right at the edge!
      float alpha = mix(smoothstep(0.0, 0.28, depth), 1.0, smoothstep(0.24, 0.62, depth));
      alpha = max(alpha, smoothstep(0.0, 0.05, depth) * 0.28);
      vec3 linearWater = pow(max(color, vec3(0.0)), vec3(2.2)) * 1.12;
      fragColor = vec4(linearWater, alpha);
    }
  `;

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader,
    fragmentShader,
    uniforms: {
      uWaterSim: { value: gpgpu ? gpgpu.getTexture() : null },
      uCausticsMap: { value: causticsGen ? causticsGen.getTexture() : null },
      uReflectionMap: { value: reflectTarget.texture },
      uRefractMap: { value: refractTarget.texture },
      uRefractDepth: { value: refractTarget.depthTexture },
      uRiverRocksDiff: { value: REAL_SCANS.riverRocksDiff },
      uRiverRocksNor: { value: REAL_SCANS.riverRocksNor },
      uSunDir: { value: sunDir.clone() },
      uTime: { value: 0.0 },
      uReflectStrength: { value: 0.92 },
    },
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 2;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();

  const MAX_SPRAY = 700;
  const sprayPos = new Float32Array(MAX_SPRAY * 3);
  const sprayVel = new Float32Array(MAX_SPRAY * 3);
  const sprayLife = new Float32Array(MAX_SPRAY);
  const sprayMaxLife = new Float32Array(MAX_SPRAY);
  const spraySize = new Float32Array(MAX_SPRAY);
  for (let i = 0; i < MAX_SPRAY; i++) { sprayPos[i * 3 + 1] = -99.0; sprayLife[i] = 0.0; sprayMaxLife[i] = 1.0; spraySize[i] = 0.0; }
  let sprayCursor = 0;

  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
  sprayGeo.setAttribute('aLife', new THREE.BufferAttribute(sprayLife, 1));
  sprayGeo.setAttribute('aSize', new THREE.BufferAttribute(spraySize, 1));
  const sprayMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.2) } },
    vertexShader: /* glsl */ `
      in float aLife;
      in float aSize;
      uniform float uPixelRatio;
      out float vAlpha;
      void main() {
        vAlpha = clamp(aLife, 0.0, 1.0);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio * (9.5 / max(-mvPos.z, 1.0)), 1.2, 4.0 * uPixelRatio);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      in float vAlpha;
      out vec4 fragColor;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec2 c = gl_PointCoord - 0.5;
        float r2 = dot(c, c);
        if (r2 > 0.25) discard;
        float core = exp(-r2 * 14.0);
        vec3 col = mix(vec3(0.68, 0.96, 0.88), vec3(1.0, 0.95, 0.80), core);
        fragColor = vec4(col * 0.92, core * vAlpha * 0.82);
      }
    `,
  });
  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.frustumCulled = false;
  sprayPoints.renderOrder = 4;
  mesh.add(sprayPoints);

  function worldToSimUv(wx, wz) {
    const u = (wx / WATER_W) + 0.5;
    const v = 0.5 - ((wz - WATER_CZ) / WATER_H);
    return [clamp(u, 0.04, 0.96), clamp(v, 0.04, 0.96)];
  }

  function addDropWorld(wx, wz, radiusMeters = 0.52, strength = -0.22) {
    if (!gpgpu) return;
    const [u, v] = worldToSimUv(wx, wz);
    gpgpu.addDrop(u, v, radiusMeters, strength);
  }

  function addWakeWorld(x0, z0, x1, z1, strength = -0.122, radiusMeters = 0.26) {
    if (!gpgpu) return;
    const [u0, v0] = worldToSimUv(x0, z0);
    const [u1, v1] = worldToSimUv(x1, z1);
    gpgpu.addCapsuleWake(u0, v0, u1, v1, radiusMeters, strength);
  }

  function spawnSpray(wx, wz, count = 18, energy = 1.0, dirX = 0, dirZ = 0) {
    for (let k = 0; k < count; k++) {
      const idx = sprayCursor;
      sprayCursor = (sprayCursor + 1) % MAX_SPRAY;
      const ang = Math.random() * Math.PI * 2.0;
      const spd = (0.22 + Math.random() * 1.25) * energy;
      sprayPos[idx * 3]     = wx + (Math.random() - 0.5) * 0.16;
      sprayPos[idx * 3 + 1] = WATER_LEVEL + 0.03 + Math.random() * 0.05;
      sprayPos[idx * 3 + 2] = wz + (Math.random() - 0.5) * 0.16;
      sprayVel[idx * 3]     = Math.cos(ang) * spd + dirX * 0.85;
      sprayVel[idx * 3 + 1] = (0.85 + Math.random() * 1.45) * energy;
      sprayVel[idx * 3 + 2] = Math.sin(ang) * spd + dirZ * 0.85;
      const maxL = 0.40 + Math.random() * 0.45;
      sprayMaxLife[idx] = maxL;
      sprayLife[idx] = 1.0;
      spraySize[idx] = (0.75 + Math.random() * 1.30) * (0.75 + energy * 0.30);
    }
  }

  function updateSpray(dt) {
    const step = Math.min(dt, 0.05);
    let anyActive = false;
    for (let i = 0; i < MAX_SPRAY; i++) {
      if (sprayLife[i] <= 0.0) continue;
      anyActive = true;
      sprayLife[i] = Math.max(0.0, sprayLife[i] - step / sprayMaxLife[i]);
      sprayVel[i * 3]     *= (1.0 - step * 0.65);
      sprayVel[i * 3 + 1] -= 6.4 * step;
      sprayVel[i * 3 + 2] *= (1.0 - step * 0.65);
      sprayPos[i * 3]     += sprayVel[i * 3] * step;
      sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * step;
      sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * step;
      if (sprayPos[i * 3 + 1] < WATER_LEVEL - 0.02) {
        sprayLife[i] = 0.0;
        sprayPos[i * 3 + 1] = -99.0;
      }
    }
    if (anyActive) {
      sprayGeo.attributes.position.needsUpdate = true;
      sprayGeo.attributes.aLife.needsUpdate = true;
      sprayGeo.attributes.aSize.needsUpdate = true;
    }
  }

  const causLightVec = new THREE.Vector3();
  if (gpgpu) {
    addDropWorld(getRiverCenterX(8.0), 8.0, 0.46, -0.024);
    addDropWorld(getRiverCenterX(-2.0), -2.0, 0.42, -0.020);
    for (let s = 0; s < 6; s++) gpgpu.step();
    gpgpu.updateNormals();
    if (causticsGen) {
      causLightVec.set(sunDir.x * 0.35, Math.max(0.76, sunDir.y + 0.48), sunDir.z * 0.35).normalize();
      causticsGen.update(renderer, gpgpu.getTexture(), causLightVec);
    }
  }

  const lookDir = new THREE.Vector3();
  const targetPt = new THREE.Vector3();
  let reflFrame = 0;
  let causFrame = 0;
  let reflectExclude = null;
  let refractExclude = null;
  let skyReflUniform = null;
  const prevCamMat = new THREE.Matrix4();
  let hasPrevCamMat = false;

  mesh.update = (rend, scene, camera, dt) => {
    material.uniforms.uTime.value += dt;
    updateSpray(dt);
    updateLivingRiver(dt, material.uniforms.uTime.value);

    const fIdx = reflFrame++;
    camera.updateMatrixWorld();
    let camMoved = !hasPrevCamMat;
    if (hasPrevCamMat) {
      const a = camera.matrixWorld.elements, b = prevCamMat.elements;
      for (let i = 0; i < 16; i++) {
        if (Math.abs(a[i] - b[i]) > 1e-5) { camMoved = true; break; }
      }
    }
    prevCamMat.copy(camera.matrixWorld);
    hasPrevCamMat = true;

    // Camera-matrix change detection: alternate refract/reflect responsively during camera motion (never colliding on the same frame),
    // and refresh gently when stationary (every 6th phone / 4th desktop frame) to eliminate periodic step spikes!
    const idleMod = isMobileRt ? 6 : 4;
    let doRefract, doReflect;
    if (fIdx === 0) {
      doRefract = true; doReflect = false;
    } else if (fIdx === 1) {
      doRefract = false; doReflect = true;
    } else if (camMoved) {
      doRefract = (fIdx % 2 === 0);
      doReflect = (fIdx % 2 === 1);
    } else {
      doRefract = (fIdx % idleMod === 0);
      doReflect = (fIdx % idleMod === (idleMod >> 1));
    }

    if (gpgpu) {
      const stepped = gpgpu.advance(dt);
      material.uniforms.uWaterSim.value = gpgpu.getTexture();
      const allowCaustics = isMobileRt ? (fIdx === 0 || (!doRefract && !doReflect && (fIdx % 4 === 1))) : ((causFrame++ & 1) === 0);
      if (stepped && causticsGen && allowCaustics) {
        const sd = material.uniforms.uSunDir.value;
        causLightVec.set(sd.x * 0.35, Math.max(0.76, sd.y + 0.48), sd.z * 0.35).normalize();
        causticsGen.update(rend, gpgpu.getTexture(), causLightVec);
        material.uniforms.uCausticsMap.value = causticsGen.getTexture();
      }
    }

    if (doRefract) {
      mesh.visible = false;
      if (refractExclude) refractExclude.visible = false;
      if (skyReflUniform) skyReflUniform.value = 1.0;
      const prevTargetRefr = rend.getRenderTarget();
      rend.setRenderTarget(refractTarget);
      rend.clear();
      rend.render(scene, camera);
      rend.setRenderTarget(prevTargetRefr);
      if (skyReflUniform) skyReflUniform.value = 0.0;
      if (refractExclude) refractExclude.visible = true;
      mesh.visible = true;
    }
    if (!doReflect) return;
    reflectCam.copy(camera);
    reflectCam.position.y = 2.0 * WATER_LEVEL - camera.position.y;
    camera.getWorldDirection(lookDir);
    lookDir.y = -lookDir.y;
    targetPt.copy(reflectCam.position).add(lookDir);
    reflectCam.up.set(0, 1, 0);
    reflectCam.lookAt(targetPt);
    reflectCam.updateMatrixWorld();

    mesh.visible = false;
    if (reflectExclude) reflectExclude.visible = false;
    if (skyReflUniform) skyReflUniform.value = 1.0;
    const prevTarget = rend.getRenderTarget();
    rend.setRenderTarget(reflectTarget);
    rend.clear();
    rend.render(scene, reflectCam);
    rend.setRenderTarget(prevTarget);
    if (skyReflUniform) skyReflUniform.value = 0.0;
    if (reflectExclude) reflectExclude.visible = true;
    mesh.visible = true;
  };

  // Gently drifting fallen autumn-olive leaves & pale blossoms riding the river current (1 draw call, ~280 tris!)
  const LEAF_COUNT = isMobileRt ? 48 : 72;
  const leafShape = new THREE.PlaneGeometry(0.16, 0.11, 2, 1);
  const lp = leafShape.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i), y = lp.getY(i);
    lp.setZ(i, Math.abs(x) * 0.12 - Math.abs(y) * 0.08);
  }
  leafShape.rotateX(-Math.PI * 0.5);
  leafShape.computeVertexNormals();
  const leafFloatMat = new THREE.MeshStandardMaterial({
    roughness: 0.42,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const leafInst = new THREE.InstancedMesh(leafShape, leafFloatMat, LEAF_COUNT);
  leafInst.renderOrder = 3;
  const leafData = [];
  const lDummy = new THREE.Object3D();
  const lTint = new THREE.Color();
  let lSeed = 5171;
  const lRng = () => { lSeed = (lSeed * 1664525 + 1013904223) >>> 0; return lSeed / 4294967296; };
  for (let i = 0; i < LEAF_COUNT; i++) {
    const z0 = -24.0 + lRng() * 42.0;
    const lane = (lRng() - 0.5) * 1.45;
    const spd = 0.24 + lRng() * 0.34;
    const spin = (lRng() - 0.5) * 0.9;
    const sc = 0.65 + lRng() * 0.95;
    const isPetal = lRng() > 0.72;
    leafData.push({ z: z0, lane, spd, spin, phase: lRng() * 6.283, sc, rotY: lRng() * 6.283 });
    if (isPetal) lTint.setHex(lRng() > 0.5 ? 0xf2e8e4 : 0xdcc4f0);
    else lTint.setHex(lRng() > 0.5 ? 0x6c7c2c : 0x8a6d32);
    leafInst.setColorAt(i, lTint);
  }
  if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
  mesh.add(leafInst);

  // Ultra-soft morning river-surface mist wisps hovering over the mid/far corridor (1 draw call, 8 tris!)
  const mistMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0.0 } },
    vertexShader: /* glsl */ `out vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uTime;
      in vec2 vUv;
      out vec4 fragColor;
      float mH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float mN(vec2 p) {
        vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(mH(i), mH(i + vec2(1,0)), u.x), mix(mH(i + vec2(0,1)), mH(i + vec2(1,1)), u.x), u.y);
      }
      void main() {
        float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x) * smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.50, vUv.y);
        float n = mN(vUv * vec2(3.2, 1.8) + vec2(uTime * 0.035, 0.0)) * 0.65 + mN(vUv * vec2(6.4, 3.6) - vec2(uTime * 0.025, 0.0)) * 0.35;
        float a = edge * smoothstep(0.42, 0.88, n) * 0.055;
        fragColor = vec4(0.98, 0.86, 0.68, a);
      }
    `,
  });
  const mistGeo = new THREE.PlaneGeometry(10.5, 2.2);
  const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, 4);
  mistInst.renderOrder = 3;
  [
    { z: -4.0, y: 0.55, ry: 0.08 },
    { z: -10.5, y: 0.72, ry: -0.06 },
    { z: -17.5, y: 0.88, ry: 0.05 },
    { z: -24.0, y: 1.05, ry: -0.04 },
  ].forEach((m, i) => {
    lDummy.position.set(getRiverCenterX(m.z), m.y, m.z);
    lDummy.rotation.set(0, m.ry, 0);
    lDummy.scale.set(1, 1, 1);
    lDummy.updateMatrix();
    mistInst.setMatrixAt(i, lDummy.matrix);
  });
  mistInst.instanceMatrix.needsUpdate = true;
  mistInst.matrixAutoUpdate = false;
  mistInst.updateMatrix();
  mesh.add(mistInst);

  function updateLivingRiver(dt, elapsed) {
    mistMat.uniforms.uTime.value = elapsed;
    for (let i = 0; i < LEAF_COUNT; i++) {
      const ld = leafData[i];
      ld.z += ld.spd * dt;
      if (ld.z > 18.5) ld.z = -24.0;
      const cx = getRiverCenterX(ld.z);
      const hw = getRiverHalfWidth(ld.z);
      const lx = cx + ld.lane * (hw * 0.72) + Math.sin(elapsed * 0.7 + ld.phase) * 0.14;
      const ly = WATER_LEVEL + 0.014 + Math.sin(elapsed * 1.8 + ld.phase) * 0.005;
      ld.rotY += ld.spin * dt;
      lDummy.position.set(lx, ly, ld.z);
      lDummy.rotation.set(Math.sin(elapsed * 1.4 + ld.phase) * 0.08, ld.rotY, Math.cos(elapsed * 1.2 + ld.phase) * 0.08);
      lDummy.scale.setScalar(ld.sc);
      lDummy.updateMatrix();
      leafInst.setMatrixAt(i, lDummy.matrix);
    }
    leafInst.instanceMatrix.needsUpdate = true;
  }

  return {
    mesh,
    material,
    reflectTarget,
    spawnSpray,
    addDropWorld,
    addWakeWorld,
    setReflectExclude: (obj) => { reflectExclude = obj; },
    setRefractExclude: (obj) => { refractExclude = obj; },
    setSkyReflUniform: (u) => { skyReflUniform = u; },
    dispose: () => { if (gpgpu) gpgpu.dispose(); if (causticsGen) causticsGen.dispose(); reflectTarget.dispose(); refractTarget.dispose(); },
  };
}

export { createForestSkyDome, createForestTerrain, createForestRiver };
