(() => {
'use strict';
const config=window.GREENTOP_CONFIG||{};
const client=window.supabase?.createClient(config.SUPABASE_URL,config.SUPABASE_ANON_KEY);
const endpoint=(config.SUPABASE_URL||'')+'/functions/v1/secure-invoice-access';
const $=id=>document.getElementById(id);
let accessToken='';
function msg(id,text,error=false){const el=$(id);el.textContent=text;el.style.color=error?'#ff9b9b':'';}
function phone(v){const d=String(v||'').replace(/\D/g,'');return /^[0-9]{8}$/.test(d)?'965'+d:/^965[0-9]{8}$/.test(d)?d:'';}
async function invoke(action,data){const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:config.SUPABASE_ANON_KEY,Authorization:'Bearer '+accessToken},body:JSON.stringify({action,...data}),cache:'no-store',credentials:'omit'});const b=await r.json().catch(()=>({}));if(!r.ok)throw Error(b.error||'تعذّر تنفيذ الطلب.');return b;}
async function init(){
 if(!client||!config.SUPABASE_URL||!config.SUPABASE_ANON_KEY){document.body.textContent='إعدادات الدخول غير متاحة.';return;}
 const {data:{session}}=await client.auth.getSession();
 if(!session){location.replace('/admin.html');return;}
 const {data:{user}}=await client.auth.getUser();
 if(user?.email?.toLowerCase()!=='info@greentaxikw.com'){document.body.textContent='غير مصرح بالدخول.';return;}
 accessToken=session.access_token;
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
$('staff-form').addEventListener('submit',async e=>{
 e.preventDefault();const btn=$('staff-button');btn.disabled=true;msg('staff-message','');
 try{const p=phone($('staff-phone').value);if(!p)throw Error('رقم الهاتف غير صحيح.');await invoke('assign_role',{role:$('staff-role').value,display_name:$('staff-name').value.trim(),phone:p});msg('staff-message','تم حفظ صفة الموظف ورقم الهاتف.');e.target.reset();}
 catch(err){msg('staff-message',err.message,true);}finally{btn.disabled=false;}
});
init().catch(err=>msg('issue-message',err.message,true));
})();