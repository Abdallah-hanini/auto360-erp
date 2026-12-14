#!/usr/bin/env node
// Prints SQL that adds three completed sample inspection reports (WMS-030), with sample photos, to
// the demo company of the showcase installation. Synthetic data only; run the output once in a transaction:
//   pnpm --filter @erp/validation build && node scripts/demo-inspection.mjs > /tmp/vir.sql
//   psql "$DEMO_DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f /tmp/vir.sql
// It refuses to add a second report to a job (the database allows one per job), finds every id by
// company code, job number and display name, and scores with the same rules as the API.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const v = createRequire(join(root, 'packages/validation/package.json'))('./dist/index.js');
const { INSPECTION_SECTIONS, inspectionPoint, summarizeRatings } = v;
// The API re-encodes photos with sharp; the demo images are drawn with the same library.
const sharp = createRequire(join(root, 'apps/api/package.json'))('sharp');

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
    photos: [
      { point: 'fender_fl', caption: 'Front left fender: repainted (290 µm)', color: '#7a5c3e' },
      { point: 'door_fl', caption: 'Front left door: dent below the handle', color: '#6b7280' },
      { point: 'tyres_front', caption: 'Front tyres: tread near the wear bars', color: '#374151' },
      { point: 'oil_leaks', caption: 'Valve cover gasket: oil seepage', color: '#57534e' },
    ],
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
    photos: [{ point: 'bumper_r', caption: 'Rear bumper: light scratch, lower left', color: '#1e3a5f' }],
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
    // A mid-range result: front-end refinish, sunroof fault, rear suspension and gearbox findings.
    job: 'JC-2026-000894',
    inspector: 'Imran Qureshi',
    status: 'completed',
    daysAgo: 0,
    odometer: 142300,
    notes: {
      important: 'Hood and front bumper repainted after a minor front impact; structure not affected.',
      wear: 'Rear shock absorbers weak; rear brake pads close to the limit.',
      other: 'Sunroof does not open; the dealer should check the motor.',
    },
    sections: { body: 'Front-end refinish only; side panels and roof original.' },
    photos: [
      { point: 'hood', caption: 'Hood: repainted (260 µm)', color: '#4b5563' },
      { point: 'sunroof', caption: 'Sunroof: does not open', color: '#334155' },
      { point: 'shocks_rear', caption: 'Rear shock absorber: oil mist', color: '#3f3f46' },
    ],
    points: {
      headlights: { rating: 'good', findings: ['faded'] },
      sunroof: { rating: 'bad', findings: ['not_working'] },
      hood: { rating: 'bad', findings: ['repainted'], reading: 260 },
      bumper_f: { rating: 'good', findings: ['partly_repainted'], reading: 210 },
      ...Object.fromEntries(
        [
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
          'bumper_r',
        ].map((k, i) => [k, { reading: 112 + ((i * 9) % 35) }]),
      ),
      hv_battery: { rating: 'not_available' },
      hybrid: { rating: 'not_available' },
      rt_ev_mode: { rating: 'not_available' },
      shocks_rear: { rating: 'bad', findings: ['weak'] },
      stabilizers: { rating: 'good', findings: ['links'] },
      engine_health: { rating: 'very_good', reading: 89 },
      gearbox: { rating: 'good', findings: ['pan_opened'] },
      rt_transmission: { rating: 'good', findings: ['delay'] },
      rt_brakes: { rating: 'good', findings: ['rear_pads'] },
      tyres_rear: { rating: 'good', findings: ['old'] },
      underbody: { rating: 'good', findings: ['stone_hits'] },
    },
  },
];

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** A clearly marked sample image (not a real photo): the finding written on a plain background. */
async function samplePhoto(caption, color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#111827"/></linearGradient></defs>
    <rect width="640" height="480" fill="url(#g)"/>
    <rect x="24" y="24" width="592" height="432" rx="24" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="4" stroke-dasharray="18 12"/>
    <text x="320" y="225" font-family="DejaVu Sans, Arial, sans-serif" font-size="26" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(caption)}</text>
    <text x="320" y="275" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" fill="#ffffff" fill-opacity="0.8" text-anchor="middle">Sample photo · demo data</text>
  </svg>`;
  const content = await sharp(Buffer.from(svg)).jpeg({ quality: 70, mozjpeg: true }).toBuffer();
  const thumbnail = await sharp(content).resize({ width: 320 }).jpeg({ quality: 75 }).toBuffer();
  return {
    content,
    thumbnail,
    width: 640,
    height: 480,
    sha256: createHash('sha256').update(content).digest('hex'),
  };
}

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
  const at = `now() - interval '${r.daysAgo} days'`;
  const photoSql = [];
  for (const ph of r.photos ?? []) {
    if (!results.some((x) => x.key === ph.point))
      throw new Error(`${r.job}: photo for a point not recorded: ${ph.point}`);
    const img = await samplePhoto(ph.caption, ph.color);
    photoSql.push(`  INSERT INTO workshop.vehicle_inspection_photo
    (company_id, inspection_id, point_key, caption, content, thumbnail, width, height, size_bytes, sha256, uploaded_by, created_at)
    VALUES (cid, rid, ${q(ph.point)}, ${q(ph.caption)}, decode('${img.content.toString('hex')}', 'hex'),
      decode('${img.thumbnail.toString('hex')}', 'hex'), ${img.width}, ${img.height}, ${img.content.length}, '${img.sha256}', uid, ${at} + interval '1 hour');`);
  }
  const completed = r.status === 'completed';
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
${photoSql.join('\n')}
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
