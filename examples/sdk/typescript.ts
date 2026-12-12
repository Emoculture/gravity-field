import { createGravity, type GravityPatch, type GravitySession } from 'gravity-field/sdk';

export function mountPanel(root: HTMLElement, button: HTMLButtonElement, signal: AbortSignal) {
  const options = { quality: 'balanced', optics: { refraction: .62 } } satisfies GravityPatch;
  const field: GravitySession = createGravity({root, signal, ...options});
  try {
    const handle = field.attach(button, {kind: 'button', shape: 'capsule'});
    const pulse = () => field.engine.pulse(root.clientWidth / 2, root.clientHeight / 2);
    button.addEventListener('click', pulse);
    field.own(() => button.removeEventListener('click', pulse));
    return { field, handle }; // Abort or field.destroy() when disposing the view.
  } catch (error) {
    field.destroy();
    throw error;
  }
}
