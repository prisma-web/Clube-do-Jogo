import { BRAND_SOUND_PREF, brandPlimRecipe } from "@clube-do-jogo/domain";

export const BRAND_SOUND_EVENT = "clube-do-jogo:sounds-change";

type WebkitWindow = Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };

let context: AudioContext | null = null;

export function brandSoundsOn() {
  try {
    return window.localStorage.getItem(BRAND_SOUND_PREF) !== "false";
  } catch {
    return true;
  }
}

export function setBrandSounds(on: boolean) {
  window.localStorage.setItem(BRAND_SOUND_PREF, String(on));
  window.dispatchEvent(new Event(BRAND_SOUND_EVENT));
}

function audio() {
  if (context && context.state !== "closed") return context;
  const AudioContextClass = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
  context = AudioContextClass ? new AudioContextClass() : null;
  return context;
}

export function playPlim(charge = 0) {
  if (!brandSoundsOn()) return;
  const a = audio();
  if (!a) return;
  if (a.state === "suspended") void a.resume();
  const recipe = brandPlimRecipe(charge);
  const t = a.currentTime + 0.005;
  const master = a.createGain();
  master.gain.value = recipe.gain;
  master.connect(a.destination);
  const noise = recipe.noise;
  const buffer = a.createBuffer(1, Math.floor(a.sampleRate * noise.length), a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 4);
  const source = a.createBufferSource();
  source.buffer = buffer;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = noise.frequency;
  filter.Q.value = noise.q;
  const tick = a.createGain();
  tick.gain.value = noise.gain;
  source.connect(filter).connect(tick).connect(master);
  source.start(t + noise.at);
  for (const tone of recipe.tones) {
    const at = t + tone.at;
    const oscillator = a.createOscillator();
    oscillator.type = tone.wave;
    oscillator.frequency.setValueAtTime(tone.from, at);
    oscillator.frequency.exponentialRampToValueAtTime(tone.to, at + tone.length * 0.6);
    const gain = a.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(tone.amp, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + tone.length);
    oscillator.connect(gain).connect(master);
    oscillator.start(at);
    oscillator.stop(at + tone.length + 0.02);
  }
}

export function vibrate(ms: number) {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(ms);
}
