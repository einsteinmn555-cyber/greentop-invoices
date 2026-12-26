(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const config = window.GREENTOP_CONFIG || {};
  const endpoint = config.SUPABASE_URL ? config.SUPABASE_URL + '/functions/v1/secure-invoice-access' : '';
  const params = new URLSearchParams(location.search);
  const invoiceId = (params.get('invoice') || '').trim();
  const previewToken = params.get('preview') === '1' ? (sessionStorage.getItem('gt-secure-preview') || '').trim() : '';
  const previewDevice = (params.get('device') || '').trim();
  const login = $('secure-login'), result = $('secure-result'), form = $('secure-form');
  const message = $('secure-message'), submit = $('secure-submit');
  let sessionToken = '', deviceId = '';
  let pdfTask = null, pdfDoc = null;

  function getDeviceId() {
    let value = sessionStorage.getItem('gt-secure-device');
    if (!value) {
      value = crypto.randomUUID();
      sessionStorage.setItem('gt-secure-device', value);
    }
    return value;
  }

  async function call(action, data = {}) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.SUPABASE_ANON_KEY || '',
      },
      body: JSON.stringify({ action, device_id: deviceId, ...data }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'تعذّر إتمام التحقق.');
    return payload;
  }

  function normalizePhone(value) {
    const digits = String(value || '').replace(/[٠-٩]/g, n => String('٠١٢٣٤٥٦٧٨٩'.indexOf(n))).replace(/[۰-۹]/g, n => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(n))).replace(/\D/g, '');
    if (/^[0-9]{8}$/.test(digits)) return '965' + digits;
    if (/^965[0-9]{8}$/.test(digits)) return digits;
    return '';
  }

  function showMessage(text, error = false) {
    message.textContent = text;
    message.classList.toggle('is-error', error);
  }

  function addRow(parent, label, value) {
    if (value === null || value === undefined || String(value).trim() === '') return;
    const row = document.createElement('div');
    row.className = 'secure-row';
    const a = document.createElement('span');
    const b = document.createElement('strong');
    a.textContent = label;
    b.textContent = String(value);
    row.append(a, b);
    parent.appendChild(row);
  }

  function addSection(parent, title) {
    const section = document.createElement('section');
    section.className = 'secure-section';
    const heading = document.createElement('h2');
    heading.textContent = title;
    section.appendChild(heading);
    parent.appendChild(section);
    return section;
  }

  async function showViewed(viewed) {
    login.hidden = true;
    result.hidden = false;
    if (viewed.role === 'captain') {
      showCaptain(viewed.captain_data, viewed.session_reference);
    } else if (viewed.role === 'employee') {
      $('secure-title').textContent = 'واجهة الموظف';
      $('secure-reference').textContent = viewed.session_reference || '';
      $('captain-content').hidden = false;
      $('customer-content').hidden = true;
      $('captain-content').textContent = 'تم التحقق من صلاحية الموظف. لا تتضمن هذه الواجهة روابط العميل أو بيانات الفاتورة أو نسخة الكابتن. يرجى الرجوع إلى إدارة التشغيل لتنفيذ الإجراء المطلوب.';
    } else {
      $('secure-title').textContent = 'فاتورتك';
      $('secure-reference').textContent = viewed.session_reference || '';
      $('customer-content').hidden = false;
      $('captain-content').hidden = true;
      $('secure-watermark').textContent = 'نسخة خاصة بالمستلم • ' + viewed.session_reference;
      const policyLink = document.querySelector('[data-customer-policy]');
      if (policyLink) policyLink.hidden = viewed.invoice_type === 'subscription';
      const reviewLink = document.querySelector('[data-customer-review]');
      if (reviewLink && viewed.review_url) reviewLink.href = viewed.review_url;
      await renderPdf(viewed.url, viewed.session_reference);
    }
  }

  function showCaptain(data, reference) {
    const root = $('captain-content');
    root.replaceChildren();
    root.hidden = false;
    $('customer-content').hidden = true;
    $('secure-title').textContent = 'نسخة الكابتن';
    $('secure-reference').textContent = reference || '';
    const d = data || {};
    const details = addSection(root, 'بيانات الرحلة');
    const serviceType = ({ trip: 'رحلة', subscription: 'اشتراك', rental: 'تأجير سيارة مع سائق' })[d.type] || '';
    const serviceMode = d.rentalKind === 'hourly' ? 'بالساعة' : d.rentalKind === 'daily' ? 'يومي' : d.subscriptionKind === 'weekly' ? 'أسبوعي' : d.subscriptionKind === 'monthly' ? 'شهري' : '';
    addRow(details, 'نوع الخدمة', [serviceType, serviceMode].filter(Boolean).join(' — '));
    addRow(details, 'من نقطة الانطلاق', d.pickup);
    addRow(details, 'إلى الوجهة', d.destination);
    addRow(details, 'المحطات بالترتيب', d.stops);
    addRow(details, 'تاريخ البداية', d.start);
    addRow(details, 'تاريخ النهاية', d.end);
    addRow(details, 'وقت الانطلاق', d.time);
    addRow(details, 'وقت الانتهاء', d.endTime);
    addRow(details, 'السيارة / نوع الخدمة', d.vehicle);
    addRow(details, 'عدد الركاب', d.passengers);
    addRow(details, 'عدد الأطفال', d.children);
    addRow(details, 'عدد الحقائب', d.bags);
    addRow(details, 'عدد الساعات', d.duration);
    addRow(details, 'عدد الأيام / الوحدات', d.quantity);
    addRow(details, 'تفاصيل الخدمة', d.coverage);
    addRow(details, 'أيام التوصيل', d.days);
    addRow(details, 'توقيت الانطلاق', d.pickupTime);
    addRow(details, 'توقيت الوجهة / العودة', d.destinationTime);
    addRow(details, 'ملاحظات', d.notes);

    const payment = addSection(root, 'المبلغ والتحصيل');
    addRow(payment, 'قيمة الفاتورة', d.amount === undefined ? '' : Number(d.amount).toFixed(3) + ' د.ك');
    addRow(payment, 'المدفوع', d.paid === undefined ? '' : Number(d.paid).toFixed(3) + ' د.ك');
    addRow(payment, 'طريقة الدفع', d.payment);
    const status = String(d.status || '');
    const amount = Number(d.amount);
    const paid = Number(d.paid || 0);
    if (status === 'paid' && (
      d.amount === undefined || d.amount === null || String(d.amount).trim() === '' ||
      d.paid === undefined || d.paid === null || String(d.paid).trim() === '' ||
      (Number.isFinite(amount) && Number.isFinite(paid) && paid >= amount)
    )) {
      const box = document.createElement('div');
      box.className = 'paid-alert';
      box.textContent = 'مدفوع بالكامل — ممنوع التحصيل / PAID IN FULL — DO NOT COLLECT';
      payment.appendChild(box);
    } else if (
      status === 'unpaid' && d.amount !== undefined && d.amount !== null && String(d.amount).trim() !== '' &&
      Number.isFinite(amount) && amount >= 0 && (d.paid === undefined || d.paid === null || String(d.paid).trim() === '' || (Number.isFinite(paid) && paid === 0))
    ) {
      const due = amount;
      const box = document.createElement('div');
      box.className = 'collect-alert';
      const label = document.createElement('span');
      label.textContent = status === 'partial' ? 'المبلغ المتبقي للتحصيل' : 'المبلغ الكامل الواجب تحصيله';
      const value = document.createElement('strong');
      value.textContent = due.toFixed(3) + ' د.ك';
      const instruction = document.createElement('span');
      instruction.textContent = 'يُمنع بدء الرحلة قبل تحصيل المبلغ المستحق بالكامل. Do not start the trip until the outstanding amount is collected in full.';
      box.append(label, value, instruction);
      payment.appendChild(box);
    } else if (
      status === 'partial' && d.amount !== undefined && d.amount !== null && String(d.amount).trim() !== '' &&
      d.paid !== undefined && d.paid !== null && String(d.paid).trim() !== '' &&
      Number.isFinite(amount) && amount >= 0 && Number.isFinite(paid) && paid >= 0 && paid <= amount
    ) {
      const due = amount - paid;
      const box = document.createElement('div');
      box.className = 'collect-alert';
      const label = document.createElement('span');
      label.textContent = 'المبلغ المتبقي للتحصيل';
      const value = document.createElement('strong');
      value.textContent = due.toFixed(3) + ' د.ك';
      const instruction = document.createElement('span');
      instruction.textContent = 'يُمنع بدء الرحلة قبل تحصيل المبلغ المستحق بالكامل. Do not start the trip until the outstanding amount is collected in full.';
      box.append(label, value, instruction);
      payment.appendChild(box);
    } else {
      const box = document.createElement('div');
      box.className = 'collect-alert';
      box.textContent = 'حالة السداد أو المبلغ غير مكتمل في بيانات الفاتورة. راجع إدارة التشغيل قبل بدء الرحلة.';
      payment.appendChild(box);
    }

    const instructions = addSection(root, 'تعليمات الكابتن');
    const items = [
      'تحصيل كامل المبلغ المستحق بعد ركوب العميل وقبل التحرك. / Collect all outstanding payment after boarding and before departure.',
      'مشاركة الموقع المباشر مع إدارة التشغيل من وقت التوجه للعميل حتى انتهاء الرحلة. / Share live location with Operations until the trip ends.',
      'اتباع المرور والتركيز على الطريق وعدم الانشغال بالهاتف. / Follow traffic rules and do not use the phone while driving.',
      'التأكد من السنتر لوك وإغلاق الأبواب وأحزمة الأمان وأقفال الأطفال قبل التحرك. / Check central locking, doors, seat belts and child locks.',
      'ممنوع تشغيل الموسيقى أو الراديو إلا بطلب العميل. القرآن بصوت هادئ فقط إذا رغب العميل، وإلا الصمت. / No music or radio unless requested.',
      'احترام خصوصية العميل وحسن المعاملة وتجنب الحديث غير الضروري. / Respect customer privacy and avoid unnecessary conversation.',
      'ضبط مرآة المنتصف بما يحفظ خصوصية الركاب دون التأثير على السلامة. / Adjust the rear-view mirror for privacy without compromising safety.',
      'السيارة نظيفة ومرتبة ومعطرة برائحة خفيفة وبها مناديل. / Keep the car clean, tidy and lightly scented, with tissues.',
      'مساعدة العميل في حمل الحقائب عند وجودها. / Assist with luggage when needed.',
      'المظهر نظيف ومهندم والحذاء مناسب؛ ممنوع الشباشب. / Maintain a neat appearance and suitable shoes; no slippers.',
      'التأكد من كفاية الوقود قبل التوجه، وعدم التزود بالوقود والعميل داخل السيارة إلا لضرورة طارئة. / Check fuel before pickup.',
      'أي تغيير للمسار أو خدمة إضافية يحتاج موافقة إدارة التشغيل أولًا. / Any route or service change requires Operations approval.',
      'الإبلاغ فورًا عن التأخير أو العطل أو الحوادث. / Report delays, breakdowns or accidents immediately.',
      'عدم الاحتفاظ ببيانات العميل أو مشاركتها أو استخدامها لحجوزات خارج الشركة. / Never retain or share customer data or solicit off-platform bookings.',
      'استخدم الهاتف بعد التوقف في مكان آمن فقط. / Use the phone only after stopping safely.'
    ];
    const list = document.createElement('ol');
    list.className = 'captain-instructions';
    for (const item of items) {
      const li = document.createElement('li');
      li.textContent = item;
      list.appendChild(li);
    }
    instructions.appendChild(list);

    const actions = document.createElement('div');
    actions.className = 'secure-section';
    const call = document.createElement('a');
    call.href = 'tel:+96567794281';
    call.textContent = 'اتصال بإدارة التشغيل';
    call.className = 'secure-action secure-call';
    const wa = document.createElement('a');
    wa.href = 'https://wa.me/96567794281';
    wa.target = '_blank';
    wa.rel = 'noopener noreferrer';
    wa.textContent = 'واتساب إدارة التشغيل';
    wa.className = 'secure-action secure-wa';
    actions.append(call, wa);
    root.appendChild(actions);
  }

  async function renderPdf(url, reference) {
    const assetBase = new URL('vendor/pdfjs/5.4.624/', location.origin + '/');
    const pdfjs = await import(new URL('pdf.min.mjs', assetBase).href);
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', assetBase).href;
    pdfTask = pdfjs.getDocument({
      url,
      cMapUrl: new URL('cmaps/', assetBase).href,
      cMapPacked: true,
      standardFontDataUrl: new URL('standard_fonts/', assetBase).href,
      wasmUrl: new URL('wasm/', assetBase).href,
      isEvalSupported: false,
      withCredentials: false,
    });
    pdfDoc = await pdfTask.promise;
    const root = $('secure-pdf');
    root.replaceChildren();
    for (let pageNo = 1; pageNo <= pdfDoc.numPages; pageNo++) {
      const page = await pdfDoc.getPage(pageNo);
      const base = page.getViewport({ scale: 1 });
      const width = Math.max(260, root.clientWidth - 24);
      const viewport = page.getViewport({ scale: width / base.width });
      const scale = Math.min(Math.max(devicePixelRatio || 1, 1), 2);
      const figure = document.createElement('figure');
      figure.className = 'secure-page';
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width * scale);
      canvas.height = Math.floor(viewport.height * scale);
      figure.appendChild(canvas);
      const mark = document.createElement('span');
      mark.textContent = 'نسخة خاصة بالمستلم • ' + reference;
      mark.className = 'page-watermark';
      figure.appendChild(mark);
      root.appendChild(figure);
      await page.render({
        canvasContext: canvas.getContext('2d', { alpha: false }),
        transform: scale === 1 ? null : [scale, 0, 0, scale, 0, 0],
        viewport,
        background: '#fff',
      }).promise;
      page.cleanup();
    }
  }

  async function closeSession() {
    if (!sessionToken || !endpoint) return;
    const token = sessionToken;
    sessionToken = '';
    try {
      await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: config.SUPABASE_ANON_KEY || '' },
        body: JSON.stringify({ action: 'close', session_token: token, device_id: deviceId }),
        keepalive: true,
        cache: 'no-store',
        credentials: 'omit',
      });
    } catch (_) {}
    sessionStorage.removeItem('gt-secure-session');
    sessionStorage.removeItem('gt-secure-preview');
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!invoiceId || !endpoint) return showMessage('رابط الفاتورة غير صحيح.', true);
    const phone = normalizePhone($('secure-phone').value);
    const code = $('secure-code').value.trim().replace(/[٠-٩]/g, n => String('٠١٢٣٤٥٦٧٨٩'.indexOf(n))).replace(/[۰-۹]/g, n => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(n)));
    const role = $('secure-role').value;
    if (!phone || !/^\d{8}$/.test(code)) return showMessage('راجع رقم الهاتف ورمز الدخول.', true);
    submit.disabled = true;
    submit.textContent = 'جارٍ التحقق…';
    showMessage('');
    try {
      const redeemed = await call('redeem_code', { invoice_id: invoiceId, phone, role, code });
      sessionToken = redeemed.session_token;
      sessionStorage.setItem('gt-secure-session', sessionToken);
      const viewed = await call('view', { session_token: sessionToken });
      await showViewed(viewed);
    } catch (error) {
      showMessage(error.message === 'code_invalid_or_expired'
        ? 'الرمز غير صحيح أو انتهت صلاحيته. تواصل مع الشركة لإصدار رمز جديد.'
        : error.message === 'captain_data_not_available'
          ? 'بيانات نسخة الكابتن غير مكتملة لهذه الفاتورة. تواصل مع إدارة التشغيل.'
          : 'تعذّر التحقق. راجع البيانات وحاول مرة أخرى.', true);
    } finally {
      submit.disabled = false;
      submit.textContent = 'تحقق واعرض';
    }
  });

  $('secure-close').addEventListener('click', async () => {
    await closeSession();
    if (pdfTask?.destroy) await pdfTask.destroy().catch(() => {});
    pdfTask = null;
    pdfDoc = null;
    result.hidden = true;
    login.hidden = false;
    $('secure-pdf').replaceChildren();
    $('captain-content').replaceChildren();
    $('captain-content').hidden = true;
    $('customer-content').hidden = true;
    showMessage('انتهت جلسة العرض. يلزم رمز جديد لإعادة الفتح.');
  });

  window.addEventListener('pagehide', () => {
    if (!sessionToken || !endpoint) return;
    const body = JSON.stringify({ action: 'close', session_token: sessionToken, device_id: deviceId });
    navigator.sendBeacon(endpoint, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
    sessionStorage.removeItem('gt-secure-session');
    sessionStorage.removeItem('gt-secure-preview');
  });

  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(previewDevice)) {
    sessionStorage.setItem('gt-secure-device', previewDevice);
  }
  deviceId = getDeviceId();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invoiceId)) {
    showMessage('رابط الفاتورة غير صحيح أو غير مكتمل.', true);
    submit.disabled = true;
  } else if (/^[a-f0-9]{64}$/.test(previewToken)) {
    sessionToken = previewToken;
    call('view', { session_token: previewToken })
      .then(showViewed)
      .catch(() => showMessage('تعذّر فتح معاينة المالك أو انتهت صلاحيتها.', true));
  }
})();
