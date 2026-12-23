import { type ErasureKind } from '@/lib/erasure-kinds'
import { type ErasureResult } from '@/lib/server/privacy'

const counts: Record<'ar' | 'en', Record<ErasureKind, string>> = {
  ar: {
    applications: 'طلبات التقديم',
    history: 'سجل المراحل',
    activities: 'المقابلات والملاحظات والتقييمات',
    contacts: 'نتائج التواصل',
    followUps: 'المتابعات',
    tests: 'نتائج الاختبارات',
    offers: 'نسخ العروض',
    cvs: 'ملفات السيرة الذاتية',
    consents: 'سجلات الموافقة',
    pool: 'عضوية قاعدة المواهب',
    invitations: 'دعوات الوظائف',
    messages: 'رسائل البريد وحالة تسليمها',
    filters: 'عمليات بحث محفوظة تذكره'
  },
  en: {
    applications: 'Applications',
    history: 'Stage history',
    activities: 'Interviews, notes and evaluations',
    contacts: 'Contact outcomes',
    followUps: 'Follow-ups',
    tests: 'Test results',
    offers: 'Offer versions',
    cvs: 'CV files',
    consents: 'Consent records',
    pool: 'Talent pool membership',
    invitations: 'Job invitations',
    messages: 'Emails and their delivery status',
    filters: 'Saved searches naming them'
  }
}

const results: Record<'ar' | 'en', Record<ErasureResult, string>> = {
  ar: {
    done: 'حُذف',
    gone: 'محذوف من قبل، لا شيء لحذفه',
    hired: 'لم يُحذف: تم تعيينه وسجلاته في ملف الموظف',
    changed: 'لم يُحذف: تغيرت بياناته. أعد المعاينة',
    file_failed: 'لم يُحذف: تعذر حذف ملف السيرة. أعد المحاولة لاحقًا'
  },
  en: {
    done: 'Deleted',
    gone: 'Already deleted; nothing to remove',
    hired: 'Not deleted: hired, the records belong to the employee file',
    changed: 'Not deleted: the records changed. Preview again',
    file_failed: 'Not deleted: a CV file could not be removed. Try again later'
  }
}

export const privacyWords = {
  ar: {
    counts: counts.ar,
    results: results.ar,
    title: 'الخصوصية والاحتفاظ بالبيانات',
    draft: 'مسودة بانتظار المراجعة القانونية. ليست استشارة قانونية.',
    termsTitle: 'شروط معالجة البيانات',
    terms: [
      'شركتكم هي المتحكم في بيانات المتقدمين، وHireFlow تعالجها نيابة عنكم ووفق تعليماتكم.',
      'أنتم تحددون سبب جمع البيانات ومدة حفظها، وتنشرون سياسة خصوصيتكم وتردون على طلبات أصحاب البيانات.',
      'لا تطلبوا من المتقدم بيانات حساسة في النموذج، مثل الصحة أو الديانة أو السجل الجنائي أو البيانات البنكية أو صورة الهوية.',
      'تُستخدم خدمات Cloudflare للاستضافة والتخزين الخاص.'
    ],
    accept: 'أوافق على شروط المعالجة باسم الشركة',
    accepted: 'وافقت الشركة على المسودة الحالية بتاريخ',
    notAccepted: 'لا يُفتح نموذج التقديم العام قبل الموافقة.',
    periods: 'مدد الاحتفاظ',
    periodsHint:
      'اتركها فارغة حتى تقررها. لا يُحذف شيء تلقائيًا: الحذف يكون بمعاينة وتأكيد منكم.',
    months: 'بعد إغلاق الطلب غير المقبول (بالأشهر)',
    pool: 'مدة إضافية لقاعدة المواهب (بالأشهر)',
    poolHint: 'فارغة: يبقى أعضاء القاعدة.',
    days: 'مهلة الرد على طلبات البيانات (بالأيام)',
    confirmPeriods: 'أؤكد مدد الاحتفاظ هذه',
    save: 'حفظ مدد الاحتفاظ',
    saved: 'حُفظت المدد',
    stale: 'غيّر شخص آخر الإعدادات. راجع القيم ثم احفظ مرة أخرى.',
    failed: 'تعذر تنفيذ الإجراء',
    expired: 'بيانات تجاوزت المدة',
    preview: 'معاينة ما سيُحذف',
    none: 'لا توجد بيانات تجاوزت المدة.',
    noPeriod: 'حدد مدة الاحتفاظ أولًا.',
    more: 'توجد سجلات أخرى. كرر المعاينة بعد هذه الدفعة.',
    closedOn: 'أُغلق في',
    irreversible: 'راجعت القائمة وأفهم أن الحذف لا يمكن التراجع عنه',
    remove: 'حذف المعروضين نهائيًا',
    requests: 'طلبات أصحاب البيانات',
    requestsHint: 'سجّل طلب الاطلاع أو الحذف، وتحقق من هوية صاحبه قبل تنفيذه.',
    search: 'ابحث بالاسم أو البريد أو الهاتف',
    find: 'بحث',
    nobody: 'لا توجد نتائج.',
    received: 'تاريخ استلام الطلب',
    access: 'اطلاع ونسخة',
    deletion: 'حذف',
    openAccess: 'تسجيل طلب اطلاع',
    openDeletion: 'تسجيل طلب حذف',
    due: 'مهلة الرد',
    noRequests: 'لا توجد طلبات.',
    gone: 'شخص حُذفت بياناته',
    open: 'مفتوح',
    completed: 'مكتمل',
    declined: 'مغلق دون تنفيذ',
    verified: 'تحققت من هوية صاحب الطلب',
    download: 'تنزيل نسخة البيانات',
    delivered: 'سلّمت النسخة، أغلق الطلب',
    previewDeletion: 'معاينة الحذف',
    willRemove: 'سيُحذف نهائيًا:',
    kept: 'يبقى: سجل تدقيق بالأعداد والمعرفات فقط، دون اسم أو وسيلة تواصل.',
    confirmDelete: 'حذف البيانات نهائيًا',
    decline: 'إغلاق دون تنفيذ',
    reasons: {
      unverified: 'تعذر التحقق من الهوية',
      withdrawn: 'سحب صاحب الطلب طلبه',
      hired: 'معيَّن: السجلات محفوظة في ملف الموظف'
    }
  },
  en: {
    counts: counts.en,
    results: results.en,
    title: 'Privacy and data retention',
    draft: 'Draft awaiting legal review. Not legal advice.',
    termsTitle: 'Data processing terms',
    terms: [
      'Your company is the controller of applicant data; HireFlow processes it on your behalf and on your instructions.',
      'You decide why the data is collected and how long it is kept, publish your privacy policy and answer data requests.',
      'Do not ask applicants for sensitive data in the form, such as health, religion, criminal record, bank details or an identity document.',
      'Cloudflare provides hosting and private storage.'
    ],
    accept: 'Accept the processing terms for the company',
    accepted: 'The company accepted the current draft on',
    notAccepted: 'The public application form stays closed until then.',
    periods: 'Retention periods',
    periodsHint:
      'Leave empty until you decide. Nothing is deleted automatically: deletion needs your preview and confirmation.',
    months: 'After an unsuccessful application closes (months)',
    pool: 'Extra period for the talent pool (months)',
    poolHint: 'Empty: pool members are kept.',
    days: 'Time to answer data requests (days)',
    confirmPeriods: 'I confirm these retention periods',
    save: 'Save retention periods',
    saved: 'Periods saved',
    stale: 'Someone else changed the settings. Check the values, then save again.',
    failed: 'The action could not be completed',
    expired: 'Records past the period',
    preview: 'Preview what would be deleted',
    none: 'No records are past the period.',
    noPeriod: 'Set a retention period first.',
    more: 'There are more. Preview again after this batch.',
    closedOn: 'Closed on',
    irreversible: 'I checked the list and understand deletion cannot be undone',
    remove: 'Permanently delete those listed',
    requests: 'Data-subject requests',
    requestsHint:
      'Record an access or deletion request and verify who is asking before acting.',
    search: 'Search by name, email or phone',
    find: 'Search',
    nobody: 'No results.',
    received: 'Date the request arrived',
    access: 'Access and copy',
    deletion: 'Deletion',
    openAccess: 'Record access request',
    openDeletion: 'Record deletion request',
    due: 'Answer by',
    noRequests: 'No requests.',
    gone: 'Deleted person',
    open: 'Open',
    completed: 'Completed',
    declined: 'Closed without action',
    verified: 'I verified the identity of the requester',
    download: 'Download a copy of the data',
    delivered: 'Copy delivered, close the request',
    previewDeletion: 'Preview deletion',
    willRemove: 'Permanently removed:',
    kept: 'Kept: an audit entry with counts and ids only, no name or contact detail.',
    confirmDelete: 'Permanently delete the data',
    decline: 'Close without action',
    reasons: {
      unverified: 'Identity could not be verified',
      withdrawn: 'The requester withdrew it',
      hired: 'Hired: records are kept in the employee file'
    }
  }
}
