const words = {
  ar: {
    title: 'خطة الشركة',
    plans: { starter: 'البداية', team: 'الفريق', enterprise: 'المؤسسات' },
    openJobs: 'الوظائف غير المغلقة',
    candidates: 'المرشحون',
    unlimited: 'بلا حد',
    of: (used: number, limit: number) => `${used} من ${limit}`,
    full: 'اكتمل الحد: لا يمكن إضافة جديد. كل السجلات الحالية باقية ومتاحة.',
    provisional: 'حدود الخطط أرقام مؤقتة إلى أن تُعتمد الأسعار.',
    billing: 'الخطة والفوترة'
  },
  en: {
    title: 'Company plan',
    plans: { starter: 'Starter', team: 'Team', enterprise: 'Enterprise' },
    openJobs: 'Jobs not closed',
    candidates: 'Candidates',
    unlimited: 'No limit',
    of: (used: number, limit: number) => `${used} of ${limit}`,
    full: 'Limit reached: nothing new can be added. Every existing record stays available.',
    provisional: 'Plan limits are placeholders until pricing is decided.',
    billing: 'Plan and billing'
  }
}

export function planWords(ar: boolean) {
  return words[ar ? 'ar' : 'en']
}
