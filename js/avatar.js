// 스킨드 인체 모델 + 모션 (Quaternius Universal Animation Library, CC0)
// 사망 유형에 따라 신체 절단/압착/탄화를 표현한다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

let asset = null;
export async function loadAvatarAssets() {
  if (asset) return asset;
  // ?v: 모션을 추가하면 올려서 옛 캐시를 피한다
  const [gltf, extra] = await Promise.all([
    new GLTFLoader().loadAsync(new URL('../models/mannequin.glb?v=2', import.meta.url).href),
    // CMU 모션캡처에서 우리 뼈대로 옮긴 춤·감정 표현
    fetch(new URL('../models/emotes.json?v=1', import.meta.url).href).then((r) => (r.ok ? r.json() : [])).catch(() => []),
  ]);
  for (const j of extra) gltf.animations.push(THREE.AnimationClip.parse(j));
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

// ---- 모자(스킨) ----
export const HATS = [
  { id: 'none', name: '없음' }, { id: 'tophat', name: '실크햇' }, { id: 'hardhat', name: '안전모' }, { id: 'cone', name: '교통콘' },
  { id: 'bucket', name: '양동이' }, { id: 'gasmask', name: '방독면' }, { id: 'crown', name: '녹슨 왕관' }, { id: 'antenna', name: '실험 헬멧' },
  { id: 'paperbag', name: '종이봉투' }, { id: 'halo', name: '전구 고리' },
];
// 약 올리는 감정 표현: 상체 위주라 뛰면서도 계속된다 (같은 키를 다시 누르면 멈춤)
// clip: 전신 동작(서 있을 때). 뛰는 중에는 그 클립의 상체만 덧씌운다. clip 없는 것은 코드로 만든 상체 동작
// 춤·도발 모션 출처: CMU Graphics Lab Motion Capture Database (BVH 변환: B. Hahne)
export const EMOTES = [
  { id: 'dance', name: '막춤', clip: 'Dance_Loop', loop: true, dur: 12 },
  { id: 'chicken', name: '치킨댄스', clip: 'E_Chicken', loop: true, dur: 12 },
  { id: 'salsa', name: '살사', clip: 'E_Salsa', loop: true, dur: 12 },
  { id: 'lambada', name: '골반 흔들기', clip: 'E_Lambada', loop: true, dur: 12 },
  { id: 'break', name: '브레이크', clip: 'E_Break', loop: false },
  { id: 'laugh', name: '비웃기', clip: 'E_Laugh', loop: false },
  { id: 'clap', name: '박수', dur: 4 },
  { id: 'flex', name: '근육 자랑', clip: 'E_Flex', loop: false },
  { id: 'beckon', name: '이리 와', dur: 4 },
  { id: 'bow', name: '인사', clip: 'E_Bow', loop: false },
];
const UPPER = /spine|neck|head|shoulder|arm|hand/i;
function makeHat(id) {
  const g = new THREE.Group();
  const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  switch (id) {
    case 'tophat': { const k = M(0x151313); add(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 20), k, 0, 0.02); add(new THREE.CylinderGeometry(0.12, 0.13, 0.26, 20), k, 0, 0.15); add(new THREE.CylinderGeometry(0.131, 0.131, 0.04, 20), M(0x7a1a14), 0, 0.06); break; }
    case 'hardhat': { const y = M(0xe8b020, { roughness: 0.4 }); const d = add(new THREE.SphereGeometry(0.15, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), y, 0, 0.02); d.scale.set(1, 0.85, 1.1); add(new THREE.CylinderGeometry(0.19, 0.19, 0.015, 20), y, 0, 0.02, 0.02); break; }
    case 'cone': { add(new THREE.ConeGeometry(0.15, 0.42, 16), M(0xff6a10), 0, 0.22); add(new THREE.CylinderGeometry(0.095, 0.11, 0.07, 16), M(0xf0f0e8), 0, 0.17); add(new THREE.BoxGeometry(0.3, 0.025, 0.3), M(0x222222), 0, 0.01); break; }
    case 'bucket': { add(new THREE.CylinderGeometry(0.15, 0.18, 0.26, 16, 1, true), M(0x8a9096, { metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide }), 0, 0.06); add(new THREE.CylinderGeometry(0.15, 0.15, 0.01, 16), M(0x6a7076, { metalness: 0.7 }), 0, 0.19); break; }
    case 'gasmask': { const k = M(0x2a2a26); add(new THREE.SphereGeometry(0.1, 12, 8), k, 0, -0.08, 0.1).scale.set(1, 0.9, 0.7); add(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 12).rotateX(Math.PI / 2), M(0x4a4a42), 0, -0.13, 0.19); for (const x of [-0.05, 0.05]) add(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12).rotateX(Math.PI / 2), M(0xc8d8c0, { emissive: 0x203020 }), x, -0.03, 0.155); break; }
    case 'crown': { const gold = M(0xb08a30, { metalness: 0.8, roughness: 0.35 }); add(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 16, 1, true), M(0xb08a30, { metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide }), 0, 0.05); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(new THREE.ConeGeometry(0.025, 0.07, 6), gold, Math.cos(a) * 0.13, 0.12, Math.sin(a) * 0.13); } add(new THREE.SphereGeometry(0.02, 8, 6), M(0xc02020, { emissive: 0x400000 }), 0, 0.05, 0.13); break; }
    case 'antenna': { const r = M(0xa02a20, { roughness: 0.4 }); const d = add(new THREE.SphereGeometry(0.15, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), r, 0, 0.0); d.scale.set(1, 0.8, 1.05); for (const x of [-0.08, 0.08]) { add(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 6), M(0xb0b0b0, { metalness: 0.8 }), x, 0.2, 0); add(new THREE.SphereGeometry(0.02, 8, 6), M(0xff3020, { emissive: 0xff2010, emissiveIntensity: 1.5 }), x, 0.3, 0); } break; }
    case 'paperbag': { add(new THREE.BoxGeometry(0.3, 0.36, 0.3), M(0xb89a6a, { roughness: 1 }), 0, -0.05); for (const x of [-0.06, 0.06]) add(new THREE.BoxGeometry(0.05, 0.035, 0.01), M(0x050505), x, -0.02, 0.152); break; }
    case 'halo': { add(new THREE.TorusGeometry(0.13, 0.015, 8, 24).rotateX(Math.PI / 2), M(0xfff0b0, { emissive: 0xffd060, emissiveIntensity: 1.6 }), 0, 0.22); break; }
  }
  return g;
}

export class Avatar {
  constructor(color, name) {
    this.group = new THREE.Group();
    this.color = new THREE.Color(color);
    this.isLocal = false;
    this.ready = false;
    this.name = name;
    this.tag = nameSprite(name, color); this.tag.position.y = 2.15; this.group.add(this.tag);
    this.severed = new Set();
    this.cur = null; this.dead = false; this.deathKind = null; this.hatId = 'none'; this.hat = null; this.emote = null;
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
    for (const e of EMOTES) {
      const c = asset.clips[e.clip]; if (!c) continue;
      if (!asset.clips[e.clip + '_U']) asset.clips[e.clip + '_U'] = new THREE.AnimationClip(e.clip + '_U', c.duration, c.tracks.filter((t) => UPPER.test(t.name) && !/hips/i.test(t.name)));
      this.actions[e.clip + '_U'] = this.mixer.clipAction(asset.clips[e.clip + '_U']);
      const a = this.actions[e.clip];
      if (!e.loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    }
    const d = this.actions.Death01; d.setLoop(THREE.LoopOnce, 1); d.clampWhenFinished = true;
    for (const n of ['Jump_Start', 'Jump_Land']) { const a = this.actions[n]; if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } }
    this.ready = true;
    this.play('Idle_Loop', 0);
    this.setHat(this.hatId);
  }

  // restart: 같은 동작이어도 처음부터 (감정 표현·몸짓 바꿀 때)
  play(name, fade = 0.2, timeScale = 1, restart = false) {
    if (!this.ready || !this.actions[name]) return;
    const a = this.actions[name];
    if (this.cur === a && !this.restartNext && !restart) { a.timeScale += (timeScale - a.timeScale) * 0.15; return; }
    const quick = this.restartNext || restart;
    this.restartNext = false;
    const prev = this.cur;
    a.timeScale = timeScale;
    a.reset().play();
    // 다른 동작을 끄지 않고 잃어버리면 둘이 섞여 버린다 → 이전 동작에서 반드시 넘겨받는다
    if (prev && prev !== a) a.crossFadeFrom(prev, quick ? 0.12 : Math.max(fade, 0.12) * 1.5, true);
    for (const x of Object.values(this.actions)) if (x !== a && x !== prev && x !== this.upperAct && x.isRunning() && x.getEffectiveWeight() > 0 && !x._fading) { x.fadeOut(0.15); x._fading = true; setTimeout(() => { x._fading = false; }, 200); }
    this.cur = a;
  }

  // 새 라운드: 몸을 원상복구
  revive() {
    this.dead = false; this.deathKind = null; this.severed.clear(); this.wasAir = false; this.landT = 0; this.stopEmote?.();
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

  // 색(죄수복·이름표) 바꾸기
  setColor(color) {
    if (!color || this.color.getHexString() === new THREE.Color(color).getHexString()) return;
    this.color = new THREE.Color(color);
    if (this.cloth) this.cloth.color.copy(this.color).multiplyScalar(0.55).lerp(new THREE.Color(0x3a332a), 0.35);
    const old = this.tag; const t = nameSprite(this.name, color); t.position.copy(old.position); t.visible = old.visible;
    this.group.remove(old); this.group.add(t); this.tag = t;
  }
  // 머리 뼈에 모자를 씌운다
  setHat(id = 'none') {
    this.hatId = id;
    if (!this.ready) return;
    if (this.hat) { this.hat.parent?.remove(this.hat); this.hat = null; }
    if (id === 'none') return;
    const head = this.bones['DEF-head'] || this.bones[THREE.PropertyBinding.sanitizeNodeName('DEF-head')];
    if (!head) return;
    const h = makeHat(id); h.position.set(0, 0.2 / this.model.scale.x, 0.01 / this.model.scale.x); h.scale.setScalar(1.2 / this.model.scale.x);
    head.add(h); this.hat = h;
  }
  // 감정 표현: 움직이면 끊긴다
  playEmote(id) {
    const e = EMOTES.find((x) => x.id === id); if (!e || !this.ready || this.dead) return;
    if (this.emote?.id === id) { this.stopEmote(); return; } // 같은 것을 다시 누르면 멈춤
    const wasClip = !!this.emote?.clip;
    this.stopEmote();
    this.emote = { ...e, dur: e.dur || (asset.clips[e.clip]?.duration ?? 4) }; this.emoteT = 0;
    if (wasClip && !e.clip) this.restartNext = true;
    this.restartNext = true; // 다음 play에서 바로(짧게) 전환
  }
  stopEmote() {
    if (this.upperAct) { this.upperAct.fadeOut(0.1); this.upperAct = null; }
    this.emote = null;
  }
  // 클립 감정 표현: 서 있으면 전신, 움직이면 상체만 덧씌우기
  emoteClip(dt, moving) {
    const e = this.emote; const full = this.actions[e.clip]; const up = this.actions[e.clip + '_U'];
    if (!moving) {
      if (this.upperAct) { this.upperAct.fadeOut(0.2); this.upperAct = null; }
      this.play(e.clip, 0.3);
      return true; // 전신 재생 중 → 다른 동작 고르지 않음
    }
    if (!this.upperAct && up) {
      this.restartNext = true; // 전신 감정 표현 → 걷기/뛰기로 바로 전환
      up.reset(); up.time = full ? full.time % up.getClip().duration : 0;
      up.setEffectiveWeight(6); up.fadeIn(0.12); up.play(); this.upperAct = up;
    }
    return false;
  }

  // 감정 표현 상체 동작 (현재 동작 위에 덧씌움)
  applyEmote(dt, moving) {
    const e = this.emote; const t = (this.emoteT += dt);
    if (t > e.dur) { this.stopEmote(); return; }
    if (e.clip) return; // 클립 감정 표현은 animate에서 처리
    const w = Math.min(1, t / 0.2, (e.dur - t) / 0.3);
    const b = (n) => this.bones[n] || this.bones[THREE.PropertyBinding.sanitizeNodeName(n)];
    this.group.updateMatrixWorld(true);
    const q = new THREE.Quaternion(); this.group.getWorldQuaternion(q);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q), right = new THREE.Vector3(-1, 0, 0).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0);
    const V = (...terms) => { const v = new THREE.Vector3(); for (let i = 0; i < terms.length; i += 2) v.addScaledVector(terms[i], terms[i + 1]); return v; };
    const arm = (side, upper, fore) => { this.aimBone(b(`DEF-upper_arm.${side}`), b(`DEF-forearm.${side}`), upper, w); this.aimBone(b(`DEF-forearm.${side}`), b(`DEF-hand.${side}`), fore, w); };
    const s = Math.sin(t * 9), s2 = Math.sin(t * 18);
    switch (e.id) {
      case 'beckon': // 오른손 까딱까딱 "이리 와"
        arm('R', V(fwd, 0.5, right, 0.75, up, 0.15), V(fwd, 0.7 - (s * 0.5 + 0.5) * 0.9, right, 0.4, up, (s * 0.5 + 0.5) * 1.3));
        this.rotateBoneWorld(b('DEF-head'), right, -0.15 * w);
        break;
      case 'clap': { // 박수: 팔꿈치는 몸 옆 앞으로, 아래팔을 안쪽으로 모아 가슴 앞에서 손바닥이 맞닿는다
        const k = Math.abs(Math.sin(t * 7)); // 1 = 맞닿음
        const inward = 0.35 + k * 0.75;
        arm('L', V(fwd, 0.55, up, -0.75, right, 0.12), V(fwd, 0.75, right, inward, up, 0.35));
        arm('R', V(fwd, 0.55, up, -0.75, right, -0.12), V(fwd, 0.75, right, -inward, up, 0.35));
        if (k > 0.97 && !this.clapped) { this.clapped = true; this.onClap?.(); } else if (k < 0.5) this.clapped = false;
        break;
      }
    }
  }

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
    this.restartNext = true; // 같은 동작이어도 처음부터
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

  animate(dt, speedRaw, { crouch = false, legs = true, dead = false, air = false, seated = false, prone = false } = {}) {
    if (!this.ready) return;
    this.speedS = (this.speedS ?? speedRaw) + (speedRaw - (this.speedS ?? speedRaw)) * Math.min(1, dt * 10);
    const speed = this.speedS;
    if (dead && !this.dead) this.die('generic');
    // 죽음 표시가 풀렸는데 아직 누워 있으면 일으킨다 (새 라운드 직후 늦게 도착한 '죽음' 상태 때문에 계속 누워 보이던 문제)
    else if (!dead && this.dead) this.revive();
    if (!legs) { this.severed.add('legL'); this.severed.add('legR'); }
    if (!this.dead) {
      this.tag.visible = !this.isLocal;
      // 움직이거나 점프·숙이기를 하면 감정 표현은 바로 끝난다
      if (this.emote && (seated || !legs || prone || speed >= 0.6 || air || crouch)) { const wasClip = !!this.emote.clip; this.stopEmote(); if (wasClip) this.restartNext = true; }
      // 클립 감정 표현: 서 있으면 전신, 움직이면 상체만 덧씌움
      if (this.emote?.clip && this.emoteClip(dt, speed >= 0.6 || air || crouch)) { /* 전신 감정 표현 */ }
      else if (this.gestureT > 0) { this.gestureT -= dt; this.wasAir = air; }
      else if (seated && legs) { this.play('Sitting_Idle_Loop', 0.3); this.model.position.y = 0; }
      else if (!legs) { this.play('Swim_Fwd_Loop', 0.25, Math.max(0.4, speed / 1.6)); this.model.position.y = -0.55; }
      // 엎드리기: 기어가는 동작, 멈추면 거의 정지
      else if (prone) { this.play('Swim_Fwd_Loop', 0.3, speed > 0.3 ? Math.max(0.5, speed / 1.6) : 0.06); this.model.position.y = -0.55; this.wasAir = false; }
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
    if (!this.dead && this.emote) this.applyEmote(dt, speed >= 0.6 || air || crouch);
    if (!this.dead && (this.shoveT >= 0 || this.staggerT >= 0)) this.overlay(dt);
    if (!this.dead) this.updateKnockdown(dt);
    else if (this.downT >= 0) { this.downT = -1; this.model.rotation.x = 0; }
    this.handW += (this.handTarget - this.handW) * Math.min(1, dt * 14);
    if (!this.dead && this.handW > 0.01) this.applyHand(this.handW);
    // 잘린 부위는 애니메이션 뒤에 뼈를 0으로 줄여 숨긴다
    for (const p of this.severed) for (const bn of PARTS[p]) this.bones[bn]?.scale.setScalar(0.0001);
  }
}
