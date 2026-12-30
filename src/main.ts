import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

interface Runner {
  id: number; name: string; isPlayer: boolean; laneX: number;
  body: RAPIER.RigidBody; group: THREE.Group;
  parts: { torso: THREE.Mesh; head: THREE.Mesh; leftArm: THREE.Mesh; rightArm: THREE.Mesh; leftLeg: THREE.Mesh; rightLeg: THREE.Mesh };
  baseSpeed: number; wobbleSeed: number; runCycle: number;
  finished: boolean; hitMat: boolean; broken: boolean;
  debris: { mesh: THREE.Mesh; vel: THREE.Vector3; rotVel: THREE.Vector3 }[];
  outcomeText: string;
}

async function init() {
  await RAPIER.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 40, 180);

  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 500);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  document.body.appendChild(renderer.domElement);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 0.9));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.6);
  dirLight.position.set(25, 50, 15);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.left = -20; dirLight.shadow.camera.right = 20;
  dirLight.shadow.camera.top = 20; dirLight.shadow.camera.bottom = -130;
  scene.add(dirLight);

  const world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });

  // 芝生とトラック
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(200, 250), new THREE.MeshStandardMaterial({ color: 0x3b7a3e, roughness: 0.9 }));
  grass.rotation.x = -Math.PI / 2; grass.position.set(0, -0.02, -55); grass.receiveShadow = true;
  scene.add(grass);

  const track = new THREE.Mesh(new THREE.BoxGeometry(10, 1, 135), new THREE.MeshStandardMaterial({ color: 0xc24b38, roughness: 0.75 }));
  track.position.set(0, -0.5, -55); track.receiveShadow = true;
  scene.add(track);

  const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, -55));
  world.createCollider(RAPIER.ColliderDesc.cuboid(5, 0.5, 67.5).setFriction(0.15), groundBody);

  for (let x = -4; x <= 4; x += 2) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 125), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    line.position.set(x, 0.01, -55);
    scene.add(line);
  }

  // スタート・ゴール・ゲート
  const startLine = new THREE.Mesh(new THREE.BoxGeometry(8, 0.03, 0.3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  startLine.position.set(0, 0.015, 0); scene.add(startLine);

  const goalLine = new THREE.Mesh(new THREE.BoxGeometry(8, 0.03, 0.4), new THREE.MeshBasicMaterial({ color: 0xffeb3b }));
  goalLine.position.set(0, 0.02, -100); scene.add(goalLine);

  const postMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.7, roughness: 0.3 });
  const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.5, 0.4), postMat); leftPost.position.set(-4.5, 2.25, -100); scene.add(leftPost);
  const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.5, 0.4), postMat); rightPost.position.set(4.5, 2.25, -100); scene.add(rightPost);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.9, 0.3), new THREE.MeshStandardMaterial({ color: 0x111827 })); banner.position.set(0, 4.2, -100); scene.add(banner);

  // 青い衝撃吸収マット
  const matZ = -109, matHeight = 2.6, matDepth = 2.2;
  const blueMat = new THREE.Mesh(new THREE.BoxGeometry(9.6, matHeight, matDepth), new THREE.MeshStandardMaterial({ color: 0x0066ff, roughness: 0.6 }));
  blueMat.position.set(0, matHeight / 2, matZ); blueMat.castShadow = true; blueMat.receiveShadow = true;
  scene.add(blueMat);

  const matTrim = new THREE.Mesh(new THREE.BoxGeometry(9.7, 0.12, matDepth + 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  matTrim.position.set(0, matHeight, matZ); scene.add(matTrim);

  const matBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, matHeight / 2, matZ));
  world.createCollider(RAPIER.ColliderDesc.cuboid(4.8, matHeight / 2, matDepth / 2).setRestitution(0.4).setFriction(0.8), matBody);

  // 人型ロボット生成
  const configs = [
    { id: 1, name: 'CPU-1(青)', isPlayer: false, laneX: -3, color: 0x2563eb, speed: 11.4 },
    { id: 2, name: 'YOU(赤)', isPlayer: true, laneX: -1, color: 0xff2a2a, speed: 11.6 },
    { id: 3, name: 'CPU-2(緑)', isPlayer: false, laneX: 1, color: 0x16a34a, speed: 11.3 },
    { id: 4, name: 'CPU-3(黄)', isPlayer: false, laneX: 3, color: 0xeab308, speed: 11.5 },
  ];

  const metalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
  const jointMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 });
  const runners: Runner[] = [];

  for (const cfg of configs) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(cfg.laneX, 1.15, 0).setLinearDamping(0.5).setAngularDamping(3.0));
    world.createCollider(RAPIER.ColliderDesc.capsule(0.45, 0.28).setMass(6).setFriction(0.15).setRestitution(0.2), body);

    const group = new THREE.Group();
    scene.add(group);
    const teamMat = new THREE.MeshStandardMaterial({ color: cfg.color, metalness: 0.4, roughness: 0.35 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.72, 0.3), metalMat); torso.position.y = 0.2; torso.castShadow = true; group.add(torso);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.36, 0.32), teamMat); chest.position.y = 0.08; torso.add(chest);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.26), teamMat); head.position.y = 0.76; head.castShadow = true; group.add(head);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.05), new THREE.MeshBasicMaterial({ color: 0x38bdf8 })); visor.position.set(0, 0.02, -0.12); head.add(visor);
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.56, 0.13), jointMat); leftArm.position.set(-0.36, 0.22, 0); leftArm.castShadow = true; group.add(leftArm);
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.56, 0.13), jointMat); rightArm.position.set(0.36, 0.22, 0); rightArm.castShadow = true; group.add(rightArm);
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.68, 0.15), jointMat); leftLeg.position.set(-0.15, -0.42, 0); leftLeg.castShadow = true; group.add(leftLeg);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.68, 0.15), jointMat); rightLeg.position.set(0.15, -0.42, 0); rightLeg.castShadow = true; group.add(rightLeg);

    runners.push({
      id: cfg.id, name: cfg.name, isPlayer: cfg.isPlayer, laneX: cfg.laneX, body, group,
      parts: { torso, head, leftArm, rightArm, leftLeg, rightLeg },
      baseSpeed: cfg.speed + (Math.random() - 0.5) * 0.6, wobbleSeed: Math.random() * 100, runCycle: Math.random() * 6,
      finished: false, hitMat: false, broken: false, debris: [], outcomeText: ''
    });
  }

  // UI
  const ui = document.createElement('div');
  ui.style.cssText = 'position:fixed;top:15px;left:15px;color:white;background:rgba(15,23,42,0.8);padding:12px 16px;border-radius:10px;font-family:sans-serif;line-height:1.6;user-select:none;';
  ui.innerHTML = '<b>世界人型ロボット100m走</b><br>[1] 中継並走 [2] ゴール正面<br>[3] 選手追従 [4] 全体俯瞰<br>[S] スロー [R] やり直し<div id="cam-status" style="margin-top:4px;color:#facc15;font-size:12px;">カメラ: [1] 中継並走</div>';
  document.body.appendChild(ui);

  const bannerUI = document.createElement('div');
  bannerUI.style.cssText = 'position:fixed;top:22%;left:50%;transform:translate(-50%,-50%);color:white;font-family:sans-serif;font-weight:900;font-size:48px;text-shadow:0 4px 16px rgba(0,0,0,0.8);pointer-events:none;';
  document.body.appendChild(bannerUI);

  const logUI = document.createElement('div');
  logUI.style.cssText = 'position:fixed;bottom:15px;right:15px;color:white;background:rgba(15,23,42,0.8);padding:10px 14px;border-radius:10px;font-family:sans-serif;font-size:13px;line-height:1.6;pointer-events:none;min-width:210px;';
  logUI.innerHTML = '<b>マット衝突速報</b><div id="log-list" style="margin-top:4px;color:#cbd5e1;">走行中...</div>';
  document.body.appendChild(logUI);

  let camMode = 1, slowMo = false, raceState: 'countdown' | 'running' = 'countdown', countdownTimer = 2.4;

  function updateCamLabel() {
    const names: Record<number, string> = { 1: '[1] 中継並走', 2: '[2] ゴール正面', 3: '[3] 選手追従', 4: '[4] 全体俯瞰' };
    const el = document.getElementById('cam-status');
    if (el) el.textContent = 'カメラ: ' + names[camMode] + (slowMo ? ' 【スロー中】' : '');
  }

  function resetRace() {
    raceState = 'countdown'; countdownTimer = 2.4;
    const logList = document.getElementById('log-list');
    if (logList) logList.innerHTML = '走行中...';
    for (const r of runners) {
      for (const d of r.debris) scene.remove(d.mesh);
      r.debris = []; r.group.visible = true; r.broken = false; r.finished = false; r.hitMat = false; r.outcomeText = '';
      r.baseSpeed = (r.isPlayer ? 11.6 : 11.4) + (Math.random() - 0.5) * 0.7;
      r.body.setTranslation({ x: r.laneX, y: 1.15, z: 0 }, true);
      r.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      r.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      r.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === '1') { camMode = 1; updateCamLabel(); }
    if (e.key === '2') { camMode = 2; updateCamLabel(); }
    if (e.key === '3') { camMode = 3; updateCamLabel(); }
    if (e.key === '4') { camMode = 4; updateCamLabel(); }
    if (e.code === 'KeyS') { slowMo = !slowMo; updateCamLabel(); }
if (e.code === 'KeyR') resetRace();
});
function triggerMatImpact(r: Runner, pos: RAPIER.Vector) {
r.hitMat = true;
const roll = Math.random();
if (roll < 0.35) {
r.broken = true; r.group.visible = false;
r.outcomeText = '💥 ' + r.name + ': 衝撃で大破！';
const parts = [r.parts.torso, r.parts.head, r.parts.leftArm, r.parts.rightArm, r.parts.leftLeg, r.parts.rightLeg];
for (const p of parts) {
const clone = p.clone();
clone.position.set(pos.x + (Math.random() - 0.5) * 0.5, pos.y + Math.random() * 0.8, pos.z + 0.5);
scene.add(clone);
r.debris.push({
mesh: clone,
vel: new THREE.Vector3((Math.random() - 0.5) * 8, 4 + Math.random() * 6, 2 + Math.random() * 6),
rotVel: new THREE.Vector3((Math.random() - 0.5) * 15, (Math.random() - 0.5) * 15, (Math.random() - 0.5) * 15),
});
}
} else if (roll < 0.72) {
r.outcomeText = '🌀 ' + r.name + ': 弾かれて転倒！';
r.body.setLinvel({ x: (Math.random() - 0.5) * 4, y: 4.5, z: 5.5 }, true);
r.body.setAngvel({ x: 8, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 8 }, true);
} else {
r.outcomeText = '✨ ' + r.name + ': ギリギリ耐えた！';
r.body.setLinvel({ x: 0, y: 1.2, z: 2.2 }, true);
r.body.setAngvel({ x: -2.5, y: 0, z: (Math.random() - 0.5) * 3 }, true);
}
const logList = document.getElementById('log-list');
if (logList) logList.innerHTML = runners.filter((x) => x.hitMat).map((x) => '' + x.outcomeText + '').join('');
}
let lastTime = performance.now();
function animate(now: number) {
requestAnimationFrame(animate);
const rawDt = Math.min((now - lastTime) / 1000, 0.05);
lastTime = now;
const dt = slowMo ? rawDt * 0.25 : rawDt;
world.timestep = slowMo ? 1 / 240 : 1 / 60;
world.step();
if (raceState === 'countdown') {
countdownTimer -= dt;
if (countdownTimer > 1.6) bannerUI.textContent = '3';
else if (countdownTimer > 0.8) bannerUI.textContent = '2';
else if (countdownTimer > 0) bannerUI.textContent = '1';
else { raceState = 'running'; bannerUI.textContent = 'GO!!'; setTimeout(() => { bannerUI.textContent = ''; }, 700); }
}
for (const r of runners) {
const pos = r.body.translation();
const rot = r.body.rotation();
if (!r.finished && pos.z <= -100) r.finished = true;
if (!r.hitMat && pos.z <= matZ + matDepth / 2 + 0.45) triggerMatImpact(r, pos);
if (r.broken) {
for (const d of r.debris) {
d.vel.y -= 18 * dt;
d.mesh.position.addScaledVector(d.vel, dt);
d.mesh.rotation.x += d.rotVel.x * dt; d.mesh.rotation.y += d.rotVel.y * dt; d.mesh.rotation.z += d.rotVel.z * dt;
if (d.mesh.position.y < 0.15) { d.mesh.position.y = 0.15; d.vel.y *= -0.4; d.vel.x *= 0.85; d.vel.z *= 0.85; }
}
continue;
}
if (raceState === 'running' && !r.hitMat) {
const progress = Math.min(Math.abs(pos.z) / 100, 1);
const targetSpeed = r.baseSpeed * (0.75 + progress * 0.45);
const forwardForce = (targetSpeed + r.body.linvel().z) * -1.8;
const laneCorrection = (r.laneX - pos.x) * 2.5;
r.body.applyImpulse({ x: laneCorrection * dt * 10, y: 0, z: forwardForce * dt * 12 }, true);
const euler = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w));
const wobbleZ = Math.sin(now * 0.012 + r.wobbleSeed) * 0.08;
r.body.setAngvel({ x: (-0.14 - euler.x) * 6, y: -euler.y * 6, z: (wobbleZ - euler.z) * 6 }, true);
r.runCycle += dt * 22;
r.parts.leftLeg.rotation.x = Math.sin(r.runCycle) * 1.05;
r.parts.rightLeg.rotation.x = -Math.sin(r.runCycle) * 1.05;
r.parts.leftArm.rotation.x = -Math.sin(r.runCycle) * 0.95;
r.parts.rightArm.rotation.x = Math.sin(r.runCycle) * 0.95;
} else {
r.parts.leftLeg.rotation.x *= 0.9; r.parts.rightLeg.rotation.x *= 0.9;
r.parts.leftArm.rotation.x *= 0.9; r.parts.rightArm.rotation.x *= 0.9;
}
r.group.position.set(pos.x, pos.y, pos.z);
r.group.quaternion.set(rot.x, rot.y, rot.z, rot.w);
}
const player = runners.find((r) => r.isPlayer)!;
const pPos = player.body.translation();
const leadZ = Math.min(...runners.map((r) => r.body.translation().z));
if (camMode === 1) {
camera.position.lerp(new THREE.Vector3(8.5, 2.4, leadZ + 3.5), 0.12);
camera.lookAt(0, 1.1, leadZ - 3.5);
} else if (camMode === 2) {
camera.position.lerp(new THREE.Vector3(5.2, 2.0, -104.5), 0.1);
camera.lookAt(0, 1.1, Math.max(leadZ, -109));
} else if (camMode === 3) {
camera.position.lerp(new THREE.Vector3(pPos.x + 1.8, pPos.y + 1.8, pPos.z + 4.8), 0.15);
camera.lookAt(pPos.x, pPos.y + 0.6, pPos.z - 5);
} else if (camMode === 4) {
camera.position.lerp(new THREE.Vector3(0, 14, leadZ + 16), 0.08);
camera.lookAt(0, 0.5, leadZ - 8);
}
renderer.render(scene, camera);
}
requestAnimationFrame(animate);
}
init();
