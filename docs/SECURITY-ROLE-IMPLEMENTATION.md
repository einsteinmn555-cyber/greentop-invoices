# Green Top security and role-based portal implementation

Status: implementation branch only; production remains unchanged.
Branch: security-role-portal-20261227
Repository: einsteinmn555-cyber/greentop-invoices
Supabase project: mhyzbobdojfqyjbvgxow

## Non-negotiable preservation rules
- Preserve all issued invoices, secure links, invoice numbers, private storage objects, review records, existing customer evaluation URL, current invoice templates, and the approved Kuwait skyline artwork.
- Do not rewrite historical PDFs or regenerate them as part of access-control work.
- Do not deploy schema or Edge Function changes to production until the new flow is verified against a staging/test copy and the current 31 issued invoices are confirmed unaffected.
- The owner account (info@greentaxikw.com) has full visibility and role-preview rights. Owner preview events must be explicitly tagged and excluded from recipient-view counts and single-use recipient quotas.
- Customer evaluation remains outside the document restrictions. Preserve existing repeat access on the same browser/device. Do not introduce OTP or CAPTCHA to the evaluation route.
- Employee and captain portal views must not render customer-only links, policy, official website, safety warning, registration/licence details, invoice number outside the document, or customer announcements. Owner can preview every role.

## Recipient roles and access
- Customer: moderate access; customer-facing links remain available; OTP/access code required according to the configured policy; session expiry and re-entry require a fresh code after expiry.
- Captain: strict access; no customer-only links or notices; only trip-operational data is shown. The captain copy includes pickup/from, destination/to, route/stops, date/time, passenger/luggage counts, vehicle/service details and notes when those fields exist in the source data. Never fabricate missing details.
- Employee: operational view only, with no customer-facing links and no captain-only privileged actions.
- Owner: all roles and features visible through an authenticated preview selector. Owner preview is logged separately and does not consume recipient access.

## Captain trip copy
- Display trip amount, payment method, paid amount, and outstanding amount.
- Outstanding amount is mandatory to collect: for partial payment, collect the entire remaining balance; for cash/unpaid trips, collect the full trip amount. Collection must be confirmed before departure. Do not allow a deferred-payment state.
- Use a prominent red warning and large amount for mandatory collection. For fully paid trips show a green PAID IN FULL / DO NOT COLLECT state.
- Keep the payment seal only; omit the rectangular company stamp and company footer from the captain copy.
- Provide concise bilingual Arabic/English operating instructions: collect due amount after boarding before departure; share live location with Operations from heading to pickup through trip completion; follow traffic law and focus on driving; check central locking, doors, seatbelts and child locks; no music/radio unless requested (Quran at very low volume only if welcomed, otherwise silence); respect privacy and avoid unnecessary conversation; maintain safe rear visibility; clean, tidy, lightly scented vehicle with tissues; clean presentable clothing and proper shoes (no slippers); sufficient fuel before pickup and no refuelling with passengers except safety emergency; assist with luggage; refer route/service changes to Operations for approval; do not retain/share/use customer data or solicit direct bookings; report delays, breakdowns, incidents and trip completion.
- Captain-only fixed contact controls: blue direct-call button to +96567794281 and green WhatsApp button to https://wa.me/96567794281. WhatsApp may prefill trip reference and captain identity only when those are available and approved. External navigation must not destroy the active viewing session.
- Driver acknowledgement is versioned and recorded once per captain per instruction revision, not on every trip.

## Watermark and audit
- Create a unique visible trace ID for each recipient viewing session, placed at a fixed unobtrusive position in the rendered invoice view (not on the historical stored PDF). It must be readable on zoom and repeated in a second fixed location where practical.
- The trace ID resolves in the owner security console to the invoice, recipient role and identity, issuance time, session and access-event history. Do not expose OTPs, passwords, raw secure tokens, or full private links in logs.
- Preserve every view event (do not overwrite earlier timestamps). Record separate counts by browser/device session; use privacy-minimizing device identifiers and short retention.
- Log denied attempts and administrative re-open/code issuance events. Keep retention configurable and bounded.
- Invisible watermarking is experimental only and must not be presented as guaranteed recovery after screenshot compression, cropping or editing.
- Screenshot prevention is not guaranteed in ordinary web browsers. Disable ordinary download/print controls and discourage capture, but clearly treat OS screenshots, external cameras and copying as possible.

## Access codes and re-opening
- First access code must be delivered to the recipient through an explicitly supported channel. The initial implementation can support administrator-generated one-time codes displayed once to the authorized operator for manual delivery; automated SMS/WhatsApp requires configured provider credentials and sender approval.
- Store only a cryptographic hash of each code. Enforce one use, expiry, attempt limits, rate limits, invoice/session binding and invalidation on reissue.
- Admin re-open workflow records recipient phone and role, reason, issuing admin and timestamp. Never log the code itself.
- Do not claim OTP is sent automatically unless a provider integration is configured and verified.

## Owner console
- Add search by visible trace ID. Results show recipient identity/role, invoice number, event timestamps, device/browser summary and per-device counts.
- Add role preview selector (customer/captain/employee) for owner only. Owner preview must be marked as preview and excluded from recipient counts.
- Add controls to issue/reissue one-time access codes and set expiry/retention policy.
- Security notifications: WhatsApp Business integration is conditional on an approved WhatsApp Business API sender and credentials; email requires configured SMTP. ChatGPT notification cannot be treated as a guaranteed production alert channel.

## Required technical safeguards
- All authorization decisions occur server-side; never trust role values supplied by the browser.
- Use private Storage and short-lived signed URLs only after server validation. Avoid exposing service-role keys.
- RLS on every exposed table. Never authorize from user-editable metadata. Use restrictive policies and minimize public RPC/SECURITY DEFINER exposure.
- Validate invoice token, recipient code, session state, expiry, role, and invoice enablement on every protected request.
- Do not rely on JavaScript-only screenshot, download, print, or browser/device fingerprint blocking as strong security.
- Use short request timeouts and fail closed for protected document access, but keep unrelated customer review flow working.

## Implementation blockers to resolve without guessing
- Existing production has 31 invoices and an active get-invoice-url Edge Function (version 9) that currently accepts either the 64-character token or the 16-character short code and returns a 10-minute signed PDF URL. Changing it in place without backward-compatible verification could break all issued links.
- Existing public invoice table has 31 rows; invoice_accesses currently has 0 rows. Existing invoice_drafts has 9 rows. Do not assume all historical invoices have structured route/payment source data available for a captain-specific PDF.
- No captain/employee directory or verified role-to-phone mapping has yet been identified in the current database.
- No configured WhatsApp Business/SMS sender or SMTP credentials have yet been verified. Therefore automated OTP delivery and security notifications must remain disabled until credentials and sender identity are configured.
- Production currently has multiple active invoice transfer functions. Identify which are used by current issued links before altering or disabling any function.
- Existing security advisors report callable SECURITY DEFINER functions (admin check and public review submit) and disabled leaked-password protection. Review each finding; preserve intentional public review submission while hardening its abuse controls.

## Delivery and acceptance criteria
1. Complete schema and RLS changes on a staging copy; test owner, customer, captain, employee, anonymous and expired-session paths.
2. Verify existing invoice URLs still work until explicitly expired/revoked; verify review links remain unchanged.
3. Verify captain copy does not show customer-only controls and cannot fetch data outside its assigned invoice.
4. Verify mandatory collection math for fully paid, partial and cash/unpaid states.
5. Verify each view is appended to the audit log; prior events remain; owner preview does not affect recipient counters.
6. Verify re-open code is single-use, hashed at rest, rate-limited, expires, and is never logged.
7. Verify call/WhatsApp controls open the correct company number and do not invalidate a session.
8. Run npm ci, npm test, npm run build, database security advisors, and functional tests before proposing production deployment.
9. Deploy in a controlled window with rollback plan. Never delete old invoice assets, token records, or migrations as a shortcut.


---

## تنفيذ برمجي أولي على فرع منفصل

تاريخ التحديث: 27 ديسمبر 2026

### ما أضيف إلى الشفرة
- ترحيل تأسيسي يضيف `security_mode` إلى الفواتير: السجلات الموجودة تأخذ `legacy`، والإدخالات الجديدة فقط تأخذ `role_v1` بواسطة مشغل قاعدة البيانات. لا يحدّث الترحيل أرقام الفواتير أو الرموز أو مسارات الملفات أو ملفات PDF الموجودة.
- جداول منفصلة للأدوار ورموز الدخول والجلسات وسجل الأحداث. تفعيل RLS وسحب صلاحيات `anon` و`authenticated` ومنح الوصول المباشر إلى `service_role` فقط.
- رمز دخول من 8 أرقام لمرة واحدة، يُحفظ بصيغة HMAC باستخدام مفتاح الخادم، مع محاولات محدودة وإبطال الرمز السابق، واستهلاك ذري يمنع استخدام الرمز على جهازين في الوقت نفسه.
- ربط الجلسة بمعرّف جهاز عشوائي مستعار، وتخزين بصمته فقط، وتسجيل رقم مرجعي مستقل لكل جلسة.
- وظيفة خادم مستقلة لإصدار الرموز والتحقق منها وإنشاء الجلسات وعرض الفاتورة وإغلاق الجلسة ومعاينة المالك والبحث في السجلات.
- صفحة دخول جديدة للمستلم وصفحة إدارة للمالك لإصدار الرموز وتسجيل الكباتن والموظفين وتحديد مدة الرمز والجلسة والبحث بالرقم المرجعي.
- صفحة العميل تعرض PDF عبر لوحة رسم مع علامة مرئية لكل صفحة. صفحة الكابتن تعرض بيانات المصدر المحفوظة وتعليمات الرحلة والمستحقات المحسوبة من الإجمالي والمدفوع. الموظف لا يحصل على رابط PDF.
- ربط الفاتورة الجديدة بمسودة بياناتها المنظمة حتى تُعرض بيانات الرحلة للكابتن. لا تُخترع بيانات إذا لم يوجد مصدر منظم.
- تحديث مسار الرابط القديم لرفض فواتير `role_v1` فقط، مع الإبقاء على التحقق القديم للرموز الطويلة والمختصرة للفواتير `legacy`.

### ملفات الترحيل
- `202612270001_invoice_role_security_foundation.sql`
- `202612270002_link_invoice_source_payload.sql`
- `202612270003_preserve_chat_invoice_source.sql`
- `202612270004_security_log_retention.sql`
- `202612270005_device_bound_customer_reviews.sql`

### حدود لا تزال قائمة قبل النشر
- لم تُطبّق ملفات الترحيل على قاعدة الإنتاج، ولم تُنشر وظيفة الخادم الجديدة أو صفحات الموقع. الفرع وطلب الدمج ليسا نشرًا حيًا.
- إصدار الرمز حاليًا يدوي من لوحة المالك، ثم يرسله الموظف/المالك عبر القناة الرسمية. لا يوجد إرسال تلقائي قبل إعداد مزود رسائل معتمد.
- صفحة الكابتن لا تُفعّل إذا لم توجد بيانات مصدر منظمة مرتبطة بالفاتورة.
- رابط التقييم وملفاته لم تُعدّل، لتجنب تغيير تجربة التقييم الحالية.
- العلامة المائية والعارض يقللان سهولة النسخ، لكنهما لا يمنعان تصوير الشاشة أو التصوير بكاميرا خارجية منعًا مطلقًا.
- يلزم إكمال اختبار سيناريوهات الدخول الفعلية، ومراجعة مدة الاحتفاظ بالسجلات وآلية تنظيفها، ومراجعة المستشار الأمني قبل النشر.


### توافق إصدار الفواتير عبر المحادثة
- أضيف ترحيل ثالث يجعل إجراء إصدار الفاتورة عبر المحادثة يحفظ `invoice_id` داخل مسودة البيانات المنظمة عند الإصدار، من دون تغيير الفواتير السابقة.
- الرابط المختصر القديم الذي قد يصدره مسار المحادثة للفواتير الجديدة لا يفتح ملف PDF مباشرة؛ صفحة العميل تحوّله إلى صفحة التحقق الجديدة. روابط الفواتير القديمة تظل على مسار العرض السابق.


### الاحتفاظ بسجلات التأمين
- أضيف إعداد افتراضي للاحتفاظ بسجلات الأحداث لمدة 180 يومًا، ويمكن للمالك ضبطه بين 30 و365 يومًا من لوحة التأمين.
- وظيفة التنظيف تعمل بحد أقصى مرة كل 24 ساعة عند ورود طلب إلى واجهة التأمين، وتحذف الأحداث الأقدم من المدة المختارة، ورموز الدخول المنتهية والجلسات المنتهية بعد 7 أيام.
- التنظيف محمي بقفل على سجل الإعداد حتى لا تعمل عمليات حذف متزامنة.


### استثناء رابط التقييم
- الفواتير الجديدة تستخدم رابط تقييم مرتبطًا بمعرّف الفاتورة، دون رمز دخول أو اختبار آلي.
- يحفظ المتصفح رمزًا عشوائيًا محليًا، وتُحفظ بصمته فقط في قاعدة البيانات.
- عند العودة من نفس المتصفح تظهر بيانات التقييم السابق للقراءة. وعند فتح الرابط من متصفح/جهاز آخر تظهر رسالة التواصل مع خدمة العملاء.
- مسار `/review` القديم دون معرّف فاتورة يظل كما هو للفواتير القديمة.
