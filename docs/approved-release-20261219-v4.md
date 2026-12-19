# GreenTop_Rotana approved baseline — 19 December 2026, revision 4

This is the owner's approved operating baseline. Preserve it unless the owner explicitly requests a change; take a versioned backup before the next change and run the full tests before deployment. The repository and production deployment history provide recoverable versions. Do not change existing customer invoice records, storage access, secure customer links, or the official business website during routine invoice-template maintenance.

- Three approved invoice families: trips, weekly/monthly transport subscriptions, hourly/daily chauffeured rental. Preserve their distinct green, blue and burgundy palettes, fixed company identity, seal, verification link, and subscription policy.
- All variable fields optional, except the generated unique invoice number. Date defaults to Kuwait today and may be cleared. Unselected fields do not print. Explicit zero remains a value. No assumed honorific or paid status. Data validation only rejects inconsistent/invalid entered values.
- Display the device-native HTML time input in all three invoice families and both subscription and rental modes, including when no rental subtype is selected. Subscription pickup and return have a companion text area for exception schedules; selecting a clock time changes only the initial time and preserves other entered lines. No timing field is mandatory.
- Keep calculated totals and explicit manual overrides. Hourly × hours, daily × days (inclusive dates only if count absent), weekly × weeks, monthly × months, trip × trips. No guessed prorating.
- Payment selection is optional and allows a custom method. Cash aliases from past drafts are accepted. For cash only and unpaid or partially paid only, render a prominent pale-gold, burgundy-text box immediately after the total panel. No box for paid, non-cash or unknown payment status. Exact approved text:

  عميلنا العزيز، أهلًا بك في جرين توب روتانا 💐

  نرجو التكرم بسداد قيمة الخدمة نقدًا فور ركوب السيارة. شكرًا لتعاونكم.

  For partial payment only, replace "بسداد قيمة" with "بسداد باقي قيمة". Do not add or rephrase the notice without approval.

- The printed notice must not obscure the footer, verification code, or subscription policy; output remains one A4 page. Existing issued PDFs are immutable historical records.
- The four-day health check is read-only. Verify the live database and an existing invoice if possible, report the actual outcome to the owner, never create fake activity/records or publish private customer information. Do not duplicate this scheduled task.
