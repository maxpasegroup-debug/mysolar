export function musicFixture(rate, bpm = 120, seconds = 6) {
  const audio = new Float32Array(Math.round(rate * seconds));
  const sin = (cycles) => Math.sin(2 * Math.PI * cycles);
  const notes = [262, 330, 392, 494, 440, 392, 330, 294];
  let seed = 1;
  for (let i = 0; i < audio.length; i++) {
    const time = i / rate,
      beat = (time * bpm) / 60;
    const age = ((beat % 1) * 60) / bpm;
    const root = notes[Math.floor(beat) % notes.length];
    const chord =
      sin(root * age) +
      0.55 * sin(root * 1.5 * age) +
      0.4 * sin(root * 0.5 * age);
    const kick = sin(64 * age - 3 * Math.exp(-28 * age)) * Math.exp(-18 * age);
    seed = (seed * 16807) % 2147483647;
    const hat = (seed / 2147483647 - 0.5) * Math.exp(-48 * ((beat + 0.5) % 1));
    audio[i] = 0.15 * chord * Math.exp(-2 * age) + 0.42 * kick + 0.21 * hat;
  }
  return audio;
}
