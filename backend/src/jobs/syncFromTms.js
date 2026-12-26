/**
 * Pulls every NDR from the live TMS tenant (the one TMS_API_KEY belongs to) into the local DB.
 *   node src/jobs/syncFromTms.js [--replace-file-imports] [--max-pages=40]
 * --replace-file-imports deletes rows that came from data/imports/ndr_events.jsonl: those AWBs
 * (DLVSAMPLE...) do not exist in any TMS tenant, so every write-back for them would 404.
 */
import { dbGet, dbRun, getDb } from '../config/db.js';
import { env } from '../config/env.js';
import { defaultTmsClient, sleep } from '../services/tms/tmsClient.js';
import { upsertNdrEventRecord } from '../services/importService.js';

export async function syncAllFromTms({ replaceFileImports = false, maxPages = 40, log = console.log } = {}) {
  getDb();
  if (!env.TMS_API_KEY) throw new Error('TMS_API_KEY not configured');
  let removed = 0;
  if (replaceFileImports) {
    removed = dbGet("SELECT COUNT(*) AS c FROM shipments WHERE source = 'file_import'").c;
    dbRun("DELETE FROM shipments WHERE source = 'file_import'");
    log(`Removed ${removed} file-imported shipments (not present in the TMS tenant)`);
  }
  let page = 1;
  let imported = 0;
  let duplicates = 0;
  let rejected = 0;
  let total = null;
  while (page && page <= maxPages) {
    let data = null;
    for (let attempt = 1; attempt <= 5 && !data; attempt++) {
      try {
        ({ data } = await defaultTmsClient.getNdrEvents({ status: 'open', page, perPage: 50 }));
      } catch (err) {
        log(`page ${page} attempt ${attempt} failed: ${err.message}`);
        await sleep(1500 * attempt);
      }
    }
    if (!data) throw new Error(`Giving up on page ${page}`);
    total = data.total;
    for (const item of data.data || []) {
      const r = upsertNdrEventRecord(item, { source: 'tms_sync' });
      if (r.status === 'imported') imported++;
      else if (r.status === 'duplicate') duplicates++;
      else rejected++;
    }
    log(`page ${page}: +${(data.data || []).length} (imported ${imported}, dup ${duplicates})`);
    page = data.next_page;
  }
  return { removed, imported, duplicates, rejected, totalInTms: total };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('jobs/syncFromTms.js')) {
  const replaceFileImports = process.argv.includes('--replace-file-imports');
  const mp = process.argv.find((a) => a.startsWith('--max-pages='));
  syncAllFromTms({ replaceFileImports, maxPages: mp ? Number(mp.split('=')[1]) : 40 })
    .then((r) => console.log(JSON.stringify({ ok: true, ...r }, null, 2)))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
