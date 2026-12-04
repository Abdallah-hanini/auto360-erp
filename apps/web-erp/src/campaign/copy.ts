import type { Locale } from '@erp/localization';

/**
 * All words of the Auto360 interactive film. Every key has both languages (the type requires it).
 * Claims are limited to what marketing/interactive-video/PRODUCT_AUDIT.md verifies.
 * The Arabic marketing copy needs review by a native copywriter before release.
 */
const entries = {
  title: ['Every part. Every job. One clear view.', 'كل قطعة. كل أمر عمل. صورة واحدة واضحة.'],
  intro: [
    'A short interactive film about Auto360 for automotive workshops and spare-parts businesses.',
    'فيلم تفاعلي قصير عن Auto360 لورش السيارات ومحلات قطع الغيار.',
  ],
  demoData: ['Demo data', 'بيانات تجريبية'],
  silent: [
    'This film has no sound. Captions carry the narration.',
    'هذا الفيلم بلا صوت، والتعليق مكتوب على الشاشة.',
  ],

  'hook.title': ['Every day brings a hundred moving parts.', 'كل يوم فيه تفاصيل كثيرة تتحرك معاً.'],
  'hook.sub': ['Your business deserves one clear view.', 'ومشروعك يستحق صورة واحدة واضحة.'],
  'hook.say': [
    'A busy automotive business has a lot to keep moving.',
    'في أعمال السيارات أمور كثيرة عليك متابعتها.',
  ],
  'chip.job': ['Job card', 'أمر عمل'],
  'chip.part': ['Spare part', 'قطعة غيار'],
  'chip.booking': ['Appointment', 'موعد'],
  'chip.invoice': ['Invoice', 'فاتورة'],
  'chip.bill': ['Supplier bill', 'فاتورة مورد'],
  'chip.vehicle': ['Vehicle', 'مركبة'],
  'chip.customer': ['Customer', 'عميل'],
  'chip.stock': ['Stock count', 'رصيد المخزون'],

  'reveal.title': ['Meet Auto360.', 'تعرّف على Auto360.'],
  'reveal.sub': ['Connected management for your automotive business.', 'إدارة مترابطة لأعمال سياراتك.'],
  'reveal.say': [
    'One system for the work behind every repair and every part.',
    'نظام واحد للعمل الذي خلف كل إصلاح وكل قطعة.',
  ],

  'choice.title': ['What do you want to bring into focus?', 'ما الذي تريد التركيز عليه؟'],
  'choice.help': ['Take your time. The film waits for you.', 'خذ وقتك، الفيلم ينتظر اختيارك.'],
  'journey.workshop': ['Workshop', 'الورشة'],
  'journey.workshop.help': ['Jobs, bookings and service work.', 'أوامر العمل والمواعيد وأعمال الصيانة.'],
  'journey.stock': ['Stock & purchasing', 'المخزون والمشتريات'],
  'journey.stock.help': ['Parts, stock value and supplier bills.', 'القطع وقيمة المخزون وفواتير الموردين.'],
  'journey.overview': ['Business overview', 'نظرة على الأعمال'],
  'journey.overview.help': ['Dashboard, reports and accounts.', 'لوحة المؤشرات والتقارير والحسابات.'],

  'workshop.a.title': ['Plan the day.', 'خطّط ليومك.'],
  'workshop.a.say': [
    'Bookings by day, with free bays at a glance.',
    'مواعيد كل يوم، والمنصات المتاحة بنظرة.',
  ],
  'workshop.b.title': ['Keep every job moving.', 'أبقِ كل أمر عمل في حركة.'],
  'workshop.b.say': [
    'See what is waiting, in the workshop, being checked or ready.',
    'اعرف ما ينتظر البدء، وما هو في الورشة أو الفحص أو جاهز.',
  ],
  'workshop.c.title': ['Every job, one card.', 'بطاقة واحدة لكل عمل.'],
  'workshop.c.say': [
    'The vehicle, the complaint, the work and each step of the job.',
    'المركبة والشكوى والأعمال وكل مرحلة من مراحل العمل.',
  ],

  'stock.a.title': ['Every part has a place.', 'لكل قطعة مكانها.'],
  'stock.a.say': [
    'Search parts by name, SKU or brand and see stock.',
    'ابحث عن القطعة بالاسم أو الرمز أو العلامة واعرف رصيدها.',
  ],
  'stock.b.title': ['Know what your stock is worth.', 'اعرف قيمة مخزونك.'],
  'stock.b.say': [
    'Stock value by category, checked against the ledger.',
    'قيمة المخزون حسب الفئة، ومطابقتها مع دفتر الأستاذ.',
  ],
  'stock.c.title': ['Keep suppliers in view.', 'تابع مورّديك.'],
  'stock.c.say': ['What you owe suppliers, by due date.', 'ما عليك للموردين حسب تاريخ الاستحقاق.'],

  'overview.a.title': ['See beyond the next job.', 'انظر أبعد من أمر العمل التالي.'],
  'overview.a.say': [
    'Revenue, profit and expenses from posted journals.',
    'الإيرادات والأرباح والمصروفات من القيود المرحّلة.',
  ],
  'overview.b.title': ['Open the report you need.', 'افتح التقرير الذي تحتاجه.'],
  'overview.b.say': [
    'Finance, stock, purchasing and workshop reports.',
    'تقارير المالية والمخزون والمشتريات والورشة.',
  ],
  'overview.c.title': ['Numbers that balance.', 'أرقام متوازنة.'],
  'overview.c.say': [
    'A trial balance that shows debits equal credits.',
    'ميزان مراجعة يبيّن تساوي المدين والدائن.',
  ],

  'connected.title': ['One operation. Connected workflows.', 'عمل واحد، ومسارات مترابطة.'],
  'connected.a.say': [
    'Parts issued to a job are recorded as stock movements.',
    'القطع المصروفة لأمر العمل تُسجَّل حركات مخزون.',
  ],
  'connected.b.say': [
    'The same job carries its quote, invoice and payments.',
    'وأمر العمل نفسه يحمل عرض السعر والفاتورة والمدفوعات.',
  ],
  'connected.c.say': [
    'And the overview is computed from posted journals.',
    'ولوحة المؤشرات تُحسب من القيود المرحّلة.',
  ],

  'full.workshop.say': ['Bookings and job cards for the workshop.', 'المواعيد وأوامر العمل للورشة.'],
  'full.stock.say': ['Parts and stock value for the store.', 'القطع وقيمة المخزون للمستودع.'],
  'full.overview.say': ['Dashboard and reports for the owner.', 'لوحة المؤشرات والتقارير للمالك.'],

  'end.title': ['Run your automotive business with clarity.', 'أدر أعمال سياراتك بوضوح.'],
  'end.sub': ['Every part. Every job. One clear view.', 'كل قطعة. كل أمر عمل. صورة واحدة واضحة.'],
  'end.say': ['Auto360. Every part. Every job. One clear view.', 'Auto360. كل قطعة، كل أمر عمل، بصورة أوضح.'],

  'end.closing': [
    'Explore Auto360: the workshop, the stock room and the whole business.',
    'استكشف Auto360: الورشة والمستودع والأعمال بأكملها.',
  ],

  'cta.workshop': ['Explore workshop management', 'استكشف إدارة الورشة'],
  'cta.stock': ['Explore inventory', 'استكشف المخزون'],
  'cta.overview': ['View dashboards & reports', 'اعرض لوحة المؤشرات والتقارير'],
  'cta.explore': ['Explore Auto360', 'استكشف Auto360'],

  'go.home': ['Auto360 home', 'الصفحة الرئيسية لـ Auto360'],
  'go.dashboard': ['Executive dashboard', 'لوحة الإدارة التنفيذية'],
  'go.reports': ['Reports', 'التقارير'],
  'go.trial': ['Trial balance', 'ميزان المراجعة'],
  'go.jobs': ['Job cards', 'بطاقات العمل'],
  'go.appointments': ['Appointments', 'المواعيد'],
  'go.parts': ['Parts', 'القطع'],
  'go.stock': ['Stock value', 'قيمة المخزون'],
  'go.bills': ['Supplier bills', 'فواتير الموردين'],

  'ui.play': ['Play', 'تشغيل'],
  'ui.start': ['Play the film', 'شغّل الفيلم'],
  'ui.pause': ['Pause', 'إيقاف مؤقت'],
  'ui.restart': ['Restart', 'من البداية'],
  'ui.replay': ['Replay', 'إعادة التشغيل'],
  'ui.position': ['Film position', 'موضع الفيلم'],
  'ui.captions': ['Captions', 'التعليق المكتوب'],
  'ui.transcript': ['Transcript', 'نص الفيلم'],
  'ui.change': ['Change my choice', 'غيّر اختياري'],
  'ui.skip': ['Skip to product', 'انتقل إلى المنتج'],
  'ui.watchFull': ['Watch the full film', 'شاهد الفيلم كاملاً'],
  'ui.explore': ['Explore the product', 'استكشف المنتج'],
  'ui.controls': ['Film controls', 'أزرار التحكم بالفيلم'],
  'ui.film': ['Auto360 interactive film', 'فيلم Auto360 التفاعلي'],
  'ui.inChapter': ['Open these screens in Auto360', 'افتح هذه الشاشات في Auto360'],
  'ui.signInNote': ['Product screens open after sign-in.', 'تُفتح شاشات المنتج بعد تسجيل الدخول.'],
  'ui.details': ['More about', 'المزيد عن'],
  'ui.close': ['Close', 'إغلاق'],
  'ui.imageError': ['This picture could not be loaded.', 'تعذّر تحميل هذه الصورة.'],
  'ui.retry': ['Try again', 'أعد المحاولة'],
  'ui.chosen': ['Chosen', 'اختيارك'],
  'ui.language': ['العربية', 'English'],
  'ui.textVersion': ['The film in text', 'الفيلم كنص'],
  'ui.noScript': [
    'The interactive film needs JavaScript. The same story and links are below.',
    'يحتاج الفيلم التفاعلي إلى JavaScript. القصة والروابط نفسها في الأسفل.',
  ],

  'hint.appointments': ['Each day of the week shows its bookings.', 'كل يوم من الأسبوع يعرض مواعيده.'],
  'hint.jobs': [
    'Open a card for its quote, parts, invoice and payments.',
    'افتح البطاقة لعرض السعر والقطع والفاتورة والمدفوعات.',
  ],
  'hint.job': ['Jobs can be grouped by type of work.', 'يمكن تصنيف أوامر العمل حسب نوع العمل.'],
  'hint.parts': [
    'Filter by category, brand, branch and stock status.',
    'صفِّ حسب الفئة والعلامة والفرع وحالة المخزون.',
  ],
  'hint.stock': [
    'Value is shown by category and compared with the ledger.',
    'تظهر القيمة حسب الفئة وتُقارن مع دفتر الأستاذ.',
  ],
  'hint.bills': [
    'Open bills are compared with the payables account.',
    'تُقارن الفواتير المفتوحة مع حساب الذمم الدائنة.',
  ],
  'hint.dashboard': ['Choose the months and the branch.', 'اختر الأشهر والفرع.'],
  'hint.reports': ['Each report states when it was computed.', 'كل تقرير يبيّن وقت احتسابه.'],
  'hint.trial': [
    'Opening, movement and closing balance of each account.',
    'الرصيد الافتتاحي والحركة والختامي لكل حساب.',
  ],
  'hint.jobParts': ['Each issued part has its stock movement number.', 'لكل قطعة مصروفة رقم حركة مخزون.'],
} as const satisfies Record<string, readonly [string, string]>;

export type CopyKey = keyof typeof entries;
export const COPY_KEYS = Object.keys(entries) as CopyKey[];

export function say(locale: Locale, key: CopyKey): string {
  return entries[key][locale === 'ar' ? 1 : 0];
}
