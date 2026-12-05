import { wapiWindow } from '../packages/foundation/src/wapi-window.js';

const closesAt = Date.parse(process.env.VISTA_WAPI_WINDOW_END ?? '');
if (Number.isFinite(closesAt)) {
  wapiWindow(closesAt).stop();
  console.log('Janela W-API interrompida.');
} else {
  console.error('Informe o mesmo VISTA_WAPI_WINDOW_END usado ao iniciar a janela.');
  process.exitCode = 1;
}
