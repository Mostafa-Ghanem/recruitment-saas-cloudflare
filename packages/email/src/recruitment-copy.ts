/**
 * Recruitment email wording. Plain data with no renderer, so the app can show
 * in the browser exactly what a candidate would receive.
 */
export const recruitmentTemplates = {
  job_invitation: {
    en: {
      subject: (job: string, company: string) => `${company}: an opening for ${job}`,
      body: (name: string, job: string, company: string) => [
        `Hello ${name},`,
        `${company} would like to invite you to consider the role of ${job}.`,
        'If you are interested, reply to this email. If not, no action is needed.'
      ]
    },
    ar: {
      subject: (job: string, company: string) => `${company}: فرصة لوظيفة ${job}`,
      body: (name: string, job: string, company: string) => [
        `مرحبًا ${name}،`,
        `تدعوك ${company} للنظر في وظيفة ${job}.`,
        'إذا كنت مهتمًا فرُدّ على هذه الرسالة، وإلا فلا يلزمك شيء.'
      ]
    }
  }
} as const
export type RecruitmentTemplate = keyof typeof recruitmentTemplates
export type RecruitmentLocale = 'ar' | 'en'
