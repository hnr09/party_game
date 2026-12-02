// 분류 작업: 내 작업대에 올라오는 물건을 분류한다. 기계 장치는 ◀ 재활용, 예술품은 ▶ 소각.
// 맞으면 +1, 틀리면 -1. 일정 시간마다 점수가 가장 낮은 사람이 압착기에 깔린다(방장이 판정). 최후의 1인.
import * as THREE from 'three';
import { localActive, sign, emissiveMat } from './common.js';

const SP = 2.2;            // 작업대 간격
const ELIM = 14;           // 탈락 주기(함정 시간)
const KEYS = { L: ['KeyA', 'ArrowLeft'], R: ['KeyD', 'ArrowRight'] };

// 물건 모양 만들기: kind 0~4 = 장치, 5~9 = 예술품 (헷갈리게 만든 것도 섞여 있다)
function makeItem(kind, mat) {
  const g = new THREE.Group();
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a40, metalness: 0.7, roughness: 0.4 });
  const canvas = new THREE.MeshStandardMaterial({ color: 0x6a4a8a, roughness: 0.9, emissive: 0x201030 });
  const marble = new THREE.MeshStandardMaterial({ color: 0xd8d0c4, roughness: 0.5 });
  switch (kind) {
    case 0: add(new THREE.TorusGeometry(0.16, 0.06, 6, 10), mat.metal, 0, 0.18); break;                         // 톱니
    case 1: add(new THREE.BoxGeometry(0.4, 0.25, 0.2), mat.rust, 0, 0.13); add(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 8).rotateX(Math.PI / 2), mat.dark, 0.1, 0.16, -0.12); break; // 라디오
    case 2: add(new THREE.BoxGeometry(0.34, 0.02, 0.26), emissiveMat(0x20a040, 0.6), 0, 0.02); add(new THREE.BoxGeometry(0.06, 0.04, 0.06), mat.dark, 0.05, 0.05, 0); break; // 회로 기판
    case 3: add(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 10), mat.metal, 0, 0.15); add(new THREE.SphereGeometry(0.1, 8, 6), mat.glowYellow, 0, 0.36); break; // 전구 램프
    case 4: add(new THREE.BoxGeometry(0.3, 0.3, 0.06), mat.metal, 0, 0.16); add(new THREE.BoxGeometry(0.22, 0.22, 0.02), mat.dark, 0, 0.16, -0.04); break; // 철제 액자 모양 계기판(헷갈림)
    case 5: add(new THREE.BoxGeometry(0.36, 0.46, 0.04), brass, 0, 0.24); add(new THREE.PlaneGeometry(0.3, 0.38), canvas, 0, 0.24, -0.025).rotation.y = Math.PI; break; // 그림
    case 6: add(new THREE.CylinderGeometry(0.08, 0.1, 0.18, 10), marble, 0, 0.09); add(new THREE.SphereGeometry(0.11, 10, 8), marble, 0, 0.28); break;   // 흉상
    case 7: add(new THREE.LatheGeometry([new THREE.Vector2(0.05, 0), new THREE.Vector2(0.14, 0.12), new THREE.Vector2(0.07, 0.3), new THREE.Vector2(0.1, 0.38)], 12), brass); break; // 꽃병
    case 8: add(new THREE.TorusKnotGeometry(0.1, 0.03, 40, 6), marble, 0, 0.2); break;                            // 추상 조각
    case 9: add(new THREE.BoxGeometry(0.34, 0.42, 0.04), mat.metal, 0, 0.22); add(new THREE.PlaneGeometry(0.28, 0.34), canvas, 0, 0.22, -0.025).rotation.y = Math.PI; break; // 철 프레임 초상화(헷갈림 — 예술)
  }
  return g;
}

export default {
  useAction: false,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0b0907, density: 0.03, ambient: 0x30281f });
    const n = Math.max(1, ctx.count);
    this.n = n; this.x0 = -((n - 1) * SP) / 2;
    world.floor(0, -2, n * SP + 8, 10, mat.concrete, 0);
    world.box(0, 3, 2.2, n * SP + 8, 6, 0.6, mat.concrete);
    sign(ctx, '재활용 ◀   ▶ 소각', 0, 4.2, 1.88, 0, { w: 6, h: 0.7, color: '#c9a13b' });
    this.stations = [];
    for (let i = 0; i < n; i++) {
      const x = this.x0 + i * SP;
      world.box(x, 0.45, -0.7, 1.2, 0.9, 0.7, mat.metal, { collide: false });              // 작업대
      const bin = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.55), emissiveMat(0x30a040, 0.4)); bin.position.set(x + 0.9, 0.3, -0.7); world.root.add(bin); // 재활용 통
      const fur = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.9, 0.55), emissiveMat(0xff5010, 0.9)); fur.position.set(x - 0.9, 0.45, -0.7); world.root.add(fur); // 소각로
      const press = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 1.4), mat.rust); press.position.set(x, 5.2, 0.2); world.root.add(press);
      const light = new THREE.PointLight(0xff6020, 3, 2.5); light.position.set(x - 0.9, 1.1, -0.9); world.root.add(light);
      this.stations.push({ x, press, item: null, fly: [] });
    }
    for (let i = 0; i < n; i += 2) world.lamp(this.x0 + i * SP, 4.2, -1.5, 0xffd0a0, 14, 10, { flicker: 0.35 });
    // 모두 같은 물건 순서
    this.seq = Array.from({ length: 400 }, () => Math.floor(rng() * 10));
    this.idx = 0; this.score = 0; this.lock = 0; this.scores = new Map(); this.elimAt = ELIM; this.out = new Set(); this.lastSent = null;
    this.lane = Math.min(ctx.index, n - 1);
    this.order = ctx.order.length ? ctx.order : [ctx.myId];
  },
  spawn(ctx, i) {
    const n = Math.max(1, ctx.count);
    return { pos: [-((n - 1) * SP) / 2 + Math.min(i, n - 1) * SP, 0, 0], yaw: Math.PI };
  },
  camera(ctx) {
    const w = this.n * SP + 2;
    return { pos: new THREE.Vector3(0, 3.4, -Math.max(4.5, w * 0.7)), look: new THREE.Vector3(0, 0.9, -0.3), fov: 55 };
  },

  showItem(ctx, st, kind) {
    if (st.item) ctx.root.remove(st.item);
    st.item = makeItem(kind, ctx.mat); st.item.position.set(st.x, 0.92, -0.75); st.item.rotation.y = Math.PI; st.item.scale.setScalar(1.9);
    ctx.root.add(st.item);
  },
  throwItem(ctx, st, dir) {
    if (!st.item) return;
    st.fly.push({ o: st.item, v: new THREE.Vector3(-dir * 2.8, 2.8, 0), t: 0 });
    st.item = null;
  },

  update(ctx, dt, t) {
    const { local, input } = ctx;
    local.frozen = true;
    // 날아가는 물건
    for (const st of this.stations) {
      st.fly = st.fly.filter((f) => { f.t += dt; f.v.y -= 12 * dt; f.o.position.addScaledVector(f.v, dt); f.o.rotation.x += dt * 8; if (f.t > 0.6) { ctx.root.remove(f.o); return false; } return true; });
    }
    const mine = this.stations[this.lane];
    if (mine && !mine.item && localActive(ctx)) this.showItem(ctx, mine, this.seq[this.idx]);
    // 방장: 탈락 판정
    if (ctx.isHost && t >= this.elimAt) {
      this.elimAt += ELIM;
      const alive = ctx.livePlayers().map((p) => p.id);
      if (alive.length > 1) {
        let low = Infinity; for (const id of alive) low = Math.min(low, this.scores.get(id) ?? (id === ctx.myId ? this.score : 0));
        const cands = alive.filter((id) => (this.scores.get(id) ?? (id === ctx.myId ? this.score : 0)) === low);
        const id = cands[Math.floor(Math.random() * cands.length)];
        ctx.send({ k: 'elim', id });
      }
    }
    // 압착기 연출
    for (const st of this.stations) if (st.pressT != null) { st.pressT += dt; st.press.position.y = st.pressT < 0.2 ? 5.2 - 4.4 * (st.pressT / 0.2) : st.pressT < 1.2 ? 0.8 : Math.min(5.2, 0.8 + (st.pressT - 1.2) * 4); }
    if (t >= 0) ctx.status(`다음 탈락까지 ${Math.max(0, this.elimAt - t).toFixed(0)}초 — 최하위가 압착된다`, '#e3b04b');
    if (!localActive(ctx)) return;
    this.lock = Math.max(0, this.lock - dt);
    let dir = 0;
    if (this.lock <= 0) {
      if (KEYS.L.some((k) => input.hit(k)) || (input.joy.x < -0.6 && this.prevJ > -0.6)) dir = -1;
      if (KEYS.R.some((k) => input.hit(k)) || (input.joy.x > 0.6 && this.prevJ < 0.6)) dir = 1;
    }
    this.prevJ = input.joy.x;
    if (dir && mine?.item) {
      const kind = this.seq[this.idx]; const isArt = kind >= 5;
      const ok = (dir === -1 && !isArt) || (dir === 1 && isArt);
      this.score += ok ? 1 : -1; this.idx++;
      if (ok) ctx.sfx.tick(); else { ctx.sfx.zap(0.6); this.lock = 0.5; }
      this.throwItem(ctx, mine, dir);
      ctx.send({ k: 'sc', v: this.score, d: dir });
    }
    ctx.meter(`점수 ${this.score}  ·  ◀ 재활용(장치)   ▶ 소각(예술)`, Math.min(1, Math.max(0, this.score) / 30), '#c9a13b');
  },

  onNet(ctx, msg) {
    const d = msg.d;
    if (d.k === 'sc') {
      this.scores.set(msg.id, d.v);
      if (msg.id !== ctx.myId) { const i = this.order.indexOf(msg.id); const st = this.stations[i]; if (st) { if (!st.item) this.showItem(ctx, st, 0); this.throwItem(ctx, st, d.d); } }
    }
    if (d.k === 'elim') {
      const i = this.order.indexOf(d.id); const st = this.stations[i];
      if (st) st.pressT = 0;
      ctx.sfx.crush(0.9);
      ctx.feed(`최하위 압착: ${d.id === ctx.myId ? '나' : (ctx.others.get(d.id)?.name || '?')}`, '#b3392f');
      if (d.id === ctx.myId && localActive(ctx)) setTimeout(() => ctx.kill('최하위 — 압착됨', null, { gore: 'crush' }), 180);
    }
  },
};
