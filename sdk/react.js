'use client';
import { useEffect, useRef, useState } from 'react';
import { createGravity } from './index.js';

// Config records contain only scalars, arrays and nested records. A new
// literal inside an onStats-driven render mustn't restart the solver.
// Image sources, in contrast, are opaque objects compared by identity.
function sameConfig(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && sameConfig(a[key], b[key]));
}

// Engine and DOM attachment are commit-phase only, never created in render.
// Callback refs track physical node replacement and conditional rendering.
export function useGravity(options = {}) {
  const [root, rootRef] = useState(null);
  const [session, setSession] = useState(null);
  const latest = useRef(options);
  const applied = useRef(null);
  useEffect(() => { latest.current = options; });
  useEffect(() => {
    if (!root) { setSession(null); applied.current = null; return; }
    const field = createGravity({...latest.current, root,
      onStats: stats => latest.current.onStats?.(stats)
    });
    applied.current = latest.current;
    setSession(field);
    return () => field.destroy();
  }, [root, options.canvas]);
  useEffect(() => {
    if (!session || session.destroyed) return;
    const previous = applied.current;
    if (options === previous) return;
    const patch = {};
    for (const key of ['material', 'theme', 'quality', 'physics', 'optics', 'opticalPhysics', 'fusion', 'particles', 'backdrop']) {
      if (options[key] === undefined) continue;
      const equal = key === 'backdrop' ? options[key] === previous[key] : sameConfig(options[key], previous[key]);
      if (!equal) patch[key] = options[key];
    }
    if (patch.material !== undefined) {
      // Preserve explicit overrides across a material switch.
      if (options.physics) patch.physics = options.physics;
      if (options.optics) patch.optics = options.optics;
    }
    if (Object.keys(patch).length) session.configure(patch);
    applied.current = options;
  });
  return {rootRef, gravity: session?.engine.root === root && !session.destroyed ? session : null};
}

export function useGravitySurface(gravity, options = {}) {
  const [node, ref] = useState(null);
  const latest = useRef(options);
  const surface = useRef(null);
  const applied = useRef(null);
  useEffect(() => { latest.current = options; });
  useEffect(() => {
    if (!node || !gravity || gravity.destroyed || !gravity.engine.root.contains(node)) return;
    const handle = gravity.attach(node, {...latest.current, onDetach: () => latest.current.onDetach?.()});
    surface.current = handle;
    applied.current = latest.current;
    return () => { surface.current = null; handle.detach(); };
  }, [gravity, node, options.id, options.kind]);
  useEffect(() => {
    if (!surface.current) return;
    const patch = {};
    for (const key of ['radius','rotation','shape','vertices','group','direct','draggable']) {
      if (Object.hasOwn(options,key) && !sameConfig(applied.current[key],options[key])) patch[key] = options[key];
    }
    if (Object.keys(patch).length) surface.current.update(patch);
    applied.current = options;
  }, [options.radius, options.rotation, options.shape, options.vertices, options.group, options.direct, options.draggable]);
  return ref;
}
