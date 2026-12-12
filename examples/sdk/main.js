import { createGravity } from '../../sdk/index.js';
const stage = document.querySelector('#stage');
const status = document.querySelector('#status');
const join = document.querySelector('#join');
const pulse = document.querySelector('#pulse');
const toggle = document.querySelector('#toggle');
const material = document.querySelector('#material');
let field;

function mount() {
  field = createGravity({
    root: stage, material: material.value, quality: 'auto',
    opticalPhysics: { ripple: {} },
    onStats({mode, quality}) {
      const current = mode + ' · ' + quality;
      if (status.textContent !== current) status.textContent = current;
    }
  });
  const a = field.attach(join, { kind: 'button', shape: 'capsule', group: 0 });
  const b = field.attach(pulse, { kind: 'button', shape: 'capsule', group: 0 });
  const events = new AbortController();
  field.own(() => events.abort());
  const { signal } = events;
  const place = () => {
    const gap = join.getAttribute('aria-pressed') === 'true' ? stage.clientWidth * .075 - 3 : 0;
    a.move(gap, 0);
    b.move(-gap, 0);
  };
  join.addEventListener('click', () => {
    const close = join.getAttribute('aria-pressed') !== 'true';
    join.setAttribute('aria-pressed', String(close));
    join.textContent = close ? 'Separate' : 'Bring closer';
    place();
  }, {signal});
  pulse.addEventListener('click', () => field.engine.pulse(stage.clientWidth/2, stage.clientHeight/2), {signal});
  material.addEventListener('change', () => field.configure({material: material.value}), {signal});
  window.addEventListener('resize', place, {signal});
  place();
  join.disabled = pulse.disabled = material.disabled = false;
  toggle.textContent = 'Unmount';
}
function unmount() {
  field.destroy();
  join.disabled = pulse.disabled = material.disabled = true;
  join.textContent = 'Bring closer';
  join.setAttribute('aria-pressed', 'false');
  status.textContent = 'Released';
  toggle.textContent = 'Mount';
}

toggle.addEventListener('click', () => field.destroyed ? mount() : unmount());
window.addEventListener('pagehide', event => { if (!event.persisted) unmount(); });
mount();
