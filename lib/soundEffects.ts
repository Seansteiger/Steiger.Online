let soundEnabled = true;
let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (!soundEnabled || typeof window === 'undefined') {
    return null;
  }

  try {
    if (!audioCtx) {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) {
        return null;
      }
      audioCtx = new AudioContextCtor();
    }

    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {
        // Ignore autoplay rejection; next user gesture will unlock audio.
      });
    }

    return audioCtx.state === 'running' ? audioCtx : null;
  } catch {
    return null;
  }
}

function safePlay(fn: (ctx: AudioContext, now: number) => void): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    fn(ctx, ctx.currentTime);
  } catch {
    // Never throw from optional UI sound effects.
  }
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

/**
 * Swirling sci-fi frequency sweep paired with a soft sub-bass pulse.
 */
export function playPortalOpen(): void {
  safePlay((ctx, now) => {
    const duration = 0.65;

    // Sub pulse
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(110, now);
    subOsc.frequency.exponentialRampToValueAtTime(52, now + 0.45);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.14, now + 0.06);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    subOsc.connect(subGain).connect(ctx.destination);
    subOsc.start(now);
    subOsc.stop(now + 0.58);

    // Swirling harmonic sweep
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(5, now);
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + duration * 0.65);
    filter.frequency.exponentialRampToValueAtTime(520, now + duration);

    const sweepOscA = ctx.createOscillator();
    const sweepOscB = ctx.createOscillator();
    const sweepGain = ctx.createGain();

    sweepOscA.type = 'triangle';
    sweepOscB.type = 'sine';
    sweepOscA.frequency.setValueAtTime(220, now);
    sweepOscA.frequency.exponentialRampToValueAtTime(660, now + duration * 0.7);
    sweepOscB.frequency.setValueAtTime(330, now);
    sweepOscB.frequency.exponentialRampToValueAtTime(990, now + duration * 0.7);

    sweepGain.gain.setValueAtTime(0.0001, now);
    sweepGain.gain.linearRampToValueAtTime(0.065, now + 0.08);
    sweepGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    sweepOscA.connect(filter);
    sweepOscB.connect(filter);
    filter.connect(sweepGain).connect(ctx.destination);

    sweepOscA.start(now);
    sweepOscB.start(now);
    sweepOscA.stop(now + duration + 0.02);
    sweepOscB.stop(now + duration + 0.02);
  });
}

/**
 * Smooth airy swoosh transition for portal warping between views.
 */
export function playPortalWarp(): void {
  safePlay((ctx, now) => {
    const duration = 0.42;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.2, now);
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(1900, now + duration * 0.45);
    filter.frequency.exponentialRampToValueAtTime(320, now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + duration * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + duration + 0.02);
  });
}

/**
 * Crisp ~35ms tactile Apple-style UI tick.
 */
export function playClick(): void {
  safePlay((ctx, now) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.028);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  });
}

/**
 * Gentle glassy two-note ascending chime when opening a modal.
 */
export function playModalOpen(): void {
  safePlay((ctx, now) => {
    const notes = [523.25, 783.99]; // C5 -> G5
    notes.forEach((freq, i) => {
      const start = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  });
}

/**
 * Gentle glassy two-note descending chime when closing a modal.
 */
export function playModalClose(): void {
  safePlay((ctx, now) => {
    const notes = [659.25, 440]; // E5 -> A4
    notes.forEach((freq, i) => {
      const start = now + i * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.045, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  });
}

/**
 * Friendly warm pop chord for Neo greetings and character gestures.
 */
export function playGestureChime(): void {
  safePlay((ctx, now) => {
    const chord = [440, 554.37, 659.25]; // A major triad (warm & welcoming)
    chord.forEach((freq, i) => {
      const start = now + i * 0.032;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 0.98, start);
      osc.frequency.exponentialRampToValueAtTime(freq, start + 0.025);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.038, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  });
}
