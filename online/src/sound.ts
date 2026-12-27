// Synthesized sound effects (WebAudio — zero audio files). Short, warm,
// percussive cues tuned to the game's Najdi mood. Mute lives in الإعدادات
// and persists per device.
let ctx: AudioContext | null = null;
let muted = false;
try { muted = localStorage.getItem("khain-muted") === "1"; } catch { /* private mode */ }

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem("khain-muted", m ? "1" : "0"); } catch { /* private mode */ }
}

// Haptic pulse (phones) — independent of the sound mute: a muted phone in a
// pocket should still buzz for «دورك». No-op on desktop / unsupported.
export function buzz(pattern: number | number[] = [45, 55, 45]) {
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
}

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    ctx = ctx ?? new AudioContext();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}
// iPhones keep a page silent until a tap allows sound, and again after a call or a locked
// screen. So every tap wakes it, and «دورك» can knock later without anyone touching the phone.
for (const tap of ["touchend", "click"]) document.addEventListener(tap, () => ac(), { capture: true, passive: true });
document.addEventListener("visibilitychange", () => { if (ctx && document.visibilityState === "visible") ac(); });

interface ToneOpts { f: number; to?: number; at?: number; dur?: number; type?: OscillatorType; vol?: number }
function tone(a: AudioContext, { f, to, at = 0, dur = 0.15, type = "sine", vol = 0.18 }: ToneOpts) {
  const t0 = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}
// filtered noise burst — the "physical" component of thumps and slams
function thud(a: AudioContext, at = 0, dur = 0.2, vol = 0.5, cutoff = 220) {
  const t0 = a.currentTime + at;
  const buf = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * dur)), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = cutoff;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t0);
}

export const sfx = {
  /** دورك بالعمليات — دقّتين على الباب */
  yourTurn() { const a = ac(); if (!a) return; thud(a, 0, 0.09, 0.55, 300); thud(a, 0.17, 0.09, 0.55, 300); },
  /** نقرة اختيار/تصويت */
  tick() { const a = ac(); if (!a) return; tone(a, { f: 1250, dur: 0.05, type: "square", vol: 0.05 }); },
  /** وصلتك رسالة سرّية (نقطة تفتيش) */
  message() { const a = ac(); if (!a) return; tone(a, { f: 540, to: 940, dur: 0.12 }); tone(a, { f: 1080, at: 0.11, dur: 0.1, vol: 0.1 }); },
  /** ختم «تم القبض» */
  stamp() { const a = ac(); if (!a) return; thud(a, 0, 0.3, 0.85, 200); tone(a, { f: 130, to: 55, dur: 0.3, vol: 0.3 }); },
  /** دوران العملة — تكّات تتباطأ حتى الهبوط */
  coinSpin() {
    const a = ac(); if (!a) return;
    let t = 0;
    for (let i = 0; i < 20; i++) { tone(a, { f: 1900 - i * 55, at: t, dur: 0.03, type: "triangle", vol: 0.05 }); t += 0.07 + i * 0.0155; }
  },
  /** هبوط العملة على وجهها */
  coinLand() { const a = ac(); if (!a) return; tone(a, { f: 880, dur: 0.5, type: "triangle", vol: 0.16 }); tone(a, { f: 1318, dur: 0.35, type: "triangle", vol: 0.09 }); thud(a, 0, 0.12, 0.35, 400); },
  /** انقلاب الخائن — هبوط درامي */
  flip() { const a = ac(); if (!a) return; tone(a, { f: 220, to: 68, dur: 0.7, type: "sawtooth", vol: 0.13 }); tone(a, { f: 440, to: 136, dur: 0.7, vol: 0.08 }); },
  /** إعلان الفريق الفائز — عزفة قصيرة */
  win() { const a = ac(); if (!a) return; [294, 370, 440, 587].forEach((f, i) => tone(a, { f, at: i * 0.13, dur: 0.3, type: "triangle", vol: 0.13 })); },
  /** لاعب دخل اللوبي — نغمة صاعدة خفيفة */
  join() { const a = ac(); if (!a) return; tone(a, { f: 523, dur: 0.1, type: "triangle", vol: 0.09 }); tone(a, { f: 784, at: 0.09, dur: 0.12, type: "triangle", vol: 0.09 }); },
  /** الانتحاري حرق الجولة */
  burn() { const a = ac(); if (!a) return; tone(a, { f: 520, to: 90, dur: 0.9, type: "sawtooth", vol: 0.11 }); thud(a, 0.15, 0.5, 0.4, 500); },
};
