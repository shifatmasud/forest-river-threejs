import * as THREE from 'three';

// =========================================================================
// 1. REAL POLY HAVEN CC0 FOREST PBR SCANS + 1:1 REFERENCE S-CURVE RIVER
// =========================================================================
const SUN_DIRECTION = new THREE.Vector3(-0.78, 0.38, -0.49).normalize();
const WATER_LEVEL = 0.0;

function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

// Verified HTTP 200 CORS-enabled Poly Haven CC0 1K PBR scans
export const REAL_SCAN_URIS = {
  forestFloorDiff: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/forest_leaves_02/forest_leaves_02_diffuse_1k.jpg',
  forestFloorNor:  'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/forest_leaves_02/forest_leaves_02_nor_gl_1k.jpg',
  forestFloorRough:'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/forest_leaves_02/forest_leaves_02_rough_1k.jpg',
  mudLeavesDiff:   'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brown_mud_leaves_01/brown_mud_leaves_01_diff_1k.jpg',
  mudLeavesNor:    'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brown_mud_leaves_01/brown_mud_leaves_01_nor_gl_1k.jpg',
  barkDiff:        'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/bark_willow/bark_willow_diff_1k.jpg',
  barkNor:         'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/bark_willow/bark_willow_nor_gl_1k.jpg',
  mossRockDiff:    'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/mossy_rock/mossy_rock_diff_1k.jpg',
  mossRockNor:     'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/mossy_rock/mossy_rock_nor_gl_1k.jpg',
  boulderDiff:     'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_boulder_dry/rock_boulder_dry_diff_1k.jpg',
  boulderNor:      'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_boulder_dry/rock_boulder_dry_nor_gl_1k.jpg',
  riverRocksDiff:  'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/river_small_rocks/river_small_rocks_diff_1k.jpg',
  riverRocksNor:   'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/river_small_rocks/river_small_rocks_nor_gl_1k.jpg',
  realLeavesDiff:  'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/leaves_forest_ground/leaves_forest_ground_diff_1k.jpg',
  realLeavesNor:   'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/leaves_forest_ground/leaves_forest_ground_nor_gl_1k.jpg',
};

const _texLoader = new THREE.TextureLoader();
_texLoader.setCrossOrigin('anonymous');

export function loadRealScanTex(url, isColor = true, repX = 1, repY = 1) {
  const tex = _texLoader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

export const REAL_SCANS = {
  forestFloorDiff:  loadRealScanTex(REAL_SCAN_URIS.forestFloorDiff, true, 1, 1),
  forestFloorNor:   loadRealScanTex(REAL_SCAN_URIS.forestFloorNor, false, 1, 1),
  forestFloorRough: loadRealScanTex(REAL_SCAN_URIS.forestFloorRough, false, 1, 1),
  mudLeavesDiff:    loadRealScanTex(REAL_SCAN_URIS.mudLeavesDiff, true, 1, 1),
  mudLeavesNor:     loadRealScanTex(REAL_SCAN_URIS.mudLeavesNor, false, 1, 1),
  barkDiff:         loadRealScanTex(REAL_SCAN_URIS.barkDiff, true, 2, 5),
  barkNor:          loadRealScanTex(REAL_SCAN_URIS.barkNor, false, 2, 5),
  mossRockDiff:     loadRealScanTex(REAL_SCAN_URIS.mossRockDiff, true, 2, 2),
  mossRockNor:      loadRealScanTex(REAL_SCAN_URIS.mossRockNor, false, 2, 2),
  boulderDiff:      loadRealScanTex(REAL_SCAN_URIS.boulderDiff, true, 2, 2),
  boulderNor:       loadRealScanTex(REAL_SCAN_URIS.boulderNor, false, 2, 2),
  riverRocksDiff:   loadRealScanTex(REAL_SCAN_URIS.riverRocksDiff, true, 1, 1),
  riverRocksNor:    loadRealScanTex(REAL_SCAN_URIS.riverRocksNor, false, 1, 1),
  realLeavesDiff:   loadRealScanTex(REAL_SCAN_URIS.realLeavesDiff, true, 2, 2),
  realLeavesNor:    loadRealScanTex(REAL_SCAN_URIS.realLeavesNor, false, 2, 2),
};

// 1:1 Reference S-Curve River:
// - Foreground (z = 19 -> 9): enters wide from lower-right (+3.4) sweeping left-center (-2.2)
// - Midground  (z = 7 -> -8): wraps around prominent rocky mossy right headland (z ~ 5..10),
//   then swings right (+1.8) around a left mossy peninsula (z ~ -6)
// - Far        (z = -12 -> -45): tucks gently left (-1.2) behind the dense misty forest wall
export function getRiverCenterX(z) {
  const fgRightSweep = 3.4 * smoothstep(8.0, 20.0, z);
  const midLeftBay   = -2.45 * Math.exp(-Math.pow((z - 4.5) / 6.8, 2));
  const midRightBend =  2.35 * Math.exp(-Math.pow((z + 8.5) / 8.5, 2));
  const farLeftTuck  = -2.20 * smoothstep(-14.0, -34.0, z);
  return fgRightSweep + midLeftBay + midRightBend + farLeftTuck;
}

export function getRiverHalfWidth(z) {
  const fgWide = 2.65 * smoothstep(4.0, 19.0, z);
  const farNarrow = 1.45 * smoothstep(-6.0, -32.0, z);
  const bankLobe = 0.30 * Math.sin(z * 0.36 + 0.7) + 0.18 * Math.cos(z * 0.74 - 0.4);
  const rightHeadland = -0.82 * Math.exp(-Math.pow((z - 6.2) / 2.8, 2));
  const leftHeadland  = -0.58 * Math.exp(-Math.pow((z + 4.8) / 3.2, 2));
  return clamp(3.50 + fgWide - farNarrow + bankLobe + rightHeadland + leftHeadland, 1.65, 6.4);
}

export function getRiverSignedDistance(x, z) {
  const cx = getRiverCenterX(z);
  const hw = getRiverHalfWidth(z);
  const organic = 0.22 * Math.sin(z * 0.55 + x * 0.22) + 0.14 * Math.cos(z * 1.15 - x * 0.35);
  return Math.abs(x - cx) - (hw + organic);
}

export function getTerrainHeight(x, z) {
  const sd = getRiverSignedDistance(x, z);
  let y = 0.0;

  if (sd < 0.0) {
    const inward = clamp(-sd / 3.4, 0.0, 1.0);
    const channel = Math.pow(smoothstep(0.0, 1.0, inward), 0.65);
    const bedNoise = 0.14 * Math.sin(x * 0.42 + z * 0.31) * Math.cos(z * 0.25 - x * 0.18);
    y = -(0.04 + channel * 1.72) + bedNoise * inward;
  } else {
    const bankRise = 0.06 + 0.68 * smoothstep(0.0, 2.6, sd) + 0.82 * smoothstep(2.2, 12.0, sd);
    const outerGentle = 0.55 * smoothstep(10.0, 28.0, sd);
    const mounds =
      0.28 * Math.sin(x * 0.24 + z * 0.18) * Math.cos(z * 0.22 - x * 0.14) +
      0.14 * Math.sin(x * 0.62 - z * 0.48) +
      0.08 * Math.cos(x * 1.15 + z * 0.92);
    const fgLeftRise = 0.55 * smoothstep(-2.0, -9.0, x) * smoothstep(4.0, 16.0, z);
    const fgRightRise = 0.58 * smoothstep(2.5, 10.0, x) * smoothstep(1.0, 14.0, z);
    y = bankRise + outerGentle + mounds * smoothstep(0.2, 2.2, sd) + fgLeftRise + fgRightRise;
  }
  return y;
}

export function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export { WATER_LEVEL, SUN_DIRECTION, clamp, smoothstep };
