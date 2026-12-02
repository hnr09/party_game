// 조각 시험 (1인칭 콘솔): 3×3 큐브의 깎인 모양을 3초 동안 외운 뒤 똑같이 깎아 제출한다.
// 방향키로 칸 선택, Space/E 깎기, R 초기화, Enter 제출. 틀리거나 시간이 지나면 산탄총. 매 판 1초씩 줄어든다.
import * as THREE from 'three';
import { localActive, sign, emissiveMat } from './common.js';

const SP = 3.2; const SHOW = 3; const S = 0.16; // 큐브 한 칸 크기
// 보이는 19칸: 윗면 9 + 앞면(아래 2줄) 6 + 오른면(아래 2줄, 앞줄 제외) 4
const CELLS = [];
for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) CELLS.push([x, 2, z]);
for (let y = 1; y >= 0; y--) for (let x = 0; x < 3; x++) CELLS.push([x, y, 0]);
for (let y = 1; y >= 0; y--) for (let z = 1; z < 3; z++) CELLS.push([2, y, z]);

export default {
  useAction: true, hideSelf: true, useNums: true,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0a0908, density: 0.025, ambient: 0x2e2822 });
    const n = Math.max(1, ctx.count); this.n = n;
    world.floor(0, 3, n * SP + 10, 16, mat.concrete, 0);
    world.box(0, 3, 11, n * SP + 10, 6, 0.6, mat.concrete);
    // 맞은편 감독관 부스와 전광판
    world.box(0, 1.5, 9.5, 3, 3, 2, mat.dark);
    const boss = ctx.makeAvatar('#2b2b2b', '감독관'); boss.isLocal = true; boss.group.position.set(0, 0, 8.6); boss.group.rotation.y = Math.PI; world.root.add(boss.group); this.boss = boss;
    sign(ctx, '외워라. 깎아라. 제출하라.', 0, 4.4, 10.65, Math.PI, { w: 7, h: 0.8, color: '#e0402a' });
    // 가운데 산탄총 포탑
    this.turret = new THREE.Group(); this.turret.position.set(0, 1.4, 5); world.root.add(this.turret);
    this.turret.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.6), mat.rust));
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1).rotateX(Math.PI / 2), mat.dark); barrel.position.z = -0.6; this.turret.add(barrel);
    world.lamp(0, 4.2, 2, 0xffd0a0, 26, 20, { flicker: 0.35, shadow: true });
    this.x0 = -((n - 1) * SP) / 2;
    this.lane = Math.min(ctx.index, n - 1);
    // 콘솔
    for (let i = 0; i < n; i++) {
      const x = this.x0 + i * SP;
      world.box(x, 0.5, 0.3, 2.2, 1, 1, mat.metal);
      // 카메라가 +Z를 보므로 화면 왼쪽 = +X: 왼쪽 제출, 오른쪽 초기화
      for (const [dx, txt] of [[0.75, '제출 Enter'], [-0.75, '초기화 R']]) sign(ctx, txt, x + dx, 1.02, 0.05, 0, { w: 0.55, h: 0.16, color: '#c9c1b4' }).rotation.set(-Math.PI / 2, 0, Math.PI);
    }
    // 내 큐브
    const x = this.x0 + this.lane * SP;
    this.cube = new THREE.Group(); this.cube.position.set(x, 1.2, 0.35); this.cube.rotation.y = Math.PI / 4 + Math.PI; world.root.add(this.cube);
    this.blocks = {};
    const stone = new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 0.85 });
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(S * 0.96, S * 0.96, S * 0.96), stone.clone());
      m.position.set((a - 1) * S, (b - 1) * S, (c - 1) * S); m.castShadow = true; this.cube.add(m); this.blocks[`${a},${b},${c}`] = m;
    }
    this.timerSign = null;
    // 판 일정: 판마다 깎을 칸 3~6개, 제한 시간 15초부터 1초씩 감소
    this.rounds = []; let t = 1; let k = 0;
    while (t < ctx.tEnd) {
      const cnt = 3 + Math.min(3, Math.floor(k / 2));
      const pick = [...CELLS.keys()].sort(() => rng() - 0.5).slice(0, cnt);
      const lim = Math.max(6, 15 - k);
      this.rounds.push({ t, target: new Set(pick), lim, tEnd: t + SHOW + lim });
      t += SHOW + lim + 2.5; k++;
    }
    this.carved = new Set(); this.cursor = 0; this.cur = null; this.prevJoy = 0;
  },
  spawn(ctx, i) { const n = Math.max(1, ctx.count); return { pos: [-((n - 1) * SP) / 2 + Math.min(i, n - 1) * SP, 0, -0.7], yaw: 0 }; },
  camera(ctx) {
    const x = this.x0 + this.lane * SP;
    return { pos: new THREE.Vector3(x, 1.85, -0.95), look: new THREE.Vector3(x, 1.05, 0.5), fov: 58 };
  },

  paint(set, cursor) {
    for (const [k, m] of Object.entries(this.blocks)) m.visible = true;
    for (const i of set) { const [a, b, c] = CELLS[i]; this.blocks[`${a},${b},${c}`].visible = false; }
    for (const [i, cell] of CELLS.entries()) {
      const m = this.blocks[cell.join(',')];
      m.material.emissive.setHex(i === cursor ? 0xff7020 : 0x000000); m.material.emissiveIntensity = i === cursor ? 0.7 : 0;
    }
  },

  pressedDir(input) {
    const K = { U: ['KeyW', 'ArrowUp'], D: ['KeyS', 'ArrowDown'], L: ['KeyA', 'ArrowLeft'], R: ['KeyD', 'ArrowRight'] };
    for (const d of 'UDLR') if (K[d].some((k) => input.hit(k))) return d;
    const j = input.joy; const mag = Math.hypot(j.x, j.y); let out = null;
    if (mag > 0.65 && this.prevJoy <= 0.65) out = Math.abs(j.x) > Math.abs(j.y) ? (j.x > 0 ? 'R' : 'L') : (j.y > 0 ? 'U' : 'D');
    this.prevJoy = mag; return out;
  },

  update(ctx, dt, t) {
    const { local, input } = ctx;
    local.frozen = true;
    let r = null; for (const x of this.rounds) if (x.t <= t) r = x;
    if (r !== this.cur) { this.cur = r; this.carved = new Set(); this.submitted = false; this.cursor = 0; if (r) ctx.sfx.alarm(); }
    if (!r || t < 0) { this.paint(new Set(), -1); return; }
    const a = t - r.t;
    if (a < SHOW) { this.paint(r.target, -1); ctx.status(`외워라 — ${(SHOW - a).toFixed(1)}`, '#e3b04b'); return; }
    const left = r.tEnd - t;
    if (!localActive(ctx)) { this.paint(this.carved, -1); return; }
    if (!this.submitted && left > 0) {
      const d = this.pressedDir(input);
      if (d === 'L') this.cursor = (this.cursor + CELLS.length - 1) % CELLS.length;
      if (d === 'R') this.cursor = (this.cursor + 1) % CELLS.length;
      if (d === 'U') this.cursor = (this.cursor + CELLS.length - 3) % CELLS.length;
      if (d === 'D') this.cursor = (this.cursor + 3) % CELLS.length;
      if (input.hit('Space') || input.hit('KeyE') || input.hit('Fire') || input.clicked.has(0)) {
        if (this.carved.has(this.cursor)) this.carved.delete(this.cursor); else { this.carved.add(this.cursor); ctx.sfx.click(); ctx.fx.burst(this.cube.position.clone(), { n: 4, color: 0xb8b0a4, size: 0.03, speed: 1.5 }); }
      }
      if (input.hit('KeyR') || input.hit('Digit1')) { this.carved.clear(); ctx.sfx.tick(); }
      if (input.hit('Enter') || input.hit('Digit2')) this.submit(ctx, r);
      ctx.status(`깎아라 — ${left.toFixed(1)}초   (방향키 선택 · Space 깎기 · R 초기화 · Enter 제출)`, left < 4 ? '#e0402a' : '#c9a13b');
    } else if (this.submitted) ctx.status('제출 완료 — 대기', '#8fb27b');
    if (left <= 0 && !this.submitted) this.submit(ctx, r);
    this.paint(this.carved, this.submitted ? -1 : this.cursor);
  },

  submit(ctx, r) {
    this.submitted = true;
    const ok = this.carved.size === r.target.size && [...r.target].every((i) => this.carved.has(i));
    if (ok) { ctx.sfx.success(); ctx.center('통과', 1.2); return; }
    // 산탄총
    const me = ctx.local.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
    this.turret.lookAt(me); this.turret.rotateY(Math.PI);
    ctx.fx.tracer(this.turret.position.clone(), me, 0xffd090); ctx.sfx.gunshot(1);
    ctx.kill(this.carved.size ? '모양이 틀림 — 산탄총' : '제출하지 못함 — 산탄총', null, { gore: 'shot', dir: me.clone().sub(this.turret.position) });
  },
};
