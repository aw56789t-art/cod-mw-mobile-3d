import './style.css';
import { SKINS, setSkin } from './models/proceduralWeapons.js';
import { GameEngine } from './game/gameEngine.js';

const container = document.getElementById('game-container');
const minimapCanvas = document.getElementById('minimap');
const hud = document.getElementById('hud');
const lobbyOverlay = document.getElementById('lobby-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const endOverlay = document.getElementById('end-overlay');

const elScoreAlly = document.getElementById('score-ally');
const elScoreEnemy = document.getElementById('score-enemy');
const elTimer = document.getElementById('match-timer');
const elKills = document.getElementById('hud-kills');
const elDeaths = document.getElementById('hud-deaths');
const elHp = document.getElementById('hud-hp');
const elHpFill = document.getElementById('hud-hp-fill');
const elWeaponCat = document.getElementById('hud-weapon-cat');
const elWeaponName = document.getElementById('hud-weapon-name');
const elAmmoMag = document.getElementById('hud-ammo-mag');
const elAmmoRes = document.getElementById('hud-ammo-res');
const elReload = document.getElementById('reload-indicator');
const elCrosshair = document.getElementById('crosshair');
const elHitmarker = document.getElementById('hitmarker');
const elDamageVignette = document.getElementById('damage-vignette');
const elRespawnBanner = document.getElementById('respawn-banner');
const elKillfeed = document.getElementById('killfeed');
const elStreakPts = document.getElementById('hud-streak-pts');
const elStreakUav = document.getElementById('streak-uav');
const elStreakAir = document.getElementById('streak-airstrike');
const elUavStatus = document.getElementById('uav-status');

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const engine = new GameEngine({
  container,
  minimapCanvas,
  onHudUpdate: (data) => {
    elScoreAlly.textContent = data.scoreAlly;
    elScoreEnemy.textContent = data.scoreEnemy;
    elTimer.textContent = formatTime(data.matchTime);
    elKills.textContent = data.kills;
    elDeaths.textContent = data.deaths;
    elHp.textContent = data.hp;
    elHpFill.style.width = `${data.hp}%`;
    elHpFill.style.background = data.hp < 35 ? '#ef4444' : '#38bdf8';

    elWeaponCat.textContent = data.weaponCategory;
    elWeaponName.textContent = data.weaponName;
    elAmmoMag.textContent = data.ammoMag;
    elAmmoRes.textContent = data.ammoReserve;
    elReload.classList.toggle('hidden', !data.isReloading);

    elCrosshair.classList.toggle('ads', data.isAds);
    elCrosshair.classList.toggle('sprint', data.isSprinting && !data.isAds);

    elHitmarker.classList.toggle('hidden', !data.hitmarker);
    elHitmarker.classList.toggle('headshot', data.hitmarkerHeadshot);

    elDamageVignette.style.opacity = data.damageFlash;
    elRespawnBanner.classList.toggle('hidden', data.alive);

    elStreakPts.textContent = data.streakPoints;
    elStreakUav.classList.toggle('ready', data.uavReady);
    elStreakAir.classList.toggle('ready', data.airstrikeReady);
    elUavStatus.classList.toggle('hidden', !data.uavActive);
  },
  onKillfeed: ({ killer, victim, headshot, allyKill, system }) => {
    const item = document.createElement('div');
    item.className = `kf-item ${system ? 'sys' : allyKill ? '' : 'enemy'}`;
    item.textContent = system
      ? `${killer} // ${victim}`
      : `${killer} ${headshot ? '[HS] ' : '▸ '}${victim}`;
    elKillfeed.prepend(item);
    while (elKillfeed.children.length > 5) {
      elKillfeed.removeChild(elKillfeed.lastChild);
    }
    setTimeout(() => item.remove(), 4500);
  },
  onStateChange: (state) => {
    hud.classList.toggle('hidden', state !== 'playing');
    lobbyOverlay.classList.toggle('hidden', state !== 'lobby');
    pauseOverlay.classList.toggle('hidden', state !== 'paused');
    endOverlay.classList.toggle('hidden', state !== 'ended');
  },
  onMatchEnd: ({ victory, scoreAlly, scoreEnemy, kills, deaths }) => {
    document.getElementById('end-title').textContent = victory ? 'VICTORY' : 'DEFEAT';
    document.getElementById('end-ally').textContent = scoreAlly;
    document.getElementById('end-enemy').textContent = scoreEnemy;
    document.getElementById('end-kd').textContent = `Eliminations: ${kills} · Deaths: ${deaths}`;
  },
});

// Lobby Weapon Selection
document.querySelectorAll('.weapon-card').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.weapon-card').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.setLobbyWeapon(btn.dataset.weapon);
  });
});

document.getElementById('btn-deploy').addEventListener('click', () => engine.startMatch());
document.getElementById('btn-resume').addEventListener('click', () => engine.resumeMatch());
document.getElementById('btn-restart').addEventListener('click', () => engine.startMatch());
document.getElementById('btn-play-again').addEventListener('click', () => engine.startMatch());

// Gun skin buttons in the lobby
const skinRow = document.createElement('div');
skinRow.style.cssText = 'display:flex;gap:8px;margin:0 0 14px';
for (const name of Object.keys(SKINS)) {
  const b = document.createElement('button');
  b.className = 'btn-secondary';
  b.textContent = name.toUpperCase();
  b.onclick = () => setSkin(name);
  skinRow.appendChild(b);
}
document.getElementById('btn-deploy').before(skinRow);
