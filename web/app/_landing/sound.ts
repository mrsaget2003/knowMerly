"use client";

import { useSyncExternalStore } from "react";

/* Petits sons de l'interface : synthétisés, donc rien à télécharger. */
let ctx: AudioContext | undefined;
let last = 0;

const notes = {
  survol: [[1180, 0, 0.035, 0.012]],
  clic: [[520, 0, 0.07, 0.05], [780, 0.012, 0.06, 0.03]],
  ouvrir: [[392, 0, 0.16, 0.045], [587, 0.07, 0.22, 0.045]],
  fermer: [[587, 0, 0.12, 0.04], [392, 0.06, 0.18, 0.04]],
  message: [[659, 0, 0.12, 0.05], [988, 0.05, 0.28, 0.04]],
  merci: [[392, 0, 0.3, 0.045], [494, 0.1, 0.3, 0.045], [587, 0.2, 0.3, 0.045], [784, 0.3, 0.6, 0.045]],
} as const;

/** Le navigateur n'autorise le son qu'après un premier geste : avant, l'appel ne fait rien. */
export function sfx(kind: keyof typeof notes) {
  if (document.documentElement.dataset.sons === "off" || !navigator.userActivation?.hasBeenActive) return;
  const now = performance.now();
  if (kind === "survol" && now - last < 60) return;
  last = now;
  ctx ??= new AudioContext();
  void ctx.resume();
  for (const [frequency, delay, length, volume] of notes[kind]) {
    const start = ctx.currentTime + delay;
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    tone.type = "sine";
    tone.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    tone.connect(gain).connect(ctx.destination);
    tone.start(start);
    tone.stop(start + length + 0.02);
  }
}

/* Musique : un seul lecteur pour tout le site, chargé seulement quand on appuie sur lecture. */
export const tracks = [
  { genre: "Lofi", file: "first-snow", title: "First Snow", length: "2:54" },
  { genre: "Lofi", file: "laundry-on-the-wire", title: "Laundry On The Wire", length: "3:00" },
  { genre: "Lofi", file: "everything-you-ever-dreamed", title: "Everything You Ever Dreamed", length: "3:40" },
  { genre: "Lofi", file: "keeping-cool", title: "Keeping Cool", length: "2:33" },
  { genre: "Lofi", file: "snow-drift", title: "Snow Drift", length: "2:54" },
  { genre: "Instrumental", file: "night-driving", title: "Night Driving", length: "2:11" },
  { genre: "Instrumental", file: "boredom", title: "Boredom", length: "2:51" },
  { genre: "Instrumental", file: "love", title: "Love", length: "3:08" },
  { genre: "Instrumental", file: "lost-in-your-eyes", title: "Lost In Your Eyes", length: "3:56" },
  { genre: "Instrumental", file: "you-loved-me-once", title: "You Loved Me Once", length: "3:02" },
] as const;

type Player = { track: number; playing: boolean; failed: boolean };
let state: Player = { track: 0, playing: false, failed: false };
const server = state;
const listeners = new Set<() => void>();
let audio: HTMLAudioElement | undefined;

function update(next: Partial<Player>) {
  state = { ...state, ...next };
  listeners.forEach((notify) => notify());
}

export function play(track = state.track) {
  if (!audio) {
    audio = new Audio();
    audio.volume = 0.4;
    audio.addEventListener("ended", () => play((state.track + 1) % tracks.length));
    audio.addEventListener("pause", () => update({ playing: false }));
    audio.addEventListener("playing", () => update({ playing: true, failed: false }));
  }
  const src = `/audio/${tracks[track].file}.mp3`;
  if (!audio.src.endsWith(src)) audio.src = src;
  update({ track });
  audio.play().catch((error: Error) => {
    // Un changement de piste interrompt la lecture précédente : ce n'est pas un échec.
    if (error.name !== "AbortError") update({ playing: false, failed: true });
  });
}

export const pause = () => audio?.pause();

export function usePlayer() {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => state,
    () => server,
  );
}
