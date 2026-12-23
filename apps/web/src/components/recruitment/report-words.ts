export const reportWords = {
  ar: {
    title: 'نتائج التوظيف',
    open: 'عرض التقرير',
    close: 'إغلاق',
    scope:
      'تصف كل الأرقام الطلبات المقدمة في الفترة المختارة وما حدث لها حتى الآن. يُحسب كل طلب مرة واحدة في كل رقم، حتى لو عاد إلى مرحلة سابقة.',
    filters: 'تصفية التقرير',
    from: 'من',
    to: 'إلى',
    zone: 'بتوقيت',
    job: 'الوظيفة',
    everyJob: 'كل الوظائف',
    jobsLimited: 'تظهر أحدث ٢٠٠ وظيفة فقط.',
    source: 'المصدر',
    everySource: 'كل المصادر',
    noSource: 'دون مصدر مسجل',
    badPeriod: 'اختر فترة من يوم واحد إلى سنة واحدة.',
    loading: 'جارٍ التحميل…',
    failed: 'تعذر تحميل التقرير.',
    retry: 'إعادة المحاولة',
    empty: 'لا توجد طلبات في هذه الفترة.',
    noData: 'لا توجد بيانات',
    of: 'من',
    unrecorded: 'طلبات دون سجل مراحل، ومستبعدة من التحويل والمدة:',
    funnel: 'التحويل بين المراحل',
    funnelHint:
      'عدد الطلبات التي وصلت إلى المرحلة أو تجاوزتها في أي وقت، ونسبتها من الطلبات ذات السجل. «تم التوظيف» هي المعيّنة الآن.',
    submitted: 'مقدمة',
    outcomes: 'الحالة الآن',
    rejected: 'مرفوضة',
    withdrawn: 'منسحبة',
    durations: 'المدة',
    durationsHint:
      'متوسط الوقت الكلي للطلب في المرحلة مع جمع كل زياراته لها. الطلبات الموجودة في المرحلة الآن خارج المتوسط لأن وقتها لم يكتمل.',
    stage: 'المرحلة',
    average: 'المتوسط',
    left: 'طلبات غادرت',
    inside: 'فيها الآن',
    firstAction: 'من التقديم إلى أول إجراء من الفريق',
    firstActionHint: 'أول نقل مرحلة أو تواصل أو سجل مقابلة أو ملاحظة.',
    timeToHire: 'من التقديم إلى التعيين',
    timeToHireHint: 'حتى آخر انتقال إلى «تم التوظيف» للطلبات المعيّنة الآن.',
    sample: 'العينة',
    interviews: 'الغياب عن المقابلات',
    interviewsHint:
      'نسبة المقابلات المسجل فيها «لم يحضر» من المقابلات المسجل حضورها أو غيابها. تُحسب كل مقابلة وحدها.',
    attended: 'حضر',
    absent: 'لم يحضر',
    notRecorded: 'غير مسجل',
    upcoming: 'قادمة',
    offers: 'قبول العروض',
    offersHint:
      'نسبة العروض المقبولة من التي وصل فيها رد. يُحسب آخر سجل عرض لكل طلب فقط.',
    accepted: 'مقبولة',
    declined: 'مرفوضة',
    waiting: 'دون رد',
    sources: 'أداء مصادر التوظيف',
    sourcesHint:
      'حسب المرحلة الحالية. نسبة التعيين هي التعيينات من طلبات الحملة. المصدر من رابط التقديم، والطلب المضاف يدويًا أو المستورد يظهر دون مصدر.',
    campaign: 'الحملة',
    applications: 'الطلبات',
    interviewing: 'في المقابلة',
    hired: 'تم التعيين',
    hireRate: 'نسبة التعيين',
    spend: 'الإنفاق',
    recorded: 'مسجل',
    previous: 'السابق',
    next: 'التالي',
    team: 'أداء الفريق',
    teamHint:
      'للمديرين فقط. ما سجله كل زميل على طلبات هذه الفترة. الأرقام تصف ما سُجل ولا تقيس جودة العمل.',
    member: 'الزميل',
    formerMember: 'مستخدم محذوف',
    worked: 'طلبات عمل عليها',
    moves: 'نقل مراحل',
    contacts: 'تواصل',
    scheduled: 'مقابلات سجلها',
    evaluations: 'تقييمات',
    hires: 'تعيينات',
    teamEmpty: 'لم يسجل أحد عملًا على هذه الطلبات.',
    days: 'يوم',
    hours: 'ساعة',
    stages: {
      new: 'جديد',
      screening: 'مراجعة',
      shortlisted: 'القائمة المختصرة',
      interview: 'مقابلة',
      offer: 'عرض وظيفي',
      hired: 'تم التوظيف'
    }
  },
  en: {
    title: 'Recruitment results',
    open: 'View report',
    close: 'Close',
    scope:
      'Every figure describes the applications submitted in the chosen period and what has happened to them until now. An application counts once in each figure, even when it returns to an earlier stage.',
    filters: 'Report filters',
    from: 'From',
    to: 'To',
    zone: 'Time zone',
    job: 'Job',
    everyJob: 'All jobs',
    jobsLimited: 'Only the 200 newest jobs are listed.',
    source: 'Source',
    everySource: 'All sources',
    noSource: 'No source recorded',
    badPeriod: 'Choose a period of one day to one year.',
    loading: 'Loading…',
    failed: 'Could not load the report.',
    retry: 'Retry',
    empty: 'No applications in this period.',
    noData: 'No data',
    of: 'of',
    unrecorded:
      'Applications with no recorded stage history, left out of conversion and time:',
    funnel: 'Stage conversion',
    funnelHint:
      'Applications that reached the stage or a later one at any time, out of those with a recorded history. Hired counts those hired now.',
    submitted: 'Submitted',
    outcomes: 'Status now',
    rejected: 'Rejected',
    withdrawn: 'Withdrawn',
    durations: 'Time',
    durationsHint:
      'Average total time an application spent in the stage, adding up all its visits. Applications in the stage now are left out, because their time is not complete.',
    stage: 'Stage',
    average: 'Average',
    left: 'Applications that left',
    inside: 'There now',
    firstAction: 'Submission to the first team action',
    firstActionHint: 'The first stage move, contact, interview or note.',
    timeToHire: 'Submission to hire',
    timeToHireHint:
      'Until the last move to Hired, for applications that are hired now.',
    sample: 'Sample',
    interviews: 'Interview absence',
    interviewsHint:
      'Interviews marked “Did not attend” out of those with attendance recorded. Each interview counts separately.',
    attended: 'Attended',
    absent: 'Did not attend',
    notRecorded: 'Not recorded',
    upcoming: 'Upcoming',
    offers: 'Offer acceptance',
    offersHint:
      'Accepted offers out of those answered. Only the last offer record of each application counts.',
    accepted: 'Accepted',
    declined: 'Declined',
    waiting: 'No answer yet',
    sources: 'Recruitment sources',
    sourcesHint:
      'By current stage. Hire rate is hires divided by applications for each campaign. The source comes from the application link; applications added by hand or imported have none.',
    campaign: 'Campaign',
    applications: 'Applications',
    interviewing: 'Interviewing',
    hired: 'Hired',
    hireRate: 'Hire rate',
    spend: 'Spend',
    recorded: 'Recorded',
    previous: 'Previous',
    next: 'Next',
    team: 'Team performance',
    teamHint:
      'Administrators only. What each colleague recorded on this period’s applications. The figures describe what was recorded, not the quality of the work.',
    member: 'Colleague',
    formerMember: 'Deleted user',
    worked: 'Applications worked on',
    moves: 'Stage moves',
    contacts: 'Contacts',
    scheduled: 'Interviews recorded',
    evaluations: 'Evaluations',
    hires: 'Hires',
    teamEmpty: 'Nobody recorded work on these applications.',
    days: 'days',
    hours: 'hours',
    stages: {
      new: 'New',
      screening: 'Screening',
      shortlisted: 'Shortlisted',
      interview: 'Interview',
      offer: 'Offer',
      hired: 'Hired'
    }
  }
}
export type ReportWords = (typeof reportWords)['en']

/** "38% (3 of 8)", or the no-data words: an empty denominator has no rate. */
export function rateText(t: ReportWords, count: number, total: number): string {
  return total > 0
    ? `${Math.round((count * 1000) / total) / 10}% (${count} ${t.of} ${total})`
    : t.noData
}

export function durationText(t: ReportWords, days: number | null): string {
  if (days === null) {
    return t.noData
  }
  return days < 1
    ? `${Math.round(days * 240) / 10} ${t.hours}`
    : `${Math.round(days * 10) / 10} ${t.days}`
}
