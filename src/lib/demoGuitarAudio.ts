import { midiToFrequency } from './musicTheory';

/**
 * Synthesize a clean Karplus-Strong plucked electric guitar sample (A minor pentatonic riff)
 * as a standard 16-bit mono PCM WAV blob so users can test A-B slowdown & AI transcription
 * completely offline in one click.
 */
export function buildDemoGuitarWavBlob(): Blob {
  const sampleRate = 22050;
  // 8 eighth notes at 100 BPM (step = 0.3s) + clean decay tail = 3.2s
  const beatSec = 60 / 100;
  const stepSec = beatSec / 2;
  const totalSec = 3.2;
  const totalSamples = Math.floor(sampleRate * totalSec);
  const mix = new Float32Array(totalSamples);

  // Clean electric guitar A minor pentatonic phrase: A2 C3 D3 E3 G3 A3 C4 A3
  const notes = [45, 48, 50, 52, 55, 57, 60, 57];
  notes.forEach((midi, idx) => {
    const startSample = Math.floor((0.12 + idx * stepSec) * sampleRate);
    const durSamples = Math.floor(0.36 * sampleRate);
    const freq = midiToFrequency(midi);
    const period = Math.max(2, Math.round(sampleRate / freq));
    const ring = new Float32Array(period);
    for (let i = 0; i < period; i++) {
      const seed = Math.sin((i + 1) * 12.9898 + idx * 78.233) * 43758.5453;
      const noise = (seed - Math.floor(seed)) * 2 - 1;
      ring[i] = 0.45 * noise + 0.55 * Math.sin((2 * Math.PI * i) / period);
    }
    let ptr = 0;
    for (let s = 0; s < durSamples && startSample + s < totalSamples; s++) {
      const next = (ptr + 1) % period;
      const out = ring[ptr];
      ring[ptr] = 0.992 * 0.5 * (ring[ptr] + ring[next]);
      ptr = next;
      const attack = Math.min(1, s / 45);
      const release = Math.min(1, (durSamples - s) / 450);
      mix[startSample + s] += out * 0.42 * attack * release;
    }
  });

  const dataSize = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < totalSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, mix[i]));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}
