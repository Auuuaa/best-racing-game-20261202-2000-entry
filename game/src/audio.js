// Sound for Apex Ember GP, all synthesised — not a single audio file.
// Two oscillators hum the engine and follow speed, filtered noise hisses
// when the tyres slide, the lights beep, and the flag brings a little
// fanfare. Everything runs through one master gain.

export class SoundBank { // synth only, no audio files
  constructor() { // fields start empty
    this.ctx = null; this.muted = false; this.started = false;
    this.engineOsc = null; this.engineOsc2 = null; this.engineGain = null;
    this.skidGain = null; this.skidSrc = null;
  }

  // Small factories so unlock/beep/fanfare share the same wiring.
  makeOsc(type, freq) {
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.value = freq;
    return o;
  }

  makeGain(value) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    return g;
  }

  // Browsers only let audio start after a gesture, so this runs from
  // the first click or keypress, never from the constructor.
  unlock() { // first gesture only
    if (this.started) { return; }
    try { // build the graph
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC(); this.started = true;
      const master = this.makeGain(0.5); master.connect(this.ctx.destination); this.master = master;

      // Engine: a sawtooth an octave above a square wave, both tracking
      // speed, through a single gain that opens up as the car goes faster.
      this.engineOsc = this.makeOsc('sawtooth', 60);
      this.engineOsc2 = this.makeOsc('square', 30);
      this.engineGain = this.makeGain(0);
      this.engineOsc.connect(this.engineGain); this.engineOsc2.connect(this.engineGain); this.engineGain.connect(master);
      this.engineOsc.start(); this.engineOsc2.start();

      // Skid: a loop of white noise through a bandpass filter, with its gain
      // at zero until a slide asks for it.
      const noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let k = 0; k < data.length; k += 1) data[k] = Math.random() * 2 - 1;
      this.skidSrc = this.ctx.createBufferSource(); this.skidSrc.buffer = noise;
      this.skidSrc.loop = true; const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass'; filter.frequency.value = 900; filter.Q.value = 0.8;
      this.skidGain = this.makeGain(0);
      this.skidSrc.connect(filter); filter.connect(this.skidGain); this.skidGain.connect(master); this.skidSrc.start();
    } catch { this.ctx = null; }
  }

  setEngine(ratio, slide) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const pitch = 55 + ratio * 190 + (slide ? 22 : 0);
    this.engineOsc.frequency.setTargetAtTime(pitch, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(pitch * 0.5, t, 0.06);
    this.engineGain.gain.setTargetAtTime(0.05 + ratio * 0.075, t, 0.08);
  }

  setSkid(level) {
    if (this.muted || !this.ctx) return;
    this.skidGain.gain.setTargetAtTime(level * 0.11, this.ctx.currentTime, 0.05);
  }

  // One countdown light, or a higher note when the lights go out.
  beep(last) {
    if (this.muted || !this.ctx) return;
    const osc = this.makeOsc('sine', last ? 880 : 440);
    const gain = this.makeGain(0);
    const t = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (last ? 0.5 : 0.22));
    osc.connect(gain); gain.connect(this.master); osc.start();
    osc.stop(t + 0.55);
  }

  // Six rising triangle notes for the results screen.
  fanfare() { // winner's tune
    if (this.muted || !this.ctx) return;
    const notes = [523.25, 659.25, 783.99,
      1046.5, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i += 1) {
      const osc = this.makeOsc('triangle', notes[i]);
      const gain = this.makeGain(0);
      const at = this.ctx.currentTime + i * 0.13;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.34);
      osc.connect(gain); gain.connect(this.master);
      osc.start(at); osc.stop(at + 0.4);
    }
  }

  toggleMute() { // flip the master gain
    this.muted = !this.muted; const level = this.muted ? 0 : 0.5;
    if (this.master) this.master.gain.value = level; return this.muted;
  }
}
