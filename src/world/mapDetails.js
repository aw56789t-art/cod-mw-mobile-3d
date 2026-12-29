import * as THREE from 'three';
import { displaceGeometryWithNoise, fbm2D } from '../engine/noise.js';

// Seeded random, so the map looks the same every match
let seed = 7;
const rnd = (a = 0, b = 1) => a + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (b - a);

export function addMapDetails(group, materials, half) {
  const dummy = new THREE.Object3D();
  function scatter(geom, mat, count, place) {
    const mesh = new THREE.InstancedMesh(geom, mat, count);
    for (let i = 0; i < count; i++) {
      dummy.position.set(0, 0, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      place(dummy, i);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  // a point close to one of the four arena walls
  const nearWall = (d, inset) => {
    const along = rnd(-half + 1, half - 1), edge = (rnd() < 0.5 ? -1 : 1) * (half - rnd(0.6, inset));
    if (rnd() < 0.5) d.position.set(along, 0, edge);
    else d.position.set(edge, 0, along);
  };

  // Noise-displaced rubble
  const rock = new THREE.IcosahedronGeometry(0.22, 2);
  displaceGeometryWithNoise(rock, { scale: 5, amplitude: 0.09, octaves: 3 });
  rock.computeVertexNormals();
  scatter(rock, materials.weatheredConcrete, 260, (d) => {
    nearWall(d, 2.6);
    d.position.y = 0.05;
    d.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6));
    d.scale.setScalar(rnd(0.25, 1.1));
  });

  // Old tyres
  scatter(new THREE.TorusGeometry(0.42, 0.16, 10, 24), materials.tacticalPolymer, 22, (d, i) => {
    nearWall(d, 1.8);
    d.position.y = 0.16 + (i % 3 === 0 ? 0.3 : 0);
    d.rotation.x = Math.PI / 2;
  });

  // Ruined buildings with window rows, just outside the walls
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1116, metalness: 0.9, roughness: 0.15 });
  const pane = new THREE.BoxGeometry(1, 1.3, 0.12);
  const windows = [];
  for (let side = 0; side < 4; side++) {
    for (let k = -1; k <= 1; k++) {
      const w = rnd(9, 14), h = rnd(8, 15), depth = 7;
      const b = new THREE.Group();
      b.rotation.y = (side * Math.PI) / 2;
      const offset = new THREE.Vector3(k * 17, 0, -(half + 8)).applyEuler(b.rotation);
      b.position.copy(offset);
      const geom = new THREE.BoxGeometry(w, h, depth, 24, 24, 12);
      const p = geom.attributes.position;
      for (let i = 0; i < p.count; i++) {
        // broken, uneven roof line
        if (p.getY(i) > h / 2 - 0.01) p.setY(i, p.getY(i) - Math.abs(fbm2D(p.getX(i) * 0.5 + side * 9, p.getZ(i) * 0.5 + k, 3)) * 2.5);
      }
      geom.computeVertexNormals();
      const shell = new THREE.Mesh(geom, materials.weatheredConcrete);
      shell.position.y = h / 2;
      shell.receiveShadow = true;
      b.add(shell);
      group.add(b);
      b.updateMatrixWorld(true);
      for (let y = 2; y < h - 3; y += 2.8) {
        for (let x = -w / 2 + 1.5; x < w / 2 - 1; x += 2.4) {
          windows.push(new THREE.Matrix4().makeTranslation(x, y, depth / 2).premultiply(b.matrixWorld));
        }
      }
    }
  }
  const panes = new THREE.InstancedMesh(pane, glass, windows.length);
  windows.forEach((m, i) => panes.setMatrixAt(i, m));
  group.add(panes);

  // Street lamps along the walls
  const steel = new THREE.MeshStandardMaterial({ color: 0x6b7075, metalness: 0.9, roughness: 0.4 });
  const lit = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffc977, emissiveIntensity: 2 });
  const lampAt = (d, i, y) => {
    const along = -18 + (i % 4) * 12, edge = (i % 2 ? 1 : -1) * (half - 0.8);
    d.position.set(i < 4 ? along : edge, y, i < 4 ? edge : along);
  };
  scatter(new THREE.CylinderGeometry(0.07, 0.11, 6, 10), steel, 8, (d, i) => lampAt(d, i, 3));
  scatter(new THREE.SphereGeometry(0.2, 12, 8), lit, 8, (d, i) => lampAt(d, i, 6.1));

  // Stacked steel pipes in the corners
  const pipe = new THREE.CylinderGeometry(0.34, 0.34, 4, 18, 1, true);
  const pipeMat = steel.clone();
  pipeMat.side = THREE.DoubleSide;
  scatter(pipe, pipeMat, 12, (d, i) => {
    const c = i % 4, k = Math.floor(i / 4);
    d.position.set((c % 2 ? 1 : -1) * (half - 3), k === 2 ? 0.93 : 0.34, (c < 2 ? -1 : 1) * (half - 1.6) + (k === 2 ? 0 : (k - 0.5) * 0.72) * (c < 2 ? 1 : -1));
    d.rotation.z = Math.PI / 2;
  });
}
