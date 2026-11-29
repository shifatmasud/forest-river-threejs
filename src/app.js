import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { WATER_LEVEL, SUN_DIRECTION, clamp, createRng, getRiverSignedDistance } from './assets.js';
import { createForestSkyDome, createForestTerrain, createForestRiver } from './world.js';
import { createForestCanopy } from './trees.js';
import { createRiverUnderstory } from './foliage.js';

const CAMERA_PRESETS = {
  reference: { label: '1:1 Reference', pos: [-0.2, 2.45, 19.6], target: [0.2, 2.25, -14.0] },
  riverSkim: { label: 'River Skim',    pos: [-0.8, 1.15, 14.5], target: [0.6, 1.25, -16.0] },
  canopyRay: { label: 'Canopy Rays',   pos: [2.4, 1.85, 13.0],  target: [-4.2, 6.2, -2.5] },
  overlook:  { label: 'High Overlook', pos: [0.0, 7.6, 23.5],   target: [0.0, 1.2, -12.0] },
};

function createForestAudioEngine() {
  let ctx = null, masterGain = null, windGain = null, windFilter = null, leafGain = null, leafFilter = null, streamGain = null, delayNode = null;
  let enabled = false, initialized = false, lastDropMs = 0;
  const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

  function makeNoiseBuffer(audioCtx, pink) {
    const len = audioCtx.sampleRate * 3;
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (pink) {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.048;
        b6 = white * 0.115926;
      } else {
        data[i] = white * 0.16;
      }
    }
    return buf;
  }

  function init() {
    if (initialized) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.0;
      masterGain.connect(ctx.destination);

      const pinkBuf = makeNoiseBuffer(ctx, true);
      const whiteBuf = makeNoiseBuffer(ctx, false);

      const streamSrc = ctx.createBufferSource();
      streamSrc.buffer = pinkBuf; streamSrc.loop = true;
      const streamFilter = ctx.createBiquadFilter();
      streamFilter.type = 'bandpass'; streamFilter.frequency.value = 460; streamFilter.Q.value = 0.65;
      streamGain = ctx.createGain(); streamGain.gain.value = 0.34;
      const streamLfo = ctx.createOscillator(); streamLfo.frequency.value = 0.18;
      const streamLfoGain = ctx.createGain(); streamLfoGain.gain.value = 90;
      streamLfo.connect(streamLfoGain); streamLfoGain.connect(streamFilter.frequency);
      streamSrc.connect(streamFilter); streamFilter.connect(streamGain); streamGain.connect(masterGain);
      streamSrc.start(); streamLfo.start();

      const windSrc = ctx.createBufferSource();
      windSrc.buffer = pinkBuf; windSrc.loop = true;
      windFilter = ctx.createBiquadFilter(); windFilter.type = 'lowpass'; windFilter.frequency.value = 280;
      windGain = ctx.createGain(); windGain.gain.value = 0.20;
      windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(masterGain);
      windSrc.start();

      const leafSrc = ctx.createBufferSource();
      leafSrc.buffer = whiteBuf; leafSrc.loop = true;
      leafFilter = ctx.createBiquadFilter(); leafFilter.type = 'bandpass'; leafFilter.frequency.value = 1850; leafFilter.Q.value = 2.2;
      leafGain = ctx.createGain(); leafGain.gain.value = 0.04;
      const leafLfo = ctx.createOscillator(); leafLfo.frequency.value = 0.24;
      const leafLfoGain = ctx.createGain(); leafLfoGain.gain.value = 0.02;
      leafLfo.connect(leafLfoGain); leafLfoGain.connect(leafGain.gain);
      leafSrc.connect(leafFilter); leafFilter.connect(leafGain); leafGain.connect(masterGain);
      leafSrc.start(); leafLfo.start();

      delayNode = ctx.createDelay(0.6); delayNode.delayTime.value = 0.26;
      const fb = ctx.createGain(); fb.gain.value = 0.30;
      const delayLp = ctx.createBiquadFilter(); delayLp.type = 'lowpass'; delayLp.frequency.value = 1500;
      delayNode.connect(delayLp); delayLp.connect(fb); fb.connect(delayNode); delayLp.connect(masterGain);

      initialized = true;
      return true;
    } catch (e) { return false; }
  }

  return {
    setEnabled(on) {
      enabled = !!on;
      if (enabled && !init()) return false;
      if (!ctx || !masterGain) return false;
      try {
        if (enabled && ctx.state === 'suspended') ctx.resume();
        const now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(enabled ? 0.56 : 0.0, now, 0.25);
      } catch (e) {}
      return enabled;
    },
    updateScrub(velocity) {
      if (!enabled || !ctx || !windFilter || !leafGain) return;
      const now = ctx.currentTime;
      const v = Math.min(1.0, Math.max(0.0, velocity));
      windFilter.frequency.setTargetAtTime(280 + v * 280, now, 0.14);
      leafGain.gain.setTargetAtTime(0.04 + v * 0.08, now, 0.12);
    },
    triggerWaterDrop(panX, intensity) {
      if (!enabled || !ctx || !masterGain) return;
      const nowMs = performance.now();
      if (nowMs - lastDropMs < 130) return;
      lastDropMs = nowMs;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        const note = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];
        osc.type = 'sine';
        osc.frequency.setValueAtTime(note * 0.90, now);
        osc.frequency.exponentialRampToValueAtTime(note, now + 0.05);
        const amp = Math.min(0.11, 0.035 + intensity * 0.065);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(amp, now + 0.018);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
        osc.connect(env);
        if (typeof ctx.createStereoPanner === 'function') {
          const panner = ctx.createStereoPanner();
          panner.pan.value = Math.max(-0.85, Math.min(0.85, panX));
          env.connect(panner); panner.connect(masterGain);
          if (delayNode) panner.connect(delayNode);
        } else {
          env.connect(masterGain);
          if (delayNode) env.connect(delayNode);
        }
        osc.start(now); osc.stop(now + 0.68);
      } catch (e) {}
    },
    dispose() {
      try { if (ctx) ctx.close(); } catch (e) {}
      ctx = null; initialized = false; enabled = false;
    },
  };
}

function initForestRiverScene() {
  const root = document.getElementById('root');
  if (!root) return;

  const container = document.createElement('div');
  container.style.cssText = 'width:100%;height:100%;position:relative;';
  root.appendChild(container);

  const width = container.clientWidth || window.innerWidth || 1280;
  const height = container.clientHeight || window.innerHeight || 720;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  const getDpr = () => Math.min(window.devicePixelRatio || 1, 1.2);
  let curDpr = getDpr();
  renderer.setPixelRatio(curDpr);
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // Translucent warm golden-hour forest haze (farther start/end so distant tree silhouettes read clearly)
  scene.fog = new THREE.Fog('#b8946e', 34, 118);

  const camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 280);
  camera.position.set(...CAMERA_PRESETS.reference.pos);
  camera.lookAt(...CAMERA_PRESETS.reference.target);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...CAMERA_PRESETS.reference.target);
  controls.enableDamping = true;
  controls.enabled = false;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 6;
  controls.maxDistance = 42;
  controls.update();

  // Warm morning sky + mossy forest bounce hemisphere light (lifts right-bank trunk shadows cleanly)
  scene.add(new THREE.HemisphereLight('#f0dcc4', '#2a3c1c', 1.12));

  // Warm golden-hour directional sun slanting diagonally from upper-left
  const sunLight = new THREE.DirectionalLight('#ffce7c', 4.85);
  sunLight.position.copy(SUN_DIRECTION).multiplyScalar(62);
  sunLight.target.position.set(1.0, 0.0, 2.0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.radius = 2.8;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.035;
  Object.assign(sunLight.shadow.camera, { left: -24, right: 24, top: 20, bottom: -16, near: 20, far: 115 });
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Warm sunlit canopy bounce fill from left-front so right-bank trunks & ferns show rich warm detail
  const warmBounce = new THREE.DirectionalLight('#e8b878', 0.92);
  warmBounce.position.set(-16, 8, 18);
  scene.add(warmBounce);

  // Subtle emerald river fill bouncing upward onto undersides
  const riverBounce = new THREE.DirectionalLight('#6ebfa8', 0.48);
  riverBounce.position.set(4, -5, 12);
  scene.add(riverBounce);

  const sky = createForestSkyDome(SUN_DIRECTION);
  scene.add(sky);
  scene.add(createForestTerrain(SUN_DIRECTION));

  const canopy = createForestCanopy(SUN_DIRECTION);
  scene.add(canopy.group);

  const water = createForestRiver(SUN_DIRECTION, renderer);
  const understory = createRiverUnderstory(SUN_DIRECTION, canopy.windUniforms);
  scene.add(understory.group);
  // Reflect EVERYTHING in the river: ferns, mossy boulders, wildflowers, trunks, canopy & sky!
  water.setReflectExclude(null);
  water.setSkyReflUniform(sky.material.uniforms.uFastRefl);
  renderer.shadowMap.needsUpdate = true;

  // Floating sunlit golden forest pollen / mist motes
  const moteCount = 220;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed = new Float32Array(moteCount);
  const moteSize = new Float32Array(moteCount);
  const moteRng = createRng(9931);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3 + 0] = -8.5 + moteRng() * 17.0;
    motePos[i * 3 + 1] = 0.45 + moteRng() * 5.8;
    motePos[i * 3 + 2] = -14.0 + moteRng() * 30.0;
    moteSeed[i] = moteRng() * 6.2831;
    moteSize[i] = 0.65 + moteRng() * 1.35;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 1));
  moteGeo.setAttribute('aSize', new THREE.BufferAttribute(moteSize, 1));
  const moteMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0.0 }, uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.2) } },
    vertexShader: /* glsl */ `
      in float aSeed; in float aSize;
      uniform float uTime; uniform float uPixelRatio;
      out float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.35 + aSeed) * 0.42;
        p.y += cos(uTime * 0.28 + aSeed * 1.7) * 0.24;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = max(-mv.z, 1.0);
        gl_PointSize = clamp((64.0 * aSize / dist) * uPixelRatio, 2.0, 11.0);
        float shimmer = 0.55 + 0.45 * sin(uTime * 1.1 + aSeed * 2.3);
        vAlpha = shimmer * smoothstep(32.0, 3.5, dist);
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      in float vAlpha; out vec4 fragColor;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float core = smoothstep(0.26, 0.0, d);
        float halo = pow(1.0 - d * 2.0, 2.0) * 0.65;
        fragColor = vec4(1.0, 0.86, 0.54, (core * 0.18 + halo * 0.65) * vAlpha * 0.14);
      }
    `,
  });
  scene.add(new THREE.Points(moteGeo, moteMat));

  // Refined Depth SSAO (zero trunk edge halos!) + Soft Sky-Masked Godrays + Bloom + Disciplined ACES
  const rtW = Math.max(1, Math.round(width * curDpr)), rtH = Math.max(1, Math.round(height * curDpr));
  const postRT = new THREE.WebGLRenderTarget(rtW, rtH, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType });
  postRT.depthTexture = new THREE.DepthTexture(rtW, rtH);
  postRT.depthTexture.type = THREE.UnsignedIntType;
  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const postMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
    uniforms: {
      tDiffuse:      { value: postRT.texture },
      tDepth:        { value: postRT.depthTexture },
      uSunScreenPos: { value: new THREE.Vector2(0.18, 0.86) },
      uTexelSize:    { value: new THREE.Vector2(1.0 / rtW, 1.0 / rtH) },
      uGodrayWeight: { value: 0.42 },
      uBloomWeight:  { value: 0.22 },
    },
    vertexShader: /* glsl */ `out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse;
      uniform sampler2D tDepth;
      uniform vec2 uSunScreenPos;
      uniform vec2 uTexelSize;
      uniform float uGodrayWeight;
      uniform float uBloomWeight;
      in vec2 vUv;
      out vec4 fragColor;

      float getLinearDepth(vec2 uv) {
        float z = texture(tDepth, clamp(uv, vec2(0.002), vec2(0.998))).r;
        float n = 0.2, f = 280.0;
        return (2.0 * n * f) / (f + n - (z * 2.0 - 1.0) * (f - n));
      }

      void main() {
        vec3 baseCol = texture(tDiffuse, vUv).rgb;
        float centerDepth = getLinearDepth(vUv);

        float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

        // Gentle contact-only SSAO with strict depth-diff ceiling so tree trunk silhouettes never get dark outlines
        if (centerDepth < 55.0) {
          float occ = 0.0;
          float aoRad = clamp(0.011 * (10.0 / max(centerDepth, 3.0)), 0.003, 0.014);
          float ang0 = ign * 1.570796;
          float ca = cos(ang0), sa = sin(ang0);
          mat2 rot = mat2(ca, -sa, sa, ca);
          vec2 aoDirs[4] = vec2[4](vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0));
          for (int k = 0; k < 4; k++) {
            float sDepth = getLinearDepth(vUv + (rot * aoDirs[k]) * aoRad);
            float diff = centerDepth - sDepth;
            occ += smoothstep(0.05, 0.35, diff) * smoothstep(1.15, 0.18, abs(diff));
          }
          float ssao = 1.0 - clamp((occ * 0.25) * 0.32, 0.0, 0.24);
          baseCol *= mix(vec3(0.76, 0.78, 0.72), vec3(1.0), ssao);
        }

        // Soft warm sky-masked godrays radiating diagonally from upper-left canopy
        vec2 sunPos = uSunScreenPos;
        vec2 deltaUv = (vUv - sunPos) * (0.90 / 10.0);
        vec2 sampleUv = vUv - deltaUv * (ign * 0.85);
        float illumDecay = 1.0;
        vec3 godrays = vec3(0.0);
        for (int i = 0; i < 10; i++) {
          sampleUv -= deltaUv;
          vec2 clampedUv = clamp(sampleUv, vec2(0.002), vec2(0.998));
          vec3 s = texture(tDiffuse, clampedUv).rgb;
          float sDepth = getLinearDepth(clampedUv);
          float luma = dot(s, vec3(0.299, 0.587, 0.114));
          float isSky = smoothstep(55.0, 150.0, sDepth);
          float skyPass = isSky * smoothstep(0.28, 0.65, luma) * smoothstep(0.28, 0.65, clampedUv.y);
          godrays += s * skyPass * illumDecay;
          illumDecay *= 0.87;
        }
        godrays *= (1.0 / 10.0);
        vec2 toSun = vUv - sunPos;
        float sunDist = length(toSun);
        float radialFalloff = smoothstep(1.35, 0.0, sunDist);
        vec3 col = baseCol + godrays * vec3(1.00, 0.78, 0.44) * uGodrayWeight * radialFalloff;
        col += vec3(1.00, 0.80, 0.48) * exp(-sunDist * 4.5) * 0.06;

        // Subtle 4-tap golden canopy bloom
        vec2 off = uTexelSize * 4.0;
        vec3 bloom = vec3(0.0);
        vec2 taps[4] = vec2[4](vec2(0.85, 0.85), vec2(-0.85, 0.85), vec2(0.85, -0.85), vec2(-0.85, -0.85));
        for (int j = 0; j < 4; j++) {
          vec3 bs = texture(tDiffuse, clamp(vUv + taps[j] * off, vec2(0.002), vec2(0.998))).rgb;
          float bl = dot(bs, vec3(0.299, 0.587, 0.114));
          bloom += bs * smoothstep(0.64, 1.18, bl);
        }
        col += (bloom * 0.25) * vec3(1.0, 0.86, 0.64) * uBloomWeight;

        // Disciplined ACES Filmic tone mapping + warm amber-gold highlights & lifted mossy shadows
        col *= 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.22;
        col *= 1.28;
        const mat3 acesM1 = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
        const mat3 acesM2 = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
        vec3 av = acesM1 * col;
        col = clamp(acesM2 * ((av * (av + 0.0245786) - 0.000090537) / (av * (0.983729 * av + 0.4329510) + 0.238081)), 0.0, 1.0);
        col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));

        // Unified Cinematic 3-Way Color Grading (Lift / Gamma / Gain + Golden-Hour Harmony)
        // Ties sky, godrays, bark, canopy, ferns, mossy boulders & emerald river into ONE cohesive film look
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        // 1. Lift: velvety warm forest-olive shadow floor (prevents crushed blacks & unifies darks)
        col = mix(col + vec3(0.018, 0.022, 0.014), col, smoothstep(0.0, 0.34, luma));
        // 2. Gamma: cohesive warm organic midtone balance (pulls cool greens & cyan toward lush filmic tones)
        col = pow(max(col, vec3(0.0001)), vec3(0.965, 0.995, 1.055));
        // 3. Gain: luminous golden-peach highlight harmony across sky, sunbeams, canopy rims & water reflections
        vec3 shadowTone = vec3(0.94, 0.97, 0.93);
        vec3 hiTone     = vec3(1.06, 0.99, 0.89);
        col *= mix(shadowTone, hiTone, smoothstep(0.22, 0.85, luma));
        // 4. Unified filmic saturation & soft S-curve contrast
        float l2 = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(l2), col, 0.91);
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.18);
        fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }
    `,
  });
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));

  const audioEngine = createForestAudioEngine();

  let windAmp = 0.14;
  let goldenScrub = 0.5;
  let orbitLocked = true;
  let soundOn = false;
  let panelOpen = false;
  let camAnimId = 0;

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2(0, 0);
  const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(WATER_LEVEL));
  const waterHit = new THREE.Vector3();
  let lastWakeMs = 0, lastHitX = 999, lastHitZ = 999, lastPtrX = 0, lastPtrY = 0;
  let scrubWindBoost = 0, targetParallaxX = 0, targetParallaxY = 0, curParallaxX = 0, curParallaxY = 0;
  let isDraggingOrbit = false, waterElapsed = 0, downX = 0, downY = 0;

  function intersectWater(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    pointerNdc.set(nx, ny);
    raycaster.setFromCamera(pointerNdc, camera);
    if (raycaster.ray.intersectPlane(waterPlane, waterHit)) {
      if (waterHit.z > -42 && waterHit.z < 22 && getRiverSignedDistance(waterHit.x, waterHit.z) < 0.05) {
        return { x: waterHit.x, z: waterHit.z, nx, ny };
      }
    }
    return { x: null, z: null, nx, ny };
  }

  let lastMainCalls = 0, lastMainTris = 0;
  function triggerClickRipple(clientX, clientY) {
    const hit = intersectWater(clientX, clientY);
    if (!hit || hit.x === null) return;
    water.addDropWorld(hit.x, hit.z, 0.54, -0.22);
    water.spawnSpray(hit.x, hit.z, 64, 1.0);
    audioEngine.triggerWaterDrop(hit.nx, 0.88);
  }

  function handleWakeTrail(clientX, clientY, isTouch) {
    const hit = intersectWater(clientX, clientY);
    if (!hit) return;
    const dx = hit.nx - lastPtrX, dy = hit.ny - lastPtrY;
    const speed = Math.min(1.0, Math.hypot(dx, dy) * (isTouch ? 16.0 : 12.0));
    lastPtrX = hit.nx; lastPtrY = hit.ny;
    scrubWindBoost = Math.min(0.26, scrubWindBoost + speed * 0.12);
    if (!isDraggingOrbit) { targetParallaxX = hit.nx * 0.15; targetParallaxY = hit.ny * 0.06; }
    audioEngine.updateScrub(speed);

    if (hit.x !== null) {
      const nowMs = performance.now();
      if (lastHitX > 500) { lastHitX = hit.x; lastHitZ = hit.z; return; }
      const vx = hit.x - lastHitX, vz = hit.z - lastHitZ;
      const moveDist = Math.hypot(vx, vz);
      if (nowMs - lastWakeMs > 12 && moveDist > 0.025) {
        const prevX = lastHitX, prevZ = lastHitZ;
        lastWakeMs = nowMs; lastHitX = hit.x; lastHitZ = hit.z;
        const wakeStrength = (isTouch ? -0.128 : -0.110) * (0.76 + 0.45 * speed);
        water.addWakeWorld(prevX, prevZ, hit.x, hit.z, wakeStrength, 0.26);
        if (speed > 0.32) water.spawnSpray(hit.x, hit.z, 6, 0.36 + speed * 0.34, vx / moveDist, vz / moveDist);
      }
    } else {
      lastHitX = 999; lastHitZ = 999;
    }
  }

  window.__forest = {
    triggerRippleNdc: (nx, ny) => {
      const rect = renderer.domElement.getBoundingClientRect();
      triggerClickRipple(rect.left + (nx * 0.5 + 0.5) * rect.width, rect.top + (-ny * 0.5 + 0.5) * rect.height);
    },
    scrubWakeNdc: (nx, ny) => {
      const rect = renderer.domElement.getBoundingClientRect();
      handleWakeTrail(rect.left + (nx * 0.5 + 0.5) * rect.width, rect.top + (-ny * 0.5 + 0.5) * rect.height, true);
    },
    setCamera: (px, py, pz, tx, ty, tz) => { camera.position.set(px, py, pz); controls.target.set(tx, ty, tz); camera.lookAt(tx, ty, tz); controls.update(); },
    getStats: () => ({
      calls: lastMainCalls,
      triangles: lastMainTris,
      programs: renderer.info.programs ? renderer.info.programs.length : 0,
      dpr: renderer.getPixelRatio(),
    }),
  };

  const domEl = renderer.domElement;
  domEl.addEventListener('pointerdown', (e) => {
    isDraggingOrbit = true; downX = e.clientX; downY = e.clientY;
    const hit = intersectWater(e.clientX, e.clientY);
    if (hit && hit.x !== null) { lastHitX = hit.x; lastHitZ = hit.z; lastPtrX = hit.nx; lastPtrY = hit.ny; }
  }, { passive: true });
  window.addEventListener('pointerup', (e) => {
    isDraggingOrbit = false;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) < 10) triggerClickRipple(e.clientX, e.clientY);
    lastHitX = 999; lastHitZ = 999;
  }, { passive: true });
  window.addEventListener('pointercancel', () => { isDraggingOrbit = false; lastHitX = 999; lastHitZ = 999; }, { passive: true });
  domEl.addEventListener('pointermove', (e) => { handleWakeTrail(e.clientX, e.clientY, e.pointerType === 'touch'); }, { passive: true });

  // Build Lean Zero-Dependency Glassmorphic HUD
  const hudPill = document.createElement('button');
  hudPill.className = 'hud-pill';
  hudPill.type = 'button';
  hudPill.innerHTML = '<span style="width:7px;height:7px;border-radius:50%;background:#8be2b4;display:inline-block"></span><span id="studio-lbl">Forest Studio</span>';
  container.appendChild(hudPill);

  const dock = document.createElement('div');
  dock.className = 'scrub-dock';
  dock.innerHTML = `
    <button id="btn-orbit" class="sound-btn" type="button" title="Toggle Orbit Camera">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path id="lock-arc" d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
      <span id="orbit-lbl">Locked</span>
    </button>
    <button id="btn-sound" class="sound-btn" type="button">
      <span id="sound-dot" style="width:6px;height:6px;border-radius:50%;background:#f1c682;display:inline-block"></span>
      <span id="sound-lbl">Sound</span>
    </button>
    <label class="scrub-wrap">
      <span>Sun Scrub</span>
      <input id="inp-sun" class="scrub-slider" type="range" min="0" max="1" step="0.01" value="0.50" />
    </label>
    <span id="scrub-hint" class="scrub-hint">Tap Ripple · Drag Wake</span>
  `;
  container.appendChild(dock);

  const panel = document.createElement('div');
  panel.className = 'hud-panel';
  panel.style.display = 'none';
  const presetBtnsHtml = Object.entries(CAMERA_PRESETS)
    .map(([k, p]) => `<button type="button" class="preset-btn ${k === 'reference' ? 'active' : ''}" data-preset="${k}">${p.label}</button>`)
    .join('');
  panel.innerHTML = `
    <div class="hud-title">Camera Presets</div>
    <div class="preset-grid">${presetBtnsHtml}</div>
    <div class="slider-row">
      <div class="slider-label"><span>Canopy Wind Sway</span><span id="val-wind">0.14</span></div>
      <input id="inp-wind" type="range" min="0" max="0.42" step="0.01" value="0.14" />
    </div>
    <div class="slider-row">
      <div class="slider-label"><span>Water Reflection</span><span id="val-refl">92%</span></div>
      <input id="inp-refl" type="range" min="0.2" max="1.3" step="0.05" value="0.92" />
    </div>
    <div class="slider-row">
      <div class="slider-label"><span>Sunbeam Glow</span><span id="val-beam">90%</span></div>
      <input id="inp-beam" type="range" min="0" max="1.5" step="0.05" value="0.90" />
    </div>
    <div class="slider-row">
      <div class="slider-label"><span>Filmic Exposure</span><span id="val-exp">1.04</span></div>
      <input id="inp-exp" type="range" min="0.8" max="1.4" step="0.02" value="1.04" />
    </div>
    <div class="badge-row"><span>Three.js 0.187.0 WebGL2</span><span>Emerald Forest River</span></div>
  `;
  container.appendChild(panel);

  hudPill.addEventListener('click', () => {
    panelOpen = !panelOpen;
    panel.style.display = panelOpen ? 'block' : 'none';
    document.getElementById('studio-lbl').textContent = panelOpen ? 'Close Studio' : 'Forest Studio';
  });

  document.getElementById('btn-orbit').addEventListener('click', () => {
    orbitLocked = !orbitLocked;
    controls.enabled = !orbitLocked;
    document.getElementById('btn-orbit').classList.toggle('on', !orbitLocked);
    document.getElementById('orbit-lbl').textContent = orbitLocked ? 'Locked' : 'Orbit';
    document.getElementById('lock-arc').setAttribute('d', orbitLocked ? 'M8 11V7a4 4 0 0 1 8 0v4' : 'M8 11V7a4 4 0 0 1 7.6-1.7');
    document.getElementById('scrub-hint').textContent = orbitLocked ? 'Tap Ripple · Drag Wake' : 'Orbit Free · Tap Water';
  });

  document.getElementById('btn-sound').addEventListener('click', () => {
    soundOn = !soundOn;
    audioEngine.setEnabled(soundOn);
    document.getElementById('btn-sound').classList.toggle('on', soundOn);
    document.getElementById('sound-lbl').textContent = soundOn ? 'Sound On' : 'Sound';
    document.getElementById('sound-dot').style.background = soundOn ? '#8be2b4' : '#f1c682';
  });

  document.getElementById('inp-sun').addEventListener('input', (e) => {
    goldenScrub = parseFloat(e.target.value);
    const d = goldenScrub - 0.5;
    const newDir = new THREE.Vector3(-0.78 + d * 0.42, clamp(0.38 + (0.5 - Math.abs(d)) * 0.16, 0.18, 0.56), -0.49).normalize();
    sunLight.color.setRGB(1.0, clamp(0.82 - d * 0.16, 0.66, 0.94), clamp(0.56 + d * 0.22, 0.42, 0.82));
    sunLight.position.copy(newDir).multiplyScalar(62);
    sky.material.uniforms.uSunDir.value.copy(newDir);
    water.material.uniforms.uSunDir.value.copy(newDir);
    scene.fog.color.setRGB(clamp(0.72 + d * 0.08, 0.62, 0.82), clamp(0.58 - Math.abs(d) * 0.06, 0.48, 0.64), clamp(0.43 - d * 0.06, 0.34, 0.52));
    renderer.shadowMap.needsUpdate = true;
  });

  panel.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-preset');
      const preset = CAMERA_PRESETS[key];
      if (!preset) return;
      panel.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
      cancelAnimationFrame(camAnimId);
      const startPos = camera.position.clone(), endPos = new THREE.Vector3(...preset.pos);
      const startTgt = controls.target.clone(), endTgt = new THREE.Vector3(...preset.target);
      let t = 0;
      const stepCam = () => {
        t = Math.min(1, t + 0.05);
        const ease = 1 - Math.pow(1 - t, 3);
        camera.position.lerpVectors(startPos, endPos, ease);
        controls.target.lerpVectors(startTgt, endTgt, ease);
        controls.update();
        if (t < 1) camAnimId = requestAnimationFrame(stepCam);
      };
      camAnimId = requestAnimationFrame(stepCam);
    });
  });

  document.getElementById('inp-wind').addEventListener('input', (e) => {
    windAmp = parseFloat(e.target.value);
    canopy.windUniforms.uWindAmp.value = windAmp;
    document.getElementById('val-wind').textContent = windAmp.toFixed(2);
  });
  document.getElementById('inp-refl').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    water.material.uniforms.uReflectStrength.value = v;
    document.getElementById('val-refl').textContent = Math.round(v * 100) + '%';
  });
  document.getElementById('inp-beam').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    canopy.shaftUniforms.uBeamGlow.value = v;
    document.getElementById('val-beam').textContent = Math.round(v * 100) + '%';
  });
  document.getElementById('inp-exp').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    renderer.toneMappingExposure = v;
    document.getElementById('val-exp').textContent = v.toFixed(2);
  });

  function renderWithPostFX() {
    const scrubDelta = goldenScrub - 0.5;
    const sunX = clamp(0.18 + scrubDelta * 0.26, 0.05, 0.42);
    const sunY = clamp(0.86 - Math.abs(scrubDelta) * 0.14 + scrubDelta * 0.06, 0.68, 0.94);
    postMat.uniforms.uSunScreenPos.value.set(sunX, sunY);
    postMat.uniforms.uGodrayWeight.value = 0.42 + (0.5 - Math.abs(scrubDelta)) * 0.10;
    renderer.setRenderTarget(postRT);
    renderer.render(scene, camera);
    lastMainCalls = renderer.info.render.calls;
    lastMainTris = renderer.info.render.triangles;
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  }

  scene.add(water.mesh);

  let lastTime = performance.now(), smoothDt = 0.016, dprCooldown = 0, dprScale = 1.0;
  const animate = (now) => {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) * 0.001, 0.05);
    lastTime = now;
    waterElapsed += dt;
    scrubWindBoost = Math.max(0, scrubWindBoost - dt * 0.18);
    canopy.windUniforms.uWindAmp.value = Math.min(0.45, windAmp + scrubWindBoost);
    curParallaxX += (targetParallaxX - curParallaxX) * Math.min(1, dt * 4.0);
    curParallaxY += (targetParallaxY - curParallaxY) * Math.min(1, dt * 4.0);
    sky.update(dt);
    canopy.update(now * 0.001);
    controls.update();
    if (!isDraggingOrbit && (Math.abs(curParallaxX) > 0.0005 || Math.abs(curParallaxY) > 0.0005)) {
      camera.position.x += curParallaxX * 0.015;
      camera.position.y += curParallaxY * 0.012;
    }
    water.mesh.update(renderer, scene, camera, dt);
    moteMat.uniforms.uTime.value = now * 0.001;
    renderWithPostFX();

    smoothDt = smoothDt * 0.92 + dt * 0.08;
    dprCooldown = Math.max(0, dprCooldown - dt);
    if (dprCooldown <= 0 && waterElapsed > 2.5) {
      const baseDpr = getDpr();
      let nextScale = dprScale;
      if (smoothDt > 0.032 && dprScale > 0.78) nextScale = Math.max(0.78, dprScale - 0.12);
      else if (smoothDt < 0.019 && dprScale < 1.0) nextScale = Math.min(1.0, dprScale + 0.08);
      if (Math.abs(nextScale - dprScale) > 0.01) {
        dprScale = nextScale;
        curDpr = baseDpr * dprScale;
        const cw = container.clientWidth || window.innerWidth, ch = container.clientHeight || window.innerHeight;
        renderer.setPixelRatio(curDpr);
        renderer.setSize(cw, ch, false);
        const nW = Math.max(1, Math.round(cw * curDpr)), nH = Math.max(1, Math.round(ch * curDpr));
        postRT.setSize(nW, nH);
        postMat.uniforms.uTexelSize.value.set(1.0 / nW, 1.0 / nH);
        dprCooldown = 1.8;
      }
    }
  };
  requestAnimationFrame(animate);

  window.addEventListener('resize', () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    curDpr = getDpr() * dprScale;
    renderer.setPixelRatio(curDpr);
    renderer.setSize(w, h);
    const nW = Math.max(1, Math.round(w * curDpr)), nH = Math.max(1, Math.round(h * curDpr));
    postRT.setSize(nW, nH);
    postMat.uniforms.uTexelSize.value.set(1.0 / nW, 1.0 / nH);
  });
}

initForestRiverScene();
