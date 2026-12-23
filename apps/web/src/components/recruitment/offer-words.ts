import {
  type ConditionState,
  type Currency,
  type OfferState
} from '@/lib/server/offers'

const states: Record<'ar' | 'en', Record<OfferState, string>> = {
  ar: {
    pending: 'بانتظار اعتماد مدير الشركة',
    approved: 'معتمد',
    returned: 'أُعيد للتعديل',
    accepted: 'قبله المرشح',
    declined: 'رفضه المرشح'
  },
  en: {
    pending: 'Waiting for an administrator',
    approved: 'Approved',
    returned: 'Returned for changes',
    accepted: 'Accepted by the candidate',
    declined: 'Declined by the candidate'
  }
}
/** Badge of the version that counts. */
export const offerTone = {
  pending: 'warn',
  approved: 'info',
  returned: 'warn',
  accepted: 'ok',
  declined: 'destructive'
} as const

const conditionStates: Record<'ar' | 'en', Record<ConditionState, string>> = {
  ar: { open: 'مطلوب', met: 'تم', waived: 'أُعفي منه' },
  en: { open: 'Open', met: 'Met', waived: 'Waived' }
}
const currencies: Record<'ar' | 'en', Record<Currency, string>> = {
  ar: { EGP: 'جنيه مصري', SAR: 'ريال سعودي' },
  en: { EGP: 'Egyptian pound (EGP)', SAR: 'Saudi riyal (SAR)' }
}

export const offerWords = {
  ar: {
    states: states.ar,
    conditionStates: conditionStates.ar,
    currencies: currencies.ar,
    title: 'العرض الوظيفي',
    loading: 'جارٍ تحميل العرض…',
    loadFailed: 'تعذر تحميل العرض.',
    retry: 'إعادة المحاولة',
    none: 'لم تُسجل شروط عرض بعد.',
    version: (n: string) => `الإصدار ${n}`,
    earlier: (n: string) => `الإصدارات السابقة (${n})`,
    replaced: 'حل محله إصدار أحدث',
    // The four monthly amounts, then their sum.
    amounts: {
      basic: 'الراتب الأساسي',
      housing: 'بدل السكن',
      transport: 'بدل النقل',
      other: 'بدلات أخرى'
    },
    total: 'الإجمالي شهريًا',
    currency: 'العملة',
    startOn: 'تاريخ المباشرة المقترح',
    startOptional: 'تاريخ المباشرة المقترح (اختياري)',
    terms: 'شروط أخرى',
    termsOptional: 'شروط أخرى يقرؤها المرشح (اختياري)',
    conditions: 'شروط قبل المباشرة',
    conditionsField: 'شروط قبل المباشرة، شرط في كل سطر (اختياري)',
    conditionsHint: 'مثل الفحص الطبي أو أصول الشهادات. يقرؤها المرشح في العرض.',
    template: 'ابدأ من قالب',
    noTemplate: 'بدون قالب',
    changeNote: 'ما الذي تغيّر؟ (ملاحظة داخلية)',
    changed: 'سبب الإصدار:',
    decision: 'ملاحظة الاعتماد:',
    by: 'كتبه',
    decidedBy: 'راجعه',
    notContract:
      'قبول العرض ليس عقد عمل موثقًا. يُوقَّع العقد ويوثَّق بشكل منفصل خارج هذا النظام.',
    newVersion: 'إصدار جديد',
    firstVersion: 'تسجيل شروط العرض',
    versionTitle: 'شروط العرض',
    versionHint:
      'يُحفظ كإصدار جديد يحتاج اعتماد مدير الشركة، ويتوقف رابط الإصدار السابق فورًا. لن تُرسل أي رسالة.',
    overAccepted: 'قبل المرشح الإصدار الحالي. الإصدار الجديد يحتاج اعتمادًا وردًا جديدين.',
    invalid: 'أدخل راتبًا أساسيًا ومبالغ صحيحة، بحد أقصى خانتين عشريتين.',
    stale: 'تغيّر العرض قبل حفظك. لم يُحفظ شيء، أغلق النافذة وراجع العرض الحالي.',
    failed: 'تعذر الحفظ. بياناتك كما هي، أعد المحاولة.',
    save: 'حفظ الإصدار',
    saving: 'جارٍ الحفظ…',
    close: 'رجوع',
    approve: 'اعتماد العرض',
    approveNamed: (name: string) => `اعتماد عرض ${name}`,
    returnIt: 'إعادة للتعديل',
    returnNamed: (name: string) => `إعادة عرض ${name} للتعديل`,
    returnTitle: 'إعادة العرض للتعديل',
    returnHint: 'لا يمكن مشاركة العرض حتى يُكتب إصدار جديد ويُعتمد.',
    returnNote: 'ما المطلوب تعديله؟',
    waitingAdmin: 'لا يمكن إنشاء رابط حتى يعتمد مالك الشركة أو مديرها هذا الإصدار.',
    answer: 'تسجيل رد المرشح',
    answerTitle: 'تسجيل رد المرشح',
    answerHint: 'استخدمه إذا رد المرشح خارج الرابط. يتوقف الرابط ولا يمكن تغيير الرد.',
    answerNote: 'كيف وصل الرد؟ (اختياري)',
    accepted: 'قبل العرض',
    declined: 'رفض العرض',
    saveAnswer: 'حفظ الرد',
    markMet: 'تم',
    markOpen: 'إعادة فتح',
    waive: 'إعفاء',
    conditionAction: (action: string, label: string) => `${action}: ${label}`,
    conditionsLeft: 'لا يُعتمد التعيين حتى تكتمل الشروط أو يُعفى منها.',
    linkOut: (when: string) => `يوجد رابط صالح حتى ${when}. إنشاء رابط جديد يلغيه.`,
    approvals: 'عروض بانتظار الاعتماد',
    approvalsFailed: 'تعذر تحميل العروض المنتظرة.'
  },
  en: {
    states: states.en,
    conditionStates: conditionStates.en,
    currencies: currencies.en,
    title: 'Job offer',
    loading: 'Loading the offer…',
    loadFailed: 'Could not load the offer.',
    retry: 'Retry',
    none: 'No offer terms are recorded yet.',
    version: (n: string) => `Version ${n}`,
    earlier: (n: string) => `Earlier versions (${n})`,
    replaced: 'Replaced by a newer version',
    amounts: {
      basic: 'Basic salary',
      housing: 'Housing allowance',
      transport: 'Transport allowance',
      other: 'Other allowances'
    },
    total: 'Total a month',
    currency: 'Currency',
    startOn: 'Proposed start date',
    startOptional: 'Proposed start date (optional)',
    terms: 'Other terms',
    termsOptional: 'Other terms the candidate reads (optional)',
    conditions: 'Conditions before joining',
    conditionsField: 'Conditions before joining, one per line (optional)',
    conditionsHint:
      'Such as a medical check or original certificates. The candidate reads them in the offer.',
    template: 'Start from a template',
    noTemplate: 'No template',
    changeNote: 'What changed? (internal note)',
    changed: 'Reason for this version:',
    decision: 'Approval note:',
    by: 'Written by',
    decidedBy: 'Reviewed by',
    notContract:
      'Accepting the offer is not a notarised or authenticated employment contract. The contract is signed and authenticated separately, outside this system.',
    newVersion: 'New version',
    firstVersion: 'Record offer terms',
    versionTitle: 'Offer terms',
    versionHint:
      'Saved as a new version that needs an administrator’s approval. The previous version’s link stops working at once. No message is sent.',
    overAccepted:
      'The candidate accepted the current version. A new one needs approval and an answer again.',
    invalid: 'Enter a basic salary and exact amounts, with two decimal places at most.',
    stale:
      'The offer changed before you saved. Nothing was saved; close this and check the current offer.',
    failed: 'Could not save. Your entries are still here; try again.',
    save: 'Save version',
    saving: 'Saving…',
    close: 'Back',
    approve: 'Approve offer',
    approveNamed: (name: string) => `Approve the offer to ${name}`,
    returnIt: 'Return for changes',
    returnNamed: (name: string) => `Return the offer to ${name} for changes`,
    returnTitle: 'Return the offer for changes',
    returnHint: 'It cannot be shared until a new version is written and approved.',
    returnNote: 'What should change?',
    waitingAdmin:
      'A link can be created once an owner or administrator approves this version.',
    answer: 'Record the answer',
    answerTitle: 'Record the candidate’s answer',
    answerHint:
      'For an answer given outside the link. The link stops working and the answer cannot be changed.',
    answerNote: 'How did the answer arrive? (optional)',
    accepted: 'Accepted the offer',
    declined: 'Declined the offer',
    saveAnswer: 'Save answer',
    markMet: 'Mark met',
    markOpen: 'Reopen',
    waive: 'Waive',
    conditionAction: (action: string, label: string) => `${action}: ${label}`,
    conditionsLeft: 'The hire cannot be approved until these are met or waived.',
    linkOut: (when: string) =>
      `A link is valid until ${when}. Creating another replaces it.`,
    approvals: 'Offers waiting for approval',
    approvalsFailed: 'Could not load the waiting offers.'
  }
}

export type OfferWords = (typeof offerWords)['en']
