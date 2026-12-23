export const followUpWords = {
  ar: {
    title: 'المتابعة',
    none: 'لا توجد متابعة مفتوحة لهذا الطلب.',
    plan: 'إضافة متابعة',
    edit: 'تعديل',
    action: 'الإجراء التالي',
    due: 'الموعد',
    owner: 'المسؤول',
    unassigned: 'بلا مسؤول',
    overdue: 'متأخرة',
    today: 'اليوم',
    save: 'حفظ المتابعة',
    cancel: 'إلغاء',
    complete: 'إنجاز المتابعة',
    outcome: 'النتيجة',
    history: 'متابعات منجزة',
    loading: 'جارٍ تحميل المتابعة…',
    loadFailed: 'تعذر تحميل المتابعة.',
    retry: 'إعادة المحاولة',
    failed: 'تعذر الحفظ. راجع البيانات وأعد المحاولة.',
    stale: 'تغيّرت المتابعة منذ فتحتها. عُرضت النسخة الحالية.',
    saved: 'حُفظت المتابعة.',
    completed: 'أُنجزت المتابعة.',
    outcomes: {
      done: 'أُنجزت دون تواصل',
      reached: 'تم الرد',
      no_answer: 'لم يرد',
      wrong_number: 'رقم خاطئ'
    }
  },
  en: {
    title: 'Follow-up',
    none: 'No open follow-up on this application.',
    plan: 'Add a follow-up',
    edit: 'Edit',
    action: 'Next action',
    due: 'Due date',
    owner: 'Owner',
    unassigned: 'Unassigned',
    overdue: 'Overdue',
    today: 'Today',
    save: 'Save follow-up',
    cancel: 'Cancel',
    complete: 'Complete follow-up',
    outcome: 'Outcome',
    history: 'Completed follow-ups',
    loading: 'Loading the follow-up…',
    loadFailed: 'Could not load the follow-up.',
    retry: 'Retry',
    failed: 'Could not save. Check the details and try again.',
    stale: 'This follow-up changed since you opened it. The current one is shown.',
    saved: 'Follow-up saved.',
    completed: 'Follow-up completed.',
    outcomes: {
      done: 'Done, no contact',
      reached: 'Reached',
      no_answer: 'No answer',
      wrong_number: 'Wrong number'
    }
  }
}
export type FollowUpWords = (typeof followUpWords)['en']

// Due days are calendar days; format them without shifting the zone.
const days = {
  ar: new Intl.DateTimeFormat('ar-u-ca-gregory', {
    dateStyle: 'medium',
    timeZone: 'UTC'
  }),
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })
}
export function formatDay(day: string, ar: boolean): string {
  return days[ar ? 'ar' : 'en'].format(new Date(`${day}T00:00:00Z`))
}
