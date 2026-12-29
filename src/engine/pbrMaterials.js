import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { fbm2D } from './noise.js';

/**
 * Generates procedural PBR textures (albedo, roughness, metalness, bump)
 * using 2D FBM noise and pattern overlays, returning MeshStandardMaterial / MeshPhysicalMaterial.
 */

function makeCanvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function toTexture(canvas, repeatX = 1, repeatY = 1, isSRGB = false) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates noise-driven PBR texture maps (albedo + roughness + bump).
 */
function buildNoiseMaps({
  size = 256,
  baseRGB = [120, 120, 120],
  varRGB = [30, 30, 30],
  noiseScale = 0.06,
  octaves = 4,
  roughBase = 0.65,
  roughVar = 0.25,
  streakX = 1.0,
  streakY = 1.0,
  repeat = [1, 1],
  pattern = null, // optional (x, y, size) => { delta, roughDelta }
}) {
  const albedoC = makeCanvas(size);
  const roughC = makeCanvas(size);
  const bumpC = makeCanvas(size);

  const aCtx = albedoC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const bCtx = bumpC.getContext('2d');

  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n = fbm2D(x * noiseScale * streakX, y * noiseScale * streakY, octaves) * 0.5 + 0.5;
      const pat = pattern ? pattern(x, y, size) : { delta: 0, roughDelta: 0 };

      const r = Math.max(0, Math.min(255, baseRGB[0] + (n - 0.5) * 2 * varRGB[0] + pat.delta));
      const g = Math.max(0, Math.min(255, baseRGB[1] + (n - 0.5) * 2 * varRGB[1] + pat.delta));
      const b = Math.max(0, Math.min(255, baseRGB[2] + (n - 0.5) * 2 * varRGB[2] + pat.delta));

      aImg.data[idx] = r;
      aImg.data[idx + 1] = g;
      aImg.data[idx + 2] = b;
      aImg.data[idx + 3] = 255;

      const roughVal = Math.max(0, Math.min(255, (roughBase + (n - 0.5) * roughVar + pat.roughDelta) * 255));
      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;

      const bumpVal = Math.max(0, Math.min(255, n * 210 + pat.delta * 0.7));
      bImg.data[idx] = bumpVal;
      bImg.data[idx + 1] = bumpVal;
      bImg.data[idx + 2] = bumpVal;
      bImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  // turn the height map into a normal map for proper surface relief
  const nImg = bCtx.createImageData(size, size);
  const h = (x, y) => bImg.data[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (h(x - 1, y) - h(x + 1, y)) * 2.5;
      const ny = (h(x, y + 1) - h(x, y - 1)) * 2.5;
      const len = Math.hypot(nx, ny, 1);
      nImg.data.set([(nx / len) * 127 + 128, (ny / len) * 127 + 128, (1 / len) * 127 + 128, 255], (y * size + x) * 4);
    }
  }
  bCtx.putImageData(nImg, 0, 0);

  return {
    map: toTexture(albedoC, repeat[0], repeat[1], true),
    roughnessMap: toTexture(roughC, repeat[0], repeat[1], false),
    normalMap: toTexture(bumpC, repeat[0], repeat[1], false),
  };
}

export function createProceduralEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const roomEnv = new RoomEnvironment();
  const envRT = pmrem.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  pmrem.dispose();
  return envRT.texture;
}

export function createPBRMaterialLibrary() {
  // 1. Brushed Gunmetal (weapons, receivers, barrels)
  const gunmetalMaps = buildNoiseMaps({
    size: 256,
    baseRGB: [44, 48, 54],
    varRGB: [14, 14, 16],
    noiseScale: 0.08,
    streakX: 0.25,
    streakY: 2.2,
    roughBase: 0.28,
    roughVar: 0.16,
  });
  const gunmetal = new THREE.MeshStandardMaterial({
    ...gunmetalMaps,
    metalness: 0.88,
    roughness: 0.35,
    bumpScale: 0.008,
  });

  // 2. Dark Matte Tactical Polymer (grips, stocks, handguards)
  const polymerMaps = buildNoiseMaps({
    size: 128,
    baseRGB: [30, 32, 35],
    varRGB: [8, 8, 8],
    noiseScale: 0.45,
    roughBase: 0.82,
    roughVar: 0.12,
    pattern: (x, y) => ({
      delta: ((x + y) % 4 === 0) ? -6 : 3,
      roughDelta: 0.04,
    }),
  });
  const tacticalPolymer = new THREE.MeshStandardMaterial({
    ...polymerMaps,
    metalness: 0.08,
    roughness: 0.85,
    bumpScale: 0.012,
  });

  // 3. Desert Tan / FDE Polymer (MW SCAR/M4 accents)
  const tanPolymerMaps = buildNoiseMaps({
    size: 128,
    baseRGB: [158, 138, 108],
    varRGB: [14, 12, 10],
    noiseScale: 0.3,
    roughBase: 0.72,
    roughVar: 0.14,
  });
  const tanPolymer = new THREE.MeshStandardMaterial({
    ...tanPolymerMaps,
    metalness: 0.12,
    roughness: 0.75,
    bumpScale: 0.01,
  });

  // 4. Weathered Concrete (barriers, walls, watchtower base)
  const concreteMaps = buildNoiseMaps({
    size: 256,
    baseRGB: [135, 132, 125],
    varRGB: [28, 26, 24],
    noiseScale: 0.05,
    octaves: 5,
    roughBase: 0.88,
    roughVar: 0.15,
    repeat: [2, 2],
  });
  const weatheredConcrete = new THREE.MeshStandardMaterial({
    ...concreteMaps,
    metalness: 0.04,
    roughness: 0.9,
    bumpScale: 0.035,
  });

  // 5. Corrugated Shipping Container Steel (Blue / Olive / Rust-Red)
  function makeContainerMat(rgb) {
    const maps = buildNoiseMaps({
      size: 256,
      baseRGB: rgb,
      varRGB: [22, 18, 16],
      noiseScale: 0.05,
      roughBase: 0.52,
      roughVar: 0.28,
      repeat: [2, 1],
      pattern: (x) => {
        const wave = Math.sin((x / 256) * Math.PI * 24);
        return { delta: wave * 24, roughDelta: wave * 0.06 };
      },
    });
    return new THREE.MeshStandardMaterial({
      ...maps,
      metalness: 0.65,
      roughness: 0.55,
      bumpScale: 0.045,
    });
  }
  const containerBlue = makeContainerMat([42, 74, 108]);
  const containerOlive = makeContainerMat([72, 84, 58]);
  const containerRust = makeContainerMat([118, 52, 42]);

  // 6. Cracked Asphalt / Sand Tactical Yard Ground
  const groundMaps = buildNoiseMaps({
    size: 512,
    baseRGB: [98, 92, 82],
    varRGB: [26, 24, 20],
    noiseScale: 0.035,
    octaves: 5,
    roughBase: 0.9,
    roughVar: 0.12,
    repeat: [16, 16],
  });
  const asphaltGround = new THREE.MeshStandardMaterial({
    ...groundMaps,
    metalness: 0.05,
    roughness: 0.92,
    bumpScale: 0.04,
  });

  // 7. Outer Desert Ridge / Displaced Terrain Rock
  const desertMaps = buildNoiseMaps({
    size: 256,
    baseRGB: [152, 128, 96],
    varRGB: [32, 26, 20],
    noiseScale: 0.04,
    octaves: 5,
    roughBase: 0.92,
    roughVar: 0.1,
    repeat: [12, 12],
  });
  const desertRock = new THREE.MeshStandardMaterial({
    ...desertMaps,
    metalness: 0.03,
    roughness: 0.94,
    bumpScale: 0.06,
  });

  // 8. Military Wood Supply Crate
  const woodMaps = buildNoiseMaps({
    size: 256,
    baseRGB: [118, 90, 56],
    varRGB: [22, 18, 12],
    noiseScale: 0.06,
    streakX: 0.2,
    streakY: 1.8,
    roughBase: 0.8,
    roughVar: 0.15,
    pattern: (x, y) => ({
      delta: (y % 64 < 3 || x % 128 < 2) ? -35 : 0,
      roughDelta: 0.05,
    }),
  });
  const woodCrate = new THREE.MeshStandardMaterial({
    ...woodMaps,
    metalness: 0.05,
    roughness: 0.82,
    bumpScale: 0.025,
  });

  // 9. Sandbag Burlap (for noise-displaced sandbags)
  const sandbagMaps = buildNoiseMaps({
    size: 128,
    baseRGB: [148, 134, 102],
    varRGB: [18, 16, 12],
    noiseScale: 0.22,
    roughBase: 0.94,
    roughVar: 0.08,
  });
  const sandbag = new THREE.MeshStandardMaterial({
    ...sandbagMaps,
    metalness: 0.02,
    roughness: 0.95,
    bumpScale: 0.03,
  });

  // 10. Explosive Barrel Red Painted Metal
  const barrelMaps = buildNoiseMaps({
    size: 128,
    baseRGB: [168, 36, 32],
    varRGB: [24, 12, 12],
    noiseScale: 0.08,
    roughBase: 0.42,
    roughVar: 0.22,
  });
  const explosiveBarrel = new THREE.MeshStandardMaterial({
    ...barrelMaps,
    metalness: 0.62,
    roughness: 0.46,
    bumpScale: 0.02,
  });

  // 11. Tactical Operator Fabric (Allied Blue-Slate vs Enemy Crimson-Charcoal)
  function makeOperatorFabric(rgb) {
    const maps = buildNoiseMaps({
      size: 128,
      baseRGB: rgb,
      varRGB: [18, 18, 18],
      noiseScale: 0.25,
      roughBase: 0.84,
      roughVar: 0.12,
      pattern: (x, y) => ({
        delta: ((x % 8 === 0) || (y % 8 === 0)) ? -8 : 2,
        roughDelta: 0.03,
      }),
    });
    return new THREE.MeshStandardMaterial({
      ...maps,
      metalness: 0.1,
      roughness: 0.84,
      bumpScale: 0.015,
    });
  }

  const allyFabric = makeOperatorFabric([52, 78, 106]);
  const enemyFabric = makeOperatorFabric([108, 44, 44]);
  const rigArmor = makeOperatorFabric([42, 46, 42]);

  // 12. Tactical Visor / Optic Glass (MeshPhysicalMaterial)
  const visorGlass = new THREE.MeshPhysicalMaterial({
    color: 0x1a3b4c,
    metalness: 0.2,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.95,
    emissive: 0x092433,
    emissiveIntensity: 0.5,
  });

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xc99c7c,
    roughness: 0.72,
    metalness: 0.02,
  });

  return {
    gunmetal,
    tacticalPolymer,
    tanPolymer,
    weatheredConcrete,
    containerBlue,
    containerOlive,
    containerRust,
    asphaltGround,
    desertRock,
    woodCrate,
    sandbag,
    explosiveBarrel,
    allyFabric,
    enemyFabric,
    rigArmor,
    visorGlass,
    skinMat,
  };
}
