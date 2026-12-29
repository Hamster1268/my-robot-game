import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

async function init() {
  await RAPIER.init();

  // 1. シーン・レンダラー
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 30, 150);

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 500);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.style.margin = '0';
  document.body.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.9);
  scene.add(hemiLight);
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
  dirLight.position.set(20, 40, 20);
  dirLight.castShadow = true;
  scene.add(dirLight);

  // 2. 物理世界
  const world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });

  // 陸上トラック（摩擦を低くして滑りやすくし、加速しやすく調整）
  const trackMesh = new THREE.Mesh(
    new THREE.BoxGeometry(12, 1, 120),
    new THREE.MeshStandardMaterial({ color: 0xb84a39, roughness: 0.8 })
  );
  trackMesh.position.set(0, -0.5, -50);
  trackMesh.receiveShadow = true;
  scene.add(trackMesh);

  const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, -50));
  world.createCollider(RAPIER.ColliderDesc.cuboid(6, 0.5, 60).setFriction(0.1), groundBody);

  // レーン白線＆100mゴールライン
  for (let x = -4; x <= 4; x += 2) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 110), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    line.position.set(x, 0.01, -50);
    scene.add(line);
  }
  const goalLine = new THREE.Mesh(new THREE.BoxGeometry(10, 0.03, 0.5), new THREE.MeshBasicMaterial({ color: 0xffff00 }));
  goalLine.position.set(0, 0.02, -100);
  scene.add(goalLine);

  // 3. 人型ロボット（手足付きモデル）
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xd0d5dd, metalness: 0.85, roughness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xff3b30, metalness: 0.5, roughness: 0.4 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.6, roughness: 0.5 });

  // 物理ボディ（カプセル型にして引っかかりをなくし、軽快に走るように設定）
  const robotBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(0, 1.2, 0)
      .setLinearDamping(0.3)
      .setAngularDamping(1.2)
  );
  world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.3).setMass(5).setFriction(0.1), robotBody);

  // 見た目のグループ
  const robotGroup = new THREE.Group();
  scene.add(robotGroup);

  // 胴体
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, 0.32), metalMat);
  torso.position.y = 0.2;
  torso.castShadow = true;
  robotGroup.add(torso);

  // 頭
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), accentMat);
  head.position.y = 0.78;
  head.castShadow = true;
  robotGroup.add(head);

  // 左腕・右腕
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.6, 0.14), darkMat);
  leftArm.position.set(-0.38, 0.2, 0);
  robotGroup.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.6, 0.14), darkMat);
  rightArm.position.set(0.38, 0.2, 0);
  robotGroup.add(rightArm);

  // 左脚・右脚
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.7, 0.16), darkMat);
  leftLeg.position.set(-0.16, -0.45, 0);
  robotGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.7, 0.16), darkMat);
  rightLeg.position.set(0.16, -0.45, 0);
  robotGroup.add(rightLeg);

  // 4. 操作＆カメラUI
  const ui = document.createElement('div');
  ui.style.cssText = 'position:fixed;top:15px;left:15px;color:white;background:rgba(0,0,0,0.7);padding:12px;border-radius:8px;font-family:sans-serif;line-height:1.6;pointer-events:none;';
  ui.innerHTML = `
    <b>北京人型ロボット大会 - 100m走プロトタイプ</b><br>
    [Space] または [W] 前進ダッシュ（連打で暴走＆転倒！）<br>
    [A][D] 左右移動 / [E] 煽りポーズ / [R] リセット<br>
    [1] 競馬風追尾 / [2] 真横 / [3] 正面 / [4] 1人称 / [S] スロー
  `;
  document.body.appendChild(ui);

  let camMode = 1;
  let slowMo = false;
  let runCycle = 0;
  const keys: Record<string, boolean> = {};

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') e.preventDefault();
    keys[e.code] = true;
    if (e.key === '1') camMode = 1;
    if (e.key === '2') camMode = 2;
    if (e.key === '3') camMode = 3;
    if (e.key === '4') camMode = 4;
    if (e.code === 'KeyS') slowMo = !slowMo;
    if (e.code === 'KeyR') {
      robotBody.setTranslation({ x: 0, y: 1.2, z: 0 }, true);
      robotBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      robotBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      robotBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  });
  window.addEventListener('keyup', (e) => (keys[e.code] = false));

  // 5. メインループ
  function animate() {
    requestAnimationFrame(animate);

    world.timestep = slowMo ? 1 / 240 : 1 / 60;
    world.step();

    const isRunning = keys['Space'] || keys['KeyW'];

    if (isRunning) {
      // 強い推進力でグングン走る！
      robotBody.applyImpulse({ x: 0, y: 0.08, z: -1.2 }, true);
      // 少しだけ前傾姿勢＆左右のブレを与えてリアルに転びやすくする
      robotBody.applyTorqueImpulse({ x: -0.04, y: 0, z: (Math.random() - 0.5) * 0.15 }, true);

      // 手足をバタバタ振るアニメーション
      runCycle += slowMo ? 0.08 : 0.35;
      leftLeg.rotation.x = Math.sin(runCycle) * 0.9;
      rightLeg.rotation.x = -Math.sin(runCycle) * 0.9;
      leftArm.rotation.x = -Math.sin(runCycle) * 0.8;
      rightArm.rotation.x = Math.sin(runCycle) * 0.8;
    } else if (keys['KeyE']) {
      // 煽りポーズ（両手を上げて挑発！）
      leftArm.rotation.x = Math.PI;
      rightArm.rotation.x = Math.PI;
    } else {
      leftLeg.rotation.x *= 0.8;
      rightLeg.rotation.x *= 0.8;
      leftArm.rotation.x *= 0.8;
      rightArm.rotation.x *= 0.8;
    }

    if (keys['KeyA']) robotBody.applyImpulse({ x: -0.5, y: 0, z: 0 }, true);
    if (keys['KeyD']) robotBody.applyImpulse({ x: 0.5, y: 0, z: 0 }, true);

    const pos = robotBody.translation();
    const rot = robotBody.rotation();
    robotGroup.position.set(pos.x, pos.y, pos.z);
    robotGroup.quaternion.set(rot.x, rot.y, rot.z, rot.w);

    // カメラワーク
    if (camMode === 1) {
      camera.position.lerp(new THREE.Vector3(pos.x + 5, pos.y + 2.5, pos.z + 5.5), 0.1);
      camera.lookAt(pos.x, pos.y, pos.z - 2);
    } else if (camMode === 2) {
      camera.position.set(7, 1.5, pos.z);
      camera.lookAt(pos.x, pos.y, pos.z);
    } else if (camMode === 3) {
      camera.position.set(0, 2.2, pos.z - 10);
      camera.lookAt(pos.x, pos.y, pos.z);
    } else if (camMode === 4) {
      const headOffset = new THREE.Vector3(0, 0.8, -0.2).applyQuaternion(robotGroup.quaternion);
      camera.position.set(pos.x + headOffset.x, pos.y + headOffset.y, pos.z + headOffset.z);
      const forward = new THREE.Vector3(0, 0, -5).applyQuaternion(robotGroup.quaternion);
      camera.lookAt(pos.x + forward.x, pos.y + forward.y, pos.z + forward.z);
    }

    renderer.render(scene, camera);
  }

  animate();
}

init();
