import { createClient } from 'npm:@supabase/supabase-js@2.110.8'
import { corsHeaders } from 'npm:@supabase/supabase-js@2.110.8/cors'

const jsonHeaders = {
  ...corsHeaders,
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: jsonHeaders,
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: jsonHeaders })
  }

  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > 2048) {
    return json({ error: 'Invalid request' }, 413)
  }

  try {
    const body = await request.json().catch(() => null)
    const token = typeof body?.token === 'string'
      ? body.token.trim().toLowerCase()
      : ''
    const shortCode = typeof body?.code === 'string'
      ? body.code.trim()
      : ''
    const hasValidToken = /^[a-f0-9]{64}$/.test(token)
    const hasValidShortCode = /^[A-Za-z0-9_-]{16}$/.test(shortCode)

    if (!hasValidToken && !hasValidShortCode) {
      return json({ error: 'Invalid invoice link' }, 400)
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

    if (!supabaseUrl || !serviceRoleKey) {
      console.error('Required Supabase environment variables are missing')
      return json({ error: 'Service unavailable' }, 503)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })

    let invoiceQuery = adminClient
      .from('invoices')
      .select('id, invoice_number, file_path, notes, security_mode')
      .eq('is_enabled', true)

    invoiceQuery = hasValidShortCode
      ? invoiceQuery.eq('short_code', shortCode)
      : invoiceQuery.eq('secure_token', token)

    const { data: invoice, error: lookupError } = await invoiceQuery
      .maybeSingle()

    if (lookupError) {
      console.error('Invoice lookup failed:', lookupError.message)
      return json({ error: 'Service unavailable' }, 503)
    }

    if (!invoice?.file_path) {
      return json({ error: 'Invoice not found' }, 404)
    }

    // Legacy links remain valid only for invoices explicitly marked legacy.
    // New invoices must use the separate role-based access function.
    if (invoice.security_mode === 'role_v1') {
      const secureUrl = new URL('/secure.html', 'https://greentop-invoices.pages.dev')
      secureUrl.searchParams.set('invoice', invoice.id)
      return json({ secure_url: secureUrl.toString() }, 200)
    }

    const { data: signedData, error: signedUrlError } = await adminClient.storage
      .from('invoices')
      .createSignedUrl(invoice.file_path, 600)

    if (signedUrlError || !signedData?.signedUrl) {
      console.error('Signed invoice URL creation failed:', signedUrlError?.message || 'missing_url')
      return json({ error: 'Service unavailable' }, 503)
    }

    return json({
      url: signedData.signedUrl,
      invoice_number: invoice.invoice_number,
      invoice_type: invoice.notes === 'قالب subscription' ? 'subscription'
        : invoice.notes === 'قالب trip' ? 'trip'
        : invoice.notes === 'قالب rental' ? 'rental'
        : null,
      expires_in: 600,
    })
  } catch (error) {
    console.error('Unexpected invoice function failure:', error instanceof Error ? error.message : 'unknown_error')
    return json({ error: 'Service unavailable' }, 503)
  }
})
