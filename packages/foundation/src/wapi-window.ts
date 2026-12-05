import { existsSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { localDirectory } from './config.js';

export function wapiWindow(windowEnd: number) {
  const flag = join(localDirectory(),'wapi-stop-'+windowEnd+'.flag');
  return {
    active: () => Date.now()<windowEnd && !existsSync(flag),
    stop: () => { writeFileSync(flag,'stopped'); },
  };
}
