(() => {
'use strict';
const config=window.GREENTOP_CONFIG||{};
const client=window.supabase?.createClient(config.SUPABASE_URL,config.SUPABASE_ANON_KEY);
const endpoint=(config.SUPABASE_URL||'')+'/functions/v1/secure-invoice-access';
const deviceId=sessionStorage.getItem('gt-secure-device')||crypto.randomUUID();
sessionStorage.setItem('gt-secure-device',deviceId);
const $=id=>document.getElementById(id);
let accessToken='';
function msg(id,text,error=false){const el=$(id);el.textContent=text;el.classList.toggle('is-error',error);}
function phone(v){const d=String(v||'').replace(/[٠-٩]/g,n=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(n))).replace(/[۰-۹]/g,n=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(n))).replace(/\D/g,'');return /^[0-9]{8}$/.test(d)?'965'+d:/^965[0-9]{8}$/.test(d)?d:'';}
async function invoke(action,data){const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:config.SUPABASE_ANON_KEY,Authorization:'Bearer '+accessToken},body:JSON.stringify({action,device_id:deviceId,...data}),cache:'no-store',credentials:'omit'});const b=await r.json().catch(()=>({}));if(!r.ok)throw Error(b.error||'تعذّر تنفيذ الطلب.');return b;}
async function init(){
 if(!client||!config.SUPABASE_URL||!config.SUPABASE_ANON_KEY){document.body.textContent='إعدادات الدخول غير متاحة.';return;}
 const {data:{session}}=await client.auth.getSession();
 if(!session){location.replace('/admin.html');return;}
 const {data:{user}}=await client.auth.getUser();
 if(user?.user_metadata?.must_change_password===true){location.replace('/admin.html');return;}
 if(user?.email?.toLowerCase()!=='info@greentaxikw.com'){document.body.textContent='غير مصرح بالدخول.';return;}
 accessToken=session.access_token;
 const retention=await invoke('get_retention',{});
 $('retention-days').value=retention.settings.event_retention_days;
 $('retention-last-cleanup').textContent=retention.settings.last_cleanup_at?'آخر تنظيف: '+new Date(retention.settings.last_cleanup_at).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait'}):'لم يُسجل تنظيف سابق بعد.';
 const {data,error}=await client.from('invoices').select('id,invoice_number,security_mode,is_enabled').eq('security_mode','role_v1').eq('is_enabled',true).order('created_at',{ascending:false});
 const select=$('invoice');select.replaceChildren();
 if(error)throw error;
 if(!data?.length){select.add(new Option('لا توجد فواتير جديدة مفعلة بعد',''));select.disabled=true;}
 else{select.add(new Option('اختر الفاتورة',''));for(const row of data)select.add(new Option('فاتورة '+row.invoice_number,row.id));}
}
$('issue-form').addEventListener('submit',async e=>{
 e.preventDefault();const btn=$('issue-button');btn.disabled=true;$('code-output').hidden=true;msg('issue-message','');
 try{
  const p=phone($('phone').value);if(!p)throw Error('رقم الهاتف غير صحيح.');
  const result=await invoke('issue_code',{invoice_id:$('invoice').value,role:$('role').value,phone:p,reason:$('reason').value,code_minutes:Number($('code-minutes').value),session_minutes:Number($('session-minutes').value)});
  $('issued-code').textContent=result.code;$('code-expiry').textContent='ينتهي الرمز: '+new Date(result.expires_at).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait'})+' — مدة الجلسة: '+result.session_minutes+' دقيقة';
  $('code-output').hidden=false;msg('issue-message','تم إصدار الرمز. انسخه وأرسله يدويًا للمستلم.');
 }catch(err){msg('issue-message',err.message,true);}finally{btn.disabled=false;}
});
$('copy-code').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('issued-code').textContent);msg('issue-message','تم نسخ الرمز.');}catch{msg('issue-message','تعذّر النسخ التلقائي؛ انسخ الرمز يدويًا.');}});
$('save-retention').addEventListener('click',async()=>{
 const btn=$('save-retention');btn.disabled=true;msg('retention-message','');
 try{const days=Number($('retention-days').value);await invoke('set_retention_days',{days});msg('retention-message','تم حفظ مدة الاحتفاظ: '+days+' يومًا.');}
 catch(err){msg('retention-message',err.message,true);}finally{btn.disabled=false;}
});
$('staff-form').addEventListener('submit',async e=>{
 e.preventDefault();const btn=$('staff-button');btn.disabled=true;msg('staff-message','');
 try{const p=phone($('staff-phone').value);if(!p)throw Error('رقم الهاتف غير صحيح.');await invoke('assign_role',{role:$('staff-role').value,display_name:$('staff-name').value.trim(),phone:p});msg('staff-message','تم حفظ صفة الموظف ورقم الهاتف.');e.target.reset();}
 catch(err){msg('staff-message',err.message,true);}finally{btn.disabled=false;}
});
function renderAudit(data){
 const root=$('log-output');root.replaceChildren();root.hidden=false;
 const session=data.session;
 if(session){
  const box=document.createElement('div');box.className='hint audit-session';
  box.textContent='الفاتورة: '+session.invoice_id+' | الصفة: '+(session.preview_role||session.role)+' | الهاتف: '+(session.recipient_phone||'معاينة المالك')+' | بداية الجلسة: '+new Date(session.created_at).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait'})+' | آخر نشاط: '+new Date(session.last_seen_at).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait'})+' | الانتهاء: '+new Date(session.expires_at).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait'})+' | الحالة: '+(session.revoked_at?'منتهية/ملغاة':'غير ملغاة');
  root.appendChild(box);
 }
 const events=data.events||[];
 if(!events.length){const p=document.createElement('p');p.textContent='لا توجد أحداث مسجلة لهذا الرقم المرجعي.';root.appendChild(p);return;}
 for(const event of events){
  const row=document.createElement('div');row.className='audit-row';
  const title=document.createElement('strong');title.className='audit-title';title.textContent=event.event_type+' — '+(event.role||'غير محدد');
  const time=document.createElement('div');time.className='audit-time';time.textContent=new Date(event.created_at).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait'});
  const details=document.createElement('div');details.className='audit-details';details.textContent='الهاتف: '+(event.recipient_phone||'غير متاح')+' | الجهاز: '+(event.device_id_hash||'غير متاح')+' | المتصفح: '+(event.user_agent||'غير متاح');
  const detail=document.createElement('div');detail.className='audit-detail';detail.textContent=event.detail?JSON.stringify(event.detail):'';
  row.append(title,time,details,detail);root.appendChild(row);
 }
}
$('lookup-reference').addEventListener('click',async()=>{
 const btn=$('lookup-reference');btn.disabled=true;
 try{const reference=$('session-reference').value.trim().toUpperCase();const data=await invoke('lookup_reference',{session_reference:reference});renderAudit(data);}
 catch(err){msg('staff-message',err.message,true);}finally{btn.disabled=false;}
});
$('staff-disable-button').addEventListener('click',async()=>{
 const btn=$('staff-disable-button');btn.disabled=true;msg('staff-message','');
 try{const p=phone($('staff-phone').value);if(!p)throw Error('أدخل رقم الهاتف المسجل أولًا.');const result=await invoke('deactivate_role',{role:$('staff-role').value,phone:p});msg('staff-message','تم إيقاف الصلاحية وإغلاق '+result.revoked_sessions+' جلسة نشطة.');}
 catch(err){msg('staff-message',err.message,true);}finally{btn.disabled=false;}
});
$('preview-role-button').addEventListener('click',async()=>{
 const btn=$('preview-role-button');btn.disabled=true;msg('preview-message','');
 try{
  const invoiceId=$('invoice').value;if(!invoiceId)throw Error('اختر فاتورة جديدة أولًا.');
  const minutes=Number($('preview-minutes').value);if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error('أدخل مدة معاينة صحيحة.');
  const result=await invoke('preview',{invoice_id:invoiceId,preview_role:$('preview-role').value,session_minutes:minutes});
  sessionStorage.setItem('gt-secure-preview',result.session_token);
  sessionStorage.setItem('gt-secure-device',deviceId);
  location.href='/secure.html?invoice='+encodeURIComponent(invoiceId)+'&preview=1';
 }catch(err){msg('preview-message',err.message,true);}finally{btn.disabled=false;}
});
$('list-invoice-events').addEventListener('click',async()=>{
 const btn=$('list-invoice-events');btn.disabled=true;
 try{const data=await invoke('list_events',{invoice_id:$('invoice').value});renderAudit({events:data.events||[]});}
 catch(err){msg('staff-message',err.message,true);}finally{btn.disabled=false;}
});
init().catch(err=>msg('issue-message',err.message,true));
})();