import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const MODEL_YAW = Math.PI; // the model file faces -Z
const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}soldier.glb`);

const hidden = new THREE.MeshBasicMaterial({ visible: false });
const vA = new THREE.Vector3(), vB = new THREE.Vector3();
const qW = new THREE.Quaternion(), qP = new THREE.Quaternion(), qD = new THREE.Quaternion(), qR = new THREE.Quaternion();

// Turn a bone so that it points along dir (soldier space: +Z is forward, -X is the right hand side)
function point(root, bone, child, dir) {
  bone.updateWorldMatrix(true, true);
  bone.getWorldPosition(vA);
  child.getWorldPosition(vB);
  const want = dir.clone().normalize().applyQuaternion(root.getWorldQuaternion(qR));
  qD.setFromUnitVectors(vB.sub(vA).normalize(), want);
  bone.getWorldQuaternion(qW).premultiply(qD);
  bone.parent.getWorldQuaternion(qP).invert();
  bone.quaternion.copy(qP.multiply(qW));
}

export function createRiggedSoldier({ team = 'enemy', weaponMesh = null }) {
  const root = new THREE.Group();
  const model = clone(gltf.scene);
  model.rotation.y = MODEL_YAW;
  root.add(model);

  let skinnedMesh = null;
  const bones = {};
  model.traverse((o) => {
    if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o;
    if (!o.isSkinnedMesh) return;
    skinnedMesh ||= o;
    o.material = o.material.clone();
    o.material.color.set(team === 'ally' ? 0xbcd4ff : 0xffc4b0);
    o.castShadow = true;
    o.frustumCulled = false;
    o.raycast = () => {}; // bullets use the simple hitboxes below
  });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.22, 1.5, 8), hidden);
  body.position.y = 0.75;
  body.userData.hitZone = 'torso';
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), hidden);
  head.position.y = 1.66;
  head.userData.hitZone = 'head';
  const weaponSocket = new THREE.Group();
  weaponSocket.position.set(-0.1, 1.3, 0.36);
  weaponSocket.rotation.y = Math.PI;
  if (weaponMesh) {
    weaponMesh.scale.setScalar(0.85);
    weaponSocket.add(weaponMesh);
  }
  const beacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.07),
    new THREE.MeshBasicMaterial({ color: team === 'ally' ? 0x38bdf8 : 0xef4444 })
  );
  beacon.position.y = 2.12;
  root.add(body, head, weaponSocket, beacon);

  const mixer = new THREE.AnimationMixer(model);
  const clip = (n) => mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, n));
  const actions = { idle: clip('Idle'), run: clip('Run'), aim: clip('Idle') };
  let current = 'idle';
  let fall = 0;
  actions.idle.play();

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const arms = [
    ['RightArm', 'RightForeArm', V(-0.25, -0.8, 0.25)],
    ['RightForeArm', 'RightHand', V(0.25, 0.25, 0.9)],
    ['LeftArm', 'LeftForeArm', V(0, -0.55, 0.8)],
    ['LeftForeArm', 'LeftHand', V(-0.55, 0.15, 0.8)],
  ];

  const step = mixer.update.bind(mixer);
  mixer.update = (dt) => {
    step(dt);
    if (current === 'death') {
      fall = Math.min(1, fall + dt * 2.5);
      model.position.y = fall * 0.15;
      model.quaternion.setFromAxisAngle(V(1, 0, 0), (-Math.PI / 2) * fall * fall)
        .multiply(qR.setFromAxisAngle(V(0, 1, 0), MODEL_YAW));
      return;
    }
    for (const [a, b, dir] of arms) if (bones[a] && bones[b]) point(root, bones[a], bones[b], dir);
  };

  function playState(state, fade = 0.16) {
    if (state === 'shoot' || state === current) return;
    if (state === 'death') {
      current = state;
      fall = 0;
      weaponSocket.visible = false;
      mixer.stopAllAction();
      return;
    }
    const next = actions[state];
    if (!next) return;
    const prev = actions[current];
    if (current === 'death') {
      model.position.y = 0;
      model.rotation.set(0, MODEL_YAW, 0);
      weaponSocket.visible = true;
    }
    if (next !== prev) {
      next.reset().play();
      if (prev && current !== 'death') prev.crossFadeTo(next, fade);
    }
    current = state;
  }

  return { root, bones, skinnedMesh, weaponSocket, beacon, mixer, actions, playState, getCurrentState: () => current };
}
