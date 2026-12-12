import { Spring } from './physics.js';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
const unit = n => clamp(finite(n, 0.55), 0, 1);
const axes = ['x', 'y', 'width', 'height', 'radius', 'rotation'];
const falloff = t => {
  t = clamp(t, 0, 1);
  return 1 - t * t * (3 - 2 * t);
};

function geometry(shape) {
  const width = Math.max(0, finite(shape.width));
  const height = Math.max(0, finite(shape.height));
  const radius = clamp(finite(shape.radius), 0, Math.min(width, height) / 2);
  const goal = { ...shape, x: finite(shape.x), y: finite(shape.y), width, height,
    radius, rotation: finite(shape.rotation) };
  if (shape.vertices) {
    goal.vertices = shape.vertices.map(([x, y]) => [clamp(finite(x), 0, 1), clamp(finite(y), 0, 1)]);
  }
  return goal;
}

// Rounded boxes are inner rectangles swept by a disk. Projection on each
// box axis approximates their closest gap; polygons use their local envelope.
// This avoids sphere-sized hit areas on long, thin controls.
function envelope(s) {
  if (s.vertices?.length) s = { ...s, radius: 0 };
  const c = Math.abs(Math.cos(s.rotation)), d = Math.abs(Math.sin(s.rotation));
  const a = s.width / 2 - s.radius, b = s.height / 2 - s.radius;
  return { ...s, a, b, rx: a*c + b*d + s.radius, ry: a*d + b*c + s.radius,
    scale: clamp(Math.min(s.width, s.height) / 2, 1, 100) };
}

function separation(a, b, dx, dy) {
  const c = Math.cos(a.rotation), s = Math.sin(a.rotation);
  const u = Math.abs(Math.cos(a.rotation - b.rotation));
  const v = Math.abs(Math.sin(a.rotation - b.rotation));
  return Math.max(Math.abs(dx*c + dy*s) - a.a - b.a*u - b.b*v,
    Math.abs(dy*c - dx*s) - a.b - b.b*u - b.a*v) - a.radius - b.radius;
}

function coupling(a, b) {
  if ((a.group ?? 0) !== (b.group ?? 0) || a.group < 0 ||
      !a.width || !b.width || !a.height || !b.height) return 0;
  const dx = b.x - a.x, dy = b.y - a.y;
  const reach = 20 + 1.65 * Math.min(a.scale, b.scale);
  if (Math.abs(dx) >= a.rx + b.rx + reach || Math.abs(dy) >= a.ry + b.ry + reach) return 0;
  const gap = Math.max(separation(a, b, dx, dy), separation(b, a, dx, dy));
  return falloff(gap / reach);
}

function constrain(value, start, extent, half) {
  if (!Number.isFinite(extent)) return value;
  const center = finite(start) + extent / 2;
  const margin = Math.max(0, extent / 2 - half);
  return clamp(value, center - margin, center + margin);
}

// The 0.1 spring solves a constant target analytically. Split long frames
// rather than losing all time beyond its 100 ms safety limit.
function advance(spring, target, dt, elasticity, viscosity, tolerance = 0.01) {
  spring.target = target;
  if (spring.value === target && spring.velocity === 0) return false;
  for (let t = dt; t > 1e-10; t -= 0.1) spring.step(t, elasticity, viscosity);
  if (Math.abs(spring.value - target) < tolerance && Math.abs(spring.velocity) < tolerance * 10) {
    spring.snap(target);
    return false;
  }
  return true;
}

function outlineChanged(a, b) {
  return a?.length !== b?.length ||
    a?.some(([x,y], i) => x !== b[i][0] || y !== b[i][1]);
}

const vertexSprings = points => points.map(([x,y]) => [new Spring(x),new Spring(y)]);
const position = ([x,y]) => [x.value,y.value];
const distance = ([x,y], [u,v]) => (x-u)**2 + (y-v)**2;

// Equalize vertex counts by bisecting edges. Every old corner survives, so
// even on the first frame a triangle can become a hexagon without popping.
function subdivide(points, count) {
  const out = points.slice();
  while (out.length < count) {
    let index = 0, longest = -1;
    for (let i=0; i<out.length; i++) {
      const length = distance(out[i],out[(i+1) % out.length]);
      if (length > longest) { longest = length; index = i; }
    }
    const [x,y] = out[index], [u,v] = out[(index+1) % out.length];
    out.splice(index+1, 0, [(x+u)/2,(y+v)/2]);
  }
  return out;
}

function winding(points) {
  return Math.sign(points.reduce((sum,[x,y],i) => {
    const [u,v] = points[(i+1) % points.length];
    return sum + x*v - y*u;
  },0));
}

function morph(item, goal) {
  if (!item.vertices.length || !goal.length) {
    item.vertices = vertexSprings(goal);
    item.outline = goal;
    return;
  }
  const current = item.vertices.map(position);
  if (current.length < goal.length) {
    item.vertices = vertexSprings(subdivide(current, goal.length));
  }
  item.outline = subdivide(goal, item.vertices.length);
  // Align winding and choose the least-travel cyclic correspondence. A path
  // whose author merely changed the first vertex should not fold inwards.
  if (winding(current) !== winding(goal)) item.vertices.reverse();
  let cost = Infinity, seam = 0;
  for (let i=0; i<item.vertices.length; i++) {
    const travel = item.outline.reduce((sum,point,j) =>
      sum + distance(point,position(item.vertices[(i+j) % item.vertices.length])),0);
    if (travel < cost) { cost = travel; seam = i; }
  }
  item.vertices = item.vertices.slice(seam).concat(item.vertices.slice(0,seam));
}

function body(goal) {
  const springs = {};
  for (const key of axes) springs[key] = new Spring(goal[key]);
  return { goal, springs, press: new Spring(), stretching: new Spring(), vertices: [] };
}

/**
 * Stage-local CSS pixels; dt in seconds; angles in radians. Owners supply
 * undistorted layout anchors in sync(), including the captured drag position.
 * Never use the last animated output as the next layout anchor.
 */
export class MaterialPhysics {
  constructor(options = {}) {
    this.options = { ...options };
    this.clear();
  }

  clear() {
    this.bodies = new Map();
    this.dragging = null;
    this.moving = false;
  }

  get active() { return this.moving; }

  sync(shapes) {
    const next = new Map();
    for (const raw of shapes) {
      if (next.has(raw.id)) throw new TypeError('Duplicate material id: ' + raw.id);
      const goal = geometry(raw);
      const state = this.bodies.get(goal.id);
      const item = state || body(goal);
      if (outlineChanged(state?.goal.vertices, goal.vertices)) {
        morph(item, goal.vertices ?? []);
        this.moving = true;
      }
      if (!state || item.goal.group !== goal.group || item.goal.workActivity !== goal.workActivity ||
          axes.some(k => item.goal[k] !== goal[k])) this.moving = true;
      item.goal = goal;
      next.set(goal.id, item);
    }
    if (this.bodies.size !== next.size) this.moving = true;
    this.bodies = next;
    if (!next.size) this.clear();
  }

  /** Velocity impulse in px/s. Share at most 42% with close neighbours.
   * Use sampled geometry here, not a future position during a layout morph. */
  kick(id, vx, vy) {
    const source = this.bodies.get(id);
    vx = finite(vx);
    vy = finite(vy);
    if (!source || (!vx && !vy)) return;
    const origin = envelope(source.sample || source.goal);
    const neighbours = [];
    let total = 0;
    for (const item of this.bodies.values()) {
      if (source === item) continue;
      const gain = coupling(origin, envelope(item.sample || item.goal));
      if (gain > 0) {
        neighbours.push([item, gain]);
        total += gain;
      }
    }
    const shared = 0.42 * total / (1 + total);
    const impulse = Math.min(1, 15 * origin.scale / Math.hypot(vx, vy));
    const apply = (item, weight) => {
      const cap = 16 * envelope(item.goal).scale;
      const {x, y} = item.springs;
      x.velocity = clamp(x.velocity + vx * impulse * weight, -cap, cap);
      y.velocity = clamp(y.velocity + vy * impulse * weight, -cap, cap);
    };
    apply(source, 1 - shared);
    for (const [item, gain] of neighbours) apply(item, shared * gain / total);
    this.moving = true;
  }

  step(dt, options = {}) {
    // Drop stale momentum after an extended background suspension.
    dt = clamp(finite(dt), 0, 10);
    const settings = { ...this.options, ...options };
    const attraction = unit(settings.attraction);
    const viscosity = unit(settings.viscosity);
    const elasticity = unit(settings.elasticity);
    const { pointer, dragging = null, pressed = null, bounds } = settings;
    const items = Array.from(this.bodies.values());
    const anchors = items.map(({goal}) => ({...envelope(goal), tx: 0, ty: 0}));
    // Sum forces on the same immutable pose before integrating: registration
    // order must not transfer energy or cause a non-resting feedback loop.
    for (let i = 0; attraction && i < anchors.length; i++) {
      const a = anchors[i];
      for (let j = i + 1; j < anchors.length; j++) {
        const b = anchors[j];
        const gain = coupling(a, b) * attraction;
        if (!gain) continue;
        const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
        if (distance < 1e-6) continue;
        const dragGain = a.id === dragging || b.id === dragging ? 1.4 : 1;
        const pull = gain * dragGain * Math.min(0.25, 0.22 * Math.min(a.scale, b.scale) / distance);
        a.tx += dx * pull;
        a.ty += dy * pull;
        b.tx -= dx * pull;
        b.ty -= dy * pull;
      }
      if (Number.isFinite(pointer?.[0]) && Number.isFinite(pointer?.[1])) {
        const dx = pointer[0] - a.x, dy = pointer[1] - a.y;
        const gain = attraction * 0.12 * falloff(Math.hypot(dx, dy) / (30 + a.scale * 2.5));
        a.tx += gain * dx;
        a.ty += gain * dy;
      }
    }

    this.moving = false;
    const output = items.map((item, i) => {
      const a = anchors[i], direct = a.id === dragging, s = item.springs;
      const tick = (spring, target, tolerance) => {
        if (advance(spring, target, dt, elasticity, viscosity, tolerance)) this.moving = true;
        return spring.value;
      };
      const offset = Math.min(1, 0.32 * a.scale / (Math.hypot(a.tx, a.ty) || 1));
      let tx = a.x + (direct ? 0 : a.tx * offset);
      let ty = a.y + (direct ? 0 : a.ty * offset);
      if (bounds) {
        tx = constrain(tx, bounds.x, bounds.width, a.rx);
        ty = constrain(ty, bounds.y, bounds.height, a.ry);
      }
      if (direct) {
        for (const [spring, next] of [[s.x,tx], [s.y,ty]]) {
          const prev = this.dragging === dragging ? spring.velocity : 0;
          const speed = dt > 1e-5 ? clamp((next - spring.value) / dt, -13*a.scale, 13*a.scale) : 0;
          spring.snap(next);
          spring.velocity = prev + (speed - prev) * (1 - Math.exp(-24 * dt));
          if (Math.abs(spring.velocity) > 0.1) this.moving = true;
          else spring.velocity = 0;
        }
      } else {
        tick(s.x, tx);
        tick(s.y, ty);
      }

      // Keep pressure and velocity stretch separate from the rest dimensions.
      // The inverse scale preserves area, while release carries momentum.
      // Work density damps only tactile deformation. Anchor position, shape
      // morphs, neighbour attraction and every other surface keep their preset.
      const work = clamp(finite(a.workActivity), 0, 1);
      const deform = (spring, goal) => {
        if (advance(spring, goal * (1 - .45 * work), dt, elasticity * (1 - .26 * work),
          viscosity + (1 - viscosity) * .46 * work, .0005)) this.moving = true;
        return spring.value;
      };
      const press = deform(item.press, direct || a.id === pressed ? 1 : 0);
      const stretchTarget = direct ? (Math.abs(s.x.velocity) - Math.abs(s.y.velocity)) / (13 * a.scale) : 0;
      const stretch = deform(item.stretching, stretchTarget);
      const deformation = clamp(stretch * 0.12 + press * 0.035, -0.2, 0.2);
      const scale = 1 - clamp(press, 0, 1.5) * 0.05;
      // Linear size springs may undershoot through zero on a large shrink.
      // Keep at least one CSS pixel for nonempty controls during that rebound.
      const width = Math.max(Math.min(a.width, 1), tick(s.width, a.width)) * scale * (1 + deformation);
      const height = Math.max(Math.min(a.height, 1), tick(s.height, a.height)) * scale / (1 + deformation);
      const radius = clamp(tick(s.radius, a.radius), 0, Math.min(width, height) / 2);
      const difference = a.rotation - s.rotation.value;
      const rotation = tick(s.rotation, s.rotation.value + Math.atan2(Math.sin(difference), Math.cos(difference)), 0.0001);
      const sample = { ...item.goal, x:s.x.value, y:s.y.value, width, height, radius, rotation };
      if (item.vertices.length) {
        let moving = false;
        sample.vertices = item.vertices.map((pair, j) => pair.map((spring,k) => {
          const value = tick(spring, item.outline[j][k], 0.0001);
          if (spring.velocity || value !== spring.target) moving = true;
          return clamp(value, 0, 1);
        }));
        if (!moving && item.vertices.length !== a.vertices.length) {
          item.vertices = vertexSprings(a.vertices);
          item.outline = sample.vertices = a.vertices;
        }
      }
      if (bounds) {
        const {rx,ry} = envelope(sample);
        sample.x = constrain(sample.x, bounds.x, bounds.width, rx);
        sample.y = constrain(sample.y, bounds.y, bounds.height, ry);
      }
      item.sample = sample;
      return sample;
    });
    this.dragging = dragging;
    return output;
  }
}
