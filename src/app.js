// Page logic. Filled in by later tasks.
import { APP_NAME } from './name.js';
import { Engine, EnginePool } from './engine-client.js';

document.title = `${APP_NAME} · Learn backgammon`;

// Hooks for checks from the browser's console and from tests of the page.
window.gammon = { Engine, EnginePool };
