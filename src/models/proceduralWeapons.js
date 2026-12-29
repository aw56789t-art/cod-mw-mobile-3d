import * as THREE from 'three';

const std = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
const STEEL = std(0x8b9096, 1.0, 0.28);   // barrel, bolt, pins
const METAL = std(0x3a3f46, 0.75, 0.45);  // receiver body (takes the skin)
const RUBBER = std(0x141414, 0.0, 0.95);  // grips and butt pad

function camo(colors) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = colors[0];
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = colors[1 + (i % (colors.length - 1))];
    g.beginPath();
    g.ellipse((i * 47) % 128, (i * 83) % 128, 6 + (i % 7) * 2, 4 + (i % 5), i, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const SKINS = {
  black: { color: 0x3a3f46, metalness: 0.75 },
  desert: { camo: ['#b59b6d', '#8a6f47', '#d2bd92', '#5f4d33'], metalness: 0.3 },
  jungle: { camo: ['#4b5d33', '#2c3a1f', '#7a7a45', '#3d2f1e'], metalness: 0.3 },
  gold: { color: 0xd9a92c, metalness: 1.0 },
};

// One shared material, so a new skin shows on every gun at once
export function setSkin(name) {
  const k = SKINS[name] || SKINS.black;
  METAL.map = k.camo ? camo(k.camo) : null;
  METAL.color.set(k.camo ? 0xffffff : k.color);
  METAL.metalness = k.metalness;
  METAL.needsUpdate = true;
}

export const WEAPON_CONFIGS = {
  m4a1: {
    id: 'm4a1',
    name: 'M4A1 TACTICAL',
    category: 'ASSAULT RIFLE',
    damage: 28,
    headshotMult: 1.75,
    fireRate: 0.095,
    magSize: 30,
    reserveSize: 150,
    reloadTime: 1.65,
    spreadHip: 0.022,
    spreadAds: 0.003,
    recoilPitch: 0.022,
    recoilYaw: 0.009,
    adsFov: 50,
    moveMult: 1.0,
    auto: true,
    hipPos: new THREE.Vector3(0.24, -0.22, -0.44),
    adsPos: new THREE.Vector3(0.0, -0.155, -0.34),
  },
  mp5: {
    id: 'mp5',
    name: 'QQ9 / MP5',
    category: 'SMG',
    damage: 22,
    headshotMult: 1.5,
    fireRate: 0.072,
    magSize: 35,
    reserveSize: 175,
    reloadTime: 1.35,
    spreadHip: 0.026,
    spreadAds: 0.006,
    recoilPitch: 0.016,
    recoilYaw: 0.011,
    adsFov: 55,
    moveMult: 1.12,
    auto: true,
    hipPos: new THREE.Vector3(0.23, -0.22, -0.40),
    adsPos: new THREE.Vector3(0.0, -0.15, -0.30),
  },
  ax50: {
    id: 'ax50',
    name: 'AX-50 / DL Q33',
    category: 'SNIPER RIFLE',
    damage: 95,
    headshotMult: 2.2,
    fireRate: 0.88,
    magSize: 5,
    reserveSize: 25,
    reloadTime: 2.3,
    spreadHip: 0.065,
    spreadAds: 0.0005,
    recoilPitch: 0.075,
    recoilYaw: 0.018,
    adsFov: 24,
    moveMult: 0.9,
    auto: false,
    hipPos: new THREE.Vector3(0.25, -0.23, -0.48),
    adsPos: new THREE.Vector3(0.0, -0.162, -0.32),
  },
};

function makeBeveledExtrude(points, depth, bevel = 0.004) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 12,
  });
  g.translate(0, 0, -depth * 0.5);
  return g;
}

function makeCurvedMag(width, height, depth, curve = 0.03) {
  const shape = new THREE.Shape();
  shape.moveTo(-depth * 0.5, 0);
  shape.lineTo(depth * 0.5, 0);
  shape.quadraticCurveTo(depth * 0.5 + curve, -height * 0.5, depth * 0.5 + curve * 1.4, -height);
  shape.lineTo(-depth * 0.5 + curve * 1.4, -height);
  shape.quadraticCurveTo(-depth * 0.5 + curve, -height * 0.5, -depth * 0.5, 0);
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 12,
  });
  g.rotateY(Math.PI / 2);
  g.translate(-width * 0.5, 0, 0);
  return g;
}

/**
 * Procedurally constructs a HIGH-POLY 3D weapon model oriented along -Z (forward).
 */
export function buildProceduralWeapon(weaponId, materials) {
  materials = { ...materials, gunmetal: STEEL, tanPolymer: METAL, tacticalPolymer: RUBBER };
  const group = new THREE.Group();
  const gunmetal = materials.gunmetal;
  const poly = materials.tacticalPolymer;
  const tan = materials.tanPolymer;

  const reticleMat = new THREE.MeshBasicMaterial({
    color: 0xff3b30,
    transparent: true,
    opacity: 0.94,
  });

  const addMesh = (geom, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(geom, mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    m.castShadow = true;
    group.add(m);
    return m;
  };

  const addCyl = (rt, rb, len, x, y, z, mat, rotX = Math.PI / 2, segs = 24) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, len, segs), mat);
    m.position.set(x, y, z);
    m.rotation.x = rotX;
    m.castShadow = true;
    group.add(m);
    return m;
  };

  const addPicatinnyTeeth = (startZ, endZ, y, count = 14) => {
    for (let i = 0; i < count; i++) {
      const z = THREE.MathUtils.lerp(startZ, endZ, i / (count - 1));
      addMesh(new THREE.BoxGeometry(0.024, 0.006, 0.012), gunmetal, 0, y, z);
    }
  };

  const muzzlePoint = new THREE.Object3D();

  if (weaponId === 'm4a1') {
    // Beveled Upper & Lower Receiver
    const recGeom = makeBeveledExtrude([
      [-0.12, -0.036], [0.12, -0.036], [0.12, 0.042], [-0.12, 0.042],
    ], 0.048, 0.005);
    recGeom.rotateY(Math.PI / 2);
    addMesh(recGeom, METAL, 0, 0.002, 0);

    // Ejection port & Brass deflector
    addMesh(new THREE.BoxGeometry(0.008, 0.022, 0.065), poly, 0.028, 0.018, -0.01);
    addMesh(new THREE.BoxGeometry(0.014, 0.022, 0.018), gunmetal, 0.028, 0.018, 0.035);

    // Octagonal M-LOK Handguard
    addCyl(0.028, 0.028, 0.24, 0, 0.014, -0.24, tan, Math.PI / 2, 8);
    addPicatinnyTeeth(0.08, -0.34, 0.048, 16);

    // Barrel + Gas Block + Baffled Suppressor
    addCyl(0.013, 0.013, 0.22, 0, 0.015, -0.42, gunmetal);
    addMesh(new THREE.BoxGeometry(0.024, 0.035, 0.028), gunmetal, 0, 0.02, -0.38);
    addCyl(0.023, 0.023, 0.145, 0, 0.015, -0.54, poly, Math.PI / 2, 24);
    for (let i = 0; i < 4; i++) {
      addCyl(0.0245, 0.0245, 0.008, 0, 0.015, -0.48 - i * 0.035, gunmetal, Math.PI / 2, 24);
    }

    // Ergonomic Pistol Grip + Trigger Guard
    const gripGeom = makeBeveledExtrude([
      [-0.02, 0], [0.024, 0], [0.036, -0.105], [-0.01, -0.105],
    ], 0.032, 0.004);
    gripGeom.rotateY(Math.PI / 2);
    addMesh(gripGeom, poly, 0, -0.025, 0.065);
    addMesh(new THREE.TorusGeometry(0.018, 0.004, 8, 16, Math.PI), gunmetal, 0, -0.035, 0.015, 0, Math.PI / 2);

    // Angled Foregrip
    addMesh(makeBeveledExtrude([[-0.03, 0], [0.025, 0], [0.005, -0.065], [-0.02, -0.055]], 0.028, 0.003), tan, 0, -0.015, -0.24, 0, Math.PI / 2);

    // Curved STANAG Magazine
    addMesh(makeCurvedMag(0.03, 0.145, 0.062, -0.025), gunmetal, 0, -0.03, -0.045);

    // Buffer Tube & Beveled SOPMOD Stock
    addCyl(0.019, 0.019, 0.18, 0, 0.015, 0.20, gunmetal);
    const stockGeom = makeBeveledExtrude([
      [-0.07, 0.032], [0.07, 0.042], [0.07, -0.078], [-0.03, -0.045],
    ], 0.042, 0.005);
    stockGeom.rotateY(Math.PI / 2);
    addMesh(stockGeom, tan, 0, 0.0, 0.26);

    // EOTech-style Holographic Sight Hood + Lens + Glowing Reticle
    addMesh(new THREE.BoxGeometry(0.044, 0.014, 0.072), gunmetal, 0, 0.056, -0.02);
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.055, 16, 1, true, -Math.PI * 0.65, Math.PI * 1.3), gunmetal);
    hood.rotation.x = Math.PI / 2;
    hood.position.set(0, 0.078, -0.02);
    group.add(hood);
    addMesh(new THREE.BoxGeometry(0.032, 0.028, 0.004), materials.visorGlass, 0, 0.078, -0.02);
    addMesh(new THREE.SphereGeometry(0.0028, 12, 12), reticleMat, 0, 0.078, -0.02);

    muzzlePoint.position.set(0, 0.015, -0.62);
  } else if (weaponId === 'mp5') {
    // High-Poly Stamped SMG Receiver
    const recGeom = makeBeveledExtrude([
      [-0.13, -0.036], [0.13, -0.036], [0.13, 0.042], [-0.13, 0.042],
    ], 0.044, 0.005);
    recGeom.rotateY(Math.PI / 2);
    addMesh(recGeom, METAL, 0, 0, -0.02);
    addCyl(0.018, 0.018, 0.26, 0, 0.032, -0.04, gunmetal, Math.PI / 2, 20);
    addPicatinnyTeeth(0.06, -0.14, 0.052, 10);

    // Tropical/M-LOK Handguard with cooling slots
    addCyl(0.026, 0.024, 0.16, 0, 0.006, -0.21, poly, Math.PI / 2, 16);
    addCyl(0.013, 0.013, 0.14, 0, 0.012, -0.32, gunmetal, Math.PI / 2, 20);
    // 3-Lug Muzzle Brake
    addCyl(0.018, 0.016, 0.035, 0, 0.012, -0.39, gunmetal, Math.PI / 2, 18);

    // Curved MP5 Magazine
    addMesh(makeCurvedMag(0.024, 0.155, 0.04, -0.038), gunmetal, 0, -0.03, -0.085);

    // Grip & Collapsible Dual-Rail Stock
    const gripGeom = makeBeveledExtrude([
      [-0.02, 0], [0.022, 0], [0.032, -0.095], [-0.01, -0.095],
    ], 0.03, 0.004);
    gripGeom.rotateY(Math.PI / 2);
    addMesh(gripGeom, poly, 0, -0.025, 0.06);

    addCyl(0.006, 0.006, 0.18, -0.02, 0.02, 0.18, gunmetal, Math.PI / 2, 12);
    addCyl(0.006, 0.006, 0.18, 0.02, 0.02, 0.18, gunmetal, Math.PI / 2, 12);
    addMesh(new THREE.BoxGeometry(0.044, 0.105, 0.032), poly, 0, -0.01, 0.27);

    // Reflex Red-Dot Sight
    addMesh(new THREE.BoxGeometry(0.032, 0.018, 0.048), gunmetal, 0, 0.058, -0.02);
    addMesh(new THREE.TorusGeometry(0.016, 0.0032, 12, 28), gunmetal, 0, 0.08, -0.02);
    addMesh(new THREE.CircleGeometry(0.014, 20), materials.visorGlass, 0, 0.08, -0.02);
    addMesh(new THREE.SphereGeometry(0.0026, 10, 10), reticleMat, 0, 0.08, -0.02);

    muzzlePoint.position.set(0, 0.012, -0.41);
  } else {
    // AX-50 / DL Q33 Precision Sniper Chassis
    const chassisGeom = makeBeveledExtrude([
      [-0.17, -0.04], [0.17, -0.04], [0.17, 0.044], [-0.17, 0.044],
    ], 0.054, 0.006);
    chassisGeom.rotateY(Math.PI / 2);
    addMesh(chassisGeom, tan, 0, 0, 0.02);
    addPicatinnyTeeth(0.14, -0.22, 0.048, 16);

    // Heavy Fluted Barrel & Tank-Style Muzzle Brake
    addCyl(0.017, 0.020, 0.52, 0, 0.02, -0.38, gunmetal, Math.PI / 2, 24);
    addMesh(new THREE.BoxGeometry(0.042, 0.034, 0.075), gunmetal, 0, 0.02, -0.66);

    // Folding Bipod Legs
    [-1, 1].forEach((side) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.18, 12), gunmetal);
      leg.position.set(side * 0.035, -0.03, -0.36);
      leg.rotation.x = Math.PI * 0.48;
      leg.rotation.z = side * 0.25;
      group.add(leg);
    });

    // Bolt Handle & Knob
    addCyl(0.007, 0.007, 0.06, 0.04, 0.02, 0.06, gunmetal, 0, 12);
    addMesh(new THREE.SphereGeometry(0.014, 14, 12), gunmetal, 0.065, 0.02, 0.06);

    // Heavy Magazine & Precision Stock with Cheek Riser
    addMesh(new THREE.BoxGeometry(0.036, 0.11, 0.082), poly, 0, -0.08, -0.06);
    const stockGeom = makeBeveledExtrude([
      [-0.11, 0.035], [0.11, 0.04], [0.11, -0.08], [-0.05, -0.04],
    ], 0.046, 0.005);
    stockGeom.rotateY(Math.PI / 2);
    addMesh(stockGeom, tan, 0, -0.005, 0.28);

    // High-Power Sniper Scope with Rings & Adjustment Turrets
    addCyl(0.022, 0.022, 0.27, 0, 0.084, -0.01, gunmetal, Math.PI / 2, 24);
    addCyl(0.029, 0.022, 0.065, 0, 0.084, -0.155, gunmetal, Math.PI / 2, 24);
    addCyl(0.025, 0.022, 0.055, 0, 0.084, 0.135, gunmetal, Math.PI / 2, 24);
    // Turrets
    addCyl(0.011, 0.011, 0.02, 0, 0.108, -0.01, gunmetal, 0, 16);
    addCyl(0.011, 0.011, 0.02, 0.026, 0.084, -0.01, gunmetal, 0, 16);
    addMesh(new THREE.CircleGeometry(0.025, 24), materials.visorGlass, 0, 0.084, -0.189, 0, Math.PI);

    muzzlePoint.position.set(0, 0.02, -0.71);
  }

  const part = (geom, mat, x, y, z) => {
    const m = new THREE.Mesh(geom, mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  const rear = weaponId === 'mp5' ? 0.24 : 0.355;
  part(new THREE.BoxGeometry(0.05, 0.11, 0.022), RUBBER, 0, -0.018, rear); // butt pad
  for (let i = 0; i < 5; i++) part(new THREE.BoxGeometry(0.038, 0.006, 0.034), RUBBER, 0, -0.055 - i * 0.015, 0.07 + i * 0.004); // grip ridges
  part(new THREE.BoxGeometry(0.004, 0.02, 0.06), STEEL, 0.031, 0.018, -0.015); // bolt
  part(new THREE.BoxGeometry(0.006, 0.022, 0.006), STEEL, 0, -0.038, 0.018).rotation.x = 0.35; // trigger
  for (const z of [-0.085, 0.04, 0.095]) part(new THREE.CylinderGeometry(0.006, 0.006, 0.058, 10), STEEL, 0, -0.008, z).rotation.z = Math.PI / 2; // pins
  part(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 10), STEEL, -0.038, 0.02, 0.07).rotation.z = Math.PI / 2; // charging handle

  group.add(muzzlePoint);
  return { group, muzzlePoint };
}
