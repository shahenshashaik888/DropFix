import { Router } from 'express';
import multer from 'multer';
import AdmZip from 'adm-zip';
import { dbAll, dbRun, dbTransaction, nowIso, parseJson, toJson, uid } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { upsertNdrEventRecord } from '../services/importService.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

router.use(requireAuth);

router.get('/history', (_req, res) => {
  const rows = dbAll('SELECT * FROM import_batches ORDER BY created_at DESC LIMIT 20');
  res.json({
    data: rows.map((r) => ({ ...r, rejected_samples: parseJson(r.rejected_samples, []) })),
  });
});

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function importTextContent(name, content) {
  let records = [];
  if (name.endsWith('.jsonl') || name.endsWith('.ndjson')) {
    records = content
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      });
  } else if (name.endsWith('.json')) {
    const parsed = JSON.parse(content);
    records = Array.isArray(parsed) ? parsed : [parsed];
  } else if (name.endsWith('.csv')) {
    const lines = content.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return { imported: 0, duplicates: 0, rejected: 0, total: 0, rejectedSamples: [] };
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
    for (let i = 1; i < lines.length; i++) {
      const vals = parseCsvLine(lines[i]);
      const obj = {};
      headers.forEach((h, idx) => (obj[h] = vals[idx] ?? ''));
      records.push({
        ndr_id: obj.ndr_id || obj.ndrid,
        awb: obj.awb,
        brand: obj.brand || obj.brand_name,
        reason_code: obj.reason_code || obj.reason || 'CUSTOMER_NOT_REACHABLE',
        courier_remark: obj.courier_remark || '',
        attempt_no: Number(obj.attempt_no || 1),
        attempted_at: obj.attempted_at || new Date().toISOString(),
        payment_mode: obj.payment_mode || 'COD',
        cod_amount: Number(obj.cod_amount || 0),
        customer: { name: obj.customer_name || obj.name || 'Customer', phone: obj.customer_phone || obj.phone || '' },
        address: { line1: obj.address_line1 || obj.line1 || '', city: obj.city || '', pincode: obj.pincode || '' },
      });
    }
  } else {
    return { skipped: true, total: 0, imported: 0, duplicates: 0, rejected: 0, rejectedSamples: [] };
  }

  let imported = 0;
  let duplicates = 0;
  let rejected = 0;
  const rejectedSamples = [];

  dbTransaction(() => {
    records.forEach((rec, i) => {
      if (!rec) {
        rejected++;
        return;
      }
      const r = upsertNdrEventRecord(rec);
      if (r.status === 'imported') imported++;
      else if (r.status === 'duplicate') duplicates++;
      else {
        rejected++;
        if (rejectedSamples.length < 10) rejectedSamples.push({ row: i + 1, errors: r.errors });
      }
    });
  });

  return { total: records.length, imported, duplicates, rejected, rejectedSamples };
}

router.post('/upload', requireRole('ADMIN', 'OPS_MANAGER'), upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: { code: 'NO_FILE', message: 'Please upload a .csv, .jsonl, or .zip file' } });
  }
  const origName = req.file.originalname.toLowerCase();
  let summary = { total: 0, imported: 0, duplicates: 0, rejected: 0, rejectedSamples: [], files: [] };

  if (origName.endsWith('.zip')) {
    const zip = new AdmZip(req.file.buffer);
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const lower = entry.entryName.toLowerCase();
      if (lower.includes('ndr') && (lower.endsWith('.jsonl') || lower.endsWith('.csv') || lower.endsWith('.json'))) {
        const resPart = importTextContent(lower, entry.getData().toString('utf8'));
        summary.total += resPart.total;
        summary.imported += resPart.imported;
        summary.duplicates += resPart.duplicates;
        summary.rejected += resPart.rejected;
        summary.files.push({ name: entry.entryName, ...resPart });
      }
    }
  } else {
    const resPart = importTextContent(origName, req.file.buffer.toString('utf8'));
    summary = { ...summary, ...resPart, files: [{ name: req.file.originalname, ...resPart }] };
  }

  dbRun(
    `INSERT INTO import_batches (id, source_name, total_records, imported_count, duplicate_count, rejected_count, rejected_samples, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [uid('imp'), req.file.originalname, summary.total, summary.imported, summary.duplicates, summary.rejected, toJson(summary.rejectedSamples), nowIso()]
  );

  res.json({ ok: true, ...summary });
}));

export default router;
