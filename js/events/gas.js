// 가스 배출: 독가스가 차오른다. 탑을 타고 올라가라. 가스 속에서는 숨이 줄어든다.
import * as THREE from 'three';
import { room, spawnCircle, localActive } from './common.js';

const MAXG = 10.4; const BREATH = 3.5;
const level = (t) => (t < 6 ? 0 : Math.min(MAXG, ((t - 6) / 52) * MAXG));

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x070806, density: 0.03, ambient: 0x283024 });
    room(ctx, { w: 28, d: 28, h: 16, floor: 'concrete', wall: 'concrete', ceiling: true });
    // 나선형 계단 탑 4개. 가장 높은 탑만 끝까지 버틴다.
    const heights = [7, 9, 10, 11.4].sort(() => rng() - 0.5);
    const spots = [[-7.5, -7.5], [7.5, -7.5], [-7.5, 7.5], [7.5, 7.5]];
    const ring = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
    const C = 1.6;
    spots.forEach(([cx, cz], k) => {
      const H = heights[k];
      const rot = Math.floor(rng() * 8);
      for (let i = 0; i < 8; i++) {
        const [ox, oz] = ring[(i + rot) % 8];
        const top = ((i + 1) * H) / 9;
        world.box(cx + ox * C, top / 2, cz + oz * C, C, top, C, i % 2 ? mat.rust : mat.metal, { uv: 0.5 });
      }
      world.box(cx, H / 2, cz, C, H, C, mat.concrete);
      world.box(cx, H + 0.1, cz, 3.2, 0.2, 3.2, mat.grate);
      world.lamp(cx, H + 2.5, cz, 0xd0ffb0, 10, 10, { flicker: 0.4 });
    });
    // 바닥 잡동사니 상자
    for (let i = 0; i < 10; i++) world.box((rng() - 0.5) * 18, 0.6, (rng() - 0.5) * 18, 1.2, 1.2, 1.2, mat.rust);
    // 가스 볼륨
    this.gas = new THREE.Mesh(new THREE.BoxGeometry(28, 1, 28), new THREE.MeshBasicMaterial({ color: 0x56702a, transparent: true, opacity: 0.55, depthWrite: false }));
    this.gas.position.y = 0; this.gas.scale.y = 0.001; world.root.add(this.gas);
    this.surf = new THREE.Mesh(new THREE.PlaneGeometry(28, 28), new THREE.MeshBasicMaterial({ color: 0x9ab84a, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    this.surf.rotation.x = -Math.PI / 2; world.root.add(this.surf);
    for (const [x, z] of [[-13.5, 0], [13.5, 0], [0, -13.5], [0, 13.5]]) world.box(x, 0.5, z, 1, 1, 1, mat.hazard, { collide: false });
    this.breath = 1; this.hiss = 0;
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 3 }); },

  update(ctx, dt, t) {
    const L = level(t);
    this.gas.scale.y = Math.max(0.001, L); this.gas.position.y = L / 2;
    this.surf.position.y = L + 0.01; this.surf.visible = L > 0.02;
    this.hiss -= dt; if (t > 6 && t < 58 && this.hiss <= 0) { this.hiss = 2.5; ctx.sfx.hiss(0.4); }
    const camIn = ctx.cam.cam.position.y < L;
    ctx.world.scene.fog.color.setHex(camIn ? 0x2c3a14 : 0x070806);
    ctx.world.scene.fog.density = camIn ? 0.25 : 0.03;
    if (!localActive(ctx)) return;
    const head = ctx.local.pos.y + ctx.local.height - 0.15;
    if (head < L) this.breath -= dt / BREATH; else this.breath = Math.min(1, this.breath + dt * 0.5);
    ctx.meter('호흡', this.breath, this.breath < 0.35 ? '#b3392f' : '#6aa05a');
    if (this.breath <= 0) ctx.kill('질식');
  },
};
