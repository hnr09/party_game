// 아바타, 로컬 플레이어 이동/충돌, 카메라
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

export const PLAYER = {
  radius: 0.3, height: 1.75, crouchHeight: 1.05, crawlHeight: 0.55,
  walk: 5, sprint: 7.6, crouchSpeed: 2.4, crawlSpeed: 1.6, jump: 8, gravity: 24, fallGravity: 38,
};

// 입력: 키보드만으로 모두 가능(마우스 선택), 모바일 터치는 touch.js가 virt/joy를 채운다
export class Input {
  constructor(dom) {
    this.keys = new Set(); this.dx = 0; this.dy = 0; this.wheel = 0;
    this.pressed = new Set(); this.mouse = new Set(); this.clicked = new Set();
    this.virt = new Set(); this.joy = { x: 0, y: 0 }; this.zoomToggle = false;
    this.dom = dom;
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    dom.addEventListener('mousedown', (e) => {
      if (e.button === 0 && document.pointerLockElement !== dom && !matchMedia('(pointer: coarse)').matches) dom.requestPointerLock?.();
      this.mouse.add(e.button); this.clicked.add(e.button);
    });
    addEventListener('mouseup', (e) => this.mouse.delete(e.button));
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === dom) { this.dx += e.movementX; this.dy += e.movementY; }
    });
    addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
  }
  down(c) { return this.keys.has(c) || this.virt.has(c); }
  hit(c) { return this.pressed.has(c); }
  // 터치 버튼용
  press(c) { if (!this.down(c)) this.pressed.add(c); this.virt.add(c); }
  release(c) { this.virt.delete(c); }
  tap(c) { this.pressed.add(c); }
  // 이동 축 (-1..1): WASD + 가상 조이스틱
  axis() {
    let x = this.joy.x, y = this.joy.y;
    if (this.down('KeyW')) y += 1; if (this.down('KeyS')) y -= 1;
    if (this.down('KeyA')) x -= 1; if (this.down('KeyD')) x += 1;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y, len: Math.min(1, l) };
  }
  // 행동: 사격/작동 = 마우스 왼쪽 · Enter · E · 터치 버튼
  get fire() { return this.clicked.has(0) || this.hit('Enter') || this.hit('KeyE') || this.hit('Fire'); }
  get zoom() { return this.mouse.has(2) || this.down('KeyZ') || this.zoomToggle; }
  get action() { return this.down('KeyE') || this.down('Enter') || this.down('Space') || this.mouse.has(0) || this.down('Fire'); }
  get actionHit() { return this.hit('KeyE') || this.hit('Enter') || this.hit('Space') || this.clicked.has(0) || this.hit('Fire'); }
  get sprint() { return this.down('ShiftLeft') || this.down('ShiftRight') || this.down('Sprint'); }
  get crouch() { return this.down('KeyK') || this.down('ControlLeft'); }
  get jump() { return this.down('Space'); }
  // 밀치기: F · 좌클릭 · 터치 버튼
  get shove() { return this.hit('KeyJ') || this.clicked.has(0) || this.hit('Shove'); }
  endFrame() { this.pressed.clear(); this.clicked.clear(); this.dx = this.dy = this.wheel = 0; }
}

const tmpBox = new THREE.Box3();
const EPS = 0.002;
// 맞닿은 면은 겹침으로 치지 않는 엄격한 AABB 검사
export function overlap(a, b) {
  return a.min.x < b.max.x - EPS && a.max.x > b.min.x + EPS && a.min.y < b.max.y - EPS && a.max.y > b.min.y + EPS
    && a.min.z < b.max.z - EPS && a.max.z > b.min.z + EPS;
}

export class LocalPlayer {
  constructor() {
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.reset();
  }
  reset() {
    this.vel.set(0, 0, 0); this.onGround = false; this.crouch = false; this.legs = true;
    this.alive = true; this.finished = false; this.stamina = 1; this.ground = null; this.frozen = false;
    this.speedMul = 1; this.moving = 0; this.lastJump = 0; this.special = false;
    this.stun = 0; this.shoveCd = 0; this.pushedBy = null; this.pushedAt = -99; this.seated = false; this.hand = 0;
    this.sinceGround = 0; this.jumpBuffer = 0; this.air = false; this.jumpedAt = -1;
    this.prone = false; this.allowProne = false;
  }
  // 밀치기에 맞음: 수평 방향(dx,dz)으로 날아간다
  knock(dx, dz, power = 9) {
    if (!this.alive) return;
    const l = Math.hypot(dx, dz) || 1;
    this.vel.x = (dx / l) * power; this.vel.z = (dz / l) * power;
    this.vel.y = Math.max(this.vel.y, 4.2); this.onGround = false; this.sinceGround = 1;
    this.stun = 0.95; // 넘어졌다 일어나는 동안 조작 불가
  }
  get height() { return !this.legs || this.prone ? PLAYER.crawlHeight : this.crouch ? PLAYER.crouchHeight : PLAYER.height; }
  get head() { return new THREE.Vector3(this.pos.x, this.pos.y + this.height - 0.12, this.pos.z); }

  aabb(out = tmpBox, h = this.height) {
    const r = PLAYER.radius;
    out.min.set(this.pos.x - r, this.pos.y, this.pos.z - r);
    out.max.set(this.pos.x + r, this.pos.y + h, this.pos.z + r);
    return out;
  }

  overlaps(world, h) {
    const b = this.aabb(new THREE.Box3(), h);
    for (const c of world.colliders) if (c.enabled && overlap(c.box, b)) return c;
    return null;
  }

  update(dt, input, world, camYaw) {
    if (!this.alive) return;
    // 지면이 움직이면 함께 이동, 컨베이어면 밀린다
    if (this.onGround && this.ground) {
      if (this.ground.dynamic) this.pos.add(this.ground.delta);
      if (this.ground.conveyor) this.pos.addScaledVector(this.ground.conveyor, dt);
    }
    // 크러시 방지용 밀어내기 (움직이는 장애물이 밀 때)
    this.depenetrate(world);

    let fx = 0, fz = 0, len = 0;
    if (!this.frozen) { const a = input.axis(); fx = a.x; fz = a.y; len = a.len; }
    // 엎드리기 (X 토글, 허용된 종목만): 점프나 숙이기를 누르면 일어난다
    if (this.allowProne && !this.frozen && this.legs && (input.hit('KeyX') || input.hit('Prone'))) {
      if (!this.prone) this.prone = true;
      else if (!this.overlaps(world, PLAYER.crouchHeight)) this.prone = false;
    }
    if (this.prone && (!this.allowProne || input.hit('Space') || input.hit('KeyK') || input.hit('ControlLeft')) && !this.overlaps(world, PLAYER.crouchHeight)) { this.prone = false; this.jumpBuffer = -1; input.pressed.delete('Space'); }
    const wantCrouch = !this.frozen && input.crouch;
    if (wantCrouch) this.crouch = true;
    else if (this.crouch) {
      // 머리 위 공간이 있을 때만 일어선다
      if (!this.overlaps(world, PLAYER.height)) this.crouch = false;
    }
    const forward = new THREE.Vector3(Math.sin(camYaw), 0, Math.cos(camYaw));
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const wish = new THREE.Vector3();
    if (len > 0.05) wish.addScaledVector(forward, fz).addScaledVector(right, fx);
    const sprinting = input.sprint && len > 0.05 && this.legs && !this.crouch && !this.prone && this.stamina > 0.05;
    this.stamina = THREE.MathUtils.clamp(this.stamina + (sprinting ? -0.28 : 0.16) * dt, 0, 1);
    let speed = !this.legs || this.prone ? PLAYER.crawlSpeed : this.crouch ? PLAYER.crouchSpeed : sprinting ? PLAYER.sprint : PLAYER.walk;
    speed *= this.speedMul;
    // 밀려서 경직된 동안은 거의 조작이 안 된다
    this.stun = Math.max(0, this.stun - dt); this.shoveCd = Math.max(0, this.shoveCd - dt);
    const accel = this.stun > 0 ? (this.onGround ? 4 : 1.2) : this.onGround ? 14 : 7;
    const target = wish.multiplyScalar(speed);
    this.vel.x += (target.x - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (target.z - this.vel.z) * Math.min(1, accel * dt);
    this.moving = len > 0.05 ? Math.hypot(this.vel.x, this.vel.z) : Math.hypot(this.vel.x, this.vel.z) * 0.5;
    if (len > 0.05) {
      const target = Math.atan2(this.vel.x, this.vel.z);
      let dy = target - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.yaw += dy * Math.min(1, dt * 14);
    }

    // 점프: 입력 버퍼(착지 직전에 눌러도 됨) + 코요테 타임(발판 끝에서 살짝 늦게 눌러도 됨)
    if (input.hit('Space')) this.jumpBuffer = 0.14; else this.jumpBuffer -= dt;
    const canJump = (this.onGround || this.sinceGround < 0.1) && this.vel.y <= 0.5 && this.legs && !this.crouch && !this.prone && !this.frozen && this.stun <= 0;
    if (this.jumpBuffer > 0 && canJump) {
      this.vel.y = PLAYER.jump; this.onGround = false; this.jumpBuffer = 0; this.sinceGround = 1; this.jumpedAt = performance.now();
    }
    // 올라갈 때보다 떨어질 때 중력을 세게 → 붕 뜨지 않는 묵직한 점프. 버튼을 일찍 떼면 낮게 뛴다
    // 점프 높이는 하나로 통일 (누르는 길이와 무관)
    const g = this.vel.y > 0 ? PLAYER.gravity : PLAYER.fallGravity;
    this.vel.y -= g * dt;
    if (this.vel.y < -40) this.vel.y = -40;

    const steps = Math.ceil(Math.max(Math.abs(this.vel.x), Math.abs(this.vel.y), Math.abs(this.vel.z)) * dt / 0.12) || 1;
    const sdt = dt / steps;
    this.onGround = false;
    for (let i = 0; i < steps; i++) {
      this.moveAxis('x', this.vel.x * sdt, world);
      this.moveAxis('z', this.vel.z * sdt, world);
      this.moveAxis('y', this.vel.y * sdt, world);
    }
    if (this.onGround && this.ground?.onStep) this.ground.onStep(this);
    // 공중 상태: 계단/턱에서 깜빡이지 않도록 잠깐 떠 있는 건 무시
    this.sinceGround = this.onGround ? 0 : this.sinceGround + dt;
    this.air = this.sinceGround > 0.12;
  }

  moveAxis(axis, amt, world) {
    if (amt === 0) return;
    this.pos[axis] += amt;
    const b = this.aabb(new THREE.Box3());
    for (const c of world.colliders) {
      if (!c.enabled || !overlap(c.box, b)) continue;
      if (axis === 'y') {
        if (amt < 0) { this.pos.y = c.box.max.y; this.onGround = true; this.ground = c; }
        else this.pos.y = c.box.min.y - this.height - 0.001;
        this.vel.y = 0;
      } else {
        const stepH = c.box.max.y - this.pos.y;
        if (stepH > 0 && stepH <= 0.45 && this.vel.y <= 0.1) {
          const oy = this.pos.y; this.pos.y = c.box.max.y + 0.001;
          if (!this.overlaps(world)) { this.aabb(b); continue; }
          this.pos.y = oy;
        }
        const r = PLAYER.radius;
        this.pos[axis] = amt > 0 ? c.box.min[axis] - r - 0.001 : c.box.max[axis] + r + 0.001;
        this.vel[axis] = 0;
      }
      this.aabb(b);
    }
  }

  depenetrate(world) {
    const b = this.aabb(new THREE.Box3());
    for (const c of world.colliders) {
      if (!c.enabled || !c.dynamic || !overlap(c.box, b)) continue;
      const ox1 = c.box.max.x - b.min.x, ox2 = b.max.x - c.box.min.x;
      const oz1 = c.box.max.z - b.min.z, oz2 = b.max.z - c.box.min.z;
      const oy1 = c.box.max.y - b.min.y;
      const opts = [[ox1, 'x', 1], [ox2, 'x', -1], [oz1, 'z', 1], [oz2, 'z', -1], [oy1, 'y', 1]];
      opts.sort((p, q) => p[0] - q[0]);
      const [d, ax, s] = opts[0];
      this.pos[ax] += d * s + 0.001 * s;
      this.aabb(b);
    }
  }
}

// 자유 시점 카메라: 3인칭 궤도 / 1인칭 / 관전 자유비행 / 다른 플레이어 따라가기
export class CameraRig {
  constructor(camera) {
    this.cam = camera; this.yaw = Math.PI; this.pitch = -0.6; this.dist = 7.5; this.mode = 'third';
    this.freePos = new THREE.Vector3(0, 6, -6); this.followIdx = 0; this.zoom = false; this.forceFirst = false;
    this.ray = new THREE.Ray();
  }
  look(input, dt = 0.016, sens = 0.0022) {
    const k = this.zoom ? 0.22 * (this.zoomFov || 14) / 14 : 1;
    this.yaw -= input.dx * sens * k; this.pitch -= input.dy * sens * k;
    // 방향키(또는 Q/E)로 시점 회전 — 마우스 없이도 플레이 가능
    let kx = 0, ky = 0;
    if (input.down('ArrowLeft')) kx -= 1;
    if (input.down('ArrowRight')) kx += 1;
    if (input.down('ArrowUp')) ky -= 1;
    if (input.down('ArrowDown')) ky += 1;
    this.yaw -= kx * 2.4 * dt * k; this.pitch -= ky * 1.6 * dt * k;
    this.yaw -= input.lookX || 0; this.pitch -= input.lookY || 0; input.lookX = input.lookY = 0;
    // 기본 3인칭은 위에서 내려다보는 각도 범위로 제한, 1인칭/자유시점은 자유롭게
    const thirdView = this.mode !== 'free' && !this.forceFirst;
    this.pitch = thirdView ? THREE.MathUtils.clamp(this.pitch, -1.25, -0.2) : THREE.MathUtils.clamp(this.pitch, -1.5, 1.5);
  }
  dir() {
    return new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
  }
  update(dt, input, focus, world) {
    // 종목이 정한 고정 카메라 (앉아서 하는 종목 등)
    if (this.fixed && this.mode !== 'free') {
      const f = this.fixed;
      if (!this.fixedInit) { this.cam.position.copy(f.pos); this.fixedInit = true; }
      this.cam.position.lerp(f.pos, Math.min(1, dt * 4));
      this.cam.lookAt(f.look);
      if (Math.abs(this.cam.fov - (f.fov || 60)) > 0.1) { this.cam.fov = f.fov || 60; this.cam.updateProjectionMatrix(); }
      this.freePos.copy(this.cam.position);
      return;
    }
    this.fixedInit = false;
    // 탑다운/쿼터뷰: 높이·각도·방향이 고정된 채 캐릭터를 따라간다
    if (this.top && this.mode !== 'free' && !this.forceFirst) {
      const tp = this.top;
      this.yaw = tp.yaw; this.pitch = tp.pitch;
      const dd = this.dir();
      const c = tp.center ? new THREE.Vector3(...tp.center) : focus; // center가 있으면 맵 전체를 고정해서 보여준다
      this.cam.position.copy(c).addScaledVector(dd, -tp.dist);
      this.cam.lookAt(c);
      if (Math.abs(this.cam.fov - (tp.fov || 55)) > 0.1) { this.cam.fov = tp.fov || 55; this.cam.updateProjectionMatrix(); }
      this.freePos.copy(this.cam.position);
      return;
    }
    const fov = this.zoom ? (this.zoomFov || 14) : 70;
    if (Math.abs(this.cam.fov - fov) > 0.1) { this.cam.fov += (fov - this.cam.fov) * Math.min(1, dt * 14); this.cam.updateProjectionMatrix(); }
    const d = this.dir();
    if (this.mode === 'free') {
      const sp = this.locked ? 0 : (input.sprint ? 22 : 9) * dt;
      const ax = input.axis();
      const right = new THREE.Vector3().crossVectors(d, UP).normalize();
      this.freePos.addScaledVector(d, sp * ax.y).addScaledVector(right, sp * ax.x);
      if (input.jump) this.freePos.y += sp;
      if (input.crouch) this.freePos.y -= sp;
      this.cam.position.copy(this.freePos);
      this.cam.lookAt(this.freePos.clone().add(d));
      return;
    }
    const first = this.forceFirst;
    if (first) {
      this.cam.position.copy(focus);
    } else {
      // 벽에 카메라가 박히지 않도록 레이 검사
      this.ray.set(focus, d.clone().negate());
      let maxD = this.dist;
      const hit = new THREE.Vector3();
      for (const c of world.colliders) {
        if (!c.enabled || c.box.containsPoint(focus)) continue;
        if (this.ray.intersectBox(c.box, hit)) { const dd = hit.distanceTo(focus) - 0.25; if (dd < maxD) maxD = Math.max(0.3, dd); }
      }
      this.cam.position.copy(focus).addScaledVector(d, -maxD);
    }
    this.cam.lookAt(this.cam.position.clone().add(d));
    this.freePos.copy(this.cam.position);
  }
  get isFirst() { return this.mode !== 'free' && this.forceFirst; }
}
