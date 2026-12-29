import * as THREE from 'three';
import { displaceGeometryWithNoise, fbm2D, ridged2D } from '../engine/noise.js';
import { addMapDetails } from './mapDetails.js';

/**
 * Builds a HIGH-POLY procedural "Shoot House / Shipment" combat arena with:
 * - High-res (144x144) noise-displaced desert ridge terrain
 * - Stacked individual noise-displaced sandbags
 * - Tapered beveled concrete Jersey barriers
 * - Corrugated 3D-ribbed shipping containers & ribbed explosive oil drums
 */
export function buildProceduralMap(scene, materials) {
  const mapGroup = new THREE.Group();
  const colliders = [];
  const barrels = [];

  const ARENA_HALF = 28;

  // --- 1. High-Res Noise-Displaced Desert Terrain & Combat Yard ---
  const terrainGeom = new THREE.PlaneGeometry(220, 220, 144, 144);
  terrainGeom.rotateX(-Math.PI / 2);
  const tPos = terrainGeom.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const dist = Math.max(Math.abs(x), Math.abs(z));
    let y = 0;
    if (dist > ARENA_HALF + 2) {
      const t = Math.min(1, (dist - (ARENA_HALF + 2)) / 24);
      const ridge = ridged2D(x * 0.032, z * 0.032, 4);
      const detail = fbm2D(x * 0.08, z * 0.08, 3);
      y = t * t * (ridge * 18 + detail * 4.5);
    } else {
      y = fbm2D(x * 0.12, z * 0.12, 2) * 0.06;
    }
    tPos.setY(i, y);
  }
  tPos.needsUpdate = true;
  terrainGeom.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(terrainGeom, materials.desertRock);
  terrainMesh.receiveShadow = true;
  mapGroup.add(terrainMesh);

  const yardGeom = new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2, 40, 40);
  yardGeom.rotateX(-Math.PI / 2);
  displaceGeometryWithNoise(yardGeom, { scale: 0.15, amplitude: 0.04, octaves: 2, mode: 'y' });
  const yardMesh = new THREE.Mesh(yardGeom, materials.asphaltGround);
  yardMesh.position.y = 0.02;
  yardMesh.receiveShadow = true;
  mapGroup.add(yardMesh);

  // --- 2. High-Poly Corrugated Shipping Containers ---
  function addContainer(w, h, d, x, y, z, mat) {
    // Subdivided box with 3D corrugated ribs along the long axis
    const segsX = w > d ? Math.ceil(w * 24) : 12;
    const segsZ = d >= w ? Math.ceil(d * 24) : 12;
    const geom = new THREE.BoxGeometry(w, h, d, segsX, 4, segsZ);
    const pos = geom.attributes.position;
    const longAlongZ = d >= w;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      if (Math.abs(vy) < h * 0.46) {
        if (longAlongZ && Math.abs(vx) > w * 0.48) {
          const rib = Math.sin(vz * 18) * 0.045;
          pos.setX(i, vx + Math.sign(vx) * rib);
        } else if (!longAlongZ && Math.abs(vz) > d * 0.48) {
          const rib = Math.sin(vx * 18) * 0.045;
          pos.setZ(i, vz + Math.sign(vz) * rib);
        }
      }
    }
    pos.needsUpdate = true;
    geom.computeVertexNormals();

    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mapGroup.add(mesh);

    colliders.push({
      minX: x - w * 0.5, maxX: x + w * 0.5,
      minY: y - h * 0.5, maxY: y + h * 0.5,
      minZ: z - d * 0.5, maxZ: z + d * 0.5,
      mesh,
    });
    return mesh;
  }

  function addBoxObstacle(w, h, d, x, y, z, mat) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mapGroup.add(mesh);
    colliders.push({
      minX: x - w * 0.5, maxX: x + w * 0.5,
      minY: y - h * 0.5, maxY: y + h * 0.5,
      minZ: z - d * 0.5, maxZ: z + d * 0.5,
      mesh,
    });
    return mesh;
  }

  // Arena Perimeter Blast Walls
  const wallH = 4.2;
  const wallT = 1.2;
  addBoxObstacle(ARENA_HALF * 2 + 2, wallH, wallT, 0, wallH / 2, -ARENA_HALF, materials.weatheredConcrete);
  addBoxObstacle(ARENA_HALF * 2 + 2, wallH, wallT, 0, wallH / 2, ARENA_HALF, materials.weatheredConcrete);
  addBoxObstacle(wallT, wallH, ARENA_HALF * 2 + 2, -ARENA_HALF, wallH / 2, 0, materials.weatheredConcrete);
  addBoxObstacle(wallT, wallH, ARENA_HALF * 2 + 2, ARENA_HALF, wallH / 2, 0, materials.weatheredConcrete);

  // Containers
  addContainer(3.0, 2.9, 7.2, -9, 1.45, -4, materials.containerBlue);
  addContainer(3.0, 2.9, 7.2, -9, 4.35, -4, materials.containerRust);
  addContainer(3.0, 2.9, 7.2, 9, 1.45, 4, materials.containerOlive);
  addContainer(7.2, 2.9, 3.0, 0, 1.45, -15, materials.containerRust);
  addContainer(7.2, 2.9, 3.0, 0, 1.45, 15, materials.containerBlue);
  addContainer(3.0, 2.9, 6.5, -19, 1.45, 10, materials.containerOlive);
  addContainer(3.0, 2.9, 6.5, 19, 1.45, -10, materials.containerBlue);

  // --- 3. High-Poly Tapered Concrete Jersey Barriers ---
  const barrierShape = new THREE.Shape();
  barrierShape.moveTo(-0.36, 0);
  barrierShape.lineTo(0.36, 0);
  barrierShape.lineTo(0.32, 0.22);
  barrierShape.lineTo(0.14, 0.55);
  barrierShape.lineTo(0.11, 1.22);
  barrierShape.lineTo(-0.11, 1.22);
  barrierShape.lineTo(-0.14, 0.55);
  barrierShape.lineTo(-0.32, 0.22);
  barrierShape.closePath();

  const barrierGeom = new THREE.ExtrudeGeometry(barrierShape, {
    depth: 4.1,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  barrierGeom.translate(0, 0, -2.05);

  const barriers = [
    [0, 0, Math.PI / 2],
    [-4.5, 7, Math.PI / 2],
    [4.5, -7, Math.PI / 2],
    [-16, -14, 0],
    [16, 14, 0],
  ];
  for (const [bx, bz, rotY] of barriers) {
    const mesh = new THREE.Mesh(barrierGeom, materials.weatheredConcrete);
    mesh.position.set(bx, 0, bz);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mapGroup.add(mesh);

    const isRot90 = Math.abs(Math.sin(rotY)) > 0.7;
    const hw = (isRot90 ? 4.2 : 0.74) * 0.5;
    const hd = (isRot90 ? 0.74 : 4.2) * 0.5;
    colliders.push({
      minX: bx - hw, maxX: bx + hw,
      minY: 0, maxY: 1.26,
      minZ: bz - hd, maxZ: bz + hd,
      mesh,
    });
  }

  // Supply Crates
  const crates = [
    [1.6, 1.6, 1.6, -3.2, 0.8, -1.8],
    [1.4, 1.4, 1.4, 3.4, 0.7, 2.0],
    [1.8, 1.8, 1.8, -14, 0.9, 0],
    [1.8, 1.8, 1.8, 14, 0.9, 0],
    [1.5, 1.5, 1.5, 11, 0.75, -16],
    [1.5, 1.5, 1.5, -11, 0.75, 16],
  ];
  for (const [w, h, d, x, y, z] of crates) {
    addBoxObstacle(w, h, d, x, y, z, materials.woodCrate);
  }

  // --- 4. High-Poly Stacked Individual Noise-Displaced Sandbags ---
  const baseBagGeom = new THREE.SphereGeometry(0.32, 16, 12);
  baseBagGeom.scale(1.45, 0.48, 0.82);
  displaceGeometryWithNoise(baseBagGeom, { scale: 2.8, amplitude: 0.045, octaves: 3 });

  function addNoiseSandbagWall(x, z, rotY = 0) {
    const wallGroup = new THREE.Group();
    wallGroup.position.set(x, 0, z);
    wallGroup.rotation.y = rotY;

    // 3 staggered rows of individual sculpted sandbags
    for (let row = 0; row < 3; row++) {
      const count = row % 2 === 0 ? 5 : 4;
      for (let i = 0; i < count; i++) {
        const bag = new THREE.Mesh(baseBagGeom, materials.sandbag);
        const offsetX = (i - (count - 1) * 0.5) * 0.72;
        bag.position.set(offsetX, 0.16 + row * 0.27, (row % 2 === 0 ? 0.04 : -0.04));
        bag.rotation.y = (Math.random() - 0.5) * 0.12;
        bag.castShadow = true;
        bag.receiveShadow = true;
        wallGroup.add(bag);
      }
    }
    mapGroup.add(wallGroup);

    // Invisible simplified raycast/collision proxy
    const proxy = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 1.0, 0.85),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    proxy.position.set(x, 0.5, z);
    proxy.rotation.y = rotY;
    mapGroup.add(proxy);

    const isRot = Math.abs(Math.sin(rotY)) > 0.7;
    const hw = (isRot ? 0.85 : 3.6) * 0.5;
    const hd = (isRot ? 3.6 : 0.85) * 0.5;
    colliders.push({
      minX: x - hw, maxX: x + hw,
      minY: 0, maxY: 1.05,
      minZ: z - hd, maxZ: z + hd,
      mesh: proxy,
    });
  }

  addNoiseSandbagWall(-4, -10, 0);
  addNoiseSandbagWall(4, 10, 0);
  addNoiseSandbagWall(-16, -2, Math.PI / 2);
  addNoiseSandbagWall(16, 2, Math.PI / 2);

  // High-Poly Noise-Displaced Rock/Rubble Mounds
  const mounds = [
    [-22, -22, 2.8],
    [22, 22, 2.6],
    [-22, 21, 2.4],
    [22, -21, 2.5],
  ];
  for (const [mx, mz, r] of mounds) {
    const g = new THREE.IcosahedronGeometry(r, 4);
    displaceGeometryWithNoise(g, {
      scale: 0.85,
      amplitude: 0.55,
      octaves: 4,
      ridged: true,
      seedOffset: mx + mz,
    });
    const m = new THREE.Mesh(g, materials.desertRock);
    m.position.set(mx, 0.25, mz);
    m.scale.set(1.2, 0.65, 1.2);
    m.castShadow = true;
    m.receiveShadow = true;
    mapGroup.add(m);
    colliders.push({
      minX: mx - r * 0.9, maxX: mx + r * 0.9,
      minY: 0, maxY: r * 0.7,
      minZ: mz - r * 0.9, maxZ: mz + r * 0.9,
      mesh: m,
    });
  }

  // --- 5. High-Poly Ribbed Explosive Oil Drums ---
  const barrelCoords = [
    [-5.5, 2.5],
    [5.5, -2.5],
    [0, -11.5],
    [0, 11.5],
    [-13.5, 8.5],
    [13.5, -8.5],
  ];
  const drumGeom = new THREE.CylinderGeometry(0.42, 0.42, 1.25, 28, 12);
  const dPos = drumGeom.attributes.position;
  for (let i = 0; i < dPos.count; i++) {
    const y = dPos.getY(i);
    if (Math.abs(Math.abs(y) - 0.22) < 0.04 || Math.abs(Math.abs(y) - 0.60) < 0.03) {
      dPos.setX(i, dPos.getX(i) * 1.05);
      dPos.setZ(i, dPos.getZ(i) * 1.05);
    }
  }
  dPos.needsUpdate = true;
  drumGeom.computeVertexNormals();

  barrelCoords.forEach(([bx, bz], idx) => {
    const bMesh = new THREE.Mesh(drumGeom, materials.explosiveBarrel);
    bMesh.position.set(bx, 0.625, bz);
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    bMesh.userData.barrelId = idx;
    mapGroup.add(bMesh);

    const collider = {
      minX: bx - 0.45, maxX: bx + 0.45,
      minY: 0, maxY: 1.25,
      minZ: bz - 0.45, maxZ: bz + 0.45,
      mesh: bMesh,
    };
    colliders.push(collider);
    barrels.push({
      id: idx,
      mesh: bMesh,
      collider,
      pos: new THREE.Vector3(bx, 0.625, bz),
      alive: true,
      respawnTimer: 0,
    });
  });

  // Hardpoint Marker
  const ringGeom = new THREE.RingGeometry(3.2, 3.5, 48);
  ringGeom.rotateX(-Math.PI / 2);
  const ringMesh = new THREE.Mesh(
    ringGeom,
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  ringMesh.position.set(0, 0.05, 0);
  mapGroup.add(ringMesh);

  addMapDetails(mapGroup, materials, ARENA_HALF);

  scene.add(mapGroup);

  return {
    mapGroup,
    colliders,
    barrels,
    spawnsAlly: [
      new THREE.Vector3(-22, 0, -18),
      new THREE.Vector3(-18, 0, -22),
      new THREE.Vector3(-23, 0, -8),
      new THREE.Vector3(-10, 0, -22),
    ],
    spawnsEnemy: [
      new THREE.Vector3(22, 0, 18),
      new THREE.Vector3(18, 0, 22),
      new THREE.Vector3(23, 0, 8),
      new THREE.Vector3(10, 0, 22),
    ],
    waypoints: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-5, 0, -6),
      new THREE.Vector3(5, 0, 6),
      new THREE.Vector3(-13, 0, 5),
      new THREE.Vector3(13, 0, -5),
      new THREE.Vector3(0, 0, -19),
      new THREE.Vector3(0, 0, 19),
      new THREE.Vector3(-18, 0, -12),
      new THREE.Vector3(18, 0, 12),
    ],
    arenaHalf: ARENA_HALF,
  };
}
