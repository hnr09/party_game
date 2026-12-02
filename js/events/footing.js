// 흔들리는 발판 (기호 타일): 6×8 발판에 ×○□ 기호가 섞여 있다. 발표된 기호 칸만 남고 나머지는 무너진다.
// 무너진 칸은 일부만 돌아오고, 돌아오는 비율은 점점 줄어든다.
import * as THREE from 'three';
import { spawnCircle } from './common.js';

const COLS = 8, ROWS = 6, STEP = 2.8, SIZE = 2.62;
const SYM = ['×', '○', '□'];
const SYM_COLOR = ['#e0503a', '#5ad06a', '#4aa0ff'];
const SHUFFLE = 0.8, DROP = 1.8;

function symTex(i) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#141210'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#2a2622'; g.lineWidth = 8; g.strokeRect(4, 4, 120, 120);
  if (i >= 0) {
    g.strokeStyle = SYM_COLOR[i]; g.lineWidth = 12; g.lineCap = 'round'; g.shadowColor = SYM_COLOR[i]; g.shadowBlur = 14;
    g.beginPath();
    if (i === 0) { g.moveTo(34, 34); g.lineTo(94, 94); g.moveTo(94, 34); g.lineTo(34, 94); }
    if (i === 1) g.arc(64, 64, 32, 0, Math.PI * 2);
    if (i === 2) g.rect(32, 32, 64, 64);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export default {
  killY: -8,
  view: 'top', topView: { dist: 27, pitch: -1.12, yaw: 0, center: [0, 0, 0.5] },
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x080707, density: 0.03, ambient: 0x2c2622 });
    this.topMats = [0, 1, 2, -1].map((i) => new THREE.MeshStandardMaterial({ map: symTex(i), emissive: 0xffffff, emissiveMap: symTex(i), emissiveIntensity: i >= 0 ? 0.55 : 0, roughness: 0.8 }));
    this.tiles = [];
    const x0 = -((COLS - 1) * STEP) / 2, z0 = -((ROWS - 1) * STEP) / 2;
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      const mats = [mat.metal, mat.metal, this.topMats[3], mat.metal, mat.metal, mat.metal];
      const mesh = world.box(x0 + c * STEP, -0.25, z0 + r * STEP, SIZE, 0.5, SIZE, mats, { dynamic: true, uv: 0 });
      this.tiles.push({ mesh, mats });
    }
    // 전체 진행을 미리 계산 (모든 클라이언트가 같은 결과)
    const N = this.tiles.length;
    const alive = new Array(N).fill(true);
    this.waves = [];
    let t = 2.5; let k = 0;
    while (t < ctx.tEnd) {
      const warn = Math.max(1.1, 2.3 - k * 0.15);
      const syms = alive.map((a) => (a ? Math.floor(rng() * 3) : -1));
      const safe = Math.floor(rng() * 3);
      // 안전 기호 칸이 너무 적지 않게 보정
      const aliveIdx = syms.map((s, i) => (s >= 0 ? i : -1)).filter((i) => i >= 0);
      for (let f = 0; f < 3 && aliveIdx.filter((i) => syms[i] === safe).length < Math.max(2, ctx.count); f++) syms[aliveIdx[Math.floor(rng() * aliveIdx.length)]] = safe;
      const drop = syms.map((s) => s >= 0 && s !== safe);
      const p = Math.max(0.08, 0.75 - k * 0.12); // 복구 비율은 점점 줄어든다
      const restore = drop.map((d) => d && rng() < p);
      drop.forEach((d, i) => { if (d && !restore[i]) alive[i] = false; });
      const w = { t, warn, syms, safe, drop, restore };
      w.tDrop = t + SHUFFLE + warn; w.tRestore = w.tDrop + DROP;
      this.waves.push(w);
      t = w.tRestore + 0.9; k++;
    }
    world.lamp(0, 10, 0, 0xffc080, 45, 40, { flicker: 0.25, shadow: true });
    world.lamp(9, 6, -7, 0xff5030, 10, 18, { flicker: 0.7 });
    for (const [x, z] of [[-13, -10], [13, -10], [-13, 10], [13, 10]]) world.box(x, 2, z, 0.5, 14, 0.5, mat.rust, { collide: false });
    // 뒷벽 대형 화면: 안전 기호를 크게 보여준다 (모두에게 같은 정보)
    this.screens = [];
    for (const x of [-5, 5]) {
      world.box(x, 6.5, ROWS * STEP / 2 + 3.2, 4.4, 3.4, 0.4, mat.dark);
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.8), new THREE.MeshBasicMaterial({ map: this.topMats[3].map }));
      sc.position.set(x, 6.5, ROWS * STEP / 2 + 2.98); sc.rotation.y = Math.PI; world.root.add(sc); this.screens.push(sc);
    }
    world.box(0, 5, ROWS * STEP / 2 + 3.6, COLS * STEP + 6, 10, 0.6, mat.concrete);
    this.curWave = null;
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 3, y: 0.2 }); },

  update(ctx, dt, t) {
    let w = null; for (const x of this.waves) if (x.t <= t) w = x;
    const gone = new Array(this.tiles.length).fill(false);
    // 이전 웨이브까지 영구히 사라진 칸
    if (w) for (const x of this.waves) { if (x === w) break; x.drop.forEach((d, i) => { if (d && !x.restore[i]) gone[i] = true; }); }
    this.tiles.forEach((tile, i) => {
      let symIdx = 3; let down = gone[i] ? 1 : 0;
      if (w && !gone[i]) {
        const a = t - w.t;
        if (a < SHUFFLE) symIdx = Math.floor(Math.random() * 3);           // 섞이는 중
        else symIdx = w.syms[i] >= 0 ? w.syms[i] : 3;
        if (w.drop[i]) {
          if (t >= w.tDrop && t < w.tRestore) down = Math.min(1, (t - w.tDrop) / 0.3);
          else if (t >= w.tRestore) down = w.restore[i] ? Math.max(0, 1 - (t - w.tRestore) / 0.6) : 1;
        }
      }
      if (tile.mats[2] !== this.topMats[symIdx]) { tile.mats[2] = this.topMats[symIdx]; tile.mesh.material = tile.mats.slice(); }
      tile.mesh.position.y = -0.25 - down * 10;
      tile.mesh.visible = down < 0.99;
      tile.mesh.userData.collider.enabled = down < 0.4;
    });
    if (w !== this.curWave) { this.curWave = w; if (w) ctx.sfx.beep(700, 0.8); }
    // 화면: 섞는 중엔 깜빡, 발표 후엔 안전 기호
    const showSafe = w && t - w.t >= SHUFFLE && t < w.tRestore;
    const scMap = showSafe ? this.topMats[w.safe].map : (w && t - w.t < SHUFFLE ? this.topMats[Math.floor(Math.random() * 3)].map : this.topMats[3].map);
    for (const sc of this.screens) if (sc.material.map !== scMap) { sc.material.map = scMap; sc.material.needsUpdate = true; }
    if (!w || t < 0) return;
    const a = t - w.t;
    if (a >= SHUFFLE && t < w.tDrop) {
      ctx.status(`안전: ${SYM[w.safe]}  — ${(w.tDrop - t).toFixed(1)}초`, SYM_COLOR[w.safe]);
      if (Math.floor((w.tDrop - t) * 4) !== this.lastTick) { this.lastTick = Math.floor((w.tDrop - t) * 4); ctx.sfx.tick(); }
    } else if (t >= w.tDrop && t < w.tRestore) {
      ctx.status(`${SYM[w.safe]} 만 남는다`, SYM_COLOR[w.safe]);
      if (!w.boomed) { w.boomed = true; ctx.sfx.thud(0.8); }
    }
  },
};
