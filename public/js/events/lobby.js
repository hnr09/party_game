// 대기실: 낡은 수용소 집합실
import { room, sign, clutter, pipes, spawnCircle } from './common.js';

export default {
  build(ctx) {
    const { world, mat } = ctx;
    world.atmosphere({ fog: 0x060505, density: 0.05 });
    room(ctx, { w: 22, d: 22, h: 7, floor: 'tile', wall: 'concrete' });
    world.lamp(0, 5.5, 0, 0xffb46b, 40, 20, { flicker: 0.35, shadow: true });
    world.lamp(-7, 5.5, 7, 0xff5a3a, 12, 12, { flicker: 0.6 });
    world.lamp(7, 5.5, -7, 0xffd9a0, 10, 12, { flicker: 0.8 });
    sign(ctx, '대기 구역 — 호명 시 전진', 0, 4.6, 10.65, Math.PI, { w: 7, h: 0.9 });
    sign(ctx, '생존은 권리가 아니다', -10.65, 3.6, 0, Math.PI / 2, { w: 6, h: 0.7, color: '#8d7f63' });
    // 철제 침상과 상자
    for (let i = 0; i < 4; i++) {
      world.box(-8, 0.4, -8 + i * 2.6, 2, 0.15, 0.9, mat.rust);
      world.box(-8, 0.2, -8 + i * 2.6, 1.9, 0.4, 0.05, mat.dark);
    }
    world.box(7, 0.6, 6, 1.2, 1.2, 1.2, mat.rust);
    world.box(7.8, 0.5, 4.6, 1, 1, 1, mat.metal);
    world.box(7.2, 1.7, 6, 0.9, 1, 0.9, mat.rust);
    world.box(0, 0.5, -10, 6, 1, 1.4, mat.metal);
    pipes(ctx, { x0: -11, x1: 11, z: -9, y: 6.4 });
    clutter(ctx, { x0: -10, x1: 10, z0: -10, z1: 10, count: 16, ceiling: 7 });
  },
  spawn(ctx, i, n) { return spawnCircle(i, Math.max(n, 6), { r: 3 + Math.random() * 2 }); },
};
