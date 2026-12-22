import { type RejectReason } from '@/lib/server/recruitment'

const ASKING = ['interview', 'offer', 'hired', 'rejected'] as const
export type AskingStage = (typeof ASKING)[number]

/** Stages whose move needs something recorded. The others stay one step. */
export function asksForAction(stage: string): stage is AskingStage {
  return ASKING.some((asking) => asking === stage)
}

/** The application a move is about, named so the reader can check it. */
export type StageRequest = {
  stage: AskingStage
  applicationId: string
  name: string
  jobTitle: string
}

const reasons: Record<'ar' | 'en', Record<RejectReason, string>> = {
  ar: {
    experience: 'الخبرة غير مناسبة',
    skills: 'المهارات غير مطابقة',
    salary: 'الراتب المتوقع أعلى من الموازنة',
    location: 'الموقع أو الوردية غير مناسبة',
    unreachable: 'تعذر الوصول إليه',
    no_show: 'لم يحضر المقابلة',
    filled: 'شُغلت الوظيفة',
    other: 'سبب آخر'
  },
  en: {
    experience: 'Experience does not fit',
    skills: 'Skills do not match',
    salary: 'Expected pay is above budget',
    location: 'Location or shift does not fit',
    unreachable: 'Could not be reached',
    no_show: 'Did not attend the interview',
    filled: 'The role was filled',
    other: 'Other reason'
  }
}

export const stageActionWords = {
  ar: {
    reasons: reasons.ar,
    reason: 'سبب الرفض',
    chooseReason: 'اختر السبب',
    note: 'ملاحظة داخلية (اختيارية)',
    noteRequired: 'اكتب السبب',
    keep: 'تراجع',
    cancel: 'إلغاء، لا تنقل',
    save: 'حفظ ونقل',
    saving: 'جارٍ الحفظ…',
    failed: 'تعذر الحفظ ولم يُنقل الطلب. بياناتك كما هي، أعد المحاولة.',
    invalidTime: 'أدخل موعدًا ومدة صحيحين.',
    busy: 'أحد المحاورين لديه مقابلة أخرى في هذا الوقت. لم يُنقل الطلب، اختر وقتًا أو محاورًا آخر.',
    when: 'متى؟',
    later: 'تأجيل إلى تاريخ',
    dueOn: 'تاريخ المتابعة',
    postponed: 'مؤجل إلى',
    interview: {
      title: (job: string) => `نقل إلى المقابلة · ${job}`,
      hint: 'حدد موعد المقابلة، أو أجّل تحديده إلى تاريخ متابعة. لن تُرسل أي رسالة.',
      now: 'تحديد الموعد الآن'
    },
    offer: {
      title: (job: string) => `نقل إلى العرض · ${job}`,
      hint: 'سجّل شروط العرض كمسودة، أو أجّلها إلى تاريخ متابعة. لن تُرسل أي رسالة.',
      now: 'تسجيل الشروط الآن',
      details: 'شروط العرض'
    },
    hired: {
      title: (job: string) => `تسجيل التعيين · ${job}`,
      hint: 'لا يُنشأ ملف موظف بهذا النقل. ينشأ بعد أن يعتمد المالك أو مدير الشركة التعيين وتاريخ المباشرة.',
      refer: 'إحالة للموارد البشرية لطلب الاعتماد الآن',
      details: 'ملاحظة للإحالة (اختيارية)'
    }
  },
  en: {
    reasons: reasons.en,
    reason: 'Rejection reason',
    chooseReason: 'Choose a reason',
    note: 'Internal note (optional)',
    noteRequired: 'Write the reason',
    keep: 'Keep application',
    cancel: 'Cancel, do not move',
    save: 'Save and move',
    saving: 'Saving…',
    failed:
      'Could not save, and the application was not moved. Your entries are still here; try again.',
    invalidTime: 'Enter a valid time and duration.',
    busy: 'An interviewer already has another interview at that time. The application was not moved; choose another time or interviewer.',
    when: 'When?',
    later: 'Postpone to a date',
    dueOn: 'Follow-up date',
    postponed: 'Postponed to',
    interview: {
      title: (job: string) => `Move to Interview · ${job}`,
      hint: 'Set the interview time, or postpone it to a follow-up date. No message is sent.',
      now: 'Schedule now'
    },
    offer: {
      title: (job: string) => `Move to Offer · ${job}`,
      hint: 'Record the offer terms as a draft, or postpone them to a follow-up date. No message is sent.',
      now: 'Record terms now',
      details: 'Offer terms'
    },
    hired: {
      title: (job: string) => `Record the hire · ${job}`,
      hint: 'This move does not create an employee. That happens after an owner or administrator approves the hire and its start date.',
      refer: 'Refer to HR for approval now',
      details: 'Note for the referral (optional)'
    }
  }
}

export type StageActionWords = (typeof stageActionWords)['en']
