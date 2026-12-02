// Sound for Apex Ember GP, all synthesised — no audio files at all.
// A pair of oscillators hums the engine and follows speed, filtered noise
// hisses when the tyres slide, the lights beep, and the flag brings a
// little fanfare. Everything runs through one master gain.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidGain = null;
    this.skidSrc = null;
    this.started = false;
  }

  // Browsers only let audio start after a gesture, so this is called from
  // the first click or keypress, never from the constructor.
  unlock() {
    if (this.started) return;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtor();
      this.started = true;
      const master = this.ctx.createGain();
      master.gain.value = 0.5;
      master.connect(this.ctx.destination);
      this.master = master;

      // Engine: a sawtooth an octave above a square wave, both tracking
      // speed, through one gain that opens up as the car goes faster.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 60;
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'square';
      this.engineOsc2.frequency.value = 30;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineGain);
      this.engineOsc2.connect(this.engineGain);
      this.engineGain.connect(master);
      this.engineOsc.start();
      this.engineOsc2.start();

      // Skid: a loop of white noise through a bandpass filter, gain at zero
      // until a slide asks for it.
      const noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const samples = noiseBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
      this.skidSrc = this.ctx.createBufferSource();
      this.skidSrc.buffer = noiseBuffer;
      this.skidSrc.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900;
      band.Q.value = 0.8;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSrc.connect(band);
      band.connect(this.skidGain);
      this.skidGain.connect(master);
      this.skidSrc.start();
    } catch {
      this.ctx = null;
    }
  }

  setEngine(speedRatio, drifting) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const pitch = 55 + speedRatio * 190 + (drifting ? 22 : 0);
    this.engineOsc.frequency.setTargetAtTime(pitch, now, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(pitch * 0.5, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.05 + speedRatio * 0.075, now, 0.08);
  }

  setSkid(amount) {
    if (!this.ctx || this.muted) return;
    this.skidGain.gain.setTargetAtTime(amount * 0.11, this.ctx.currentTime, 0.05);
  }

  // One countdown light, or the higher note when the lights go out.
  beep(final) {
    if (!this.ctx || this.muted) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = final ? 880 : 440;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + (final ? 0.5 : 0.22));
    osc.connect(gain);
    gain.connect(this.master);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.55);
  }

  // Six rising triangle notes when the results screen appears.
  fanfare() {
    if (!this.ctx || this.muted) return;
    const melody = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    melody.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const gain = this.ctx.createGain();
      const start = this.ctx.currentTime + i * 0.13;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
