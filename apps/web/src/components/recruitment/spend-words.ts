import { type SpendCurrency } from '@/lib/server/campaign-spend'

export const spendWords = {
  ar: {
    title: 'تكلفة التوظيف حسب الحملة',
    hint: 'تكلفة كل حملة لها إنفاق يقع ضمن فترة التقرير. يُحسب كل بند كاملًا بمبلغه وأيامه، حتى الأيام خارج الفترة.',
    qualified:
      'المؤهل هو من وصل طلبه إلى مرحلة «مراجعة» أو تجاوزها في أي وقت. تُحسب التعيينات القائمة الآن.',
    currencies:
      'لا تُجمع العملات ولا تُحوَّل. إذا دُفع لحملة بعملتين فلكل عملة صف، وتكلفة كل صف جزء من التكلفة فقط.',
    attribution:
      'يُربط المتقدم بالحملة من رابط التقديم. الطلبات المضافة يدويًا أو المستوردة بلا حملة ولا تدخل هنا، فالأرقام تقديرية.',
    jobFilter: 'يُسجل الإنفاق لكل حملة لا لكل وظيفة. اختر «كل الوظائف» لعرض التكلفة.',
    none: 'لا يوجد إنفاق مسجل ضمن هذه الفترة.',
    tooMany: 'بنود الإنفاق في هذه الفترة كثيرة. اختر فترة أقصر.',
    noData: 'لا توجد بيانات',
    source: 'المصدر',
    campaign: 'الحملة',
    spend: 'الإنفاق',
    days: 'أيام الإنفاق',
    applicants: 'المتقدمون',
    perApplicant: 'تكلفة المتقدم',
    qualifiedCount: 'المؤهلون',
    perQualified: 'تكلفة المؤهل',
    hired: 'المعيّنون',
    perHire: 'تكلفة التعيين',
    unknown: 'متقدمون دون سجل مراحل، ولا يُعرف تأهلهم:',
    noCampaign: 'دون اسم حملة',
    entries: 'بنود الإنفاق',
    add: 'إضافة إنفاق',
    entryHint:
      'اكتب المصدر والحملة كما في رابط الوظيفة. لا يؤثر اختلاف حالة الأحرف أو المسافات.',
    campaignField: 'الحملة (اتركها فارغة إن لم تكن في الرابط)',
    amount: 'المبلغ',
    currency: 'العملة',
    from: 'أول يوم',
    to: 'آخر يوم',
    save: 'حفظ الإنفاق',
    cancel: 'إلغاء',
    edit: 'تعديل',
    remove: 'حذف',
    confirmRemove: 'تأكيد الحذف',
    empty: 'لا توجد بنود إنفاق بعد.',
    saved: 'حُفظ الإنفاق.',
    removed: 'حُذف البند.',
    invalid: 'أدخل المصدر، ومبلغًا أكبر من صفر، وفترة من يوم واحد إلى سنة.',
    stale: 'تغيّر هذا البند أو حُذف منذ فتحته، فلم يُحفظ شيء. راجع القائمة.',
    failed: 'تعذر الحفظ. لم يتغير شيء.',
    loading: 'جارٍ التحميل…',
    loadFailed: 'تعذر تحميل التكلفة.',
    retry: 'إعادة المحاولة',
    previous: 'السابق',
    next: 'التالي'
  },
  en: {
    title: 'Recruitment cost by campaign',
    hint: 'The cost of each campaign with spend inside the report period. An entry counts whole, with its full amount and all its days, including days outside the period.',
    qualified:
      'Qualified means the application reached Screening or a later stage at any time. Hires are those hired now.',
    currencies:
      'Currencies are never added or converted. A campaign paid in two currencies has a row for each, and each row is only part of its cost.',
    attribution:
      'An applicant belongs to a campaign through the application link. Applications added by hand or imported have no campaign and are not here, so treat the figures as estimates.',
    jobFilter:
      'Spend is recorded for a campaign, not for a job. Choose “All jobs” to see the cost.',
    none: 'No spend recorded in this period.',
    tooMany: 'This period has too many spend entries. Choose a shorter one.',
    noData: 'No data',
    source: 'Source',
    campaign: 'Campaign',
    spend: 'Spend',
    days: 'Spend days',
    applicants: 'Applicants',
    perApplicant: 'Cost per applicant',
    qualifiedCount: 'Qualified',
    perQualified: 'Cost per qualified',
    hired: 'Hired',
    perHire: 'Cost per hire',
    unknown: 'Applicants with no stage history, so not known to be qualified or not:',
    noCampaign: 'No campaign name',
    entries: 'Spend entries',
    add: 'Add spend',
    entryHint:
      'Write the source and campaign as they are in the job link. Letter case and extra spaces do not matter.',
    campaignField: 'Campaign (leave empty if the link has none)',
    amount: 'Amount',
    currency: 'Currency',
    from: 'First day',
    to: 'Last day',
    save: 'Save spend',
    cancel: 'Cancel',
    edit: 'Edit',
    remove: 'Delete',
    confirmRemove: 'Confirm deletion',
    empty: 'No spend entries yet.',
    saved: 'Spend saved.',
    removed: 'Entry deleted.',
    invalid:
      'Enter a source, an amount above zero and a period of one day to one year.',
    stale:
      'This entry was changed or deleted since you opened it, so nothing was saved. Check the list.',
    failed: 'Could not save. Nothing changed.',
    loading: 'Loading…',
    loadFailed: 'Could not load the cost.',
    retry: 'Retry',
    previous: 'Previous',
    next: 'Next'
  }
}
export type SpendWords = (typeof spendWords)['en']

const money = new Intl.NumberFormat('en', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})
export function moneyText(minor: number, currency: SpendCurrency): string {
  return `${money.format(minor / 100)} ${currency}`
}
