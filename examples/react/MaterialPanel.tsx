import { useEffect, useRef } from 'react';
import { MaterialEngine, type MaterialId } from 'gravity-field/engine';
import { button } from 'gravity-field/components';

export function MaterialPanel({ material = 'glass', backdrop }: {
  material?: MaterialId;
  backdrop?: CanvasImageSource;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const engine = useRef<MaterialEngine | null>(null);

  useEffect(() => {
    if (!root.current || !canvas.current || !action.current) return;
    const field = new MaterialEngine({ root: root.current, canvas: canvas.current });
    engine.current = field;
    const detach = button(field, action.current, { radius: 28 });
    return () => {
      detach();
      field.destroy();
      engine.current = null;
    };
  }, []);
  useEffect(() => { engine.current?.setMaterial(material); }, [material]);
  useEffect(() => { engine.current?.setBackdrop(backdrop ?? null); }, [backdrop]);

  return (
    <div ref={root} style={{ position: 'relative', isolation: 'isolate',
      display: 'grid', placeItems: 'center', height: 240, overflow: 'hidden', borderRadius: 28 }}>
      <canvas ref={canvas} aria-hidden="true" style={{
        position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none'
      }} />
      <button ref={action} type="button" onClick={() => {
        const area = root.current;
        if (area) engine.current?.pulse(area.clientWidth / 2, area.clientHeight / 2);
      }} style={{ position: 'relative', zIndex: 2, border: 0, borderRadius: 28,
        padding: '0 36px', height: 56, cursor: 'pointer', background: 'transparent',
        color: 'white', textShadow: '0 1px 5px #000', font: '600 16px system-ui' }}>
        Pulse
      </button>
    </div>
  );
}
