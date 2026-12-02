// Synthesised sound for Apex Ember GP: no audio files, everything is an
// oscillator through WebAudio. Engine hum follows speed, the countdown beeps,
// skids hiss, and the finish plays a small fanfare.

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

  unlock() {
    if (this.started) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.started = true;
      const master = this.ctx.createGain();
      master.gain.value = 0.5;
      master.connect(this.ctx.destination);
      this.master = master;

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

      const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      this.skidSrc = this.ctx.createBufferSource();
      this.skidSrc.buffer = buffer;
      this.skidSrc.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      filter.Q.value = 0.8;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSrc.connect(filter);
      filter.connect(this.skidGain);
      this.skidGain.connect(master);
      this.skidSrc.start();
    } catch {
      this.ctx = null;
    }
  }

  setEngine(speedRatio, drifting) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedRatio * 190 + (drifting ? 22 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.06);
    this.engineGain.gain.setTargetAtTime(0.05 + speedRatio * 0.075, t, 0.08);
  }

  setSkid(amount) {
    if (!this.ctx || this.muted) return;
    this.skidGain.gain.setTargetAtTime(amount * 0.11, this.ctx.currentTime, 0.05);
  }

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

  fanfare() {
    if (!this.ctx || this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((freq, i) => {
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
