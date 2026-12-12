/** Scalar helpers shared by the demo and embedded field components. */
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
const limit = (n, min, max) => Math.min(max, Math.max(min, n));
const unit = (n, fallback = 0.55) => limit(finite(n, fallback), 0, 1);
const timeStep = (dt) => limit(finite(dt), 0, 0.1);
const smoothstep = (lo, hi, value) => {
  const x = limit((value - lo) / (hi - lo), 0, 1);
  return x * x * (3 - 2 * x);
};

/**
 * Unit-mass damped spring with an exact time step for a fixed target.
 * `dtSeconds` is elapsed time, not a frame count. Very long pauses are clamped
 * so hidden-tab resumption cannot advance an interaction by several seconds.
 */
export class Spring {
  constructor(value = 0) {
    this.snap(value);
  }

  snap(value) {
    this.value = this.target = finite(value);
    this.velocity = 0;
    return this.value;
  }

  step(dtSeconds, elasticity = 0.55, viscosity = 0.55) {
    const dt = timeStep(dtSeconds);
    this.target = finite(this.target, this.value);
    const x = finite(this.value - this.target);
    const v = finite(this.velocity);
    if (!dt) return this.value;

    const w = 7 + 21 * unit(elasticity);
    const alpha = w * (0.25 + 1.15 * unit(viscosity));
    const decay = Math.exp(-alpha * dt);
    const disc = w * w - alpha * alpha;
    let c = 1;
    let s = dt;
    if (disc > 1e-8) {
      const q = Math.sqrt(disc);
      c = Math.cos(q * dt);
      s = Math.sin(q * dt) / q;
    } else if (disc < -1e-8) {
      const q = Math.sqrt(-disc);
      c = Math.cosh(q * dt);
      s = Math.sinh(q * dt) / q;
    }
    const position = decay * (x * c + (v + alpha * x) * s);
    const velocity = decay * (v * c - (alpha * v + w * w * x) * s);
    if (Math.abs(position) < 1e-4 && Math.abs(velocity) < 1e-3) {
      this.value = this.target;
      this.velocity = 0;
    } else {
      this.value = this.target + position;
      this.velocity = velocity;
    }
    return this.value;
  }
}

function anchor(value, fallback) {
  return [finite(value?.[0], fallback[0]), finite(value?.[1], fallback[1])];
}

/**
 * Two magnetic surfaces in stage-local pixels. The caller owns anchor positions
 * and pointer capture; the pair owns displacement, release inertia and bond.
 * Radius is the approximate half-width of a glass surface. The bond represents
 * how much the optical renderer should join the two surfaces.
 */
export class FieldPair {
  constructor() {
    this.offset = [[new Spring(), new Spring()], [new Spring(), new Spring()]];
    this.bond = new Spring();
    this.initialized = false;
    this.dragging = null;
  }

  step(dtSeconds, {
    a,
    b,
    pointer = null,
    attraction = 0.55,
    viscosity = 0.55,
    elasticity = 0.55,
    radius = 72,
    dragging = null,
  } = {}) {
    const dt = timeStep(dtSeconds);
    const pull = unit(attraction);
    const r = Math.max(1, finite(radius, 72));
    const rests = [
      anchor(a, [this.offset[0][0].value, this.offset[0][1].value]),
      anchor(b, [this.offset[1][0].value, this.offset[1][1].value]),
    ];
    const dx = rests[1][0] - rests[0][0];
    const dy = rests[1][1] - rests[0][1];
    const distance = Math.hypot(dx, dy);
    const reach = 2.85 * r + 1.25 * r * pull;
    const active = dragging === 0 || dragging === 1 ? dragging : null;
    // Attraction pulls only a bounded fraction of the incoming separation.
    // Once centers overlap voluntarily, there is nothing to normalize.
    const influence = (1 - smoothstep(0.9 * r, reach, distance)) * pull;
    const shift = Math.min(0.21 * r, distance * 0.27) * influence;
    const dirX = distance > 1e-6 ? dx / distance : 0;
    const dirY = distance > 1e-6 ? dy / distance : 0;
    const cursor = pointer && Number.isFinite(pointer[0]) && Number.isFinite(pointer[1]) ? pointer : null;

    for (let i = 0; i < 2; i++) {
      const springs = this.offset[i];
      const origin = rests[i];
      const direction = i === 0 ? 1 : -1;
      const magnitude = active === i ? 0 : shift * (active === null ? 1 : 1.35);
      let tx = origin[0] + direction * dirX * magnitude;
      let ty = origin[1] + direction * dirY * magnitude;
      if (cursor && active !== i && pull > 0) {
        const px = cursor[0] - origin[0];
        const py = cursor[1] - origin[1];
        const pd = Math.hypot(px, py);
        // Keep hover influence much weaker than drag and pair attraction.
        const gain = (1 - smoothstep(0, 2.7 * r, pd)) * pull * 0.115;
        tx += gain * px;
        ty += gain * py;
      }

      [tx, ty].forEach((value, axis) => {
        const spring = springs[axis];
        if (!this.initialized) {
          spring.snap(value);
        } else if (active === i) {
          const velocity = dt > 1e-5 ? limit((value - spring.value) / dt, -13 * r, 13 * r) : 0;
          const previous = this.dragging === i ? spring.velocity : 0;
          spring.snap(value);
          spring.velocity = previous + (velocity - previous) * (1 - Math.exp(-24 * dt));
        } else {
          spring.target = value;
          spring.step(dt, elasticity, viscosity);
        }
      });
    }

    const outA = this.offset[0].map((spring) => spring.value);
    const outB = this.offset[1].map((spring) => spring.value);
    const actual = Math.hypot(outB[0] - outA[0], outB[1] - outA[1]);
    const bondTarget = (1 - smoothstep(1.05 * r, (2.05 + 0.82 * pull) * r, actual)) * (0.3 + 0.7 * pull);
    if (!this.initialized) this.bond.snap(bondTarget);
    this.initialized = true;
    this.dragging = active;
    this.bond.target = bondTarget;
    return { a: outA, b: outB, bond: unit(this.bond.step(dt, elasticity, Math.max(unit(viscosity), 0.6)), 0) };
  }
}

/** Short-lived ripple emitters in stage-local pixels and monotonic seconds. */
export class WaveField {
  constructor({ maxWaves = 8, lifetime = 1.35 } = {}) {
    this.maxWaves = Math.round(limit(finite(maxWaves, 8), 1, 24));
    this.lifetime = limit(finite(lifetime, 1.35), 0.1, 5);
    this.waves = [];
  }

  emit(x, y, now, strength = 1) {
    if (![x, y, now].every(Number.isFinite)) return;
    this.active(now);
    this.waves.push({ x, y, born: now, strength: unit(strength, 1) });
    if (this.waves.length > this.maxWaves) this.waves.shift();
  }

  active(now) {
    while (this.waves.length && now - this.waves[0].born >= this.lifetime) this.waves.shift();
    return this.waves;
  }
}
