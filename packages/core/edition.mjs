// Canonical renderer, physics, and controls remain in lib/ for source and
// WebView2 compatibility. These stems define the shared package boundary.
export const stems=Object.freeze([
  'components','engine','frame-clock','gravity-haptics','gravity-idle','gravity-telemetry','gravity-themes',
  'index','interactive-overlays','interactive-physics','interactive-visuals','interactive-windows','liquid-glass',
  'material-physics','material-renderer','materials','motion-controls','motion-optics','motion','optical-physics','physics'
]);
export const shader='lib/material-renderer-shader.js';
export const styles=Object.freeze(['components.css','interactive-overlays.css','interactive-visuals.css','interactive-windows.css','motion-controls.css']);
