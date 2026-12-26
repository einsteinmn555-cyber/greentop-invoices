import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('future invoices use role security while historical invoices remain legacy', async () => {
  const sql = await read('supabase/migrations/202612270001_invoice_role_security_foundation.sql');
  assert.match(sql, /add column if not exists security_mode text not null default 'legacy'/i);
  assert.match(sql, /before insert on public\.invoices/i);
  assert.match(sql, /new\.security_mode := 'role_v1'/i);
  assert.doesNotMatch(sql, /update\s+public\.invoices\s+set\s+security_mode/i);
});

test('security records are private and store only hashes', async () => {
  const sql = await read('supabase/migrations/202612270001_invoice_role_security_foundation.sql');
  for (const table of ['invoice_security_role_assignments','invoice_security_access_codes','invoice_security_access_sessions','invoice_security_access_events']) {
    assert.match(sql, new RegExp('alter table public\\.' + table + ' enable row level security', 'i'));
    assert.match(sql, new RegExp('public\\.' + table, 'i'));
  }
  assert.match(sql, /revoke all on public\.invoice_security_role_assignments[\s\S]*from public, anon, authenticated/i);

  assert.match(sql, /code_hash text not null/i);
  assert.match(sql, /session_token_hash text not null/i);
  assert.match(sql, /for update/i);
  assert.match(sql, /grant execute on function public\.consume_invoice_access_code[\s\S]*to service_role/i);
});

test('new invoice QR codes retain the compact short-link route and are verified server-side', async () => {
  const admin = await read('js/admin-dashboard.js');
  const generator = await read('js/invoice-generator.js');
  assert.match(admin, /security_mode === 'role_v1'[\s\S]*new URL\(\`\/i\/\$\{shortCode\}\`, origin\)/);
  assert.match(generator, /security_mode:'role_v1',short_code:code/);
});

test('chat-issued future invoices retain their source payload link', async () => {
  const sql = await read('supabase/migrations/202612270003_preserve_chat_invoice_source.sql');
  assert.match(sql, /returning id into new_invoice_id/i);
  assert.match(sql, /set issued_at = now\(\), invoice_id = new_invoice_id/i);
  assert.match(sql, /'invoice_id', new_invoice_id/i);
});

test('old short links route new invoices to code verification without exposing a PDF URL', async () => {
  const edge = await read('supabase/functions/get-invoice-url/index.ts');
  const portal = await read('js/customer-portal.js');
  assert.match(edge, /secure_url/);
  assert.match(edge, /secure\.html/);
  assert.match(portal, /data\?\.secure_url/);
  assert.match(portal, /window\.location\.replace/);
});

test('new portal never uses the legacy invoice token endpoint', async () => {
  const js = await read('js/secure-portal.js');
  assert.match(js, /secure-invoice-access/);
  assert.match(js, /redeem_code/);
  assert.match(js, /session_token/);
  assert.match(js, /device_id/);
  assert.match(js, /session_reference/);
  assert.doesNotMatch(js, /get-invoice-url/);
});

test('new invoice reviews stay open on the same browser and block a second device without OTP', async () => {
  const sql = await read('supabase/migrations/202612270005_device_bound_customer_reviews.sql');
  const js = await read('js/review.js');
  const portal = await read('js/secure-portal.js');
  assert.match(sql, /customer_reviews_invoice_id_unique/);
  assert.match(sql, /get_invoice_review_status/);
  assert.match(sql, /submit_invoice_review/);
  assert.match(js, /localStorage/);
  assert.match(js, /same_device/);
  assert.match(js, /already_submitted/);
  assert.match(js, /submit_invoice_review/);
  assert.match(portal, /viewed\.review_url/);
  assert.doesNotMatch(js, /captcha|otp/i);
});

test('security audit retention is configurable and cleaned at most daily', async () => {
  const sql = await read('supabase/migrations/202612270004_security_log_retention.sql');
  const api = await read('supabase/functions/secure-invoice-access/index.ts');
  assert.match(sql, /event_retention_days smallint not null default 180 check \(event_retention_days between 30 and 365\)/i);
  assert.match(sql, /now\(\) - interval '24 hours'/i);
  assert.match(sql, /cleanup_expired_invoice_security/);
  assert.match(api, /set_retention_days/);
  assert.match(api, /cleanup_expired_invoice_security/);
});

test('one-time codes use a server-keyed HMAC rather than a guessable plain hash', async () => {
  const api = await read('supabase/functions/secure-invoice-access/index.ts');
  assert.match(api, /async function codeHmac/);
  assert.equal((api.match(/codeHmac\(code, serviceKey\)/g) || []).length, 2);
  assert.doesNotMatch(api, /sha256\(code\)/);
});

test('new security pages avoid inline styles blocked by the deployed content policy', async () => {
  for (const path of ['secure.html','security-admin.html','js/secure-portal.js','js/security-admin.js']) {
    const source = await read(path);
    assert.doesNotMatch(source, /<style|\sstyle\s*=|\.style\./i, path);
  }
});

test('legacy endpoint preserves old links and rejects role_v1 invoices only', async () => {
  const ts = await read('supabase/functions/get-invoice-url/index.ts');
  assert.match(ts, /security_mode/);
  assert.match(ts, /invoice\.security_mode === 'role_v1'/);
  assert.match(ts, /hasValidShortCode/);
  assert.match(ts, /hasValidToken/);
});

test('captain payload is explicitly minimized and excludes customer identity and invoice number', async () => {
  const api = await read('supabase/functions/secure-invoice-access/index.ts');
  const start = api.indexOf('const captainFields');
  const end = api.indexOf('captainData = Object.fromEntries', start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(api.slice(start, end), /customer|phone|number/i);
  assert.match(api, /effectiveRole === 'customer' \? \{ invoice_number:/);
});

test('captain view calculates collection from source fields and has separate customer view', async () => {
  const js = await read('js/secure-portal.js');
  assert.match(js, /const due = amount - paid/);
  assert.match(js, /const due = amount;/);
  assert.match(js, /PAID IN FULL/);
  assert.match(js, /Do not start the trip until the outstanding amount is collected in full/);
  assert.match(js, /secure-call/);
  assert.match(js, /secure-wa/);
});

test('build includes the two new pages', async () => {
  const build = await read('scripts/build.mjs');
  assert.match(build, /'secure\.html'/);
  assert.match(build, /'security-admin\.html'/);
});
