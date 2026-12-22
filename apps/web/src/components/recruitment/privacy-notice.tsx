import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

const words = {
  ar: {
    title: 'إشعار الخصوصية',
    draft: 'مسودة بانتظار المراجعة القانونية',
    use: (company: string) =>
      `يستخدم ${company} بياناتك (الاسم ووسيلة التواصل والسيرة إن أرفقتها ومصدر الرابط) لتقييم طلبك والتواصل معك بشأنه. عبر منصة HireFlow.`,
    details: 'التفاصيل',
    points: [
      'نسجل أثناء التوظيف مرحلة الطلب والمقابلات والتقييمات والملاحظات ونتائج التواصل والعروض.',
      'يطلع عليها مسؤولو التوظيف والإدارة، ومدير الوظيفة والمحاورون بقدر دورهم.',
      'نستخدم عنوان الإنترنت لحماية النموذج، ويصل إلى خدمة التحقق من Cloudflare.',
      'لا تكتب ولا ترفق بيانات حساسة، مثل الصحة أو الديانة أو السجل الجنائي أو البيانات البنكية أو صورة الهوية.',
      'يمكنك طلب الاطلاع على بياناتك أو نسخة منها أو حذفها عبر جهة التواصل في سياسة الشركة.'
    ],
    kept: (months: number) =>
      `مدة حفظ الطلب غير المقبول التي حددتها الشركة: ${months} شهرًا من إغلاقه.`,
    agree: 'قرأت إشعار الخصوصية وأوافق على استخدام بياناتي لهذا الطلب',
    policy: 'سياسة خصوصية الشركة'
  },
  en: {
    title: 'Privacy notice',
    draft: 'Draft awaiting legal review',
    use: (company: string) =>
      `${company} uses your details (name, contact, CV if attached, and where the link came from) to assess your application and contact you about it, using HireFlow.`,
    details: 'Details',
    points: [
      'While hiring we record the application stage, interviews, evaluations, notes, contact outcomes and offers.',
      'Recruiters and administrators see them; the job manager and interviewers as far as their role needs.',
      'Your IP address is used to protect the form and reaches Cloudflare’s security check.',
      'Do not enter or attach sensitive data, such as health, religion, criminal record, bank details or an identity document.',
      'You can ask to see, receive a copy of or delete your data through the contact in the company’s policy.'
    ],
    kept: (months: number) =>
      `The company keeps an unsuccessful application for ${months} months after it closes.`,
    agree: 'I read the privacy notice and agree to this use of my data',
    policy: 'Company privacy policy'
  }
}

export function PrivacyConsent({
  ar,
  company,
  policyUrl,
  retentionMonths,
  checked,
  onChange
}: {
  ar: boolean
  company: string
  policyUrl: string
  retentionMonths: number | null
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const t = ar ? words.ar : words.en
  return (
    <section
      aria-label={t.title}
      className="grid min-w-0 gap-2 rounded-xl border border-border p-3 text-xs text-muted-foreground"
    >
      <p className="font-semibold text-foreground">
        {t.title} · <span className="font-normal text-status-warn">{t.draft}</span>
      </p>
      <p className="wrap-anywhere">{t.use(company)}</p>
      <details>
        <summary className="min-h-11 cursor-pointer content-center font-medium text-foreground">
          {t.details}
        </summary>
        <ul className="list-disc space-y-1 ps-4">
          {t.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
          {retentionMonths === null ? null : <li>{t.kept(retentionMonths)}</li>}
        </ul>
      </details>
      <a
        href={policyUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="w-fit font-semibold text-primary-ink underline"
      >
        {t.policy}
      </a>
      <Label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
        <Checkbox name="consent" checked={checked} onCheckedChange={onChange} />
        <span>{t.agree}</span>
      </Label>
    </section>
  )
}
