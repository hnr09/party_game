// 부유 잔해: 밟은 잔해는 잠시 흔들리다 무너진다. 시간이 지나면 무작위로도 떨어진다.
import * as THREE from 'three';

const N = 9; const STEP = 3.0; const SIZE = 2.6; const SHAKE = 0.85;

export default {
  view: 'top', topView: { dist: 33, pitch: -1.12, yaw: 0, center: [0, 0, 0.5] },
  killY: -10,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0a0807, density: 0.035, ambient: 0x33281f, ambientI: 0.55 });
    this.tiles = [];
    const half = ((N - 1) * STEP) / 2;
    for (let ix = 0; ix < N; ix++) for (let iz = 0; iz < N; iz++) {
      const x = ix * STEP - half + (rng() - 0.5) * 0.2, z = iz * STEP - half + (rng() - 0.5) * 0.2;
      const top = (rng() - 0.5) * 0.5;
      const m = world.box(x, top - 0.6, z, SIZE * (0.95 + rng() * 0.12), 1.2, SIZE * (0.95 + rng() * 0.12), rng() < 0.5 ? mat.concrete : mat.rust, { dynamic: true });
      m.rotation.y = (rng() - 0.5) * 0.2;
      // 끊어진 철근
      for (let k = 0; k < 2; k++) world.box((rng() - 0.5) * 2, -0.9, (rng() - 0.5) * 2, 0.05, 1.2, 0.05, mat.rust, { collide: false, parent: m });
      const tile = { m, base: m.position.clone(), fallAt: null, vy: 0, i: this.tiles.length };
      m.userData.collider.onStep = () => this.touch(ctx, tile);
      this.tiles.push(tile);
    }
    // 무작위 붕괴 일정
    this.schedule = [];
    for (let t = 5; t < ctx.tEnd; t += 1.4 - Math.min(1.0, t * 0.02)) this.schedule.push({ t, i: Math.floor(rng() * this.tiles.length) });
    world.lamp(0, 9, 0, 0xffb070, 50, 40, { flicker: 0.3, shadow: true });
    world.lamp(-10, 6, 10, 0xff4a2a, 15, 20, { flicker: 0.6 });
    // 아래 심연의 붉은 빛
    const pit = new THREE.PointLight(0xa0200a, 40, 40); pit.position.set(0, -15, 0); world.root.add(pit);
  },
  // 가운데에 가까운 잔해 위에 한 명씩 (틈으로 떨어지지 않게)
  spawn(ctx, i) {
    const sorted = [...this.tiles].sort((a, b) => a.base.length() - b.base.length());
    const tile = sorted[Math.min(i + 1, sorted.length - 1)];
    return { pos: [tile.base.x, tile.base.y + 0.62, tile.base.z], yaw: 0 };
  },

  touch(ctx, tile) {
    if (tile.fallAt !== null || tile.sent || ctx.t < 2) return; // 시작 2초는 밟아도 버틴다
    tile.sent = true;
    ctx.send({ k: 't', i: tile.i });
  },

  update(ctx, dt, t) {
    for (const s of this.schedule) if (!s.done && t >= s.t) {
      s.done = true; const tile = this.tiles[s.i];
      if (tile.fallAt === null) tile.fallAt = t + SHAKE;
    }
    for (const tile of this.tiles) {
      if (tile.fallAt === null) continue;
      const m = tile.m;
      if (t < tile.fallAt) {
        const k = 1 - (tile.fallAt - t) / SHAKE;
        m.position.x = tile.base.x + (Math.random() - 0.5) * 0.08 * k;
        m.position.z = tile.base.z + (Math.random() - 0.5) * 0.08 * k;
      } else if (m.position.y > -40) {
        if (!tile.cracked) { tile.cracked = true; ctx.sfx.thud(ctx.vol(m.position) * 0.6); ctx.fx.burst(m.position.clone(), { n: 10, color: 0x555048, size: 0.15 }); }
        tile.vy += 18 * dt; m.position.y -= tile.vy * dt;
        m.rotation.x += dt * 0.6;
      } else m.userData.collider.enabled = false;
    }
  },

  onNet(ctx, msg) {
    if (msg.d.k !== 't') return;
    const tile = this.tiles[msg.d.i];
    if (tile && tile.fallAt === null) { tile.fallAt = ctx.serverToT(msg.st) + SHAKE; ctx.sfx.creak(); }
  },
};
