import { z } from 'zod';

/**
 * Full vehicle inspection report (WMS-030): a bilingual catalogue of sections, check points and
 * ready-made findings, the rating scale, and the scoring rules. One place for all of it; the API
 * enforces it and every client only renders it (docs/VEHICLE_INSPECTION.md).
 */

export const INSPECTION_RATINGS = ['very_good', 'good', 'bad', 'not_available'] as const;
export type InspectionRating = (typeof INSPECTION_RATINGS)[number];

/** What a point records besides its rating: a body panel's paint thickness, or a health percentage. */
export type PointKind = 'check' | 'panel' | 'percent';

export interface Finding {
  key: string;
  en: string;
  ar: string;
}
export interface InspectionPoint {
  key: string;
  en: string;
  ar: string;
  kind: PointKind;
  findings: readonly Finding[];
}
export interface InspectionSection {
  key: string;
  en: string;
  ar: string;
  points: readonly InspectionPoint[];
}

const f = (key: string, en: string, ar: string): Finding => ({ key, en, ar });
const check = (key: string, en: string, ar: string, findings: Finding[]): InspectionPoint => ({
  key,
  en,
  ar,
  kind: 'check',
  findings,
});

// Body panels share one set of findings; the panel's name gives the place ("Front left door: dent").
const PANEL_FINDINGS: Finding[] = [
  f('repainted', 'Repainted', 'مصبوغ'),
  f('partly_repainted', 'Partly repainted', 'مصبوغ جزئياً'),
  f('repaired', 'Repaired (filler)', 'مُصلَّح (معجون)'),
  f('replaced', 'Replaced before', 'مُبدَّل سابقاً'),
  f('bolts_opened', 'Bolts opened before', 'براغي مفتوحة سابقاً'),
  f('dent', 'Dent', 'طعجة'),
  f('scratches', 'Scratches', 'خدوش'),
  f('paint_faded', 'Paint faded', 'باهت اللون'),
];
const panel = (key: string, en: string, ar: string): InspectionPoint => ({
  key,
  en,
  ar,
  kind: 'panel',
  findings: PANEL_FINDINGS,
});

const CHASSIS_FINDINGS = (side: string, sideAr: string): Finding[] => [
  f('dent', `Dent on ${side} chassis rail`, `طعجة في شاصي ${sideAr}`),
  f('bent', `Bent ${side} chassis rail`, `انحناء في شاصي ${sideAr}`),
  f('welded', `Welding on ${side} chassis rail`, `لحام في شاصي ${sideAr}`),
  f('repaired', `${side[0]!.toUpperCase()}${side.slice(1)} chassis rail repaired`, `شاصي ${sideAr} مُصلَّح`),
];

export const INSPECTION_SECTIONS: readonly InspectionSection[] = [
  {
    key: 'electrical',
    en: 'Electrical system',
    ar: 'النظام الكهربائي',
    points: [
      check('headlights', 'Headlights', 'الأضواء الأمامية', [
        f('broken', 'Headlight broken', 'ضوء أمامي مكسور'),
        f('bracket_broken', 'Headlight bracket broken', 'قاعدة الضوء مكسورة'),
        f('faded', 'Headlight lens faded', 'زجاج الضوء باهت'),
        f('alignment', 'Needs headlight alignment', 'يحتاج ضبط اتجاه الأضواء'),
        f('not_working', 'Headlight not working', 'ضوء أمامي لا يعمل'),
      ]),
      check('tail_lights', 'Rear lights', 'الأضواء الخلفية', [
        f('broken', 'Rear light broken', 'ضوء خلفي مكسور'),
        f('not_working', 'Rear light not working', 'ضوء خلفي لا يعمل'),
        f('moisture', 'Moisture inside rear light', 'رطوبة داخل الضوء الخلفي'),
        f('faded', 'Rear light faded', 'ضوء خلفي باهت'),
      ]),
      check('battery', '12 V battery', 'بطارية 12 فولت', [
        f('weak', 'Battery weak', 'البطارية ضعيفة'),
        f('replace', 'Battery needs replacing', 'البطارية بحاجة إلى تبديل'),
        f('terminals', 'Battery terminals need cleaning or replacing', 'أقطاب البطارية بحاجة تنظيف أو تبديل'),
      ]),
      check('alternator', 'Alternator', 'الدينمو', [
        f('weak', 'Charging output low', 'شحن الدينمو ضعيف'),
        f('noise', 'Noise from alternator', 'صوت من الدينمو'),
      ]),
      check('hv_battery', 'High-voltage battery (hybrid or EV)', 'بطارية الجهد العالي (هايبرد أو كهربائي)', [
        f('low_health', 'High-voltage battery health low', 'صحة بطارية الجهد العالي منخفضة'),
        f('low_range', 'Electric range lower than expected', 'المدى الكهربائي أقل من المتوقع'),
      ]),
      check('infotainment', 'Screen and audio', 'الشاشة ونظام الصوت', [
        f('faded', 'Screen faded', 'الشاشة باهتة'),
        f('not_original', 'Screen not original', 'الشاشة غير أصلية'),
        f('not_working', 'Screen or audio not working', 'الشاشة أو الصوت لا يعمل'),
      ]),
      check('horn', 'Horn', 'الزامور (الهرن)', [f('not_working', 'Horn not working', 'الزامور لا يعمل')]),
      check('wipers', 'Wipers and washers', 'المساحات والبخاخات', [
        f('blades', 'Front wiper blades worn', 'شفرات المساحات الأمامية تالفة'),
        f('rear_blade', 'Rear wiper blade worn', 'شفرة المساحة الخلفية تالفة'),
        f('washer', 'Washer not working', 'بخاخ الماء لا يعمل'),
        f('reservoir', 'Washer reservoir damaged', 'خزان ماء المساحات تالف'),
      ]),
      check('power_windows', 'Power windows', 'النوافذ الكهربائية', [
        f('main_switch', 'Main window switch faulty', 'مفتاح النوافذ الرئيسي معطل'),
        f('one_not_working', 'A window does not work', 'إحدى النوافذ لا تعمل'),
        f('slow', 'Window moves slowly or stops', 'النافذة بطيئة أو تتوقف'),
      ]),
      check('power_seats', 'Power seats', 'المقاعد الكهربائية', [
        f('not_working', 'Power seat not working', 'المقعد الكهربائي لا يعمل'),
        f('switch_broken', 'Seat switch broken', 'مفتاح المقعد مكسور'),
        f('partial', 'Power seat works partly', 'المقعد يعمل جزئياً'),
      ]),
      check('mirrors', 'Side mirrors', 'المرايا الجانبية', [
        f('not_folding', 'Mirror does not fold', 'المرآة لا تنطوي'),
        f('not_adjusting', 'Mirror does not adjust', 'المرآة لا تتحرك'),
        f('broken', 'Mirror broken', 'المرآة مكسورة'),
        f('switch_broken', 'Mirror switch broken', 'مفتاح المرايا مكسور'),
      ]),
      check('sunroof', 'Sunroof or panorama', 'فتحة السقف أو البانوراما', [
        f('not_working', 'Sunroof not working', 'فتحة السقف لا تعمل'),
        f('service', 'Sunroof needs service', 'فتحة السقف بحاجة صيانة'),
        f('shade', 'Sunroof shade not working', 'ستارة الفتحة لا تعمل'),
      ]),
      check('warning_lights', 'Dashboard warning lights', 'إشارات التحذير في العدادات', [
        f('engine', 'Engine warning light on', 'إشارة المحرك مضاءة'),
        f('airbag', 'Airbag warning light on', 'إشارة الوسائد الهوائية مضاءة'),
        f('abs', 'ABS or brake warning light on', 'إشارة الفرامل أو ABS مضاءة'),
        f('other', 'Other warning light on', 'إشارة تحذير أخرى مضاءة'),
      ]),
    ],
  },
  {
    key: 'ac',
    en: 'Air conditioning',
    ar: 'نظام التكييف',
    points: [
      check('ac_controls', 'Climate control panel', 'لوحة التحكم بالتكييف', [
        f('not_working', 'Control panel not working', 'لوحة التحكم لا تعمل'),
        f('partial', 'Control panel works partly', 'لوحة التحكم تعمل جزئياً'),
      ]),
      check('ac_cooling', 'Cooling performance', 'أداء التبريد', [
        f('service', 'AC needs service', 'التكييف بحاجة صيانة'),
        f('leak', 'Refrigerant leak from pipe or hose', 'تسريب غاز من الأنابيب'),
        f('compressor', 'Compressor weak', 'الكمبروسر ضعيف'),
        f('condenser', 'Condenser needs replacing', 'الكوندنسر بحاجة تبديل'),
        f('recharge', 'Needs gas refill, then re-check', 'بحاجة تعبئة غاز ثم إعادة فحص'),
      ]),
      check('heater', 'Heating', 'التدفئة', [
        f('bypassed', 'Heater hoses bypassed', 'خراطيم التدفئة ملغاة'),
        f('leak', 'Coolant leak from heater hose', 'تسريب ماء من خرطوم التدفئة'),
      ]),
      check('blower', 'Blower and cooling fans', 'مروحة التكييف ومراوح التبريد', [
        f('weak', 'Fan weak', 'المروحة ضعيفة'),
        f('noise', 'Noise from blower fan', 'صوت من مروحة التكييف'),
      ]),
      check('rear_ac', 'Rear air conditioning', 'التكييف الخلفي', [
        f('not_working', 'Rear AC not working', 'التكييف الخلفي لا يعمل'),
        f('weak', 'Rear AC weak', 'التكييف الخلفي ضعيف'),
      ]),
    ],
  },
  {
    key: 'body',
    en: 'Body and paint',
    ar: 'الهيكل الخارجي والدهان',
    points: [
      panel('hood', 'Hood', 'غطاء المحرك (البونيت)'),
      panel('fender_fl', 'Front left fender', 'الرفرف الأمامي الأيسر'),
      panel('door_fl', 'Front left door', 'الباب الأمامي الأيسر'),
      panel('door_rl', 'Rear left door', 'الباب الخلفي الأيسر'),
      panel('fender_rl', 'Rear left fender', 'الرفرف الخلفي الأيسر'),
      panel('trunk', 'Trunk lid or tailgate', 'باب الشنطة'),
      panel('fender_rr', 'Rear right fender', 'الرفرف الخلفي الأيمن'),
      panel('door_rr', 'Rear right door', 'الباب الخلفي الأيمن'),
      panel('door_fr', 'Front right door', 'الباب الأمامي الأيمن'),
      panel('fender_fr', 'Front right fender', 'الرفرف الأمامي الأيمن'),
      panel('roof', 'Roof', 'السقف'),
      panel('bumper_f', 'Front bumper', 'الصدام الأمامي'),
      panel('bumper_r', 'Rear bumper', 'الصدام الخلفي'),
      check('windshield', 'Windshield', 'الزجاج الأمامي', [
        f('replaced', 'Windshield replaced before', 'الزجاج الأمامي مبدَّل'),
        f('cracked', 'Windshield cracked', 'الزجاج الأمامي مشروخ'),
        f('chip', 'Stone chip on windshield', 'ضربة حجر في الزجاج الأمامي'),
        f('seal', 'Windshield seal damaged', 'ربل الزجاج الأمامي تالف'),
      ]),
      check('rear_glass', 'Rear glass', 'الزجاج الخلفي', [
        f('replaced', 'Rear glass replaced before', 'الزجاج الخلفي مبدَّل'),
        f('cracked', 'Rear glass cracked', 'الزجاج الخلفي مشروخ'),
        f('defrost', 'Rear defroster not working', 'مزيل الضباب الخلفي لا يعمل'),
      ]),
      check('door_seals', 'Door seals', 'ربل الأبواب', [
        f('damaged', 'Door seal damaged', 'ربل الباب تالف'),
        f('replace', 'Door seal needs replacing', 'ربل الباب بحاجة تبديل'),
      ]),
      check('interior', 'Interior condition', 'الحالة الداخلية', [
        f('seats', 'Seats worn or torn', 'المقاعد مهترئة أو ممزقة'),
        f('covers', 'Seat covers changed', 'كسوة المقاعد مغيَّرة'),
        f('headliner', 'Headliner needs fixing', 'بطانة السقف بحاجة إصلاح'),
        f('dashboard', 'Dashboard cracked or repaired', 'الطبلون مشروخ أو مُصلَّح'),
        f('trim', 'Door trim cracked or broken', 'كسوة الأبواب مشروخة أو مكسورة'),
      ]),
    ],
  },
  {
    key: 'chassis',
    en: 'Chassis and frame',
    ar: 'الشاصي والهيكل',
    points: [
      check(
        'chassis_fl',
        'Front left chassis rail',
        'الشاصي الأمامي الأيسر',
        CHASSIS_FINDINGS('front left', 'الأمامي الأيسر'),
      ),
      check(
        'chassis_fr',
        'Front right chassis rail',
        'الشاصي الأمامي الأيمن',
        CHASSIS_FINDINGS('front right', 'الأمامي الأيمن'),
      ),
      check(
        'chassis_rl',
        'Rear left chassis rail',
        'الشاصي الخلفي الأيسر',
        CHASSIS_FINDINGS('rear left', 'الخلفي الأيسر'),
      ),
      check(
        'chassis_rr',
        'Rear right chassis rail',
        'الشاصي الخلفي الأيمن',
        CHASSIS_FINDINGS('rear right', 'الخلفي الأيمن'),
      ),
      check('underbody', 'Underbody', 'الهيكل السفلي', [
        f('stone_hits', 'Stone hits under the car', 'ضربات حجارة أسفل السيارة'),
        f('rust', 'Rust under the car', 'صدأ أسفل السيارة'),
        f('body_mounts', 'Body mounts need replacing', 'قواعد الهيكل بحاجة تبديل'),
        f('cover', 'Underbody cover missing or broken', 'غطاء الحماية السفلي مفقود أو مكسور'),
      ]),
      check('frame_front', 'Front structure', 'الواجهة الأمامية', [
        f('accident', 'Front accident', 'حادث أمامي'),
        f('repaired', 'Front accident, structure repaired', 'حادث أمامي مع إصلاح الهيكل'),
        f('cut_welded', 'Front accident, structure cut and welded', 'حادث أمامي مع قص ولحام'),
      ]),
      check('frame_rear', 'Rear structure', 'الواجهة الخلفية', [
        f('accident', 'Rear accident', 'حادث خلفي'),
        f('repaired', 'Rear accident, structure repaired', 'حادث خلفي مع إصلاح الهيكل'),
        f('cut_welded', 'Rear accident, structure cut and welded', 'حادث خلفي مع قص ولحام'),
      ]),
      check('frame_left', 'Left side structure', 'هيكل الجانب الأيسر', [
        f('repaired', 'Left side accident, repaired', 'حادث في الجانب الأيسر مُصلَّح'),
        f('cut_welded', 'Left side panel cut and welded', 'قص ولحام في الجانب الأيسر'),
        f('sill', 'Left sill dented or broken', 'العتبة اليسرى مطعوجة أو مكسورة'),
      ]),
      check('frame_right', 'Right side structure', 'هيكل الجانب الأيمن', [
        f('repaired', 'Right side accident, repaired', 'حادث في الجانب الأيمن مُصلَّح'),
        f('cut_welded', 'Right side panel cut and welded', 'قص ولحام في الجانب الأيمن'),
        f('sill', 'Right sill dented or broken', 'العتبة اليمنى مطعوجة أو مكسورة'),
      ]),
      check(
        'frame_upper',
        'Upper structure (pillars and roof rails)',
        'الهيكل العلوي (الأعمدة وحواف السقف)',
        [
          f('repaired', 'Upper structure repaired', 'الهيكل العلوي مُصلَّح'),
          f('dent', 'Upper structure dented', 'طعجة في الهيكل العلوي'),
          f('cut_welded', 'Upper structure cut and welded', 'قص ولحام في الهيكل العلوي'),
        ],
      ),
    ],
  },
  {
    key: 'suspension',
    en: 'Suspension and steering',
    ar: 'نظام التعليق والتوجيه',
    points: [
      check('shocks_front', 'Front shock absorbers', 'المساعدات الأمامية', [
        f('replace', 'Front shocks need replacing', 'المساعدات الأمامية بحاجة تبديل'),
        f('mounts', 'Front shock mounts or bushes worn', 'قواعد المساعدات الأمامية تالفة'),
        f('weak', 'Front shocks weak', 'المساعدات الأمامية ضعيفة'),
        f('modified', 'Front suspension modified', 'التعليق الأمامي معدَّل'),
        f(
          'air_hydraulic',
          'Air or hydraulic suspension needs service',
          'التعليق الهوائي أو الهيدروليكي بحاجة صيانة',
        ),
      ]),
      check('shocks_rear', 'Rear shock absorbers', 'المساعدات الخلفية', [
        f('replace', 'Rear shocks need replacing', 'المساعدات الخلفية بحاجة تبديل'),
        f('mounts', 'Rear shock mounts or bushes worn', 'قواعد المساعدات الخلفية تالفة'),
        f('weak', 'Rear shocks weak', 'المساعدات الخلفية ضعيفة'),
        f('air_bag', 'Rear air spring needs replacing', 'بالون التعليق الخلفي بحاجة تبديل'),
        f('modified', 'Rear suspension modified', 'التعليق الخلفي معدَّل'),
      ]),
      check('arms_front', 'Front control arms and bushes', 'المقصات والجلب الأمامية', [
        f('bushes', 'Front arm bushes worn', 'جلب المقصات الأمامية تالفة'),
        f('arm', 'Front control arm needs replacing', 'المقص الأمامي بحاجة تبديل'),
        f('ball_joint', 'Front ball joint worn', 'الكرة الأمامية تالفة'),
      ]),
      check('arms_rear', 'Rear control arms and bushes', 'المقصات والجلب الخلفية', [
        f('bushes', 'Rear arm bushes worn', 'جلب المقصات الخلفية تالفة'),
        f('arm', 'Rear control arm needs replacing', 'المقص الخلفي بحاجة تبديل'),
        f('leaf', 'Leaf spring bushes worn', 'جلب اليايات تالفة'),
      ]),
      check('steering', 'Steering', 'نظام التوجيه (الدركسون)', [
        f('rack_leak', 'Oil leak from steering rack', 'تسريب زيت من علبة الدركسون'),
        f('tie_rod', 'Tie rod end worn', 'أطراف الدركسون تالفة'),
        f('play', 'Play in the steering', 'فراغ (لعب) في الدركسون'),
        f('noise', 'Noise from steering', 'صوت من الدركسون'),
        f('pump_leak', 'Oil leak from steering pump', 'تسريب من طرمبة الدركسون'),
      ]),
      check('subframe_front', 'Front subframe', 'الدنجل (الإطار الفرعي) الأمامي', [
        f('dent', 'Front subframe dented', 'طعجة في الدنجل الأمامي'),
        f('repaired', 'Front subframe repaired', 'الدنجل الأمامي مُصلَّح'),
        f('mounts', 'Front subframe mounts worn', 'قواعد الدنجل الأمامي تالفة'),
      ]),
      check('subframe_rear', 'Rear subframe', 'الدنجل (الإطار الفرعي) الخلفي', [
        f('dent', 'Rear subframe dented', 'طعجة في الدنجل الخلفي'),
        f('repaired', 'Rear subframe repaired', 'الدنجل الخلفي مُصلَّح'),
        f('mounts', 'Rear subframe mounts worn', 'قواعد الدنجل الخلفي تالفة'),
      ]),
      check('mounts', 'Engine, gearbox and differential mounts', 'كراسي المحرك والجير والدفرنس', [
        f('engine', 'Engine mount worn', 'كرسي المحرك تالف'),
        f('gearbox', 'Gearbox mount worn', 'كرسي الجير تالف'),
        f('diff', 'Differential mount worn', 'كرسي الدفرنس تالف'),
      ]),
      check('stabilizers', 'Anti-roll bars and links', 'عمود التوازن ووصلاته', [
        f('links', 'Anti-roll bar links worn', 'وصلات عمود التوازن تالفة'),
        f('bushes', 'Anti-roll bar bushes worn', 'جلب عمود التوازن تالفة'),
      ]),
      check('axles_front', 'Front drive shafts', 'العكوس الأمامية', [
        f('boot', 'Drive shaft boot torn', 'جلدة العكس ممزقة'),
        f('joint', 'Drive shaft noise or vibration', 'صوت أو اهتزاز من العكس'),
      ]),
      check('axles_rear', 'Rear drive shafts', 'العكوس الخلفية', [
        f('boot', 'Drive shaft boot torn', 'جلدة العكس ممزقة'),
        f('joint', 'Drive shaft noise or vibration', 'صوت أو اهتزاز من العكس'),
      ]),
    ],
  },
  {
    key: 'powertrain',
    en: 'Engine and transmission',
    ar: 'المحرك وناقل الحركة',
    points: [
      {
        key: 'engine_health',
        en: 'Engine health',
        ar: 'نسبة سلامة المحرك',
        kind: 'percent',
        findings: [],
      },
      check('engine', 'Engine condition', 'حالة المحرك', [
        f(
          'service',
          'Engine service due (oil, filters, plugs)',
          'المحرك بحاجة صيانة دورية (زيت، فلاتر، بواجي)',
        ),
        f('opened', 'Engine opened before', 'المحرك مفتوح سابقاً'),
        f('sump_opened', 'Oil sump opened before', 'كارتير الزيت مفتوح سابقاً'),
        f('belts', 'Drive belt or tensioner worn', 'السير أو الشداد تالف'),
        f('timing', 'Timing belt or chain needs checking', 'سير أو جنزير التوقيت بحاجة فحص'),
        f('smoke', 'Smoke from exhaust', 'دخان من العادم'),
      ]),
      check('gearbox', 'Gearbox condition', 'حالة ناقل الحركة (الجير)', [
        f('opened', 'Gearbox opened before', 'الجير مفتوح سابقاً'),
        f('pan_opened', 'Gearbox oil pan opened before', 'كارتير الجير مفتوح سابقاً'),
        f('housing', 'Gearbox housing cracked or repaired', 'جسم الجير مشروخ أو مُصلَّح'),
        f('selector', 'Gear selector cable needs adjusting', 'سلك تبديل الجير بحاجة ضبط'),
        f('replaced', 'Gearbox replaced before', 'الجير مبدَّل سابقاً'),
      ]),
      check('diagnostics', 'Diagnostic scan (fault codes)', 'الفحص بجهاز التشخيص (رموز الأعطال)', [
        f('engine', 'Engine fault codes', 'رموز أعطال في المحرك'),
        f('transmission', 'Transmission fault codes', 'رموز أعطال في الجير'),
        f('abs', 'Brake or ABS fault codes', 'رموز أعطال في الفرامل أو ABS'),
        f('airbag', 'Airbag fault codes', 'رموز أعطال في الوسائد الهوائية'),
        f('tpms', 'Tyre pressure sensor codes', 'رموز أعطال حساسات ضغط الإطارات'),
        f('communication', 'Lost communication or low voltage codes', 'رموز انقطاع اتصال أو جهد منخفض'),
      ]),
      check('oil_leaks', 'Oil leaks', 'تسريب الزيوت', [
        f('valve_cover', 'Oil leak from valve cover gasket', 'تسريب من وجه غطاء البلوف'),
        f('timing_cover', 'Oil leak from timing cover', 'تسريب من غطاء التوقيت'),
        f('front_seal', 'Oil leak from front crank seal', 'تسريب من الصوفة الأمامية'),
        f('rear_seal', 'Oil leak from rear crank seal', 'تسريب من الصوفة الخلفية'),
        f('sump', 'Oil leak from oil sump', 'تسريب من كارتير الزيت'),
        f('cooler', 'Oil leak from oil cooler or hose', 'تسريب من مبرد الزيت أو خرطومه'),
      ]),
      check('coolant', 'Cooling system', 'نظام التبريد', [
        f('radiator', 'Coolant leak from radiator', 'تسريب ماء من الرديتر'),
        f('cap', 'Radiator cap needs replacing', 'غطاء الرديتر بحاجة تبديل'),
        f('fluid', 'Coolant needs replacing', 'ماء التبريد بحاجة تبديل'),
        f('hose', 'Coolant leak from hose', 'تسريب ماء من الخراطيم'),
        f('pump', 'Coolant leak from water pump', 'تسريب من طرمبة الماء'),
      ]),
      check('hybrid', 'Hybrid or electric drive system', 'نظام الدفع الهجين أو الكهربائي', [
        f('low_health', 'High-voltage system health low', 'صحة نظام الجهد العالي منخفضة'),
        f('cooling', 'Battery cooling fan needs cleaning', 'مروحة تبريد البطارية بحاجة تنظيف'),
      ]),
      check('driveshaft', 'Propeller shaft', 'عمود الدوران (الكردان)', [
        f('coupling', 'Rubber coupling worn', 'الكاوتش المرن تالف'),
        f('ujoint', 'Universal joint worn', 'الصليبة تالفة'),
        f('center_bearing', 'Centre bearing worn', 'البيلية الوسطى تالفة'),
        f('vibration', 'Propeller shaft vibration', 'اهتزاز في عمود الدوران'),
      ]),
      check('exhaust', 'Exhaust system', 'نظام العادم', [
        f('repaired', 'Exhaust repaired', 'العادم مُصلَّح'),
        f('modified', 'Exhaust modified', 'العادم معدَّل'),
        f('catalyst_removed', 'Catalytic converter removed', 'الدبة (المحول الحفاز) ملغاة'),
        f('leak', 'Exhaust leak', 'تسريب في العادم'),
        f('muffler', 'Muffler needs replacing', 'الشكمان بحاجة تبديل'),
      ]),
    ],
  },
  {
    key: 'safety',
    en: 'Safety',
    ar: 'أنظمة الأمان',
    points: [
      check('airbags', 'Airbags', 'الوسائد الهوائية', [
        f('deployed', 'Airbag deployed before', 'وسادة هوائية منفجرة سابقاً'),
        f('check_dash', 'Dashboard must be opened to check airbag', 'يلزم فك الطبلون لفحص الوسادة'),
      ]),
      check('tyres_front', 'Front tyres', 'الإطارات الأمامية', [
        f('replace', 'Front tyres need replacing', 'الإطارات الأمامية بحاجة تبديل'),
        f('uneven', 'Uneven tyre wear', 'تآكل غير منتظم في الإطارات'),
        f('old', 'Tyres older than five years', 'عمر الإطارات أكثر من خمس سنوات'),
        f('rim', 'Wheel rim scratched or bent', 'الجنط مخدوش أو معوج'),
      ]),
      check('tyres_rear', 'Rear tyres', 'الإطارات الخلفية', [
        f('replace', 'Rear tyres need replacing', 'الإطارات الخلفية بحاجة تبديل'),
        f('uneven', 'Uneven tyre wear', 'تآكل غير منتظم في الإطارات'),
        f('old', 'Tyres older than five years', 'عمر الإطارات أكثر من خمس سنوات'),
        f('rim', 'Wheel rim scratched or bent', 'الجنط مخدوش أو معوج'),
      ]),
      check('wheel_nuts', 'Wheel nuts', 'صواميل العجلات', [
        f('missing', 'Wheel nut missing', 'صامولة عجلة مفقودة'),
      ]),
      check('seat_belts', 'Seat belts', 'أحزمة الأمان', [
        f('faulty', 'Seat belt does not lock or retract', 'الحزام لا يقفل أو لا يرجع'),
        f('worn', 'Seat belt webbing worn', 'شريط الحزام تالف'),
      ]),
      check('abs', 'Anti-lock brakes (ABS)', 'نظام منع الانزلاق (ABS)', [
        f('unit', 'ABS unit faulty', 'وحدة ABS معطلة'),
        f('sensor', 'ABS sensor faulty', 'حساس ABS معطل'),
      ]),
      check('spare_tools', 'Spare wheel and tools', 'الإطار الاحتياطي والعدة', [
        f('tools_missing', 'Tools missing', 'العدة مفقودة'),
        f('spare_missing', 'Spare wheel missing', 'الإطار الاحتياطي مفقود'),
      ]),
    ],
  },
  {
    key: 'road_test',
    en: 'Road test',
    ar: 'اختبار الطريق',
    points: [
      check('rt_engine', 'Engine on the road', 'أداء المحرك على الطريق', [
        f('weak', 'Engine power weak', 'قوة المحرك ضعيفة'),
        f('misfire', 'Engine misfiring or hesitating', 'المحرك يرجف أو يتقطع'),
        f('service', 'Service engine, then re-test', 'صيانة المحرك ثم إعادة الاختبار'),
      ]),
      check('rt_transmission', 'Gearbox on the road', 'أداء الجير على الطريق', [
        f('delay', 'Delayed gear changes', 'تأخير في تبديل السرعات'),
        f('slip', 'Gearbox slipping', 'الجير يفلت'),
        f('jerk', 'Harsh or jerky shifts', 'نتعة عند التبديل'),
        f('vibration', 'Vibration from gearbox', 'اهتزاز من الجير'),
      ]),
      check('rt_4wd', 'Four-wheel drive', 'نظام الدفع الرباعي', [
        f('not_working', 'Four-wheel drive not engaging', 'الدفع الرباعي لا يعشق'),
        f('switch', 'Four-wheel drive switch faulty', 'مفتاح الدفع الرباعي معطل'),
        f('lock', 'Differential lock not working', 'قفل الدفرنس لا يعمل'),
        f('transfer_noise', 'Noise from transfer case', 'صوت من صندوق التوزيع (الترانسفير)'),
      ]),
      check('rt_diff_front', 'Front differential', 'الدفرنس الأمامي', [
        f('noise', 'Noise from front differential', 'صوت من الدفرنس الأمامي'),
        f('play', 'Play in front differential', 'فراغ في الدفرنس الأمامي'),
      ]),
      check('rt_diff_rear', 'Rear differential', 'الدفرنس الخلفي', [
        f('noise', 'Noise from rear differential', 'صوت من الدفرنس الخلفي'),
        f('play', 'Play in rear differential', 'فراغ في الدفرنس الخلفي'),
      ]),
      check('rt_alignment', 'Wheel alignment and balance', 'ميزان الأذرعة وترصيص العجلات', [
        f('alignment', 'Needs wheel alignment', 'بحاجة ضبط ميزان'),
        f('balance', 'Needs wheel balancing', 'بحاجة ترصيص'),
        f('pulls', 'Car pulls to one side', 'السيارة تسحب لجهة'),
      ]),
      check('rt_brakes', 'Brakes', 'الفرامل', [
        f('front_pads', 'Front pads and discs need replacing', 'فحمات وأقراص الفرامل الأمامية بحاجة تبديل'),
        f('rear_pads', 'Rear pads and discs need replacing', 'فحمات وأقراص الفرامل الخلفية بحاجة تبديل'),
        f(
          'vibration',
          'Brake judder (discs need skimming or replacing)',
          'رجفة عند الفرملة (الأقراص بحاجة خرط أو تبديل)',
        ),
        f('master', 'Brake master cylinder faulty', 'الطرمبة الرئيسية للفرامل معطلة'),
        f('service', 'Brake system needs service', 'نظام الفرامل بحاجة صيانة'),
      ]),
      check('rt_cruise', 'Cruise control', 'مثبت السرعة', [
        f('not_working', 'Cruise control not working', 'مثبت السرعة لا يعمل'),
      ]),
      check('rt_ev_mode', 'Hybrid or electric mode', 'وضع القيادة الهجين أو الكهربائي', [
        f('not_engaging', 'Electric mode does not engage', 'الوضع الكهربائي لا يعمل'),
        f('weak', 'Electric assist weak', 'الدعم الكهربائي ضعيف'),
      ]),
    ],
  },
];

/** Notes for the report as a whole (shown at the top, like the inspector's summary). */
export const INSPECTION_NOTE_KINDS = ['important', 'wear', 'other'] as const;
export type InspectionNoteKind = (typeof INSPECTION_NOTE_KINDS)[number];

const POINTS = new Map(
  INSPECTION_SECTIONS.flatMap((s) => s.points.map((p) => [p.key, { section: s, point: p }] as const)),
);
const SECTION_KEYS = INSPECTION_SECTIONS.map((s) => s.key);
export const INSPECTION_POINT_COUNT = POINTS.size;

export function inspectionPoint(key: string) {
  return POINTS.get(key);
}

/** Body panels in drawing order (the body map and the paint-thickness table). */
export const BODY_PANELS = INSPECTION_SECTIONS.flatMap((s) => s.points).filter((p) => p.kind === 'panel');

/**
 * Paint thickness bands in micrometres. Factory paint on steel is usually 80–160 µm; well above
 * that suggests refinishing or filler. A hint for the inspector, never a rating by itself.
 */
export const PAINT_MICRONS = { max: 2000, typicalMax: 160, refinishedFrom: 200, fillerFrom: 400 } as const;
export type PaintBand = 'original' | 'thick' | 'refinished' | 'filler';
export function paintBand(microns: number): PaintBand {
  if (microns >= PAINT_MICRONS.fillerFrom) return 'filler';
  if (microns >= PAINT_MICRONS.refinishedFrom) return 'refinished';
  if (microns > PAINT_MICRONS.typicalMax) return 'thick';
  return 'original';
}

// ── scoring (docs/KPI_DICTIONARY.md: inspection score) ─────────────────────────

/** Points per rating; "not available" is left out of the score entirely. */
export const RATING_VALUE: Record<Exclude<InspectionRating, 'not_available'>, number> = {
  very_good: 100,
  good: 60,
  bad: 0,
};
export const INSPECTION_GRADES = [
  { grade: 'A+', min: 95 },
  { grade: 'A', min: 88 },
  { grade: 'B+', min: 80 },
  { grade: 'B', min: 70 },
  { grade: 'C', min: 60 },
  { grade: 'D', min: 50 },
  { grade: 'F', min: 0 },
] as const;
export type InspectionGrade = (typeof INSPECTION_GRADES)[number]['grade'];

export interface RatingSummary {
  total: number;
  counts: Record<InspectionRating, number>;
  /** Share of each rating among the rated points (not available excluded), two decimals. */
  percentages: Record<Exclude<InspectionRating, 'not_available'>, number>;
  /** 0–100, one decimal; null when nothing was rated. */
  score: number | null;
  grade: InspectionGrade | null;
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

export function gradeFor(score: number): InspectionGrade {
  return INSPECTION_GRADES.find((g) => score >= g.min)!.grade;
}

export function summarizeRatings(ratings: readonly (InspectionRating | null | undefined)[]): RatingSummary {
  const counts: Record<InspectionRating, number> = { very_good: 0, good: 0, bad: 0, not_available: 0 };
  for (const r of ratings) if (r) counts[r] += 1;
  const rated = counts.very_good + counts.good + counts.bad;
  const pct = (n: number) => (rated ? round((n / rated) * 100, 2) : 0);
  const score = rated
    ? round((counts.very_good * RATING_VALUE.very_good + counts.good * RATING_VALUE.good) / rated, 1)
    : null;
  return {
    total: rated + counts.not_available,
    counts,
    percentages: { very_good: pct(counts.very_good), good: pct(counts.good), bad: pct(counts.bad) },
    score,
    grade: score === null ? null : gradeFor(score),
  };
}

// ── input schemas ────────────────────────────────────────────────────────────

const version = z.number().int().min(1);
const note = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const pointResultSchema = z
  .object({
    key: z.string().refine((k) => POINTS.has(k), 'unknown check point'),
    rating: z.enum(INSPECTION_RATINGS).nullable(),
    findings: z.array(z.string().max(40)).max(12).default([]),
    note: note(500),
    /** Paint thickness (µm) for a body panel, or the health percentage for a percent point. */
    reading: z.number().int().min(0).max(PAINT_MICRONS.max).nullable().default(null),
  })
  .superRefine((p, ctx) => {
    const found = POINTS.get(p.key);
    if (!found) return;
    const { point } = found;
    const allowed = new Set(point.findings.map((x) => x.key));
    const bad = p.findings.filter((x) => !allowed.has(x));
    if (bad.length)
      ctx.addIssue({
        code: 'custom',
        path: ['findings'],
        message: `not a finding of this point: ${bad.join(', ')}`,
      });
    if (new Set(p.findings).size !== p.findings.length)
      ctx.addIssue({ code: 'custom', path: ['findings'], message: 'a finding is listed twice' });
    if (p.reading !== null) {
      if (point.kind === 'check')
        ctx.addIssue({ code: 'custom', path: ['reading'], message: 'this point takes no reading' });
      if (point.kind === 'percent' && p.reading > 100)
        ctx.addIssue({ code: 'custom', path: ['reading'], message: 'a percentage is 0–100' });
    }
    if ((p.rating === 'very_good' || p.rating === 'not_available') && p.findings.length > 0)
      ctx.addIssue({
        code: 'custom',
        path: ['findings'],
        message: 'findings mean the point is not very good; rate it good or bad',
      });
    if (p.rating === 'bad' && p.findings.length === 0 && !p.note)
      ctx.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'say what is wrong: tick a finding or write a note',
      });
    if (p.rating === 'not_available' && p.reading !== null)
      ctx.addIssue({
        code: 'custom',
        path: ['reading'],
        message: 'a point that is not available has no reading',
      });
  });
export type PointResultInput = z.infer<typeof pointResultSchema>;

/** Saves the draft: the points sent replace the stored ones (empty points are simply left out). */
export const saveInspectionSchema = z
  .object({
    version,
    odometer: z.number().int().min(0).max(5_000_000).nullable().default(null),
    notes: z
      .object({ important: note(2000), wear: note(2000), other: note(2000) })
      .default({ important: null, wear: null, other: null }),
    sectionNotes: z
      .array(z.object({ section: z.enum(SECTION_KEYS as [string, ...string[]]), note: note(1000) }))
      .max(SECTION_KEYS.length)
      .default([]),
    points: z.array(pointResultSchema).max(POINTS.size),
  })
  .superRefine((v, ctx) => {
    const keys = v.points.map((p) => p.key);
    if (new Set(keys).size !== keys.length)
      ctx.addIssue({ code: 'custom', path: ['points'], message: 'a check point is listed twice' });
    const sections = v.sectionNotes.map((s) => s.section);
    if (new Set(sections).size !== sections.length)
      ctx.addIssue({ code: 'custom', path: ['sectionNotes'], message: 'a section is listed twice' });
  });
export type SaveInspectionInput = z.infer<typeof saveInspectionSchema>;

export const inspectionVersionSchema = z.object({ version });
export type InspectionVersionInput = z.infer<typeof inspectionVersionSchema>;

/** Points still missing before an inspection can be completed (every point needs a rating). */
export function missingRatings(stored: readonly { key: string; rating: string | null }[]): string[] {
  const rated = new Set(stored.filter((p) => p.rating).map((p) => p.key));
  return [...POINTS.keys()].filter((k) => !rated.has(k));
}

export const SHARE_LINK_DAYS = { default: 30, max: 180 } as const;
export const createShareLinkSchema = z.object({
  expiresInDays: z.number().int().min(1).max(SHARE_LINK_DAYS.max).default(SHARE_LINK_DAYS.default),
});
export type CreateShareLinkInput = z.infer<typeof createShareLinkSchema>;

/** Share tokens: 32 random bytes, base64url (43 characters). Only their SHA-256 is stored. */
export const shareTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/** Photo upload fields: the check point the photos belong to, and an optional caption. */
export const inspectionPhotoMetaSchema = z.object({
  pointKey: z.string().refine((k) => POINTS.has(k), 'unknown check point'),
  caption: note(200),
});
export type InspectionPhotoMetaInput = z.infer<typeof inspectionPhotoMetaSchema>;
