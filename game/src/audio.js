// All sound is synthesized with WebAudio oscillators and filtered noise: no audio files,
// no network. Created lazily on the first user gesture so browsers allow it.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdLevel = 0;
  let crowdNodes = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      return false;
    }
    return true;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure()) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // Sound is garnish: a failure here never stops the game.
    }
  }

  /** Looping filtered noise at a low level: the crowd murmur underneath play. */
  function startCrowd() {
    if (!ensure() || crowdNodes) return;
    try {
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 500;
      filter.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.value = 0.012;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
      crowdNodes = { gain };
    } catch {
      crowdNodes = null;
    }
  }

  /** The crowd swells for a moment, then settles back to the murmur. */
  function cheer(big) {
    if (!ensure()) return;
    startCrowd();
    try {
      if (crowdNodes) {
        const now = ctx.currentTime;
        crowdNodes.gain.gain.cancelScheduledValues(now);
        crowdNodes.gain.gain.setValueAtTime(crowdNodes.gain.gain.value, now);
        crowdNodes.gain.gain.linearRampToValueAtTime(big ? 0.22 : 0.08, now + 0.25);
        crowdNodes.gain.gain.exponentialRampToValueAtTime(0.012, now + (big ? 3.2 : 1.4));
      }
      // A rising whistle of excitement over the noise.
      tone(880, 0.5, 'sine', 0.05, 1320);
    } catch {
      // Ignore.
    }
  }

  return {
    /** Call from any user gesture; also starts the crowd murmur. */
    unlock() {
      if (ensure()) {
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        startCrowd();
      }
    },
    kick(power) {
      tone(150 + power * 120, 0.09, 'sine', 0.35, 55);
      tone(900, 0.05, 'triangle', 0.08, 300);
    },
    bounce() {
      tone(220, 0.05, 'sine', 0.12, 110);
    },
    whistle(times) {
      for (let i = 0; i < times; i += 1) {
        setTimeout(() => tone(2350, times > 1 && i === times - 1 ? 0.7 : 0.28, 'square', 0.07), i * 340);
      }
    },
    goal() {
      cheer(true);
      // A little goal jingle: C E G C up.
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.16), i * 110));
    },
    save() {
      cheer(false);
      tone(660, 0.15, 'triangle', 0.12, 440);
    },
    setCrowd(level) {
      crowdLevel = level;
      if (crowdNodes) crowdNodes.gain.gain.value = 0.012 + crowdLevel * 0.02;
    },
  };
}
