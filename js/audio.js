// WebAudio로 합성하는 효과음과 배경 드론 (외부 음원 없음)
let ctx = null; let master = null; let droneNodes = [];

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
}

function noiseBuffer(sec = 1) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function env(node, t0, a, peak, dec) {
  node.gain.setValueAtTime(0.0001, t0);
  node.gain.exponentialRampToValueAtTime(peak, t0 + a);
  node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dec);
}

function noiseHit({ dur = 0.4, freq = 1200, q = 0.8, gain = 0.6, type = 'lowpass', vol = 1 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(dur + 0.1);
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); env(g, t, 0.005, gain * vol, dur);
  src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + dur + 0.1);
}

function tone({ freq = 440, dur = 0.12, type = 'square', gain = 0.15, slide = 0, vol = 1 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  const g = ctx.createGain(); env(g, t, 0.004, gain * vol, dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

// 거리 기반 볼륨
export function vol(dist, range = 40) { return Math.max(0.05, 1 - dist / range); }

export const sfx = {
  beep: (f = 1400, v = 1) => tone({ freq: f, dur: 0.05, type: 'square', gain: 0.08, vol: v }),
  click: () => tone({ freq: 220, dur: 0.03, type: 'square', gain: 0.1 }),
  gunshot: (v = 1) => { noiseHit({ dur: 0.5, freq: 2400, gain: 0.9, vol: v }); tone({ freq: 120, dur: 0.25, type: 'sine', gain: 0.5, slide: -80, vol: v }); },
  sniper: (v = 1) => { noiseHit({ dur: 1.4, freq: 1600, gain: 1, vol: v }); tone({ freq: 90, dur: 0.6, type: 'sine', gain: 0.7, slide: -50, vol: v }); },
  bolt: () => { tone({ freq: 900, dur: 0.04, gain: 0.08 }); setTimeout(() => tone({ freq: 600, dur: 0.05, gain: 0.08 }), 160); },
  explosion: (v = 1) => { noiseHit({ dur: 1.6, freq: 500, gain: 1, vol: v }); tone({ freq: 60, dur: 1, type: 'sine', gain: 0.9, slide: -30, vol: v }); },
  crush: (v = 1) => { noiseHit({ dur: 0.5, freq: 300, gain: 1, vol: v }); tone({ freq: 50, dur: 0.4, type: 'sawtooth', gain: 0.4, vol: v }); },
  zap: (v = 1) => { for (let i = 0; i < 4; i++) setTimeout(() => tone({ freq: 80 + Math.random() * 1200, dur: 0.06, type: 'sawtooth', gain: 0.2, vol: v }), i * 40); noiseHit({ dur: 0.3, freq: 5000, type: 'highpass', gain: 0.4, vol: v }); },
  fire: (v = 1) => noiseHit({ dur: 0.9, freq: 700, q: 0.3, gain: 0.5, vol: v }),
  alarm: () => { tone({ freq: 620, dur: 0.25, type: 'sawtooth', gain: 0.12 }); setTimeout(() => tone({ freq: 460, dur: 0.25, type: 'sawtooth', gain: 0.12 }), 260); },
  thud: (v = 1) => { tone({ freq: 70, dur: 0.3, type: 'sine', gain: 0.6, slide: -30, vol: v }); noiseHit({ dur: 0.2, freq: 400, gain: 0.4, vol: v }); },
  hiss: (v = 1) => noiseHit({ dur: 1.2, freq: 3000, type: 'highpass', gain: 0.25, vol: v }),
  death: () => { tone({ freq: 160, dur: 1.6, type: 'sawtooth', gain: 0.25, slide: -120 }); noiseHit({ dur: 0.6, freq: 300, gain: 0.5 }); },
  success: () => { tone({ freq: 330, dur: 0.4, type: 'triangle', gain: 0.2 }); setTimeout(() => tone({ freq: 495, dur: 0.6, type: 'triangle', gain: 0.2 }), 180); },
  swish: (v = 1) => noiseHit({ dur: 0.16, freq: 1800, q: 1.2, type: 'bandpass', gain: 0.35, vol: v }),
  shoveHit: (v = 1) => { tone({ freq: 95, dur: 0.14, type: 'sine', gain: 0.55, slide: -40, vol: v }); noiseHit({ dur: 0.12, freq: 900, gain: 0.45, vol: v }); },
  tick: () => tone({ freq: 1000, dur: 0.03, type: 'sine', gain: 0.12 }),
  creak: () => tone({ freq: 90 + Math.random() * 40, dur: 0.7, type: 'sawtooth', gain: 0.07, slide: 30 }),
};

// 낮게 울리는 산업 드론
export function drone(on = true) {
  if (!ctx) return;
  droneNodes.forEach((n) => { try { n.stop(); } catch { /* */ } });
  droneNodes = [];
  if (!on) return;
  const g = ctx.createGain(); g.gain.value = 0.05; g.connect(master);
  for (const f of [41.2, 55, 61.7]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07 + Math.random() * 0.1;
    const lg = ctx.createGain(); lg.gain.value = 60; lfo.connect(lg).connect(lp.frequency);
    o.connect(lp).connect(g); o.start(); lfo.start(); droneNodes.push(o, lfo);
  }
  const n = ctx.createBufferSource(); n.buffer = noiseBuffer(3); n.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 400; bp.Q.value = 0.5;
  const ng = ctx.createGain(); ng.gain.value = 0.15; n.connect(bp).connect(ng).connect(g); n.start(); droneNodes.push(n);
}
