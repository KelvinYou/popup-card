import './core/three-compat';
import './style.css';
import { resolveConfig } from './config';
import { resolveText } from './text';
import { applyTheme, fontsReady, wireUI } from './ui';
import { createCardScene, type CardController } from './scene';

const cfg = resolveConfig(location.search);
const text = resolveText(cfg);
applyTheme(cfg, text);

let ctl: CardController | null = null;
const dock = wireUI({
  open: () => ctl?.open(),
  close: () => ctl?.close(),
  encore: () => ctl?.encore(),
});

async function start() {
  await fontsReady(cfg);
  try {
    ctl = await createCardScene(document.getElementById('gl') as HTMLCanvasElement, cfg, text, {
      opened: () => dock.state('open'),
      nearlyOpen: () => dock.headline(true),
      closed: () => dock.state('closed'),
      dragged: dock.hideHint,
    });
    dock.state('closed');
    (window as unknown as { __card: unknown }).__card = ctl; // handy for screenshots and tests
  } catch (e) {
    console.warn('[popup-card] 3D unavailable, showing the note only:', e);
    dock.state('flat');
  }
  setTimeout(dock.loaded, 200);
}

start();
