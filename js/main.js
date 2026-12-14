import * as THREE from 'three';
import { EVENTS, EVENT_BY_ID, mulberry32, DIFF_BY_ID } from '../shared/events.js';
import { openConnection } from './net.js';
import { World } from './world.js';
import { Input, LocalPlayer, CameraRig } from './player.js';
import { Avatar, loadAvatarAssets, HATS, EMOTES } from './avatar.js';
import { PLAYER_COLORS } from '../shared/events.js';
import { Gore, goreOf, setGoreQuality } from './gore.js';
import { initAudio, sfx, drone, vol } from './audio.js';
import { FX } from './fx.js';
import { MODULES } from './events/index.js';
import lobbyMap from './events/lobby.js';
import { setupTouch, touchMode, isTouch } from './touch.js';

const $ = (s) => document.querySelector(s);
const world = new World($('#game'));
const input = new Input(world.renderer.domElement);
const rig = new CameraRig(world.camera);
const local = new LocalPlayer();
const fx = new FX(world);
// 내 캐릭터 표시: 발밑 고리 + 머리 위 화살표 (내 화면에만)
const meMark = new THREE.Group();
const meRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
meRing.rotation.x = -Math.PI / 2; meRing.position.y = 0.04; meRing.renderOrder = 5;
const meArrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }));
meArrow.rotation.x = Math.PI; meArrow.renderOrder = 11;
meMark.add(meRing, meArrow);
world.scene.add(meMark);
const gore = new Gore(world);
// 기존 fx.blood 호출은 핏방울 분사로 대체
fx.blood = (pos) => gore.spray(pos.clone().add(new THREE.Vector3(0, 1.1, 0)), new THREE.Vector3(Math.random() - 0.5, 0.5, Math.random() - 0.5), { n: 20, speed: 4 });
loadAvatarAssets().catch((e) => console.error('model load failed', e));
setupTouch(input, world.renderer.domElement);

/* ---------------- 그래픽 설정 (렉 감소 / 배터리 절약) ---------------- */
const GFX = (() => {
  let saved = null; try { saved = JSON.parse(localStorage.getItem('pg_gfx') || 'null'); } catch { /* */ }
  const g = saved || { q: isTouch ? 'mid' : 'high' };
  // fps: 0 = 제한 없음. 예전 '배터리 절약(30)' 설정은 45로 옮긴다
  if (g.fps == null) g.fps = g.battery ? 45 : 0;
  delete g.battery;
  return g;
})();
function applyGfx(full = true) {
  const r = world.renderer;
  r.setPixelRatio(GFX.q === 'high' ? Math.min(devicePixelRatio, 1.75) : GFX.q === 'mid' ? Math.min(devicePixelRatio, 1) : 0.7);
  r.setSize(innerWidth, innerHeight);
  const shadows = GFX.q !== 'low';
  if (r.shadowMap.enabled !== shadows || full) {
    r.shadowMap.enabled = shadows;
    r.shadowMap.type = GFX.q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    world.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
  }
  document.body.classList.toggle('lowfx', GFX.q !== 'high');
  setGoreQuality(GFX.q);
  try { localStorage.setItem('pg_gfx', JSON.stringify(GFX)); } catch { /* */ }
}
// 맵을 새로 만들 때 조명 그림자 정리
function tuneLights() {
  world.root.traverse((o) => {
    if (!o.isLight || !o.castShadow) return;
    if (GFX.q === 'low') o.castShadow = false;
    else if (GFX.q === 'mid') o.shadow.mapSize.set(512, 512);
  });
}
applyGfx();

const S = {
  ws: null, myId: null, room: null, host: null, players: [], remotes: new Map(),
  clockOffset: 0, round: null, ev: null, ctx: null, phase: 'join', localAvatar: null, sendTimer: 0,
  spectate: false, followIdx: 0, myColor: '#999', myName: '',
};
window.__S = S; // 디버그용
S.sendRaw = (m) => send(m);

/* ---------------- 네트워크 ---------------- */
async function connect(name, room) {
  const btn = $('#joinBtn'); btn.disabled = true;
  const status = (t) => { btn.textContent = t; };
  try {
    S.net = await openConnection({
      name, room, onMessage,
      onClose: (why, retrying) => center(why, retrying ? 5 : 999),
      onStatus: (t) => { status(t); if (t === '재연결됨') center('재연결됨', 2); },
    });
    const ping = () => S.net.send({ t: 'ping', c: performance.now() });
    ping(); setInterval(ping, 3000);
  } catch (e) {
    alert(`${e.message}\n네트워크(방화벽/회사망)에 따라 P2P 접속이 막힐 수 있습니다.`);
    btn.disabled = false; btn.textContent = '입장';
  }
}
function send(msg) { S.net?.send(msg); }
const serverNow = () => Date.now() + S.clockOffset;

let bestRtt = Infinity;
function onMessage(m) {
  switch (m.t) {
    case 'pong': {
      const rtt = performance.now() - m.c;
      if (rtt < bestRtt * 1.5) { bestRtt = Math.min(bestRtt, rtt); S.clockOffset = m.s + rtt / 2 - Date.now(); }
      break;
    }
    case 'welcome':
      S.myId = m.id; S.room = m.room; S.clockOffset = m.serverTime - Date.now();
      $('#join').classList.add('hidden'); $('#lobby').classList.remove('hidden');
      $('#roomCode').textContent = m.room;
      sendLook();
      history.replaceState(null, '', `?room=${m.room}`);
      enterLobby();
      // ?auto=1&event=<id> : 자동 입장 후 해당 종목 바로 시작 (연습/테스트용)
      if (params.get('event')) setTimeout(() => send({ t: 'start', rounds: 1, events: [params.get('event')], diff: params.get('diff') || 'normal' }), 300);
      break;
    case 'error': alert(m.msg); break;
    case 'lobby': onLobby(m); break;
    case 's': {
      const r = S.remotes.get(m.id); if (!r) break;
      r.target.set(m.p[0], m.p[1], m.p[2]); r.yaw = m.y; r.flags = m.a;
      if (!r.seen) { r.pos.copy(r.target); r.seen = true; }
      break;
    }
    case 'ev': S.ev?.onNet?.(S.ctx, m); break;
    case 'round': startRound(m); break;
    case 'dead': {
      const name = nameOf(m.id);
      const k = m.killer ? (m.killer === 'BOT' ? ' ← 자동 사수' : ` ← ${nameOf(m.killer)}`) : '';
      feed(`☠ ${name} — ${m.cause}${k}`, '#b3392f');
      const r = S.remotes.get(m.id);
      if (r && r.alive) {
        r.alive = false;
        const kind = m.g || goreOf(m.cause);
        r.avatar.group.position.copy(r.pos);
        r.avatar.die(kind);
        gore.death(r.avatar, kind, m.dir ? new THREE.Vector3(...m.dir) : null);
        S.ev?.onDeath?.(S.ctx, m.id, r.pos.clone());
        ctxSfxDeath(r.pos, kind);
      }
      break;
    }
    case 'push': onPush(m); break;
    case 'finish': (m.id === S.myId ? S.localAvatar : S.remotes.get(m.id)?.avatar)?.playEmote('wave'); feed(`✓ ${nameOf(m.id)} 생존`, '#8fb27b'); break;
    case 'roundEnd': endRound(m); break;
    case 'turnEnd': showTurnEnd(m); break;
    case 'emote': {
      if (m.id === S.myId) break; // 내 것은 이미 재생함
      if (m.id !== S.myId && S.remotes.get(m.id) && !S.remotes.get(m.id).alive && S.phase === 'play') break;
      const av = m.id === S.myId ? S.localAvatar : S.remotes.get(m.id)?.avatar;
      av?.playEmote(m.e);
      break;
    }
    case 'final': showFinal(m.ranking); break;
    case 'leave': { const r = S.remotes.get(m.id); if (r) { world.scene.remove(r.avatar.group); S.remotes.delete(m.id); } break; }
    case 'chat': feed(`${m.name}: ${m.text}`); break;
  }
}

// 밀치기 수신: 민 사람은 밀기 동작, 맞은 사람은 날아간다
function onPush(m) {
  S.ev?.onPush?.(S.ctx, m);
  const mine = m.id === S.myId;
  const pusher = mine ? S.localAvatar : S.remotes.get(m.id)?.avatar;
  if (!mine) pusher?.shove(); // 내 밀치기는 누른 순간 이미 재생했다
  const pPos = mine ? local.pos : S.remotes.get(m.id)?.pos;
  const v = pPos ? vol(world.camera.position.distanceTo(pPos)) : 0.3;
  if (!m.to) { if (!mine) sfx.swish(v); return; }
  if (!mine) sfx.swish(v * 0.6);
  setTimeout(() => sfx.shoveHit(v), mine ? 0 : 70);
  if (m.to === S.myId) {
    if (!local.alive || local.finished) return;
    local.knock(m.d[0], m.d[1]);
    local.pushedBy = m.id; local.pushedAt = performance.now();
    S.localAvatar?.knockdown();
  } else if (!mine) S.remotes.get(m.to)?.avatar.knockdown(); // 내가 민 사람은 이미 예측해서 넘어뜨렸다
}

// 바로 앞의 생존자를 찾아 민다
function tryShove() {
  if (local.shoveCd > 0) return;
  local.shoveCd = 1.0;
  // 몸이 향한 방향과 카메라가 보는 방향, 둘 중 하나의 앞쪽(좌우 약 70°)이면 밀린다
  const fwd = new THREE.Vector3(Math.sin(local.yaw), 0, Math.cos(local.yaw));
  const camF = new THREE.Vector3(Math.sin(rig.yaw), 0, Math.cos(rig.yaw));
  let best = null, bestD = 2.1;
  for (const r of S.ctx.aliveRemotes()) {
    const d = r.pos.clone().sub(local.pos); d.y = 0;
    const dist = d.length();
    if (dist > bestD || Math.abs(r.pos.y - local.pos.y) > 1.3) continue;
    const n = d.clone().normalize();
    if (dist > 0.6 && Math.max(fwd.dot(n), camF.dot(n)) < 0.35) continue;
    best = r; bestD = dist;
  }
  const dir = best ? best.pos.clone().sub(local.pos).setY(0).normalize() : fwd;
  // 누른 즉시 내 화면에 동작·소리 (서버 왕복을 기다리지 않음), 상대 쪽으로 몸을 돌린다
  if (best) {
    local.yaw = Math.atan2(dir.x, dir.z);
    // 예측: 서버 왕복을 기다리지 않고 내 화면에서 바로 넘어지고 밀려나게 보여준다
    best.avatar.knockdown();
    best.pushPred = { dir: dir.clone(), t: 0, start: best.pos.clone() };
    sfx.shoveHit(0.8);
  }
  S.localAvatar?.shove(); sfx.swish(0.7);
  send({ t: 'push', to: best ? best.id : null, d: [+dir.x.toFixed(2), +dir.z.toFixed(2)] });
}

function ctxSfxDeath(pos, kind) {
  const v = vol(world.camera.position.distanceTo(pos));
  if (kind === 'crush' || kind === 'cut') sfx.crush(v); else sfx.thud(v);
}

function nameOf(id) { return S.players.find((p) => p.id === id)?.name || (id === 'BOT' ? '자동 사수' : '?'); }

function onLobby(m) {
  S.lastLobby = m;
  // 내 꾸미기는 내 저장값이 기준 (서버 반영이 늦거나 구버전 서버여도 바로 보이게)
  m.players = m.players.map((p) => (p.id === S.myId ? { ...p, hat: LOOK.hat || p.hat || 'none', color: lookColor(m.players) || p.color } : p));
  S.players = m.players; S.host = m.host;
  const me = m.players.find((p) => p.id === S.myId);
  if (me) S.myColor = me.color;
  const HAT_ICO = { none: '', tophat: '🎩', hardhat: '⛑', cone: '🚧', bucket: '🪣', gasmask: '😷', crown: '👑', antenna: '📡', paperbag: '🛍', halo: '😇' };
  $('#pcount').textContent = `${m.players.length} / 8`;
  $('#plist').innerHTML = m.players.map((p) =>
    `<li class="${p.id === S.myId ? 'me' : ''} ${p.dc ? 'dc' : ''}" style="--pc:${p.color}"><span class="sw" style="background:${p.color};color:${p.color}"></span><span class="hat-ico">${HAT_ICO[p.hat] || ''}</span>${esc(p.name)}
      ${p.id === m.host ? '<span class="tag">방장</span>' : ''}${p.id === S.myId ? '<span class="tag">나</span>' : ''}${p.dc ? '<span class="tag">끊김</span>' : ''}<span class="sc">${p.score}점</span></li>`).join('');
  renderPickers();
  const isHost = m.host === S.myId;
  $('#hostCtl').classList.toggle('hidden', !isHost || m.state !== 'lobby');
  $('#waitHost').classList.toggle('hidden', isHost || m.state !== 'lobby');
  if (m.diff && !isHost) $('#waitHost').textContent = `방장이 시작하기를 기다리는 중… (난이도: ${DIFF_BY_ID[m.diff]?.name || '보통'})`;
  // 원격 아바타 동기화
  for (const p of m.players) {
    if (p.id === S.myId || S.remotes.has(p.id)) continue;
    const av = new Avatar(p.color, p.name);
    world.scene.add(av.group);
    av.setHat(p.hat);
    av.onClap = () => sfx.click();
    S.remotes.set(p.id, { id: p.id, name: p.name, avatar: av, pos: new THREE.Vector3(0, -50, 0), target: new THREE.Vector3(0, -50, 0),
      yaw: 0, flags: 0, alive: true, seen: false, speed: 0 });
  }
  if (!S.localAvatar && me) { S.localAvatar = new Avatar(me.color, me.name); world.scene.add(S.localAvatar.group); S.localAvatar.tag.visible = false; S.localAvatar.isLocal = true; S.localAvatar.onClap = () => sfx.click(); }
  // 꾸미기 변경 반영
  for (const p of m.players) {
    const av = p.id === S.myId ? S.localAvatar : S.remotes.get(p.id)?.avatar;
    if (!av) continue;
    if (av.hatId !== (p.hat || 'none')) av.setHat(p.hat || 'none');
    av.setColor(p.color);
  }
}

// 꾸미기: 저장값
const LOOK = (() => { try { return JSON.parse(localStorage.getItem('pg_look') || '{}'); } catch { return {}; } })();
function saveLook() { try { localStorage.setItem('pg_look', JSON.stringify(LOOK)); } catch { /* */ } }
function lookColor(players) {
  if (!LOOK.color) return null;
  return players.some((p) => p.id !== S.myId && p.color === LOOK.color) ? null : LOOK.color;
}
function applyLookNow() { if (S.lastLobby) onLobby({ ...S.lastLobby }); }
function sendLook() { send({ t: 'skin', hat: LOOK.hat || 'none', color: LOOK.color }); }
function renderPickers() {
  const me = S.players.find((p) => p.id === S.myId); if (!me) return;
  const taken = new Set(S.players.filter((p) => p.id !== S.myId).map((p) => p.color));
  $('#colorPick').innerHTML = PLAYER_COLORS.map((c) => `<button data-c="${c}" style="--c:${c}" class="${c === me.color ? 'sel' : ''} ${taken.has(c) ? 'taken' : ''}" aria-label="색"></button>`).join('');
  const ICO = { none: '🚫', tophat: '🎩', hardhat: '⛑', cone: '🚧', bucket: '🪣', gasmask: '😷', crown: '👑', antenna: '📡', paperbag: '🛍', halo: '😇' };
  $('#hatPick').innerHTML = HATS.map((h) => `<button data-h="${h.id}" class="${(me.hat || 'none') === h.id ? 'sel' : ''}"><i>${ICO[h.id]}</i>${h.name}</button>`).join('');
}
const EMO_ICO = { dance: '💃', chicken: '🐔', salsa: '🕺', lambada: '🍑', break: '🤸', laugh: '🤣', clap: '👏', flex: '💪', beckon: '🫴', bow: '🙇' };
$('#emotePick').innerHTML = EMOTES.map((e, i) => `<button data-e="${e.id}"><i>${EMO_ICO[e.id]}</i><span>${(i + 1) % 10}</span> ${e.name}</button>`).join('');
$('#colorPick').addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (!b || b.classList.contains('taken')) return; LOOK.color = b.dataset.c; saveLook(); sendLook(); applyLookNow(); });
$('#hatPick').addEventListener('click', (e) => { const b = e.target.closest('button[data-h]'); if (!b) return; LOOK.hat = b.dataset.h; saveLook(); sendLook(); applyLookNow(); });
$('#emotePick').addEventListener('click', (e) => { const b = e.target.closest('button[data-e]'); if (b) doEmote(b.dataset.e); });
// 숫자키를 조작으로 쓰는 때(통제자, 조각 시험 진행 중)만 감정 표현을 막는다
function numKeysBusy() {
  if (S.phase !== 'play' && S.phase !== 'intro') return false;
  if (local.finished) return false;
  return S.ctx?.role === 'warden' || !!S.ev?.useNums;
}
function doEmote(id) {
  if (numKeysBusy()) return;
  // 죽은 사람은 감정 표현을 못 한다 (시체가 움직이면 산 사람과 헷갈린다)
  if ((S.phase === 'play' || S.phase === 'intro') && !local.alive) return;
  // 내 화면에는 바로 재생 (서버 응답을 기다리지 않음), 다른 사람에게는 서버로 알림
  S.localAvatar?.playEmote(id);
  send({ t: 'emote', e: id });
}
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

/* ---------------- 라운드 ---------------- */
function makeCtx(m, module) {
  const order = m.order || [];
  const myRole = Object.entries(m.roles || {}).find(([, id]) => id === S.myId)?.[0] || null;
  const ctx = {
    THREE, world, root: world.root, mat: world.mat, fx, sfx, input, cam: rig, local,
    rng: mulberry32(m.seed), seed: m.seed, roles: m.roles || {}, role: myRole,
    myId: S.myId, isHost: S.host === S.myId, others: S.remotes, order,
    index: Math.max(0, order.indexOf(S.myId)), count: Math.max(1, order.length),
    duration: m.duration, t: -99, startAt: m.startAt, state: {},
    // 난이도 배율 k: 종목 코드는 '함정 시간'(실제 시간 × k)으로 돈다
    k: DIFF_BY_ID[m.diff]?.k || 1, diffName: DIFF_BY_ID[m.diff]?.name || '보통',
    tEnd: m.duration * (DIFF_BY_ID[m.diff]?.k || 1) + 6,
    serverToT: (st) => ((st - m.startAt) / 1000) * (DIFF_BY_ID[m.diff]?.k || 1),
    send: (d) => send({ t: 'ev', d }),
    kill: (cause, killer, opts) => killLocal(cause, killer, opts),
    finish: () => finishLocal(),
    endEarly: () => send({ t: 'endEarly' }), // 종목이 일찍 끝남을 알림 (earlyEnd 종목만)
    center, feed, meter,
    status: (text, color = '#c9c1b4') => { const el = $('#evStatus'); el.classList.remove('hidden'); el.textContent = text; el.style.color = color; statusTouched = true; },
    vol: (p) => vol(world.camera.position.distanceTo(p)),
    avatars: () => [{ id: S.myId, avatar: S.localAvatar, isLocal: true }, ...[...S.remotes.values()].map((r) => ({ id: r.id, avatar: r.avatar, isLocal: false }))].filter((x) => x.avatar),
    makeAvatar: (color, name) => new Avatar(color, name),
    // 살아 있는 모든 참가자의 위치 (나 포함, 특수역할 제외)
    livePlayers: () => {
      const out = ctx.aliveRemotes().map((r) => ({ id: r.id, pos: r.pos }));
      if (local.alive && !local.finished && !ctx.role) out.push({ id: S.myId, pos: local.pos });
      return out;
    },
    aliveRemotes: () => [...S.remotes.values()].filter((r) => r.alive && !(r.flags & 8) && !(r.flags & 16)),
  };
  return ctx;
}

function enterLobby() {
  S.phase = 'lobby';
  S.round = null;
  loadMap(lobbyMap, { seed: 7, roles: {}, order: [S.myId], duration: 9999, startAt: serverNow() - 1000 });
  local.frozen = false;
  drone(true);
}

function loadMap(module, m) {
  world.clear(); fx.clear(); gore.clear();
  S.localAvatar?.revive();
  for (const r of S.remotes.values()) { r.avatar.revive(); r.legsGone = false; }
  S.legsGone = false;
  S.ev = module;
  S.ctx = makeCtx(m, module);
  module.build(S.ctx);
  tuneLights();
  // 위에서 내려다보는 종목은 카메라가 멀어서 안개를 옅게
  if (module.view === 'top' && world.scene.fog) world.scene.fog.density *= 0.3;
  local.reset();
  local.special = !!S.ctx.role;
  local.allowProne = !!module.allowProne;
  const sp = module.spawn(S.ctx, S.ctx.index, S.ctx.count);
  local.pos.set(...sp.pos); local.yaw = sp.yaw ?? 0;
  rig.yaw = sp.yaw ?? 0; rig.pitch = -0.6; rig.mode = 'third'; rig.forceFirst = false; rig.zoom = false; rig.zoomFov = null; rig.fixed = null; rig.fixedInit = false;
  S.spectate = false;
  for (const r of S.remotes.values()) { r.alive = true; r.seen = false; }
}

function startRound(m) {
  const meta = EVENT_BY_ID[m.eventId];
  S.phase = 'intro'; S.round = m;
  loadMap(MODULES[m.eventId], m);
  local.frozen = true;
  if (m.spectate) { local.alive = false; S.spectate = true; rig.mode = 'free'; }
  $('#lobby').classList.add('hidden'); $('#result').classList.add('hidden');
  const intro = $('#intro');
  showRoulette(meta, m.startAt);
  intro.querySelector('.round-no').textContent = `제 ${m.idx + 1} 처형 / ${m.total} · 난이도 ${S.ctx.diffName}${m.turns ? ` · 저격수 교대 ${m.turn} / ${m.turns}` : ''}`;
  intro.querySelector('.ev-name').textContent = meta.name;
  intro.querySelector('.ev-desc').textContent = meta.desc;
  const roleText = { sniper: '당신은 저격수다. 좌클릭 사격 · 우클릭 조준경. 아무도 통로에 닿지 못하게 하라.',
    warden: '당신은 통제자다. 1~6 키로 구역 함정을 작동하라. 정체를 들키지 마라.' };
  const botText = m.roles?.sniper === 'BOT' ? (S.ev.botText || '초소에는 자동 사수가 있다.') : m.roles?.warden === 'BOT' ? '통제실은 자동으로 작동한다.' : '';
  intro.querySelector('.ev-role').textContent = S.ctx.role ? (S.ev.roleText?.[S.ctx.role] || roleText[S.ctx.role]) : (m.roles?.sniper && m.roles.sniper !== 'BOT'
    ? `${m.turns ? `[${m.turn}/${m.turns}번째 저격수] ` : '저격수: '}${nameOf(m.roles.sniper)}` : botText);
  if (m.turn > 1) intro.querySelector('.ev-name').textContent = `${meta.name} — 교대`;
  $('#hud').classList.remove('hidden');
  $('#hudName').textContent = meta.name;
  sfx.alarm();
}

// 종목 룰렛: 이름들이 돌다가 이번 종목에 멈춘 뒤 룰 설명으로 넘어간다
function showRoulette(meta, startAt) {
  const intro = $('#intro'); const r = $('#roulette');
  const dur = Math.min(3.4, (startAt - 7500 - serverNow()) / 1000);
  if (dur < 0.6) { r.classList.add('hidden'); intro.classList.remove('hidden'); return; }
  intro.classList.add('hidden'); r.classList.remove('hidden', 'landed');
  const H = 64; const target = 32;
  const names = Array.from({ length: target + 3 }, () => EVENTS[Math.floor(Math.random() * EVENTS.length)].name);
  names[target] = meta.name;
  const reel = r.querySelector('.reel');
  reel.innerHTML = names.map((n) => `<div>${esc(n)}</div>`).join('');
  const t0 = performance.now(); let last = -1;
  const step = () => {
    if (S.round?.eventId !== meta.id) return;
    const u = Math.min(1, (performance.now() - t0) / (dur * 1000));
    const pos = (1 - Math.pow(1 - u, 4)) * target;
    reel.style.transform = `translateY(${H - pos * H}px)`;
    const idx = Math.round(pos); if (idx !== last) { last = idx; sfx.tick(); }
    if (u < 1) { requestAnimationFrame(step); return; }
    r.classList.add('landed'); sfx.alarm();
    setTimeout(() => { if (S.phase !== 'intro') return; r.classList.add('hidden'); intro.classList.remove('hidden'); }, 800);
  };
  requestAnimationFrame(step);
}

function killLocal(cause, killer, opts = {}) {
  if (!local.alive || local.finished || S.phase !== 'play') return;
  local.alive = false;
  const kind = opts.gore || goreOf(cause);
  if (!killer && local.pushedBy && performance.now() - local.pushedAt < 3000) { killer = local.pushedBy; cause += ' (밀려서)'; }
  const dir = opts.dir ? opts.dir.toArray().map((v) => +v.toFixed(2)) : null;
  send({ t: 'dead', cause, killer, g: kind, dir });
  sfx.death();
  if (S.localAvatar) {
    S.localAvatar.group.position.copy(local.pos);
    S.localAvatar.die(kind);
    gore.death(S.localAvatar, kind, opts.dir || null);
  }
  S.ev?.onDeath?.(S.ctx, S.myId, local.pos.clone());
  $('#bloodflash').classList.add('on'); setTimeout(() => $('#bloodflash').classList.remove('on'), 80);
  center(`사망 — ${cause}`, 3);
  setTimeout(() => { if (!local.alive) { S.spectate = true; center('F: 자유 시점 · 클릭: 다른 생존자 보기', 4); } }, 2200);
}

function finishLocal() {
  if (!local.alive || local.finished || S.phase !== 'play') return;
  local.finished = true;
  send({ t: 'finish' });
  sfx.success();
  center('생존', 2.5);
  setTimeout(() => { S.spectate = true; }, 1500);
}

// 라운드 결과 + 누적 점수판: 이번 판 순위와 획득 점수를 보여준 뒤, 전체 순위가 바뀌는 모습을 움직여 보여준다
function endRound(m) {
  S.phase = 'result';
  center('', 0);
  local.frozen = true;
  const meta = EVENT_BY_ID[m.eventId];
  m.results = m.results.map((r) => ({ place: 0, color: '#c9c1b4', cause: '', ...r }));
  const placeRows = [...m.results].sort((a, b) => (a.special - b.special) || (a.place - b.place)).map((r) =>
    `<tr><td class="pl">${r.special ? '특수' : r.place + '위'}</td><td style="color:${r.color}">${esc(r.name)}${r.id === S.myId ? ' (나)' : ''}</td>
     <td class="${r.ok ? 'ok' : 'no'}">${r.special || r.sum ? esc(r.cause) : r.ok ? '생존' : esc(r.cause || '사망')}</td><td class="gain">+${r.gain}</td></tr>`).join('');
  const board = [...(m.board || [])].sort((a, b) => a.prevRank - b.prevRank);
  const H = 34;
  const boardRows = board.map((p) => {
    const gain = m.results.find((r) => r.id === p.id)?.gain || 0;
    return `<div class="brow" data-id="${p.id}" data-new="${p.newRank}" style="top:${(p.prevRank - 1) * H}px">
      <span class="rk">${p.prevRank}</span><span class="nm" style="color:${p.color}">${esc(p.name)}${p.id === S.myId ? ' (나)' : ''}</span>
      <span class="mv"></span><span class="add">${gain ? '+' + gain : ''}</span><span class="tot" data-to="${p.score}">${p.score - gain}</span></div>`;
  }).join('');
  $('#result').innerHTML = `<div class="sb">
    <div class="sb-col"><h2>${esc(meta.name)} — 이번 판</h2><table class="places">${placeRows}</table></div>
    <div class="sb-col"><h2>전체 순위 <small>(${m.idx + 1} / ${m.total})</small></h2><div class="board" style="height:${board.length * H}px">${boardRows}</div></div>
  </div><p class="hint">${m.idx + 1 < m.total ? '다음 처형을 고르는 중…' : '마지막 처형이 끝났다'}</p>`;
  $('#result').classList.add('wide');
  $('#result').classList.remove('hidden');
  // 1.3초 뒤: 점수가 더해지며 새 순위로 자리 이동
  setTimeout(() => {
    for (const row of document.querySelectorAll('#result .brow')) {
      const p = (m.board || []).find((x) => x.id === Number(row.dataset.id)); if (!p) continue;
      row.style.top = `${(p.newRank - 1) * H}px`;
      row.querySelector('.rk').textContent = p.newRank;
      const d = p.prevRank - p.newRank;
      const mv = row.querySelector('.mv'); mv.textContent = d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : '–'; mv.className = `mv ${d > 0 ? 'up' : d < 0 ? 'down' : ''}`;
      const tot = row.querySelector('.tot'); const to = Number(tot.dataset.to); const from = Number(tot.textContent);
      const t0 = performance.now();
      const tick = () => { const u = Math.min(1, (performance.now() - t0) / 700); tot.textContent = Math.round(from + (to - from) * u); if (u < 1) requestAnimationFrame(tick); };
      tick();
      row.classList.add('moved');
    }
    sfx.tick();
  }, 1300);
}

// 돌아가며 저격: 턴 결과를 잠깐 보여 주고 다음 저격수 안내
function showTurnEnd(m) {
  S.phase = 'result'; local.frozen = true; center('', 0);
  const rows = [...m.results].sort((a, b) => (a.special - b.special) || (a.place - b.place)).map((r) =>
    `<tr><td class="pl">${r.special ? '저격수' : r.place + '위'}</td><td style="color:${r.color}">${esc(r.name)}${r.id === S.myId ? ' (나)' : ''}</td>
     <td class="${r.ok ? 'ok' : 'no'}">${r.special ? esc(r.cause) : r.ok ? '통로 도달' : esc(r.cause || '사망')}</td><td class="gain">+${r.gain}</td></tr>`).join('');
  $('#result').classList.remove('wide');
  $('#result').innerHTML = `<h2>저격수 교대 ${m.turn} / ${m.turns} 결과</h2><table class="places">${rows}</table>
    <p class="hint">다음 저격수: <b style="color:#e3b04b">${esc(nameOf(m.next))}</b> — 점수는 모든 턴이 끝난 뒤 합산</p>`;
  $('#result').classList.remove('hidden');
}

function showFinal(ranking) {
  // 1위는 자동으로 승리의 춤
  setTimeout(() => { const w = ranking[0]; const av = w && (w.id === S.myId ? S.localAvatar : S.remotes.get(w.id)?.avatar); av?.playEmote('dance'); }, 900);
  const rows = ranking.map((r, i) => `<tr><td>${i + 1}</td><td style="color:${r.color}">${esc(r.name)}</td><td>${r.score}점</td></tr>`).join('');
  $('#result').classList.remove('wide');
  $('#result').innerHTML = `<h2>최종 생존 기록</h2><table>${rows}</table><button id="closeRes">대기실로</button>`;
  $('#result').classList.remove('hidden');
  $('#closeRes').onclick = () => $('#result').classList.add('hidden');
  $('#hud').classList.add('hidden');
  $('#lobby').classList.remove('hidden');
  enterLobby();
}

/* ---------------- HUD ---------------- */
let centerTimer = 0;
function center(text, sec = 2) { $('#hudCenter').textContent = text; centerTimer = sec; }
function feed(text, color = '#c9c1b4') {
  const d = document.createElement('div'); d.textContent = text; d.style.color = color;
  $('#feed').prepend(d); setTimeout(() => d.remove(), 7000);
}
let meterTouched = false; let statusTouched = false;
function meter(label, v, color = '#6aa05a') {
  const el = $('#meter'); el.classList.remove('hidden'); meterTouched = true;
  el.querySelector('span').textContent = label;
  const bar = el.querySelector('.track > div'); bar.style.width = `${Math.round(THREE.MathUtils.clamp(v, 0, 1) * 100)}%`; bar.style.background = color;
}

// 필름 그레인
const grain = $('#grain'); grain.width = 160; grain.height = 90; const gctx = grain.getContext('2d');
const gimg = gctx.createImageData(160, 90);
function drawGrain() {
  for (let i = 0; i < gimg.data.length; i += 4) { const v = Math.random() * 255; gimg.data[i] = gimg.data[i + 1] = gimg.data[i + 2] = v; gimg.data[i + 3] = 255; }
  gctx.putImageData(gimg, 0, 0);
}

/* ---------------- 메인 루프 ---------------- */
const clock = new THREE.Clock();
let elapsed = 0; let grainT = 0;
let lastFrameT = 0;
let benchFrames = null;
function frame(now = performance.now()) {
  requestAnimationFrame(frame);
  // 프레임 제한: 목표 간격마다 한 번씩 그린다 (간격을 누적해 들쭉날쭉하지 않게)
  if (GFX.fps) {
    const iv = 1000 / GFX.fps;
    if (now - lastFrameT < iv - 2) return;
    lastFrameT = now - lastFrameT > iv * 3 ? now : lastFrameT + iv;
  }
  const dtRaw = clock.getDelta();
  if (benchFrames) benchFrames.push(dtRaw);
  const dt = Math.min(dtRaw, 0.05);
  elapsed += dt;
  if (S.ctx && S.ev) {
    const ctx = S.ctx;
    const t = (serverNow() - ctx.startAt) / 1000;
    ctx.t = t * ctx.k; ctx.dt = dt * ctx.k;
    if (S.phase === 'intro') {
      const left = Math.ceil(-t);
      const cnt = $('#intro .count'); const txt = left > 0 && left <= 3 ? String(left) : '';
      if (cnt.textContent !== txt) { cnt.textContent = txt; if (txt) sfx.tick(); }
      if (t >= 0) { S.phase = 'play'; $('#intro').classList.add('hidden'); $('#roulette').classList.add('hidden'); if (local.alive) local.frozen = false; sfx.alarm(); }
    }
    if (S.phase === 'play' && S.round) {
      const left = Math.max(0, S.round.duration - t);
      $('#hudTime').textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
      const alive = [...S.remotes.values()].filter((r) => r.alive).length + (local.alive && !local.finished ? 1 : 0);
      $('#hudStatus').textContent = `생존 ${alive}명`;
    } else if (S.phase === 'lobby') { $('#hudTime').textContent = ''; }

    // 시점 회전
    // 고정 시점 종목에서는 마우스로 돌리지 않는다
    rig.top = !S.spectate && S.ev.view === 'top' ? { dist: 14, pitch: -0.98, yaw: 0, fov: 55, ...(S.ev.topView || {}) } : null;
    // 접속 전 시작 화면에서는 배경 카메라를 고정 (Ctrl·WASD·방향키로 움직이지 않게)
    rig.locked = S.phase === 'join';
    if (!rig.locked && !rig.top && !(S.ev.camera && !S.spectate && !S.ev.freeLook?.(ctx))) rig.look(input, dt);
    if (S.spectate) {
      if (input.hit('KeyF') || input.hit('Free')) rig.mode = rig.mode === 'free' ? 'third' : 'free';
      if (input.clicked.has(0) || input.hit('KeyN') || input.hit('Next')) S.followIdx++;
    }
    // 로컬 플레이어
    if (local.alive && !local.finished) {
      local.update(dt, input, world, rig.yaw);
      if (local.pos.y < (S.ev.killY ?? -12)) killLocal('추락');
      const canShove = !local.frozen && !S.ctx.role && (S.phase === 'play' || S.phase === 'lobby');
      if (canShove && input.shove) tryShove();
    }
    meterTouched = false; statusTouched = false;
    S.ev.update?.(ctx, dt * ctx.k, t * ctx.k);
    if (!meterTouched) $('#meter').classList.add('hidden');
    if (!statusTouched) $('#evStatus').classList.add('hidden');

    // 카메라 포커스
    // 3인칭은 가슴 높이를 중심으로 내려다본다, 1인칭은 눈높이
    let focus = rig.forceFirst ? local.head : local.pos.clone().add(new THREE.Vector3(0, local.height * 0.62, 0));
    if (S.spectate && rig.mode !== 'free') {
      const list = ctx.aliveRemotes();
      if (list.length) { const r = list[S.followIdx % list.length]; focus = r.pos.clone().add(new THREE.Vector3(0, 1.1, 0)); }
      else focus = local.head;
    }
    // 3인칭 카메라는 높이를 부드럽게 따라가서 점프할 때 화면이 튀지 않게 한다
    if (!rig.forceFirst) {
      if (!S.camFocus || S.camFocus.distanceTo(focus) > 6) S.camFocus = focus.clone();
      S.camFocus.x += (focus.x - S.camFocus.x) * Math.min(1, dt * 18);
      S.camFocus.z += (focus.z - S.camFocus.z) * Math.min(1, dt * 18);
      S.camFocus.y += (focus.y - S.camFocus.y) * Math.min(1, dt * (local.air ? 3 : 10));
      focus = S.camFocus.clone();
    }
    rig.fixed = S.ev.camera ? S.ev.camera(ctx) : null;
    if (S.spectate && rig.mode === 'free') rig.fixed = null;
    rig.update(dt, input, focus, world);
    $('#crosshair').classList.toggle('hidden', !rig.isFirst || S.spectate);
    if (S.spectate) rig.forceFirst = false;
    const tm = `${S.spectate}|${ctx.role}|${!!S.ev.useAction}|${!!S.ev.useNums}|${S.round?.eventId}`;
    if (tm !== S.touchKey) { S.touchKey = tm; touchMode({ spectate: S.spectate, sniper: ctx.role === 'sniper', warden: ctx.role === 'warden' || !!S.ev.useNums, action: !!S.ev.useAction, prone: !!S.ev.allowProne }); }

    // 로컬 아바타
    if (S.localAvatar) {
      const a = S.localAvatar;
      a.group.position.copy(local.pos); a.group.rotation.y = local.yaw;
      a.group.visible = !local.hidden && !(S.ev.hideSelf && !S.spectate && local.alive) && (!rig.isFirst || !local.alive || S.spectate);
      if (!local.legs && !S.legsGone) { S.legsGone = true; gore.legs(a); }
      a.animate(dt, local.moving, { crouch: local.crouch, legs: local.legs, dead: !local.alive, air: local.air && local.alive, seated: !!local.seated, prone: !!local.prone });
      a.handToMouth(local.hand || 0);
    }
    // 내 표시
    {
      const show = !!S.localAvatar && local.alive && !local.finished && !S.spectate && !rig.isFirst && !local.hidden && !S.ev.hideSelf && S.phase !== 'join';
      meMark.visible = show;
      if (show) {
        meMark.position.copy(local.pos);
        const c = new THREE.Color(S.myColor || '#ffffff');
        meRing.material.color.copy(c); meArrow.material.color.copy(c).lerp(new THREE.Color(0xffffff), 0.3);
        meArrow.position.y = local.height + 0.75 + Math.sin(elapsed * 4) * 0.08;
        meArrow.rotation.y += dt * 2;
        const far = !!rig.top; meArrow.scale.setScalar(far ? 1.8 : rig.fixed ? 0.7 : 1); meRing.scale.setScalar(far ? 1.3 : rig.fixed ? 0.8 : 1);
      }
    }
    // 원격 아바타 보간
    for (const r of S.remotes.values()) {
      const prev = r.pos.clone();
      // 마지막 받은 위치 쪽으로 부드럽게 (멀리 튀면 바로 이동)
      if (r.pos.distanceTo(r.target) > 4) r.pos.copy(r.target);
      else r.pos.lerp(r.target, 1 - Math.exp(-dt * 10));
      r.speed = r.speed * 0.85 + (prev.distanceTo(r.pos) / Math.max(dt, 1e-3)) * 0.15;
      const g = r.avatar.group; g.position.copy(r.pos);
      // 밀친 상대의 예측 위치: 0.35초 동안 밀려나는 거리만큼 덧붙였다가, 실제 위치가 따라오면 서서히 0으로
      if (r.pushPred) {
        const P = r.pushPred; P.t += dt;
        // 예상 밀림 거리 - 실제로 이미 밀려난 거리 = 덧붙일 만큼 (실제 위치가 도착하면 자연히 0이 된다)
        const want = 2.4 * Math.min(1, P.t / 0.35) * (P.t > 0.9 ? Math.max(0, 1 - (P.t - 0.9) / 0.35) : 1);
        const done = Math.max(0, r.pos.clone().sub(P.start).dot(P.dir));
        g.position.addScaledVector(P.dir, Math.max(0, want - done));
        if (P.t > 1.25) r.pushPred = null;
      }
      let dy = r.yaw - g.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); g.rotation.y += dy * (1 - Math.exp(-dt * 10));
      g.visible = !(r.flags & 8) && (S.ev?.avatarVisible ? S.ev.avatarVisible(S.ctx, r) : true);
      if ((r.flags & 2) && !r.legsGone) { r.legsGone = true; gore.legs(r.avatar); }
      r.avatar.animate(dt, r.speed, { crouch: !!(r.flags & 1), legs: !(r.flags & 2), dead: !!(r.flags & 4) || !r.alive, air: !!(r.flags & 32), seated: !!(r.flags & 64), prone: !!(r.flags & 256) });
      r.avatar.handToMouth(r.flags & 128 ? 1 : 0);
      if (S.ev?.hideTags) r.avatar.tag.visible = false;
    }
    // 상태 전송 (15Hz)
    S.sendTimer -= dt;
    if (S.sendTimer <= 0 && S.myId) {
      S.sendTimer = 1 / 15;
      const flags = (local.crouch ? 1 : 0) | (local.legs ? 0 : 2) | (local.alive ? 0 : 4) | (local.hidden ? 8 : 0) | (local.finished ? 16 : 0) | (local.air ? 32 : 0) | (local.seated ? 64 : 0) | ((local.hand || 0) > 0.5 ? 128 : 0) | (local.prone ? 256 : 0);
      send({ t: 's', p: [+local.pos.x.toFixed(2), +local.pos.y.toFixed(2), +local.pos.z.toFixed(2)], y: +local.yaw.toFixed(2), a: flags });
    }
  }
  if (centerTimer > 0) { centerTimer -= dt; if (centerTimer <= 0) $('#hudCenter').textContent = ''; }
  $('#stamina .track > div').style.width = `${local.stamina * 100}%`;
  $('#stamina').classList.toggle('low', local.stamina < 0.25);
  $('#stamina').classList.toggle('hidden', local.frozen && local.stamina > 0.99);
  for (let i = 0; i < EMOTES.length; i++) if (input.hit(`Digit${(i + 1) % 10}`)) doEmote(EMOTES[i].id);
  if (input.hit('Tab') && S.phase !== 'join') $('#lobby').classList.toggle('hidden');
  fx.update(dt);
  gore.update(dt);
  world.update(dt, elapsed);
  if (GFX.q === 'high') { grainT -= dt; if (grainT <= 0) { grainT = 0.06; drawGrain(); } }
  if (!NO_RENDER) world.renderer.render(world.scene, world.camera);
  input.endFrame();
}

/* ---------------- UI ---------------- */
const params = new URLSearchParams(location.search);
var NO_RENDER = params.has('norender'); // 테스트용: 화면을 그리지 않고 게임 로직만 돌린다
$('#name').value = localStorage.getItem('pg_name') || `수감자${Math.floor(Math.random() * 900 + 100)}`;
$('#room').value = params.get('room') || Math.random().toString(36).slice(2, 7).toUpperCase();
$('#joinBtn').onclick = () => {
  initAudio();
  const name = $('#name').value.trim() || '무명';
  try { localStorage.setItem('pg_name', name); } catch { /* */ }
  S.myName = name;
  connect(name, $('#room').value.trim());
};
$('#name').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#joinBtn').click(); });
$('#single').innerHTML += EVENTS.map((e, i) => `<option value="${e.id}">${i + 1}. ${e.name}</option>`).join('');
$('#startBtn').onclick = () => {
  initAudio();
  const single = $('#single').value;
  send({ t: 'start', rounds: single ? 1 : Number($('#rounds').value), events: single ? [single] : null, diff: $('#diff').value });
};
$('#inviteBtn').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${S.room}`;
  try { await navigator.clipboard.writeText(url); $('#inviteBtn').textContent = '복사됨!'; } catch { prompt('이 링크를 보내세요', url); }
  setTimeout(() => { $('#inviteBtn').textContent = '초대 링크 복사'; }, 1500);
};
$('#gfxQ').value = GFX.q;
const fpsUI = () => { $('#gfxFps').value = GFX.fps || 135; $('#fpsVal').textContent = GFX.fps ? `${GFX.fps}fps` : '제한 없음'; };
fpsUI();
$('#gfxQ').onchange = () => { GFX.q = $('#gfxQ').value; applyGfx(); tuneLights(); };
$('#gfxFps').oninput = () => { const v = Number($('#gfxFps').value); GFX.fps = v >= 135 ? 0 : v; fpsUI(); };
$('#gfxFps').onchange = () => applyGfx(false);

// 자동 설정: 기기 정보 + 2.5초 동안 실제 프레임 측정으로 품질과 프레임 제한을 고른다
function gpuName() {
  try {
    const gl = world.renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch { return ''; }
}
$('#gfxAuto').onclick = () => {
  const btn = $('#gfxAuto'); const msg = $('#gfxAutoMsg');
  btn.disabled = true; msg.textContent = '측정 중… (2.5초)';
  // 가장 무거운 설정에서 측정
  const prev = { ...GFX }; GFX.q = 'high'; GFX.fps = 0; applyGfx(); tuneLights();
  setTimeout(() => {
    benchFrames = [];
    setTimeout(() => {
      const f = benchFrames.slice().sort((a, b) => a - b); benchFrames = null;
      if (f.length < 10) { Object.assign(GFX, prev); applyGfx(); btn.disabled = false; msg.textContent = '측정 실패 — 화면을 켠 상태에서 다시 눌러 주세요'; return; }
      const med = f[Math.floor(f.length / 2)], p90 = f[Math.floor(f.length * 0.9)];
      const fpsMed = 1 / med, fps90 = 1 / p90;            // 보통 프레임 / 끊길 때 프레임
      const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
      const gpu = gpuName(); const weakGpu = /Mali-[4T]|Adreno \(?TM\)? ?[3-5]\d\d|PowerVR|Intel\(R\) HD|SwiftShader|llvmpipe/i.test(gpu);
      // 점수: 실제 측정을 가장 크게 반영하고, 기기 정보로 보정
      let score = Math.min(fpsMed, 120) * 0.7 + Math.min(fps90, 120) * 0.3;
      if (cores <= 4) score -= 6; if (mem <= 3) score -= 6; if (weakGpu) score -= 10; if (isTouch) score -= 4;
      let q, fps;
      if (score >= 55) { q = 'high'; fps = isTouch ? 60 : 0; }
      else if (score >= 42) { q = isTouch ? 'mid' : 'high'; fps = 60; }
      else if (score >= 30) { q = 'mid'; fps = 45; }
      else { q = 'low'; fps = score >= 20 ? 45 : 30; }
      GFX.q = q; GFX.fps = fps; applyGfx(); tuneLights();
      $('#gfxQ').value = q; fpsUI();
      btn.disabled = false;
      msg.textContent = `측정 ${Math.round(fpsMed)}fps (끊길 때 ${Math.round(fps90)}) · 코어 ${cores} → 품질 ${({ high: '높음', mid: '보통', low: '낮음' })[q]}, ${fps ? fps + 'fps' : '제한 없음'}`;
    }, 2500);
  }, 600); // 설정이 적용되고 셰이더가 준비될 시간
};
$('#lobbyToggle').onclick = () => $('#lobby').classList.add('hidden');
$('#menuBtn').onclick = () => { if (S.phase !== 'join') $('#lobby').classList.toggle('hidden'); };

if (params.get('auto')) setTimeout(() => $('#joinBtn').click(), 100);
// 접속 전 배경: 빈 대기실을 천천히 비춘다
loadMap(lobbyMap, { seed: 7, roles: {}, order: [], duration: 9999, startAt: Date.now() });
local.frozen = true;
rig.mode = 'free'; rig.freePos.set(-4, 2.6, -8.5); rig.yaw = 0.35; rig.pitch = -0.12;
frame();
