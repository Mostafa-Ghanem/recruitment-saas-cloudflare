export const requisitionWords = {
  ar: {
    title: 'طلبات الاحتياج',
    open: 'عرض الطلبات',
    close: 'إغلاق',
    hint: 'اطلب وظيفة بعدد وموازنة وفرع ومسؤول، ثم أنشئ منها وظيفة دون إعادة الإدخال.',
    add: 'طلب جديد',
    jobTitle: 'المسمى الوظيفي',
    department: 'القسم',
    branch: 'الفرع',
    type: 'نوع التوظيف',
    headcount: 'العدد المطلوب',
    budget: 'الموازنة الشهرية للفرد (اختياري)',
    currency: 'العملة',
    owner: 'المسؤول عن التوظيف',
    noOwner: 'غير محدد',
    needsApproval: 'يحتاج اعتماد المدير',
    save: 'حفظ الطلب',
    cancel: 'إلغاء',
    edit: 'تعديل',
    approve: 'اعتماد',
    giveBack: 'إعادة للتعديل',
    note: 'المطلوب تعديله',
    send: 'إرسال الملاحظة',
    returnedNote: 'ملاحظة المدير',
    createJob: 'إنشاء الوظيفة',
    openJob: 'فتح الوظيفة',
    template: 'القالب',
    noTemplate: 'بدون قالب',
    templates: 'قوالب الوظائف',
    templatesEmpty: 'لا قوالب بعد. احفظ وظيفة كقالب من صفحتها.',
    remove: 'حذف',
    empty: 'لا توجد طلبات.',
    loading: 'جارٍ التحميل…',
    loadFailed: 'تعذر تحميل الطلبات.',
    failed: 'تعذر الحفظ. راجع البيانات وأعد المحاولة.',
    stale: 'تغيّر الطلب منذ فتحته. حُدّثت القائمة، راجعها ثم أعد المحاولة.',
    previous: 'السابق',
    next: 'التالي',
    people: 'العدد',
    status: {
      pending: 'بانتظار الاعتماد',
      approved: 'معتمد',
      returned: 'معاد للتعديل'
    },
    employment: {
      full_time: 'دوام كامل',
      part_time: 'دوام جزئي',
      contract: 'عقد',
      internship: 'تدريب'
    }
  },
  en: {
    title: 'Hiring requests',
    open: 'View requests',
    close: 'Close',
    hint: 'Request a role with headcount, budget, branch and owner, then create the job from it without retyping.',
    add: 'New request',
    jobTitle: 'Job title',
    department: 'Department',
    branch: 'Branch',
    type: 'Employment type',
    headcount: 'Headcount',
    budget: 'Monthly budget per hire (optional)',
    currency: 'Currency',
    owner: 'Hiring owner',
    noOwner: 'Unassigned',
    needsApproval: 'Needs administrator approval',
    save: 'Save request',
    cancel: 'Cancel',
    edit: 'Edit',
    approve: 'Approve',
    giveBack: 'Return for changes',
    note: 'What needs to change',
    send: 'Send note',
    returnedNote: 'Administrator note',
    createJob: 'Create job',
    openJob: 'Open job',
    template: 'Template',
    noTemplate: 'No template',
    templates: 'Job templates',
    templatesEmpty: 'No templates yet. Save a job as a template from its page.',
    remove: 'Delete',
    empty: 'No requests.',
    loading: 'Loading…',
    loadFailed: 'The requests could not be loaded.',
    failed: 'Could not save. Check the details and try again.',
    stale:
      'This request changed since you opened it. The list is refreshed; check it and try again.',
    previous: 'Previous',
    next: 'Next',
    people: 'Headcount',
    status: {
      pending: 'Awaiting approval',
      approved: 'Approved',
      returned: 'Returned for changes'
    },
    employment: {
      full_time: 'Full time',
      part_time: 'Part time',
      contract: 'Contract',
      internship: 'Internship'
    }
  }
}

export type RequisitionWords = (typeof requisitionWords)['en']

export const requisitionField =
  'h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground'

export function employmentLabel(t: RequisitionWords, value: string): string {
  const labels: Record<string, string> = t.employment
  return labels[value] ?? value
}
