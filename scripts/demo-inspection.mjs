#!/usr/bin/env node
// Prints SQL that adds sample full inspection reports (WMS-030) to the demo company, for the
// showcase installation. Synthetic data only; run the output once in a transaction:
//   pnpm --filter @erp/validation build && node scripts/demo-inspection.mjs > /tmp/vir.sql
//   psql "$DEMO_DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f /tmp/vir.sql
// It refuses to add a second report to a job (the database allows one per job), finds every id by
// company code, job number and display name, and scores with the same rules as the API.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const v = createRequire(join(root, 'packages/validation/package.json'))('./dist/index.js');
const { INSPECTION_SECTIONS, inspectionPoint, summarizeRatings } = v;

const COMPANY = process.env.DEMO_COMPANY_CODE ?? 'GAC-DEMO';

/** Results that differ from "very good"; every other point is very good. */
const REPORTS = [
  {
    job: 'JC-2026-000898',
    inspector: 'Arun Nair',
    status: 'completed',
    daysAgo: 1,
    odometer: 186400,
    notes: {
      important:
        'Front left fender and both left doors repainted; hood bolts opened before. No structural damage found.',
      wear: 'Front tyres near the limit, front brake pads worn, wiper blades worn.',
      other: 'Buyer advised to replace the timing belt soon (no service record).',
    },
    sections: { body: 'Several left-side panels refinished; paint readings below.' },
    points: {
      hood: { rating: 'good', findings: ['bolts_opened'], reading: 145 },
      fender_fl: { rating: 'bad', findings: ['repainted'], reading: 290 },
      door_fl: { rating: 'bad', findings: ['repainted', 'dent'], reading: 310 },
      door_rl: { rating: 'good', findings: ['partly_repainted'], reading: 230 },
      bumper_f: { rating: 'good', findings: ['scratches'], reading: 130 },
      roof: { reading: 120 },
      fender_fr: { reading: 118 },
      door_fr: { reading: 125 },
      door_rr: { reading: 122 },
      fender_rr: { reading: 128 },
      fender_rl: { reading: 135 },
      trunk: { reading: 126 },
      bumper_r: { reading: 140 },
      windshield: { rating: 'good', findings: ['chip'] },
      wipers: { rating: 'good', findings: ['blades'] },
      battery: { rating: 'good', findings: ['terminals'] },
      ac_cooling: { rating: 'good', findings: ['service'] },
      shocks_front: { rating: 'bad', findings: ['weak'] },
      arms_front: { rating: 'good', findings: ['bushes'] },
      engine_health: { rating: 'good', reading: 78 },
      engine: { rating: 'good', findings: ['service', 'timing'] },
      oil_leaks: { rating: 'bad', findings: ['valve_cover'] },
      tyres_front: { rating: 'bad', findings: ['replace'] },
      rt_brakes: { rating: 'bad', findings: ['front_pads'] },
      rt_alignment: { rating: 'good', findings: ['alignment'] },
      hv_battery: { rating: 'not_available' },
      hybrid: { rating: 'not_available' },
      rt_ev_mode: { rating: 'not_available' },
      rear_ac: { rating: 'not_available' },
    },
  },
  {
    job: 'JC-2026-000896',
    inspector: 'Joseph Santos',
    status: 'completed',
    daysAgo: 0,
    odometer: 12850,
    notes: { important: 'Original paint on every panel. No faults found.', wear: null, other: null },
    sections: {},
    points: {
      ...Object.fromEntries(
        [
          'hood',
          'fender_fl',
          'door_fl',
          'door_rl',
          'fender_rl',
          'trunk',
          'fender_rr',
          'door_rr',
          'door_fr',
          'fender_fr',
          'roof',
          'bumper_f',
          'bumper_r',
        ].map((k, i) => [k, { reading: 105 + ((i * 7) % 30) }]),
      ),
      engine_health: { reading: 98 },
      bumper_r: { rating: 'good', findings: ['scratches'], reading: 112 },
      hv_battery: { rating: 'not_available' },
      hybrid: { rating: 'not_available' },
      rt_ev_mode: { rating: 'not_available' },
      rt_4wd: { rating: 'not_available' },
      driveshaft: { rating: 'not_available' },
      rt_diff_front: { rating: 'not_available' },
      rear_ac: { rating: 'not_available' },
    },
  },
  {
    // A report in progress: electrical, AC and body done, the rest left for a demo user to finish.
    job: 'JC-2026-000894',
    inspector: 'Imran Qureshi',
    status: 'draft',
    daysAgo: 0,
    odometer: 142300,
    notes: { important: null, wear: null, other: null },
    sections: {},
    onlySections: ['electrical', 'ac', 'body'],
    points: {
      headlights: { rating: 'good', findings: ['faded'] },
      sunroof: { rating: 'bad', findings: ['not_working'] },
      hood: { rating: 'bad', findings: ['repainted'], reading: 260 },
      bumper_f: { rating: 'good', findings: ['partly_repainted'], reading: 210 },
      hv_battery: { rating: 'not_available' },
    },
  },
];

const q = (s) => (s === null || s === undefined ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`);
const arr = (xs) => (xs.length ? `ARRAY[${xs.map(q).join(', ')}]::text[]` : `'{}'::text[]`);

const out = ['-- Sample full inspection reports for the demo company (synthetic data).'];
out.push(`DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM org.company WHERE code = ${q(COMPANY)}) THEN
    RAISE EXCEPTION 'company ${COMPANY} not found';
  END IF;
END $$;`);

for (const r of REPORTS) {
  const results = [];
  for (const s of INSPECTION_SECTIONS) {
    if (r.onlySections && !r.onlySections.includes(s.key)) continue;
    for (const p of s.points) {
      const o = r.points[p.key] ?? {};
      results.push({
        key: p.key,
        section: s.key,
        rating: o.rating ?? 'very_good',
        findings: o.findings ?? [],
        note: o.note ?? null,
        reading: o.reading ?? (p.kind === 'percent' ? 90 : null),
      });
    }
  }
  for (const x of results) {
    const found = inspectionPoint(x.key);
    const allowed = new Set(found.point.findings.map((f) => f.key));
    for (const fk of x.findings) if (!allowed.has(fk)) throw new Error(`${x.key}: unknown finding ${fk}`);
  }
  const summary = summarizeRatings(results.map((x) => x.rating));
  const completed = r.status === 'completed';
  const at = `now() - interval '${r.daysAgo} days'`;
  const job = `(SELECT j.id FROM workshop.job_card j JOIN org.company c ON c.id = j.company_id WHERE c.code = ${q(COMPANY)} AND j.number = ${q(r.job)})`;
  const who = `(SELECT u.id FROM iam."user" u JOIN iam.role_assignment ra ON ra.user_id = u.id JOIN org.company c ON c.id = ra.company_id WHERE c.code = ${q(COMPANY)} AND u.display_name = ${q(r.inspector)} LIMIT 1)`;
  out.push(`
-- ${r.job}: ${r.status}${completed ? `, score ${summary.score}, grade ${summary.grade}` : ''}
DO $$
DECLARE
  jid uuid := ${job};
  uid uuid := ${who};
  rid uuid;
  cid uuid;
BEGIN
  IF jid IS NULL THEN RAISE EXCEPTION 'job ${r.job} not found'; END IF;
  IF uid IS NULL THEN RAISE EXCEPTION 'inspector ${r.inspector} not found'; END IF;
  IF EXISTS (SELECT 1 FROM workshop.vehicle_inspection WHERE job_id = jid) THEN
    RAISE NOTICE 'job ${r.job} already has a report; skipped';
    RETURN;
  END IF;
  SELECT company_id INTO cid FROM workshop.job_card WHERE id = jid;
  INSERT INTO workshop.vehicle_inspection
    (company_id, branch_id, job_id, vehicle_id, odometer, note_important, note_wear, note_other, created_by, created_at, updated_at)
  SELECT company_id, branch_id, id, vehicle_id, ${r.odometer}, ${q(r.notes.important)}, ${q(r.notes.wear)}, ${q(r.notes.other)}, uid, ${at}, ${at}
    FROM workshop.job_card WHERE id = jid
  RETURNING id INTO rid;
  INSERT INTO workshop.vehicle_inspection_point (company_id, inspection_id, point_key, section_key, rating, findings, note, reading) VALUES
${results.map((x) => `    (cid, rid, ${q(x.key)}, ${q(x.section)}, ${q(x.rating)}, ${arr(x.findings)}, ${q(x.note)}, ${x.reading ?? 'NULL'})`).join(',\n')};
${Object.entries(r.sections)
  .map(
    ([k, n]) =>
      `  INSERT INTO workshop.vehicle_inspection_section_note (company_id, inspection_id, section_key, note) VALUES (cid, rid, ${q(k)}, ${q(n)});`,
  )
  .join('\n')}
  INSERT INTO workshop.job_event (company_id, job_id, actor_user_id, kind, data, occurred_at)
    VALUES (cid, jid, uid, 'report_started', '{}'::jsonb, ${at});
${
  completed
    ? `  UPDATE workshop.vehicle_inspection
     SET status = 'completed', score = ${summary.score}, grade = ${q(summary.grade)}, completed_by = uid,
         completed_at = ${at} + interval '2 hours', version = 3
   WHERE id = rid;
  INSERT INTO workshop.job_event (company_id, job_id, actor_user_id, kind, data, occurred_at)
    VALUES (cid, jid, uid, 'report_completed', ${q(JSON.stringify({ score: summary.score, grade: summary.grade }))}::jsonb, ${at} + interval '2 hours');`
    : `  UPDATE workshop.vehicle_inspection SET version = 2 WHERE id = rid;`
}
END $$;`);
}
process.stdout.write(`${out.join('\n')}\n`);
