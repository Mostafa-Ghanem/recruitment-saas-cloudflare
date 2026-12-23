/**
 * Hiring workflow templates. Every step belongs to one of the eight stages,
 * which stay the same in every template. A job saves its own copy of the
 * steps, so editing this file never changes a workflow already in use.
 */
export const workflowKeys = ['quick', 'standard', 'high_volume', 'specialist'] as const
export type WorkflowKey = (typeof workflowKeys)[number]

export type WorkflowStep = { key: string; stage: string; ar: string; en: string }

type StepText = readonly [key: string, ar: string, en: string]
type Template = {
  ar: { name: string; use: string }
  en: { name: string; use: string }
  steps: ReadonlyArray<readonly [stage: string, ...steps: Array<StepText>]>
}

const closeOut: Template['steps'] = [
  ['rejected', ['inform', 'أبلغ المرشح بالقرار', 'Tell the candidate the decision']],
  ['withdrawn', ['keep', 'اسأل إن كان مهتمًا بفرص لاحقة', 'Ask about future openings']]
]

export const workflowTemplates: Record<WorkflowKey, Template> = {
  quick: {
    ar: { name: 'سريع', use: 'مقابلة واحدة وقرار في اليوم نفسه.' },
    en: { name: 'Quick', use: 'One interview and a same-day decision.' },
    steps: [
      ['new', ['call', 'اتصل بالمرشح', 'Call the candidate']],
      ['screening', ['basics', 'تأكد من الشروط الأساسية', 'Check the basic criteria']],
      ['shortlisted', ['slot', 'اتفق على موعد المقابلة', 'Agree an interview time']],
      ['interview', ['meet', 'أجرِ مقابلة واحدة وقرر', 'Hold one interview and decide']],
      ['offer', ['terms', 'أكد الراتب والموعد', 'Confirm pay and start date']],
      ['hired', ['papers', 'اجمع أوراق المباشرة', 'Collect joining documents']],
      ...closeOut
    ]
  },
  standard: {
    ar: { name: 'قياسي', use: 'مكالمة فرز ثم مقابلة مع المدير المباشر.' },
    en: { name: 'Standard', use: 'A screening call, then a hiring manager interview.' },
    steps: [
      ['new', ['cv', 'راجع السيرة الذاتية', 'Review the CV']],
      [
        'screening',
        ['call', 'مكالمة فرز', 'Screening call'],
        ['salary', 'تحقق من الراتب المتوقع والتفرغ', 'Check expected pay and notice']
      ],
      [
        'shortlisted',
        ['share', 'اعرض المرشح على المدير', 'Share with the hiring manager']
      ],
      [
        'interview',
        ['manager', 'مقابلة المدير المباشر', 'Hiring manager interview'],
        ['feedback', 'اجمع التقييمات', 'Collect the feedback']
      ],
      [
        'offer',
        ['approve', 'اعتمد شروط العرض', 'Approve the offer terms'],
        ['send', 'أرسل العرض وتابع الرد', 'Share the offer and follow up']
      ],
      ['hired', ['papers', 'اجمع أوراق المباشرة', 'Collect joining documents']],
      ...closeOut
    ]
  },
  high_volume: {
    ar: { name: 'جماعي', use: 'أعداد كبيرة بفرز سريع ويوم مقابلات جماعي.' },
    en: { name: 'High volume', use: 'Many hires with fast checks and a group day.' },
    steps: [
      [
        'new',
        ['duplicate', 'استبعد الطلبات المكررة', 'Remove duplicate applications'],
        ['conditions', 'تحقق من الموقع والوردية', 'Check location and shift fit']
      ],
      ['screening', ['call', 'مكالمة قصيرة بنص موحد', 'Short scripted call']],
      ['shortlisted', ['invite', 'ادعُه ليوم المقابلات', 'Invite to the group day']],
      [
        'interview',
        ['attend', 'سجل الحضور', 'Record attendance'],
        ['group', 'مقابلة جماعية أو اختبار قصير', 'Group interview or short test']
      ],
      ['offer', ['batch', 'أكد الفرع والوردية', 'Confirm branch and shift']],
      [
        'hired',
        ['papers', 'اجمع أوراق المباشرة', 'Collect joining documents'],
        ['first_day', 'أكد حضور أول يوم', 'Confirm first-day attendance']
      ],
      ...closeOut
    ]
  },
  specialist: {
    ar: { name: 'تخصصي', use: 'أدوار نادرة باختبار فني ومقابلات متعددة.' },
    en: {
      name: 'Specialist',
      use: 'Scarce skills with a task and several interviews.'
    },
    steps: [
      [
        'new',
        ['cv', 'راجع السيرة وأعمال سابقة', 'Review the CV and past work'],
        ['licence', 'تحقق من الشهادات المهنية', 'Check professional licences']
      ],
      ['screening', ['call', 'مكالمة فرز متخصصة', 'In-depth screening call']],
      ['shortlisted', ['task', 'أرسل اختبارًا فنيًا', 'Send a technical task']],
      [
        'interview',
        ['technical', 'مقابلة فنية', 'Technical interview'],
        ['manager', 'مقابلة المدير المباشر', 'Hiring manager interview'],
        ['feedback', 'اجمع التقييمات', 'Collect the feedback']
      ],
      [
        'offer',
        ['references', 'راجع المراجع المهنية', 'Check references'],
        ['negotiate', 'ناقش الشروط واعتمدها', 'Discuss and approve the terms']
      ],
      ['hired', ['papers', 'اجمع أوراق المباشرة', 'Collect joining documents']],
      ...closeOut
    ]
  }
}

/** The steps a job saves when it takes a template. */
export function workflowSteps(template: WorkflowKey): Array<WorkflowStep> {
  return workflowTemplates[template].steps.flatMap(([stage, ...steps]) =>
    steps.map(([key, ar, en]) => ({ key: `${stage}.${key}`, stage, ar, en }))
  )
}
