import { MaterialEngine } from '../lib/engine.js';
import * as bindings from '../lib/components.js';

// Only SDK sessions participate in this guard. Low-level engines remain usable
// independently; don't mix ownership of a given stage or canvas.
const stages = new WeakSet();
let nextSurface = 0;

export function createGravity({root, signal, optics, ...settings} = {}) {
  if (!root?.ownerDocument?.defaultView) throw new TypeError('Expected a DOM stage');
  signal?.throwIfAborted();
  if (stages.has(root)) throw new Error('Gravity already owns this stage');
  const engine = new MaterialEngine({...settings, root});
  stages.add(root);
  let destroyed = false;
  const owned = new Set();
  const assertLive = () => {
    if (destroyed) throw new Error('Gravity session is destroyed');
  };

  function own(cleanup) {
    assertLive();
    if (typeof cleanup !== 'function') throw new TypeError('Expected a cleanup function');
    const dispose = () => {
      if (owned.delete(dispose)) cleanup();
    };
    owned.add(dispose);
    return dispose;
  }

  function attach(element, {kind = 'container', id, onDetach, ...options} = {}) {
    assertLive();
    if (!Object.hasOwn(bindings, kind)) throw new TypeError('Unknown surface kind: ' + kind);
    const key = String(id ?? element.id ?? '') || 'gf-sdk-' + ++nextSurface;
    let active = true;
    const unbind = bindings[kind](engine, element, {
      ...options, id: key,
      onDetach() {
        active = false;
        owned.delete(detach);
        onDetach?.();
      }
    });
    const detach = own(unbind);
    return Object.freeze({
      id: key, detach,
      get active() { return active && !destroyed; },
      update(patch) { return !destroyed && active && engine.update(key, patch); },
      move(x, y) {
        if (!active || destroyed || !Number.isFinite(x) || !Number.isFinite(y)) return false;
        engine.move(key, [x, y]);
        return true;
      }
    });
  }

  function configure(patch) {
    assertLive();
    // Material switches reset preset overrides, so apply overrides last.
    if (patch.material !== undefined && patch.material !== engine.material) engine.setMaterial(patch.material);
    if (patch.theme !== undefined) engine.setTheme(patch.theme);
    if (patch.quality !== undefined) engine.setQuality(patch.quality);
    if (patch.physics !== undefined) engine.setPhysics(patch.physics);
    if (patch.optics !== undefined) engine.setOptics(patch.optics);
    if (patch.opticalPhysics !== undefined) engine.setOpticalPhysics(patch.opticalPhysics);
    if (patch.particles !== undefined) engine.setParticles(patch.particles);
    if (patch.fusion !== undefined) engine.setFusion(patch.fusion);
    if (patch.backdrop !== undefined) engine.setBackdrop(patch.backdrop);
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    signal?.removeEventListener('abort', destroy);
    const errors = [];
    // In particular, a host callback must not prevent GPU cleanup.
    for (const dispose of [...owned].reverse()) {
      try { dispose(); } catch (error) { errors.push(error); }
    }
    try { engine.destroy(); } catch (error) { errors.push(error); }
    stages.delete(root);
    if (errors.length) throw new AggregateError(errors, 'Gravity teardown failed');
  }

  try {
    if (optics !== undefined) engine.setOptics(optics);
    signal?.addEventListener('abort', destroy, { once: true });
    return Object.freeze({
      engine, attach, configure, own, destroy,
      get stats() { return engine.stats; },
      get destroyed() { return destroyed; }
    });
  } catch (error) {
    destroy();
    throw error;
  }
}
