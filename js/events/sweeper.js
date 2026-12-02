// 회전 쇄골기: 낮은 팔은 점프, 높은 팔은 웅크리기. 점점 빨라진다.
import * as THREE from 'three';
import { localActive } from './common.js';

const HALF = 9; const ARM = 13.5;
const LOW = { y0: 0.2, y1: 0.7 }; const HIGH = { y0: 1.2, y1: 1.55 };
const angLow = (t) => 0.95 * t + 0.02 * t * t;
const angHigh = (t) => -(0.75 * t + 0.017 * t * t) + 1.6;

function segDist(px, pz, a) {
  // 중심을 지나는 무한 막대(양쪽)까지의 수직 거리
  return Math.abs(-Math.sin(a) * px + Math.cos(a) * pz);
}

export default {
  killY: -10,
  build(ctx) {
    const { world, mat } = ctx;
    world.atmosphere({ fog: 0x080606, density: 0.035, ambient: 0x2e2420 });
    world.floor(0, 0, HALF * 2, HALF * 2, mat.metal, 0, 1, { uv: 0.3 });
    world.box(0, 0.9, 0, 1.6, 1.8, 1.6, mat.rust); // 중앙 축
    this.low = new THREE.Group(); this.high = new THREE.Group();
    this.low.position.y = (LOW.y0 + LOW.y1) / 2; this.high.position.y = (HIGH.y0 + HIGH.y1) / 2;
    const lowArm = new THREE.Mesh(new THREE.BoxGeometry(ARM * 2, LOW.y1 - LOW.y0, 0.5), mat.hazard);
    const highArm = new THREE.Mesh(new THREE.BoxGeometry(ARM * 2, HIGH.y1 - HIGH.y0, 0.4), mat.rust);
    lowArm.castShadow = highArm.castShadow = true;
    this.low.add(lowArm); this.high.add(highArm);
    // 톱날 장식
    for (let i = -6; i <= 6; i++) if (i) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.4, 4), mat.metal); s.position.set(i * 2, 0, 0.35); s.rotation.x = Math.PI / 2; highArm.add(s);
    }
    world.root.add(this.low, this.high);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.6), mat.dark); hub.position.y = 1.9; world.root.add(hub);
    world.lamp(0, 8, 0, 0xffb070, 40, 30, { flicker: 0.25, shadow: true });
    const pit = new THREE.PointLight(0x801010, 30, 30); pit.position.set(0, -10, 0); world.root.add(pit);
  },
  spawn(ctx, i) {
    // 두 팔(0, 1.6rad) 사이의 빈 구역에 골고루: 팔에서 최소 0.45rad 떨어진 각도
    const base = [0.8, 2.37][i % 2] + Math.PI * ((i >> 1) % 2) + ((i >> 2) ? 0.3 : -0.3);
    const r = 4.5 + (i % 3) * 0.8;
    return { pos: [Math.cos(base) * r, 0.1, Math.sin(base) * r], yaw: Math.atan2(-Math.cos(base), -Math.sin(base)) };
  },

  update(ctx, dt, t) {
    const tt = Math.max(0, t - 1.5); // 시작 1.5초 뒤부터 돈다
    const al = angLow(tt), ah = angHigh(tt);
    this.low.rotation.y = -al; this.high.rotation.y = -ah;
    if (!localActive(ctx)) return;
    const { local } = ctx; const p = local.pos;
    const bottom = p.y, top = p.y + local.height;
    // rotation.y = -a → 막대 방향 (cos a, sin a)
    if (segDist(p.x, p.z, al) < 0.55 && bottom < LOW.y1 && top > LOW.y0) this.hit(ctx, al);
    else if (segDist(p.x, p.z, ah) < 0.5 && bottom < HIGH.y1 && top > HIGH.y0) this.hit(ctx, ah);
  },
  hit(ctx) {
    ctx.sfx.crush();
    ctx.kill('쇄골기에 휩쓸림');
  },
};
