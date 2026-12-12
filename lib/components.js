// Surface bindings intentionally leave semantics, form state and focus to the
// host. The extra event listeners are removed along with the material.
function bind(engine, element, options, radius, event) {
  if (!event) return engine.attach(element, { radius, ...options });
  const refresh = () => engine.invalidate();
  const detach = engine.attach(element, {
    radius,
    ...options,
    onDetach() {
      element.removeEventListener(event, refresh);
      options?.onDetach?.();
    }
  });
  element.addEventListener(event, refresh);
  return detach;
}

export function button(engine, element, options) {
  return bind(engine, element, options, 24);
}
export function card(engine, element, options) {
  return bind(engine, element, options, 22);
}
export function switchControl(engine, element, options) {
  return bind(engine, element, options, 22, 'change');
}
export function slider(engine, element, options) {
  return bind(engine, element, options, 16, 'input');
}
export function menu(engine, element, options) {
  return bind(engine, element, options, 18, 'toggle');
}
export function navigation(engine, element, options) {
  return bind(engine, element, options, 24);
}
export function modal(engine, element, options) {
  return bind(engine, element, options, 26, 'close');
}
export function container(engine, element, options) {
  return bind(engine, element, options, 16);
}
