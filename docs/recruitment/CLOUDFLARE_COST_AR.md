# تقوية تكلفة Cloudflare: المراقبة (CF-2) وفهارس D1 (CF-8) ودورة حياة سير R2 (CF-7)

الفرع `codex/recruitment-cf-cost` من `codex/recruitment-workflow`. تاريخ التحليل 2026-12-15.

## CF-2: معدل أخذ العينات في المراقبة

### السبب

منذ 2026-12-01 تحسب Cloudflare المراقبة بالجيجابايت. تشمل خطة Paid استيعاب 50 GB وتخزين 10 GB-month، ثم $0.25 لكل GB مستوعَب و$0.10 لكل GB-month مخزّن. المصدر: <https://developers.cloudflare.com/observability/pricing/>. المجمّع مشترك بين Workers Logs وWorkers Traces وIssues وسجلات Containers وسجلات وصول R2 وسجلات AI Gateway. العمّال الثلاثة كانت تعمل بمعدل 1 مع حفظ التتبعات `persist: true`، فتملأ المجمّع من جهتين. الأحداث التي يسقطها أخذ العينات لا تُحسب ضمن الاستيعاب المدفوع.

### القيم المطبقة

| البيئة                                                   | `logs.headSamplingRate` | `traces.headSamplingRate` | `traces.persist` | `issues` | `invocationLogs` | `redactQueryString` |
| -------------------------------------------------------- | ----------------------- | ------------------------- | ---------------- | -------- | ---------------- | ------------------- |
| الإنتاج (`stage === 'prod'` وليس `dev`)                   | 0.1                     | 0.1                       | false            | مفعّل     | true             | true                |
| Staging والمعاينات `pr-<n>` ومراحل المطورين `dev_<user>` | 1                       | 1                         | true             | مفعّل     | true             | true                |
| التطوير المحلي (`alchemy dev`، أي مرحلة)                 | 1                       | 1                         | true             | مفعّل     | true             | true                |

- الدالة `workerObservability(stage, dev)` في `infra/bindings.ts`، ومختبرة في `infra/bindings.test.ts`.
- تميّز الدالة الإنتاج بالشرط نفسه الذي يستخدمه `alchemy.run.ts` للنطاقات: `!dev && stage === productionStage`. لم يُضف متغير بيئة جديد.
- تُطبَّق على العمّال الثلاثة (web وapi وbackground) داخل الـ Stack.
- لم تتغير الإعدادات التالية:
  - `smartPlacement` للعاملين api وbackground. يبقى web بلا placement ليظل قريبًا من المستخدم.
  - ربط RateLimit الأصلي في Cloudflare.
  - تكرار قراءة D1 (read replication) ما زال غير مفعّل.

### المقايضة: أخذ العينات يسقط سجلات الأخطاء أيضًا

- **Workers Logs:** القرار لكل طلب عند بدايته: "log a percentage of incoming requests". لا تذكر الوثائق أي استثناء للطلبات التي تفشل أو تسجل خطأ. صفحة الأخطاء تذكر صراحة: "Sampling and log retention can also explain a missing log". المصادر: <https://developers.cloudflare.com/workers/observability/logs/workers-logs/> و<https://developers.cloudflare.com/workers/observability/errors/>.
- **Traces:** أخذ العينات head-based أيضًا ولا استثناء للأخطاء. `persist: false` يعني أن التتبعات تُصدَّر إلى وجهة خارجية فقط ولا تُحفظ في لوحة Cloudflare. لا توجد حاليًا وجهة تصدير مضبوطة، فالتتبعات في الإنتاج تُجمع بنسبة 10% ثم لا تُحفظ في أي مكان. المصدر: <https://developers.cloudflare.com/workers/observability/traces/>.
- **النتيجة:** في الإنتاج سنرى سجلات نحو 10% فقط من الطلبات الفاشلة.
- **Issues:** تبقى مفعّلة بمعدل كامل. تسجل الاستثناءات غير الملتقطة وفشل الاستدعاء واستجابات 5xx و`console.error`. لكن صفحة Issues لا تقول هل تتأثر بـ `head_sampling_rate` للسجلات أم لا. **غير متحقق منه.**
- **قبل الاعتماد على Issues وحدها:** يجب التحقق على staging. اضبط المعدل مؤقتًا على 0.1، وأطلق 20 خطأ متعمدًا، وتأكد أن Issues تسجل الـ 20 كلها.
- **إذا أسقطت Issues أخطاء:** الحل خارج هذه المهمة، ويحتاج قرارًا بشريًا. الخياران المطروحان:
  - رفع معدل الإنتاج.
  - Tail Worker أو Logpush مفلتر على `outcome = exception`.

## CF-8: تضخيم الكتابة بسبب فهارس D1

### القاعدة

في Workers Paid تكلفة الكتابة في D1 هي $1.00 لكل مليون صف مكتوب، وتكلفة القراءة $0.001 لكل مليون صف مقروء. أي أن كتابة الصف أغلى بنحو 1000 مرة. كل فهرس يمس عمودًا تغيّره الكتابة يضيف صفًا مكتوبًا. لذلك:

- عملية INSERT أو DELETE تمس كل الفهارس.
- عملية UPDATE تمس فقط الفهارس التي تحتوي عمودًا تغيّره.

### المنهج

- الفهارس مأخوذة من `packages/db/migrations` ومطابقة مع `packages/db/src/schema.ts`.
- مسارات الاستعلام مأخوذة من كل `prepare(...)` في `apps/*/src` و`packages/*/src`. كل الاستعلامات على هذه الجداول SQL خام في `apps/web/src/lib/server/*.effects.ts`. لا يوجد استعلام Drizzle عليها، ولا يلمسها api ولا background.
- خطط التنفيذ تحقق منها `EXPLAIN QUERY PLAN` على SQLite في الذاكرة، بعد تطبيق ترحيلات التوظيف الثمانية كما هي، ودون إحصاءات `ANALYZE`.

### فهارس ضمنية

تنشئها SQLite تلقائيًا ولا يمكن حذفها دون إعادة بناء الجدول:

- `sqlite_autoindex_*_1` على `id`، لأن `TEXT PRIMARY KEY` ليس rowid. يوجد على الجداول الخمسة.
- `sqlite_autoindex_*_2` على `UNIQUE(workspace_id,id)`. يوجد على jobs وcandidates وapplications. هو الطرف الأب لكل المفاتيح الأجنبية المركبة، فهو **إلزامي**.

> ملاحظة انحراف: `schema.ts` يسمي هذه القيود `recruitment_*_workspace_id_id_uidx`، لكن الترحيلات أنشأتها قيودًا داخل الجدول، فاسمها الفعلي `sqlite_autoindex_*_2`. لا ضرر وظيفي، لكن `db:generate` قد يقترح فهرسًا مكررًا. لم يُعالج هنا.

ملفات الاستدعاء أدناه نسبية إلى `apps/web/src/lib/server/`.

### `recruitment_applications`: الجدول الأسخن

| الفهرس                                                  | الأعمدة                                                    | الاستعلامات التي تستخدمه                                                                                                                                                                                     | التصنيف                                                     |
| ------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `recruitment_applications_workspace_stage_idx`          | `(workspace_id, stage)`                                   | عمود اللوحة `recruitment-board.effects.ts:29`، وعدادات اللوحة الرئيسية `recruitment.effects.ts:185-187`، وتجميع المراحل `recruitment-job.effects.ts:36` (بالبادئة `workspace_id`)                          | **إبقاء**                                                   |
| `recruitment_applications_workspace_created_idx`        | `(workspace_id, created_at)`                              | قائمة الطلبات `ORDER BY a.created_at DESC` في `recruitment.effects.ts:166`، و`recruitment-team.effects.ts:87`، و`recruitment-job.effects.ts:44`، و`recruitment-profile.effects.ts:115`                     | **إبقاء**                                                   |
| `recruitment_applications_workspace_job_idx`            | `(workspace_id, job_id)`                                  | `recruitment-job.effects.ts:25,36`، و`recruitment.effects.ts:149`، و`recruitment-team.effects.ts:60,118`، وحذف الوظيفة المتتالي عبر FK. كلها يخدمها الفهرس الفريد أدناه لأن هذا الفهرس بادئته اليسرى بالضبط | **مرشح للحذف (مكرر مثبت)**. نُفذ في commit منفصل، انظر أدناه |
| `recruitment_applications_workspace_candidate_idx`      | `(workspace_id, candidate_id)`                            | ملف المرشح `recruitment-profile.effects.ts:114,126,135`، وحذف المرشح المتتالي عبر FK                                                                                                                       | **إبقاء**                                                   |
| `recruitment_applications_workspace_job_candidate_uidx` | `UNIQUE(workspace_id, job_id, candidate_id)`              | منع الطلب المكرر تحت التزامن، وفحص التكرار في `recruitment.effects.ts:375` و`public-application.effects.ts:200`                                                                                            | **إبقاء** (قيد)                                             |
| `recruitment_applications_workspace_submission_uidx`    | `UNIQUE(workspace_id, submission_key)` جزئي `IS NOT NULL` | منع تكرار إرسال النموذج العام `public-application.effects.ts:172,263`                                                                                                                                      | **إبقاء** (قيد)                                             |

#### مسارات الكتابة على `recruitment_applications`

| المسار                                                                                | الأعمدة المفهرسة التي يمسها          | الصفوف المكتوبة المتوقعة (الصف + الفهارس)         |
| ------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------- |
| **نقل المرحلة** `UPDATE ... SET stage=?,updated_at=?` في `recruitment.effects.ts:460` | `stage` فقط. `updated_at` غير مفهرس | 1 + **1** (`workspace_stage_idx`) = **2**         |
| إضافة يدوية `INSERT` في `recruitment.effects.ts:387,410` (`submission_key = NULL`)    | كل الأعمدة. الفهرس الجزئي لا يُكتب     | 1 + 7 = **8**. بعد حذف `workspace_job_idx`: **7** |
| تقديم عام `INSERT` في `public-application.effects.ts:230`                             | كل الأعمدة مع `submission_key`       | 1 + 8 = **9**. بعد الحذف: **8**                   |
| حذف متتالٍ (وظيفة أو مرشح أو workspace)                                                | كل الأعمدة                           | 8 أو 9 لكل طلب. نادر                              |

**الخلاصة المهمة:**

- افتراض أن "6 فهارس تضخّم كل نقل مرحلة" **غير صحيح**. نقل المرحلة يمس فهرسًا واحدًا فقط.
- يكتب نقل المرحلة في الدفعة نفسها صفًا في `recruitment_stage_history`، ومعه فهرسان: autoindex على `id` و`workspace_application_idx`. إجمالي نقل المرحلة نحو 5 صفوف.
- التضخيم الحقيقي في **إنشاء الطلب**، وحذف الفهرس المكرر يوفر صفًا واحدًا من كل 8–9.
- هذه أعداد تقديرية من بنية SQLite. التحقق الفعلي يكون من `meta.rows_written` في استجابة D1 على staging.

### `recruitment_candidates`

| الفهرس                                             | الأعمدة                                                      | الاستعلامات                                                                                                                                                                                                                                                  | التصنيف               |
| -------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `recruitment_candidates_workspace_email_uidx`      | `UNIQUE(workspace_id, email)` جزئي `email <> ''`            | منع تكرار المرشح تحت التزامن، وهو قيد تعتمد عليه `INSERT` في `recruitment.effects.ts:406` و`public-application.effects.ts:225`                                                                                                                             | **إبقاء** (قيد)       |
| `recruitment_candidates_workspace_phone_name_uidx` | `UNIQUE(workspace_id, phone, full_name)` جزئي `phone <> ''` | مثل السابق                                                                                                                                                                                                                                                 | **إبقاء** (قيد)       |
| `recruitment_candidates_workspace_created_idx`     | `(workspace_id, created_at)`                                | لا يوجد استعلام يرتب أو يفلتر المرشحين بـ `created_at`. يختاره المخطط حاليًا لبحث التكرار في `recruitment.effects.ts:368` و`public-application.effects.ts:188` كمسح بالبادئة `workspace_id` فقط، لكن `sqlite_autoindex_*_2 (workspace_id,id)` يؤدي الدور نفسه | **يحتاج قرارًا بشريًا** |

ملاحظة قراءة، وليست كتابة: بحث التكرار `(? <> '' AND email=?) OR (...)` لا يستطيع استخدام الفهرسين الجزئيين. السبب أن SQLite لا تستنتج `email <> ''` من معامل مربوط، فيمسح كل مرشحي الـ workspace. لم يُغير هنا لأن الملف ضمن `apps/web/src`.

### `hr_employees`

| الفهرس                          | الأعمدة                                 | الاستعلامات                                                                                         | التصنيف         |
| ------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------- |
| `hr_employees_application_uidx` | `UNIQUE(workspace_id, application_id)` | يمنع تعيين الطلب مرتين: `ON CONFLICT DO NOTHING` في `pending-hires.effects.ts:63`                 | **إبقاء** (قيد) |
| `hr_employees_candidate_uidx`   | `UNIQUE(workspace_id, candidate_id)`   | `recruitment-today-window.ts:29`، و`recruitment-profile.effects.ts:144`، ويمنع تعيين المرشح مرتين | **إبقاء** (قيد) |
| `hr_employees_start_idx`        | `(workspace_id, start_date, id)`       | قائمة الموظفين `ORDER BY start_date DESC,id DESC` في `pending-hires.effects.ts:27`                | **إبقاء**       |

مسار الكتابة المتكرر هو تحديث قائمة الاستقبال (`documents/access/orientation`) في `pending-hires.effects.ts:81`. لا يمس أي عمود مفهرس، فلا تضخيم.

### `recruitment_jobs`

| الفهرس                                   | الأعمدة                       | الاستعلامات                                                                                                                                                                             | التصنيف   |
| ---------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `recruitment_jobs_workspace_created_idx` | `(workspace_id, created_at)` | قائمة الوظائف `ORDER BY j.created_at DESC` في `recruitment.effects.ts:153`، وصفحة الوظائف العامة `public-careers.effects.ts:56`                                                       | **إبقاء** |
| `recruitment_jobs_workspace_status_idx`  | `(workspace_id, status)`     | `published_count` في `recruitment.effects.ts:183`، و`public-careers.effects.ts:46,56`، والاستعلام الفرعي `public_page` في `recruitment.effects.ts:145` و`recruitment-job.effects.ts:21` | **إبقاء** |

الكتابات هنا نادرة: تعديل الوظيفة لا يمس عمودًا مفهرسًا، وتغيير الحالة يمس `status_idx` فقط.

### `recruitment_hiring_activities`

| الفهرس                            | الأعمدة                                                       | الاستعلامات                                                                                                                                                                                                                                                                        | التصنيف         |
| --------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `recruitment_hiring_timeline_idx` | `(workspace_id, application_id, created_at)`                 | السجل الزمني `hiring.effects.ts:14`، ومتوسط التقييم في `recruitment-board.effects.ts:37,39`، وفحوص `EXISTS` في `recruitment-today-window.ts`، وانضمام `pending-hires.effects.ts:61`، والاستعلام الفرعي `max(rowid)` في `offer-links.effects.ts`، و`recruitment-team.effects.ts:58` | **إبقاء**       |
| `recruitment_hiring_handoff_uidx` | `UNIQUE(workspace_id, application_id)` جزئي `kind='handoff'` | هدف `ON CONFLICT` في `hiring.effects.ts:61`. SQLite تشترط فهرسًا فريدًا مطابقًا، فحذفه يكسر الاستعلام                                                                                                                                                                                 | **إبقاء** (قيد) |

الجدول append-only: لا توجد عملية `UPDATE`. كل نشاط يُدرج يكتب 1 + 2 صفوف، و1 + 3 للتسليم (`handoff`).

### الحصيلة: 16 فهرسًا صريحًا

| التصنيف                | العدد | الفهارس                                        |
| ---------------------- | ----- | ---------------------------------------------- |
| إبقاء                  | 14    | كل ما سبق عدا الاثنين التاليين                  |
| مرشح للحذف (مكرر مثبت) | 1     | `recruitment_applications_workspace_job_idx`   |
| يحتاج قرارًا بشريًا      | 1     | `recruitment_candidates_workspace_created_idx` |

### الفهرس المكرر المثبت: `recruitment_applications_workspace_job_idx`

- أعمدته `(workspace_id, job_id)` بادئة يسرى تامة للفهرس الفريد غير الجزئي `recruitment_applications_workspace_job_candidate_uidx (workspace_id, job_id, candidate_id)`.
- هذا يطابق قاعدة المستودع في `packages/db/AGENTS.md`: "reuse the leftmost prefix of an existing non-partial composite index".
- نتيجة `EXPLAIN QUERY PLAN` قبل الحذف وبعده:
  - عدّاد الطلبات لكل وظيفة وفحص FK عند حذف الوظيفة: كانا `COVERING INDEX ..._workspace_job_idx`، وصارا `COVERING INDEX ..._workspace_job_candidate_uidx (workspace_id=? AND job_id=?)`. ما زالا بحثًا مغطى، لا مسحًا.
  - انضمام صلاحيات الفريق كان يستخدم الفهرس الفريد أصلًا.
  - بقية الاستعلامات لم تتغير خطتها.
- الحذف في ترحيل مستقل وcommit منفصل يمكن التراجع عنه وحده. التراجع: `CREATE INDEX recruitment_applications_workspace_job_idx ON recruitment_applications(workspace_id,job_id);`.

## CF-7: قواعد دورة الحياة على حاوية السير الذاتية `private-recruitment-cvs`

### الدافع

- **الأول: الاحتفاظ.** السيرة الذاتية بيانات شخصية للمرشح. نظام حماية البيانات الشخصية السعودي (PDPL) لا يسمح بالاحتفاظ بها أطول مما يحتاجه الغرض.
- **الثاني: التكلفة.** تكلفة تخزين R2 تتراكم ولا تنخفض.

### الدعم في Alchemy المثبت

- الإصدار `@alchemy.run/cloudflare@2.0.0-beta.84` يدعم `lifecycleRules`. تحققت من النوع `BucketLifecycleRule` في `src/R2/Bucket.ts`: فيه `storageClassTransitions` مع `storageClass: "InfrequentAccess"`، وفيه `abortMultipartUploadsTransition`.
- **لا إعادة إنشاء للحاوية.** دالة `diff` تعيد `replace` فقط عند تغيّر الحساب أو الاسم أو `jurisdiction` أو `locationHint`. تغيّر `lifecycleRules` يعيد `update`، وينفّذه `putBucketLifecycle` في `reconcileLifecycleRules`. الشيفرة المنفّذة فعلًا في `lib/R2/Bucket.js` تطابق ذلك.
- الاسم و`forceDestroy: false` وشرط `RECRUITMENT_CV_ENABLED` لم تتغير.

### القواعد المضافة

| المعرّف                                     | الإجراء                               | الشرط       |
| ------------------------------------------ | ------------------------------------ | ----------- |
| `cv-infrequent-access-after-90-days`       | نقل إلى `InfrequentAccess`           | عمر 90 يومًا |
| `cv-abort-incomplete-uploads-after-7-days` | إلغاء الرفع متعدد الأجزاء غير المكتمل | عمر 7 أيام  |

- **لا توجد قاعدة حذف.**
- Alchemy يستبدل مجموعة القواعد كاملة عند النشر، فأي قاعدة تُضاف من لوحة Cloudflare ستُمحى.
- لـ Infrequent Access حد أدنى للتخزين 30 يومًا ورسوم استرجاع لكل GB. فتح سيرة قديمة بعد 90 يومًا يكلّف قليلًا، وهذا مقبول لأن القراءة نادرة بعد هذا العمر.

### مقترح مدة الاحتفاظ (توصية فقط، لم تُطبق)

- **المرشح غير المقبول** (`rejected` أو `withdrawn`): حذف السيرة بعد 12 شهرًا من إغلاق الطلب، أو فورًا عند طلب المرشح.
- **مجمّع المواهب:** يحتاج موافقة صريحة منفصلة ومدة معلنة، مثلًا 24 شهرًا.
- **المرشح المعيَّن:** تنتقل السيرة إلى ملف الموظف بمدة احتفاظ مستقلة في `hr_employees` قبل أي حذف.

### ما يعتمد عليه القرار

- رأي قانوني في PDPL ولوائحه التنفيذية. ويُراعى قانون حماية البيانات المصري 151/2020 لأن المنتج يخدم مصر والسعودية أيضًا.
- نص سياسة الخصوصية المعروض في نموذج التقديم.
- هل يوجد مجمّع مواهب.

### لماذا لا تكفي قاعدة عمر في R2

قاعدة R2 تقيس العمر من وقت الرفع، لا من حالة الطلب، فقاعدة حذف بالعمر وحدها ستحذف سير الموظفين المعيَّنين أيضًا. الحذف الدقيق يجب أن يكون في التطبيق، مثل `retentionCleanupCron` الموجود. وتبقى قاعدة R2 بعمر أطول شبكة أمان فقط.

### خطر قائم: كائنات يتيمة

حذف الطلب أو الـ workspace بالتتالي في D1 يحذف صف `recruitment_cvs`، لكنه لا يحذف الكائن من R2. `docs/recruitment/CV_STORAGE.md` يطلب حذف السيرة يدويًا قبل ذلك، فالكائنات اليتيمة ممكنة. قاعدة الحذف المستقبلية أو مهمة مطابقة دورية هي ما يغلق هذه الفجوة.

## ما لم يُتحقق منه

1. هل يؤثر `head_sampling_rate` على Issues؟ الوثائق صامتة، والاختبار المقترح مذكور في قسم CF-2.
2. أعداد `rows_written` الفعلية في D1 للإدراج ونقل المرحلة. الأعداد أعلاه تقدير من بنية SQLite، ويقيسها `meta.rows_written` على staging.
3. خطط الاستعلام مع بيانات إنتاج حقيقية و`ANALYZE`. التحقق تم على قاعدة فارغة.
4. `pnpm run check` كاملًا على Windows: بعض خطواته لا تعمل محليًا، والتفاصيل في وصف الـ PR. CI على Linux هو المرجع.
