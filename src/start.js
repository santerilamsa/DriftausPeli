import { createStartScreen, startFault } from './startScreen.js';

const screen = createStartScreen(document.querySelector('#start'));

function hasWebGL() {
  const context = document.createElement('canvas').getContext('webgl2');
  context?.getExtension('WEBGL_lose_context')?.loseContext(); // kokeilu ei jää varaamaan näytönohjainta
  return Boolean(context);
}

try {
  const { start } = await import('./main.js');
  start(screen);
} catch (error) {
  console.error(error);
  screen.show(startFault(hasWebGL));
}
