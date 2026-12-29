import * as THREE from 'three';
import { createPBRMaterialLibrary, createProceduralEnvironment } from '../engine/pbrMaterials.js';
import { displaceGeometryWithNoise } from '../engine/noise.js';
import { createRiggedSoldier } from '../models/riggedSoldier.js';
import { buildProceduralWeapon, WEAPON_CONFIGS } from '../models/proceduralWeapons.js';
import { buildProceduralMap } from '../world/proceduralMap.js';
import { soundEngine } from './soundEngine.js';

const BOT_NAMES_ALLY = ['GHOST', 'SOAP', 'PRICE'];
const BOT_NAMES_ENEMY = ['MAKAROV', 'KRUEGER', 'ROZE', 'NIKTO'];

export class GameEngine {
  constructor({ container, minimapCanvas, onHudUpdate, onKillfeed, onMatchEnd, onStateChange }) {
    this.container = container;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
    this.onHudUpdate = onHudUpdate;
    this.onKillfeed = onKillfeed;
    this.onMatchEnd = onMatchEnd;
    this.onStateChange = onStateChange;

    this.state = 'lobby'; // 'lobby' | 'playing' | 'paused' | 'ended'
    this.clock = new THREE.Clock();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // Scene & Environment
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ab3c7);
    this.scene.fog = new THREE.FogExp2(0x9ab3c7, 0.0095);
    this.scene.environment = createProceduralEnvironment(this.renderer);

    // Camera
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 320);
    this.scene.add(this.camera);

    // Lighting
    this._setupLights();

    // Materials & Map
    this.materials = createPBRMaterialLibrary();
    this.map = buildProceduralMap(this.scene, this.materials);

    // Visual FX pools
    this.tracers = [];
    this.explosions = [];

    // Player State
    this.player = {
      pos: new THREE.Vector3(-20, 0, -20),
      vel: new THREE.Vector3(),
      yaw: Math.PI * 0.75,
      pitch: 0,
      hp: 100,
      maxHp: 100,
      alive: true,
      respawnTimer: 0,
      isGrounded: true,
      isSprinting: false,
      isCrouching: false,
      isAds: false,
      kills: 0,
      deaths: 0,
      streakPoints: 0,
      uavActiveTimer: 0,
      uavReady: false,
      airstrikeReady: false,
      damageFlash: 0,
      hitmarkerTimer: 0,
      hitmarkerHeadshot: false,
      recoilPitch: 0,
      recoilYaw: 0,
      bobPhase: 0,
    };

    // Loadout / Weapons
    this.weaponOrder = ['m4a1', 'mp5', 'ax50'];
    this.currentWeaponIdx = 0;
    this.weaponAmmo = {
      m4a1: { mag: 30, reserve: 150 },
      mp5: { mag: 35, reserve: 175 },
      ax50: { mag: 5, reserve: 25 },
    };
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.isReloading = false;
    this.isFiring = false;

    this.viewmodelRoot = new THREE.Group();
    this.camera.add(this.viewmodelRoot);
    this.viewmodels = {};
    this._buildViewmodels();

    // Muzzle Flash Light
    this.muzzleLight = new THREE.PointLight(0xffaa44, 0, 7);
    this.viewmodelRoot.add(this.muzzleLight);

    // Lobby Showcase Rigged Operator
    this.showcaseSoldier = this._createShowcaseOperator();

    // Match State
    this.scoreAlly = 0;
    this.scoreEnemy = 0;
    this.scoreLimit = 30;
    this.matchTime = 180;

    // AI Bots (3 Allies + 4 Enemies)
    this.bots = [];
    this._spawnAllBots();

    // Input
    this.keys = {};
    this._bindEvents();

    // Start loop
    this._animate();
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x786855, 0.7);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
    sun.position.set(35, 52, 24);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 140;
    const d = 38;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
  }

  _buildViewmodels() {
    for (const id of this.weaponOrder) {
      const built = buildProceduralWeapon(id, this.materials);
      built.group.visible = id === this.weaponOrder[this.currentWeaponIdx];
      this.viewmodelRoot.add(built.group);
      this.viewmodels[id] = built;
    }
    this.viewmodelRoot.visible = false;
  }

  _createShowcaseOperator() {
    const w = buildProceduralWeapon('m4a1', this.materials);
    const soldier = createRiggedSoldier({
      team: 'ally',
      materials: this.materials,
      weaponMesh: w.group,
    });
    soldier.root.position.set(0, 0.02, 2.4);
    soldier.beacon.visible = false;
    this.scene.add(soldier.root);
    return soldier;
  }

  setLobbyWeapon(weaponId) {
    const idx = this.weaponOrder.indexOf(weaponId);
    if (idx !== -1) this.switchWeapon(idx);
    // Rebuild showcase weapon
    while (this.showcaseSoldier.weaponSocket.children.length) {
      this.showcaseSoldier.weaponSocket.remove(this.showcaseSoldier.weaponSocket.children[0]);
    }
    const w = buildProceduralWeapon(weaponId, this.materials);
    w.group.scale.setScalar(0.85);
    this.showcaseSoldier.weaponSocket.add(w.group);
  }

  _spawnAllBots() {
    BOT_NAMES_ALLY.forEach((name, i) => {
      const wId = i === 1 ? 'mp5' : 'm4a1';
      this.bots.push(this._createBot(name, 'ally', wId, this.map.spawnsAlly[i % this.map.spawnsAlly.length]));
    });
    BOT_NAMES_ENEMY.forEach((name, i) => {
      const wId = i === 3 ? 'ax50' : i === 1 ? 'mp5' : 'm4a1';
      this.bots.push(this._createBot(name, 'enemy', wId, this.map.spawnsEnemy[i % this.map.spawnsEnemy.length]));
    });
  }

  _createBot(name, team, weaponId, spawnPos) {
    const w = buildProceduralWeapon(weaponId, this.materials);
    const soldier = createRiggedSoldier({
      team,
      materials: this.materials,
      weaponMesh: w.group,
    });
    soldier.root.position.copy(spawnPos);
    this.scene.add(soldier.root);

    return {
      name,
      team,
      weaponId,
      soldier,
      muzzlePoint: w.muzzlePoint,
      pos: spawnPos.clone(),
      yaw: Math.random() * Math.PI * 2,
      hp: 100,
      alive: true,
      respawnTimer: 0,
      waypoint: this._pickRandomWaypoint(),
      fireCooldown: 0.5 + Math.random(),
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.5,
      hitTargets: [soldier.skinnedMesh],
    };
  }

  _pickRandomWaypoint() {
    const wps = this.map.waypoints;
    return wps[Math.floor(Math.random() * wps.length)].clone();
  }

  startMatch() {
    soundEngine.init();
    this.scoreAlly = 0;
    this.scoreEnemy = 0;
    this.matchTime = 180;
    this.player.kills = 0;
    this.player.deaths = 0;
    this.player.streakPoints = 0;
    this.player.uavReady = false;
    this.player.airstrikeReady = false;
    this.player.uavActiveTimer = 0;

    for (const id of this.weaponOrder) {
      this.weaponAmmo[id].mag = WEAPON_CONFIGS[id].magSize;
      this.weaponAmmo[id].reserve = WEAPON_CONFIGS[id].reserveSize;
    }

    this._respawnPlayer();
    this.bots.forEach((b, i) => {
      const spawns = b.team === 'ally' ? this.map.spawnsAlly : this.map.spawnsEnemy;
      b.pos.copy(spawns[i % spawns.length]);
      b.hp = 100;
      b.alive = true;
      b.soldier.root.position.copy(b.pos);
      b.soldier.root.visible = true;
      b.soldier.beacon.visible = true;
      b.soldier.playState('idle', 0.05);
    });

    this.showcaseSoldier.root.visible = false;
    this.viewmodelRoot.visible = true;
    this.state = 'playing';
    this.onStateChange?.('playing');
    this.requestLock();
  }

  resumeMatch() {
    soundEngine.init();
    this.state = 'playing';
    this.onStateChange?.('playing');
    this.requestLock();
  }

  requestLock() {
    if (this.renderer.domElement.requestPointerLock) {
      this.renderer.domElement.requestPointerLock();
    }
  }

  _respawnPlayer() {
    const sp = this.map.spawnsAlly[Math.floor(Math.random() * this.map.spawnsAlly.length)];
    this.player.pos.copy(sp);
    this.player.vel.set(0, 0, 0);
    this.player.hp = 100;
    this.player.alive = true;
    this.player.yaw = -Math.PI * 0.75;
    this.player.pitch = 0;
  }

  switchWeapon(idx) {
    if (idx < 0 || idx >= this.weaponOrder.length || idx === this.currentWeaponIdx) return;
    this.currentWeaponIdx = idx;
    this.isReloading = false;
    this.reloadTimer = 0;
    const activeId = this.weaponOrder[idx];
    for (const id of this.weaponOrder) {
      this.viewmodels[id].group.visible = id === activeId;
    }
  }

  _bindEvents() {
    this._onResize = () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', this._onResize);

    this._onKeyDown = (e) => {
      this.keys[e.code] = true;
      if (this.state !== 'playing') return;

      if (e.code === 'Digit1') this.switchWeapon(0);
      if (e.code === 'Digit2') this.switchWeapon(1);
      if (e.code === 'Digit3') this.switchWeapon(2);
      if (e.code === 'KeyR') this._startReload();
      if (e.code === 'Digit4' || e.code === 'KeyU') this._activateUAV();
      if (e.code === 'Digit5' || e.code === 'KeyG') this._activateAirstrike();
      if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        this.player.isCrouching = !this.player.isCrouching;
      }
      if (e.code === 'Space' && this.player.isGrounded && this.player.alive) {
        this.player.vel.y = 6.2;
        this.player.isGrounded = false;
        this.player.isCrouching = false;
      }
    };
    window.addEventListener('keydown', this._onKeyDown);

    this._onKeyUp = (e) => {
      this.keys[e.code] = false;
    };
    window.addEventListener('keyup', this._onKeyUp);

    this._onMouseMove = (e) => {
      if (this.state !== 'playing' || document.pointerLockElement !== this.renderer.domElement) return;
      const sens = this.player.isAds ? 0.0011 : 0.0021;
      this.player.yaw -= e.movementX * sens;
      this.player.pitch -= e.movementY * sens;
      this.player.pitch = Math.max(-Math.PI * 0.46, Math.min(Math.PI * 0.46, this.player.pitch));
    };
    window.addEventListener('mousemove', this._onMouseMove);

    this._onMouseDown = (e) => {
      if (this.state !== 'playing') return;
      if (document.pointerLockElement !== this.renderer.domElement) {
        this.requestLock();
        return;
      }
      if (e.button === 0) {
        this.isFiring = true;
        this._tryFirePlayer();
      } else if (e.button === 2) {
        this.player.isAds = true;
      }
    };
    window.addEventListener('mousedown', this._onMouseDown);

    this._onMouseUp = (e) => {
      if (e.button === 0) this.isFiring = false;
      if (e.button === 2) this.player.isAds = false;
    };
    window.addEventListener('mouseup', this._onMouseUp);

    this._onContextMenu = (e) => e.preventDefault();
    window.addEventListener('contextmenu', this._onContextMenu);

    this._onWheel = (e) => {
      if (this.state !== 'playing') return;
      const dir = e.deltaY > 0 ? 1 : -1;
      const next = (this.currentWeaponIdx + dir + this.weaponOrder.length) % this.weaponOrder.length;
      this.switchWeapon(next);
    };
    window.addEventListener('wheel', this._onWheel);

    this._onPointerLockChange = () => {
      if (document.pointerLockElement !== this.renderer.domElement && this.state === 'playing') {
        this.state = 'paused';
        this.isFiring = false;
        this.player.isAds = false;
        this.onStateChange?.('paused');
      }
    };
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
  }

  _startReload() {
    const id = this.weaponOrder[this.currentWeaponIdx];
    const cfg = WEAPON_CONFIGS[id];
    const ammo = this.weaponAmmo[id];
    if (this.isReloading || ammo.mag >= cfg.magSize || ammo.reserve <= 0) return;
    this.isReloading = true;
    this.reloadTimer = cfg.reloadTime;
    this.player.isAds = false;
    soundEngine.playReload();
  }

  _activateUAV() {
    if (!this.player.uavReady) return;
    this.player.uavReady = false;
    this.player.uavActiveTimer = 18.0;
    soundEngine.playStreakChime();
    this.onKillfeed?.({ killer: 'YOU', victim: 'UAV ONLINE (18s)', headshot: false, system: true });
  }

  _activateAirstrike() {
    if (!this.player.airstrikeReady) return;
    this.player.airstrikeReady = false;
    soundEngine.playStreakChime();

    // Raycast forward from camera to find target point
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const meshes = this.map.colliders.map((c) => c.mesh);
    const hits = ray.intersectObjects(meshes, false);
    const target = hits.length > 0
      ? hits[0].point.clone()
      : this.player.pos.clone().add(new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw)).multiplyScalar(18));

    this.onKillfeed?.({ killer: 'YOU', victim: 'PRECISION AIRSTRIKE INBOUND', headshot: false, system: true });

    // 4 sequential carpet explosions
    for (let i = 0; i < 4; i++) {
      setTimeout(() => {
        if (this.state === 'ended') return;
        const offset = new THREE.Vector3((i - 1.5) * 3.5, 0.4, (Math.random() - 0.5) * 4);
        this._spawnExplosion(target.clone().add(offset), 8.5, 130, 'AIRSTRIKE');
      }, 650 + i * 260);
    }
  }

  _tryFirePlayer() {
    if (!this.player.alive || this.isReloading || this.fireCooldown > 0) return;
    const id = this.weaponOrder[this.currentWeaponIdx];
    const cfg = WEAPON_CONFIGS[id];
    const ammo = this.weaponAmmo[id];

    if (ammo.mag <= 0) {
      this._startReload();
      return;
    }

    ammo.mag--;
    this.fireCooldown = cfg.fireRate;
    soundEngine.playGunshot(id, 0.28);

    // Recoil & Muzzle Light
    this.player.recoilPitch += cfg.recoilPitch * (this.player.isAds ? 0.65 : 1.0);
    this.player.recoilYaw += (Math.random() - 0.5) * cfg.recoilYaw;
    this.muzzleLight.intensity = 4.5;
    this.muzzleLight.position.set(0.05, -0.05, -0.8);

    // Raycast shot
    const spread = this.player.isAds ? cfg.spreadAds : cfg.spreadHip;
    const dir = new THREE.Vector3(
      (Math.random() - 0.5) * spread,
      (Math.random() - 0.5) * spread,
      -1
    ).normalize();
    dir.applyQuaternion(this.camera.quaternion);

    const origin = this.camera.position.clone();
    const muzzleWorld = new THREE.Vector3();
    this.viewmodels[id].muzzlePoint.getWorldPosition(muzzleWorld);

    this._performShot({
      origin,
      visualStart: muzzleWorld,
      dir,
      damage: cfg.damage,
      headshotMult: cfg.headshotMult,
      shooterTeam: 'ally',
      shooterName: 'YOU',
      isPlayer: true,
    });

    if (ammo.mag === 0 && ammo.reserve > 0) {
      setTimeout(() => {
        if (this.state === 'playing') this._startReload();
      }, 220);
    }
  }

  _performShot({ origin, visualStart, dir, damage, headshotMult, shooterTeam, shooterName, isPlayer }) {
    const raycaster = new THREE.Raycaster(origin, dir, 0.1, 140);

    // Check map obstacles
    const wallMeshes = this.map.colliders.map((c) => c.mesh);
    const wallHits = raycaster.intersectObjects(wallMeshes, false);
    let closestDist = wallHits.length > 0 ? wallHits[0].distance : 120;
    let hitPoint = wallHits.length > 0 ? wallHits[0].point.clone() : origin.clone().addScaledVector(dir, 120);
    let hitBarrel = null;

    if (wallHits.length > 0 && wallHits[0].object.userData.barrelId !== undefined) {
      hitBarrel = this.map.barrels[wallHits[0].object.userData.barrelId];
    }

    // Check enemy bots
    let hitBot = null;
    let isHeadshot = false;
    for (const bot of this.bots) {
      if (!bot.alive || bot.team === shooterTeam) continue;
      const bHits = raycaster.intersectObject(bot.soldier.root, true);
      if (bHits.length > 0 && bHits[0].distance < closestDist) {
        closestDist = bHits[0].distance;
        hitPoint = bHits[0].point.clone();
        hitBot = bot;
        hitBarrel = null;
        isHeadshot = bHits[0].object.userData.hitZone === 'head' || hitPoint.y > bot.pos.y + 1.43;
      }
    }

    // Check player if enemy bot is shooting
    if (!isPlayer && shooterTeam === 'enemy' && this.player.alive) {
      const playerCenter = this.player.pos.clone().add(new THREE.Vector3(0, 1.15, 0));
      const toPlayer = playerCenter.clone().sub(origin);
      const proj = toPlayer.dot(dir);
      if (proj > 0 && proj < closestDist) {
        const perpSq = toPlayer.lengthSq() - proj * proj;
        if (perpSq < 0.36 * 0.36) {
          this._damagePlayer(damage * 0.42, shooterName);
          hitPoint = origin.clone().addScaledVector(dir, proj);
        }
      }
    }

    // Spawn Tracer
    this._spawnTracer(visualStart, hitPoint, shooterTeam === 'ally' ? 0xfbbf24 : 0xf87171);

    if (hitBarrel && hitBarrel.alive) {
      hitBarrel.alive = false;
      hitBarrel.mesh.visible = false;
      hitBarrel.respawnTimer = 20;
      hitBarrel.collider.minY = -99;
      hitBarrel.collider.maxY = -98;
      this._spawnExplosion(hitBarrel.pos.clone(), 7.0, 115, shooterName);
    }

    if (hitBot) {
      const finalDmg = Math.round(damage * (isHeadshot ? headshotMult : 1.0));
      hitBot.hp -= finalDmg;
      if (isPlayer) {
        this.player.hitmarkerTimer = 0.16;
        this.player.hitmarkerHeadshot = isHeadshot || hitBot.hp <= 0;
        soundEngine.playHitmarker(this.player.hitmarkerHeadshot);
      }
      if (hitBot.hp <= 0) {
        this._killBot(hitBot, shooterName, shooterTeam, isHeadshot, isPlayer);
      }
    }
  }

  _killBot(bot, killerName, killerTeam, isHeadshot, byPlayer) {
    bot.alive = false;
    bot.respawnTimer = 3.5;
    bot.soldier.beacon.visible = false;
    bot.soldier.playState('death', 0.1);

    if (killerTeam === 'ally') this.scoreAlly++;
    else this.scoreEnemy++;

    if (byPlayer) {
      this.player.kills++;
      const pts = isHeadshot ? 125 : 100;
      const prev = this.player.streakPoints;
      this.player.streakPoints += pts;
      if (prev < 300 && this.player.streakPoints >= 300) {
        this.player.uavReady = true;
        soundEngine.playStreakChime();
      }
      if (prev < 500 && this.player.streakPoints >= 500) {
        this.player.airstrikeReady = true;
        soundEngine.playStreakChime();
      }
    }

    this.onKillfeed?.({
      killer: killerName,
      victim: bot.name,
      headshot: isHeadshot,
      allyKill: killerTeam === 'ally',
    });

    if (this.scoreAlly >= this.scoreLimit || this.scoreEnemy >= this.scoreLimit) {
      this._endMatch();
    }
  }

  _damagePlayer(amount, attackerName) {
    if (!this.player.alive) return;
    this.player.hp -= amount;
    this.player.damageFlash = 0.45;
    if (this.player.hp <= 0) {
      this.player.hp = 0;
      this.player.alive = false;
      this.player.deaths++;
      this.player.streakPoints = 0;
      this.player.respawnTimer = 2.6;
      this.scoreEnemy++;
      this.onKillfeed?.({ killer: attackerName, victim: 'YOU', headshot: false, allyKill: false });
      if (this.scoreEnemy >= this.scoreLimit) this._endMatch();
    }
  }

  _spawnTracer(start, end, color) {
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;
    const geom = new THREE.CylinderGeometry(0.012, 0.012, dist, 4);
    geom.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.07 });
  }

  _spawnExplosion(center, radius, maxDamage, sourceName) {
    soundEngine.playExplosion();

    // Noise-displaced fireball sphere!
    const geom = new THREE.IcosahedronGeometry(1.0, 2);
    displaceGeometryWithNoise(geom, { scale: 1.8, amplitude: 0.35, octaves: 3 });
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff6b1a,
      transparent: true,
      opacity: 0.9,
      wireframe: false,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.copy(center);
    this.scene.add(mesh);

    const light = new THREE.PointLight(0xff7722, 8, 18);
    light.position.copy(center);
    this.scene.add(light);

    this.explosions.push({ mesh, light, life: 0.45, maxLife: 0.45, maxRadius: radius * 0.55 });

    // Area damage to bots
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      const d = bot.pos.distanceTo(center);
      if (d < radius) {
        const dmg = maxDamage * (1 - d / radius);
        bot.hp -= dmg;
        if (bot.hp <= 0) {
          this._killBot(bot, sourceName, 'ally', false, sourceName === 'YOU' || sourceName === 'AIRSTRIKE');
        }
      }
    }
  }

  _endMatch() {
    this.state = 'ended';
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.onStateChange?.('ended');
    this.onMatchEnd?.({
      victory: this.scoreAlly >= this.scoreEnemy,
      scoreAlly: this.scoreAlly,
      scoreEnemy: this.scoreEnemy,
      kills: this.player.kills,
      deaths: this.player.deaths,
    });
  }

  _resolveCollisions(pos, radius = 0.45, height = 1.75) {
    const half = this.map.arenaHalf - 0.9;
    pos.x = Math.max(-half, Math.min(half, pos.x));
    pos.z = Math.max(-half, Math.min(half, pos.z));

    for (const c of this.map.colliders) {
      if (pos.y + height < c.minY || pos.y > c.maxY) continue;
      const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq) || 0.0001;
        const push = radius - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
      }
    }
  }

  _updatePlayer(dt) {
    if (!this.player.alive) {
      this.player.respawnTimer -= dt;
      if (this.player.respawnTimer <= 0) this._respawnPlayer();
      return;
    }

    const activeId = this.weaponOrder[this.currentWeaponIdx];
    const cfg = WEAPON_CONFIGS[activeId];

    // Passive HP Regen (COD style)
    if (this.player.damageFlash <= 0 && this.player.hp < 100) {
      this.player.hp = Math.min(100, this.player.hp + dt * 7.5);
    }

    // Cooldowns & timers
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.player.uavActiveTimer > 0) this.player.uavActiveTimer = Math.max(0, this.player.uavActiveTimer - dt);
    if (this.player.damageFlash > 0) this.player.damageFlash = Math.max(0, this.player.damageFlash - dt * 1.4);
    if (this.player.hitmarkerTimer > 0) this.player.hitmarkerTimer = Math.max(0, this.player.hitmarkerTimer - dt);
    if (this.muzzleLight.intensity > 0) this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 55);

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const ammo = this.weaponAmmo[activeId];
        const need = cfg.magSize - ammo.mag;
        const take = Math.min(need, ammo.reserve);
        ammo.mag += take;
        ammo.reserve -= take;
        this.isReloading = false;
      }
    }

    if (this.isFiring && cfg.auto) {
      this._tryFirePlayer();
    }

    // Movement
    const forward = new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
    const right = new THREE.Vector3(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));
    const moveDir = new THREE.Vector3();

    if (this.keys['KeyW']) moveDir.add(forward);
    if (this.keys['KeyS']) moveDir.sub(forward);
    if (this.keys['KeyD']) moveDir.add(right);
    if (this.keys['KeyA']) moveDir.sub(right);
    if (moveDir.lengthSq() > 0) moveDir.normalize();

    const wantsSprint = this.keys['ShiftLeft'] && this.keys['KeyW'] && !this.player.isAds && !this.player.isCrouching;
    this.player.isSprinting = wantsSprint && moveDir.lengthSq() > 0;

    let speed = 5.8 * cfg.moveMult;
    if (this.player.isSprinting) speed *= 1.48;
    else if (this.player.isCrouching) speed *= 0.6;
    else if (this.player.isAds) speed *= 0.68;

    this.player.pos.addScaledVector(moveDir, speed * dt);

    // Gravity & Jump
    this.player.vel.y -= 18.0 * dt;
    this.player.pos.y += this.player.vel.y * dt;
    if (this.player.pos.y <= 0) {
      this.player.pos.y = 0;
      this.player.vel.y = 0;
      this.player.isGrounded = true;
    }

    this._resolveCollisions(this.player.pos, 0.45, this.player.isCrouching ? 1.15 : 1.75);

    // Recoil recovery
    this.player.recoilPitch = THREE.MathUtils.lerp(this.player.recoilPitch, 0, Math.min(1, dt * 11));
    this.player.recoilYaw = THREE.MathUtils.lerp(this.player.recoilYaw, 0, Math.min(1, dt * 11));

    // Camera Transform & Eye Height
    const targetEye = this.player.isCrouching ? 1.08 : 1.62;
    const moving = moveDir.lengthSq() > 0 && this.player.isGrounded;
    if (moving) this.player.bobPhase += dt * (this.player.isSprinting ? 14 : 9);
    const bobY = moving ? Math.sin(this.player.bobPhase) * (this.player.isAds ? 0.008 : 0.032) : 0;

    this.camera.position.set(this.player.pos.x, this.player.pos.y + targetEye + bobY, this.player.pos.z);
    const euler = new THREE.Euler(
      Math.max(-1.45, Math.min(1.45, this.player.pitch + this.player.recoilPitch)),
      this.player.yaw + this.player.recoilYaw,
      0,
      'YXZ'
    );
    this.camera.quaternion.setFromEuler(euler);

    // Smooth FOV for ADS & Tactical Sprint
    const targetFov = this.player.isAds ? cfg.adsFov : this.player.isSprinting ? 80 : 72;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 14));
      this.camera.updateProjectionMatrix();
    }

    // Viewmodel Position & Tactical Sprint Tilt
    const vmTargetPos = this.player.isAds ? cfg.adsPos : cfg.hipPos;
    this.viewmodelRoot.position.lerp(vmTargetPos, Math.min(1, dt * 15));
    const sprintTiltX = this.player.isSprinting ? 0.28 : this.isReloading ? -0.45 : 0;
    const sprintTiltY = this.player.isSprinting ? 0.42 : 0;
    this.viewmodelRoot.rotation.x = THREE.MathUtils.lerp(this.viewmodelRoot.rotation.x, sprintTiltX, Math.min(1, dt * 10));
    this.viewmodelRoot.rotation.y = THREE.MathUtils.lerp(this.viewmodelRoot.rotation.y, sprintTiltY, Math.min(1, dt * 10));
  }

  _updateBots(dt) {
    const wallMeshes = this.map.colliders.map((c) => c.mesh);

    for (const bot of this.bots) {
      bot.soldier.mixer.update(dt);

      if (!bot.alive) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          const spawns = bot.team === 'ally' ? this.map.spawnsAlly : this.map.spawnsEnemy;
          bot.pos.copy(spawns[Math.floor(Math.random() * spawns.length)]);
          bot.hp = 100;
          bot.alive = true;
          bot.soldier.beacon.visible = true;
          bot.soldier.root.position.copy(bot.pos);
          bot.soldier.playState('idle', 0.08);
        }
        continue;
      }

      // Find nearest visible enemy
      let nearestEnemy = null;
      let nearestDist = 36;

      // Enemy bots can target player
      if (bot.team === 'enemy' && this.player.alive) {
        const d = bot.pos.distanceTo(this.player.pos);
        if (d < nearestDist && this._hasLineOfSight(bot.pos, this.player.pos, wallMeshes)) {
          nearestDist = d;
          nearestEnemy = { pos: this.player.pos, isPlayer: true };
        }
      }

      // Target opposing bots
      for (const other of this.bots) {
        if (!other.alive || other.team === bot.team) continue;
        const d = bot.pos.distanceTo(other.pos);
        if (d < nearestDist && this._hasLineOfSight(bot.pos, other.pos, wallMeshes)) {
          nearestDist = d;
          nearestEnemy = { pos: other.pos, isPlayer: false };
        }
      }

      if (nearestEnemy) {
        // Face enemy & engage
        const dx = nearestEnemy.pos.x - bot.pos.x;
        const dz = nearestEnemy.pos.z - bot.pos.z;
        bot.yaw = Math.atan2(dx, dz);

        bot.strafeTimer -= dt;
        if (bot.strafeTimer <= 0) {
          bot.strafeDir *= -1;
          bot.strafeTimer = 1.1 + Math.random() * 1.4;
        }

        // Strafe or close in
        const moveVec = new THREE.Vector3(Math.cos(bot.yaw) * bot.strafeDir, 0, -Math.sin(bot.yaw) * bot.strafeDir);
        if (nearestDist > 12) {
          moveVec.add(new THREE.Vector3(Math.sin(bot.yaw), 0, Math.cos(bot.yaw)));
          bot.soldier.playState('run');
        } else {
          bot.soldier.playState('aim');
        }
        moveVec.normalize();
        bot.pos.addScaledVector(moveVec, 2.8 * dt);
        this._resolveCollisions(bot.pos, 0.45, 1.75);

        // Fire burst
        bot.fireCooldown -= dt;
        if (bot.fireCooldown <= 0) {
          const cfg = WEAPON_CONFIGS[bot.weaponId];
          bot.fireCooldown = cfg.fireRate * (2.6 + Math.random() * 2.5);
          bot.soldier.playState('shoot');
          soundEngine.playGunshot(bot.weaponId, 0.08);

          const muzzleWorld = new THREE.Vector3();
          bot.muzzlePoint.getWorldPosition(muzzleWorld);
          const origin = bot.pos.clone().add(new THREE.Vector3(0, 1.42, 0));
          const aimTarget = nearestEnemy.pos.clone().add(new THREE.Vector3(0, 1.25, 0));
          const dir = aimTarget.sub(origin).normalize();
          dir.x += (Math.random() - 0.5) * 0.08;
          dir.y += (Math.random() - 0.5) * 0.06;
          dir.z += (Math.random() - 0.5) * 0.08;
          dir.normalize();

          this._performShot({
            origin,
            visualStart: muzzleWorld,
            dir,
            damage: cfg.damage * 0.65,
            headshotMult: 1.3,
            shooterTeam: bot.team,
            shooterName: bot.name,
            isPlayer: false,
          });
        }
      } else {
        // Patrol toward waypoint
        const toWp = bot.waypoint.clone().sub(bot.pos);
        toWp.y = 0;
        if (toWp.length() < 1.8) {
          bot.waypoint = this._pickRandomWaypoint();
        } else {
          toWp.normalize();
          bot.yaw = Math.atan2(toWp.x, toWp.z);
          const prevX = bot.pos.x;
          const prevZ = bot.pos.z;
          bot.pos.addScaledVector(toWp, 4.1 * dt);
          this._resolveCollisions(bot.pos, 0.45, 1.75);
          // If stuck, pick a new waypoint
          if (Math.hypot(bot.pos.x - prevX, bot.pos.z - prevZ) < 0.01) {
            bot.waypoint = this._pickRandomWaypoint();
          }
          bot.soldier.playState('run');
        }
      }

      bot.soldier.root.position.copy(bot.pos);
      bot.soldier.root.rotation.y = bot.yaw;
    }
  }

  _hasLineOfSight(fromPos, toPos, wallMeshes) {
    const a = fromPos.clone().add(new THREE.Vector3(0, 1.35, 0));
    const b = toPos.clone().add(new THREE.Vector3(0, 1.35, 0));
    const dir = b.clone().sub(a);
    const dist = dir.length();
    if (dist < 0.1) return true;
    dir.normalize();
    const ray = new THREE.Raycaster(a, dir, 0.2, dist - 0.3);
    return ray.intersectObjects(wallMeshes, false).length === 0;
  }

  _updateFX(dt) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      t.mesh.material.opacity = Math.max(0, t.life / 0.07);
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        t.mesh.material.dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.life -= dt;
      const p = 1 - ex.life / ex.maxLife;
      const s = 0.5 + p * ex.maxRadius;
      ex.mesh.scale.setScalar(s);
      ex.mesh.material.opacity = Math.max(0, 0.9 * (1 - p));
      ex.light.intensity = Math.max(0, 8 * (1 - p));
      if (ex.life <= 0) {
        this.scene.remove(ex.mesh);
        this.scene.remove(ex.light);
        ex.mesh.geometry.dispose();
        ex.mesh.material.dispose();
        this.explosions.splice(i, 1);
      }
    }

    // Respawn barrels
    for (const b of this.map.barrels) {
      if (!b.alive) {
        b.respawnTimer -= dt;
        if (b.respawnTimer <= 0) {
          b.alive = true;
          b.mesh.visible = true;
          b.collider.minY = 0;
          b.collider.maxY = 1.25;
        }
      }
    }
  }

  _drawMinimap() {
    if (!this.minimapCtx || !this.minimapCanvas) return;
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const scale = w / (this.map.arenaHalf * 2);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(10, 14, 18, 0.78)';
    ctx.fillRect(0, 0, w, h);

    // Draw obstacles
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    for (const c of this.map.colliders) {
      if (c.maxY < 0) continue;
      const rx = (c.minX + this.map.arenaHalf) * scale;
      const rz = (c.minZ + this.map.arenaHalf) * scale;
      const rw = (c.maxX - c.minX) * scale;
      const rd = (c.maxZ - c.minZ) * scale;
      ctx.fillRect(rx, rz, Math.max(2, rw), Math.max(2, rd));
    }

    // Draw bots
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (b.team === 'enemy' && this.player.uavActiveTimer <= 0) continue;
      const bx = (b.pos.x + this.map.arenaHalf) * scale;
      const bz = (b.pos.z + this.map.arenaHalf) * scale;
      ctx.fillStyle = b.team === 'ally' ? '#38bdf8' : '#ef4444';
      ctx.beginPath();
      ctx.arc(bx, bz, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw player arrow
    const px = (this.player.pos.x + this.map.arenaHalf) * scale;
    const pz = (this.player.pos.z + this.map.arenaHalf) * scale;
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-this.player.yaw);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _animate = () => {
    requestAnimationFrame(this._animate);
    const dt = Math.min(0.05, this.clock.getDelta());

    if (this.state === 'lobby') {
      // Orbit camera around rigged showcase soldier
      const t = this.clock.elapsedTime;
      this.showcaseSoldier.root.visible = true;
      this.viewmodelRoot.visible = false;
      this.showcaseSoldier.mixer.update(dt);
      this.showcaseSoldier.root.rotation.y = t * 0.45;
      this.camera.position.set(-0.6, 1.35, 5.1);
      this.camera.lookAt(-0.35, 1.05, 2.4);
    } else if (this.state === 'playing') {
      this.matchTime = Math.max(0, this.matchTime - dt);
      if (this.matchTime <= 0) this._endMatch();

      this._updatePlayer(dt);
      this._updateBots(dt);
      this._updateFX(dt);
      this._drawMinimap();

      const activeId = this.weaponOrder[this.currentWeaponIdx];
      this.onHudUpdate?.({
        hp: Math.ceil(this.player.hp),
        ammoMag: this.weaponAmmo[activeId].mag,
        ammoReserve: this.weaponAmmo[activeId].reserve,
        weaponName: WEAPON_CONFIGS[activeId].name,
        weaponCategory: WEAPON_CONFIGS[activeId].category,
        isReloading: this.isReloading,
        isAds: this.player.isAds,
        isSprinting: this.player.isSprinting,
        scoreAlly: this.scoreAlly,
        scoreEnemy: this.scoreEnemy,
        scoreLimit: this.scoreLimit,
        matchTime: Math.ceil(this.matchTime),
        kills: this.player.kills,
        deaths: this.player.deaths,
        streakPoints: this.player.streakPoints,
        uavReady: this.player.uavReady,
        uavActive: this.player.uavActiveTimer > 0,
        airstrikeReady: this.player.airstrikeReady,
        hitmarker: this.player.hitmarkerTimer > 0,
        hitmarkerHeadshot: this.player.hitmarkerHeadshot,
        damageFlash: this.player.damageFlash,
        alive: this.player.alive,
      });
    }

    this.renderer.render(this.scene, this.camera);
  };
}
