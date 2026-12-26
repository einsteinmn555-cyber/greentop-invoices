(() => {
  'use strict';

  const RATING_LABELS = Object.freeze(['ضعيف', 'مقبول', 'جيد', 'جيد جدًا', 'ممتاز']);
  const RATING_FIELDS = Object.freeze([
    'overall_rating',
    'punctuality_rating',
    'captain_rating',
    'car_rating',
    'booking_rating',
  ]);

  class CustomerReviewForm {
    constructor() {
      this.form = document.getElementById('review-form');
      this.panel = document.getElementById('review-panel');
      this.successPanel = document.getElementById('success-panel');
      this.blockedPanel = document.getElementById('review-access-blocked');
      this.reviewSummary = document.getElementById('review-summary');
      this.invoiceId = '';
      this.invoiceReviewMode = false;
      this.invoiceReviewDeviceHash = '';
      this.submitButton = document.getElementById('submit-review');
      this.formError = document.getElementById('form-error');
      this.ratings = Object.fromEntries(RATING_FIELDS.map((field) => [field, 0]));
      this.supabase = null;
      this.readyAt = Date.now();
      this.init();
    }

    init() {
      this.buildStars();
      this.bindEvents();

      try {
        const config = window.GREENTOP_CONFIG;
        if (!config?.SUPABASE_URL || !config?.SUPABASE_ANON_KEY || !window.supabase?.createClient) {
          throw new Error('missing_configuration');
        }
        this.supabase = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        this.initializeInvoiceReviewMode().catch((error) => {
          console.error('Invoice review status check failed:', error);
          this.showFormError('تعذّر التحقق من حالة التقييم الآن. حاول مرة أخرى بعد قليل.');
        });
      } catch (error) {
        console.error('Review form initialization failed:', error);
        this.showFormError('تعذّر تجهيز نموذج التقييم الآن. حاول مرة أخرى بعد قليل.');
        this.submitButton.disabled = true;
      } finally {
        this.hideSplash();
      }
    }

    async hashDeviceToken(token) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    }

    createDeviceToken() {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    }

    async initializeInvoiceReviewMode() {
      const params = new URLSearchParams(window.location.search);
      this.invoiceId = String(params.get('invoice') || '').trim();
      if (!this.invoiceId) return;

      this.invoiceReviewMode = true;
      this.submitButton.disabled = true;
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(this.invoiceId)) {
        this.panel?.classList.add('hidden');
        this.blockedPanel?.classList.remove('hidden');
        return;
      }

      const storageKey = 'gt-review-device-' + this.invoiceId;
      let deviceToken = localStorage.getItem(storageKey);
      if (!/^[a-f0-9]{64}$/.test(deviceToken || '')) {
        deviceToken = this.createDeviceToken();
        localStorage.setItem(storageKey, deviceToken);
      }
      this.invoiceReviewDeviceHash = await this.hashDeviceToken(deviceToken);

      const { data, error } = await this.supabase.rpc('get_invoice_review_status', {
        p_invoice_id: this.invoiceId,
        p_device_token_hash: this.invoiceReviewDeviceHash,
      });
      if (error) throw error;

      if (data?.status === 'same_device') {
        this.panel?.classList.add('hidden');
        this.blockedPanel?.classList.add('hidden');
        this.successPanel?.classList.remove('hidden');
        this.renderReviewSummary(data.review || {});
      } else if (data?.status === 'already_submitted') {
        this.panel?.classList.add('hidden');
        this.successPanel?.classList.add('hidden');
        this.blockedPanel?.classList.remove('hidden');
      } else if (data?.status === 'available') {
        this.blockedPanel?.classList.add('hidden');
        this.submitButton.disabled = false;
      } else {
        throw new Error('review_status_invalid');
      }
    }

    renderReviewSummary(review) {
      if (!this.reviewSummary) return;
      const labels = [
        ['overall_rating', 'التقييم العام'],
        ['punctuality_rating', 'الالتزام بالمواعيد'],
        ['captain_rating', 'تقييم الكابتن'],
        ['car_rating', 'تقييم السيارة'],
        ['booking_rating', 'تجربة الحجز'],
      ];
      this.reviewSummary.replaceChildren();
      const heading = document.createElement('strong');
      heading.textContent = 'تقييمك السابق محفوظ على هذا الجهاز';
      this.reviewSummary.appendChild(heading);
      labels.forEach(([key, label]) => {
        const line = document.createElement('span');
        line.textContent = label + ': ' + String(review[key] || 0) + ' / 5';
        this.reviewSummary.appendChild(line);
      });
      const yesNo = value => value === true ? 'نعم' : value === false ? 'لا' : '';
      const choice = value => ({ yes: 'نعم', maybe: 'ربما', no: 'لا' })[value] || value || '';
      const answers = [
        ['extra_charge', 'هل طُلبت رسوم إضافية؟', yesNo(review.extra_charge)],
        ['extra_charge_details', 'تفاصيل الرسوم الإضافية', review.extra_charge_details],
        ['off_platform_offer', 'هل عُرض حجز خارج الشركة؟', yesNo(review.off_platform_offer)],
        ['off_platform_details', 'تفاصيل العرض', review.off_platform_details],
        ['use_again', 'هل ستستخدم الخدمة مرة أخرى؟', choice(review.use_again)],
        ['recommend', 'هل توصي بالخدمة؟', choice(review.recommend)],
        ['discovery_source', 'كيف تعرفت علينا؟', review.discovery_source],
        ['notes', 'ملاحظاتك', review.notes],
      ];
      answers.forEach(([, label, value]) => {
        if (value === undefined || value === null || String(value).trim() === '') return;
        const line = document.createElement('span');
        line.textContent = label + ': ' + String(value);
        this.reviewSummary.appendChild(line);
      });
      this.reviewSummary.hidden = false;
    }

    hideSplash() {
      const splash = document.getElementById('review-splash');
      const elapsed = Date.now() - this.readyAt;
      const delay = Math.max(0, 1050 - elapsed);
      window.setTimeout(() => {
        splash?.classList.add('is-hidden');
        document.body.classList.remove('splash-visible');
      }, delay);
    }

    buildStars() {
      document.querySelectorAll('[data-rating]').forEach((card) => {
        const field = card.dataset.rating;
        const group = card.querySelector('.stars');
        if (!field || !group) return;

        for (let value = 1; value <= 5; value += 1) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'star-button';
          button.dataset.value = String(value);
          button.setAttribute('role', 'radio');
          button.setAttribute('aria-checked', 'false');
          button.setAttribute('aria-label', `${value} من 5 - ${RATING_LABELS[value - 1]}`);
          button.textContent = '★';
          button.addEventListener('click', () => this.setRating(field, value, card));
          group.appendChild(button);
        }
      });
    }

    setRating(field, value, card) {
      this.ratings[field] = value;
      card.querySelectorAll('.star-button').forEach((button) => {
        const active = Number(button.dataset.value) <= value;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-checked', String(Number(button.dataset.value) === value));
      });

      const caption = card.querySelector('.rating-caption');
      if (caption) {
        caption.textContent = `${value} من 5 — ${RATING_LABELS[value - 1]}`;
        caption.classList.add('is-selected');
      }
      this.clearFieldError(field);
    }

    bindEvents() {
      this.form?.addEventListener('submit', (event) => this.handleSubmit(event));
      document.getElementById('phone')?.addEventListener('input', () => this.clearFieldError('phone'));

      document.querySelectorAll('input[type="radio"]').forEach((input) => {
        input.addEventListener('change', () => {
          this.clearFieldError(input.name);
          if (input.name === 'extra_charge') {
            document.getElementById('extra-charge-details-wrap')?.classList.toggle('hidden', input.value !== 'true');
          }
          if (input.name === 'off_platform_offer') {
            document.getElementById('off-platform-details-wrap')?.classList.toggle('hidden', input.value !== 'true');
          }
        });
      });
    }

    normalizePhone(value) {
      const western = String(value || '')
        .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
        .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
      return western.replace(/\D/g, '');
    }

    selectedValue(name) {
      return this.form?.querySelector(`input[name="${name}"]:checked`)?.value || '';
    }

    validate() {
      this.clearAllErrors();
      const phone = this.normalizePhone(document.getElementById('phone')?.value);
      const errors = [];

      if (phone.length < 8 || phone.length > 15) {
        errors.push(['phone', 'أدخل رقم الهاتف المستخدم أثناء الحجز بصورة صحيحة.']);
      }

      RATING_FIELDS.forEach((field) => {
        if (!this.ratings[field]) errors.push([field, 'اختر عدد النجوم.']);
      });

      ['extra_charge', 'off_platform_offer', 'use_again', 'recommend'].forEach((field) => {
        if (!this.selectedValue(field)) errors.push([field, 'اختر إجابة.']);
      });

      errors.forEach(([field, message]) => this.setFieldError(field, message));
      if (errors.length) {
        const firstCard = document.querySelector(`[data-field-card="${errors[0][0]}"]`);
        firstCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return { valid: errors.length === 0, phone };
    }

    setFieldError(field, message) {
      const error = document.querySelector(`[data-error-for="${field}"]`);
      const card = document.querySelector(`[data-field-card="${field}"]`);
      if (error) error.textContent = message;
      card?.classList.add('has-error');
    }

    clearFieldError(field) {
      const error = document.querySelector(`[data-error-for="${field}"]`);
      const card = document.querySelector(`[data-field-card="${field}"]`);
      if (error) error.textContent = '';
      card?.classList.remove('has-error');
    }

    clearAllErrors() {
      document.querySelectorAll('.field-error').forEach((error) => { error.textContent = ''; });
      document.querySelectorAll('.question-card.has-error').forEach((card) => card.classList.remove('has-error'));
      this.formError?.classList.add('hidden');
    }

    async handleSubmit(event) {
      event.preventDefault();
      if (!this.supabase) return;

      const validation = this.validate();
      if (!validation.valid) return;

      const extraCharge = this.selectedValue('extra_charge') === 'true';
      const offPlatformOffer = this.selectedValue('off_platform_offer') === 'true';
      const payload = {
        p_phone: validation.phone,
        p_overall_rating: this.ratings.overall_rating,
        p_punctuality_rating: this.ratings.punctuality_rating,
        p_captain_rating: this.ratings.captain_rating,
        p_car_rating: this.ratings.car_rating,
        p_booking_rating: this.ratings.booking_rating,
        p_extra_charge: extraCharge,
        p_extra_charge_details: extraCharge ? document.getElementById('extra-charge-details')?.value.trim() || null : null,
        p_off_platform_offer: offPlatformOffer,
        p_off_platform_details: offPlatformOffer ? document.getElementById('off-platform-details')?.value.trim() || null : null,
        p_use_again: this.selectedValue('use_again'),
        p_recommend: this.selectedValue('recommend'),
        p_discovery_source: document.getElementById('discovery-source')?.value || null,
        p_notes: document.getElementById('notes')?.value.trim() || null,
      };

      this.setBusy(true);
      try {
        const rpcName = this.invoiceReviewMode ? 'submit_invoice_review' : 'submit_customer_review';
        const reviewPayload = this.invoiceReviewMode
          ? { ...payload, p_invoice_id: this.invoiceId, p_device_token_hash: this.invoiceReviewDeviceHash }
          : payload;
        const { error } = await this.supabase.rpc(rpcName, reviewPayload);
        if (error) {
          if (this.invoiceReviewMode && String(error.message || '').includes('review_already_submitted')) {
            await this.initializeInvoiceReviewMode();
            return;
          }
          throw error;
        }

        this.panel.classList.add('hidden');
        this.blockedPanel?.classList.add('hidden');
        this.successPanel.classList.remove('hidden');
        if (this.invoiceReviewMode) this.renderReviewSummary({
          overall_rating: this.ratings.overall_rating,
          punctuality_rating: this.ratings.punctuality_rating,
          captain_rating: this.ratings.captain_rating,
          car_rating: this.ratings.car_rating,
          booking_rating: this.ratings.booking_rating,
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (error) {
        console.error('Review submission failed:', error);
        this.showFormError('تعذّر إرسال التقييم. تأكد من الاتصال وحاول مرة أخرى.');
      } finally {
        this.setBusy(false);
      }
    }

    setBusy(busy) {
      this.submitButton.disabled = busy;
      this.submitButton.classList.toggle('is-busy', busy);
      const label = this.submitButton.querySelector('span');
      if (label) label.textContent = busy ? 'جارٍ إرسال التقييم' : 'إرسال التقييم';
    }

    showFormError(message) {
      if (!this.formError) return;
      this.formError.textContent = message;
      this.formError.classList.remove('hidden');
    }
  }

  new CustomerReviewForm();
})();
