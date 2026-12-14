// 모바일 터치 조작: 왼쪽 가상 조이스틱 = 이동, 화면 드래그 = 시점, 오른쪽 버튼 = 행동
export const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

export function setupTouch(input, canvas) {
  if (!isTouch) return;
  document.body.classList.add('touch');
  const root = document.getElementById('touch');
  root.classList.remove('hidden');

  // 조이스틱
  const joy = document.getElementById('joy'); const knob = document.getElementById('joyKnob');
  let joyId = null; let cx = 0, cy = 0;
  const R = 58;
  joy.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const t = e.changedTouches[0]; joyId = t.identifier;
    const r = joy.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    moveJoy(t);
  }, { passive: false });
  function moveJoy(t) {
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    input.joy.x = dx / R; input.joy.y = -dy / R;
    // 끝까지 밀면 자동 질주
    if (l > R * 1.15) input.virt.add('Sprint'); else input.virt.delete('Sprint');
  }
  function endJoy() { joyId = null; input.joy.x = input.joy.y = 0; knob.style.transform = ''; input.virt.delete('Sprint'); }

  // 시점 드래그 (조이스틱/버튼 밖의 아무 곳)
  let lookId = null; let lx = 0, ly = 0;
  canvas.addEventListener('touchstart', (e) => {
    for (const t of e.changedTouches) if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
  }, { passive: true });

  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) moveJoy(t);
      else if (t.identifier === lookId) {
        const k = input.zoom ? 0.0012 : 0.0055;
        input.lookX = (input.lookX || 0) + (t.clientX - lx) * k;
        input.lookY = (input.lookY || 0) + (t.clientY - ly) * k;
        lx = t.clientX; ly = t.clientY;
      }
    }
  }, { passive: true });
  const end = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) endJoy();
      if (t.identifier === lookId) lookId = null;
    }
  };
  addEventListener('touchend', end); addEventListener('touchcancel', end);

  // 버튼: 누르는 동안 해당 키가 눌린 것처럼
  for (const b of root.querySelectorAll('button[data-k]')) {
    const k = b.dataset.k;
    b.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (k === 'Zoom') { input.zoomToggle = !input.zoomToggle; b.classList.toggle('on', input.zoomToggle); return; }
      input.press(k); b.classList.add('on');
    }, { passive: false });
    const up = (e) => { e.preventDefault(); if (k !== 'Zoom') { input.release(k); b.classList.remove('on'); } };
    b.addEventListener('touchend', up, { passive: false });
    b.addEventListener('touchcancel', up, { passive: false });
  }
}

// 종목/상태에 따라 필요한 버튼만 보이게
export function touchMode({ spectate = false, sniper = false, warden = false, action = false, prone = false } = {}) {
  if (!isTouch) return;
  const root = document.getElementById('touch');
  for (const b of root.querySelectorAll('#tbtns button')) {
    const k = b.dataset.k;
    const spec = b.classList.contains('spec');
    let show = spectate ? spec : !spec;
    if (!spectate && (k === 'Zoom' || k === 'Fire')) show = sniper || (action && k === 'Fire');
    if (!spectate && action && ['Space', 'KeyK', 'Sprint', 'Shove'].includes(k)) show = false;
    if (!spectate && k === 'Shove') show = !sniper && !warden;
    if (!spectate && sniper && ['Space', 'KeyK', 'Sprint'].includes(k)) show = k === 'KeyK';
    if (k === 'Prone') show = !spectate && !sniper && prone;
    b.classList.toggle('hidden', !show);
  }
  document.getElementById('joy').classList.toggle('hidden', (sniper || action) && !spectate);
  document.getElementById('tnums').classList.toggle('hidden', !warden || spectate);
}
