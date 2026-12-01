// 종목들이 공유하는 맵 조립 도우미
import * as THREE from 'three';

export function spawnRow(i, n, { x = 0, y = 0.1, z = 0, spacing = 1.3, yaw = 0, axis = 'x' } = {}) {
  const off = (i - (n - 1) / 2) * spacing;
  return { pos: axis === 'x' ? [x + off, y, z] : [x, y, z + off], yaw };
}

export function spawnCircle(i, n, { x = 0, y = 0.1, z = 0, r = 3 } = {}) {
  const a = (i / Math.max(1, n)) * Math.PI * 2;
  return { pos: [x + Math.cos(a) * r, y, z + Math.sin(a) * r], yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) };
}

// 바닥, 벽, (선택) 천장으로 된 방
export function room(ctx, { x = 0, z = 0, w = 20, d = 20, h = 6, floor = 'concrete', wall = 'concrete', ceiling = true, floorTop = 0, noFloor = false } = {}) {
  const { world, mat } = ctx;
  if (!noFloor) world.floor(x, z, w, d, mat[floor], floorTop, 1);
  const t = 0.6;
  world.box(x, h / 2 + floorTop, z - d / 2 - t / 2, w + t * 2, h, t, mat[wall]);
  world.box(x, h / 2 + floorTop, z + d / 2 + t / 2, w + t * 2, h, t, mat[wall]);
  world.box(x - w / 2 - t / 2, h / 2 + floorTop, z, t, h, d, mat[wall]);
  world.box(x + w / 2 + t / 2, h / 2 + floorTop, z, t, h, d, mat[wall]);
  if (ceiling) world.box(x, h + floorTop + 0.3, z, w + t * 2, 0.6, d + t * 2, mat.dark, { cast: false });
}

export function sign(ctx, text, x, y, z, rotY = 0, { w = 4, h = 0.8, color = '#b8432f', bg = '#0b0a09' } = {}) {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = color; g.font = `bold ${Math.floor(c.height * 0.6)}px Courier New, monospace`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c.width / 2, c.height / 2 + 2);
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.5})`; g.fillRect(Math.random() * c.width, Math.random() * c.height, 3, 3); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  m.position.set(x, y, z); m.rotation.y = rotY;
  ctx.root.add(m);
  return m;
}

// 매달린 사슬, 파이프, 드럼통 같은 장식 (충돌 없음)
export function clutter(ctx, { x0, x1, z0, z1, y = 0, count = 10, ceiling = 8, chains = true }) {
  const { world, mat } = ctx;
  const r = Math.random;
  for (let i = 0; i < count; i++) {
    const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
    const kind = r();
    if (kind < 0.4 && chains) {
      const len = 1 + r() * 4;
      world.box(x, ceiling - len / 2, z, 0.05, len, 0.05, mat.rust, { collide: false });
      if (r() < 0.4) world.box(x, ceiling - len - 0.15, z, 0.25, 0.3, 0.05, mat.rust, { collide: false });
    } else if (kind < 0.7) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 10), mat.rust);
      b.position.set(x, y + 0.45, z); b.rotation.z = r() < 0.2 ? Math.PI / 2 : 0; b.castShadow = true;
      ctx.root.add(b);
    } else {
      world.box(x, y + 0.03, z, 0.4 + r(), 0.06, 0.4 + r(), mat.dark, { collide: false });
    }
  }
}

// 천장 파이프
export function pipes(ctx, { x0, x1, z, y = 7, n = 3 }) {
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15 + i * 0.05, 0.15 + i * 0.05, x1 - x0, 8), ctx.mat.rust);
    p.rotation.z = Math.PI / 2; p.position.set((x0 + x1) / 2, y - i * 0.45, z + i * 0.5);
    ctx.root.add(p);
  }
}

export function playerBox(ctx, shrink = 0) {
  const b = ctx.local.aabb(new THREE.Box3());
  if (shrink) b.expandByScalar(-shrink);
  return b;
}

export function localActive(ctx) {
  return ctx.t >= 0 && ctx.local.alive && !ctx.local.finished && !ctx.role;
}

// 경고 표시 바닥판
export function warnPlate(ctx, x, y, z, w, d, color = 0xff2a14) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.03, z);
  ctx.root.add(m);
  return m;
}

export function emissiveMat(color, intensity = 0) {
  return new THREE.MeshStandardMaterial({ color: 0x222222, emissive: color, emissiveIntensity: intensity, roughness: 0.7 });
}

export const lerp = THREE.MathUtils.lerp;
export const clamp = THREE.MathUtils.clamp;
