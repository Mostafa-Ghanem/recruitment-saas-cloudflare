// HireFlow 2D.1 interactive prototype. Synthetic data, browser memory only, no network calls.
;(function () {
  'use strict'
  var D = window.HF_DATA
  var STAGES = D.stages
  var CLOSED = { rejected: 1, withdrawn: 1 }
  var TODAY = new Date('2026-12-13T09:00:00Z')

  // Lucide icon geometry (ISC licence), inlined so the prototype needs no package.
  var ICON = {
    today:
      '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    jobs: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
    candidates:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    pipeline:
      '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 7v7"/><path d="M12 7v4"/><path d="M16 7v9"/>',
    interviews:
      '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    offers:
      '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    approvals:
      '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>',
    pool: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
    reports:
      '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    rsettings:
      '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    team: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    company:
      '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
    integrations:
      '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    filter: '<path d="M3 6h18"/><path d="M7 12h10"/><path d="M10 18h4"/>',
    list: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
    phone:
      '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    expand:
      '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/>',
    collapse:
      '<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="M14 10l7-7"/><path d="M3 21l7-7"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    video:
      '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
    note: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    move: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
    menu: '<path d="M4 12h16"/><path d="M4 6h16"/><path d="M4 18h16"/>',
    inbox:
      '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    clipboard:
      '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
    download:
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    reject:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5"/><path d="m22 8-5 5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    globe:
      '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
    arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>'
  }
  function icon(name, cls) {
    return (
      '<svg class="i ' +
      (cls || '') +
      '" viewBox="0 0 24 24" aria-hidden="true">' +
      ICON[name] +
      '</svg>'
    )
  }

  var T = {
    ar: {
      brand: 'HireFlow',
      proto: 'نموذج',
      skip: 'انتقل إلى المحتوى',
      g_work: 'العمل اليومي',
      g_decide: 'القرارات',
      g_insight: 'البيانات',
      g_admin: 'الإدارة',
      today: 'يومي',
      jobs: 'الوظائف',
      candidates: 'المرشحون',
      pipeline: 'مسار التوظيف',
      interviews: 'المقابلات',
      offers: 'العروض',
      approvals: 'اعتماد التعيين',
      pool: 'قاعدة المواهب',
      reports: 'التقارير',
      rsettings: 'إعدادات التوظيف',
      team: 'الفريق والصلاحيات',
      company: 'إعدادات الشركة',
      integrations: 'التكاملات',
      more: 'المزيد',
      search: 'ابحث عن مرشح أو وظيفة',
      recruiter: 'مسؤول توظيف',
      interviewer: 'محاور',
      light: 'فاتح',
      dark: 'داكن',
      gaps: 'نواقص الخادم',
      morning: 'صباح الخير',
      afternoon: 'مساء الخير',
      day_sub: '{n} مقابلات اليوم و{m} مهام بانتظارك',
      m_active: 'طلبات نشطة',
      m_new: 'جديدة هذا الأسبوع',
      m_offers: 'عروض بانتظار الرد',
      m_tth: 'متوسط مدة التوظيف',
      days_short: 'يوم',
      today_n: '+{n} اليوم',
      int_today: 'مقابلات اليوم',
      next: 'التالية',
      done: 'انتهت',
      evaluate: 'قيّم',
      open: 'افتح',
      join: 'انضم',
      needs: 'بانتظار إجراء',
      t_evals: 'تقييمات معلقة',
      t_approvals: 'اعتماد التعيين',
      t_overdue: 'متأخرة',
      submit_eval: 'أرسل تقييمك',
      remind: 'ذكّر',
      approve: 'اعتمد وأنشئ موظفًا',
      review: 'راجع',
      to_screening: 'انقل للفرز',
      waiting: 'بانتظار منذ {n} أيام',
      starts: 'يباشر {d}',
      due_by: 'مطلوب من {who}',
      you: 'أنت',
      recent: 'أحدث الطلبات',
      view_all: 'عرض الكل',
      quick: 'إجراءات سريعة',
      add_candidate: 'إضافة مرشح',
      new_job: 'وظيفة جديدة',
      schedule: 'جدولة مقابلة',
      open_pipeline: 'افتح المسار',
      assigned: 'المرشحون المسندون إليك',
      all_jobs: 'كل الوظائف',
      all_sources: 'كل المصادر',
      overdue_only: 'المتأخرة فقط',
      board: 'لوحة',
      list: 'قائمة',
      move: 'نقل',
      move_to: 'انقل إلى',
      actions_for: 'إجراءات {name}',
      current: 'الحالية',
      moved: 'نُقل {name} إلى {stage}.',
      empty_col: 'لا يوجد مرشحون',
      ro_note:
        'تعرض هذه الصفحة المرشحين المسندين إليك فقط. نقل المراحل متاح لمسؤولي التوظيف.',
      col_candidate: 'المرشح',
      col_job: 'الوظيفة',
      col_stage: 'المرحلة',
      col_source: 'المصدر',
      col_since: 'في المرحلة',
      col_eval: 'التقييم',
      late: 'متأخر',
      d: '{n} ي',
      h: '{n} س',
      ago_h: 'منذ {n} س',
      ago_d: 'منذ {n} ي',
      stage_new: 'جديد',
      stage_screening: 'فرز',
      stage_shortlisted: 'قائمة مختصرة',
      stage_interview: 'مقابلة',
      stage_offer: 'عرض',
      stage_hired: 'تم التعيين',
      stage_rejected: 'مرفوض',
      stage_withdrawn: 'منسحب',
      close: 'إغلاق',
      expand: 'عرض موسع',
      collapse: 'لوحة جانبية',
      profile: 'ملف المرشح',
      applications: 'الطلبات',
      tab_overview: 'نظرة عامة',
      tab_cv: 'السيرة الذاتية',
      tab_activity: 'النشاط',
      tab_interviews: 'المقابلات',
      tab_evaluations: 'التقييمات',
      tab_notes: 'الملاحظات',
      tab_offers: 'العروض',
      f_job: 'الوظيفة',
      f_source: 'المصدر',
      f_applied: 'تاريخ التقديم',
      f_stage: 'المرحلة',
      f_since: 'في المرحلة منذ',
      f_email: 'البريد',
      f_phone: 'الجوال',
      f_city: 'المدينة',
      contact: 'التواصل',
      contact_hidden: 'بيانات التواصل مخفية عن دور المحاور.',
      cv_hidden: 'السيرة الذاتية متاحة لمسؤولي التوظيف فقط.',
      next_step: 'الخطوة التالية',
      reject: 'رفض',
      add_note: 'ملاحظة',
      download: 'تنزيل',
      cv_env: 'رفع الملفات معطل في بيئة التجربة. هذه معاينة اصطناعية.',
      ev_applied: 'قدّم عبر {src}',
      ev_moved: 'نُقل إلى {stage}',
      ev_interview: 'جُدولت {kind}',
      ev_feedback: 'أرسل {who} تقييمًا',
      ev_note: 'أضاف {who} ملاحظة',
      others_hidden: 'تقييمات الزملاء تظهر بعد إرسال تقييمك.',
      your_eval: 'تقييمك',
      rating: 'الدرجة',
      comment: 'التعليق',
      submit: 'أرسل',
      no_evals: 'لا توجد تقييمات بعد.',
      notes_ph: 'اكتب ملاحظة يراها فريق التوظيف فقط',
      save: 'حفظ',
      no_offer: 'لا يوجد عرض لهذا الطلب.',
      create_offer: 'إنشاء عرض',
      offer_title: 'عرض وظيفي',
      salary: 'الراتب الشهري',
      allowances: 'البدلات',
      allow_val: 'سكن 25% · نقل 10%',
      offer_sent: 'أُرسل في {d} · بانتظار رد المرشح',
      offer_accepted: 'قبله المرشح في {d}',
      other_apps: 'طلبات أخرى لنفس الشخص',
      separate: 'كل طلب له مرحلته وتقييماته وعروضه المستقلة.',
      k_technical: 'مقابلة تقنية',
      k_roleplay: 'محاكاة بيع',
      k_panel: 'مقابلة لجنة',
      k_call: 'مكالمة فرز',
      k_portfolio: 'مراجعة أعمال',
      k_shortlist: 'مراجعة القائمة',
      mode_video: 'فيديو',
      mode_onsite: 'حضوري',
      mode_phone: 'هاتف',
      approved: 'اعتُمد تعيين {name}.',
      saved: 'حُفظت الملاحظة.',
      sent: 'أُرسل التقييم.',
      reminded: 'أُرسل تذكير إلى {who}.',
      proto_action: 'إجراء تجريبي فقط في النموذج.',
      planned_impl: 'موجود في التطبيق الحالي، ويُعاد تصميمه في {phase}.',
      planned_partial: 'موجود جزئيًا. {extra}',
      planned_future: 'غير منفذ بعد. يبقى مخفيًا في التطبيق الحقيقي حتى يتوفر الخادم.',
      planned_title: 'خارج نطاق نموذج 2D.1',
      dev_note:
        'أدوات المطورين (رموز API ونقاط Webhook) تنتقل إلى إعدادات الشركة ← المطورون.',
      gap: 'يحتاج خادم',
      hired_note: 'بانتظار اعتمادك لإنشاء ملف الموظف'
    },
    en: {
      brand: 'HireFlow',
      proto: 'Prototype',
      skip: 'Skip to content',
      g_work: 'Daily work',
      g_decide: 'Decisions',
      g_insight: 'Insight',
      g_admin: 'Administration',
      today: 'My day',
      jobs: 'Jobs',
      candidates: 'Candidates',
      pipeline: 'Hiring pipeline',
      interviews: 'Interviews',
      offers: 'Offers',
      approvals: 'Hiring approvals',
      pool: 'Talent pool',
      reports: 'Reports',
      rsettings: 'Recruitment settings',
      team: 'Team and permissions',
      company: 'Company settings',
      integrations: 'Integrations',
      more: 'More',
      search: 'Search candidates or jobs',
      recruiter: 'Recruiter',
      interviewer: 'Interviewer',
      light: 'Light',
      dark: 'Dark',
      gaps: 'Backend gaps',
      morning: 'Good morning',
      afternoon: 'Good afternoon',
      day_sub: '{n} interviews today and {m} tasks waiting for you',
      m_active: 'Active applications',
      m_new: 'New this week',
      m_offers: 'Offers awaiting reply',
      m_tth: 'Average time to hire',
      days_short: 'days',
      today_n: '+{n} today',
      int_today: "Today's interviews",
      next: 'Next',
      done: 'Done',
      evaluate: 'Evaluate',
      open: 'Open',
      join: 'Join',
      needs: 'Needs action',
      t_evals: 'Pending evaluations',
      t_approvals: 'Hiring approvals',
      t_overdue: 'Overdue',
      submit_eval: 'Submit evaluation',
      remind: 'Remind',
      approve: 'Approve and create employee',
      review: 'Review',
      to_screening: 'Move to screening',
      waiting: 'Waiting {n} days',
      starts: 'Starts {d}',
      due_by: 'Due from {who}',
      you: 'you',
      recent: 'Recent applications',
      view_all: 'View all',
      quick: 'Quick actions',
      add_candidate: 'Add candidate',
      new_job: 'New job',
      schedule: 'Schedule interview',
      open_pipeline: 'Open pipeline',
      assigned: 'Candidates assigned to you',
      all_jobs: 'All jobs',
      all_sources: 'All sources',
      overdue_only: 'Overdue only',
      board: 'Board',
      list: 'List',
      move: 'Move',
      move_to: 'Move to',
      actions_for: 'Actions for {name}',
      current: 'current',
      moved: 'Moved {name} to {stage}.',
      empty_col: 'No candidates',
      ro_note: 'Showing only candidates assigned to you. Recruiters move stages.',
      col_candidate: 'Candidate',
      col_job: 'Job',
      col_stage: 'Stage',
      col_source: 'Source',
      col_since: 'In stage',
      col_eval: 'Evaluation',
      late: 'Overdue',
      d: '{n}d',
      h: '{n}h',
      ago_h: '{n}h ago',
      ago_d: '{n}d ago',
      stage_new: 'New',
      stage_screening: 'Screening',
      stage_shortlisted: 'Shortlisted',
      stage_interview: 'Interview',
      stage_offer: 'Offer',
      stage_hired: 'Hired',
      stage_rejected: 'Rejected',
      stage_withdrawn: 'Withdrawn',
      close: 'Close',
      expand: 'Expanded view',
      collapse: 'Side panel',
      profile: 'Candidate profile',
      applications: 'Applications',
      tab_overview: 'Overview',
      tab_cv: 'CV',
      tab_activity: 'Activity',
      tab_interviews: 'Interviews',
      tab_evaluations: 'Evaluations',
      tab_notes: 'Notes',
      tab_offers: 'Offers',
      f_job: 'Job',
      f_source: 'Source',
      f_applied: 'Applied',
      f_stage: 'Stage',
      f_since: 'In stage for',
      f_email: 'Email',
      f_phone: 'Phone',
      f_city: 'City',
      contact: 'Contact',
      contact_hidden: 'Contact details are hidden for the interviewer role.',
      cv_hidden: 'The CV is available to recruiters only.',
      next_step: 'Next step',
      reject: 'Reject',
      add_note: 'Note',
      download: 'Download',
      cv_env:
        'File uploads are disabled in this environment. This is a synthetic preview.',
      ev_applied: 'Applied via {src}',
      ev_moved: 'Moved to {stage}',
      ev_interview: '{kind} scheduled',
      ev_feedback: '{who} submitted an evaluation',
      ev_note: '{who} added a note',
      others_hidden: "Colleagues' evaluations appear after you submit yours.",
      your_eval: 'Your evaluation',
      rating: 'Rating',
      comment: 'Comment',
      submit: 'Submit',
      no_evals: 'No evaluations yet.',
      notes_ph: 'Write a note visible to the hiring team only',
      save: 'Save',
      no_offer: 'No offer for this application.',
      create_offer: 'Create offer',
      offer_title: 'Job offer',
      salary: 'Monthly salary',
      allowances: 'Allowances',
      allow_val: 'Housing 25% · Transport 10%',
      offer_sent: 'Sent {d} · awaiting candidate reply',
      offer_accepted: 'Accepted by the candidate on {d}',
      other_apps: 'Other applications by this person',
      separate: 'Each application keeps its own stage, evaluations and offers.',
      k_technical: 'Technical interview',
      k_roleplay: 'Sales role-play',
      k_panel: 'Panel interview',
      k_call: 'Screening call',
      k_portfolio: 'Portfolio review',
      k_shortlist: 'Shortlist review',
      mode_video: 'Video',
      mode_onsite: 'On-site',
      mode_phone: 'Phone',
      approved: 'Approved the hire of {name}.',
      saved: 'Note saved.',
      sent: 'Evaluation submitted.',
      reminded: 'Reminder sent to {who}.',
      proto_action: 'Prototype-only action.',
      planned_impl: 'Exists in the current app; redesigned in {phase}.',
      planned_partial: 'Partly implemented. {extra}',
      planned_future:
        'Not implemented. Hidden in the real app until the backend exists.',
      planned_title: 'Outside the 2D.1 prototype',
      dev_note:
        'Developer tools (API tokens and webhook endpoints) move to Company settings → Developers.',
      gap: 'Needs backend',
      hired_note: 'Waiting for your approval to create the employee record'
    }
  }

  // Screens outside 2D.1: what exists today and where it is redesigned.
  var PLANNED = {
    jobs: ['impl', '2D.5'],
    candidates: ['impl', '2D.4'],
    interviews: [
      'partial',
      {
        ar: 'الجدولة من ملف المرشح موجودة؛ صفحة التقويم ومنع التعارض في 6A.',
        en: 'Scheduling from the profile exists; the calendar page and conflict checks come in 6A.'
      }
    ],
    offers: ['impl', '2D.6'],
    approvals: ['impl', '2D.3'],
    pool: [
      'partial',
      {
        ar: 'المرشحون موجودون؛ الفلاتر المحفوظة والدعوات الجماعية في 5B.',
        en: 'Candidates exist; saved filters and bulk invites come in 5B.'
      }
    ],
    reports: [
      'partial',
      {
        ar: 'تقرير المصادر موجود؛ التحويل والمدة في 9A.',
        en: 'The sources report exists; conversion and duration come in 9A.'
      }
    ],
    rsettings: ['impl', '2D.7'],
    team: ['impl', '2D.7'],
    company: ['impl', '2D.7'],
    integrations: ['future']
  }

  var defaults = {
    v: 'today',
    l: 'ar',
    th: 'light',
    r: 'recruiter',
    c: 'jed',
    j: 'all',
    m: 'board',
    s: 'new',
    p: '',
    t: 'overview',
    x: '0',
    g: '0',
    src: 'all',
    late: '0',
    nt: 'evals'
  }
  var state = {}
  var ui = { q: '', menu: null, more: false, opener: null }
  var memory = { moved: {}, approved: {}, notes: {}, sent: {} }

  function readHash() {
    var out = Object.assign({}, defaults)
    var raw = location.hash.replace(/^#/, '')
    raw.split('&').forEach(function (pair) {
      if (!pair) return
      var kv = pair.split('=')
      if (kv[0] in defaults) out[kv[0]] = decodeURIComponent(kv[1] || '')
    })
    return out
  }
  function writeHash() {
    var parts = []
    Object.keys(defaults).forEach(function (k) {
      if (state[k] !== defaults[k]) parts.push(k + '=' + encodeURIComponent(state[k]))
    })
    history.replaceState(
      null,
      '',
      parts.length ? '#' + parts.join('&') : location.pathname
    )
  }
  function set(patch) {
    Object.assign(state, patch)
    writeHash()
    render()
  }

  function t(key, vars) {
    var s = (T[state.l] && T[state.l][key]) || key
    if (vars)
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(vars[k])
      })
    return s
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    })
  }
  function co() {
    return D.companies[state.c]
  }
  function isRecruiter() {
    return state.r === 'recruiter'
  }
  function job(id) {
    return co().jobs.filter(function (j) {
      return j.id === id
    })[0]
  }
  function jobTitle(id) {
    var j = job(id)
    return state.l === 'ar' ? j.ar : j.en
  }
  function jt(id) {
    return '<bdi>' + esc(jobTitle(id)) + '</bdi>'
  }
  function apps() {
    return co().apps.map(function (a) {
      var p = co().people[a[1]]
      var key = state.c + ':' + a[0]
      return {
        id: a[0],
        pid: a[1],
        job: a[2],
        stage: memory.moved[key] || a[3],
        days: memory.moved[key] ? 0 : a[4],
        src: a[5],
        hours: a[6],
        ev: a[7],
        assigned: a[8],
        name: p[0],
        alt: p[1],
        phone: p[2],
        email: p[3],
        city: p[4]
      }
    })
  }
  function app(id) {
    return apps().filter(function (a) {
      return a.id === id
    })[0]
  }
  function visibleApps() {
    return apps().filter(function (a) {
      return isRecruiter() || a.assigned
    })
  }
  function initials(name) {
    var parts = name.replace(/^(ال)/, '').split(/\s+/)
    var a = parts[0] ? parts[0][0] : ''
    var b = parts[1] ? parts[1].replace(/^ال/, '')[0] : ''
    return (a + (b || '')).toUpperCase()
  }
  function hue(name) {
    var h = 0
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360
    return [262, 200, 160, 28, 330, 210, 120, 290][h % 8]
  }
  function avatar(a, size) {
    return (
      '<span class="avatar ' +
      (size || '') +
      '" style="--h:' +
      hue(a.name) +
      '" aria-hidden="true">' +
      esc(initials(a.name)) +
      '</span>'
    )
  }
  function nm(a) {
    return '<bdi>' + esc(a.name) + '</bdi>'
  }
  function stageLabel(s) {
    return t('stage_' + s)
  }
  function stageBadge(s) {
    return (
      '<span class="stage" style="--dot:var(--st-' +
      s +
      ')">' +
      stageLabel(s) +
      '</span>'
    )
  }
  function isLate(a) {
    return (a.stage === 'new' || a.stage === 'screening') && a.days >= 2
  }
  function since(a) {
    var late = isLate(a)
    var label =
      a.days === 0 ? (state.l === 'ar' ? 'اليوم' : 'Today') : t('d', { n: a.days })
    return (
      '<span class="since ' +
      (late ? 'late' : '') +
      '" title="' +
      t('col_since') +
      '">' +
      icon('clock') +
      '<span class="num">' +
      label +
      '</span>' +
      (late ? ' · ' + t('late') : '') +
      '</span>'
    )
  }
  function score(a) {
    if (!a.ev || !isRecruiter()) return ''
    var avg = a.ev[2] == null ? '–' : a.ev[2].toFixed(1)
    return (
      '<span class="score" title="' +
      t('col_eval') +
      '">' +
      icon('star') +
      '<span class="num">' +
      avg +
      '</span><span class="sub num">' +
      a.ev[0] +
      '/' +
      a.ev[1] +
      '</span></span>'
    )
  }
  function gap(label) {
    return (
      '<span class="gap" title="' +
      t('gap') +
      ' ' +
      esc(label || '') +
      '">' +
      t('gap') +
      (label ? ' · ' + esc(label) : '') +
      '</span>'
    )
  }
  function fmtDate(iso, opts) {
    var loc = state.l === 'ar' ? 'ar-u-ca-gregory-nu-latn' : 'en-GB'
    return new Intl.DateTimeFormat(
      loc,
      Object.assign(
        { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' },
        opts || {}
      )
    ).format(new Date(iso))
  }
  function daysAgo(n) {
    return new Date(TODAY.getTime() - n * 86400000).toISOString()
  }
  function ago(hours) {
    return hours < 24
      ? t('ago_h', { n: hours })
      : t('ago_d', { n: Math.round(hours / 24) })
  }
  function person(role) {
    var p = co()[role]
    return state.l === 'ar' ? p.ar : p.en
  }
  function minutes(hm) {
    var x = hm.split(':')
    return +x[0] * 60 + +x[1]
  }

  // Work queues derived from data and in-memory prototype actions.
  function queues() {
    var c = co()
    var me = isRecruiter() ? 'recruiter' : 'interviewer'
    var interviews = c.interviews.filter(function (i) {
      return isRecruiter() || i[3] === 'interviewer'
    })
    var evals = c.evals.filter(function (e) {
      return (
        !memory.sent[state.c + ':' + e[0]] && (isRecruiter() || e[2] === 'interviewer')
      )
    })
    var approvals = isRecruiter()
      ? c.approvals.filter(function (x) {
          return !memory.approved[state.c + ':' + x[0]]
        })
      : []
    var overdue = isRecruiter() ? apps().filter(isLate) : []
    return {
      me: me,
      interviews: interviews,
      evals: evals,
      approvals: approvals,
      overdue: overdue
    }
  }

  var NAV = [
    ['g_work', ['today', 'jobs', 'candidates', 'pipeline', 'interviews']],
    ['g_decide', ['offers', 'approvals']],
    ['g_insight', ['pool', 'reports']],
    ['g_admin', ['rsettings', 'team', 'company', 'integrations']]
  ]
  function navAllowed(v) {
    if (isRecruiter()) return true
    return v === 'today' || v === 'pipeline' || v === 'interviews'
  }
  function navItem(v) {
    var q = queues()
    var extra = ''
    if (v === 'approvals' && q.approvals.length)
      extra = '<span class="count alert num">' + q.approvals.length + '</span>'
    if (v === 'integrations')
      extra = '<span class="soon">' + (state.l === 'ar' ? 'لاحقًا' : 'Later') + '</span>'
    var label = v === 'pipeline' && !isRecruiter() ? t('assigned') : t(v)
    return (
      '<button class="nav-item" data-act="nav" data-v="' +
      v +
      '" data-k="nav-' +
      v +
      '"' +
      (state.v === v ? ' aria-current="page"' : '') +
      '>' +
      icon(v) +
      '<span>' +
      label +
      '</span>' +
      extra +
      '</button>'
    )
  }

  function sidebar() {
    var groups = NAV.map(function (g) {
      var items = g[1].filter(navAllowed)
      if (!items.length) return ''
      return (
        '<div class="nav-group" role="group" aria-label="' +
        t(g[0]) +
        '"><div class="nav-label">' +
        t(g[0]) +
        '</div>' +
        items.map(navItem).join('') +
        '</div>'
      )
    }).join('')
    return (
      '<aside class="sidebar"><div class="brand"><span class="logo">H</span>' +
      t('brand') +
      '</div>' +
      '<button class="company" data-act="company" data-k="company"><span class="avatar sm" style="--h:262" aria-hidden="true">' +
      esc(co().name[state.l][0]) +
      '</span><span class="grow"><strong>' +
      esc(co().name[state.l]) +
      '</strong><small>' +
      esc(co().city[state.l]) +
      ' · ' +
      esc(co().tzLabel[state.l]) +
      '</small></span>' +
      icon('chevron') +
      '</button>' +
      '<nav aria-label="HireFlow">' +
      groups +
      '</nav></aside>'
    )
  }

  function protoControls() {
    return (
      '<div class="proto" role="group" aria-label="' +
      t('proto') +
      '"><span class="proto-label">' +
      t('proto') +
      '</span>' +
      '<div class="seg"><button data-act="role" data-val="recruiter" aria-pressed="' +
      isRecruiter() +
      '" data-k="r1">' +
      t('recruiter') +
      '</button><button data-act="role" data-val="interviewer" aria-pressed="' +
      !isRecruiter() +
      '" data-k="r2">' +
      t('interviewer') +
      '</button></div>' +
      '<button class="btn ghost sm" data-act="gaps" aria-pressed="' +
      (state.g === '1') +
      '" data-k="gaps">' +
      icon('alert') +
      t('gaps') +
      '</button></div>'
    )
  }
  function topbar() {
    return (
      '<header class="topbar"><div class="crumb">' +
      (state.v === 'pipeline' && !isRecruiter() ? t('assigned') : t(state.v)) +
      '</div>' +
      '<label class="search"><span class="sr">' +
      t('search') +
      '</span>' +
      icon('search') +
      '<input id="global-search" data-k="gsearch" placeholder="' +
      t('search') +
      '"><kbd>/</kbd></label>' +
      protoControls() +
      '<button class="btn ghost icon" data-act="lang" data-k="lang" aria-label="' +
      (state.l === 'ar' ? 'English' : 'العربية') +
      '" title="' +
      (state.l === 'ar' ? 'English' : 'العربية') +
      '">' +
      icon('globe') +
      '</button>' +
      '<button class="btn ghost icon" data-act="theme" data-k="theme" aria-label="' +
      (state.th === 'light' ? t('dark') : t('light')) +
      '">' +
      icon(state.th === 'light' ? 'moon' : 'sun') +
      '</button>' +
      '<span class="avatar sm" style="--h:200" title="' +
      esc(co()[isRecruiter() ? 'recruiter' : 'interviewer'].full) +
      '">' +
      esc(person(isRecruiter() ? 'recruiter' : 'interviewer')[0]) +
      '</span></header>'
    )
  }
  function mobileTop() {
    return (
      '<header class="mobile-top"><span class="logo" aria-hidden="true">H</span><div class="crumb">' +
      (state.v === 'pipeline' && !isRecruiter() ? t('assigned') : t(state.v)) +
      '</div>' +
      '<button class="btn ghost icon" data-act="search-m" aria-label="' +
      t('search') +
      '">' +
      icon('search') +
      '</button>' +
      '<button class="btn ghost icon" data-act="lang" aria-label="' +
      (state.l === 'ar' ? 'English' : 'العربية') +
      '">' +
      icon('globe') +
      '</button>' +
      '<button class="btn ghost icon" data-act="theme" aria-label="' +
      (state.th === 'light' ? t('dark') : t('light')) +
      '">' +
      icon(state.th === 'light' ? 'moon' : 'sun') +
      '</button></header>'
    )
  }
  function bottomNav() {
    var q = queues()
    var items = isRecruiter()
      ? ['today', 'pipeline', 'interviews', 'approvals']
      : ['today', 'pipeline', 'interviews']
    var html = items
      .map(function (v) {
        var dot =
          v === 'approvals' && q.approvals.length
            ? '<span class="dot" aria-hidden="true"></span>'
            : ''
        var label =
          v === 'pipeline'
            ? state.l === 'ar'
              ? 'المسار'
              : 'Pipeline'
            : v === 'approvals'
              ? state.l === 'ar'
                ? 'الاعتماد'
                : 'Approvals'
              : t(v)
        return (
          '<button data-act="nav" data-v="' +
          v +
          '"' +
          (state.v === v ? ' aria-current="page"' : '') +
          '>' +
          icon(v) +
          label +
          dot +
          '</button>'
        )
      })
      .join('')
    if (!isRecruiter())
      html +=
        '<button data-act="more">' + icon('menu') + t('more') + '</button><span></span>'
    else html += '<button data-act="more">' + icon('menu') + t('more') + '</button>'
    return '<nav class="bottom-nav" aria-label="HireFlow">' + html + '</nav>'
  }

  // A. My day
  function viewToday() {
    var c = co()
    var q = queues()
    var hour = minutes(c.now) / 60
    var greet = (hour < 12 ? t('morning') : t('afternoon')) + '، ' + person(q.me)
    if (state.l === 'en') greet = greet.replace('، ', ', ')
    var tasks = q.evals.length + q.approvals.length + q.overdue.length
    var dateLine =
      fmtDate('2026-12-13', { weekday: 'long', month: 'long', year: undefined }) +
      ' · ' +
      c.tzLabel[state.l] +
      ' <span class="num">' +
      c.now +
      '</span>'
    var head =
      '<div class="page-head"><div><h1>' +
      esc(greet) +
      '</h1><p>' +
      dateLine +
      ' · ' +
      t('day_sub', {
        n: '<span class="num">' + q.interviews.length + '</span>',
        m: '<span class="num">' + tasks + '</span>'
      }) +
      '</p></div>' +
      (isRecruiter()
        ? '<div class="actions"><button class="btn" data-act="proto">' +
          icon('interviews') +
          t('schedule') +
          '</button><button class="btn primary" data-act="proto">' +
          icon('plus') +
          t('add_candidate') +
          '</button></div>'
        : '') +
      '</div>'

    var all = apps()
    var active = all.filter(function (a) {
      return !CLOSED[a.stage] && a.stage !== 'hired'
    }).length
    var week = all.filter(function (a) {
      return a.hours < 168
    }).length
    var todayN = all.filter(function (a) {
      return a.hours < 24
    }).length
    var offersOut = all.filter(function (a) {
      return a.stage === 'offer'
    }).length
    var metrics = isRecruiter()
      ? '<dl class="metrics">' +
        '<div class="metric"><dt>' +
        t('m_active') +
        '</dt><dd class="num">' +
        active +
        '</dd></div>' +
        '<div class="metric"><dt>' +
        t('m_new') +
        '</dt><dd><span class="num">' +
        week +
        '</span><small class="up num">' +
        t('today_n', { n: todayN }) +
        '</small></dd></div>' +
        '<div class="metric"><dt>' +
        t('m_offers') +
        '</dt><dd class="num">' +
        offersOut +
        '</dd></div>' +
        '<div class="metric"><dt>' +
        t('m_tth') +
        '</dt><dd><span class="num">18</span><small>' +
        t('days_short') +
        '</small>' +
        gap('9A') +
        '</dd></div></dl>'
      : ''

    var now = minutes(c.now)
    var nextIdx = -1
    q.interviews.forEach(function (i, idx) {
      if (nextIdx < 0 && minutes(i[0]) >= now) nextIdx = idx
    })
    var interviews = q.interviews
      .map(function (i, idx) {
        var a = app(i[1])
        var past = minutes(i[0]) < now
        var isNext = idx === nextIdx
        var by = i[3] === q.me ? t('you') : person(i[3])
        var modeIcon = i[4] === 'video' ? 'video' : i[4] === 'phone' ? 'phone' : 'pin'
        var mode =
          '<span class="chip">' + icon(modeIcon) + t('mode_' + i[4]) + '</span>'
        var action = past
          ? '<button class="btn sm" data-act="profile" data-id="' +
            a.id +
            '" data-tab="evaluations" data-k="iv-' +
            a.id +
            '">' +
            icon('clipboard') +
            t('evaluate') +
            '</button>'
          : '<button class="btn sm' +
            (isNext ? ' primary' : '') +
            '" data-act="profile" data-id="' +
            a.id +
            '" data-tab="interviews" data-k="iv-' +
            a.id +
            '">' +
            (isNext && i[4] === 'video' ? icon('video') + t('join') : t('open')) +
            '</button>'
        return (
          '<li class="row has-time' +
          (isNext ? ' now' : '') +
          '"><div class="time num">' +
          i[0] +
          '<small>' +
          (past ? t('done') : isNext ? t('next') : '') +
          '</small></div>' +
          avatar(a) +
          '<div class="who"><button class="name" data-act="profile" data-id="' +
          a.id +
          '">' +
          nm(a) +
          '</button><div class="sub">' +
          jt(a.job) +
          ' · ' +
          t('k_' + i[2]) +
          ' · ' +
          esc(by) +
          '</div></div>' +
          '<div class="end">' +
          mode +
          (i[4] !== 'phone' ? gap('6A') : '') +
          action +
          '</div></li>'
        )
      })
      .join('')
    var interviewsPanel =
      '<section class="panel" aria-labelledby="h-int"><div class="panel-head">' +
      icon('interviews') +
      '<h2 id="h-int">' +
      t('int_today') +
      '</h2><span class="pill num">' +
      q.interviews.length +
      '</span><span class="end meta">' +
      esc(c.tzLabel[state.l]) +
      '</span></div><ul class="rows">' +
      interviews +
      '</ul></section>'

    var tabs = [['evals', q.evals.length]]
    if (isRecruiter())
      tabs.push(['approvals', q.approvals.length], ['overdue', q.overdue.length])
    var cur = tabs.some(function (x) {
      return x[0] === state.nt
    })
      ? state.nt
      : 'evals'
    var tabBar =
      '<div class="tabs-inline" role="tablist">' +
      tabs
        .map(function (x) {
          var label =
            x[0] === 'evals'
              ? t('t_evals')
              : x[0] === 'approvals'
                ? t('t_approvals')
                : t('t_overdue')
          var tone = x[0] === 'approvals' ? 'warn' : x[0] === 'overdue' ? 'danger' : ''
          return (
            '<button role="tab" aria-selected="' +
            (cur === x[0]) +
            '" data-act="ntab" data-val="' +
            x[0] +
            '" data-k="nt-' +
            x[0] +
            '">' +
            label +
            ' <span class="pill num ' +
            (x[1] ? tone : '') +
            '">' +
            x[1] +
            '</span></button>'
          )
        })
        .join('') +
      '</div>'
    var rows = ''
    if (cur === 'evals')
      rows = q.evals
        .map(function (e) {
          var a = app(e[0])
          var mine = e[2] === q.me
          return (
            '<li class="row">' +
            avatar(a) +
            '<div class="who"><button class="name" data-act="profile" data-id="' +
            a.id +
            '" data-tab="evaluations">' +
            nm(a) +
            '</button><div class="sub">' +
            t('k_' + e[1]) +
            ' · ' +
            jt(a.job) +
            ' · ' +
            t('due_by', { who: mine ? t('you') : person(e[2]) }) +
            ' · <span class="num">' +
            t('ago_d', { n: e[3] || 1 }) +
            '</span></div></div>' +
            '<div class="end">' +
            (mine
              ? '<button class="btn sm primary" data-act="profile" data-id="' +
                a.id +
                '" data-tab="evaluations">' +
                t('submit_eval') +
                '</button>'
              : gap('4A') +
                '<button class="btn sm" data-act="remind" data-who="' +
                e[2] +
                '">' +
                t('remind') +
                '</button>') +
            '</div></li>'
          )
        })
        .join('')
    if (cur === 'approvals')
      rows = q.approvals
        .map(function (x) {
          var a = app(x[0])
          return (
            '<li class="row">' +
            avatar(a) +
            '<div class="who"><button class="name" data-act="profile" data-id="' +
            a.id +
            '">' +
            nm(a) +
            '</button><div class="sub">' +
            jt(a.job) +
            ' · ' +
            t('starts', { d: fmtDate(x[1]) }) +
            '</div></div>' +
            '<div class="end"><button class="btn sm" data-act="profile" data-id="' +
            a.id +
            '" data-tab="offers">' +
            t('review') +
            '</button><button class="btn sm primary" data-act="approve" data-id="' +
            a.id +
            '" data-k="ap-' +
            a.id +
            '">' +
            icon('check') +
            t('approve') +
            '</button></div></li>'
          )
        })
        .join('')
    if (cur === 'overdue')
      rows = q.overdue
        .map(function (a) {
          return (
            '<li class="row">' +
            avatar(a) +
            '<div class="who"><button class="name" data-act="profile" data-id="' +
            a.id +
            '">' +
            nm(a) +
            '</button><div class="sub">' +
            jt(a.job) +
            ' · ' +
            stageLabel(a.stage) +
            ' · <span class="num">' +
            t('waiting', { n: a.days }) +
            '</span></div></div>' +
            '<div class="end">' +
            (a.stage === 'new'
              ? '<button class="btn sm" data-act="moveto" data-id="' +
                a.id +
                '" data-stage="screening">' +
                t('to_screening') +
                '</button>'
              : '') +
            '<button class="btn sm" data-act="profile" data-id="' +
            a.id +
            '">' +
            t('open') +
            '</button></div></li>'
          )
        })
        .join('')
    var needs =
      '<section class="panel" aria-labelledby="h-needs"><div class="panel-head"><h2 id="h-needs">' +
      t('needs') +
      '</h2></div>' +
      tabBar +
      '<ul class="rows" role="tabpanel">' +
      (rows ||
        '<li class="empty">' +
          icon('check') +
          ' ' +
          (state.l === 'ar' ? 'لا شيء بانتظارك هنا.' : 'Nothing waiting here.') +
          '</li>') +
      '</ul></section>'

    var side
    if (isRecruiter()) {
      var recent = apps()
        .filter(function (a) {
          return a.stage === 'new'
        })
        .sort(function (a, b) {
          return a.hours - b.hours
        })
        .slice(0, 5)
      side =
        '<section class="panel" aria-labelledby="h-recent"><div class="panel-head">' +
        icon('inbox') +
        '<h2 id="h-recent">' +
        t('recent') +
        '</h2><span class="end"><button class="btn ghost sm" data-act="nav" data-v="pipeline">' +
        t('view_all') +
        '</button></span></div><ul class="rows">' +
        recent
          .map(function (a) {
            return (
              '<li class="row">' +
              avatar(a, 'sm') +
              '<div class="who"><button class="name" data-act="profile" data-id="' +
              a.id +
              '">' +
              nm(a) +
              '</button><div class="sub">' +
              jt(a.job) +
              '</div></div><div class="end" style="width:auto;flex-direction:column;align-items:flex-end;gap:2px"><span class="chip">' +
              esc(a.src) +
              '</span><span class="sub num">' +
              ago(a.hours) +
              '</span></div></li>'
            )
          })
          .join('') +
        '</ul></section>' +
        '<section class="panel" aria-labelledby="h-quick"><div class="panel-head"><h2 id="h-quick">' +
        t('quick') +
        '</h2></div><div class="quick">' +
        '<button class="btn" data-act="proto">' +
        icon('plus') +
        t('add_candidate') +
        '</button><button class="btn" data-act="proto">' +
        icon('jobs') +
        t('new_job') +
        '</button>' +
        '<button class="btn" data-act="proto">' +
        icon('interviews') +
        t('schedule') +
        '</button><button class="btn" data-act="nav" data-v="pipeline">' +
        icon('pipeline') +
        t('open_pipeline') +
        '</button></div></section>'
    } else {
      var mine = visibleApps()
      side =
        '<section class="panel" aria-labelledby="h-assigned"><div class="panel-head">' +
        icon('candidates') +
        '<h2 id="h-assigned">' +
        t('assigned') +
        '</h2><span class="pill num">' +
        mine.length +
        '</span></div><ul class="rows">' +
        mine
          .map(function (a) {
            return (
              '<li class="row">' +
              avatar(a, 'sm') +
              '<div class="who"><button class="name" data-act="profile" data-id="' +
              a.id +
              '">' +
              nm(a) +
              '</button><div class="sub">' +
              jt(a.job) +
              '</div></div><div class="end" style="width:auto">' +
              stageBadge(a.stage) +
              '</div></li>'
            )
          })
          .join('') +
        '</ul></section>'
    }
    return (
      '<div class="page">' +
      head +
      metrics +
      '<div class="grid-day"><div class="stack">' +
      interviewsPanel +
      needs +
      '</div><div class="stack">' +
      side +
      '</div></div></div>'
    )
  }

  // B. Pipeline
  function filtered() {
    var q = ui.q.trim().toLowerCase()
    return visibleApps().filter(function (a) {
      if (state.j !== 'all' && a.job !== state.j) return false
      if (state.src !== 'all' && a.src !== state.src) return false
      if (state.late === '1' && !isLate(a)) return false
      if (
        q &&
        (a.name + ' ' + a.alt + ' ' + jobTitle(a.job)).toLowerCase().indexOf(q) < 0
      )
        return false
      return true
    })
  }
  function card(a) {
    var canMove = isRecruiter()
    return (
      '<li class="card" data-app="' +
      a.id +
      '"' +
      (canMove ? ' draggable="true"' : '') +
      '><div class="card-top">' +
      avatar(a, 'sm') +
      '<div class="who"><button class="name" data-act="profile" data-id="' +
      a.id +
      '" data-k="card-' +
      a.id +
      '">' +
      nm(a) +
      '</button><div class="sub">' +
      jt(a.job) +
      '</div></div>' +
      (canMove
        ? '<button class="btn ghost icon sm menu-btn" data-act="menu" data-id="' +
          a.id +
          '" data-k="menu-' +
          a.id +
          '" aria-haspopup="menu" aria-expanded="' +
          (ui.menu === a.id) +
          '" aria-label="' +
          esc(t('actions_for', { name: a.name })) +
          '">' +
          icon('more') +
          '</button>'
        : '') +
      '</div><div class="card-meta"><span class="chip">' +
      esc(a.src) +
      '</span>' +
      since(a) +
      score(a) +
      '</div></li>'
    )
  }
  function viewPipeline() {
    var c = co()
    var list = filtered()
    var sources = {}
    visibleApps().forEach(function (a) {
      sources[a.src] = 1
    })
    var toolbar =
      '<div class="toolbar"><label><span class="sr">' +
      t('f_job') +
      '</span><select class="select" data-act="job" data-k="jobsel"><option value="all">' +
      t('all_jobs') +
      '</option>' +
      c.jobs
        .map(function (j) {
          return (
            '<option value="' +
            j.id +
            '"' +
            (state.j === j.id ? ' selected' : '') +
            '>' +
            esc(state.l === 'ar' ? j.ar : j.en) +
            '</option>'
          )
        })
        .join('') +
      '</select></label>' +
      '<label><span class="sr">' +
      t('search') +
      '</span><input class="field" type="search" data-act="q" data-k="pq" value="' +
      esc(ui.q) +
      '" placeholder="' +
      t('search') +
      '"></label>' +
      '<label><span class="sr">' +
      t('col_source') +
      '</span><select class="select filter-btn" data-act="src" data-k="srcsel" style="font-weight:500"><option value="all">' +
      t('all_sources') +
      '</option>' +
      Object.keys(sources)
        .sort()
        .map(function (s) {
          return (
            '<option' +
            (state.src === s ? ' selected' : '') +
            '>' +
            esc(s) +
            '</option>'
          )
        })
        .join('') +
      '</select></label>' +
      (isRecruiter()
        ? '<button class="btn filter-btn" data-act="late" aria-pressed="' +
          (state.late === '1') +
          '" data-k="late">' +
          icon('clock') +
          t('overdue_only') +
          (state.late === '1' ? ' ✓' : '') +
          '</button>'
        : '') +
      '<div class="end"><div class="seg" role="group" aria-label="' +
      t('board') +
      '/' +
      t('list') +
      '"><button data-act="mode" data-val="board" aria-pressed="' +
      (state.m === 'board') +
      '" data-k="mb">' +
      icon('pipeline') +
      t('board') +
      '</button><button data-act="mode" data-val="list" aria-pressed="' +
      (state.m === 'list') +
      '" data-k="ml">' +
      icon('list') +
      t('list') +
      '</button></div>' +
      (isRecruiter()
        ? '<button class="btn primary add" data-act="proto">' +
          icon('plus') +
          t('add_candidate') +
          '</button>'
        : '') +
      '</div></div>'
    var note = isRecruiter()
      ? ''
      : '<div class="locked" style="margin:12px 24px 0">' +
        icon('lock') +
        '<span>' +
        t('ro_note') +
        '</span></div>'
    // Interviewers see only the stages that hold their assigned candidates.
    var shown = isRecruiter()
      ? STAGES
      : STAGES.filter(function (s) {
          return list.some(function (a) {
            return a.stage === s
          })
        })
    var active = shown.indexOf(state.s) >= 0 ? state.s : shown[0]
    var tabs =
      '<div class="stage-tabs" role="group" aria-label="' +
      t('col_stage') +
      '">' +
      shown
        .map(function (s) {
          var n = list.filter(function (a) {
            return a.stage === s
          }).length
          return (
            '<button data-act="mstage" data-val="' +
            s +
            '" aria-pressed="' +
            (active === s) +
            '"><span class="stage" style="--dot:var(--st-' +
            s +
            ')">' +
            stageLabel(s) +
            '</span><span class="pill num">' +
            n +
            '</span></button>'
          )
        })
        .join('') +
      '</div>'
    var body
    if (state.m === 'list') {
      body =
        '<div class="list-wrap"><table class="list"><thead><tr><th>' +
        t('col_candidate') +
        '</th><th>' +
        t('col_job') +
        '</th><th>' +
        t('col_stage') +
        '</th><th>' +
        t('col_source') +
        '</th><th>' +
        t('col_since') +
        '</th>' +
        (isRecruiter()
          ? '<th>' +
            t('col_eval') +
            '</th><th><span class="sr">' +
            t('move') +
            '</span></th>'
          : '') +
        '</tr></thead><tbody>' +
        list
          .slice()
          .sort(function (a, b) {
            return STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage)
          })
          .map(function (a) {
            return (
              '<tr><td><div class="list-person">' +
              avatar(a, 'sm') +
              '<button class="link" data-act="profile" data-id="' +
              a.id +
              '">' +
              nm(a) +
              '</button></div></td><td>' +
              jt(a.job) +
              '</td><td>' +
              stageBadge(a.stage) +
              '</td><td><span class="chip">' +
              esc(a.src) +
              '</span></td><td>' +
              since(a) +
              '</td>' +
              (isRecruiter()
                ? '<td>' +
                  (score(a) || '<span class="sub">–</span>') +
                  '</td><td><button class="btn sm" data-act="menu" data-id="' +
                  a.id +
                  '" data-k="menu-' +
                  a.id +
                  '" aria-haspopup="menu">' +
                  icon('move') +
                  t('move') +
                  '</button></td>'
                : '') +
              '</tr>'
            )
          })
          .join('') +
        '</tbody></table></div>'
    } else {
      body =
        '<div class="board" id="board">' +
        shown
          .map(function (s) {
            var items = list.filter(function (a) {
              return a.stage === s
            })
            return (
              '<section class="col' +
              (CLOSED[s] ? ' closed' : '') +
              (active === s ? ' active' : '') +
              '" data-stage="' +
              s +
              '" aria-labelledby="col-' +
              s +
              '"><div class="col-head"><h2 id="col-' +
              s +
              '" class="stage" style="--dot:var(--st-' +
              s +
              ');color:var(--text);font-size:13.5px">' +
              stageLabel(s) +
              '</h2><span class="pill num">' +
              items.length +
              '</span></div>' +
              '<ul class="cards">' +
              (items.map(card).join('') ||
                '<li class="empty">' + t('empty_col') + '</li>') +
              '</ul></section>'
            )
          })
          .join('') +
        '</div>'
    }
    return '<div class="pipe">' + toolbar + note + tabs + body + '</div>'
  }

  function viewPlanned() {
    var p = PLANNED[state.v] || ['future']
    var msg =
      p[0] === 'impl'
        ? t('planned_impl', { phase: p[1] })
        : p[0] === 'partial'
          ? t('planned_partial', { extra: p[1][state.l] })
          : t('planned_future')
    var extra = state.v === 'company' ? '<p>' + t('dev_note') + '</p>' : ''
    return (
      '<div class="page"><div class="planned">' +
      icon(state.v, '') +
      '<h1>' +
      t(state.v) +
      '</h1><p><span class="pill brand">' +
      t('planned_title') +
      '</span></p><p>' +
      msg +
      '</p>' +
      extra +
      '</div></div>'
    )
  }

  // C. Profile
  function siblings(a) {
    return apps().filter(function (x) {
      return x.pid === a.pid
    })
  }
  function tabsFor() {
    return isRecruiter()
      ? ['overview', 'cv', 'activity', 'interviews', 'evaluations', 'notes', 'offers']
      : ['overview', 'interviews', 'evaluations']
  }
  function interviewsOf(a) {
    var c = co()
    var out = []
    var idx = STAGES.indexOf(a.stage)
    if (idx >= 2 && !CLOSED[a.stage])
      out.push({
        when: fmtDate(daysAgo(a.days + 2)),
        kind: 'call',
        by: 'recruiter',
        mode: 'phone',
        done: true
      })
    c.interviews.forEach(function (i) {
      if (i[1] === a.id)
        out.push({
          when: fmtDate('2026-12-13') + ' · ' + i[0],
          kind: i[2],
          by: i[3],
          mode: i[4],
          done: minutes(i[0]) < minutes(c.now)
        })
    })
    return out
  }
  function evalsOf(a) {
    if (!a.ev) return []
    var names = ['recruiter', 'interviewer', 'manager']
    var out = []
    for (var i = 0; i < a.ev[0]; i++)
      out.push({
        by: names[i],
        score: Math.min(
          5,
          Math.max(1, Math.round((a.ev[2] || 4) + (i === 1 ? 0.4 : -0.2)))
        ),
        text: [
          {
            ar: 'تواصل واضح وخبرة مناسبة في السوق المحلي.',
            en: 'Clear communication and relevant local market experience.'
          },
          {
            ar: 'أداء قوي في الحالة العملية، يحتاج متابعة في الأدوات.',
            en: 'Strong in the practical case; follow up on tooling.'
          },
          {
            ar: 'مناسب للفريق ومتوافق مع نطاق الراتب.',
            en: 'Good team fit and within the salary range.'
          }
        ][i][state.l]
      })
    return out
  }
  function personLabel(key) {
    if (key === 'manager') return state.l === 'ar' ? 'مدير القسم' : 'Hiring manager'
    return key === (isRecruiter() ? 'recruiter' : 'interviewer')
      ? t('you')
      : person(key)
  }
  function tabOverview(a) {
    var facts =
      '<dl class="facts"><dt>' +
      t('f_job') +
      '</dt><dd>' +
      jt(a.job) +
      '</dd><dt>' +
      t('f_stage') +
      '</dt><dd>' +
      stageBadge(a.stage) +
      '</dd><dt>' +
      t('f_since') +
      '</dt><dd>' +
      since(a) +
      ' ' +
      gap('9A') +
      '</dd><dt>' +
      t('f_source') +
      '</dt><dd><span class="chip">' +
      esc(a.src) +
      '</span></dd><dt>' +
      t('f_applied') +
      '</dt><dd>' +
      fmtDate(new Date(TODAY.getTime() - a.hours * 3600000).toISOString()) +
      '</dd></dl>'
    var contact = isRecruiter()
      ? '<dl class="facts"><dt>' +
        t('f_phone') +
        '</dt><dd><a class="ltr" href="tel:' +
        a.phone.replace(/\s/g, '') +
        '">' +
        esc(a.phone) +
        '</a></dd><dt>' +
        t('f_email') +
        '</dt><dd><a class="ltr" href="mailto:' +
        esc(a.email) +
        '">' +
        esc(a.email) +
        '</a></dd><dt>' +
        t('f_city') +
        '</dt><dd><bdi>' +
        esc(a.city) +
        '</bdi></dd></dl>'
      : '<div class="locked">' +
        icon('lock') +
        '<span>' +
        t('contact_hidden') +
        '</span></div>'
    var iv = co().interviews.filter(function (i) {
      return i[1] === a.id
    })[0]
    var next = ''
    if (iv)
      next =
        '<div class="box" style="display:flex;gap:10px;align-items:center">' +
        icon('interviews') +
        '<div style="flex:1"><strong>' +
        t('k_' + iv[2]) +
        '</strong><div class="sub"><span class="num">' +
        iv[0] +
        '</span> · ' +
        esc(personLabel(iv[3])) +
        ' · ' +
        t('mode_' + iv[4]) +
        '</div></div><button class="btn sm" data-act="tab" data-val="interviews">' +
        t('open') +
        '</button></div>'
    else if (a.stage === 'hired' && isRecruiter())
      next =
        '<div class="box" style="display:flex;gap:10px;align-items:center">' +
        icon('approvals') +
        '<div style="flex:1">' +
        t('hired_note') +
        '</div><button class="btn sm primary" data-act="approve" data-id="' +
        a.id +
        '">' +
        t('approve') +
        '</button></div>'
    else if (a.stage === 'new' || a.stage === 'screening')
      next =
        '<div class="box" style="display:flex;gap:10px;align-items:center">' +
        icon('clipboard') +
        '<div style="flex:1">' +
        (state.l === 'ar'
          ? 'راجع السيرة وقرر الفرز'
          : 'Review the CV and decide on screening') +
        '</div><button class="btn sm" data-act="tab" data-val="cv">' +
        t('tab_cv') +
        '</button></div>'
    return (
      '<h3 class="section-title">' +
      t('applications') +
      '</h3>' +
      facts +
      (next ? '<h3 class="section-title">' + t('next_step') + '</h3>' + next : '') +
      '<h3 class="section-title">' +
      t('contact') +
      '</h3>' +
      contact
    )
  }
  function tabCv(a) {
    var lines = ''
    for (var i = 0; i < 9; i++)
      lines +=
        '<div class="cv-line" style="width:' +
        [92, 80, 86, 60, 95, 70, 88, 55, 76][i] +
        '%"></div>'
    return (
      '<div class="stage-bar" style="margin:0 0 12px"><span class="sub">' +
      t('cv_env') +
      '</span><span class="end"><button class="btn sm" data-act="proto">' +
      icon('download') +
      t('download') +
      '</button></span></div>' +
      '<div class="cv"><div class="cv-page"><strong>' +
      nm(a) +
      '</strong><div class="sub">' +
      jt(a.job) +
      ' · <bdi>' +
      esc(a.city) +
      '</bdi></div>' +
      lines +
      '</div></div>'
    )
  }
  function tabActivity(a) {
    var idx = STAGES.indexOf(a.stage)
    var path = CLOSED[a.stage]
      ? ['new', 'screening', a.stage]
      : STAGES.slice(0, Math.min(idx, 5) + 1)
    var ev = []
    ev.push(['inbox', t('ev_applied', { src: esc(a.src) }), Math.round(a.hours / 24)])
    path.slice(1).forEach(function (s, i) {
      ev.push([
        'move',
        t('ev_moved', { stage: stageLabel(s) }),
        Math.max(a.days, Math.round(a.hours / 24) - (i + 1) * 2)
      ])
    })
    interviewsOf(a).forEach(function (iv) {
      ev.push([
        'interviews',
        t('ev_interview', { kind: t('k_' + iv.kind) }),
        a.days + 1
      ])
    })
    evalsOf(a).forEach(function (e) {
      ev.push(['star', t('ev_feedback', { who: esc(personLabel(e.by)) }), a.days])
    })
    ev.sort(function (x, y) {
      return x[2] - y[2]
    })
    return (
      '<ol class="timeline">' +
      ev
        .map(function (e) {
          return (
            '<li><span class="t-icon">' +
            icon(e[0]) +
            '</span><div><div>' +
            e[1] +
            '</div><div class="sub">' +
            fmtDate(daysAgo(e[2])) +
            '</div></div></li>'
          )
        })
        .join('') +
      '</ol>'
    )
  }
  function tabInterviews(a) {
    var list = interviewsOf(a)
    if (!list.length)
      return (
        '<div class="empty">' +
        (state.l === 'ar'
          ? 'لا توجد مقابلات لهذا الطلب.'
          : 'No interviews for this application.') +
        '</div>' +
        (isRecruiter()
          ? '<button class="btn" data-act="proto">' +
            icon('plus') +
            t('schedule') +
            '</button>'
          : '')
      )
    return (
      list
        .map(function (iv) {
          return (
            '<div class="box" style="display:flex;gap:10px;align-items:center"><span class="t-icon">' +
            icon(
              iv.mode === 'video' ? 'video' : iv.mode === 'phone' ? 'phone' : 'pin'
            ) +
            '</span><div style="flex:1"><strong>' +
            t('k_' + iv.kind) +
            '</strong><div class="sub"><span class="num">' +
            iv.when +
            '</span> · ' +
            esc(personLabel(iv.by)) +
            ' · ' +
            t('mode_' + iv.mode) +
            (iv.mode === 'onsite' ? ' · ' + esc(co().office[state.l]) : '') +
            '</div></div>' +
            (iv.done
              ? '<span class="pill ok">' + t('done') + '</span>'
              : '<span class="pill brand">' + t('next') + '</span>') +
            '</div>'
          )
        })
        .join('') +
      (isRecruiter()
        ? '<p><button class="btn" data-act="proto">' +
          icon('plus') +
          t('schedule') +
          '</button></p>'
        : '')
    )
  }
  function stars(n) {
    var s = ''
    for (var i = 1; i <= 5; i++)
      s +=
        '<span style="color:' +
        (i <= n ? 'var(--warning)' : 'var(--border-strong)') +
        '">★</span>'
    return '<span aria-label="' + n + '/5">' + s + '</span>'
  }
  function tabEvaluations(a) {
    var key = state.c + ':' + a.id
    var all = evalsOf(a)
    if (isRecruiter()) {
      if (!all.length) return '<div class="empty">' + t('no_evals') + '</div>'
      return (
        (a.ev ? '<p class="sub">' + score(a) + '</p>' : '') +
        all
          .map(function (e) {
            return (
              '<div class="box"><div style="display:flex;gap:8px;align-items:center"><strong>' +
              esc(personLabel(e.by)) +
              '</strong>' +
              stars(e.score) +
              '</div><p style="margin:6px 0 0">' +
              esc(e.text) +
              '</p></div>'
            )
          })
          .join('')
      )
    }
    var pending =
      co().evals.some(function (e) {
        return e[0] === a.id && e[2] === 'interviewer'
      }) && !memory.sent[key]
    var own = all.filter(function (e) {
      return e.by === 'interviewer'
    })
    var form = pending
      ? '<form class="box" data-form="eval" data-id="' +
        a.id +
        '"><strong>' +
        t('your_eval') +
        '</strong><fieldset style="border:0;padding:0;margin:8px 0"><legend class="sub">' +
        t('rating') +
        '</legend>' +
        [1, 2, 3, 4, 5]
          .map(function (n) {
            return (
              '<label style="margin-inline-end:10px"><input type="radio" name="rating" value="' +
              n +
              '"' +
              (n === 4 ? ' checked' : '') +
              '> <span class="num">' +
              n +
              '</span></label>'
            )
          })
          .join('') +
        '</fieldset><label class="sub" for="ev-text">' +
        t('comment') +
        '</label><textarea id="ev-text" class="note"></textarea><p><button class="btn primary" type="submit">' +
        icon('send') +
        t('submit') +
        '</button></p></form>'
      : ''
    var mine = own
      .map(function (e) {
        return (
          '<div class="box"><strong>' +
          t('your_eval') +
          '</strong> ' +
          stars(e.score) +
          '<p style="margin:6px 0 0">' +
          esc(e.text) +
          '</p></div>'
        )
      })
      .join('')
    return (
      form +
      mine +
      '<div class="locked" style="margin-top:12px">' +
      icon('lock') +
      '<span>' +
      t('others_hidden') +
      '</span>' +
      gap('6A') +
      '</div>'
    )
  }
  function tabNotes(a) {
    var key = state.c + ':' + a.id
    var notes = (memory.notes[key] || []).concat([
      {
        by: 'recruiter',
        text:
          state.l === 'ar'
            ? 'يفضّل الدوام الهجين، ومتاح للمباشرة خلال أسبوعين.'
            : 'Prefers a hybrid schedule; available to start within two weeks.'
      }
    ])
    return (
      '<form data-form="note" data-id="' +
      a.id +
      '"><label class="sr" for="note-text">' +
      t('add_note') +
      '</label><textarea id="note-text" class="note" placeholder="' +
      t('notes_ph') +
      '"></textarea><p><button class="btn" type="submit">' +
      t('save') +
      '</button></p></form>' +
      notes
        .map(function (n) {
          return (
            '<div class="box"><div class="sub">' +
            esc(personLabel(n.by)) +
            '</div><div>' +
            esc(n.text) +
            '</div></div>'
          )
        })
        .join('')
    )
  }
  function tabOffers(a) {
    if (a.stage !== 'offer' && a.stage !== 'hired')
      return (
        '<div class="empty">' +
        t('no_offer') +
        '</div><button class="btn" data-act="proto">' +
        icon('plus') +
        t('create_offer') +
        '</button>'
      )
    var j = job(a.job)
    var cur = co().currency[state.l]
    var amount = new Intl.NumberFormat('en-US').format(j.salary)
    return (
      '<div class="box"><div style="display:flex;align-items:center;gap:8px"><strong>' +
      t('offer_title') +
      '</strong>' +
      (a.stage === 'hired'
        ? '<span class="pill ok">' + stageLabel('hired') + '</span>'
        : '<span class="pill warn">' + stageLabel('offer') + '</span>') +
      '</div>' +
      '<dl class="facts" style="margin-top:10px"><dt>' +
      t('f_job') +
      '</dt><dd>' +
      jt(a.job) +
      '</dd><dt>' +
      t('salary') +
      '</dt><dd><span class="num">' +
      amount +
      '</span> ' +
      cur +
      '</dd>' +
      (state.c === 'jed'
        ? '<dt>' +
          t('allowances') +
          '</dt><dd>' +
          t('allow_val') +
          ' ' +
          gap('6B') +
          '</dd>'
        : '') +
      '</dl>' +
      '<p class="sub" style="margin:10px 0 0">' +
      (a.stage === 'hired'
        ? t('offer_accepted', { d: fmtDate(daysAgo(a.days + 1)) })
        : t('offer_sent', { d: fmtDate(daysAgo(a.days)) })) +
      '</p></div>'
    )
  }
  function profile() {
    var a = app(state.p)
    if (!a || (!isRecruiter() && !a.assigned)) return ''
    var tabs = tabsFor()
    var tab = tabs.indexOf(state.t) >= 0 ? state.t : 'overview'
    var sib = siblings(a).filter(function (x) {
      return isRecruiter() || x.assigned
    })
    var switcher =
      '<div class="app-switch" role="group" aria-label="' +
      t('applications') +
      '">' +
      sib
        .map(function (x) {
          return (
            '<button data-act="app" data-id="' +
            x.id +
            '" aria-pressed="' +
            (x.id === a.id) +
            '" data-k="as-' +
            x.id +
            '"><strong>' +
            jt(x.job) +
            '</strong>' +
            stageBadge(x.stage) +
            '</button>'
          )
        })
        .join('') +
      '</div>'
    var actions = isRecruiter()
      ? '<span class="end"><button class="btn sm" data-act="menu" data-id="' +
        a.id +
        '" data-k="pmove" aria-haspopup="menu">' +
        icon('move') +
        t('move') +
        '</button><button class="btn sm" data-act="proto">' +
        icon('interviews') +
        t('schedule') +
        '</button><button class="btn sm" data-act="tab" data-val="notes">' +
        icon('note') +
        t('add_note') +
        '</button>' +
        (CLOSED[a.stage]
          ? ''
          : '<button class="btn sm danger" data-act="moveto" data-id="' +
            a.id +
            '" data-stage="rejected">' +
            icon('reject') +
            t('reject') +
            '</button>') +
        '</span>'
      : ''
    var head =
      '<div class="sheet-head"><div class="ident">' +
      avatar(a, 'lg') +
      '<div><h2 id="sheet-title">' +
      nm(a) +
      (a.alt ? ' <span class="alt">· <bdi>' + esc(a.alt) + '</bdi></span>' : '') +
      '</h2><div class="sub">' +
      jt(a.job) +
      ' · <bdi>' +
      esc(a.city) +
      '</bdi></div></div>' +
      '<div class="tools"><button class="btn ghost icon" data-act="expand" data-k="expand" aria-label="' +
      (state.x === '1' ? t('collapse') : t('expand')) +
      '" title="' +
      (state.x === '1' ? t('collapse') : t('expand')) +
      '">' +
      icon(state.x === '1' ? 'collapse' : 'expand') +
      '</button><button class="btn ghost icon" data-act="close" data-k="close" aria-label="' +
      t('close') +
      '">' +
      icon('x') +
      '</button></div></div>' +
      (sib.length > 1 ? switcher : '') +
      '<div class="stage-bar">' +
      stageBadge(a.stage) +
      since(a) +
      actions +
      '</div>' +
      '<div class="tabs-inline" role="tablist" style="padding:12px 0 0;border:0;margin-top:4px">' +
      tabs
        .map(function (x) {
          return (
            '<button role="tab" id="tab-' +
            x +
            '" aria-controls="tp" aria-selected="' +
            (tab === x) +
            '" tabindex="' +
            (tab === x ? 0 : -1) +
            '" data-act="tab" data-val="' +
            x +
            '" data-k="tab-' +
            x +
            '">' +
            t('tab_' + x) +
            '</button>'
          )
        })
        .join('') +
      '</div></div>'
    var content = {
      overview: tabOverview,
      cv: tabCv,
      activity: tabActivity,
      interviews: tabInterviews,
      evaluations: tabEvaluations,
      notes: tabNotes,
      offers: tabOffers
    }[tab](a)
    var aside =
      '<div class="aside"><h3 class="section-title">' +
      t('contact') +
      '</h3>' +
      (isRecruiter()
        ? '<dl class="facts" style="grid-template-columns:1fr"><dd>' +
          icon('phone') +
          ' <span class="ltr">' +
          esc(a.phone) +
          '</span></dd><dd>' +
          icon('mail') +
          ' <span class="ltr">' +
          esc(a.email) +
          '</span></dd><dd>' +
          icon('pin') +
          ' <bdi>' +
          esc(a.city) +
          '</bdi></dd></dl>'
        : '<div class="locked">' + icon('lock') + t('contact_hidden') + '</div>') +
      '<h3 class="section-title">' +
      t('other_apps') +
      '</h3><p class="sub">' +
      t('separate') +
      '</p>' +
      sib
        .map(function (x) {
          return (
            '<div class="box" style="display:flex;justify-content:space-between;gap:8px"><span>' +
            jt(x.job) +
            '</span>' +
            stageBadge(x.stage) +
            '</div>'
          )
        })
        .join('') +
      (isRecruiter()
        ? '<h3 class="section-title">' + t('tab_activity') + '</h3>' + tabActivity(a)
        : '') +
      '</div>'
    return (
      '<div class="scrim" data-act="close"></div><section class="sheet' +
      (state.x === '1' ? ' expanded' : '') +
      '" role="dialog" aria-modal="true" aria-labelledby="sheet-title" id="sheet">' +
      head +
      '<div class="sheet-body"><div class="tabpanel" role="tabpanel" id="tp" aria-labelledby="tab-' +
      tab +
      '">' +
      content +
      '</div>' +
      aside +
      '</div></section>'
    )
  }

  function moreSheet() {
    if (!ui.more) return ''
    var groups = NAV.map(function (g) {
      var items = g[1].filter(navAllowed)
      return items.length
        ? '<div class="nav-group"><div class="nav-label">' +
            t(g[0]) +
            '</div>' +
            items.map(navItem).join('') +
            '</div>'
        : ''
    }).join('')
    return (
      '<div class="scrim" data-act="more-close"></div><section class="sheet" role="dialog" aria-modal="true" aria-label="' +
      t('more') +
      '" id="sheet"><div class="sheet-head" style="padding-bottom:12px"><div class="ident"><strong>' +
      esc(co().name[state.l]) +
      '</strong><div class="tools"><button class="btn ghost icon" data-act="more-close" aria-label="' +
      t('close') +
      '">' +
      icon('x') +
      '</button></div></div></div><div class="sheet-body" style="padding:12px;display:flex;flex-direction:column;gap:16px">' +
      protoControls() +
      '<button class="company" data-act="company">' +
      icon('company') +
      '<span class="grow"><strong>' +
      esc(co().name[state.l]) +
      '</strong><small>' +
      esc(co().city[state.l]) +
      '</small></span></button>' +
      groups +
      '</div></section>'
    )
  }

  function moveMenu() {
    if (!ui.menu) return ''
    var a = app(ui.menu)
    return (
      '<div class="menu" role="menu" id="move-menu" aria-label="' +
      t('move_to') +
      '"><p>' +
      t('move_to') +
      '</p>' +
      STAGES.map(function (s) {
        var cur = s === a.stage
        return (
          '<button role="menuitem" data-act="moveto" data-id="' +
          a.id +
          '" data-stage="' +
          s +
          '"' +
          (cur ? ' aria-current="true" disabled' : '') +
          '>' +
          stageBadge(s) +
          (cur ? ' <span class="sub">(' + t('current') + ')</span>' : '') +
          '</button>'
        )
      }).join('') +
      '<p style="border-top:1px solid var(--border);padding-top:6px">' +
      gap('3C') +
      '</p></div>'
    )
  }

  function render() {
    var focusKey =
      document.activeElement && document.activeElement.getAttribute('data-k')
    var root = document.documentElement
    root.lang = state.l
    root.dir = state.l === 'ar' ? 'rtl' : 'ltr'
    root.dataset.theme = state.th
    root.classList.toggle('show-gaps', state.g === '1')
    document.querySelector('.skip').textContent = t('skip')
    if (!navAllowed(state.v)) state.v = 'today'
    var view =
      state.v === 'today'
        ? viewToday()
        : state.v === 'pipeline'
          ? viewPipeline()
          : viewPlanned()
    document.getElementById('app').innerHTML =
      '<div class="shell">' +
      sidebar() +
      '<div class="main">' +
      topbar() +
      mobileTop() +
      '<main id="main" tabindex="-1">' +
      view +
      '</main></div></div>' +
      bottomNav() +
      (state.p ? profile() : '') +
      moreSheet() +
      moveMenu()
    placeMenu()
    var chip = document.querySelector('.stage-tabs [aria-pressed="true"]')
    if (chip && chip.offsetParent) {
      var cr = chip.getBoundingClientRect()
      var pr = chip.parentNode.getBoundingClientRect()
      chip.parentNode.scrollLeft +=
        state.l === 'ar' ? cr.right - pr.right + 12 : cr.left - pr.left - 12
    }
    var target = focusKey && document.querySelector('[data-k="' + focusKey + '"]')
    if (target) {
      target.focus({ preventScroll: true })
      if (target.tagName === 'INPUT' && target.type !== 'radio')
        target.setSelectionRange(target.value.length, target.value.length)
    }
  }
  function placeMenu() {
    var menu = document.getElementById('move-menu')
    if (!menu) return
    var trigger =
      (state.p === ui.menu && document.querySelector('[data-k="pmove"]')) ||
      document.querySelector('[data-k="menu-' + ui.menu + '"]')
    if (!trigger) return
    var r = trigger.getBoundingClientRect()
    menu.style.position = 'fixed'
    menu.style.zIndex = 90
    var top = Math.min(r.bottom + 4, window.innerHeight - menu.offsetHeight - 8)
    menu.style.top = Math.max(8, top) + 'px'
    var left = document.dir === 'rtl' ? r.left : r.right - menu.offsetWidth
    menu.style.left =
      Math.max(8, Math.min(left, window.innerWidth - menu.offsetWidth - 8)) + 'px'
    var first = menu.querySelector('button:not([disabled])')
    if (first) first.focus()
  }

  var toastTimer
  function toast(msg) {
    var el = document.getElementById('toast')
    el.textContent = msg
    el.classList.add('on')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(function () {
      el.classList.remove('on')
    }, 2600)
  }
  function moveApp(id, stage) {
    var a = app(id)
    if (!a || a.stage === stage || !isRecruiter()) return
    memory.moved[state.c + ':' + id] = stage
    ui.menu = null
    render()
    toast(t('moved', { name: a.name, stage: stageLabel(stage) }))
  }
  function openProfile(id, tab, opener) {
    ui.opener = opener && opener.getAttribute('data-k')
    set({ p: id, t: tab || 'overview' })
    var first = document.querySelector('#sheet [data-k="close"]')
    if (first) first.focus()
  }
  function closeSheet() {
    var key = ui.opener
    ui.more = false
    set({ p: '', x: '0' })
    var back = key && document.querySelector('[data-k="' + key + '"]')
    if (back) back.focus()
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]')
    if (!el) {
      if (ui.menu && !e.target.closest('#move-menu')) {
        ui.menu = null
        render()
      }
      return
    }
    var act = el.getAttribute('data-act')
    var id = el.getAttribute('data-id')
    if (act !== 'menu' && act !== 'moveto' && ui.menu) ui.menu = null
    if (act === 'nav') {
      ui.more = false
      set({ v: el.getAttribute('data-v'), p: '' })
      document.getElementById('main').focus()
    } else if (act === 'lang') set({ l: state.l === 'ar' ? 'en' : 'ar' })
    else if (act === 'theme') set({ th: state.th === 'light' ? 'dark' : 'light' })
    else if (act === 'role') set({ r: el.getAttribute('data-val'), p: '' })
    else if (act === 'gaps') set({ g: state.g === '1' ? '0' : '1' })
    else if (act === 'company') {
      ui.more = false
      set({ c: state.c === 'jed' ? 'cai' : 'jed', p: '', j: 'all', src: 'all' })
    } else if (act === 'profile') openProfile(id, el.getAttribute('data-tab'), el)
    else if (act === 'close') closeSheet()
    else if (act === 'expand') set({ x: state.x === '1' ? '0' : '1' })
    else if (act === 'tab') set({ t: el.getAttribute('data-val') })
    else if (act === 'app') set({ p: id, t: state.t })
    else if (act === 'ntab') set({ nt: el.getAttribute('data-val') })
    else if (act === 'mode') set({ m: el.getAttribute('data-val') })
    else if (act === 'mstage') set({ s: el.getAttribute('data-val') })
    else if (act === 'late') set({ late: state.late === '1' ? '0' : '1' })
    else if (act === 'menu') {
      ui.menu = ui.menu === id ? null : id
      render()
    } else if (act === 'moveto') moveApp(id, el.getAttribute('data-stage'))
    else if (act === 'approve') {
      memory.approved[state.c + ':' + id] = 1
      render()
      toast(t('approved', { name: app(id).name }))
    } else if (act === 'remind')
      toast(
        t('reminded', { who: person(el.getAttribute('data-who')) }) +
          ' ' +
          t('proto_action')
      )
    else if (act === 'more') {
      ui.more = true
      render()
    } else if (act === 'more-close') {
      ui.more = false
      render()
    } else if (act === 'search-m') set({ v: 'pipeline', m: 'list' })
    else if (act === 'proto') toast(t('proto_action'))
  })
  document.addEventListener('change', function (e) {
    var act = e.target.getAttribute('data-act')
    if (act === 'job') set({ j: e.target.value })
    if (act === 'src') set({ src: e.target.value })
  })
  document.addEventListener('input', function (e) {
    if (e.target.getAttribute('data-act') === 'q') {
      ui.q = e.target.value
      render()
    }
    if (e.target.id === 'global-search') {
      ui.q = e.target.value
      if (state.v !== 'pipeline') {
        state.v = 'pipeline'
        writeHash()
      }
      render()
    }
  })
  document.addEventListener('submit', function (e) {
    var form = e.target
    e.preventDefault()
    var key = state.c + ':' + form.getAttribute('data-id')
    if (form.getAttribute('data-form') === 'note') {
      var text = form.querySelector('textarea').value.trim()
      if (!text) return
      memory.notes[key] = [{ by: 'recruiter', text: text }].concat(
        memory.notes[key] || []
      )
      render()
      toast(t('saved'))
    }
    if (form.getAttribute('data-form') === 'eval') {
      memory.sent[key] = 1
      render()
      toast(t('sent'))
    }
  })
  document.addEventListener('keydown', function (e) {
    var tag = e.target.tagName
    if (e.key === 'Escape') {
      if (ui.menu) {
        var k = ui.menu
        ui.menu = null
        render()
        var b =
          document.querySelector('[data-k="menu-' + k + '"]') ||
          document.querySelector('[data-k="pmove"]')
        if (b) b.focus()
      } else if (state.p || ui.more) closeSheet()
      return
    }
    if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
      e.preventDefault()
      var s = document.getElementById('global-search')
      if (s && s.offsetParent) s.focus()
    }
    var menu = document.getElementById('move-menu')
    if (menu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      var items = [].slice.call(menu.querySelectorAll('button:not([disabled])'))
      var i = items.indexOf(document.activeElement)
      items[
        (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      ].focus()
    }
    if (
      e.target.getAttribute('role') === 'tab' &&
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    ) {
      var tabs = [].slice.call(e.target.parentNode.querySelectorAll('[role="tab"]'))
      var dir = (e.key === 'ArrowRight') === (document.dir === 'rtl') ? -1 : 1
      var nxt = tabs[(tabs.indexOf(e.target) + dir + tabs.length) % tabs.length]
      nxt.focus()
      nxt.click()
    }
    var sheet = document.getElementById('sheet')
    if (sheet && e.key === 'Tab') {
      var f = [].slice
        .call(
          sheet.querySelectorAll(
            'button:not([disabled]),a[href],input,select,textarea,[tabindex="0"]'
          )
        )
        .filter(function (x) {
          return x.offsetParent
        })
      if (!f.length) return
      if (e.shiftKey && document.activeElement === f[0]) {
        e.preventDefault()
        f[f.length - 1].focus()
      } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
        e.preventDefault()
        f[0].focus()
      } else if (!sheet.contains(document.activeElement)) {
        e.preventDefault()
        f[0].focus()
      }
    }
  })

  // Native drag and drop on desktop; the Move menu is the keyboard and touch path.
  var dragId = null
  document.addEventListener('dragstart', function (e) {
    var c = e.target.closest && e.target.closest('.card[draggable]')
    if (!c) return
    dragId = c.getAttribute('data-app')
    c.setAttribute('aria-grabbed', 'true')
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', dragId)
  })
  document.addEventListener('dragover', function (e) {
    var col = e.target.closest && e.target.closest('.col')
    if (!col || !dragId) return
    e.preventDefault()
    document.querySelectorAll('.col.drop').forEach(function (x) {
      if (x !== col) x.classList.remove('drop')
    })
    col.classList.add('drop')
    var board = document.getElementById('board')
    var r = board.getBoundingClientRect()
    if (e.clientX < r.left + 80) board.scrollLeft -= 14
    if (e.clientX > r.right - 80) board.scrollLeft += 14
  })
  document.addEventListener('drop', function (e) {
    var col = e.target.closest && e.target.closest('.col')
    if (!col || !dragId) return
    e.preventDefault()
    var id = dragId
    dragId = null
    moveApp(id, col.getAttribute('data-stage'))
  })
  document.addEventListener('dragend', function () {
    dragId = null
    document.querySelectorAll('.col.drop').forEach(function (x) {
      x.classList.remove('drop')
    })
    document.querySelectorAll('[aria-grabbed]').forEach(function (x) {
      x.removeAttribute('aria-grabbed')
    })
  })
  window.addEventListener('hashchange', function () {
    state = readHash()
    render()
  })
  window.addEventListener('resize', placeMenu)

  state = readHash()
  render()
})()
