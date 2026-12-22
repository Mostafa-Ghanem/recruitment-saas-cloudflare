type Fill = { name: string; job: string; company: string }

/** Local message templates, in the candidate's language rather than the viewer's. */
export const messageTemplates = {
  ar: {
    intro: ({ name, job, company }: Fill) =>
      `مرحبًا ${name}، معك فريق التوظيف في ${company} بخصوص طلبك على وظيفة ${job}. هل الوقت مناسب للحديث؟`,
    interview: ({ name, job, company }: Fill) =>
      `مرحبًا ${name}، نود دعوتك إلى مقابلة لوظيفة ${job} في ${company}. ما المواعيد المناسبة لك هذا الأسبوع؟`,
    missed: ({ name, job, company }: Fill) =>
      `مرحبًا ${name}، حاولنا الاتصال بك من ${company} بخصوص وظيفة ${job}. متى يناسبك أن نتصل مرة أخرى؟`,
    cv: ({ name, job, company }: Fill) =>
      `مرحبًا ${name}، نحتاج نسخة محدثة من سيرتك الذاتية لاستكمال طلبك على وظيفة ${job} في ${company}.`
  },
  en: {
    intro: ({ name, job, company }: Fill) =>
      `Hello ${name}, this is the recruitment team at ${company} about your application for ${job}. Is now a good time to talk?`,
    interview: ({ name, job, company }: Fill) =>
      `Hello ${name}, we would like to invite you to an interview for ${job} at ${company}. Which times suit you this week?`,
    missed: ({ name, job, company }: Fill) =>
      `Hello ${name}, we tried to call you from ${company} about the ${job} role. When would be a good time to call again?`,
    cv: ({ name, job, company }: Fill) =>
      `Hello ${name}, we need an updated copy of your CV to continue your application for ${job} at ${company}.`
  }
}
export type MessageLanguage = keyof typeof messageTemplates
export type MessageTemplate = keyof (typeof messageTemplates)['en']

export const contactWords = {
  ar: {
    title: 'اتصال وواتساب',
    open: 'تواصل مع المرشح',
    close: 'إغلاق',
    language: 'لغة الرسالة',
    languages: { ar: 'العربية', en: 'الإنجليزية' },
    template: 'القالب',
    templates: {
      intro: 'تواصل أول',
      interview: 'دعوة لمقابلة',
      missed: 'مكالمة لم يُرد عليها',
      cv: 'طلب سيرة محدثة'
    },
    message: 'معاينة رسالة واتساب',
    call: 'اتصال',
    whatsapp: 'فتح واتساب',
    noWhatsapp:
      'لا يمكن فتح واتساب: تعذر تحديد دولة هذا الرقم أو أنه ليس رقم جوال. أضف رمز الدولة إلى الرقم.',
    notSent: 'فتح الرابط لا يرسل الرسالة ولا يسجل شيئًا. سجّل النتيجة بعد التواصل.',
    report: 'تسجيل النتيجة',
    channel: 'وسيلة التواصل',
    channels: { phone: 'مكالمة', whatsapp: 'واتساب' },
    outcome: 'النتيجة',
    choose: 'اختر النتيجة',
    outcomes: {
      reached: 'تم الرد',
      no_answer: 'لم يرد',
      wrong_number: 'رقم خاطئ',
      call_later: 'معاودة الاتصال لاحقًا'
    },
    callBackOn: 'موعد معاودة الاتصال',
    callBackAction: 'معاودة الاتصال',
    moves: 'سينتقل موعد المتابعة المفتوحة إلى هذا اليوم:',
    opens: 'ستُضاف متابعة باسمك في هذا اليوم.',
    closes: 'أنجز المتابعة المفتوحة أيضًا:',
    save: 'حفظ النتيجة',
    saved: 'سُجلت النتيجة.',
    stale: 'تغيّرت المتابعة منذ فتحتها، فلم يُسجل شيء. راجعها ثم أعد المحاولة.',
    failed: 'تعذر الحفظ. لم يُسجل شيء.',
    loading: 'جارٍ التحميل…',
    loadFailed: 'تعذر تحميل سجل التواصل.',
    retry: 'إعادة المحاولة',
    log: 'سجل التواصل'
  },
  en: {
    title: 'Call and WhatsApp',
    open: 'Contact the candidate',
    close: 'Close',
    language: 'Message language',
    languages: { ar: 'Arabic', en: 'English' },
    template: 'Template',
    templates: {
      intro: 'First contact',
      interview: 'Interview invitation',
      missed: 'Missed call',
      cv: 'Updated CV request'
    },
    message: 'WhatsApp message preview',
    call: 'Call',
    whatsapp: 'Open WhatsApp',
    noWhatsapp:
      'WhatsApp is unavailable: the country of this number is unclear or it is not a mobile. Add the country code to the number.',
    notSent:
      'Opening a link does not send the message and records nothing. Record the outcome once you have tried.',
    report: 'Record the outcome',
    channel: 'Channel',
    channels: { phone: 'Phone call', whatsapp: 'WhatsApp' },
    outcome: 'Outcome',
    choose: 'Choose an outcome',
    outcomes: {
      reached: 'Reached',
      no_answer: 'No answer',
      wrong_number: 'Wrong number',
      call_later: 'Call back later'
    },
    callBackOn: 'Call back on',
    callBackAction: 'Call back',
    moves: 'The open follow-up moves to this day:',
    opens: 'A follow-up in your name is added for this day.',
    closes: 'Also complete the open follow-up:',
    save: 'Save outcome',
    saved: 'Outcome recorded.',
    stale:
      'The follow-up changed since you opened it, so nothing was recorded. Check it and try again.',
    failed: 'Could not save. Nothing was recorded.',
    loading: 'Loading…',
    loadFailed: 'Could not load the contact log.',
    retry: 'Retry',
    log: 'Contact log'
  }
}
export type ContactWords = (typeof contactWords)['en']
