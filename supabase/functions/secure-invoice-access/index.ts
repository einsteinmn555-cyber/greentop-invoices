import { createClient } from 'npm:@supabase/supabase-js@2.110.8';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Cache-Control': 'no-store, max-age=0',
  'Content-Type': 'application/json; charset=utf-8',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });

const encoder = new TextEncoder();

function randomHex(bytes = 32) {
  const value = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(value, b => b.toString(16).padStart(2, '0')).join('');
}

function randomDigits(length = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, b => String(b % 10)).join('');
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

async function codeHmac(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function validUuid(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validPhone(value: unknown): value is string {
  return typeof value === 'string' && /^965[0-9]{8}$/.test(value);
}

function safeText(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);

  const length = Number(request.headers.get('content-length') || 0);
  if (length > 8192) return reply({ error: 'request_too_large' }, 413);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return reply({ error: 'service_unavailable' }, 503);

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const bearer = request.headers.get('authorization') || '';
  const jwt = bearer.startsWith('Bearer ') ? bearer.slice(7) : '';
  let actor: { id: string; email?: string } | null = null;
  if (jwt) {
    const { data, error } = await db.auth.getUser(jwt);
    if (!error && data.user) actor = { id: data.user.id, email: data.user.email || '' };
  }
  const isOwner = actor?.email?.toLowerCase() === 'info@greentaxikw.com';

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return reply({ error: 'invalid_request' }, 400);
  }

  const action = safeText(body.action, 32);
  const userAgent = safeText(request.headers.get('user-agent'), 300);
  const deviceRaw = safeText(body.device_id, 160);
  const deviceHash = deviceRaw ? await sha256(deviceRaw) : null;

  try {
    // Read first to avoid locking the settings row on ordinary requests.
    const { data: retentionState, error: retentionReadError } = await db.from('invoice_security_settings')
      .select('last_cleanup_at').eq('id', 1).maybeSingle();
    if (retentionReadError) {
      console.warn('Security log cleanup settings are not available yet.');
    } else if (!retentionState?.last_cleanup_at ||
      Date.now() - new Date(retentionState.last_cleanup_at).getTime() >= 24 * 60 * 60 * 1000) {
      const { error: cleanupError } = await db.rpc('cleanup_expired_invoice_security');
      if (cleanupError) console.warn('Security log cleanup was skipped.');
    }

    if (action === 'get_retention') {
      if (!isOwner) return reply({ error: 'unauthorized' }, 401);
      const { data: settings, error } = await db.from('invoice_security_settings')
        .select('event_retention_days, last_cleanup_at, updated_at').eq('id', 1).maybeSingle();
      if (error || !settings) return reply({ error: 'retention_settings_unavailable' }, 503);
      return reply({ success: true, settings });
    }

    if (action === 'set_retention_days') {
      if (!isOwner || !actor) return reply({ error: 'unauthorized' }, 401);
      const days = Number(body.days);
      if (!Number.isInteger(days) || days < 30 || days > 365) {
        return reply({ error: 'retention_days_out_of_range' }, 400);
      }
      const { error } = await db.from('invoice_security_settings').update({
        event_retention_days: days,
        updated_by: actor.id,
        updated_at: new Date().toISOString(),
      }).eq('id', 1);
      if (error) return reply({ error: 'retention_update_failed' }, 503);
      return reply({ success: true, event_retention_days: days });
    }

    if (action === 'lookup_reference') {
      if (!isOwner) return reply({ error: 'unauthorized' }, 401);
      const reference = safeText(body.session_reference, 40);
      if (!/^GT-(?:PREVIEW-)?[A-F0-9]{6,16}$/.test(reference)) {
        return reply({ error: 'invalid_reference' }, 400);
      }
      const { data: session, error: sessionError } = await db.from('invoice_security_access_sessions')
        .select('id, invoice_id, role, preview_role, recipient_phone, session_reference, device_id_hash, user_agent, created_at, last_seen_at, expires_at, revoked_at, is_owner_preview')
        .eq('session_reference', reference).maybeSingle();
      if (sessionError) return reply({ error: 'lookup_failed' }, 503);
      const { data: events, error: eventsError } = await db.from('invoice_security_access_events')
        .select('event_type, role, actor_user_id, recipient_phone, device_id_hash, user_agent, detail, created_at')
        .eq('session_reference', reference).order('created_at', { ascending: true }).limit(100);
      if (eventsError) return reply({ error: 'lookup_failed' }, 503);
      return reply({ success: true, session: session || null, events: events || [] });
    }

    if (action === 'list_events') {
      if (!isOwner) return reply({ error: 'unauthorized' }, 401);
      const invoiceId = body.invoice_id;
      if (!validUuid(invoiceId)) return reply({ error: 'invalid_invoice' }, 400);
      const { data: events, error } = await db.from('invoice_security_access_events')
        .select('event_type, role, actor_user_id, recipient_phone, session_reference, device_id_hash, user_agent, detail, created_at')
        .eq('invoice_id', invoiceId).order('created_at', { ascending: false }).limit(100);
      if (error) return reply({ error: 'lookup_failed' }, 503);
      return reply({ success: true, events: events || [] });
    }

    if (action === 'assign_role') {
      if (!isOwner || !actor) return reply({ error: 'unauthorized' }, 401);
      const userId = body.user_id ? body.user_id : null;
      const role = body.role;
      const name = safeText(body.display_name, 120);
      const phone = body.phone;
      if ((userId !== null && !validUuid(userId)) || !['captain', 'employee'].includes(role) ||
          name.length < 1 || !validPhone(phone)) {
        return reply({ error: 'invalid_role_assignment' }, 400);
      }
      const { error } = await db.from('invoice_security_role_assignments').upsert({
        user_id: userId,
        role,
        display_name: name,
        phone,
        is_active: true,
        created_by: actor.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'role,phone' });
      if (error) {
        console.error('Role assignment failed:', error.code || 'database_error');
        return reply({ error: 'role_assignment_failed' }, 503);
      }
      return reply({ success: true });
    }

    if (action === 'deactivate_role') {
      if (!isOwner) return reply({ error: 'unauthorized' }, 401);
      const phone = body.phone;
      const role = body.role;
      if (!validPhone(phone) || !['captain', 'employee'].includes(role)) {
        return reply({ error: 'invalid_role_assignment' }, 400);
      }
      const { error: roleError } = await db.from('invoice_security_role_assignments')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('phone', phone).eq('role', role);
      if (roleError) return reply({ error: 'role_deactivation_failed' }, 503);
      const { data: sessions } = await db.from('invoice_security_access_sessions')
        .select('id, invoice_id, session_reference').eq('recipient_phone', phone)
        .eq('role', role).is('revoked_at', null);
      await db.from('invoice_security_access_sessions')
        .update({ revoked_at: new Date().toISOString() }).eq('recipient_phone', phone)
        .eq('role', role).is('revoked_at', null);
      if (sessions?.length) {
        await db.from('invoice_security_access_events').insert(sessions.map(session => ({
          invoice_id: session.invoice_id,
          session_id: session.id,
          role,
          recipient_phone: phone,
          event_type: 'session_revoked',
          session_reference: session.session_reference,
          detail: { reason: 'staff_role_deactivated' },
        })));
      }
      return reply({ success: true, revoked_sessions: sessions?.length || 0 });
    }

    if (action === 'issue_code') {
      if (!isOwner || !actor) return reply({ error: 'unauthorized' }, 401);
      const invoiceId = body.invoice_id;
      const phone = body.phone;
      const role = body.role;
      const reason = safeText(body.reason, 300);
      const codeMinutes = Number(body.code_minutes);
      const sessionMinutes = Number(body.session_minutes);
      if (!validUuid(invoiceId) || !validPhone(phone) ||
          !['customer', 'captain', 'employee'].includes(role) ||
          reason.length < 2 || !Number.isInteger(codeMinutes) || codeMinutes < 1 || codeMinutes > 1440 ||
          !Number.isInteger(sessionMinutes) || sessionMinutes < 1 || sessionMinutes > 1440) {
        return reply({ error: 'invalid_code_request' }, 400);
      }

      const { data: invoice, error: invoiceError } = await db.from('invoices')
        .select('id, security_mode, is_enabled')
        .eq('id', invoiceId).maybeSingle();
      if (invoiceError || !invoice || invoice.security_mode !== 'role_v1' || !invoice.is_enabled) {
        return reply({ error: 'invoice_not_available_for_new_security' }, 404);
      }

      if (role === 'captain' || role === 'employee') {
        const { data: assignment } = await db.from('invoice_security_role_assignments')
          .select('user_id').eq('phone', phone).eq('role', role).eq('is_active', true).maybeSingle();
        if (!assignment) return reply({ error: 'recipient_role_not_assigned' }, 403);
      }
      if (role === 'captain') {
        const { data: source } = await db.from('invoice_drafts').select('id')
          .eq('invoice_id', invoiceId).maybeSingle();
        if (!source) return reply({ error: 'captain_data_not_available' }, 409);
      }

      const { count: recentCodes } = await db.from('invoice_security_access_codes')
        .select('id', { count: 'exact', head: true })
        .eq('invoice_id', invoiceId).eq('recipient_phone', phone)
        .gte('created_at', new Date(Date.now() - 5 * 60_000).toISOString());
      if ((recentCodes || 0) >= 5) return reply({ error: 'code_rate_limited' }, 429);

      const { error: revokeError } = await db.from('invoice_security_access_codes')
        .update({ revoked_at: new Date().toISOString() })
        .eq('invoice_id', invoiceId).eq('recipient_phone', phone).eq('recipient_role', role)
        .is('consumed_at', null).is('revoked_at', null);
      if (revokeError) return reply({ error: 'code_issue_failed' }, 503);

      const code = randomDigits(8);
      const codeHash = await codeHmac(code, serviceKey);
      const now = Date.now();
      const expiresAt = new Date(now + codeMinutes * 60_000).toISOString();
      const { data: inserted, error: insertError } = await db.from('invoice_security_access_codes')
        .insert({
          invoice_id: invoiceId,
          recipient_phone: phone,
          recipient_role: role,
          code_hash: codeHash,
          reason,
          session_minutes: sessionMinutes,
          expires_at: expiresAt,
          issued_by: actor.id,
        }).select('id').single();
      if (insertError) return reply({ error: 'code_issue_failed' }, 503);

      await db.from('invoice_security_access_events').insert({
        invoice_id: invoiceId,
        role,
        actor_user_id: actor.id,
        recipient_phone: phone,
        event_type: 'code_issued',
        detail: { code_id: inserted.id, reason, code_expires_at: expiresAt, session_minutes: sessionMinutes },
      });
      return reply({ success: true, code, expires_at: expiresAt, session_minutes: sessionMinutes });
    }

    if (action === 'redeem_code') {
      const invoiceId = body.invoice_id;
      const phone = body.phone;
      const role = body.role;
      const code = safeText(body.code, 8);
      if (!validUuid(invoiceId) || !validPhone(phone) || !deviceRaw ||
          !['customer', 'captain', 'employee'].includes(role) || !/^\d{8}$/.test(code)) {
        return reply({ error: 'invalid_code' }, 400);
      }

      const { data: invoice } = await db.from('invoices')
        .select('id, security_mode, is_enabled')
        .eq('id', invoiceId).maybeSingle();
      if (!invoice || invoice.security_mode !== 'role_v1' || !invoice.is_enabled) {
        return reply({ error: 'invoice_not_available' }, 404);
      }

      if (role === 'captain' || role === 'employee') {
        const { data: assignment } = await db.from('invoice_security_role_assignments')
          .select('user_id').eq('phone', phone).eq('role', role).eq('is_active', true).maybeSingle();
        if (!assignment) return reply({ error: 'role_not_authorized' }, 403);
      }

      const codeHash = await codeHmac(code, serviceKey);
      const { data: consumed, error: consumeError } = await db
        .rpc('consume_invoice_access_code', {
          p_invoice_id: invoiceId,
          p_phone: phone,
          p_role: role,
          p_code_hash: codeHash,
        });
      if (consumeError) return reply({ error: 'verification_unavailable' }, 503);
      const result = Array.isArray(consumed) ? consumed[0] : consumed;
      if (result?.status !== 'success') {
        await db.from('invoice_security_access_events').insert({
          invoice_id: invoiceId,
          role,
          recipient_phone: phone,
          event_type: 'code_rejected',
          device_id_hash: deviceHash,
          user_agent: userAgent,
          detail: { reason: result?.status || 'not_found' },
        });
        return reply({ error: 'code_invalid_or_expired' }, 401);
      }

      await db.from('invoice_security_access_events').insert({
        invoice_id: invoiceId,
        role,
        recipient_phone: phone,
        event_type: 'code_redeemed',
        device_id_hash: deviceHash,
        user_agent: userAgent,
        detail: { code_id: result.code_id },
      });

      const sessionToken = randomHex(32);
      const sessionReference = 'GT-' + randomHex(8).toUpperCase();
      const tokenHash = await sha256(sessionToken);
      const expiresAt = new Date(Date.now() + Number(result.session_minutes) * 60_000).toISOString();
      const { data: session, error: sessionError } = await db.from('invoice_security_access_sessions')
        .insert({
          invoice_id: invoiceId,
          role,
          recipient_phone: phone,
          session_token_hash: tokenHash,
          session_reference: sessionReference,
          device_id_hash: deviceHash,
          user_agent: userAgent,
          expires_at: expiresAt,
        }).select('id').single();
      if (sessionError) return reply({ error: 'session_creation_failed' }, 503);

      await db.from('invoice_security_access_events').insert({
        invoice_id: invoiceId,
        session_id: session.id,
        role,
        recipient_phone: phone,
        event_type: 'session_created',
        session_reference: sessionReference,
        device_id_hash: deviceHash,
        user_agent: userAgent,
      });
      return reply({ success: true, session_token: sessionToken, session_reference: sessionReference, expires_at: expiresAt });
    }

    if (action === 'preview') {
      if (!isOwner || !actor) return reply({ error: 'unauthorized' }, 401);
      const invoiceId = body.invoice_id;
      const previewRole = body.preview_role;
      const sessionMinutes = Number(body.session_minutes);
      if (!validUuid(invoiceId) || !deviceRaw || !['customer', 'captain', 'employee'].includes(previewRole) ||
          !Number.isInteger(sessionMinutes) || sessionMinutes < 1 || sessionMinutes > 1440) {
        return reply({ error: 'invalid_preview_request' }, 400);
      }
      const { data: invoice } = await db.from('invoices').select('id, security_mode, is_enabled')
        .eq('id', invoiceId).maybeSingle();
      if (!invoice || invoice.security_mode !== 'role_v1' || !invoice.is_enabled) {
        return reply({ error: 'invoice_not_available' }, 404);
      }
      const sessionToken = randomHex(32);
      const sessionReference = 'GT-PREVIEW-' + randomHex(8).toUpperCase();
      const { data: session, error } = await db.from('invoice_security_access_sessions').insert({
        invoice_id: invoiceId,
        role: 'owner',
        preview_role: previewRole,
        recipient_user_id: actor.id,
        session_token_hash: await sha256(sessionToken),
        session_reference: sessionReference,
        device_id_hash: deviceHash,
        is_owner_preview: true,
        user_agent: userAgent,
        expires_at: new Date(Date.now() + sessionMinutes * 60_000).toISOString(),
      }).select('id, expires_at').single();
      if (error) return reply({ error: 'preview_creation_failed' }, 503);
      await db.from('invoice_security_access_events').insert({
        invoice_id: invoiceId,
        session_id: session.id,
        role: 'owner',
        actor_user_id: actor.id,
        event_type: 'owner_preview',
        session_reference: sessionReference,
        detail: { preview_role: previewRole },
      });
      return reply({ success: true, session_token: sessionToken, session_reference: sessionReference, preview_role: previewRole, expires_at: session.expires_at });
    }

    if (action === 'view') {
      const token = safeText(body.session_token, 128);
      if (!/^[a-f0-9]{64}$/.test(token)) return reply({ error: 'invalid_session' }, 401);
      const { data: session, error: sessionError } = await db.from('invoice_security_access_sessions')
        .select('id, invoice_id, role, preview_role, recipient_phone, is_owner_preview, session_reference, device_id_hash, expires_at, revoked_at')
        .eq('session_token_hash', await sha256(token)).maybeSingle();
      if (sessionError || !session || session.revoked_at) {
        return reply({ error: 'session_expired' }, 401);
      }
      if (new Date(session.expires_at).getTime() <= Date.now()) {
        await db.from('invoice_security_access_events').insert({
          invoice_id: session.invoice_id,
          session_id: session.id,
          role: session.role,
          recipient_phone: session.recipient_phone,
          event_type: 'session_expired',
          session_reference: session.session_reference,
          device_id_hash: session.device_id_hash,
          user_agent: userAgent,
        });
        return reply({ error: 'session_expired' }, 401);
      }
      if (!deviceHash || session.device_id_hash !== deviceHash) {
        return reply({ error: 'session_expired' }, 401);
      }
      const { data: invoice, error: invoiceError } = await db.from('invoices')
        .select('invoice_number, file_path, notes, is_enabled, security_mode')
        .eq('id', session.invoice_id).maybeSingle();
      if (invoiceError || !invoice || !invoice.is_enabled || invoice.security_mode !== 'role_v1') {
        return reply({ error: 'invoice_unavailable' }, 404);
      }
      const effectiveRole = session.is_owner_preview ? session.preview_role : session.role;
      if (effectiveRole === 'employee') {
        await db.from('invoice_security_access_sessions')
          .update({ last_seen_at: new Date().toISOString() }).eq('id', session.id);
        await db.from('invoice_security_access_events').insert({
          invoice_id: session.invoice_id,
          session_id: session.id,
          role: effectiveRole,
          recipient_phone: session.recipient_phone,
          event_type: 'invoice_viewed',
          session_reference: session.session_reference,
          device_id_hash: session.device_id_hash,
          user_agent: userAgent,
          detail: { owner_preview: session.is_owner_preview, restricted_employee_view: true },
        });
        return reply({
          success: true,
          role: effectiveRole,
          session_reference: session.session_reference,
          expires_in: 300,
        });
      }

      const { data: signed, error: signedError } = await db.storage.from('invoices')
        .createSignedUrl(invoice.file_path, 300);
      if (signedError || !signed?.signedUrl) return reply({ error: 'document_unavailable' }, 503);
      let captainData: Record<string, unknown> | null = null;
      if (effectiveRole === 'captain') {
        const { data: source, error: sourceError } = await db.from('invoice_drafts')
          .select('payload').eq('invoice_id', session.invoice_id).maybeSingle();
        if (sourceError || !source?.payload || typeof source.payload !== 'object') {
          return reply({ error: 'captain_data_not_available' }, 409);
        }
        const sourceData = source.payload as Record<string, unknown>;
        const captainFields = [
          'type', 'rentalKind', 'subscriptionKind', 'pickup', 'destination', 'stops', 'duration', 'quantity',
          'start', 'end', 'time', 'endTime', 'passengers', 'children', 'bags',
          'vehicle', 'coverage', 'days', 'pickupTime', 'destinationTime',
          'amount', 'paid', 'status', 'payment', 'notes',
        ];
        captainData = Object.fromEntries(
          captainFields
            .filter(key => sourceData[key] !== undefined && sourceData[key] !== null && sourceData[key] !== '')
            .map(key => [key, sourceData[key]]),
        );
      }

      await db.from('invoice_security_access_sessions')
        .update({ last_seen_at: new Date().toISOString() }).eq('id', session.id);
      await db.from('invoice_security_access_events').insert({
        invoice_id: session.invoice_id,
        session_id: session.id,
        role: effectiveRole,
        recipient_phone: session.recipient_phone,
        event_type: 'invoice_viewed',
        session_reference: session.session_reference,
        device_id_hash: session.device_id_hash,
        user_agent: userAgent,
        detail: { owner_preview: session.is_owner_preview, preview_role: session.preview_role || null },
      });
      const reviewUrl = new URL('/review', 'https://greentop-invoices.pages.dev');
      reviewUrl.searchParams.set('invoice', session.invoice_id);
      return reply({
        success: true,
        url: signed.signedUrl,
        ...(effectiveRole === 'customer' ? { invoice_number: invoice.invoice_number, review_url: reviewUrl.toString() } : {}),
        invoice_type: invoice.notes === 'قالب subscription' ? 'subscription'
          : invoice.notes === 'قالب trip' ? 'trip'
          : invoice.notes === 'قالب rental' ? 'rental' : null,
        role: effectiveRole,
        captain_data: captainData,
        session_reference: session.session_reference,
        expires_in: 300,
      });
    }

    if (action === 'close') {
      const token = safeText(body.session_token, 128);
      if (!/^[a-f0-9]{64}$/.test(token) || !deviceHash) return reply({ error: 'invalid_session' }, 401);
      const { data: session } = await db.from('invoice_security_access_sessions')
        .select('id, invoice_id, role, session_reference, device_id_hash').eq('session_token_hash', await sha256(token)).maybeSingle();
      if (!session || session.device_id_hash !== deviceHash) return reply({ success: true });
      await db.from('invoice_security_access_sessions')
        .update({ revoked_at: new Date().toISOString() }).eq('id', session.id).is('revoked_at', null);
      await db.from('invoice_security_access_events').insert({
        invoice_id: session.invoice_id,
        session_id: session.id,
        role: session.role,
        event_type: 'session_revoked',
        session_reference: session.session_reference,
      });
      return reply({ success: true });
    }

    return reply({ error: 'unknown_action' }, 400);
  } catch (error) {
    console.error('Secure invoice access failed:', error instanceof Error ? error.message : 'unknown_error');
    return reply({ error: 'service_unavailable' }, 503);
  }
});
