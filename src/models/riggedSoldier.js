import * as THREE from 'three';
import { fbm3D } from '../engine/noise.js';

/**
 * Procedurally builds a HIGH-POLY rigged tactical operator (humanoid) with:
 * - Full THREE.Bone hierarchy (13 bones)
 * - High-segment sculpted anatomical SkinnedMesh (20-28 radial segs, muscle taper & fabric noise)
 * - High-poly beveled plate carrier, MOLLE pouches, knee/elbow pads, combat boots,
 *   FAST tactical helmet with ARC rails & 4-tube GPNVG-18 panoramic NVGs
 * - Procedural THREE.AnimationClip suite (idle, run, aim, shoot, death)
 */

function appendSkinnedPart(target, partGeom, matrix, boneA, boneB = null, blendAxis = 'y', minVal = 0, maxVal = 1) {
  const g = partGeom.index ? partGeom.toNonIndexed() : partGeom.clone();
  g.applyMatrix4(matrix);
  g.computeVertexNormals();

  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const uv = g.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    target.positions.push(x, y, z);
    target.normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    target.uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);

    if (boneB === null) {
      target.skinIndices.push(boneA, 0, 0, 0);
      target.skinWeights.push(1, 0, 0, 0);
    } else {
      const coord = blendAxis === 'y' ? y : x;
      const t = Math.max(0, Math.min(1, (coord - minVal) / (maxVal - minVal || 1)));
      target.skinIndices.push(boneA, boneB, 0, 0);
      target.skinWeights.push(1 - t, t, 0, 0);
    }
  }
}

/**
 * Creates a high-poly organic limb cylinder with muscle/sleeve bulge and subtle fabric noise.
 */
function createSculptedLimb(rTop, rBot, len, radialSegs = 20, heightSegs = 8, bulge = 0.01) {
  const geom = new THREE.CylinderGeometry(rTop, rBot, len, radialSegs, heightSegs);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y + len * 0.5) / len; // 0..1
    const muscle = Math.sin(t * Math.PI) * bulge;
    const wrinkle = fbm3D(x * 16, y * 12, z * 16, 2) * 0.005;
    const rad = Math.hypot(x, z) || 1;
    const scale = (rad + muscle + wrinkle) / rad;
    pos.setX(i, x * scale);
    pos.setZ(i, z * scale);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a high-poly anatomical torso/pelvis volume with shoulder/waist taper & chest depth.
 */
function createSculptedTorso() {
  const geom = new THREE.CylinderGeometry(0.185, 0.145, 0.54, 28, 16);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const t = (y + 0.27) / 0.54; // 0 = pelvis, 1 = upper chest

    // Broaden shoulders at top, taper waist in middle, flare slightly at hips
    const widthScale = t > 0.45
      ? 1.0 + (t - 0.45) * 0.42
      : 0.92 + (0.45 - t) * 0.22;
    const depthScale = 0.68 + Math.sin(t * Math.PI) * 0.12;
    const wrinkle = fbm3D(x * 10, y * 10, z * 10, 3) * 0.007;

    x = x * widthScale + wrinkle;
    z = z * depthScale + wrinkle;
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a high-poly beveled combat boot geometry.
 */
function createCombatBoot() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.048, -0.09);
  shape.lineTo(0.048, -0.09);
  shape.lineTo(0.052, 0.06);
  shape.quadraticCurveTo(0.048, 0.115, 0, 0.12);
  shape.quadraticCurveTo(-0.048, 0.115, -0.052, 0.06);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.075,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geom.rotateX(Math.PI / 2);
  geom.translate(0, 0.08, 0.02);
  return geom;
}

function quatFromEuler(x, y, z) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
  return [q.x, q.y, q.z, q.w];
}

function createAnimationClips() {
  const idleTracks = [
    new THREE.VectorKeyframeTrack('hips.position', [0, 1.0, 2.0], [0, 0.94, 0, 0, 0.955, 0, 0, 0.94, 0]),
    new THREE.QuaternionKeyframeTrack('spine.quaternion', [0, 1.0, 2.0], [
      ...quatFromEuler(0.05, 0, 0),
      ...quatFromEuler(0.02, 0, 0),
      ...quatFromEuler(0.05, 0, 0),
    ]),
    new THREE.QuaternionKeyframeTrack('rightUpperArm.quaternion', [0, 1.0, 2.0], [
      ...quatFromEuler(-0.75, 0.15, -0.15),
      ...quatFromEuler(-0.72, 0.15, -0.15),
      ...quatFromEuler(-0.75, 0.15, -0.15),
    ]),
    new THREE.QuaternionKeyframeTrack('rightForearm.quaternion', [0], quatFromEuler(-0.85, 0, 0.2)),
    new THREE.QuaternionKeyframeTrack('leftUpperArm.quaternion', [0, 1.0, 2.0], [
      ...quatFromEuler(-0.85, -0.35, 0.2),
      ...quatFromEuler(-0.82, -0.35, 0.2),
      ...quatFromEuler(-0.85, -0.35, 0.2),
    ]),
    new THREE.QuaternionKeyframeTrack('leftForearm.quaternion', [0], quatFromEuler(-0.95, 0, -0.3)),
    new THREE.QuaternionKeyframeTrack('leftThigh.quaternion', [0], quatFromEuler(-0.06, 0, 0.04)),
    new THREE.QuaternionKeyframeTrack('rightThigh.quaternion', [0], quatFromEuler(0.06, 0, -0.04)),
    new THREE.QuaternionKeyframeTrack('leftShin.quaternion', [0], quatFromEuler(0.1, 0, 0)),
    new THREE.QuaternionKeyframeTrack('rightShin.quaternion', [0], quatFromEuler(0.06, 0, 0)),
  ];
  const idle = new THREE.AnimationClip('idle', 2.0, idleTracks);

  const tRun = [0, 0.18, 0.36, 0.54, 0.72];
  const runTracks = [
    new THREE.VectorKeyframeTrack('hips.position', tRun, [
      0, 0.90, 0,
      0, 0.98, 0,
      0, 0.90, 0,
      0, 0.98, 0,
      0, 0.90, 0,
    ]),
    new THREE.QuaternionKeyframeTrack('spine.quaternion', tRun, [
      ...quatFromEuler(0.22, -0.08, 0),
      ...quatFromEuler(0.25, 0.0, 0),
      ...quatFromEuler(0.22, 0.08, 0),
      ...quatFromEuler(0.25, 0.0, 0),
      ...quatFromEuler(0.22, -0.08, 0),
    ]),
    new THREE.QuaternionKeyframeTrack('leftThigh.quaternion', tRun, [
      ...quatFromEuler(-0.75, 0, 0),
      ...quatFromEuler(0.05, 0, 0),
      ...quatFromEuler(0.65, 0, 0),
      ...quatFromEuler(-0.2, 0, 0),
      ...quatFromEuler(-0.75, 0, 0),
    ]),
    new THREE.QuaternionKeyframeTrack('leftShin.quaternion', tRun, [
      ...quatFromEuler(0.35, 0, 0),
      ...quatFromEuler(0.15, 0, 0),
      ...quatFromEuler(0.95, 0, 0),
      ...quatFromEuler(0.85, 0, 0),
      ...quatFromEuler(0.35, 0, 0),
    ]),
    new THREE.QuaternionKeyframeTrack('rightThigh.quaternion', tRun, [
      ...quatFromEuler(0.65, 0, 0),
      ...quatFromEuler(-0.2, 0, 0),
      ...quatFromEuler(-0.75, 0, 0),
      ...quatFromEuler(0.05, 0, 0),
      ...quatFromEuler(0.65, 0, 0),
    ]),
    new THREE.QuaternionKeyframeTrack('rightShin.quaternion', tRun, [
      ...quatFromEuler(0.95, 0, 0),
      ...quatFromEuler(0.85, 0, 0),
      ...quatFromEuler(0.35, 0, 0),
      ...quatFromEuler(0.15, 0, 0),
      ...quatFromEuler(0.95, 0, 0),
    ]),
    new THREE.QuaternionKeyframeTrack('rightUpperArm.quaternion', tRun, [
      ...quatFromEuler(-0.95, 0.25, -0.15),
      ...quatFromEuler(-0.85, 0.25, -0.15),
      ...quatFromEuler(-0.95, 0.25, -0.15),
      ...quatFromEuler(-0.85, 0.25, -0.15),
      ...quatFromEuler(-0.95, 0.25, -0.15),
    ]),
    new THREE.QuaternionKeyframeTrack('rightForearm.quaternion', [0], quatFromEuler(-1.1, 0, 0.25)),
    new THREE.QuaternionKeyframeTrack('leftUpperArm.quaternion', tRun, [
      ...quatFromEuler(-1.05, -0.45, 0.2),
      ...quatFromEuler(-0.95, -0.45, 0.2),
      ...quatFromEuler(-1.05, -0.45, 0.2),
      ...quatFromEuler(-0.95, -0.45, 0.2),
      ...quatFromEuler(-1.05, -0.45, 0.2),
    ]),
    new THREE.QuaternionKeyframeTrack('leftForearm.quaternion', [0], quatFromEuler(-1.1, 0, -0.35)),
  ];
  const run = new THREE.AnimationClip('run', 0.72, runTracks);

  const aimTracks = [
    new THREE.VectorKeyframeTrack('hips.position', [0], [0, 0.92, 0]),
    new THREE.QuaternionKeyframeTrack('spine.quaternion', [0], quatFromEuler(0.08, -0.12, 0)),
    new THREE.QuaternionKeyframeTrack('chest.quaternion', [0], quatFromEuler(0.05, -0.08, 0)),
    new THREE.QuaternionKeyframeTrack('rightUpperArm.quaternion', [0], quatFromEuler(-1.25, 0.1, -0.1)),
    new THREE.QuaternionKeyframeTrack('rightForearm.quaternion', [0], quatFromEuler(-0.75, 0, 0.15)),
    new THREE.QuaternionKeyframeTrack('leftUpperArm.quaternion', [0], quatFromEuler(-1.2, -0.45, 0.15)),
    new THREE.QuaternionKeyframeTrack('leftForearm.quaternion', [0], quatFromEuler(-0.85, 0, -0.2)),
    new THREE.QuaternionKeyframeTrack('leftThigh.quaternion', [0], quatFromEuler(-0.18, 0, 0.08)),
    new THREE.QuaternionKeyframeTrack('rightThigh.quaternion', [0], quatFromEuler(0.18, 0, -0.08)),
    new THREE.QuaternionKeyframeTrack('leftShin.quaternion', [0], quatFromEuler(0.25, 0, 0)),
    new THREE.QuaternionKeyframeTrack('rightShin.quaternion', [0], quatFromEuler(0.15, 0, 0)),
  ];
  const aim = new THREE.AnimationClip('aim', 1.0, aimTracks);

  const shootTracks = [
    new THREE.VectorKeyframeTrack('hips.position', [0], [0, 0.92, 0]),
    new THREE.QuaternionKeyframeTrack('chest.quaternion', [0, 0.05, 0.18], [
      ...quatFromEuler(0.05, -0.08, 0),
      ...quatFromEuler(-0.08, -0.08, 0),
      ...quatFromEuler(0.05, -0.08, 0),
    ]),
    new THREE.QuaternionKeyframeTrack('rightUpperArm.quaternion', [0, 0.05, 0.18], [
      ...quatFromEuler(-1.25, 0.1, -0.1),
      ...quatFromEuler(-1.42, 0.1, -0.1),
      ...quatFromEuler(-1.25, 0.1, -0.1),
    ]),
    new THREE.QuaternionKeyframeTrack('rightForearm.quaternion', [0], quatFromEuler(-0.75, 0, 0.15)),
    new THREE.QuaternionKeyframeTrack('leftUpperArm.quaternion', [0, 0.05, 0.18], [
      ...quatFromEuler(-1.2, -0.45, 0.15),
      ...quatFromEuler(-1.35, -0.45, 0.15),
      ...quatFromEuler(-1.2, -0.45, 0.15),
    ]),
    new THREE.QuaternionKeyframeTrack('leftForearm.quaternion', [0], quatFromEuler(-0.85, 0, -0.2)),
  ];
  const shoot = new THREE.AnimationClip('shoot', 0.18, shootTracks);

  const deathTracks = [
    new THREE.VectorKeyframeTrack('hips.position', [0, 0.25, 0.55], [
      0, 0.92, 0,
      0, 0.45, -0.2,
      0, 0.16, -0.45,
    ]),
    new THREE.QuaternionKeyframeTrack('hips.quaternion', [0, 0.25, 0.55], [
      ...quatFromEuler(0, 0, 0),
      ...quatFromEuler(-0.75, 0.1, 0.15),
      ...quatFromEuler(-1.48, 0.15, 0.2),
    ]),
    new THREE.QuaternionKeyframeTrack('spine.quaternion', [0, 0.55], [
      ...quatFromEuler(0.05, 0, 0),
      ...quatFromEuler(-0.2, 0, 0.1),
    ]),
    new THREE.QuaternionKeyframeTrack('leftUpperArm.quaternion', [0, 0.55], [
      ...quatFromEuler(-0.8, 0, 0.2),
      ...quatFromEuler(-0.2, 0, 0.85),
    ]),
    new THREE.QuaternionKeyframeTrack('rightUpperArm.quaternion', [0, 0.55], [
      ...quatFromEuler(-0.8, 0, -0.2),
      ...quatFromEuler(-0.1, 0, -0.95),
    ]),
    new THREE.QuaternionKeyframeTrack('leftThigh.quaternion', [0, 0.55], [
      ...quatFromEuler(0, 0, 0),
      ...quatFromEuler(0.25, 0, 0.2),
    ]),
    new THREE.QuaternionKeyframeTrack('rightThigh.quaternion', [0, 0.55], [
      ...quatFromEuler(0, 0, 0),
      ...quatFromEuler(-0.15, 0, -0.15),
    ]),
  ];
  const death = new THREE.AnimationClip('death', 0.55, deathTracks);

  return { idle, run, aim, shoot, death };
}

const SHARED_CLIPS = createAnimationClips();

// Pre-build shared high-poly base geometries so instancing 7+ soldiers is super fast
const TORSO_GEOM = createSculptedTorso();
const UPPER_ARM_GEOM = createSculptedLimb(0.062, 0.052, 0.27, 20, 8, 0.008);
const FOREARM_GEOM = createSculptedLimb(0.050, 0.038, 0.26, 20, 8, 0.006);
const THIGH_GEOM = createSculptedLimb(0.088, 0.066, 0.42, 22, 10, 0.012);
const SHIN_GEOM = createSculptedLimb(0.064, 0.048, 0.40, 22, 10, 0.009);
const BOOT_GEOM = createCombatBoot();
const GLOVE_GEOM = new THREE.SphereGeometry(0.046, 14, 10);
GLOVE_GEOM.scale(0.85, 1.1, 1.05);

export function createRiggedSoldier({ team = 'enemy', materials, weaponMesh = null }) {
  const root = new THREE.Group();

  // --- 1. Bone Hierarchy (13 bones) ---
  const hips = new THREE.Bone(); hips.name = 'hips'; hips.position.set(0, 0.94, 0);
  const spine = new THREE.Bone(); spine.name = 'spine'; spine.position.set(0, 0.18, 0);
  const chest = new THREE.Bone(); chest.name = 'chest'; chest.position.set(0, 0.24, 0);
  const neck = new THREE.Bone(); neck.name = 'neck'; neck.position.set(0, 0.22, 0);
  const head = new THREE.Bone(); head.name = 'head'; head.position.set(0, 0.12, 0);

  const leftUpperArm = new THREE.Bone(); leftUpperArm.name = 'leftUpperArm'; leftUpperArm.position.set(-0.22, 0.15, 0);
  const leftForearm = new THREE.Bone(); leftForearm.name = 'leftForearm'; leftForearm.position.set(0, -0.27, 0);
  const rightUpperArm = new THREE.Bone(); rightUpperArm.name = 'rightUpperArm'; rightUpperArm.position.set(0.22, 0.15, 0);
  const rightForearm = new THREE.Bone(); rightForearm.name = 'rightForearm'; rightForearm.position.set(0, -0.27, 0);

  const leftThigh = new THREE.Bone(); leftThigh.name = 'leftThigh'; leftThigh.position.set(-0.105, -0.05, 0);
  const leftShin = new THREE.Bone(); leftShin.name = 'leftShin'; leftShin.position.set(0, -0.43, 0);
  const rightThigh = new THREE.Bone(); rightThigh.name = 'rightThigh'; rightThigh.position.set(0.105, -0.05, 0);
  const rightShin = new THREE.Bone(); rightShin.name = 'rightShin'; rightShin.position.set(0, -0.43, 0);

  hips.add(spine);
  spine.add(chest);
  chest.add(neck);
  neck.add(head);
  chest.add(leftUpperArm);
  leftUpperArm.add(leftForearm);
  chest.add(rightUpperArm);
  rightUpperArm.add(rightForearm);
  hips.add(leftThigh);
  leftThigh.add(leftShin);
  hips.add(rightThigh);
  rightThigh.add(rightShin);

  const bones = [
    hips, spine, chest, neck, head,
    leftUpperArm, leftForearm, rightUpperArm, rightForearm,
    leftThigh, leftShin, rightThigh, rightShin,
  ];

  // --- 2. High-Poly SkinnedMesh Body ---
  const skinData = {
    positions: [],
    normals: [],
    uvs: [],
    skinIndices: [],
    skinWeights: [],
  };
  const m4 = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

  // Sculpted Torso blended across hips (0) -> spine (1) -> chest (2)
  appendSkinnedPart(skinData, TORSO_GEOM, m4(0, 1.21, 0), 0, 2, 'y', 0.96, 1.44);
  // Pelvis wrap (bone 0)
  appendSkinnedPart(skinData, new THREE.SphereGeometry(0.165, 20, 12), new THREE.Matrix4().makeScale(1.05, 0.72, 0.78).setPosition(0, 0.93, 0), 0);
  // Neck & Head (balaclava)
  appendSkinnedPart(skinData, new THREE.CylinderGeometry(0.064, 0.078, 0.14, 18), m4(0, 1.54, 0), 3);
  appendSkinnedPart(skinData, new THREE.SphereGeometry(0.118, 24, 18), m4(0, 1.67, 0), 4);

  // Shoulders (deltoid caps) & Arms
  appendSkinnedPart(skinData, new THREE.SphereGeometry(0.074, 16, 12), m4(-0.215, 1.47, 0), 5);
  appendSkinnedPart(skinData, UPPER_ARM_GEOM, m4(-0.22, 1.36, 0), 5);
  appendSkinnedPart(skinData, FOREARM_GEOM, m4(-0.22, 1.11, 0), 6);
  appendSkinnedPart(skinData, GLOVE_GEOM, m4(-0.22, 0.95, 0.01), 6);

  appendSkinnedPart(skinData, new THREE.SphereGeometry(0.074, 16, 12), m4(0.215, 1.47, 0), 7);
  appendSkinnedPart(skinData, UPPER_ARM_GEOM, m4(0.22, 1.36, 0), 7);
  appendSkinnedPart(skinData, FOREARM_GEOM, m4(0.22, 1.11, 0), 8);
  appendSkinnedPart(skinData, GLOVE_GEOM, m4(0.22, 0.95, 0.01), 8);

  // Legs & Sculpted Combat Boots
  appendSkinnedPart(skinData, THIGH_GEOM, m4(-0.105, 0.68, 0), 9);
  appendSkinnedPart(skinData, SHIN_GEOM, m4(-0.105, 0.26, 0), 10);
  appendSkinnedPart(skinData, BOOT_GEOM, m4(-0.105, 0.0, 0), 10);

  appendSkinnedPart(skinData, THIGH_GEOM, m4(0.105, 0.68, 0), 11);
  appendSkinnedPart(skinData, SHIN_GEOM, m4(0.105, 0.26, 0), 12);
  appendSkinnedPart(skinData, BOOT_GEOM, m4(0.105, 0.0, 0), 12);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(skinData.positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(skinData.normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(skinData.uvs, 2));
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinData.skinIndices, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinData.skinWeights, 4));

  const bodyMat = team === 'ally' ? materials.allyFabric : materials.enemyFabric;
  const skinnedMesh = new THREE.SkinnedMesh(geom, bodyMat);
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;

  root.add(hips);
  root.add(skinnedMesh);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skinnedMesh.bind(skeleton);

  // --- 3. High-Poly Tactical Gear Attached to Bones ---
  // FAST Tactical Helmet + ARC Side Rails + 4-Tube GPNVG-18 Panoramic NVGs
  const helmetGroup = new THREE.Group();
  const helmetShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.136, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.60),
    materials.rigArmor
  );
  helmetShell.position.set(0, 0.088, 0);
  helmetShell.castShadow = true;
  helmetShell.userData.hitZone = 'head';

  const helmetRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.128, 0.012, 10, 28),
    materials.tacticalPolymer
  );
  helmetRim.rotation.x = Math.PI / 2;
  helmetRim.position.set(0, 0.068, 0);

  // Side ARC rails
  [-1, 1].forEach((side) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.025, 0.14), materials.tanPolymer);
    rail.position.set(side * 0.13, 0.09, -0.01);
    helmetGroup.add(rail);
  });

  // GPNVG-18 4-Tube NVG Mount & Lenses
  const nvgBridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.045), materials.tanPolymer);
  nvgBridge.position.set(0, 0.13, 0.14);
  helmetGroup.add(nvgBridge);

  [-0.048, -0.018, 0.018, 0.048].forEach((nx, idx) => {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.065, 14), materials.gunmetal);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(nx, idx === 0 || idx === 3 ? 0.118 : 0.126, 0.165);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.012, 12), materials.visorGlass);
    lens.position.set(nx, tube.position.y, 0.199);
    helmetGroup.add(tube, lens);
  });

  // Tactical Ballistic Goggles on eyes
  const goggles = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.048, 20, 1, true, -0.9, 1.8), materials.visorGlass);
  goggles.position.set(0, 0.085, 0.015);
  goggles.userData.hitZone = 'head';

  helmetGroup.add(helmetShell, helmetRim, goggles);
  head.add(helmetGroup);

  // High-Poly Beveled Plate Carrier + MOLLE Pouches + Radio Antenna
  const vestShape = new THREE.Shape();
  vestShape.moveTo(-0.16, -0.15);
  vestShape.lineTo(0.16, -0.15);
  vestShape.lineTo(0.18, 0.08);
  vestShape.lineTo(0.11, 0.15);
  vestShape.lineTo(-0.11, 0.15);
  vestShape.lineTo(-0.18, 0.08);
  vestShape.closePath();

  const vestGeom = new THREE.ExtrudeGeometry(vestShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 3,
  });
  vestGeom.translate(0, 0.01, -0.12);
  const vest = new THREE.Mesh(vestGeom, materials.rigArmor);
  vest.castShadow = true;
  vest.userData.hitZone = 'torso';
  chest.add(vest);

  // Triple Magazine Pouches on chest
  [-0.085, 0, 0.085].forEach((px) => {
    const magPouch = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.11, 0.048), materials.tanPolymer);
    magPouch.position.set(px, -0.055, 0.145);
    chest.add(magPouch);
  });

  // Shoulder Radio & Antenna
  const radio = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.10, 0.032), materials.tacticalPolymer);
  radio.position.set(-0.17, 0.04, 0.09);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.22, 8), materials.gunmetal);
  antenna.position.set(-0.17, 0.18, 0.09);
  chest.add(radio, antenna);

  // Knee Pads on Shins
  [leftShin, rightShin].forEach((shin) => {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 10, 0, Math.PI), materials.tacticalPolymer);
    pad.position.set(0, -0.03, 0.038);
    pad.scale.set(0.95, 1.15, 0.65);
    shin.add(pad);
  });

  // Weapon Socket on Right Forearm
  const weaponSocket = new THREE.Group();
  weaponSocket.position.set(0, -0.28, 0.04);
  weaponSocket.rotation.set(Math.PI * 0.45, 0, 0);
  rightForearm.add(weaponSocket);

  if (weaponMesh) {
    weaponMesh.scale.setScalar(0.85);
    weaponSocket.add(weaponMesh);
  }

  // Team Marker Beacon
  const beaconMat = new THREE.MeshBasicMaterial({
    color: team === 'ally' ? 0x38bdf8 : 0xef4444,
    transparent: true,
    opacity: 0.85,
  });
  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), beaconMat);
  beacon.position.set(0, 2.12, 0);
  root.add(beacon);

  // --- 4. AnimationMixer & Actions ---
  const mixer = new THREE.AnimationMixer(root);
  const actions = {
    idle: mixer.clipAction(SHARED_CLIPS.idle),
    run: mixer.clipAction(SHARED_CLIPS.run),
    aim: mixer.clipAction(SHARED_CLIPS.aim),
    shoot: mixer.clipAction(SHARED_CLIPS.shoot),
    death: mixer.clipAction(SHARED_CLIPS.death),
  };

  actions.shoot.setLoop(THREE.LoopOnce);
  actions.shoot.clampWhenFinished = false;
  actions.death.setLoop(THREE.LoopOnce);
  actions.death.clampWhenFinished = true;

  let currentBase = 'idle';
  actions.idle.play();

  function playState(state, fade = 0.16) {
    if (state === 'shoot') {
      actions.shoot.reset();
      actions.shoot.setEffectiveWeight(1.0);
      actions.shoot.play();
      return;
    }
    if (state === currentBase) return;
    const prev = actions[currentBase];
    const next = actions[state];
    if (!next) return;
    next.reset();
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.play();
    if (prev) prev.crossFadeTo(next, fade, true);
    currentBase = state;
  }

  return {
    root,
    bones,
    skeleton,
    skinnedMesh,
    weaponSocket,
    beacon,
    mixer,
    actions,
    playState,
    getCurrentState: () => currentBase,
  };
}
