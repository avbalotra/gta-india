import type { SurfaceType } from '../state/worldState';

export interface AudioFrameInput {
  rpmNorm: number; // 0..1
  speedNorm: number; // 0..1
  throttle: number; // -1..1
  lateralSlip: number; // m/s abs
  isDrifting: boolean;
  isHardBraking: boolean;
  isBoosting: boolean;
  didShiftUp: boolean;
  surface: SurfaceType;
}

// Lightweight zero-asset procedural Web Audio engine:
// - Dual-oscillator sports coupe exhaust + sub harmonic + throttle-reactive lowpass
// - Bandpass-filtered tire screech noise on asphalt drift / hard braking
// - Soft lowpass gravel/dust brush off-road
// - Filtered jet whoosh + rising turbo harmonic on Nitro Boost
// - Subtle crisp upshift chime/pop on gear changes
export class VehicleAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private turboGain: GainNode | null = null;

  private screechFilterA: BiquadFilterNode | null = null;
  private screechFilterB: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private dirtFilter: BiquadFilterNode | null = null;
  private dirtGain: GainNode | null = null;
  private boostFilter: BiquadFilterNode | null = null;
  private boostGain: GainNode | null = null;

  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private hornFreqs: [number, number] = [410, 515];
  private ambientVolume = 0.025;
  private ambientFilterHz = 240;

  private noiseSources: AudioBufferSourceNode[] = [];
  private muted = false;
  private initialized = false;
  private disposed = false;

  public unlock() {
    if (this.disposed) return;
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // --- Engine Synth (warm sporty inline-6/V6 tone) ---
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 260;
      engineFilter.Q.value = 2.6;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.08;

      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 62;

      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 124;

      const oscBGain = ctx.createGain();
      oscBGain.gain.value = 0.45;

      oscA.connect(engineFilter);
      oscB.connect(oscBGain);
      oscBGain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      // Subtle turbo spool harmonic
      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 480;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turboOsc.connect(turboGain);
      turboGain.connect(master);

      oscA.start();
      oscB.start();
      turboOsc.start();

      this.engineOscA = oscA;
      this.engineOscB = oscB;
      this.turboOsc = turboOsc;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;
      this.turboGain = turboGain;

      // Shared 2-second looping white noise buffer for screech, dirt brush & boost jet
      const sampleRate = ctx.sampleRate;
      const bufferLen = sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufferLen, sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // --- Tire Screech (dual resonant bandpass for authentic rubber chirp) ---
      const screechSrc = ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;

      const screechFilterA = ctx.createBiquadFilter();
      screechFilterA.type = 'bandpass';
      screechFilterA.frequency.value = 1120;
      screechFilterA.Q.value = 5.5;

      const screechFilterB = ctx.createBiquadFilter();
      screechFilterB.type = 'bandpass';
      screechFilterB.frequency.value = 2280;
      screechFilterB.Q.value = 4.2;

      const screechGain = ctx.createGain();
      screechGain.gain.value = 0;

      screechSrc.connect(screechFilterA);
      screechSrc.connect(screechFilterB);
      screechFilterA.connect(screechGain);
      screechFilterB.connect(screechGain);
      screechGain.connect(master);
      screechSrc.start();

      // --- Off-road Gravel / Dust Brush ---
      const dirtSrc = ctx.createBufferSource();
      dirtSrc.buffer = noiseBuf;
      dirtSrc.loop = true;

      const dirtFilter = ctx.createBiquadFilter();
      dirtFilter.type = 'bandpass';
      dirtFilter.frequency.value = 340;
      dirtFilter.Q.value = 0.85;

      const dirtGain = ctx.createGain();
      dirtGain.gain.value = 0;

      dirtSrc.connect(dirtFilter);
      dirtFilter.connect(dirtGain);
      dirtGain.connect(master);
      dirtSrc.start();

      // --- Nitro Boost Whoosh ---
      const boostSrc = ctx.createBufferSource();
      boostSrc.buffer = noiseBuf;
      boostSrc.loop = true;

      const boostFilter = ctx.createBiquadFilter();
      boostFilter.type = 'bandpass';
      boostFilter.frequency.value = 620;
      boostFilter.Q.value = 1.4;

      const boostGain = ctx.createGain();
      boostGain.gain.value = 0;

      boostSrc.connect(boostFilter);
      boostFilter.connect(boostGain);
      boostGain.connect(master);
      boostSrc.start();

      // --- Subtle City Ambient Bed (tuned strictly by active CityPack.audio!) ---
      const ambSrc = ctx.createBufferSource();
      ambSrc.buffer = noiseBuf;
      ambSrc.loop = true;

      const ambFilter = ctx.createBiquadFilter();
      ambFilter.type = 'lowpass';
      ambFilter.frequency.value = this.ambientFilterHz;
      ambFilter.Q.value = 0.6;

      const ambGain = ctx.createGain();
      ambGain.gain.value = this.ambientVolume;

      ambSrc.connect(ambFilter);
      ambFilter.connect(ambGain);
      ambGain.connect(master);
      ambSrc.start();

      this.ambientFilter = ambFilter;
      this.ambientGain = ambGain;
      this.screechFilterA = screechFilterA;
      this.screechFilterB = screechFilterB;
      this.screechGain = screechGain;
      this.dirtFilter = dirtFilter;
      this.dirtGain = dirtGain;
      this.boostFilter = boostFilter;
      this.boostGain = boostGain;
      this.noiseSources = [screechSrc, dirtSrc, boostSrc, ambSrc];

      this.initialized = true;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Fail gracefully in restricted audio environments
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
  }

  public setCityAudioProfile(profile: {
    ambientVolume: number;
    ambientFilterHz: number;
    hornFreqA: number;
    hornFreqB: number;
  }) {
    this.ambientVolume = profile.ambientVolume;
    this.ambientFilterHz = profile.ambientFilterHz;
    this.hornFreqs = [profile.hornFreqA, profile.hornFreqB];
    if (this.ctx && this.ambientFilter && this.ambientGain) {
      this.ambientFilter.frequency.setTargetAtTime(profile.ambientFilterHz, this.ctx.currentTime, 0.25);
      this.ambientGain.gain.setTargetAtTime(profile.ambientVolume, this.ctx.currentTime, 0.25);
    }
  }

  public isMuted() {
    return this.muted;
  }

  public playShiftChime(isBoosted = false) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    const base = isBoosted ? 420 : 280;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.09);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  // Punchy synthesized collision impact thud + brief crunch noise burst
  public playCollisionThud(intensity = 0.6) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const lvl = Math.min(1, Math.max(0.18, intensity));

    // Low body punch oscillator
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115 + lvl * 35, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.45 * lvl, now + 0.012);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);

    // Metallic crunch transient
    const bufLen = Math.floor(this.ctx.sampleRate * 0.12);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.28));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 620 + lvl * 480;
    filter.Q.value = 1.2;
    const ng = this.ctx.createGain();
    ng.gain.value = 0.28 * lvl;
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.masterGain);
    noise.start(now);
  }

  // Cheerful iconic dual-tone Indian car horn ("pa-paaan!")
  public playHorn() {
    this.unlock();
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    const freqs = this.hornFreqs; // tuned by active CityPack.audio

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 920;
    filter.Q.value = 1.3;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    // Crisp short toot + brief expressive follow beep
    env.gain.linearRampToValueAtTime(0.18, now + 0.018);
    env.gain.setValueAtTime(0.17, now + 0.13);
    env.gain.exponentialRampToValueAtTime(0.002, now + 0.17);
    env.gain.linearRampToValueAtTime(0.21, now + 0.21);
    env.gain.setValueAtTime(0.19, now + 0.36);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

    filter.connect(env);
    env.connect(this.masterGain);

    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.46);
    }
  }

  // Crisp ascending coin arpeggio for ₹ pickups & mission checkpoints
  public playPickupChime() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [660, 880, 1175];
    notes.forEach((freq, i) => {
      const t = now + i * 0.045;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.16);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  // Celebratory chord fanfare on mission complete / wanted escape, soft drop on fail
  public playMissionResult(success: boolean) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = success ? [523, 659, 784, 1046] : [330, 294, 220];
    notes.forEach((freq, i) => {
      const t = now + i * (success ? 0.075 : 0.12);
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = success ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(success ? 0.13 : 0.08, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.28);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  // Quick police siren blip when wanted level increases
  public playPoliceBlip() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.linearRampToValueAtTime(1060, now + 0.14);
    osc.frequency.linearRampToValueAtTime(680, now + 0.28);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public update(input: AudioFrameInput) {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const load = input.throttle !== 0 ? 1 : 0.4;
    const baseFreq = 52 + input.rpmNorm * 145 + input.speedNorm * 34 + (input.isBoosting ? 24 : 0);

    this.engineOscA?.frequency.setTargetAtTime(baseFreq, now, 0.055);
    this.engineOscB?.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.055);
    this.engineFilter?.frequency.setTargetAtTime(
      210 + input.rpmNorm * 880 * load + (input.isBoosting ? 550 : 0),
      now,
      0.06
    );
    this.engineGain?.gain.setTargetAtTime(
      0.055 + input.rpmNorm * 0.12 + (input.throttle !== 0 ? 0.04 : 0) + (input.isBoosting ? 0.05 : 0),
      now,
      0.06
    );

    // Turbo whine ramps softly near redline & boost
    const turboLevel = input.isBoosting ? 0.065 : Math.max(0, input.rpmNorm - 0.65) * 0.06;
    this.turboOsc?.frequency.setTargetAtTime(520 + input.rpmNorm * 820 + (input.isBoosting ? 360 : 0), now, 0.08);
    this.turboGain?.gain.setTargetAtTime(turboLevel, now, 0.07);

    // Tire screech on asphalt when sliding sideways or hard braking
    const onAsphalt = input.surface === 'asphalt';
    const slipIntensity = Math.min(1, Math.max(0, (input.lateralSlip - 3.0) / 11));
    const screechTarget =
      onAsphalt && (input.isDrifting || input.isHardBraking)
        ? Math.max(input.isHardBraking ? 0.08 : 0, slipIntensity * 0.19)
        : 0;
    this.screechFilterA?.frequency.setTargetAtTime(1020 + input.speedNorm * 360, now, 0.06);
    this.screechFilterB?.frequency.setTargetAtTime(2100 + slipIntensity * 420, now, 0.06);
    this.screechGain?.gain.setTargetAtTime(screechTarget, now, 0.05);

    // Off-road loose gravel/dust brush sound
    const dirtTarget = !onAsphalt ? Math.min(0.16, input.speedNorm * 0.14 + slipIntensity * 0.08) : 0;
    this.dirtFilter?.frequency.setTargetAtTime(260 + input.speedNorm * 380, now, 0.07);
    this.dirtGain?.gain.setTargetAtTime(dirtTarget, now, 0.06);

    // Nitro Boost jet whoosh
    this.boostFilter?.frequency.setTargetAtTime(540 + input.speedNorm * 950, now, 0.08);
    this.boostGain?.gain.setTargetAtTime(input.isBoosting ? 0.2 : 0, now, 0.06);

    if (input.didShiftUp) {
      this.playShiftChime(input.isBoosting);
    }
  }

  public dispose() {
    this.disposed = true;
    try {
      this.engineOscA?.stop();
      this.engineOscB?.stop();
      this.turboOsc?.stop();
      this.noiseSources.forEach((s) => s.stop());
      this.noiseSources = [];
      void this.ctx?.close().catch(() => {});
    } catch {
      // Ignore already-stopped nodes
    }
    this.ctx = null;
    this.initialized = false;
  }
}
