// Ridge Rush GP — sound: everything synthesised with WebAudio, no audio files.
// One job: engine hum, skid, beeps, chimes and the finish fanfare.

export function makeAudio() {
  const audio = {
    ctx: null,
    muted: false,
    engine: null,
    skid: null,
    master: null,
  };

  function ensure() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return audio.ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    audio.ctx = ctx;
    audio.master = ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows speed.
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    osc1.start();
    osc2.start();
    audio.engine = { osc1, osc2, filter, gain };

    // Skid: looped noise through a bandpass.
    const len = ctx.sampleRate * 1;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 850;
    bp.Q.value = 0.8;
    const skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(bp);
    bp.connect(skidGain);
    skidGain.connect(audio.master);
    noise.start();
    audio.skid = { gain: skidGain };
    return ctx;
  }

  function beep(freq, dur, type, vol, when = 0) {
    const ctx = ensure();
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol || 0.25, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(audio.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  return {
    unlock() { ensure(); },
    setMuted(m) {
      audio.muted = m;
      if (audio.master) audio.master.gain.value = m ? 0 : 0.5;
    },
    isMuted() { return audio.muted; },
    // speedRatio 0..1, throttle 0..1
    engine(speedRatio, throttle) {
      const ctx = ensure();
      if (!ctx || !audio.engine) return;
      const rpm = 55 + speedRatio * 165 + throttle * 12;
      audio.engine.osc1.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.05);
      audio.engine.osc2.frequency.setTargetAtTime(rpm * 1.5 + 3, ctx.currentTime, 0.05);
      audio.engine.filter.frequency.setTargetAtTime(500 + speedRatio * 1800, ctx.currentTime, 0.08);
      audio.engine.gain.gain.setTargetAtTime(0.05 + throttle * 0.05 + speedRatio * 0.03, ctx.currentTime, 0.1);
    },
    engineOff() {
      const ctx = audio.ctx;
      if (ctx && audio.engine) audio.engine.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    },
    skid(amount) {
      const ctx = ensure();
      if (!ctx || !audio.skid) return;
      audio.skid.gain.gain.setTargetAtTime(amount * 0.16, ctx.currentTime, 0.06);
    },
    countBeep(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.22);
    },
    checkpoint() {
      beep(660, 0.12, 'sine', 0.2);
      beep(990, 0.18, 'sine', 0.2, 0.09);
    },
    scrape() {
      beep(140, 0.08, 'sawtooth', 0.1);
    },
    click() {
      beep(700, 0.06, 'triangle', 0.18);
    },
    fanfare() {
      const notes = [523, 659, 784, 1047, 784, 1047];
      notes.forEach((f, i) => beep(f, 0.28, 'triangle', 0.25, i * 0.14));
    },
  };
}
