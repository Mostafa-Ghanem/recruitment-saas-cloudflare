import { useId, useState } from 'react'
import {
  CheckCircle2Icon,
  CircleAlertIcon,
  CircleMinusIcon,
  type LucideIcon
} from 'lucide-react'
import { toast } from 'sonner'

import { Panel } from '@/components/page/panel'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useServerAction } from '@/hooks/use-server-action'
import { useClientValue } from '@/lib/client-only-value'
import { isPublicPrivacyUrl } from '@/lib/privacy-url'
import { saveRecruitmentApplicationSettingsServerFn } from '@/lib/server/recruitment'
import { type RecruitmentSettingsSegment } from '@/lib/server/settings-hub'

/**
 * The public intake tab of the settings hub (Phase 2D.7). The application form
 * opens only when five conditions hold, and the server checks every one of
 * them on each anonymous read: the platform switch, the Turnstile keys, a
 * public HTTPS privacy policy, the company's own opt-in and its acceptance of
 * the processing terms. The tab lists the
 * five with their state and who can change each, so a closed form never looks
 * like a bug.
 */

type ConditionState = 'met' | 'missing' | 'info'

const conditionIcon: Record<ConditionState, LucideIcon> = {
  met: CheckCircle2Icon,
  missing: CircleAlertIcon,
  info: CircleMinusIcon
}
const conditionTone: Record<ConditionState, string> = {
  met: 'text-status-ok',
  missing: 'text-status-warn',
  info: 'text-muted-foreground'
}

function conditionState(met: boolean): ConditionState {
  return met ? 'met' : 'missing'
}

const copy = {
  ar: {
    title: 'استقبال الطلبات العام',
    description:
      'نموذج التقديم في صفحة الوظائف العامة يُفتح فقط عند تحقق الشروط الخمسة. الخادم يتحقق منها في كل زيارة.',
    open: 'الاستقبال مفتوح: صفحة الوظائف تقبل الطلبات الآن.',
    closed: 'الاستقبال مغلق: صفحة الوظائف تعرض الوظائف المنشورة دون نموذج تقديم.',
    conditions: 'شروط فتح النموذج',
    serverTitle: 'تفعيل المنصة',
    serverMet: 'مفعّل على هذا الخادم.',
    serverMissing:
      'غير مفعّل. يفعّله مشغّل المنصة بالمتغير RECRUITMENT_PUBLIC_APPLY_ENABLED، ولا يمكن تغييره من هنا.',
    turnstileTitle: 'حماية Turnstile',
    turnstileMet: 'المفتاحان مضبوطان، فيُطلب التحقق من كل متقدم.',
    turnstileMissing:
      'مفتاحا Turnstile غير مضبوطين على الخادم. بدونهما يبقى النموذج مغلقًا لحمايته من الطلبات الآلية.',
    privacyTitle: 'رابط سياسة الخصوصية',
    privacyMet: 'محفوظ ويظهر للمتقدم قبل الإرسال.',
    privacyMissing: 'لم يُحفظ رابط HTTPS عام بعد. أضفه في النموذج أدناه.',
    consentTitle: 'موافقة الشركة',
    consentMet: 'وافقت الشركة على استقبال الطلبات.',
    consentMissing: 'لم تفعّل الشركة استقبال الطلبات. فعّله أدناه بعد إضافة الرابط.',
    termsTitle: 'شروط معالجة البيانات',
    termsMet: 'وافقت الشركة على المسودة الحالية.',
    termsMissing: 'لم يوافق مسؤول على شروط المعالجة بعد. راجعها أسفل هذه الصفحة.',
    cvTitle: 'رفع السيرة الذاتية',
    cvMet: 'متاح: تُفحص الملفات قبل حفظها.',
    cvMissing: 'غير متاح على هذا الخادم. النموذج يعمل بدونه.',
    candidateConsent:
      'يوافق كل متقدم على سياسة الخصوصية قبل الإرسال، ولا يُقبل طلب بدون هذه الموافقة.',
    met: 'متحقق',
    missing: 'غير متحقق',
    optional: 'اختياري',
    formTitle: 'إعدادات الاستقبال',
    urlLabel: 'رابط سياسة الخصوصية (HTTPS)',
    urlHint: 'رابط عام يبدأ بـ https:// على موقع شركتك.',
    urlInvalid: 'أدخل رابط HTTPS عامًا صالحًا، بلا اسم مستخدم أو علامة #.',
    accept: 'استقبال الطلبات من صفحة الوظائف العامة',
    acceptHint: 'يتطلب رابط سياسة خصوصية صالحًا.',
    save: 'حفظ إعدادات الاستقبال',
    saved: 'حُفظت إعدادات الاستقبال',
    failed: 'تعذر حفظ إعدادات الاستقبال',
    careers: 'فتح صفحة الوظائف العامة'
  },
  en: {
    title: 'Public applications',
    description:
      'The application form on the public careers page opens only when all five conditions hold. The server checks them on every visit.',
    open: 'Applications are open: the careers page accepts applications now.',
    closed:
      'Applications are closed: the careers page lists published jobs without an application form.',
    conditions: 'Conditions for the form',
    serverTitle: 'Platform switch',
    serverMet: 'Enabled on this server.',
    serverMissing:
      'Not enabled. The platform operator turns it on with RECRUITMENT_PUBLIC_APPLY_ENABLED; it cannot be changed here.',
    turnstileTitle: 'Turnstile protection',
    turnstileMet: 'Both keys are configured, so every applicant is verified.',
    turnstileMissing:
      'The Turnstile keys are not configured on the server. Without them the form stays closed to keep automated submissions out.',
    privacyTitle: 'Privacy policy link',
    privacyMet: 'Saved, and shown to applicants before they submit.',
    privacyMissing: 'No public HTTPS link is saved yet. Add it in the form below.',
    consentTitle: 'Company opt-in',
    consentMet: 'The company has opted in to receiving applications.',
    consentMissing:
      'The company has not opted in. Turn on applications below once the link is saved.',
    termsTitle: 'Data processing terms',
    termsMet: 'The company accepted the current draft.',
    termsMissing:
      'No administrator has accepted the processing terms yet. Review them further down.',
    cvTitle: 'CV uploads',
    cvMet: 'Available: files are scanned before they are stored.',
    cvMissing: 'Not available on this server. The form works without it.',
    candidateConsent:
      'Every applicant agrees to the privacy policy before submitting; no application is accepted without that consent.',
    met: 'Met',
    missing: 'Not met',
    optional: 'Optional',
    formTitle: 'Intake settings',
    urlLabel: 'Privacy policy URL (HTTPS)',
    urlHint: 'A public link starting with https:// on your company website.',
    urlInvalid: 'Enter a valid public HTTPS link, without a user name or #.',
    accept: 'Accept applications from the public careers page',
    acceptHint: 'Needs a valid privacy policy link.',
    save: 'Save intake settings',
    saved: 'Intake settings saved',
    failed: 'Could not save the intake settings',
    careers: 'Open the public careers page'
  }
}

function ConditionRow({
  state,
  title,
  detail,
  label
}: {
  readonly state: ConditionState
  readonly title: string
  readonly detail: string
  readonly label: string
}) {
  const Icon = conditionIcon[state]
  const tone = conditionTone[state]
  return (
    <li className="flex min-w-0 items-start gap-3 py-3" data-condition-state={state}>
      <Icon aria-hidden="true" className={`mt-0.5 size-5 shrink-0 ${tone}`} />
      <div className="grid min-w-0 gap-0.5">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
          <span>{title}</span>
          <span className={`text-xs font-normal ${tone}`}>{label}</span>
        </p>
        <p className="text-sm text-muted-foreground wrap-anywhere">{detail}</p>
      </div>
    </li>
  )
}

export function SettingsRecruitment({
  workspaceSlug,
  segment,
  ar
}: {
  readonly workspaceSlug: string
  readonly segment: RecruitmentSettingsSegment
  readonly ar: boolean
}) {
  const t = ar ? copy.ar : copy.en
  const urlId = useId()
  const hintId = useId()
  const errorId = useId()
  const acceptHintId = useId()
  // Drafts start from the saved values; the hub remounts this tab after a
  // save refreshes the payload, so the drafts never outlive the data.
  // oxlint-disable-next-line react-doctor/no-derived-useState -- an editable draft seeded once from the saved settings
  const [url, setUrl] = useState(segment.privacyPolicyUrl)
  // oxlint-disable-next-line react-doctor/no-derived-useState -- an editable draft seeded once from the saved settings
  const [accept, setAccept] = useState(segment.acceptApplications)
  const [touched, setTouched] = useState(false)
  // A click before hydration would be lost silently, so the form stays
  // disabled until React owns it.
  const hydrated = useClientValue(() => true, false)
  const save = useServerAction(
    (input: {
      readonly privacyPolicyUrl: string
      readonly acceptApplications: boolean
    }) =>
      saveRecruitmentApplicationSettingsServerFn({ data: { workspaceSlug, ...input } }),
    {
      failureMessage: t.failed,
      identityKey: workspaceSlug,
      onSuccess: () => {
        toast.success(t.saved)
      }
    }
  )
  const { conditions } = segment
  const savedPrivacy = isPublicPrivacyUrl(segment.privacyPolicyUrl)
  const open =
    conditions.serverEnabled &&
    conditions.turnstileConfigured &&
    savedPrivacy &&
    conditions.termsAccepted &&
    segment.acceptApplications
  const trimmed = url.trim()
  // An empty link is valid only while applications stay off; the server
  // applies the same rule.
  const urlValid = trimmed === '' ? !accept : isPublicPrivacyUrl(trimmed)
  const showUrlError = touched && !urlValid
  const unchanged =
    trimmed === segment.privacyPolicyUrl && accept === segment.acceptApplications

  return (
    <div className="grid min-w-0 gap-6">
      <Panel title={t.title} description={t.description}>
        <output
          data-intake-state={open ? 'open' : 'closed'}
          className={`rounded-md border px-3 py-2 text-sm font-medium ${
            open
              ? 'border-status-ok bg-status-ok-soft text-status-ok'
              : 'border-status-warn bg-status-warn-soft text-status-warn'
          }`}
        >
          {open ? t.open : t.closed}
        </output>
        <div className="grid min-w-0 gap-1">
          <h3 className="text-sm font-semibold">{t.conditions}</h3>
          <ul className="divide-y divide-border" aria-label={t.conditions}>
            <ConditionRow
              state={conditionState(conditions.serverEnabled)}
              title={t.serverTitle}
              detail={conditions.serverEnabled ? t.serverMet : t.serverMissing}
              label={conditions.serverEnabled ? t.met : t.missing}
            />
            <ConditionRow
              state={conditionState(conditions.turnstileConfigured)}
              title={t.turnstileTitle}
              detail={
                conditions.turnstileConfigured ? t.turnstileMet : t.turnstileMissing
              }
              label={conditions.turnstileConfigured ? t.met : t.missing}
            />
            <ConditionRow
              state={conditionState(savedPrivacy)}
              title={t.privacyTitle}
              detail={savedPrivacy ? t.privacyMet : t.privacyMissing}
              label={savedPrivacy ? t.met : t.missing}
            />
            <ConditionRow
              state={conditionState(segment.acceptApplications)}
              title={t.consentTitle}
              detail={segment.acceptApplications ? t.consentMet : t.consentMissing}
              label={segment.acceptApplications ? t.met : t.missing}
            />
            <ConditionRow
              state={conditionState(conditions.termsAccepted)}
              title={t.termsTitle}
              detail={conditions.termsAccepted ? t.termsMet : t.termsMissing}
              label={conditions.termsAccepted ? t.met : t.missing}
            />
            <ConditionRow
              state={conditions.cvUploadsConfigured ? 'met' : 'info'}
              title={t.cvTitle}
              detail={conditions.cvUploadsConfigured ? t.cvMet : t.cvMissing}
              label={t.optional}
            />
          </ul>
          <p className="text-xs text-muted-foreground">{t.candidateConsent}</p>
        </div>
        {open ? (
          <a
            href={`/careers/${encodeURIComponent(workspaceSlug)}`}
            target="_blank"
            rel="noreferrer"
            className="w-fit text-sm font-medium text-primary-ink underline underline-offset-4"
          >
            {t.careers}
          </a>
        ) : null}
      </Panel>
      <Panel title={t.formTitle}>
        <form
          className="grid max-w-xl gap-4"
          noValidate
          data-hydrated={hydrated ? 'true' : undefined}
          onSubmit={(event) => {
            event.preventDefault()
            setTouched(true)
            if (!urlValid) {
              document.getElementById(urlId)?.focus()
              return
            }
            save.run({ privacyPolicyUrl: trimmed, acceptApplications: accept })
          }}
        >
          <fieldset disabled={!hydrated} className="contents">
            <div className="grid gap-1.5">
              <Label htmlFor={urlId}>{t.urlLabel}</Label>
              <Input
                id={urlId}
                name="privacy-policy-url"
                type="url"
                dir="ltr"
                inputMode="url"
                autoComplete="url"
                maxLength={1000}
                placeholder="https://company.example/privacy"
                value={url}
                aria-invalid={showUrlError}
                aria-describedby={showUrlError ? `${hintId} ${errorId}` : hintId}
                onChange={(event) => setUrl(event.target.value)}
                onBlur={() => setTouched(true)}
              />
              <p id={hintId} className="text-xs text-muted-foreground">
                {t.urlHint}
              </p>
              {/* The line is always there: inserting it on blur would push the
                  checkbox below away from a pointer already on its way. */}
              <p id={errorId} className="min-h-4 text-xs text-destructive">
                {showUrlError ? t.urlInvalid : null}
              </p>
            </div>
            <div className="grid gap-1">
              <Label className="flex items-start gap-3">
                <Checkbox
                  name="accept-applications"
                  className="mt-0.5"
                  checked={accept}
                  disabled={!hydrated}
                  aria-describedby={acceptHintId}
                  onCheckedChange={(checked) => setAccept(checked)}
                />
                <span>{t.accept}</span>
              </Label>
              <p id={acceptHintId} className="ps-7 text-xs text-muted-foreground">
                {t.acceptHint}
              </p>
            </div>
            {save.error === null ? null : (
              <p role="alert" className="text-sm text-destructive">
                {save.error}
              </p>
            )}
            <Button
              type="submit"
              className="w-fit"
              disabled={save.pending || unchanged}
            >
              {t.save}
            </Button>
          </fieldset>
        </form>
      </Panel>
    </div>
  )
}
