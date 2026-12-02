// 조립 라인: 표시된 부품 기호와 같은 발판에 서 있어라. 나머지 바닥 전체에 전류가 흐른다.
import * as THREE from 'three';
import { spawnCircle, localActive, playerBox } from './common.js';

const SYMBOLS = ['톱니', '해골', '볼트', '눈', '삼각', '십자', '원', '사각'];
const R = 8.5; const PAD = 2.2; const REST = 1.1, ZAP = 0.7;

function drawSymbol(i, color = '#d8cfc2', bg = '#151311') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 9; g.lineCap = 'round';
  const cx = 64, cy = 64;
  g.beginPath();
  switch (i) {
    case 0: for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; g.moveTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30); g.lineTo(cx + Math.cos(a) * 46, cy + Math.sin(a) * 46); }
      g.stroke(); g.beginPath(); g.arc(cx, cy, 28, 0, Math.PI * 2); g.stroke(); break;
    case 1: g.arc(cx, cy - 8, 32, 0, Math.PI * 2); g.fill(); g.fillRect(cx - 20, cy + 14, 40, 26);
      g.fillStyle = bg; g.beginPath(); g.arc(cx - 13, cy - 8, 9, 0, 7); g.arc(cx + 13, cy - 8, 9, 0, 7); g.fill(); break;
    case 2: g.moveTo(cx + 10, 14); g.lineTo(cx - 22, cy + 6); g.lineTo(cx + 2, cy + 6); g.lineTo(cx - 10, 114); g.lineTo(cx + 24, cy - 8); g.lineTo(cx, cy - 8); g.closePath(); g.fill(); break;
    case 3: g.ellipse(cx, cy, 48, 26, 0, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(cx, cy, 13, 0, 7); g.fill(); break;
    case 4: g.moveTo(cx, 18); g.lineTo(112, 106); g.lineTo(16, 106); g.closePath(); g.stroke(); break;
    case 5: g.moveTo(28, 28); g.lineTo(100, 100); g.moveTo(100, 28); g.lineTo(28, 100); g.stroke(); break;
    case 6: g.arc(cx, cy, 40, 0, Math.PI * 2); g.stroke(); break;
    case 7: g.strokeRect(26, 26, 76, 76); break;
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x070708, density: 0.035, ambient: 0x25252c });
    this.floorMat = mat.metal.clone(); this.floorMat.emissive = new THREE.Color(0x4aa0ff); this.floorMat.emissiveIntensity = 0;
    world.floor(0, 0, 26, 26, this.floorMat, 0, 1, { uv: 0.3 });
    for (const [x, z, w, d] of [[0, -13.3, 27, 0.6], [0, 13.3, 27, 0.6], [-13.3, 0, 0.6, 27], [13.3, 0, 0.6, 27]]) world.box(x, 3, z, w, 6, d, mat.concrete);
    this.texs = SYMBOLS.map((_, i) => drawSymbol(i));
    this.pads = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pm = new THREE.MeshStandardMaterial({ map: this.texs[i], roughness: 0.8, emissive: 0xffffff, emissiveMap: this.texs[i], emissiveIntensity: 0.25 });
      const side = mat.rust;
      const m = world.box(Math.cos(a) * R, 0.1, Math.sin(a) * R, PAD, 0.2, PAD, [side, side, pm, side, side, side], { uv: 0 });
      m.rotation.y = 0;
      this.pads.push({ m, pm, sym: i });
    }
    // 중앙 표시기
    world.box(0, 1.5, 0, 1.2, 3, 1.2, mat.rust);
    this.screenMat = new THREE.MeshBasicMaterial({ map: this.texs[0] });
    this.screens = [];
    for (let k = 0; k < 4; k++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), this.screenMat);
      const a = (k / 4) * Math.PI * 2; s.position.set(Math.sin(a) * 0.95, 3.9, Math.cos(a) * 0.95); s.rotation.y = a;
      world.root.add(s); this.screens.push(s);
    }
    world.box(0, 3.9, 0, 1.8, 1.8, 1.8, mat.dark, { collide: false });
    this.blank = drawSymbol(-1);
    world.lamp(0, 7, 0, 0xffd0a0, 40, 30, { flicker: 0.3, shadow: true });
    // 라운드 일정
    this.rounds = [];
    let t = 2; let k = 0;
    while (t < ctx.tEnd) {
      const win = Math.max(1.6, 4.2 - k * 0.35);
      const perm = [...Array(8).keys()].sort(() => rng() - 0.5);
      this.rounds.push({ t, win, sym: Math.floor(rng() * 8), perm: k % 2 === 1 ? perm : null });
      t += win + ZAP + REST; k++;
    }
    this.perm = [...Array(8).keys()];
    this.curRound = null;
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 3.5 }); },

  update(ctx, dt, t) {
    let r = null; for (const x of this.rounds) if (x.t <= t) r = x;
    if (r !== this.curRound) {
      this.curRound = r;
      if (r && r.perm) { this.perm = r.perm; this.pads.forEach((p, i) => { p.sym = this.perm[i]; p.pm.map = this.texs[p.sym]; p.pm.emissiveMap = this.texs[p.sym]; p.pm.needsUpdate = true; }); ctx.feed('발판 배치가 바뀌었다', '#c9a13b'); }
      if (r) ctx.sfx.beep(600, 1);
    }
    if (!r) { this.screenMat.map = this.blank; return; }
    const a = t - r.t;
    const left = r.win - a;
    this.screenMat.map = a < r.win + ZAP ? this.texs[r.sym] : this.blank;
    const zapping = a >= r.win && a < r.win + ZAP;
    this.floorMat.emissiveIntensity = zapping ? 0.6 + Math.random() : 0;
    this.pads.forEach((p) => { p.pm.emissiveIntensity = zapping && p.sym !== r.sym ? 1.5 : p.sym === r.sym && a < r.win + ZAP ? 0.5 : 0.2; p.pm.emissive.setHex(zapping && p.sym !== r.sym ? 0x4aa0ff : 0xffffff); });
    if (left > 0 && left < 3 && Math.floor(left * 4) !== this.lastTick) { this.lastTick = Math.floor(left * 4); ctx.sfx.tick(); }
    if (zapping && !r.z) { r.z = true; ctx.sfx.zap(); }
    if (!localActive(ctx)) return;
    if (left > 0) ctx.meter(`${SYMBOLS[r.sym]} — ${left.toFixed(1)}초`, left / r.win, '#c9a13b');
    if (zapping && !r.checked) {
      r.checked = true;
      const pb = playerBox(ctx);
      const pad = this.pads.find((p) => p.sym === r.sym);
      const b = pad.m.userData.collider.box;
      const onPad = pb.max.x > b.min.x && pb.min.x < b.max.x && pb.max.z > b.min.z && pb.min.z < b.max.z && ctx.local.pos.y < 1.2;
      if (!onPad) { ctx.fx.sparks(ctx.local.pos.clone().setY(0.5)); ctx.kill('감전'); }
    }
  },
};
