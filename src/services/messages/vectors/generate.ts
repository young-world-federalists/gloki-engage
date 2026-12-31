import { writeFileSync } from 'node:fs';
import { build } from './cases.ts';

writeFileSync(new URL('./dm1.json', import.meta.url), `${JSON.stringify(await build(), null, 2)}\n`);
