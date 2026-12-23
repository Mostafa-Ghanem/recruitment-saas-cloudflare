import { type Market } from '@/lib/server/market-settings'

const en = {
  title: 'Country settings',
  description:
    'Defaults for new offers, interviews, requisitions and campaign spend. Records already saved do not change.',
  notAdvice:
    'These are editable starting values, not legal advice. Check what applies to your company.',
  home: 'Default country',
  country: 'Hiring country',
  countries: { EG: 'Egypt', SA: 'Saudi Arabia' },
  currency: 'Currency',
  currencies: { EGP: 'Egyptian pound (EGP)', SAR: 'Saudi riyal (SAR)' },
  zone: 'Time zone',
  contract: 'Contract type',
  contracts: { indefinite: 'Open-ended', fixed_term: 'Fixed-term' },
  days: 'Working days',
  dayNames: [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday'
  ],
  documents: 'Required documents, one per line',
  documentsHint: 'They fill the conditions before joining of a new offer.',
  suggested: {
    EG: ['Copy of national ID', 'Qualification certificate'],
    SA: ['Copy of national ID or residency permit', 'Qualification certificate']
  },
  separator: ', ',
  save: 'Save country settings',
  saved: 'Country settings saved.',
  stale: 'Someone else saved these settings. The latest values are shown.',
  failed: 'The settings were not saved.'
}

const ar: typeof en = {
  title: 'إعدادات الدول',
  description:
    'قيم افتراضية للعروض والمقابلات وطلبات التوظيف وإنفاق الحملات الجديدة. السجلات المحفوظة لا تتغير.',
  notAdvice:
    'هذه قيم مبدئية قابلة للتعديل وليست استشارة قانونية. راجع ما ينطبق على شركتك.',
  home: 'الدولة الافتراضية',
  country: 'دولة التوظيف',
  countries: { EG: 'مصر', SA: 'السعودية' },
  currency: 'العملة',
  currencies: { EGP: 'الجنيه المصري (EGP)', SAR: 'الريال السعودي (SAR)' },
  zone: 'المنطقة الزمنية',
  contract: 'نوع العقد',
  contracts: { indefinite: 'غير محدد المدة', fixed_term: 'محدد المدة' },
  days: 'أيام العمل',
  dayNames: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  documents: 'المستندات المطلوبة، مستند في كل سطر',
  documentsHint: 'تملأ شروط ما قبل المباشرة في العرض الجديد.',
  suggested: {
    EG: ['صورة بطاقة الرقم القومي', 'شهادة المؤهل'],
    SA: ['صورة الهوية الوطنية أو الإقامة', 'شهادة المؤهل']
  },
  separator: '، ',
  save: 'حفظ إعدادات الدول',
  saved: 'تم حفظ إعدادات الدول.',
  stale: 'حفظ شخص آخر هذه الإعدادات. تظهر الآن أحدث القيم.',
  failed: 'لم تُحفظ الإعدادات.'
}

export const marketWords = { en, ar }

/** The contract type and working days, as a line of an offer's terms. */
export function marketTerms(market: Market, ar_: boolean): string {
  const t = ar_ ? ar : en
  const days = market.workingDays.map((day) => t.dayNames[day]).join(t.separator)
  return `${t.contract}: ${t.contracts[market.contractType]}\n${t.days}: ${days}`
}
