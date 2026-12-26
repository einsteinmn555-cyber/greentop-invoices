import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { test } from 'node:test'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('customer page contains only the required main actions', async () => {
  const html = await read('index.html')
  assert.match(html, /id="view-invoice-btn"/)
  assert.match(html, /id="website-btn"/)
  assert.doesNotMatch(html, /tel:|wa\.me/)
})

test('customer portal displays the approved fixed notice and loads live announcements independently', async () => {
  const html = await read('index.html')
  const css = await read('css/style.css')
  const {runInNewContext} = await import('node:vm')
  const js = await read('js/customer-portal.js')
  const notice = html.match(/<aside class="booking-safety-notice"[\s\S]*?<\/aside>/)[0]
  const strip = html.match(/<section id="portal-announcements"[\s\S]*?<\/section>/)[0]
  assert.match(notice, /<bdi dir="ltr">41151818<\/bdi>\s*<bdi dir="ltr">67794281<\/bdi>/)
  assert.match(notice, /لا توجد أرقام أخرى معتمدة/)
  assert.doesNotMatch(strip, /41151818|67794281|booking-safety-notice/)
  assert.match(strip, /announcement-messages/)
  assert.match(html, /<div class="portal-skyline"[\s\S]*?src="\/assets\/kuwait-skyline-v1.webp"/)
  assert.match(css, /animation: announcement-scroll 65s linear infinite/)
  assert.match(css, /animation-play-state: paused/)
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*?announcement-track\.is-running/)
  assert.match(css, /--ink: #183528/)
  assert.match(css, /linear-gradient\(145deg, #142d21 0%, #183528 48%, #12291e 100%\)/)
  const classes=(initial=[])=> {
    const set=new Set(initial)
    return {add: c=>set.add(c), remove:c=>set.delete(c), contains:c=>set.has(c),
      toggle(c,force){const on=force===undefined?!set.has(c):force;on?set.add(c):set.delete(c);return on}}
  }
  const group={children:[],style:{},scrollWidth:600,replaceChildren(){this.children=[]},
    appendChild(node){this.children.push(node)},cloneNode(){return {style:{},classList:classes(), attrs:{},setAttribute(k,v){this.attrs[k]=v},remove(){this.removed=true}}}}
  const panel={classList:classes(['hidden'])},viewport={clientWidth:300}
  const track={classList:classes(),style:{},querySelector:()=>group,appendChild(node){this.copy=node}}
  const toggle={classList:classes(),attrs:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(event,fn){this[event]=fn}}
  const nodes={'portal-announcements':panel,'announcement-viewport':viewport,'announcement-track':track,'announcement-toggle':toggle}
  let rows=[{enabled:true,message_text:'الأول\n<script>الثاني</script>'}]
  let tick
  const window={GREENTOP_CONFIG:{SUPABASE_URL:'https://example.invalid',SUPABASE_ANON_KEY:'public-key'},
    addEventListener(){},setTimeout,clearTimeout,setInterval:fn=>{tick=fn}}
  const document={getElementById:id=>nodes[id],createElement:()=>({}),addEventListener(){},hidden:false}
  runInNewContext(js.replace("window.addEventListener('DOMContentLoaded'", "window.announcements = initializeAnnouncements; window.addEventListener('DOMContentLoaded'"), {
    window,document,URL,AbortController,console,fetch:async(url,opts)=>{
      assert.match(url.pathname,/portal_announcements/)
      assert.equal(opts.credentials,'omit')
      return {ok:true,json:async()=>rows}
    }
  })
  window.announcements()
  await new Promise(setImmediate)
  assert.equal(panel.classList.contains('hidden'),false)
  assert.equal(group.children.length,2)
  assert.equal(group.children[1].textContent,'<script>الثاني</script>')
  assert.equal(track.copy.attrs['aria-hidden'],'true')
  assert.ok(track.classList.contains('is-running'))
  toggle.click(); assert.equal(toggle.attrs['aria-pressed'],'true')
  toggle.click(); assert.equal(toggle.attrs['aria-pressed'],'false')
  rows=[];await tick();assert.ok(panel.classList.contains('hidden'))
  rows=[{enabled:true,message_text:'إعلان جديد'}];await tick()
  assert.equal(group.children[0].textContent,'إعلان جديد')
  assert.ok(!panel.classList.contains('hidden'))
})

test('announcement editor saves validated messages and publication state via authenticated data access', async () => {
  const {runInNewContext}=await import('node:vm')
  const source=await read('js/admin-dashboard.js')
  assert.match(source,/id="announcement-editor-button"/)
  const css=await read('css/admin.css')
  assert.match(css,/announcement-editor-form/)
  const classes=new Set(['hidden'])
  const form={dataset:{},classList:{contains:c=>classes.has(c),toggle:(c,on)=>on?classes.add(c):classes.delete(c)}}
  const input={disabled:true,value:''},enabled={disabled:true,checked:false},save={disabled:true},status={}
  const nodes={'announcement-editor-form':form,'announcement-editor-button':{setAttribute(){}},'announcement-editor-text':input,'announcement-editor-enabled':enabled,'announcement-editor-save':save,'announcement-editor-status':status}
  const window={addEventListener(){}}
  runInNewContext(source.replace("window.addEventListener('DOMContentLoaded'","window.Dashboard = AdminDashboard; window.addEventListener('DOMContentLoaded'"),{window,document:{getElementById:id=>nodes[id]}})
  const dashboard=Object.create(window.Dashboard.prototype)
  let saved={enabled:true,message_text:'رسالة قديمة'},writes=0
  dashboard.showToast=()=>{}
  dashboard.supabase={from(table){
    assert.equal(table,'portal_announcements')
    const chain={select(){return chain},eq(){return chain},update(value){saved=value;writes++;return chain},single:async()=>({data:saved,error:null})}
    return chain
  }}
  await dashboard.toggleAnnouncementEditor()
  assert.equal(input.value,'رسالة قديمة')
  assert.equal(input.disabled,false)
  input.value='   رسالة جديدة\n\n  عرض جديد  ';enabled.checked=true
  await dashboard.saveAnnouncementEditor({preventDefault(){}})
  assert.equal(saved.message_text,'رسالة جديدة\nعرض جديد')
  assert.equal(writes,1)
  input.value='';await dashboard.saveAnnouncementEditor({preventDefault(){}})
  assert.equal(writes,1)
  enabled.checked=false;await dashboard.saveAnnouncementEditor({preventDefault(){}})
  assert.equal(saved.enabled,false)
  assert.equal(writes,2)
  const sql=await read('supabase/migrations/20261220074901_portal_announcements_editor.sql')
  assert.match(sql,/enable row level security/)
  assert.match(sql,/grant update \(enabled, message_text\).*to authenticated/)
  assert.match(sql,/as restrictive for update to authenticated/)
  assert.match(sql,/for select to anon, authenticated using \(enabled\)/)
})

test('customer PDFs render inside the page with a local PDF.js worker', async () => {
  const html = await read('index.html')
  const customer = await read('js/customer-portal.js')
  const headers = await read('_headers')

  assert.match(html, /id="pdf-pages"/)
  assert.doesNotMatch(html, /<iframe/)
  assert.match(customer, /import\(libraryUrl\.href\)/)
  assert.match(customer, /pdfjs\.getDocument/)
  assert.match(customer, /page\.render/)
  assert.match(headers, /worker-src 'self'/)

  await access(new URL('../dist/vendor/pdfjs/5.4.624/pdf.min.mjs', import.meta.url))
  await access(new URL('../dist/vendor/pdfjs/5.4.624/pdf.worker.min.mjs', import.meta.url))
})

test('frontend never contains the Supabase service-role secret', async () => {
  const files = await Promise.all([
    read('config.js'),
    read('js/customer-portal.js'),
    read('js/admin-dashboard.js'),
    read('index.html'),
    read('admin.html'),
    read('review.html'),
    read('reviews-admin.html'),
    read('js/review.js'),
    read('js/reviews-admin.js'),
  ])
  const frontend = files.join('\n').toLowerCase()
  assert.doesNotMatch(frontend, /service_role|service-role|supabase_service_role_key/)
  assert.match(frontend, /sb_publishable_/)
})

test('customer review page has a branded splash, clickable stars, and required phone', async () => {
  const html = await read('review.html')
  const script = await read('js/review.js')
  const redirects = await read('_redirects')
  assert.match(html, /id="review-splash"/)
  assert.match(html, /assets\/green-top-logo\.webp/)
  assert.match(html, /id="phone"[\s\S]*required/)
  assert.match(html, /data-rating="overall_rating"/)
  assert.match(script, /className = 'star-button'/)
  assert.match(script, /submit_customer_review/)
  assert.doesNotMatch(redirects, /^\/review /m)
})

test('reviews stay private and are readable only by the Green Top admin', async () => {
  const sql = await read('supabase/migrations/202607220003_customer_reviews.sql')
  const admin = await read('js/reviews-admin.js')
  assert.match(sql, /alter table public\.customer_reviews force row level security/i)
  assert.match(sql, /as restrictive[\s\S]*public\.is_green_top_admin\(\)/i)
  assert.match(sql, /revoke all on table public\.customer_reviews from anon/i)
  assert.match(sql, /security definer[\s\S]*submit_customer_review|submit_customer_review[\s\S]*security definer/i)
  assert.match(admin, /from\('customer_reviews'\)/)
  assert.match(admin, /ADMIN_EMAIL/)
  assert.match(admin, /data-review-id/)
  assert.match(admin, /openReviewDetails/)
  assert.match(admin, /ملاحظات العميل وتوصياته/)
})

test('legacy tokens and compact codes are strong and validated at both layers', async () => {
  const admin = await read('js/admin-dashboard.js')
  const customer = await read('js/customer-portal.js')
  const edgeFunction = await read('supabase/functions/get-invoice-url/index.ts')
  const migration = await read('supabase/migrations/202607220002_short_invoice_links.sql')
  assert.match(admin, /new Uint8Array\(32\)/)
  assert.match(admin, /new Uint8Array\(12\)/)
  assert.match(customer, /\^\[a-f0-9\]\{64\}\$/)
  assert.match(customer, /\^\[A-Za-z0-9_-\]\{16\}\$/)
  assert.match(edgeFunction, /\^\[a-f0-9\]\{64\}\$/)
  assert.match(edgeFunction, /\^\[A-Za-z0-9_-\]\{16\}\$/)
  assert.match(migration, /create unique index if not exists invoices_short_code_unique/i)
  assert.match(migration, /alter column short_code set not null/i)
})

test('admin creates branded short links and keeps legacy links as a fallback', async () => {
  const admin = await read('js/admin-dashboard.js')
  const config = await read('config.js')
  assert.match(config, /CUSTOMER_PORTAL_ORIGIN: 'https:\/\/greentop-invoices\.pages\.dev'/)
  assert.match(admin, /new URL\(`\/i\/\$\{shortCode\}`/)
  assert.match(admin, /new URL\('\/', window\.location\.origin\)/)
  assert.match(admin, /🧾 فواتير جرين توب/)
  assert.match(admin, /نسخ لواتساب/)
})

test('customer portal routes compact paths to the same invoice page', async () => {
  const html = await read('index.html')
  const redirects = await read('_redirects')
  const buildScript = await read('scripts/build.mjs')
  const customer = await read('js/customer-portal.js')
  assert.match(redirects, /^\/i\/\* \/index\.html 200/m)
  assert.match(buildScript, /'_redirects'/)
  assert.match(customer, /window\.location\.pathname\.match/)
  assert.match(customer, /\{ code: this\.shortCode \}/)
  assert.match(html, /href="\/css\/style\.css/)
  assert.match(html, /src="\/assets\/green-top-logo\.webp"/)
  assert.match(html, /src="\/config\.js"/)
  assert.match(html, /src="\/js\/customer-portal\.js/)
  assert.doesNotMatch(html, /(?:src|href)="(?:assets|css|config\.js|js\/)/)
})

test('database and storage have restrictive admin guards', async () => {
  const sql = await read('supabase/migrations/202607220001_secure_invoices.sql')
  assert.match(sql, /alter table public\.invoices force row level security/i)
  assert.match(sql, /as restrictive[\s\S]*public\.is_green_top_admin\(\)/i)
  assert.match(sql, /Green Top storage guard/)
  assert.match(sql, /public\s*=\s*false/i)
})

test('temporary admin password must be changed on first login', async () => {
  const admin = await read('js/admin-dashboard.js')
  assert.match(admin, /must_change_password/)
  assert.match(admin, /auth\.updateUser/)
  assert.match(admin, /password\.length < 12/)
})

test('Cloudflare headers block framing and indexing', async () => {
  const headers = await read('_headers')
  const robots = await read('robots.txt')
  assert.match(headers, /frame-ancestors 'none'/)
  assert.match(headers, /Referrer-Policy: no-referrer/)
  assert.match(headers, /Cache-Control: no-store/)
  assert.match(robots, /Disallow: \//)
})

test('Cloudflare build publishes invoice and customer-review pages only', async () => {
  const buildScript = await read('scripts/build.mjs')
  assert.match(buildScript, /const output = join\(root, 'dist'\)/)
  assert.doesNotMatch(buildScript, /supabase|tests|README/)
  await access(new URL('../assets/green-top-logo.webp', import.meta.url))
  await access(new URL('../dist/_redirects', import.meta.url))
  await access(new URL('../dist/review/index.html', import.meta.url))
  await access(new URL('../dist/reviews-admin/index.html', import.meta.url))
})

test('subscription invoices accept optional names, titles and schedules', async () => {
  const { runInNewContext } = await import('node:vm')
  const window = {}
  runInNewContext(await read('js/invoice-generator.js'), { window })
  const validate = window.GreenTopInvoiceGenerator.validate
  const base = {
    type:'subscription', number:'TEST-001', issue:'2026-12-18', customer:'Example Person',
    customerGender:'male', pickup:'Pickup', destination:'Destination', pickupTime:'4:00 PM',
    destinationTime:'10:00 PM', subscriptionKind:'weekly', start:'2026-12-20',
    end:'2026-12-24', days:'من الأحد إلى الخميس', amount:'25', status:'unpaid'
  }
  assert.equal(validate(base).customer,'Mr. Example Person')
  assert.equal(validate({...base, customerGender:'female'}).customer,'Ms. Example Person')
  for (const title of ['Eng.', 'Dr.', 'D.', 'Mrs.', 'Ms.', 'Mr.', 'Prof.']) {
    assert.equal(validate({...base, customer:title+' Example Person', customerGender:''}).customer,title+' Example Person')
  }
  assert.equal(validate({...base, customer:'اسم تجريبي\nExample Person'}).customer,'Mr. Example Person')
  assert.equal(validate({...base, customer:'اسم تجريبي',customerGender:''}).customer,'Asm Tjribi')
  assert.equal(validate({...base, customerGender:''}).customer,'Example Person')
  assert.equal(validate({...base, subscriptionKind:''}).subscriptionKind,'')
  assert.equal(validate({...base, pickupTime:''}).pickupTime,'')
  assert.equal(validate({...base, subscriptionKind:'monthly', end:'2027-01-19'}).subscriptionKind,'monthly')
})

test('portal policy is hidden only for confirmed subscriptions and raw notes stay private', async () => {
  const { runInNewContext } = await import('node:vm')
  const states = [false,false]
  let boot
  const window = { addEventListener: (_event,cb)=>{boot=cb} }
  const document = {
    getElementById:()=>null,
    querySelectorAll:(selector)=>{
      assert.equal(selector,'[data-invoice-policy]')
      return states.map((_value,index)=>({classList:{toggle:(name,value)=>{
        assert.equal(name,'hidden');states[index]=value
      }}}))
    }
  }
  // Capture the class without invoking its network-initializing constructor.
  const source = (await read('js/customer-portal.js')).replace('window.customerPortal = new CustomerPortal();','window.CustomerPortal = CustomerPortal;')
  runInNewContext(source,{window,document})
  boot()
  const apply = window.CustomerPortal.prototype.applyInvoiceType
  apply('subscription'); assert.deepEqual(states,[true,true])
  for (const type of ['trip','rental',null,undefined]) {
    apply(type);assert.deepEqual(states,[false,false])
  }
  const html = await read('index.html')
  assert.equal((html.match(/data-invoice-policy/g)||[]).length,2)
  const edge = await read('supabase/functions/get-invoice-url/index.ts')
  assert.match(edge,/invoice\.notes === 'قالب subscription' \? 'subscription'/)
  assert.doesNotMatch(edge,/notes:\s*invoice\.notes/)
})

test('subscription layout preserves common stamp, verification and policy with times in route and vehicle notice', async () => {
  const source = await read('js/invoice-generator.js')
  assert.match(source,/add\('subscriptionKind','نوع الاشتراك'/)
  assert.doesNotMatch(source,/add\('days','أيام التوصيل'|add\('schedule','مواعيد التوصيل'/)
  assert.match(source,/rowIcon\('time',365/)
  assert.match(source,/قد تتبدل السيارة أو الكابتن عند الأمور العارضة أو الطارئة فقط\./)
  assert.match(source,/سياسة الاشتراك/)
  assert.match(source,/Verify Invoice/)
  assert.match(source,/#0033A0/)
})

test('subscription watermark follows page coordinates even inside scaled panels', async () => {
  const source = await read('js/invoice-generator.js')
  assert.match(source, /c\.clip\(\);\s*c\.setTransform\(pageScale,0,0,pageScale,pageX,pageY\)/)
  assert.match(source, /markPanel\(x,y,w,h,true\)/)
  assert.match(source, /markPanel\(28,pos,944,h-2\)/)
  assert.match(source, /markPanel\(30,pos\+3,940,h-6,false,11\)/)
  assert.match(source, /if\(sub\)markPanel\(28,y,944,106,true,9\)/)
  assert.match(source, /markPanel\(28,y\+116,944,124,false,10\)/)
  assert.match(source, /if\(sub\)markPanel\(48,y\+375,904,36,false,9\)/)
})

test('subscription export keeps a single portrait A4 page', async () => {
  const { runInNewContext } = await import('node:vm')
  const window = {}
  const source = await read('js/invoice-generator.js')
  runInNewContext(source, { window, atob, TextEncoder, File })
  assert.match(source, /if\(scale<\.58\)throw Error\('المحتوى أطول من مساحة صفحة واحدة/)
  assert.match(source, /canvas\.dataset\.paper='a4'/)
  // Test the PDF page structure independently of device-specific canvas rendering.
  const stub = {width:4547, height:6431, dataset:{paper:'a4'}, toDataURL:()=> 'data:image/jpeg;base64,/9j/2Q=='}
  const pdf = await window.GreenTopInvoiceGenerator.pdfFromCanvas(stub,'preview').text()
  assert.equal((pdf.match(/\/Type \/Page\b/g)||[]).length,1)
  assert.match(pdf,/\/Count 1\b/)
  assert.match(pdf,/\/MediaBox \[0 0 595\.28 841\.89\]/)
})

test('chauffeured rental schedules are independent of the local device clock', async () => {
  const {runInNewContext} = await import('node:vm')
  const window = {}
  runInNewContext(await read('js/invoice-generator.js'), {window})
  const {rentalSchedule} = window.GreenTopInvoiceGenerator
  const hours = {rentalKind:'hourly',start:'2026-12-31',time:'23:45',duration:'1.5'}
  const finish = rentalSchedule(hours)
  assert.equal(finish.end,'2027-01-01')
  assert.equal(finish.endTime,'01:15')
  assert.equal(finish.count,1.5)
  for (const duration of ['0','-1','NaN','0.001']) assert.throws(()=>rentalSchedule({...hours,duration}))
  assert.throws(()=>rentalSchedule({...hours,time:'24:00'}))
  assert.throws(()=>rentalSchedule({...hours,start:'2026-02-29'}))
  const days = {rentalKind:'daily',start:'2028-02-28',end:'2028-03-01'}
  assert.equal(rentalSchedule(days).count,3)
  assert.equal(rentalSchedule({...days,end:days.start}).count,1)
  assert.throws(()=>rentalSchedule({...days,end:'2028-02-27'}))
  assert.equal(rentalSchedule({...days,time:'15:00'}).count,3)
  assert.equal(rentalSchedule({...days,time:'15:00',endTime:'10:00'}).endTime,'10:00')
  assert.equal(rentalSchedule({...days,rentalKind:''}).count,'')
})

test('rentals validate titles, agreed amount and payment independently of rental length', async () => {
  const {runInNewContext} = await import('node:vm')
  const window = {}
  runInNewContext(await read('js/invoice-generator.js'), {window})
  const {validate} = window.GreenTopInvoiceGenerator
  const rental = {type:'rental',rentalKind:'daily',number:'DEMO',issue:'2026-12-18',
    customer:'Example',customerGender:'female',phone:'00000000',pickup:'A',destination:'B',
    start:'2026-12-20',end:'2026-12-22',amount:'60',status:'unpaid'}
  assert.equal(validate(rental).customer,'Ms. Example')
  assert.equal(validate({...rental,customerGender:'male'}).customer,'Mr. Example')
  assert.equal(validate({...rental,customer:'Eng. Example'}).customer,'Eng. Example')
  assert.equal(validate({...rental,customer:'تجربة',customerGender:''}).customer,'Tjrba')
  assert.equal(validate(rental).amount,60)
  assert.equal(validate(rental).paid,0)
  assert.equal(validate({...rental,status:'paid'}).paid,60)
  assert.equal(validate({...rental,status:'partial',paid:10,paymentDate:rental.issue}).paid,10)
})

test('all three invoices render the same local Kuwait illustration with distinct header inks', async () => {
  const {runInNewContext} = await import('node:vm')
  const {createCanvas,loadImage} = await import('@napi-rs/canvas')
  const artwork = await readFile(new URL('../dist/assets/kuwait-skyline-v1.webp',import.meta.url))
  const mask = await loadImage(artwork)
  assert.ok(mask.width > 1600 && mask.width / mask.height > 2.3)
  const src = await read('js/invoice-generator.js')
  const testWindow = {}
  runInNewContext(src.replace('window.GreenTopInvoiceGenerator=', 'window.inspectHeader={drawKuwaitHeader,headerInks};window.GreenTopInvoiceGenerator='), {
    window:testWindow,document:{createElement:()=>createCanvas(2,2)}
  })
  const {drawKuwaitHeader,headerInks}=testWindow.inspectHeader
  assert.match(src,/drawKuwaitHeader\(c,d,logo,skyline,title,en,accent,markPanel\)/)
  assert.equal(new Set(Object.values(headerInks)).size,3)
  for(const [type,top] of [['trip',175],['subscription',177],['rental',196]]){
    const canvas=createCanvas(1000,220)
    const ctx=canvas.getContext('2d')
    drawKuwaitHeader(ctx,{type},createCanvas(1,1),mask,'title','en','#202020',()=>{})
    const area=ctx.getImageData(64,54,240,100).data
    const rgb=headerInks[type].slice(1).match(/../g).map(v=>parseInt(v,16))
    assert.ok(area.some((v,i)=>i%4===0 && v===rgb[0] && area[i+1]===rgb[1] && area[i+2]===rgb[2]))
    assert.ok(ctx.getImageData(0,top,1000,220-top).data.every(v=>v===0))
  }
})

test('the subscription title keeps its approved bronze and centered position below the skyline', async () => {
  const {runInNewContext}=await import('node:vm')
  const source=await read('js/invoice-generator.js')
  const window={}
  const calls=[]
  const ctx={
    save(){},restore(){},drawImage(){},fillRect(){},
    fillText(value,x,y){calls.push({value,x,y,ink:this.fillStyle,align:this.textAlign})}
  }
  const document={createElement:()=>({getContext:()=>({...ctx})})}
  runInNewContext(source.replace('window.GreenTopInvoiceGenerator=', 'window.testHeader={drawSubscriptionHeader,subscriptionPalette};window.GreenTopInvoiceGenerator='),{window,document})
  const {drawSubscriptionHeader,subscriptionPalette}=window.testHeader
  drawSubscriptionHeader(ctx,{},{width:1944,height:810},'#294956',()=>{},'monthly')
  assert.deepEqual(calls.slice(-2),[
    {value:'فاتورة اشتراك شهري',x:500,y:143,ink:'#68451c',align:'center'},
    {value:'MONTHLY SUBSCRIPTION INVOICE',x:500,y:170,ink:'#68451c',align:'center'}
  ])
  assert.equal(subscriptionPalette.skyline,'#F6C574')
  assert.deepEqual([subscriptionPalette.deep,subscriptionPalette.light,subscriptionPalette.route,subscriptionPalette.rule],['#ADC6D5','#E1EDF4','#C6DCE8','#829FAF'])
  assert.match(source,/drawSkyline\(ctx,mask,x,y,240,h,subscriptionPalette.skyline\)/)
  const {createHash}=await import('node:crypto')
  const asset=await readFile(new URL('../dist/assets/kuwait-skyline-v1.webp',import.meta.url))
  assert.equal(createHash('sha256').update(asset).digest('hex'),'663f28170d382a55386c277bc5fa77ad732dbcadcf189b4291ff9ff06695655d')
  const brightness = hex => {
    const [r,g,b]=hex.slice(1).match(/../g).map(v=>parseInt(v,16))
    return 0.2126*r + 0.7152*g + 0.0722*b
  }
  assert.ok(brightness(subscriptionPalette.light)-brightness(subscriptionPalette.deep)>32)
  assert.match(source,/i%2\?subscriptionPalette\.light:subscriptionPalette\.deep/)
})

test('printed fields are conditional in all three templates, including entered zero values', async () => {
  const {runInNewContext}=await import('node:vm')
  const {createCanvas,Image}=await import('@napi-rs/canvas')
  const {readFileSync}=await import('node:fs')
  const rendered=[]
  const seen=new WeakSet()
  class LocalImage extends Image {
    set src(value) { super.src=readFileSync(new URL('..'+value,import.meta.url)) }
  }
  const window={}
  const document={createElement(tag){
    assert.equal(tag,'canvas')
    const canvas=createCanvas(1,1)
    canvas.dataset={}
    const getContext=canvas.getContext.bind(canvas)
    canvas.getContext=(...args)=>{
      const ctx=getContext(...args)
      if(!seen.has(ctx)){
        seen.add(ctx)
        const fill=ctx.fillText.bind(ctx)
        ctx.fillText=(value,...rest)=>{rendered.push(String(value));return fill(value,...rest)}
      }
      return ctx
    }
    return canvas
  }}
  runInNewContext(await read('js/invoice-generator.js'),{window,document,Image:LocalImage,TextEncoder})
  const {validate,renderInvoice}=window.GreenTopInvoiceGenerator
  const common={number:'DEMO-CHECK',issue:'2026-12-19',customer:'Mr. Example',phone:'',
    pickup:'Example pickup',destination:'Example destination',start:'2026-12-20',amount:'60',status:'unpaid'}
  const examples=[
    [{...common,type:'trip',phone:'00000000',time:'10:00'},['Vehicle','Passengers','Luggage','Payment Method','Payment Date','Notes','Paid Amount']],
    [{...common,type:'subscription',subscriptionKind:'weekly',end:'2026-12-24',days:'Sunday to Thursday',pickupTime:'4:00 PM',stops:'  ',destinationTime:'  '},
      ['Client No.','Vehicle','Payment Method','Payment Date','Notes','Paid Amount']],
    [{...common,type:'rental',rentalKind:'daily',end:'2026-12-22'},['Client No.','Vehicle','Package Details','Payment Method','Payment Date','Notes','Paid Amount']]
  ]
  for (const [data,absent] of examples){
    rendered.length=0
    const blank=await renderInvoice(validate({...data,vehicle:'  ',notes:'  ',payment:'  '}),'https://www.greentaxikw.com')
    assert.equal(blank.width,4547);assert.equal(blank.height,6431)
    for(const label of absent)assert.ok(!rendered.includes(label),data.type+' unexpectedly printed '+label)
    if(data.type==='subscription')assert.ok(!rendered.some(s=>s.includes('قد تتبدل السيارة')),'notice must not reserve an empty vehicle row')
    const filled={...data,vehicle:'Example Vehicle',notes:'Example notes',payment:'Card',status:'partial',paid:'10',paymentDate:'2026-12-19'}
    if(data.type==='trip')Object.assign(filled,{passengers:3,children:0,bags:0})
    else filled.phone='00000000'
    if(data.type==='rental')filled.coverage='Example coverage'
    if(data.type==='subscription')Object.assign(filled,{stops:'محطة تجريبية | Example stop | 5:00 PM',destinationTime:'9:00 PM'})
    rendered.length=0
    const complete=await renderInvoice(validate(filled),'https://www.greentaxikw.com')
    assert.equal(complete.width,4547);assert.equal(complete.height,6431)
    for(const label of absent)assert.ok(rendered.includes(label),data.type+' missing '+label)
    assert.ok(rendered.includes('10.000 K.D'))
    assert.ok(rendered.join(' ').includes('Example notes') || (rendered.includes('Example') && rendered.includes('notes')))
    assert.ok(rendered.includes('19/12/2026'))
    if(data.type==='trip'){
      assert.ok(rendered.includes('0'),'explicit zero bags must print')
      assert.ok(rendered.includes('Children'))
    }
    if(data.type==='subscription'){
      assert.ok(rendered.some(s=>s.includes('قد تتبدل السيارة')),'vehicle notice should print with the vehicle')
      assert.ok(rendered.some(s=>s.includes('Example stop')))
      assert.ok(rendered.includes('09:00 PM'))
    }
  }
  for(const type of ['rental','subscription','trip']){
    rendered.length=0
    const page=await renderInvoice(validate({type,number:'MINIMAL'}),'https://www.greentaxikw.com')
    assert.equal(page.width,4547);assert.equal(page.height,6431)
    for(const label of ['Customer','Client No.','Payment Date','Vehicle','Pickup Point','Subscription Period','Subscription Route','Rental Fee','Subscription Fee','Total Amount','UNPAID','PAID IN','NOT PAID','IN FULL','undefined','NaN K.D'])assert.ok(!rendered.includes(label),type+' unexpectedly printed '+label)
  }
  for(const data of [
    {type:'rental',rentalKind:'daily',quantity:3,unitPrice:20},
    {type:'rental',rentalKind:'hourly',duration:3,unitPrice:20},
    {type:'subscription',subscriptionKind:'monthly',quantity:3,unitPrice:20},
    {type:'subscription',subscriptionKind:'weekly',quantity:3,unitPrice:20},
    {type:'trip',quantity:3,unitPrice:20,time:'10:00',children:0}
  ]){
    rendered.length=0
    await renderInvoice(validate({...data,number:'PRICE-ONLY'}),'https://www.greentaxikw.com')
    assert.ok(rendered.includes('60.000 K.D'))
    assert.ok(rendered.includes('20.000 K.D'))
    assert.ok(!rendered.includes('undefined'))
    assert.ok(!rendered.includes('NaN K.D'))
  }
  const welcome='عميلنا العزيز، أهلًا بك في جرين توب روتانا 💐';
  for(const type of ['trip','subscription','rental']){
    const sample=examples.find(([d])=>d.type===type)[0];
    for(const status of ['unpaid','partial','paid']){
      rendered.length=0
      const page=await renderInvoice(validate({...sample,status,payment:'نقدًا / Cash',paid:10}),'https://www.greentaxikw.com')
      assert.equal(page.width,4547);assert.equal(page.height,6431)
      assert.equal(rendered.filter(v=>v===welcome).length,status==='paid'?0:1)
      assert.equal(rendered.includes('PAID IN'),status==='paid')
      assert.equal(rendered.includes('FULL'),status==='paid')
      assert.equal(rendered.includes('NOT PAID'),status!=='paid')
      assert.equal(rendered.includes('IN FULL'),status!=='paid')
      assert.equal(rendered.includes('PARTIALLY PAID'),status==='partial')
      assert.equal(rendered.includes('UNPAID'),status==='unpaid')
      assert.equal(rendered.some(v=>v.includes('بسداد باقي قيمة الخدمة نقدًا')),status==='partial')
      assert.equal(rendered.some(v=>v.includes('بسداد قيمة الخدمة نقدًا')),status==='unpaid')
    }
    rendered.length=0
    await renderInvoice(validate({...sample,status:'unpaid',payment:'رابط دفع / Payment Link'}),'https://www.greentaxikw.com')
    assert.ok(!rendered.includes(welcome))
  }
  assert.equal(validate({...examples[0][0],children:0}).children,0)
  assert.equal(validate({...examples[1][0],paymentDate:'2026-12-19'}).paymentDate,undefined)
})

test('service-specific fields and pricing never require unrelated data', async () => {
 const {runInNewContext}=await import('node:vm'),window={}
 runInNewContext(await read('js/invoice-generator.js'),{window})
 const {validate,invoiceFields,calculatedTotal}=window.GreenTopInvoiceGenerator
 const ids=(type,mode)=>invoiceFields(type,mode).map(f=>f[0])
 assert.ok(!ids('rental','').includes('duration'))
 assert.ok(!ids('rental','daily').includes('duration'))
 assert.ok(!ids('rental','hourly').includes('end'))
 assert.ok(!ids('subscription','').includes('unitPrice'))
 for(const [type,mode] of [['trip',''],['subscription','weekly'],['subscription','monthly'],['rental','hourly'],['rental','daily']]){
  assert.deepEqual(invoiceFields(type,mode).filter(f=>f[3]===true).map(f=>f[0]).join(','),'number')
  const result=validate({type,number:'TEST'})
  assert.equal(result.amount,'');assert.ok(!result.status);assert.ok(!result.customer)
 }
 const cases=[
  [{type:'rental',rentalKind:'hourly',duration:2.5,unitPrice:4.125},10.313],
  [{type:'rental',rentalKind:'daily',quantity:3,unitPrice:20},60],
  [{type:'rental',rentalKind:'daily',start:'2028-02-28',end:'2028-03-01',unitPrice:20},60],
  [{type:'subscription',subscriptionKind:'weekly',quantity:4,unitPrice:20},80],
  [{type:'subscription',subscriptionKind:'monthly',quantity:2,unitPrice:80},160],
  [{type:'trip',quantity:3,unitPrice:5},15],
  [{type:'trip',quantity:2,unitPrice:0},0]
 ]
 for(const [data,price] of cases){
  assert.equal(Number(calculatedTotal(data)),price)
  assert.equal(validate({number:'TEST',...data}).amount,price)
  assert.equal(validate({number:'TEST',...data,amount:7,amountManual:true}).amount,7)
  assert.equal(validate({number:'TEST',...data,amount:'',amountManual:true}).amount,'')
 }
 assert.equal(calculatedTotal({type:'subscription',subscriptionKind:'monthly',unitPrice:80}),'')
 assert.equal(validate({type:'rental',number:'TEST',rentalKind:'daily',duration:2}).duration,undefined)
 assert.equal(validate({type:'rental',number:'TEST',rentalKind:'hourly',quantity:4,end:'2026-12-20'}).end,undefined)
 assert.equal(validate({type:'trip',number:'TEST',status:'paid'}).amount,'')
 assert.equal(validate({type:'subscription',number:'TEST',customer:'Example',status:'partial'}).paid,'')
 assert.throws(()=>validate({type:'trip',number:'TEST',amount:-1}))
 assert.throws(()=>validate({type:'trip',number:'TEST',passengers:1,children:2}))
})

test('approved cash text and picker availability are protected across every service mode', async () => {
 const {runInNewContext}=await import('node:vm'),window={}
 runInNewContext(await read('js/invoice-generator.js'),{window})
 const {validate,invoiceFields,cashNotice,isCash,clockValue,field}=window.GreenTopInvoiceGenerator
 const welcome='عميلنا العزيز، أهلًا بك في جرين توب روتانا 💐';
 for(const [type,mode] of [['trip',''],['subscription',''],['subscription','weekly'],['subscription','monthly'],['rental',''],['rental','hourly'],['rental','daily']]){
  const fields=invoiceFields(type,mode);
  const timeFields=fields.filter(f=>['time','time-flex'].includes(f[2]));
  assert.ok(timeFields.length>0,type+' '+mode+' must have an optional native time picker');
  for(const t of timeFields){assert.match(field(t),/type="time"/);assert.ok(!t[3]);}
  if(type==='subscription'){assert.equal(timeFields.length,2);for(const t of timeFields)assert.match(field(t),/<textarea/);}
  if(type==='rental'&&mode==='daily')assert.equal(timeFields.length,2);
  assert.match(field(fields.find(f=>f[0]==='payment')),/نقدًا/);
  const data={type,number:'CLOCK',rentalKind:type==='rental'?mode:undefined,subscriptionKind:type==='subscription'?mode:undefined,status:'unpaid'};
  const cash=validate({...data,payment:'كاش'});
  assert.equal(cash.payment,'نقدًا / Cash');assert.equal(cashNotice(cash)[0],welcome);
  assert.equal(cashNotice(cash)[1],'نرجو التكرم بسداد قيمة الخدمة نقدًا فور ركوب السيارة. شكرًا لتعاونكم.');
  assert.equal(cashNotice({...cash,status:'partial'})[1],'نرجو التكرم بسداد باقي قيمة الخدمة نقدًا فور ركوب السيارة. شكرًا لتعاونكم.');
  assert.equal(cashNotice({...cash,status:'paid'}),null);assert.equal(cashNotice({...cash,status:''}),null);
  assert.equal(cashNotice({...cash,payment:'بطاقة / Card'}),null);
  assert.equal(validate({...data,payment:'__other__',paymentOther:'Custom transfer'}).payment,'Custom transfer');
 }
 for(const v of ['كاش','نقداً','نقدًا / Cash','Cash','نقدي','الدفع نقدًا'])assert.equal(isCash(v),true,v)
 for(const v of ['','بطاقة','Cashless','Cash / Card','not cash'])assert.equal(isCash(v),false,v)
 for(const [input,output] of [['2:43 PM','14:43'],['٢:٤٣ م','14:43'],['12:00 AM','00:00'],['07:30','07:30'],['24:00',''],['exception','']])assert.equal(clockValue(input),output)
 assert.equal(validate({type:'rental',number:'TIME',time:'14:43'}).time,'14:43')
})

test('portal assigns a database-reserved read-only number and never imports a draft number', async () => {
 const {runInNewContext}=await import('node:vm'),window={}
 const js=await read('js/invoice-generator.js')
 runInNewContext(js,{window})
 const {field,invoiceFields}=window.GreenTopInvoiceGenerator
 for(const [type,mode] of [['trip',''],['subscription','weekly'],['subscription','monthly'],['rental','hourly'],['rental','daily']]){
   assert.match(field(invoiceFields(type,mode).find(f=>f[0]==='number')),/readonly/)
 }
 assert.match(js,/rpc\('reserve_invoice_number'\)/)
 assert.match(js,/k!=='number'/)
 assert.match(js,/GT_NUMBER_STALE/)
 assert.doesNotMatch(js,/function newInvoiceNumber/)
})
test('database persists all reserved numbers and protects monotonic issuance and exact lookup', async () => {
 const sql=await read('supabase/migrations/202612190002_invoice_number_guard.sql')
 const admin=await read('js/admin-dashboard.js')
 assert.match(sql,/invoices_normalized_number_unique/)
 assert.match(sql,/last_reserved=last_reserved\+7\+floor\(random\(\)\*77\)/)
 assert.match(sql,/last_issued into floor_number[\s\S]*for update/i)
 assert.match(sql,/n<=floor_number/)
 assert.match(sql,/GT_NUMBER_IMMUTABLE/)
 assert.match(sql,/GT_NUMBER_STALE/)
 assert.match(sql,/normalized_invoice_number\(i.invoice_number\)=public.normalized_invoice_number\(lookup_number\)/)
 assert.match(admin,/rpc\('find_invoice_by_number'/)
 assert.match(admin,/generation !== this.searchGeneration/)
 assert.match(admin,/range\(offset, offset \+ 499\)/)
})

test('approved luminous payment seals use English lettering, contrasting palettes and no stamp without status', async () => {
 const {runInNewContext}=await import('node:vm'),window={}
 runInNewContext(await read('js/invoice-generator.js'),{window})
 const {drawPaymentSeal,paymentSealPalettes}=window.GreenTopInvoiceGenerator
 const rendered=[],gradients=[];
 const context=new Proxy({},{
  get(target,key){
   if(key==='fillText')return v=>rendered.push(v)
   if(key==='createRadialGradient')return (...args)=>{gradients.push(args);return {addColorStop(){}}}
   if(key==='createLinearGradient')return ()=>({addColorStop(){}})
   return target[key]||(()=>{})
  }
 })
 drawPaymentSeal(context,0,0,'');assert.deepEqual(rendered,[]);assert.deepEqual(gradients,[])
 drawPaymentSeal(context,0,0,'paid');assert.deepEqual(rendered,['PAID IN','FULL']);assert.equal(gradients[0][5],78)
 for(const status of ['partial','unpaid']){
  rendered.length=0;gradients.length=0
  drawPaymentSeal(context,0,0,status)
  assert.deepEqual(rendered,['NOT PAID','IN FULL'])
  assert.equal(gradients[0][5],96);assert.equal(gradients[1][5],80)
 }
 assert.equal(paymentSealPalettes.incomplete.face1,'#760D29')
 assert.equal(paymentSealPalettes.incomplete.face2,'#390616')
 assert.equal(paymentSealPalettes.incomplete.glow,'#FF001E')
 assert.equal(paymentSealPalettes.paid.glow,'#36D43B')
 const lum=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).reduce((sum,x,i)=>sum+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4),0)
 for(const palette of Object.values(paymentSealPalettes))for(const surface of [palette.face1,palette.face2]){
  const a=lum(palette.ink),b=lum(surface)
  assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>4.5)
 }
})

test('top and bottom invoice searches share exact lookup and synchronized results', async () => {
  const {runInNewContext} = await import('node:vm')
  const source = await read('js/admin-dashboard.js')
  assert.match(source, /id="quick-search-button"[^>]+aria-expanded="false"/)
  assert.match(source, /id="quick-invoice-search"/)
  assert.match(source, /id="invoice-search"/)
  const elements = new Map()
  const element = (id, hidden = false) => {
    const classes = new Set(hidden ? ['hidden'] : [])
    const node = {
      value: '', classList: {
        contains: c => classes.has(c), add: c => classes.add(c),
        toggle: (c, on) => on ? classes.add(c) : classes.delete(c)
      },
      attrs: {}, setAttribute(k,v) { this.attrs[k]=v },
      focus() { this.focused=true }, replaceChildren() {},
      querySelector() {return {}}
    }
    elements.set(id,node)
    return node
  }
  const button=element('quick-search-button'), panel=element('quick-search-panel',true)
  const quick=element('quick-invoice-search'), bottom=element('invoice-search')
  const quickList=element('quick-invoice-list',true), bottomList=element('invoice-list')
  const requests=[], timers=[]
  const window={addEventListener(){}}
  runInNewContext(source.replace('window.addEventListener(\'DOMContentLoaded\'', 'window.Dashboard = AdminDashboard; window.addEventListener(\'DOMContentLoaded\''), {
    window, document:{getElementById:id=>elements.get(id)},
    setTimeout:fn=>(timers.push(fn),timers.length),clearTimeout(){}
  })
  const dashboard=Object.create(window.Dashboard.prototype)
  dashboard.searchGeneration=0
  const invoice={invoice_number:'1-25922',customer_name:'Example'}
  dashboard.invoices=[invoice]
  dashboard.supabase={rpc:async(method,args)=>{
    requests.push([method,args.lookup_number])
    return {data:args.lookup_number==='1-25922'?[invoice]:[], error:null}
  }}
  const renders=[]
  dashboard.renderInvoiceResults=list=>renders.push([list,dashboard.filteredInvoices.length])
  dashboard.toggleQuickSearch(true)
  assert.equal(button.attrs['aria-expanded'],'true')
  assert.equal(panel.classList.contains('hidden'),false)
  assert.ok(quick.focused)
  assert.equal(quickList.classList.contains('hidden'),true)
  dashboard.filterInvoices('1-25922')
  assert.equal(bottom.value,quick.value)
  await timers.at(-1)()
  assert.deepEqual(requests.at(-1),['find_invoice_by_number','1-25922'])
  assert.equal(renders.at(-1)[0],quickList)
  assert.equal(renders.at(-1)[1],1)
  dashboard.filterInvoices('1-2592')
  await timers.at(-1)()
  assert.equal(renders.at(-1)[1],0)
  dashboard.toggleQuickSearch(false)
  assert.equal(button.attrs['aria-expanded'],'false')
  assert.ok(button.focused)
  assert.ok(quickList.classList.contains('hidden'))
  dashboard.filterInvoices('Example')
  await timers.at(-1)()
  assert.equal(renders.at(-1)[0],bottomList)
  assert.equal(renders.at(-1)[1],1)
})

test('compact administration opens saved invoices first and preserves mounted workspaces', async () => {
 const {runInNewContext}=await import('node:vm')
 const source=await read('js/admin-dashboard.js')
 assert.match(source, /id="saved-workspace" aria-labelledby="list-title">/)
 assert.match(source, /id="invoice-generator"[^>]* hidden>/)
 assert.match(source, /id="upload-workspace"[^>]* hidden>/)
 const nodes={}
 for(const id of ['saved-workspace','invoice-generator','upload-workspace','announce-workspace','announcement-editor-form','gen-draft-section'])nodes[id]={hidden:id!=='saved-workspace',dataset:{},querySelector(){return null},dispatchEvent(){}}
 const classes=new Set(['hidden'])
 nodes['announcement-editor-form'].classList={contains:c=>classes.has(c),add:c=>classes.add(c)}
 const buttons=['saved','create','drafts','upload','announce'].map(key=>({dataset:{workspace:key},setAttribute(k,v){this[k]=v}}))
 let mounts=0,opens=0
 const window={addEventListener(){},scrollTo(){},GreenTopInvoiceGenerator:{mount(){mounts++}}}
 const document={getElementById:id=>nodes[id],querySelectorAll:()=>buttons}
 runInNewContext(source.replace("window.addEventListener('DOMContentLoaded'","window.Dashboard = AdminDashboard; window.addEventListener('DOMContentLoaded'"),{window,document,Event:class{}})
 const admin=Object.create(window.Dashboard.prototype)
 admin.activeWorkspace='saved';admin.generatorMounted=false
 admin.toggleAnnouncementEditor=()=>{classes.delete('hidden');opens++}
 admin.openWorkspace('drafts')
 assert.equal(nodes['saved-workspace'].hidden,true)
 assert.equal(nodes['invoice-generator'].hidden,false)
 assert.equal(nodes['gen-draft-section'].open,true)
 assert.equal(mounts,1)
 admin.openWorkspace('create')
 assert.equal(nodes['gen-draft-section'].open,false)
 admin.openWorkspace('upload')
 assert.equal(nodes['invoice-generator'].hidden,true)
 assert.equal(nodes['upload-workspace'].hidden,false)
 admin.openWorkspace('create')
 assert.equal(mounts,1)
 assert.equal(buttons.filter(b=>b['aria-expanded']==='true').length,1)
 admin.openWorkspace('announce')
 assert.equal(opens,1)
 assert.equal(nodes['announce-workspace'].hidden,false)
 admin.openWorkspace('saved')
 assert.equal(nodes['saved-workspace'].hidden,false)
 assert.equal(nodes['announce-workspace'].hidden,true)
})

test('every applicable invoice field appears exactly once in progressive form steps', async () => {
 const {runInNewContext}=await import('node:vm'),window={}
 runInNewContext(await read('js/invoice-generator.js'),{window})
 const {invoiceFields,invoiceFormSteps}=window.GreenTopInvoiceGenerator
 for (const [type,kind] of [['trip',''],['subscription',''],['subscription','weekly'],['subscription','monthly'],['rental',''],['rental','hourly'],['rental','daily']]) {
  const fields=invoiceFields(type,kind)
  const steps=invoiceFormSteps(fields)
  const ids=steps.flatMap(step=>step[2].map(field=>field[0]))
  assert.equal(new Set(ids).size,fields.length)
  assert.equal(ids.slice().sort().join(','),fields.map(f=>f[0]).sort().join(','))
  assert.equal(steps.at(-1)[0],'notes')
  assert.ok(steps.every(step=>step[2].length>0))
 }
})

test('higher-resolution A4 export and petrol rental palette preserve payment seal colors', async()=>{
 const {runInNewContext}=await import('node:vm'),window={}
 const source=await read('js/invoice-generator.js')
 runInNewContext(source,{window,atob,TextEncoder,File})
 const {rentalPalette,paymentSealPalettes,pdfFromCanvas}=window.GreenTopInvoiceGenerator
 assert.equal(rentalPalette.accent,'#123C50')
 assert.equal(paymentSealPalettes.incomplete.face1,'#760D29')
 assert.equal(paymentSealPalettes.paid.face1,'#E2FF89')
 const lum=hex=>{
  const v=hex.slice(1).match(/../g).map(n=>parseInt(n,16)/255)
  return v.map((n,i)=>(n<=.04045?n/12.92:((n+.055)/1.055)**2.4)*[.2126,.7152,.0722][i]).reduce((a,b)=>a+b,0)
 }
 for(const paper of [rentalPalette.paper,rentalPalette.rowLight,rentalPalette.rowDeep,rentalPalette.schedule]){
  assert.ok((lum(paper)+.05)/(lum(rentalPalette.value)+.05)>7)
  assert.ok((lum(paper)+.05)/(lum(rentalPalette.accent)+.05)>7)
 }
 let quality
 const file=await pdfFromCanvas({width:4547,height:6431,dataset:{paper:'a4'},toDataURL(m,q){assert.equal(m,'image/jpeg');quality=q;return 'data:image/jpeg;base64,/9j/2Q=='}},'DEMO').text()
 assert.equal(quality,.98)
 assert.match(file,/\/Width 4547 \/Height 6431/)
 assert.match(file,/\/MediaBox \[0 0 595\.28 841\.89\]/)
 assert.match(source,/A4_WIDTH=4547,A4_HEIGHT=6431/)
})

test('approved honey-gold cells are restricted to the trip template', async () => {
  const source = await read('js/invoice-generator.js')
  assert.match(source, /d\.type==='trip'\?\(i%2\?'#FFF3DA':'#EFDEB5'\)/)
  assert.match(source, /d\.type==='trip'\?'#B99A61':'#c9c4aa'/)
  assert.match(source, /trip:\['فاتورة رحلة \/ مشوار','TRIP INVOICE','#fbf2e4','#174731'\]/)
})

test('all templates identify net total and optional discount breakdown stays scoped to courier', async () => {
  const source = await read('js/invoice-generator.js')
  assert.match(source, /headingText\('بعد الخصم \/ After discount'/)
  assert.match(source, /const thinData=d\.serviceVariant==='courier'&&d\.thinData===true/)
  assert.match(source, /const discountBreakdown=d\.serviceVariant==='courier'/)
  assert.match(source, /لعدد الطلبات \+ خصم عرض نهاية العام/)
  assert.match(source, /إجمالي الخصم/)
})

test('discounts compute exact net total for all service modes, with no manual final amount', async () => {
  const {runInNewContext}=await import('node:vm'),window={}
  const source=await read('js/invoice-generator.js');runInNewContext(source,{window})
  const {validate,calculatedTotal,pricingSummary,invoiceFields,field}=window.GreenTopInvoiceGenerator
  const common={number:'TEST',automaticPricing:true,discountEnabled:'yes',discountKind:'percent',discountValue:10}
  const variants=[{type:'subscription',subscriptionKind:'monthly',quantity:2,unitPrice:200},{type:'subscription',subscriptionKind:'weekly',quantity:4,unitPrice:100},{type:'trip',quantity:2,unitPrice:200},{type:'rental',rentalKind:'daily',quantity:2,unitPrice:200},{type:'rental',rentalKind:'hourly',duration:4,unitPrice:100},{type:'rental',rentalKind:'daily',start:'2026-12-24',end:'2026-12-25',unitPrice:200},{type:'rental',baseAmount:400}]
  for(const v of variants){
    const d={...v,...common};const s=pricingSummary(d)
    assert.equal(s.gross,'400.000');assert.equal(s.discount,'40.000');assert.equal(s.net,'360.000')
    assert.equal(validate({...d,amount:999,amountManual:true}).amount,360)
    assert.equal(calculatedTotal({...d,discountKind:'fixed',discountValue:30}),'370.000')
    assert.equal(calculatedTotal({...d,discountEnabled:''}),'400.000')
    assert.equal(calculatedTotal({...d,discountValue:100}),'0.000')
    assert.throws(()=>validate({...d,discountValue:101}),/100%/)
    assert.throws(()=>validate({...d,discountKind:'fixed',discountValue:401}),/يزيد الخصم/)
    assert.throws(()=>validate({...d,discountValue:''}),/قيمة خصم/)
    assert.throws(()=>validate({...d,status:'partial',paid:361}),/يتجاوز الإجمالي/)
    assert.match(field(invoiceFields(v.type,v.subscriptionKind||v.rentalKind).find(f=>f[0]==='amount')),/readonly/)
  }
  assert.equal(validate({type:'trip',number:'TEST',automaticPricing:true,baseAmount:12.345,amount:999}).amount,12.345)
  assert.equal(calculatedTotal({type:'trip',baseAmount:10.005,...common,discountValue:10}),'9.004')
  assert.equal(calculatedTotal({type:'trip',baseAmount:0.005,...common,discountValue:50}),'0.002')
  assert.throws(()=>validate({type:'trip',...common}),/قبل الخصم/)
  assert.throws(()=>validate({type:'trip',baseAmount:400,...common,discountValue:1.2345}),/قيمة خصم/)
  assert.equal(validate({type:'trip',number:'TEST',automaticPricing:true,amount:99}).amount,'')
  assert.doesNotMatch(source,/autoAmount|المبلغ الحالي يدوي|يمكنك تعديله/)
  assert.match(source,/number,automaticPricing:true/)
})

test('Arabic customer input becomes editable English and Arabic notes can be previewed', async () => {
  const {runInNewContext}=await import('node:vm'),window={}
  const source=await read('js/invoice-generator.js');runInNewContext(source,{window})
  const {validate,requireBilingual,bilingualWarnings}=window.GreenTopInvoiceGenerator
  const data={type:'subscription',subscriptionKind:'monthly',number:'TEST',customer:'محمد أحمد',notes:'تمت الاستفادة من عرض العام الجديد بنسبة ١٠٪',quantity:2,unitPrice:200,discountEnabled:'yes',discountKind:'percent',discountValue:10,automaticPricing:true}
  const preview=validate(requireBilingual(data));assert.equal(preview.customer,'Mohamed Ahmed');assert.equal(preview.notes,data.notes);assert.equal(preview.amount,360)
  assert.equal(bilingualWarnings(preview).length,0)
  assert.equal(bilingualWarnings({...preview,customer:'Mohamed Ahmed'}).length,0)
  for(const type of ['trip','subscription','rental'])assert.doesNotThrow(()=>validate({type,number:'TEST',customer:'محمد أحمد',notes:'ملاحظات عربية فقط'}))
  assert.doesNotMatch(source,/validate\(requireBilingual\(/)
  assert.match(source,/يمكنك تعديل البيانات أو اعتماد الفاتورة كما هي/)
  assert.match(source,/const missing=bilingualWarnings\(d\)/)
})

test('subscription route adds bilingual places and days with a separate time for every intermediate stop', async () => {
 const {runInNewContext}=await import('node:vm'),window={}
 const source=await read('js/invoice-generator.js');runInNewContext(source,{window})
 const {validate,englishCustomer,suggestPlace,suggestDays,stopRows,serializeStops,invoiceFields}=window.GreenTopInvoiceGenerator
 for(const type of ['subscription','trip','rental']){
  const data={type,number:'TEST',customer:'مهندس طارق الغريب'}
  assert.equal(validate(data).customer,'Eng. Tareq Al-Ghareeb')
  assert.equal(validate({...data,customer:'د. يوسف العلي'}).customer,'Dr. Yousef Al-Ali')
  assert.equal(validate({...data,customer:'محمد أحمد',customerEnglish:'Muhammad Ahmad',customerGender:'male'}).customer,'Mr. Muhammad Ahmad')
  assert.equal(validate({...data,customer:'مريم',customerGender:'mrs'}).customer,'Mrs. Maryam')
  assert.equal(validate({...data,customer:'مريم',customerGender:'female'}).customer,'Ms. Maryam')
  assert.equal(validate({...data,customer:'مريم'}).customer,'Maryam')
  assert.ok(invoiceFields(type,'').some(f=>f[0]==='customerGender'))
 }
 assert.equal(englishCustomer('الأستاذة مريم'),'Ms. Maryam')
 assert.equal(suggestDays('من الأحد إلى الخميس'),'Sunday to Thursday')
 assert.equal(suggestDays('الأحد والثلاثاء والخميس'),'Sunday and Tuesday and Thursday')
 assert.equal(suggestPlace('مدرسة جون الكويت الابتدائية'),'Kuwait Bay Primary School')
 const stops=serializeStops([{ar:'مدرسة الصفا المتوسطة',en:'',time:'10:30'},{ar:'مشرف',en:'Mishref',time:'12:00'},{ar:'حولي',en:'',time:''}])
 const d=validate({type:'subscription',number:'TEST',customer:'مهندس طارق الغريب',pickup:'محافظة مبارك الكبير - المسائل\nقطعة 5',destination:'مدرسة جون الكويت الابتدائية',days:'من الأحد إلى الخميس',stops,vehicle:'سيارة مع سائق خاص'})
 assert.match(d.pickup,/Mubarak Al-Kabeer Governorate - Al-Masayel Block 5/)
 assert.match(d.destination,/Kuwait Bay Primary School/)
 assert.match(d.days,/Sunday to Thursday/)
 assert.match(d.vehicle,/Private car with chauffeur/)
 const rows=stopRows(d.stops)
 assert.equal(rows.length,3);assert.equal(rows[0].en,'Al-Safa Intermediate School');assert.equal(rows[0].time,'10:30 AM')
 assert.equal(rows[1].en,'Mishref');assert.equal(rows[1].time,'12:00 PM');assert.equal(rows[2].time,'')
 assert.match(source,/data-stop-time step="60"/)
 assert.match(source,/dayAr.forEach/);assert.match(source,/dayEn.forEach/)
 assert.match(source,/gen-customerEnglish/);assert.match(source,/gen-add-stop/)
})

test('Kuwait portal skyline preserves the approved artwork and uses local responsive decorative lights only', async () => {
  const html = await read('index.html')
  const css = await read('css/style.css')
  const header = await read('_headers')
  const block = html.match(/<div class="portal-skyline" aria-hidden="true">[\s\S]*?<header class="brand-header">/)[0]
  assert.match(block, /<div class="skyline-art">[\s\S]*?kuwait-skyline-v1\.webp/)
  assert.equal((block.match(/data-dome="single"/g)||[]).length,15)
  assert.equal((block.match(/data-dome="double-low"/g)||[]).length,20)
  assert.equal((block.match(/data-dome="double-high"/g)||[]).length,9)
  assert.equal((block.match(/class="skyline-beacon /g)||[]).length,3)
  assert.match(block,/skyline-tower-red hamra/)
  assert.doesNotMatch(block,/skyline-shaft|#e5f0f7|#040806/)
  for (const [color,percent] of [['green',40],['white',32],['red',28]]) {
    assert.ok(css.includes('.skyline-flag .flag-'+color+' { flex-basis:'+percent+'%'))
  }
  assert.ok(css.includes('animation: skyline-beacon-pulse 3.9s'))
  assert.ok(css.includes('animation-delay: -1.95s'))
  assert.ok(css.includes('0%, 48%, 100% { opacity: 0; }'))
  assert.match(block,/جرين توب الكويت/)
  assert.match(block,/skyline-flag-single"><span class="flag-green"><\/span><span class="flag-white"><\/span><span class="flag-red">/)
  assert.match(block,/skyline-flag-double"><span class="flag-green"><\/span><span class="flag-white"><\/span><span class="flag-red">/)
  assert.doesNotMatch(block,/style=|<script\b|https?:\/\//)
  assert.match(css,/\.skyline-art\s*\{\s*position: relative/)
  assert.match(css,/\.skyline-lights\s*\{[\s\S]*?inset: 0;[\s\S]*?pointer-events: none/)
  assert.equal((css.match(/\.skyline-spark\.s\d\d\s*\{/g)||[]).length,44)
  const durations=[...css.matchAll(/\.skyline-spark\.s\d\d[^}]*animation-duration:([\d.]+)s/g)].map(m=>Number(m[1]))
  assert.ok(new Set(durations).size>30&&durations.every(t=>t>=3.5))
  assert.match(css,/\.skyline-plane-green\s*\{[\s\S]*?--beacon-color: #10ff40/)
  assert.match(css,/\.skyline-tower-red\s*\{[\s\S]*?--beacon-color: #ff263d/)
  assert.match(css,/prefers-reduced-motion: reduce[\s\S]*?\.skyline-spark, \.skyline-beacon, \.skyline-flag \{ animation: none !important/)
  assert.match(header,/style-src 'self';/)
})

test('clock face exposes separate hour, colon, minute and temperature nodes', async () => {
  const html = await read('index.html')
  assert.match(html, /<text id="kw-time"[^<>]*>\s*<tspan id="kw-hours">--<\/tspan>\s*<tspan id="kw-colon">:<\/tspan>\s*<tspan id="kw-minutes">--<\/tspan>\s*<\/text>/)
  assert.match(html, /<text id="kw-temp"[^<>]*>[^<]*<\/text>/)
  assert.match(html, /<script src="\/js\/kuwait-clock.js\?v=face2" defer>/)
})

test('clock uses the reference colors and a smaller separate Celsius unit', async () => {
  const html = await read('index.html')
  assert.match(html, /id="kw-time"[^<>]*fill="#f8fe7c"/)
  assert.match(html, /id="kw-temperature" fill="#f9212f" visibility="hidden">\s*<text id="kw-temp"[^<>]*font-size="50"[^<>]*>–<\/text>\s*<text [^<>]*font-size="28"[^<>]*>°C<\/text>/)
})
