import path from 'node:path';
import { ROOT_DIR } from '../config/env.js';
import { getDb } from '../config/db.js';
import { importNdrJsonlFile } from '../services/importService.js';

getDb();
const filePath = path.join(ROOT_DIR, 'data', 'imports', 'ndr_events.jsonl');
const summary = importNdrJsonlFile(filePath, 'pilot_ndr_events.jsonl');
console.log(JSON.stringify({ ok: true, ...summary }, null, 2));
