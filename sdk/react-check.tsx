import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {ReactPanel} from '../examples/sdk/ReactPanel.js';

const app = document.createElement('div');
app.id = 'app';
document.body.appendChild(app);
const root = createRoot(app);
root.render(<StrictMode><ReactPanel/></StrictMode>);
Object.assign(window, {
  checkUnmount() {
    const stage = app.querySelector('section');
    const button = app.querySelector('button');
    root.unmount();
    return Boolean(stage && button && !stage.querySelector('canvas') &&
      !stage.hasAttribute('data-gf-renderer') && !button.hasAttribute('data-gf-surface'));
  }
});
