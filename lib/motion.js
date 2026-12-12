import { requestFrame, cancelFrame } from './frame-clock.js';
/** Gravity Motion. No renderer, canvas, document or clock required on import. */
import { Spring } from './physics.js';
export { Spring };

const phaseOf = cycle => Number.isFinite(cycle) ? cycle - Math.floor(cycle) : 0;
const bounded = (value, min, max, fallback) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const waveName = name => typeof name === 'string' && Object.hasOwn(WAVES, name) ? name : 'sine';

/** One cycle is one period, not radians or elapsed seconds. Pulse is 50% duty. */
export const WAVES = Object.freeze({
  sine: cycle => Math.sin(2 * Math.PI * phaseOf(cycle)),
  saw: cycle => 2 * phaseOf(cycle) - 1,
  triangle: cycle => 1 - 4 * Math.abs(phaseOf(cycle) - 0.5),
  pulse: cycle => phaseOf(cycle) < 0.5 ? 1 : -1,
});

export function sampleWave(shape, cycle) {
  return WAVES[waveName(shape)](cycle);
}

export function normalizeMotion(options = {}) {
  const { waveform, frequency, amplitude, viscosity, elasticity, quality, axis } = options ?? {};
  return {
    waveform: waveName(waveform),
    frequency: bounded(frequency, 0.1, 8, 1),
    amplitude: bounded(amplitude, 0, 100, 24),
    viscosity: bounded(viscosity, 0, 1, 0.55),
    elasticity: bounded(elasticity, 0, 1, 0.65),
    quality: ['auto','full','eco','static'].includes(quality) ? quality : 'auto',
    axis: axis === 'x' ? 'x' : 'y',
  };
}

/**
 * Animate an element's individual CSS translate or drive any renderer through
 * a callback. Only running, visible time counts. Changing settings keeps the
 * instantaneous position, velocity and cycle phase. Static means neutral.
 */
export function createMotion(target, options = {}) {
  const sink = typeof target === 'function' ? target : null;
  const element = sink ? null : target;
  if (!sink && !element?.style) throw new TypeError('Expected an element or a motion callback');
  const doc = element?.ownerDocument ?? globalThis.document;
  const win = doc?.defaultView ?? globalThis;
  const raf = typeof win.requestAnimationFrame === 'function';
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const original = element?.style.translate;
  const spring = new Spring();
  let config = normalizeMotion(options);
  let frame = null, last = null, written = null;
  let running = false, disposed = false, visible = true;
  let phase = 0, time = 0;
  let slowFrames = 0, slowDevice = false;

  function quality() {
    if (!raf || reduced?.matches) return 'static';
    if (config.quality !== 'auto') return config.quality;
    return slowDevice || win.navigator?.connection?.saveData ? 'eco' : 'full';
  }

  function cancel() {
    if (raf && frame !== null) cancelFrame(win,frame);
    frame = null;
    last = null;
  }

  function schedule() {
    if (!running || disposed || !visible || doc?.hidden || frame !== null) return;
    if (raf) {
      frame = requestFrame(win,update);
    } else {
      // SSR / tests without a live clock: one neutral frame, no timer loop.
      const id = frame = {};
      queueMicrotask(() => { if (frame === id) update(0); });
    }
  }

  function update(now) {
    frame = null;
    if (!running || disposed || !visible || doc?.hidden) return;
    const mode = quality();
    const elapsed = last == null ? 0 : Math.max(0, now - last);
    if (mode === 'eco' && last != null && elapsed < 1000 / 30 - 0.5) {
      schedule();
      return;
    }
    const dt = mode === 'static' ? 0 : bounded(elapsed / 1000, 0, 0.125, 0);
    last = now;
    if (config.quality === 'auto' && mode === 'full' && elapsed > 0) {
      slowFrames = elapsed > 24 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames >= 12) slowDevice = true;
    }

    if (mode === 'static') {
      spring.snap(0);
    } else {
      const { waveform, amplitude, frequency, viscosity, elasticity } = config;
      const wave = WAVES[waveform];
      // Midpoint sample the moving drive before applying each exact spring
      // step. Even at 8 Hz and 30 fps this resolves 30 slices per period.
      const steps = Math.max(1, Math.ceil(dt * 240 - 1e-8));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        spring.target = amplitude * wave(phase + (i + 0.5) * frequency * h);
        spring.step(h, elasticity, viscosity);
      }
      phase = phaseOf(phase + dt * frequency);
      // Avoid accumulating a floating-point slip at the saw/pulse seams.
      if (1 - phase < 1e-12 || phase < 1e-12) phase = 0;
      if (Math.abs(phase - 0.5) < 1e-12) phase = 0.5;
      spring.target = amplitude * wave(phase);
      time += dt;
    }
    const {value, velocity, target: drive} = spring;
    if (sink) {
      sink({value, velocity, target: drive, phase, time, dt, quality: mode});
    } else {
      const pixels = value.toFixed(4) + 'px';
      element.style.translate = config.axis === 'x' ? pixels + ' 0px' : '0px ' + pixels;
      written = element.style.translate;
    }
    if (mode !== 'static' && (config.amplitude || velocity || value)) schedule();
    else last = null;
  }

  function wake() {
    cancel();
    schedule();
  }
  const observer = element && win.IntersectionObserver
    ? new win.IntersectionObserver(entries => {
        visible = entries[entries.length - 1].isIntersecting;
        wake();
      }) : null;
  observer?.observe(element);
  doc?.addEventListener('visibilitychange', wake);
  reduced?.addEventListener('change', wake);

  function start() {
    if (disposed || running) return;
    running = true;
    schedule();
  }
  function pause() {
    running = false;
    cancel();
  }
  function set(patch) {
    if (disposed) return;
    const previous = config.quality;
    config = normalizeMotion({...config,...patch});
    if (previous !== config.quality) {
      slowDevice = false;
      slowFrames = 0;
      cancel();
    }
    schedule();
  }
  function destroy() {
    if (disposed) return;
    disposed = true;
    pause();
    observer?.disconnect();
    doc?.removeEventListener('visibilitychange', wake);
    reduced?.removeEventListener('change', wake);
    // Don't erase a newer translate owned by the consumer.
    if (element && written !== null && element.style.translate === written) {
      element.style.translate = original ?? '';
    }
  }
  if (options?.autoplay !== false) start();
  return { get settings() { return {...config}; }, set, start, pause, destroy };
}
