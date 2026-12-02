// 스킨드 인체 모델 + 모션 (Quaternius Universal Animation Library, CC0)
// 사망 유형에 따라 신체 절단/압착/탄화를 표현한다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

let asset = null;
export async function loadAvatarAssets() {
  if (asset) return asset;
  const gltf = await new GLTFLoader().loadAsync(new URL('../models/mannequin.glb', import.meta.url).href);
  const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  // 스케일 트랙은 제거 (절단 부위를 뼈 스케일로 숨기기 때문)
  for (const c of gltf.animations) c.tracks = c.tracks.filter((t) => !t.name.endsWith('.scale'));
  const box = new THREE.Box3().setFromObject(gltf.scene);
  asset = { scene: gltf.scene, clips, height: box.max.y - box.min.y };
  return asset;
}

function nameSprite(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 30px Courier New, monospace'; g.textAlign = 'center';
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(28, 12, 200, 40);
  g.fillStyle = color; g.fillText(text, 128, 42);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.6, 0.4, 1); s.renderOrder = 10;
  return s;
}

// 신체 부위 → 숨길 뼈
export const PARTS = {
  head: ['DEF-head'],
  armL: ['DEF-upper_arm.L'], armR: ['DEF-upper_arm.R'],
  legL: ['DEF-thigh.L'], legR: ['DEF-thigh.R'],
  torso: ['DEF-spine.001'],
};
const PART_SIZE = { head: [0.13, 0.13], armL: [0.06, 0.55], armR: [0.06, 0.55], legL: [0.08, 0.8], legR: [0.08, 0.8], torso: [0.2, 0.75] };

export class Avatar {
  constructor(color, name) {
    this.group = new THREE.Group();
    this.color = new THREE.Color(color);
    this.isLocal = false;
    this.ready = false;
    this.tag = nameSprite(name, color); this.tag.position.y = 2.15; this.group.add(this.tag);
    this.severed = new Set();
    this.cur = null; this.dead = false; this.deathKind = null;
    this.wasAir = false; this.airT = 0; this.landT = 0; this.gestureT = 0; this.gestureName = null; this.shoveT = -1; this.staggerT = -1;
    this.handW = 0; this.handTarget = 0; this.props = []; this.downT = -1;
    if (asset) this.init(); else loadAvatarAssets().then(() => this.init());
  }

  init() {
    const model = SkeletonUtils.clone(asset.scene);
    const s = 1.75 / asset.height; model.scale.setScalar(s);
    this.cloth = new THREE.MeshStandardMaterial({ color: this.color.clone().multiplyScalar(0.55).lerp(new THREE.Color(0x3a332a), 0.35), roughness: 0.95 });
    this.joint = new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.8, metalness: 0.2 });
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        o.material = (o.material.name || '').includes('Joint') ? this.joint : this.cloth;
      }
    });
    this.model = model; this.group.add(model);
    this.bones = {};
    model.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    // GLTFLoader는 이름에서 '.'을 지우므로 원래 이름으로도 찾을 수 있게 한다
    for (const list of Object.values(PARTS)) for (const n of list) {
      const k = THREE.PropertyBinding.sanitizeNodeName(n); if (this.bones[k]) this.bones[n] = this.bones[k];
    }
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = {};
    for (const [n, clip] of Object.entries(asset.clips)) this.actions[n] = this.mixer.clipAction(clip);
    const d = this.actions.Death01; d.setLoop(THREE.LoopOnce, 1); d.clampWhenFinished = true;
    for (const n of ['Jump_Start', 'Jump_Land']) { const a = this.actions[n]; if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } }
    this.ready = true;
    this.play('Idle_Loop', 0);
  }

  play(name, fade = 0.2, timeScale = 1) {
    if (!this.ready || !this.actions[name]) return;
    const a = this.actions[name];
    if (this.cur === a) { a.timeScale += (timeScale - a.timeScale) * 0.15; return; }
    a.timeScale = timeScale;
    a.reset().play();
    if (this.cur) a.crossFadeFrom(this.cur, Math.max(fade, 0.12) * 1.5, true);
    this.cur = a;
  }

  // 새 라운드: 몸을 원상복구
  revive() {
    this.dead = false; this.deathKind = null; this.severed.clear(); this.wasAir = false; this.landT = 0;
    this.group.scale.set(1, 1, 1);
    if (!this.ready) return;
    this.cloth.color.copy(this.color).multiplyScalar(0.55).lerp(new THREE.Color(0x3a332a), 0.35);
    this.cloth.emissive.setHex(0); this.joint.color.setHex(0x1c1a18);
    for (const b of Object.values(this.bones)) b.scale.set(1, 1, 1);
    this.model.position.set(0, 0, 0); this.model.rotation.set(0, 0, 0); this.shoveT = -1; this.staggerT = -1; this.downT = -1;
    this.clearProps(); this.handW = 0; this.handTarget = 0;
    this.cur?.stop(); this.cur = null; this.play('Idle_Loop', 0);
  }

  sever(part) { this.severed.add(part); }

  // 오른손에 소품(젓가락, 담배 등)을 쥐어 준다
  holdProp(mesh) {
    if (!this.ready) return;
    const hand = this.bones['DEF-hand.R'] || this.bones[THREE.PropertyBinding.sanitizeNodeName('DEF-hand.R')];
    if (!hand) return;
    hand.add(mesh); this.props.push(mesh);
    // 뼈의 스케일(모델 축소)을 상쇄해서 미터 단위로 쓰게
    mesh.scale.multiplyScalar(1 / this.model.scale.x);
  }
  clearProps() { for (const p of this.props) p.parent?.remove(p); this.props = []; }
  // 오른손을 입으로 (0~1). 먹기/흡연
  handToMouth(w) { this.handTarget = w; }

  // 두 손 밀치기: 지금 동작 위에 상체/팔을 덧씌운다
  shove() { if (this.ready && !this.dead) this.shoveT = 0; }
  // 밀려서 휘청임
  stagger() { if (this.ready && !this.dead) this.staggerT = 0; }
  // 밀려서 뒤로 넘어졌다가 일어남 (총 약 1초)
  knockdown() { if (this.ready && !this.dead) { this.downT = 0; this.staggerT = 0; } }

  // 넘어짐: 발을 축으로 몸 전체를 뒤로 눕혔다가 일으킨다
  updateKnockdown(dt) {
    if (this.downT == null || this.downT < 0) return;
    const t = (this.downT += dt);
    const FALL = 0.2, LIE = 0.35, UP = 0.4;
    let k;
    if (t < FALL) { const u = t / FALL; k = u * u; }               // 가속하며 쓰러짐
    else if (t < FALL + LIE) k = 1 - 0.04 * Math.sin((t - FALL) * 30) * (1 - (t - FALL) / LIE); // 바닥에 부딪혀 살짝 튐
    else if (t < FALL + LIE + UP) { const u = (t - FALL - LIE) / UP; k = 1 - u * u * (3 - 2 * u); } // 일어남
    else { k = 0; this.downT = -1; }
    this.model.rotation.x = -1.45 * k;
    this.model.position.y = Math.max(this.model.position.y, 0.13 * Math.sin(Math.min(1, k) * Math.PI / 2));
    if (t >= FALL && !this.downHit) { this.downHit = true; this.onDown?.(); }
    if (this.downT < 0) this.downHit = false;
  }

  // 뼈를 월드 기준 방향으로 돌린다(뼈 축 방향과 무관하게 동작). weight 0~1
  aimBone(bone, child, dirWorld, weight) {
    if (!bone || !child || weight <= 0) return;
    const bp = new THREE.Vector3(), cp = new THREE.Vector3();
    bone.getWorldPosition(bp); child.getWorldPosition(cp);
    const cur = cp.sub(bp).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(cur, dirWorld.clone().normalize());
    q.slerp(new THREE.Quaternion(), 1 - weight);
    const wb = bone.getWorldQuaternion(new THREE.Quaternion());
    const wp = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(wp.invert().multiply(q.multiply(wb)));
    bone.updateMatrixWorld(true);
  }
  // 뼈를 월드 축 기준으로 angle만큼 회전
  rotateBoneWorld(bone, axisWorld, angle) {
    if (!bone || !angle) return;
    const q = new THREE.Quaternion().setFromAxisAngle(axisWorld, angle);
    const wb = bone.getWorldQuaternion(new THREE.Quaternion());
    const wp = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(wp.invert().multiply(q.multiply(wb)));
    bone.updateMatrixWorld(true);
  }

  applyHand(w) {
    const b = (n) => this.bones[n] || this.bones[THREE.PropertyBinding.sanitizeNodeName(n)];
    this.group.updateMatrixWorld(true);
    const qy = new THREE.Quaternion(); this.group.getWorldQuaternion(qy);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(qy);
    const right = new THREE.Vector3(-1, 0, 0).applyQuaternion(qy);
    const up = new THREE.Vector3(0, 1, 0);
    // 팔꿈치는 앞·아래, 아래팔은 입 쪽으로 접는다
    this.aimBone(b('DEF-upper_arm.R'), b('DEF-forearm.R'), fwd.clone().multiplyScalar(0.55).addScaledVector(up, -0.75).addScaledVector(right, 0.2), w);
    this.aimBone(b('DEF-forearm.R'), b('DEF-hand.R'), up.clone().addScaledVector(fwd, 0.15).addScaledVector(right, -0.75), w);
  }

  overlay(dt) {
    const B = this.bones; const b = (n) => B[n] || B[THREE.PropertyBinding.sanitizeNodeName(n)];
    this.group.updateMatrixWorld(true);
    const qy = new THREE.Quaternion(); this.group.getWorldQuaternion(qy);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(qy);
    const right = new THREE.Vector3(-1, 0, 0).applyQuaternion(qy);
    const down = new THREE.Vector3(0, -1, 0);
    // 밀치기: 0~0.06 살짝 당김 → 0.06~0.13 내지름 → 0.13~0.22 유지 → 0.22~0.45 복귀
    if (this.shoveT >= 0) {
      const t = (this.shoveT += dt);
      let w, lean;
      if (t < 0.06) { w = 0.35 * (t / 0.06); lean = -0.12 * (t / 0.06); }
      else if (t < 0.13) { const k = (t - 0.06) / 0.07; w = 0.35 + 0.65 * (1 - (1 - k) ** 3); lean = -0.12 + 0.62 * k; }
      else if (t < 0.22) { w = 1; lean = 0.5; }
      else if (t < 0.45) { const k = (t - 0.22) / 0.23; w = 1 - k * k * (3 - 2 * k); lean = 0.5 * w; }
      else { this.shoveT = -1; w = 0; lean = 0; }
      if (w > 0) {
        this.rotateBoneWorld(b('DEF-spine.001'), right, -lean * 0.5);
        this.rotateBoneWorld(b('DEF-spine.003'), right, -lean * 0.5);
        for (const [side, sx] of [['L', 1], ['R', -1]]) {
          // 팔은 앞으로, 살짝 아래·안쪽으로 → 두 손바닥이 가슴 앞에서 모이며 밀어낸다
          const armDir = fwd.clone().addScaledVector(down, 0.1).addScaledVector(right, sx * 0.05);
          this.aimBone(b(`DEF-upper_arm.${side}`), b(`DEF-forearm.${side}`), armDir, w);
          this.aimBone(b(`DEF-forearm.${side}`), b(`DEF-hand.${side}`), fwd.clone().addScaledVector(right, sx * 0.08), w);
          this.rotateBoneWorld(b(`DEF-hand.${side}`), right, -0.9 * w); // 손바닥을 세운다
        }
      }
    }
    // 휘청임: 뒤로 젖혀졌다가 0.5초에 걸쳐 돌아온다
    if (this.staggerT >= 0) {
      const t = (this.staggerT += dt);
      const k = t < 0.08 ? t / 0.08 : Math.max(0, 1 - (t - 0.08) / 0.45);
      if (t > 0.55) this.staggerT = -1;
      this.rotateBoneWorld(b('DEF-spine.001'), right, 0.35 * k);
      this.rotateBoneWorld(b('DEF-spine.003'), right, 0.3 * k);
      this.rotateBoneWorld(b('DEF-head'), right, 0.35 * k);
      for (const [side, sx] of [['L', 1], ['R', -1]]) {
        this.aimBone(b(`DEF-upper_arm.${side}`), b(`DEF-forearm.${side}`), right.clone().multiplyScalar(-sx).addScaledVector(fwd, -0.25).add(new THREE.Vector3(0, 0.45, 0)), 0.6 * k);
      }
    }
  }

  // 잠깐 다른 동작을 끼워 넣는다 (밀기, 맞기)
  gesture(name, dur = 0.4, timeScale = 1.6) {
    if (!this.ready || this.dead || !this.actions[name]) return;
    this.gestureName = name; this.gestureT = dur;
    this.cur = null; // 같은 동작이어도 처음부터
    this.play(name, 0.05, timeScale);
  }

  // 부위의 월드 위치 (피 분출, 잘린 조각 시작점)
  partPos(part) {
    const b = this.ready && this.bones[PARTS[part]?.[0]];
    const v = new THREE.Vector3();
    if (b) b.getWorldPosition(v); else this.group.getWorldPosition(v).add(new THREE.Vector3(0, 1.2, 0));
    return v;
  }
  partSize(part) { return PART_SIZE[part] || [0.1, 0.4]; }

  die(kind) {
    if (this.dead) return;
    this.dead = true; this.deathKind = kind;
    if (!this.ready) return;
    if (kind === 'burn') { this.cloth.color.setHex(0x0d0b09); this.joint.color.setHex(0x050404); this.cloth.emissive.setHex(0x200400); }
    if (kind === 'shock') { this.cloth.color.multiplyScalar(0.35); }
    if (kind === 'crush') { this.group.scale.set(1.35, 0.07, 1.35); }
    this.play('Death01', 0.12, kind === 'shot' || kind === 'head' ? 1.4 : 1);
  }

  animate(dt, speedRaw, { crouch = false, legs = true, dead = false, air = false, seated = false } = {}) {
    if (!this.ready) return;
    this.speedS = (this.speedS ?? speedRaw) + (speedRaw - (this.speedS ?? speedRaw)) * Math.min(1, dt * 10);
    const speed = this.speedS;
    if (dead && !this.dead) this.die('generic');
    if (!legs) { this.severed.add('legL'); this.severed.add('legR'); }
    if (!this.dead) {
      this.tag.visible = !this.isLocal;
      if (this.gestureT > 0) { this.gestureT -= dt; this.wasAir = air; }
      else if (seated && legs) { this.play('Sitting_Idle_Loop', 0.3); this.model.position.y = 0; }
      else if (!legs) { this.play('Swim_Fwd_Loop', 0.25, Math.max(0.4, speed / 1.6)); this.model.position.y = -0.55; }
      else {
        this.model.position.y = 0;
        // 점프: 도약 → 공중 루프 → 짧은 착지 (이동 중이면 착지 동작은 생략하고 바로 달리기)
        if (air && !this.wasAir) { this.airT = 0; this.play('Jump_Start', 0.08, 1.8); }
        if (!air && this.wasAir && speed < 2.5) { this.landT = 0.22; this.play('Jump_Land', 0.06, 1.6); }
        this.wasAir = air;
        if (air) this.airT += dt;
        if (this.landT > 0) this.landT -= dt;
        if (air) { if (this.airT > 0.22) this.play('Jump_Loop', 0.15); }
        else if (this.landT > 0) { /* 착지 동작 유지 */ }
        else if (crouch) this.play(speed > 0.3 ? 'Crouch_Fwd_Loop' : 'Crouch_Idle_Loop', 0.2, Math.max(0.6, speed / 2.4));
        else {
          const n = this.cur?.getClip().name;
          const walkUp = n === 'Walk_Loop' ? 3.6 : 2.8, jogUp = n === 'Jog_Fwd_Loop' ? 6.6 : 5.6, idleUp = n === 'Idle_Loop' ? 0.5 : 0.25;
          if (speed < idleUp) this.play('Idle_Loop', 0.3);
          else if (speed < walkUp) this.play('Walk_Loop', 0.25, Math.max(0.5, speed / 1.8));
          else if (speed < jogUp) this.play('Jog_Fwd_Loop', 0.25, speed / 4.2);
          else this.play('Sprint_Loop', 0.25, speed / 6.5);
        }
      }
    } else this.tag.visible = false;
    this.mixer.update(dt);
    if (!this.dead && (this.shoveT >= 0 || this.staggerT >= 0)) this.overlay(dt);
    if (!this.dead) this.updateKnockdown(dt);
    this.handW += (this.handTarget - this.handW) * Math.min(1, dt * 14);
    if (!this.dead && this.handW > 0.01) this.applyHand(this.handW);
    else if (this.downT >= 0) { this.downT = -1; this.model.rotation.x = 0; }
    // 잘린 부위는 애니메이션 뒤에 뼈를 0으로 줄여 숨긴다
    for (const p of this.severed) for (const bn of PARTS[p]) this.bones[bn]?.scale.setScalar(0.0001);
  }
}
