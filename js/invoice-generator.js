(() => {
'use strict';
const $=(id)=>document.getElementById(id);
const company='شركة روتانا الوطنية لتقديم خدمات المساعدة للزوار';
// A4 at 550 DPI. Layout coordinates remain unchanged; the physical export is sharper.
const RENDER_SCALE=4.547,A4_WIDTH=4547,A4_HEIGHT=6431;
const rentalPalette=Object.freeze({
 paper:'#F0F6F7',accent:'#123C50',skyline:'#F4D49B',text:'#193746',value:'#183141',
 rule:'#A4BEC4',gold:'#A77B42',schedule:'#DCECEE',scheduleDivider:'#A3BCC2',
 secondary:'#375A67',rowLight:'#FAFCFC',rowDeep:'#E8F1F3',footer:'#DCECEE'
});
const types={subscription:['فاتورة اشتراك نقل','TRANSPORT SUBSCRIPTION INVOICE','#e3edf0','#294956'],trip:['فاتورة رحلة / مشوار','TRIP INVOICE','#fbf2e4','#174731'],rental:['فاتورة تأجير سيارة مع سائق','CHAUFFEURED CAR RENTAL INVOICE',rentalPalette.paper,rentalPalette.accent]};
const common=[['number','رقم الفاتورة','text',true,80],['issue','تاريخ الإصدار','date'],['customer','اسم العميل / الجهة','customer-name',false,260],['customerGender','اللقب عند عدم كتابته ضمن الاسم (اختياري)','customer-gender'],['phone','رقم هاتف العميل','tel',false,30],['pickup','📍 نقطة الانطلاق (عربي / إنجليزي)','textarea',false,400],['destination','📍 الوجهة / نطاق التنقل (عربي / إنجليزي)','textarea',false,400],['vehicle','السيارة / نوع الخدمة (عربي / إنجليزي)','textarea',false,240]];
const extra={subscription:[['start','بداية الاشتراك','date'],['end','نهاية الاشتراك','date'],['stops','المحطات الوسيطة (بالترتيب)','route-stops',false,6000],['days','أيام التوصيل','route-pair',false,520],['pickupTime','🕐 التوقيت عند نقطة الانطلاق','time-flex',false,200],['destinationTime','🕐 التوقيت عند الوجهة / العودة، إن وجد','time-flex',false,300]],trip:[['start','تاريخ الرحلة','date'],['time','وقت الرحلة','time'],['passengers','إجمالي الركاب (شامل الأطفال)','number'],['children','منهم أطفال / عدد الأطفال','number'],['bags','عدد الحقائب','number']]};
const DAY=86400000;
function calendarDate(value){
 const ms=Date.parse(value+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==value)throw Error('راجع التاريخ المدخل.');
 return ms;
}
function clock(value){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))throw Error('راجع التوقيت المدخل.');
 const [h,m]=value.split(':').map(Number);return h*60+m;
}
// A duration can be quoted independently of dates. Missing dates are never invented.
function rentalSchedule(d){
 const daily=d.rentalKind==='daily',hourly=d.rentalKind==='hourly';
 if(!daily&&!hourly)return {end:'',endTime:'',count:''};
 const start=fmt(d.start)?calendarDate(d.start):null,last=daily&&fmt(d.end)?calendarDate(d.end):null;
 if(start!==null&&last!==null&&last<start)throw Error('آخر يوم للخدمة يسبق تاريخ البداية.');
 if(fmt(d.time))clock(d.time);if(daily&&fmt(d.endTime))clock(d.endTime);
 const raw=daily?d.quantity:d.duration;
 let count=fmt(raw)?Number(raw):daily&&start!==null&&last!==null?1+(last-start)/DAY:'';
 if(count!==''&&(!Number.isFinite(count)||count<=0||(daily?!Number.isSafeInteger(count):!Number.isSafeInteger(count*60))))throw Error(daily?'أدخل عدد أيام صحيحًا أكبر من صفر.':'أدخل عدد ساعات صحيحًا بالدقائق وأكبر من صفر.');
 let end=daily?fmt(d.end):'',endTime=daily?fmt(d.endTime):'';
 if(hourly&&start!==null&&fmt(d.time)&&count!==''){
  const finish=new Date(start+(clock(d.time)+count*60)*60000);
  if(!Number.isFinite(finish.getTime())||finish.getUTCFullYear()>9999)throw Error('راجع مدة التأجير.');
  const iso=finish.toISOString();end=iso.slice(0,10);endTime=iso.slice(11,16);
 }
 return {end,endTime,count};
}
const unitFields=(type,kind)=>type==='rental'&&kind==='hourly'?['سعر الساعة (د.ك)','عدد الساعات','Hourly Rate','Hours']:type==='rental'&&kind==='daily'?['سعر اليوم (د.ك)','عدد الأيام','Daily Rate','Days']:type==='subscription'&&kind==='weekly'?['سعر الأسبوع (د.ك)','عدد الأسابيع','Weekly Rate','Weeks']:type==='subscription'&&kind==='monthly'?['سعر الشهر (د.ك)','عدد الأشهر','Monthly Rate','Months']:type==='trip'?['سعر الرحلة الواحدة (د.ك)','عدد الرحلات','Trip Rate','Trips']:null;
const modeFor=d=>d.type==='rental'?d.rentalKind:d.type==='subscription'?d.subscriptionKind:'';
function quantityFor(d){
 if(d.type==='rental')return rentalSchedule(d).count;
 return fmt(d.quantity)?Number(d.quantity):'';
}
function calculatedGross(d){
 if(!unitFields(d.type,modeFor(d))||!fmt(d.unitPrice))return '';
 const q=quantityFor(d),price=Number(d.unitPrice);
 if(q===''||!Number.isFinite(q)||q<=0||!Number.isFinite(price)||price<0)return '';
 return (Math.round((price*q+Number.EPSILON)*1000)/1000).toFixed(3);
}
const moneyFils=v=>{const n=Number(v),f=Math.round(n*1000);return fmt(v)&&Number.isFinite(n)&&n>=0&&n<=999999&&Math.abs(n*1000-f)<.00001?f:null;};
const filsText=f=>(f/1000).toFixed(3);
function pricingSummary(d){
 const calculated=calculatedGross(d),raw=calculated!==''?calculated:fmt(d.baseAmount);
 const enabled=d.discountEnabled==='yes';
 if(!raw){if(enabled)throw Error('أدخل سعر الخدمة قبل الخصم، أو العدد وسعر الوحدة.');return {gross:'',discount:'',net:'',calculated:calculated!==''};}
 const gross=moneyFils(raw);if(gross===null)throw Error('راجع سعر الخدمة قبل الخصم.');
 if(!enabled)return {gross:filsText(gross),discount:'0.000',net:filsText(gross),calculated:calculated!==''};
 if(!['percent','fixed'].includes(d.discountKind))throw Error('اختر طريقة احتساب الخصم.');
 const value=moneyFils(d.discountValue);if(value===null||value<=0)throw Error('أدخل قيمة خصم صحيحة أكبر من صفر.');
 if(d.discountKind==='percent'&&value>100000)throw Error('نسبة الخصم لا تتجاوز 100%.');
 // Round the discount exactly once to the nearest Kuwaiti fils, then subtract it.
 const discount=d.discountKind==='percent'?Math.round(gross*value/100000):value;
 if(discount>gross)throw Error('لا يجوز أن يزيد الخصم على قيمة الخدمة قبل الخصم.');
 return {gross:filsText(gross),discount:filsText(discount),net:filsText(gross-discount),calculated:calculated!==''};
}
function calculatedTotal(d){return pricingSummary(d).net;}
function rentalFields(kind){
 if(!unitFields('rental',kind))return [['time','وقت الانطلاق','time'],['coverage','تفاصيل الباقة / الإضافات','textarea',false,300]];
 return [
  ['start',kind==='daily'?'أول يوم للخدمة':'تاريخ البداية','date'],
  ...(kind==='daily'?
   [['end','آخر يوم للخدمة (شامل)','date'],['time','بداية الخدمة يوميًا','time'],['endTime','نهاية الخدمة يوميًا','time']]:
   [['time','وقت الانطلاق','time']]),
  ['coverage','تفاصيل الباقة / الإضافات','textarea',false,300]
 ];
}
function invoiceFields(type,kind){
 const choice=type==='rental'?[['rentalKind','نوع التأجير مع سائق','rental-kind']]:type==='subscription'?[['subscriptionKind','نوع الاشتراك','subscription-kind']]:[];
 const unit=unitFields(type,kind);
 const pricing=unit?[[type==='rental'&&kind==='hourly'?'duration':'quantity',unit[1],'number'],['unitPrice',unit[0],'number']]:[];
 return [...choice,...commonFor(type),...(type==='rental'?rentalFields(kind):extra[type]),...pricing,...end];
}
const end=[['baseAmount','سعر الخدمة قبل الخصم (د.ك)','number'],['discountEnabled','هل يوجد خصم؟','discount-enabled'],['discountKind','طريقة احتساب الخصم','discount-kind'],['discountValue','قيمة الخصم','number'],['amount','المبلغ الإجمالي (د.ك)','number'],['status','حالة السداد','select'],['paid','المبلغ المدفوع (د.ك)','number'],['payment','طريقة الدفع','payment-method',false,80],['paymentDate','تاريخ السداد','date'],['notes','📝 ملاحظات تظهر للعميل (عربي أو إنجليزي)','textarea',false,1200]];
const statuses={unpaid:'غير مدفوعة',paid:'مدفوعة بالكامل',partial:'مدفوعة جزئيًا'};
const paymentMethods=Object.freeze(['نقدًا / Cash','رابط دفع / Payment Link','تحويل بنكي / Bank Transfer','بطاقة / Card']);
const cashGreeting='عميلنا العزيز، أهلًا بك في جرين توب روتانا 💐';
function isCash(value){
 const v=fmt(value).toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/\s+/g,' ');
 const aliases=['cash','كاش','نقد','نقدا','نقدي','نقدية','الدفع نقدا','الدفع كاش'];
 const parts=v.split(/[/|()]/).map(fmt).filter(Boolean);return parts.length>0&&parts.every(x=>aliases.includes(x));
}
function cashNotice(d){
 if(!isCash(d.payment)||!['unpaid','partial'].includes(d.status))return null;
 return [cashGreeting,'نرجو التكرم بسداد '+(d.status==='partial'?'باقي ':'')+'قيمة الخدمة نقدًا فور ركوب السيارة. شكرًا لتعاونكم.'];
}
// Native time controls open the device's own clock dialog. A free-text companion
// preserves existing exception/multiline schedules without forcing a time.
function clockValue(value){
 const v=fmt(value).replace(/[٠-٩]/g,n=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(n))).replace(/[۰-۹]/g,n=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(n)));
 const m=/^(\d{1,2}):(\d{2})\s*(AM|PM|ص|م)?$/i.exec(v);
 if(!m||Number(m[2])>59)return '';
 let h=Number(m[1]);if(m[3]){if(h<1||h>12)return '';h=h%12+(/^(PM|م)$/i.test(m[3])?12:0);}else if(h>23)return '';
 return String(h).padStart(2,'0')+':'+m[2];
}
function timeControl(id,withName=true){
 return '<input class="gen-native-time" id="gen-'+id+'" '+(withName?'name="'+id+'" ':'')+'type="time" step="60" autocomplete="off">';
}
const field=([id,label,type,required,max])=>{
 const fieldLabel='<label for="gen-'+id+(type==='time-flex'?'-picker':type==='route-pair'?'-ar':'')+'">'+label+(required?' *':'')+'</label>';
 let control;
 if(type==='rental-kind')control='<select id="gen-rentalKind" name="rentalKind"><option value="">بدون تحديد</option><option value="hourly">بالساعات</option><option value="daily">يومي</option></select>';
 else if(type==='customer-gender')control='<select id="gen-'+id+'" name="'+id+'"><option value="">بدون لقب إضافي</option><option value="male">السيد — Mr.</option><option value="mrs">السيدة — Mrs.</option><option value="female">الآنسة / السيدة — Ms.</option></select>';
 else if(type==='customer-name')control='<textarea id="gen-customer" name="customer" rows="2" dir="auto" maxlength="260" placeholder="اكتب الاسم بالعربية أو الإنجليزية، واللقب إن وجد"></textarea><label for="gen-customerEnglish">الاسم بالإنجليزية (يظهر في الفاتورة)</label><input id="gen-customerEnglish" name="customerEnglish" type="text" dir="ltr" maxlength="260" autocomplete="off" placeholder="يُقترح تلقائيًا ويمكن تصحيحه"><p class="gen-language-hint">راجع تهجئة الاسم كما يفضلها العميل؛ الألقاب تُختصر تلقائيًا.</p>';
 else if(type==='route-pair')control='<input type="hidden" id="gen-'+id+'" name="'+id+'"><textarea id="gen-'+id+'-ar" rows="2" dir="rtl" maxlength="'+Math.floor(max/2)+'" placeholder="اكتب بالعربية"></textarea><label for="gen-'+id+'-en">بالإنجليزية (اقتراح قابل للتعديل)</label><textarea id="gen-'+id+'-en" rows="2" dir="ltr" maxlength="'+Math.floor(max/2)+'"></textarea>';
 else if(type==='route-stops')control='<input type="hidden" id="gen-stops" name="stops"><div id="gen-stop-list"></div><button id="gen-add-stop" class="secondary-button gen-add-stop" type="button">+ إضافة محطة وسيطة</button><p class="gen-language-hint">اختر توقيتًا لكل محطة إن وجد؛ ستظهر جميع المحطات بالترتيب.</p>';
 else if(type==='subscription-kind')control='<select id="gen-'+id+'" name="'+id+'"><option value="">بدون تحديد</option><option value="weekly">أسبوعي</option><option value="monthly">شهري</option></select>';
 else if(type==='discount-enabled')control='<select id="gen-discountEnabled" name="discountEnabled"><option value="">لا يوجد خصم</option><option value="yes">يوجد خصم</option></select>';
 else if(type==='discount-kind')control='<select id="gen-discountKind" name="discountKind"><option value="percent">نسبة مئوية (%)</option><option value="fixed">مبلغ بالدينار الكويتي</option></select>';
 else if(type==='select')control='<select id="gen-'+id+'" name="'+id+'"><option value="">بدون تحديد</option><option value="unpaid">غير مدفوعة</option><option value="paid">مدفوعة بالكامل</option><option value="partial">مدفوعة جزئيًا</option></select>';
 else if(type==='payment-method')control='<select id="gen-payment" name="payment"><option value="">بدون تحديد</option>'+paymentMethods.map(method=>'<option value="'+method+'">'+method.split(' / ')[0]+(isCash(method)?' (كاش)':'')+'</option>').join('')+'<option value="__other__">طريقة أخرى</option></select><input id="gen-paymentOther" name="paymentOther" type="text" maxlength="80" aria-label="طريقة دفع أخرى" placeholder="اكتب طريقة الدفع" hidden disabled>';
 else if(type==='time-flex')control=timeControl(id+'-picker',false)+'<textarea id="gen-'+id+'" name="'+id+'" rows="2" dir="auto" maxlength="'+max+'" aria-label="تفاصيل '+label+'" placeholder="يمكنك كتابة الوقت أو الاستثناءات في سطر جديد"></textarea>';
 else if(type==='time')control='<input class="gen-native-time" id="gen-'+id+'" name="'+id+'" type="time" step="60" autocomplete="off">';
 else if(type==='textarea')control='<textarea id="gen-'+id+'" name="'+id+'" rows="3" dir="auto" '+(required?'required ':'')+'maxlength="'+max+'" placeholder="'+(id==='stops'?'اسم المحطة | Station name | 5:00 PM':id==='days'?'من الأحد إلى الخميس / Sunday to Thursday':'العربية ثم الإنجليزية في سطر جديد')+'"></textarea>';
 else if(id==='number')control='<input id="gen-number" name="number" type="text" readonly aria-readonly="true" dir="ltr" placeholder="يُحدد تلقائيًا" autocomplete="off">';
 else control='<input id="gen-'+id+'" name="'+id+'" type="'+type+'" '+(required?'required ':'')+(max?'maxlength="'+max+'" ':'')+(type==='number'?'min="0" step="'+(id==='duration'?'any':['amount','paid','unitPrice','baseAmount','discountValue'].includes(id)?'0.001':'1')+'" ':'')+(id==='amount'?'readonly aria-readonly="true" ':'')+'autocomplete="off">';
 return '<div class="field">'+fieldLabel+control+'</div>';
};
function dateToday(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function fmt(s){return String(s??'').trim();}
const subscriptionKinds={weekly:'أسبوعي / Weekly',monthly:'شهري / Monthly'};
const honorific=/^(?:Mr|Mrs|Ms|Miss|Dr|D|Eng|Prof|Capt|Rev|Sir|Madam|Mx)\.?(?=\s|$)/i;
const asciiDigits=v=>String(v??'').replace(/[٠-٩]/g,n=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(n))).replace(/[۰-۹]/g,n=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(n)));
const arKey=v=>fmt(v).normalize('NFKC').replace(/[\u064b-\u065f\u0670ـ]/g,'').replace(/[أإآٱ]/g,'ا');
const titles=[
 [/^(?:المهندسة|المهندس|مهندسة|مهندس|م\.)\s*/u,'Eng.'],
 [/^(?:الدكتورة|الدكتور|دكتورة|دكتور|د\.)\s*/u,'Dr.'],
 [/^(?:الاستاذة|الاستاذ|استاذة|استاذ|ا\.)\s*/u,'Mr.'],
 [/^(?:السيدة|سيدة)\s*/u,'Mrs.'],
 [/^(?:الانسة|انسة)\s*/u,'Ms.'],
 [/^(?:السيد)(?=\s|$)\s*/u,'Mr.'],
 [/^(?:الكابتن|كابتن)\s*/u,'Capt.']
];
const nameLexicon=Object.freeze({'محمد':'Mohamed','احمد':'Ahmed','محمود':'Mahmoud','ممدوح':'Mamdouh','مصطفى':'Mostafa','علي':'Ali','يوسف':'Yousef','طارق':'Tareq','الغريب':'Al-Ghareeb','العلي':'Al-Ali','عبدالله':'Abdullah','عبدالرحمن':'Abdulrahman','عبدالعزيز':'Abdulaziz','عبد':'Abd','الله':'Allah','الرحمن':'Al-Rahman','العزيز':'Al-Aziz','خالد':'Khaled','سالم':'Salem','فهد':'Fahad','ناصر':'Nasser','عبداللطيف':'Abdullatif','ابراهيم':'Ibrahim','اسماعيل':'Ismail','حسن':'Hassan','حسين':'Hussein','حمد':'Hamad','عبدالوهاب':'Abdulwahab','عمر':'Omar','عمرو':'Amr','سعد':'Saad','سعود':'Saud','سارة':'Sarah','مريم':'Maryam','فاطمة':'Fatima','نورة':'Noura','نورا':'Noura','عائشة':'Aisha','زينب':'Zainab','ريم':'Reem','هند':'Hind','لولوة':'Lulwa','الوزان':'Al-Wazzan','الكويت':'Kuwait','عبدالعال':'Abdel Aal','عبدالمحسن':'Abdulmohsen','عبدالكريم':'Abdulkarim','عبدالمجيد':'Abdulmajeed','عبدالحميد':'Abdulhamid','عبدالفتاح':'Abdulfattah','عبدالرزاق':'Abdulrazzaq','عبدالسلام':'Abdulsalam','محمدين':'Mohamedein','ياسين':'Yassin','يحيى':'Yahya','ايمن':'Ayman','ايهاب':'Ehab','مروان':'Marwan','معتز':'Moataz','كريم':'Karim','شريف':'Sherif','وليد':'Waleed','تامر':'Tamer','هاني':'Hany','عماد':'Emad','ماجد':'Majed','نايف':'Nayef','فيصل':'Faisal','بدر':'Bader','راشد':'Rashed','جاسم':'Jassim','جمال':'Jamal','رياض':'Riyadh','عبدالهادي':'Abdulhadi','مبارك':'Mubarak','منصور':'Mansour','سلطان':'Sultan','مشعل':'Mishal','خليفة':'Khalifa','حمدان':'Hamdan','غانم':'Ghanem','عادل':'Adel','سيد':'Sayed','سعيد':'Saeed','سيف':'Saif','حمزة':'Hamza','دلال':'Dalal','شيخة':'Sheikha','لطيفة':'Latifa','جواهر':'Jawaher','منى':'Mona','هبة':'Heba','دعاء':'Doaa','اسماء':'Asmaa','ايمان':'Eman','امل':'Amal','نوف':'Nouf','شهد':'Shahad','دانة':'Dana','فرح':'Farah','حصة':'Hessa','غادة':'Ghada','نهى':'Noha','رحمة':'Rahma','ملك':'Malak','علا':'Ola','ياسمين':'Yasmin'});
const letters={'ا':'a','ب':'b','ت':'t','ث':'th','ج':'j','ح':'h','خ':'kh','د':'d','ذ':'dh','ر':'r','ز':'z','س':'s','ش':'sh','ص':'s','ض':'d','ط':'t','ظ':'z','ع':'a','غ':'gh','ف':'f','ق':'q','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','و':'w','ي':'y','ى':'a','ة':'a','ء':'','ؤ':'w','ئ':'y','گ':'g','چ':'ch','پ':'p','ڤ':'v'};
function romanWord(word){
 const key=arKey(word);if(Object.hasOwn(nameLexicon,key))return nameLexicon[key];
 const prefix=key.startsWith('ال')&&key.length>3?'Al-':'',rest=prefix?key.slice(2):key;
 const latin=[...rest].map((ch,i)=>ch==='ي'&&i>0?'i':ch==='و'&&i>0?'ou':letters[ch]??ch).join('');
 return prefix+(latin[0]?.toUpperCase()||'')+latin.slice(1);
}
function romanize(value){return asciiDigits(arKey(value)).replace(/\p{Script=Arabic}+/gu,romanWord);}
function languagePair(value){
 const raw=asciiDigits(fmt(value)),parts=raw.split(/\n|\||\s+\/\s+/).map(fmt).filter(Boolean);
 const ar=parts.filter(v=>arabicScript.test(v)).join('\n'),en=parts.filter(v=>!arabicScript.test(v)).join('\n');
 return {ar,en};
}
function englishCustomer(name,gender='',override=''){
 const raw=fmt(name),pair=languagePair(raw);
 if(!raw)return '';
 const titleSource=arKey(pair.ar),titleMatch=titles.find(([pattern])=>pattern.test(titleSource));
 const title=titleMatch?(/^(?:الاستاذة|استاذة)/.test(titleSource)?'Ms.':titleMatch[1]):'';
 let value=fmt(override)||pair.en||romanize(titleMatch?titleSource.replace(titleMatch[0],''):titleSource);
 if(arabicScript.test(value))value=romanize(value);
 const chosen={male:'Mr.',mrs:'Mrs.',female:'Ms.'}[gender];
 if(value&&!honorific.test(value)&&(title||chosen))value=(title||chosen)+' '+value;
 return fmt(value);
}
const placeWords=Object.freeze({
 'مدرسة جون الكويت الابتدائية':'Kuwait Bay Primary School','مدرسة جون الكويت':'Kuwait Bay School','مدرسة الصفا المتوسطة':'Al-Safa Intermediate School','مدرسة الصفا':'Al-Safa School',
 'محافظة مبارك الكبير':'Mubarak Al-Kabeer Governorate','محافظة العاصمة':'Capital Governorate','محافظة حولي':'Hawalli Governorate','محافظة الفروانية':'Farwaniya Governorate','محافظة الاحمدي':'Ahmadi Governorate','محافظة الجهراء':'Jahra Governorate',
 'مطار الكويت الدولي':'Kuwait International Airport','مدينة الكويت':'Kuwait City','المسائل':'Al-Masayel','المسايل':'Al-Masayel','العدان':'Al-Adan','مشرف':'Mishref','الصباح السالم':'Sabah Al-Salem','صباح السالم':'Sabah Al-Salem','السالمية':'Salmiya','الفنطاس':'Fintas','السرة':'Al-Surra','الدعية':'Al-Daiya','الصفا':'Al-Safa','حولي':'Hawalli','المسيلة':'Messila','العارضية':'Ardiya','صباح الناصر':'Sabah Al-Nasser','سلوى':'Salwa','الرميثية':'Rumaithiya','بيان':'Bayan','الجابرية':'Jabriya','الفروانية':'Farwaniya','خيطان':'Khaitan','الفحيحيل':'Fahaheel','المنقف':'Mangaf','المهبولة':'Mahboula','ابو حليفة':'Abu Halifa','القرين':'Al-Qurain','العقيلة':'Al-Eqaila','القصور':'Al-Qusour','مبارك الكبير':'Mubarak Al-Kabeer','الزهراء':'Al-Zahra','حطين':'Hateen','السلام':'Al-Salam','الشهداء':'Al-Shuhada','الصديق':'Al-Siddeeq','الشويخ':'Shuwaikh','شرق':'Sharq','القبلة':'Qibla','المرقاب':'Mirqab','جليب الشيوخ':'Jleeb Al-Shuyoukh','الضجيج':'Al-Dajeej','صبحان':'Subhan','المنزل':'Home','البيت':'Home','المدرسة':'School',
 'محافظة':'Governorate','منطقة':'Area','قطعة':'Block','شارع':'Street','جادة':'Lane','طريق':'Road','منزل':'House','عمارة':'Building','برج':'Tower','مجمع':'Complex','الدور':'Floor','مدرسة':'School','الابتدائية':'Primary','المتوسطة':'Intermediate','الثانوية':'Secondary','للبنات':'Girls','للبنين':'Boys'
});
function suggestPlace(value){
 const raw=asciiDigits(arKey(value));if(!raw||!arabicScript.test(raw))return raw;
 let out=raw;
 for(const [ar,en] of Object.entries(placeWords).sort((a,b)=>b[0].length-a[0].length))out=out.replace(new RegExp('(?<![\\p{Script=Arabic}])'+ar+'(?![\\p{Script=Arabic}])','gu'),en);
 return romanize(out).replace(/\s+/g,' ').trim();
}
const dayWords={'الاحد':'Sunday','الاثنين':'Monday','الاثنان':'Monday','الثلاثاء':'Tuesday','الاربعاء':'Wednesday','الخميس':'Thursday','الجمعة':'Friday','السبت':'Saturday'};
function suggestDays(value){
 let v=arKey(value);if(!v)return '';
 v=v.replace(/يوميا/g,'Daily').replace(/كل يوم/g,'Every day').replace(/من\s+(?=ال)/g,'').replace(/الى|حتى/g,'to').replace(/و(?=ال(?:احد|اثنين|اثنان|ثلاثاء|اربعاء|خميس|جمعة|سبت))/g,'and ');
 for(const [ar,en] of Object.entries(dayWords))v=v.replaceAll(ar,en);
 v=v.replace(/\s+و\s+/g,' and ').replace(/،/g,',').trim();
 return arabicScript.test(v)?'':asciiDigits(v);
}
const vehicleWords={'سيارة مع سائق خاص':'Private car with chauffeur','سيارة مع سائق':'Car with chauffeur','سيارة صالون':'Sedan','صالون':'Sedan','سيارة عائلية':'Family car','سيارة فاخرة':'Luxury car'};
function suggestVehicle(value){return vehicleWords[arKey(value)]||'';}
function completePair(value,suggest){
 const {ar,en}=languagePair(value);return [ar,en||suggest(ar)].filter(Boolean).join('\n');
}
function stopRows(value){
 return fmt(value).split('\n').filter(fmt).map(line=>{
  const parts=line.split('|').map(fmt);
  if(parts.length===1)return {...languagePair(parts[0]),time:''};
  if(parts.length===2&&clockValue(parts[1]))return {...languagePair(parts[0]),time:displayTime(clockValue(parts[1]))};
  if(parts.length===2&&!arabicScript.test(parts[0])&&!arabicScript.test(parts[1]))return {ar:'',en:parts.join(' | '),time:''};
  const pair=languagePair(parts.slice(0,2).join('|'));const time=parts.slice(2).join(' | ');return {...pair,time:clockValue(time)?displayTime(clockValue(time)):time};
 });
}
function serializeStops(rows){return rows.filter(r=>fmt(r.ar)||fmt(r.en)||fmt(r.time)).map(r=>[fmt(r.ar).replace(/[\n|]/g,' '),fmt(r.en).replace(/[\n|]/g,' '),fmt(r.time).replace(/[\n|]/g,' ')].join(' | ')).join('\n');}
function completeStops(value){return serializeStops(stopRows(value).map(r=>({...r,en:r.en||suggestPlace(r.ar)})));}
// Keep the AM/PM time together when an Arabic weekday appears on the same line.
function routeTimeText(v){
 return /[\u0600-\u06ff]/.test(v)?'\u2067'+v.replace(/\b\d{1,2}:\d{2}(?:\s*[AP]M)?\b/gi,t=>'\u2066'+t+'\u2069')+'\u2069':v;
}

const arabicScript=/\p{Script=Arabic}/u,latinScript=/\p{Script=Latin}/u;
const bilingualFields=['pickup','destination','vehicle','days','coverage','payment'];
function bilingualValue(value){const v=fmt(value);return !v||!/[\p{L}]/u.test(v)||arabicScript.test(v)&&latinScript.test(v);}
// Language completeness is guidance, never a barrier to preview or approval.
function bilingualWarnings(input){
 const d=input,missing=[];
 const labels={customer:'اسم العميل',pickup:'نقطة الانطلاق',destination:'الوجهة',vehicle:'السيارة / الخدمة',days:'الأيام',coverage:'تفاصيل الباقة',payment:'طريقة الدفع'};
 for(const k of bilingualFields){
  if(k==='payment'&&d.payment==='__other__')continue;
  if(!bilingualValue(d[k]))missing.push(labels[k]);
 }
 if(d.payment==='__other__'&&!bilingualValue(d.paymentOther))missing.push('طريقة الدفع');
 if(fmt(d.stops)&&d.stops.split('\n').filter(fmt).some(line=>{const a=line.split('|');return a.length<2||!arabicScript.test(a[0])||!latinScript.test(a[1]);}))missing.push('المحطات الوسيطة');
 return missing;
}
function requireBilingual(input){return {...input};}
// Load licensed, versioned local font files before issuing a PDF. No third-party font service.
let typographyPromise;
function invoiceTypography(){
 if(typeof FontFace==='undefined'||!document.fonts)return Promise.resolve();
 if(!typographyPromise)typographyPromise=Promise.all([
  ['GT Arabic','/assets/fonts/gt-arabic-bold-v1.ttf'],
  ['GT Heading','/assets/fonts/gt-heading-bold-v1.ttf'],
  ['GT Mechanical','/assets/fonts/gt-mechanical-open-zero-v1.ttf']
 ].map(async ([family,url])=>{const face=new FontFace(family,'url('+url+')',{weight:'700'});await face.load();document.fonts.add(face);})).catch(e=>{typographyPromise=null;throw Error('تعذّر تحميل خطوط الفاتورة. أعد المحاولة.');});
 return typographyPromise;
}

const vehicleNotice='قد تتبدل السيارة أو الكابتن عند الأمور العارضة أو الطارئة فقط.';
function money(n){return Number(n).toFixed(3)+' K.D';}
function displayDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||'')?s.split('-').reverse().join('/'):s;}
function displayTime(s){const m=/^(\d{2}):(\d{2})$/.exec(s||'');return m?String(Number(m[1])%12||12).padStart(2,'0')+':'+m[2]+' '+(Number(m[1])<12?'AM':'PM'):s;}
function tripVehicle(d){const parts=s=>String(s||'').split('\n').map(t=>t.trim()).filter(Boolean);const v=parts(d.vehicle),q=parts(d.route);const ar=x=>x.filter(t=>/[\u0600-\u06ff]/.test(t)).join(' – '),en=x=>x.filter(t=>!/[\u0600-\u06ff]/.test(t)).join(' – ');return [[ar(v),ar(q)].filter(Boolean).join(' – '),[en(v),en(q)].filter(Boolean).join(' – ')].filter(Boolean).join('\n');}
const commonFor=type=>common.map(f=>{
 if(type==='trip'&&f[0]==='issue')return ['issue','تاريخ الحجز','date'];
 if(type==='trip'&&f[0]==='phone')return ['phone','رقم العميل','tel',false,30];
 if(type==='rental'&&f[0]==='destination')return ['destination','📍 نطاق التنقّل (عربي / إنجليزي)','textarea',false,400];
 if(type==='subscription'&&['pickup','destination'].includes(f[0]))return [f[0],f[0]==='pickup'?'📍 نقطة الانطلاق':'📍 الوجهة','route-pair',false,800];
 return f;
});
function validate(input){
 let d={...input};
 if(d.payment==='__other__')d.payment=fmt(d.paymentOther);
 if(isCash(d.payment))d.payment=paymentMethods[0];
 delete d.paymentOther;
 if(!Object.hasOwn(types,d.type))throw Error('اختر نوع الفاتورة.');
 const mode=modeFor(d),unit=unitFields(d.type,mode);
 if(d.type==='rental'&&mode&&!unit||d.type==='subscription'&&mode&&!unit)throw Error('راجع نوع الخدمة.');
 const active=invoiceFields(d.type,mode),allowed=new Set(active.map(f=>f[0]));
 // Ignore fields from a different service or mode even in older saved drafts.
 for(const key of ['rentalKind','subscriptionKind','duration','quantity','unitPrice','start','end','time','endTime','days','pickupTime','destinationTime','stops','coverage','passengers','children','bags'])if(!allowed.has(key))delete d[key];
 for(const [id,label,t,req,max] of active){
  if(req&&!fmt(d[id]))throw Error('أكمل '+label);
  if(max&&fmt(d[id]).length>max)throw Error('البيان طويل: '+label);
  if(t==='number'&&fmt(d[id])&&(!Number.isFinite(Number(d[id]))||Number(d[id])<0))throw Error('قيمة غير صحيحة: '+label);
  if(t==='date'&&fmt(d[id]))calendarDate(d[id]);
  if(t==='time'&&fmt(d[id]))clock(d[id]);
 }
 if(d.type==='trip'){
  // Older imported drafts used the customer's number as their internal name.
  if(fmt(d.customer)&&fmt(d.customer).replace(/^عميل\s*[—–-]\s*/,'').replace(/^\+965\s*/,'')===fmt(d.phone).replace(/^\+965\s*/,''))d.customer='';
  for(const id of ['passengers','children','bags'])if(fmt(d[id])&&!Number.isInteger(Number(d[id])))throw Error('أعداد الركاب والأطفال والحقائب غير صحيحة.');
  if(fmt(d.children)&&fmt(d.passengers)&&Number(d.children)>Number(d.passengers))throw Error('عدد الأطفال أكبر من إجمالي الركاب.');
 }
 if(fmt(d.customer)){d.customerOriginal=fmt(d.customerOriginal)||fmt(d.customer);d.customer=englishCustomer(d.customer,d.customerGender,d.customerEnglish);}
 delete d.customerEnglish;
 if(d.type==='subscription'){for(const id of ['pickup','destination'])d[id]=completePair(d[id],suggestPlace);d.days=completePair(d.days,suggestDays);d.stops=completeStops(d.stops);}
 if(fmt(d.vehicle)&&!bilingualValue(d.vehicle)){const pair=languagePair(d.vehicle),en=suggestVehicle(pair.ar);if(en)d.vehicle=[pair.ar,en].join('\n');}
 if(d.type==='subscription'&&fmt(d.start)&&fmt(d.end)&&d.end<d.start)throw Error('تاريخ نهاية الاشتراك يسبق البداية.');
 if(d.type==='rental')rentalSchedule(d);
 if(fmt(d.quantity)&&(!Number.isSafeInteger(Number(d.quantity))||Number(d.quantity)<=0))throw Error('أدخل عددًا صحيحًا أكبر من صفر.');
 const validMoney=v=>Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=999999&&Math.abs(Number(v)*1000-Math.round(Number(v)*1000))<0.00001;
 if(fmt(d.unitPrice)&&!validMoney(d.unitPrice))throw Error('سعر الوحدة غير صحيح.');
 if(d.automaticPricing===true||d.discountEnabled==='yes'){
  const totals=pricingSummary(d);d.amount=totals.net;d.amountManual=false;
  if(totals.gross!=='')d.baseAmount=Number(totals.gross);else delete d.baseAmount;
  if(d.discountEnabled==='yes'){d.discountValue=Number(d.discountValue);d.discountAmount=Number(totals.discount);}
  else{delete d.discountEnabled;delete d.discountKind;delete d.discountValue;delete d.discountAmount;}
 }else if(!fmt(d.amount)&&!d.amountManual)d.amount=calculatedTotal(d);
 if(fmt(d.amount)&&!validMoney(d.amount))throw Error('المبلغ الإجمالي غير صحيح.');
 if(fmt(d.status)&&!Object.hasOwn(statuses,d.status))throw Error('راجع حالة السداد.');
 if(d.status==='unpaid'){delete d.paid;delete d.paymentDate;}
 if(d.status!=='partial')delete d.paid;
 if(fmt(d.paid)&&(!validMoney(d.paid)||(fmt(d.amount)&&Number(d.paid)>Number(d.amount))))throw Error('راجع المبلغ المدفوع؛ لا يجوز أن يتجاوز الإجمالي.');
 if(fmt(d.amount))d.amount=Number(d.amount);else d.amount='';
 if(fmt(d.paid))d.paid=Number(d.paid);else d.paid='';
 if(d.status==='paid'&&fmt(d.amount))d.paid=d.amount;
 if(d.status==='unpaid')d.paid=0;
 return d;
}
// Local QR, version 4-L, byte mode, mask 0. No customer information sent to a QR service.
function qrMatrix(value){
 const bytes=new TextEncoder().encode(value);if(bytes.length>78)throw Error('رابط الفاتورة أطول من سعة الرمز.');
 const bits=[];const put=(x,n)=>{for(let i=n-1;i>=0;i--)bits.push((x>>>i)&1);};put(4,4);put(bytes.length,8);for(const b of bytes)put(b,8);put(0,Math.min(4,640-bits.length));while(bits.length%8)bits.push(0);let data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));for(let i=0;data.length<80;i++)data.push(i%2?17:236);
 const mul=(x,y)=>{let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11d);z^=((y>>>i)&1)*x;}return z;};let poly=[1],root=1;for(let i=0;i<20;i++){const p=Array(poly.length+1).fill(0);poly.forEach((x,j)=>{p[j]^=x;p[j+1]^=mul(x,root)});poly=p;root=mul(root,2);}
 let ecc=Array(20).fill(0);for(const b of data){const factor=b^ecc.shift();ecc.push(0);for(let j=0;j<20;j++)ecc[j]^=mul(poly[j+1],factor);}
 const code=[...data,...ecc].flatMap(x=>Array.from({length:8},(_,i)=>(x>>>(7-i))&1));
 const n=33,m=Array.from({length:n},()=>Array(n).fill(0)),reserved=Array.from({length:n},()=>Array(n).fill(false));const set=(x,y,b)=>{if(x>=0&&y>=0&&x<n&&y<n){m[y][x]=b?1:0;reserved[y][x]=true;}};
 for(const [cx,cy] of [[3,3],[n-4,3],[3,n-4]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy));set(cx+dx,cy+dy,d!==2&&d!==4);}
 for(let i=8;i<n-8;i++){set(i,6,i%2===0);set(6,i,i%2===0);}for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)set(26+x,26+y,Math.max(Math.abs(x),Math.abs(y))!==1);
 let format=8,rem=format;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);format=((format<<10)|rem)^0x5412;const bit=i=>(format>>>i)&1;
 for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));for(let i=0;i<8;i++)set(n-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,n-15+i,bit(i));set(8,n-8,1);
 let k=0;for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<n;vert++){const y=((right+1)&2)===0?n-1-vert:vert;for(let j=0;j<2;j++){const x=right-j;if(!reserved[y][x])m[y][x]=(code[k++]||0)^((x+y)%2===0?1:0);}}}return m;
}
function renderQr(ctx,link,x,y,scale){const m=qrMatrix(link);ctx.fillStyle='#fff';ctx.fillRect(x,y,(m.length+8)*scale,(m.length+8)*scale);ctx.fillStyle='#111';m.forEach((r,j)=>r.forEach((b,i)=>{if(b)ctx.fillRect(x+(i+4)*scale,y+(j+4)*scale,scale,scale);}));}
// Subscription title stays centered below the skyline, in the approved bronze.
const subscriptionPalette=Object.freeze({
 skyline:'#F6C574',divider:'#D3EDF8',title:'#68451c',deep:'#ADC6D5',light:'#E1EDF4',route:'#C6DCE8',rule:'#829FAF'
});
function invoiceImage(src,error) {
 return new Promise((resolve,reject)=>{
  const image=new Image();
  image.onload=()=>resolve(image);
  image.onerror=()=>reject(Error(error));
  image.src=src;
 });
}
let skylinePromise;
function skylineMask(){
 if(!skylinePromise){
  skylinePromise=invoiceImage('/assets/kuwait-skyline-v1.webp','تعذّر تحميل لوحة الكويت. أعد المعاينة قبل الإصدار.').then(image=>{
   // Extract the warm strokes once at native resolution, excluding the charcoal paper.
   const mask=document.createElement('canvas');
   mask.width=image.naturalWidth;mask.height=image.naturalHeight;
   const ctx=mask.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(image,0,0);
   const pixels=ctx.getImageData(0,0,mask.width,mask.height),rgba=pixels.data;
   for(let i=0;i<rgba.length;i+=4){
    const intensity=(rgba[i]+rgba[i+1])/2;
    rgba[i+3]=Math.max(0,Math.min(255,(intensity-44)*2.35));
   }
   ctx.putImageData(pixels,0,0);
   return mask;
  }).catch(err=>{skylinePromise=undefined;throw err;});
 }
 return skylinePromise;
}
function drawSkyline(ctx,mask,x,y,width,h,ink){
 const stamp=document.createElement('canvas');
 stamp.width=Math.round(RENDER_SCALE*width);stamp.height=Math.round(stamp.width*mask.height/mask.width);
 const brush=stamp.getContext('2d');
 brush.imageSmoothingQuality='high';
 brush.drawImage(mask,0,0,stamp.width,stamp.height);
 brush.globalCompositeOperation='source-in';
 brush.fillStyle=ink;brush.fillRect(0,0,stamp.width,stamp.height);
 ctx.drawImage(stamp,x+6,y+(h-stamp.height/RENDER_SCALE)/2+1,width,stamp.height/RENDER_SCALE);
}
function drawSubscriptionHeader(ctx,logo,mask,accent,markPanel,kind){
 const x=16,y=14,w=968,h=96;
 ctx.save();
 ctx.fillStyle=accent;ctx.fillRect(x,y,w,h);
 markPanel(x,y,w,h,true);
 drawSkyline(ctx,mask,x,y,240,h,subscriptionPalette.skyline);
 ctx.drawImage(logo,869,15,100,100);
 ctx.fillStyle='#F8E8CC';ctx.textAlign='right';
 ctx.direction='ltr';ctx.font='bold 39px Arial, sans-serif';
 ctx.fillText('GreenTop_Rotana',862,57,587);
 ctx.direction='rtl';ctx.font='bold 25px Arial, sans-serif';
 ctx.fillText(company,862,94,587);
 ctx.fillStyle=subscriptionPalette.divider;ctx.fillRect(x,y+h-2,w,2);
  ctx.textAlign='center';ctx.fillStyle=subscriptionPalette.title;
  ctx.direction='rtl';ctx.font='bold 32px Arial, sans-serif';
  ctx.fillText(kind==='weekly'?'فاتورة اشتراك أسبوعي':kind==='monthly'?'فاتورة اشتراك شهري':'فاتورة اشتراك نقل',500,143);
  ctx.direction='ltr';ctx.font='bold 22px Arial, sans-serif';
  ctx.fillText(kind==='weekly'?'WEEKLY SUBSCRIPTION INVOICE':kind==='monthly'?'MONTHLY SUBSCRIPTION INVOICE':'TRANSPORT SUBSCRIPTION INVOICE',500,170);
 ctx.restore();
}
const headerInks=Object.freeze({trip:'#F7D28A',subscription:subscriptionPalette.skyline,rental:rentalPalette.skyline});
function drawKuwaitHeader(ctx,d,logo,mask,heading,en,accent,markPanel){
 if(d.type==='subscription')return drawSubscriptionHeader(ctx,logo,mask,accent,markPanel,d.subscriptionKind);
 const compact=d.type==='trip';
 const ink=headerInks[d.type];
 const x=compact?48:16,y=compact?48:14,w=1000-x*2,h=compact?122:174;
 ctx.save();
 ctx.fillStyle=accent;ctx.fillRect(x,y,w,h);
 if(!compact)markPanel(x,y,w,h,true);
 const width=compact?294:386;
 drawSkyline(ctx,mask,x,y,width,h,ink);
 const edge=x+w-15,logoSize=compact?91:100;
 ctx.drawImage(logo,edge-logoSize,y+1,logoSize,logoSize);
 const right=edge-logoSize-7,left=x+width+19;
 function title(s,px,base,size,color,rtl=false){
  ctx.direction=rtl?'rtl':'ltr';ctx.textAlign='right';
  ctx.font='bold '+size+'px Arial, sans-serif';ctx.fillStyle=color;
  ctx.fillText(s,px,y+base,px-left);
 }
 title('GreenTop_Rotana',right,compact?36:43,compact?35:39,ink);
 title(company,right,compact?69:80,compact?24:25,'#F8E8CC',true);
 ctx.fillStyle=ink;
 ctx.fillRect(x,y+h-2,w,2);
 if(compact){
  title('E.invoice',right,107,30,ink);
 }else{
  ctx.globalAlpha=.6;ctx.fillRect(left,y+94,edge-left-14,1);ctx.globalAlpha=1;
  title(heading,edge-14,132,31,'#FFF7EA',true);
  title(en,edge-14,160,20,ink);
 }
 ctx.restore();
}
// Approved v6: lime paid seal, royal burgundy incomplete seal with crimson neon halo.
const paymentSealPalettes=Object.freeze({
 paid:Object.freeze({glow:'#36D43B',outer:'#BDFF53',edge:'#74E62E',face1:'#E2FF89',face2:'#7BEA3F',ink:'#12351D',rim:'#336F1D'}),
 incomplete:Object.freeze({glow:'#FF001E',neon:'#FF1832',light:'#FFD0B1',edge:'#9C152B',face1:'#760D29',face2:'#390616',ink:'#FFF0DD',line:'#FFC7A5',depth:'#4D061C'})
});
function drawPaymentSeal(c,x,y,status,scale=1){
 const paid=status==='paid';
 if(!paid&&!['unpaid','partial'].includes(status))return;
 const p=paid?paymentSealPalettes.paid:paymentSealPalettes.incomplete;
 c.save();c.translate(x,y);c.scale(scale,scale);
 if(paid){
  // Preserve the approved green seal, with a crisp dark-green face and outer glow.
  const halo=c.createRadialGradient(0,0,48,0,0,78);
  halo.addColorStop(0,p.glow+'D9');halo.addColorStop(.58,p.glow+'85');halo.addColorStop(.79,p.glow+'3A');halo.addColorStop(1,p.glow+'00');
  c.fillStyle=halo;c.beginPath();c.arc(0,0,78,0,Math.PI*2);c.fill();
  c.beginPath();
  for(let i=0;i<=512;i++){const a=i/512*Math.PI*2,r=63+2*Math.cos(30*a),px=Math.cos(a)*r,py=Math.sin(a)*r;i?c.lineTo(px,py):c.moveTo(px,py);}
  c.closePath();c.fillStyle=p.edge;c.fill();c.strokeStyle=p.outer;c.lineWidth=1.6;c.stroke();
  const face=c.createLinearGradient(0,-54,0,54);face.addColorStop(0,p.face1);face.addColorStop(1,p.face2);
  c.fillStyle=face;c.beginPath();c.arc(0,0,55,0,Math.PI*2);c.fill();
  c.strokeStyle=p.rim;c.lineWidth=2.2;c.stroke();c.strokeStyle=p.outer;c.lineWidth=1.2;c.beginPath();c.arc(0,0,50,0,Math.PI*2);c.stroke();
 }else{
  // Royal burgundy coin silhouette (option 2) with option 4's double crimson outer bloom.
  const halo=c.createRadialGradient(0,0,39,0,0,96);
  halo.addColorStop(0,p.glow+'FF');halo.addColorStop(.42,p.glow+'E8');halo.addColorStop(.62,p.glow+'92');halo.addColorStop(.79,p.glow+'40');halo.addColorStop(1,p.glow+'00');
  c.fillStyle=halo;c.beginPath();c.arc(0,0,96,0,Math.PI*2);c.fill();
  const halo2=c.createRadialGradient(0,0,52,0,0,80);
  halo2.addColorStop(0,p.neon+'99');halo2.addColorStop(.65,p.neon+'8A');halo2.addColorStop(1,p.neon+'00');
  c.fillStyle=halo2;c.beginPath();c.arc(0,0,80,0,Math.PI*2);c.fill();
  c.beginPath();
  for(let i=0;i<=720;i++){const a=i/720*Math.PI*2,r=62.5+1.6*Math.cos(54*a),px=Math.cos(a)*r,py=Math.sin(a)*r;i?c.lineTo(px,py):c.moveTo(px,py);}
  c.closePath();const edge=c.createLinearGradient(0,-65,0,65);edge.addColorStop(0,p.light);edge.addColorStop(.18,p.neon);edge.addColorStop(.65,p.edge);edge.addColorStop(1,p.neon);c.fillStyle=edge;c.fill();c.strokeStyle=p.light;c.lineWidth=1.45;c.stroke();
  const ring=(r,color,width)=>{c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=width;c.stroke();};
  ring(58,p.depth,2.3);
  const face=c.createLinearGradient(0,-54.5,0,54.5);face.addColorStop(0,p.face1);face.addColorStop(1,p.face2);
  c.fillStyle=face;c.beginPath();c.arc(0,0,54.5,0,Math.PI*2);c.fill();ring(53.7,p.line,1.8);ring(49.8,p.line,.65);
  for(let i=0;i<48;i++){const a=i*Math.PI/24;c.beginPath();c.moveTo(Math.cos(a)*59.1,Math.sin(a)*59.1);c.lineTo(Math.cos(a)*61.2,Math.sin(a)*61.2);c.strokeStyle=p.light+'C0';c.lineWidth=.8;c.stroke();}
 }
 // Lettering stays in English and never receives blur; actual status is bilingual beside the seal.
 c.strokeStyle=p.ink;c.fillStyle=p.ink;c.lineCap='round';c.lineJoin='round';c.lineWidth=5.5;
 if(paid){c.beginPath();c.moveTo(-14,-30);c.lineTo(-4,-20);c.lineTo(17,-42);c.stroke();}
 else{c.beginPath();c.moveTo(0,-42);c.lineTo(0,-25);c.stroke();c.beginPath();c.arc(0,-18,2.8,0,Math.PI*2);c.fill();}
 c.textAlign='center';c.direction='ltr';
 if(paid){c.font='bold 22px Arial, sans-serif';c.fillText('PAID IN',0,7,85);c.font='bold 25px Arial, sans-serif';c.fillText('FULL',0,31,80);}
 else{c.font='bold 20px Arial, sans-serif';c.fillText('NOT PAID',0,7,89);c.font='bold 22px Arial, sans-serif';c.fillText('IN FULL',0,31,80);}
 c.restore();
}
async function renderInvoice(d,link){
 await invoiceTypography();
 const notice=cashNotice(d),noticeSpace=notice?100:0;
 const thinData=d.serviceVariant==='courier'&&d.thinData===true;
 const discountBreakdown=d.serviceVariant==='courier'&&d.discountBreakdown&&d.status!=='partial'?d.discountBreakdown:null;
 const computedDiscount=d.discountEnabled==='yes'?pricingSummary(d):null;
 const discountCompact=!!computedDiscount;
 const [baseTitle,baseEn,bg,accent]=types[d.type];const title=d.serviceVariant==='courier'?'فاتورة تأجير سيارة مع سائق (خدمة البريد السريع)':baseTitle,en=d.serviceVariant==='courier'?'CHAUFFEURED CAR RENTAL INVOICE (EXPRESS COURIER)':baseEn;const sub=d.type==='subscription',rental=d.type==='rental',fullPage=sub||rental;
 const trip=d.type==='trip'||fullPage,textInk=rental?rentalPalette.text:'#24311f',bodyInk=rental?rentalPalette.value:'#16385F',secondaryInk='#243D30';const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=2400;let c=canvas.getContext('2d');
 const font=(size,bold=false)=>{c.font=(bold?'bold ':'')+size+'px Arial, sans-serif';};
 function text(s,x,y,size,color,align='right',bold=false){font(size,bold);c.fillStyle=trip&&color==='#fff'?'#F8E8CC':color;c.textAlign=align;c.direction=align==='right'?'rtl':'ltr';if(trip&&color==='#fff'){c.save();c.strokeStyle='#F8E8CC';c.shadowColor='#55624c';c.shadowOffsetY=.35;c.shadowBlur=0;c.lineWidth=.85;c.lineJoin='round';c.strokeText(String(s),x,y);c.restore();}c.fillText(String(s),x,y);}
 function lines(s,max,size,bold=false){font(size,bold);let out=[];for(const paragraph of String(s).split('\n')){let line='';for(const word of paragraph.split(/\s+/)){const candidate=line?line+' '+word:word;if(c.measureText(candidate).width<=max){line=candidate;continue;}if(line)out.push(line);line='';let part='';for(const ch of word){if(c.measureText(part+ch).width>max){out.push(part);part=ch;}else part+=ch;}line=part;}if(line)out.push(line);}return out.length?out:['—'];}

 function headingText(s,x,y,maxSize,color,align='center',maxWidth=220){
  const ar=/\p{Script=Arabic}/u.test(s),family=ar?'GT Arabic, GT Heading, Arial, sans-serif':'GT Heading, Arial, sans-serif';
  c.save();c.font='bold '+maxSize+'px '+family;
  const size=Math.min(maxSize,maxWidth*maxSize/Math.max(1,c.measureText(s).width));
  c.font='bold '+size+'px '+family;c.direction=ar?'rtl':'ltr';c.textAlign=align;c.textBaseline='alphabetic';
  c.fillStyle=color;c.strokeStyle=color;c.lineWidth=.55;c.lineJoin='round';c.strokeText(s,x,y);c.fillText(s,x,y);c.restore();
 }
 function valueText(s,x,y,size,color,align='center',maxWidth=435){
  s=String(s);if(!s.trim())return;
  const rtl=/\p{Script=Arabic}/u.test(s), density=5;
  const fontSize=size*(rtl?1.09:1.12);
  const face='bold '+fontSize+'px '+(rtl?'GT Arabic, GT Mechanical, Arial, sans-serif':'GT Mechanical, Arial, sans-serif');
  const mask=document.createElement('canvas');mask.width=Math.ceil((maxWidth+20)*density);mask.height=Math.ceil((fontSize*2+12)*density);
  const mc=mask.getContext('2d');mc.scale(density,density);mc.font=face;mc.textAlign='left';mc.direction=rtl?'rtl':'ltr';mc.textBaseline='alphabetic';
  const width=mc.measureText(s).width,factor=Math.min(1.13,maxWidth/Math.max(1,width)),baseline=fontSize*1.48+4,left=10+(maxWidth-width*factor)/2;
  mc.save();mc.translate(left,0);mc.scale(factor,1);mc.fillStyle=color;mc.strokeStyle=color;mc.lineWidth=.32;mc.lineJoin='round';if(!thinData)mc.strokeText(s,0,baseline);mc.fillText(s,0,baseline);
  mc.globalCompositeOperation='destination-out';mc.fillStyle='#000';
  if(thinData){mc.lineWidth=.78;mc.strokeStyle='#000';mc.strokeText(s,0,baseline);}
  const notch=thinData?Math.max(.9,Math.min(1.25,fontSize*.04)):Math.max(1.25,Math.min(1.65,fontSize*.047));
  if(rtl){
   // Guard complete numeric runs, including Arabic-Indic digits. For mixed-direction
   // strings, do not risk notching a numeric run whose visual order is ambiguous.
   if(!/\p{N}/u.test(s)||!/\p{Script=Latin}/u.test(s)){
    const protectedRuns=[...s.matchAll(/[\p{N}.,:/+–-]+/gu)].filter(m=>/\p{N}/u.test(m[0])).map(m=>[
      width-mc.measureText(s.slice(0,m.index+m[0].length)).width-3,
      width-mc.measureText(s.slice(0,m.index)).width+3
    ]);
    for(let px=1,i=0;px<width-1;px+=11.1,i++)if(!protectedRuns.some(([l,r])=>px<r&&px+8.5>l))mc.fillRect(px,baseline-fontSize*(i%3===0?.30:.23),8.5,notch);
   }
  }else{
   let offset=0;for(const [i,ch] of [...s].entries()){
    const w=mc.measureText(ch).width;if(/\p{L}/u.test(ch))mc.fillRect(offset+.5,baseline-fontSize*(i%3===0?.45:.37),Math.max(0,w-1),notch);offset+=w;
   }
  }
  mc.restore();const w=mask.width/density,h=mask.height/density;
  const target=align==='right'?x-maxWidth/2:align==='left'?x+maxWidth/2:x;
  c.drawImage(mask,target-w/2,y-baseline,w,h);
  // Release row-sized temporary surfaces immediately, important on mobile at 550 DPI.
  mask.width=1;mask.height=1;
 }

 const labels={number:['رقم الفاتورة','Invoice No.'],issue:['تاريخ الإصدار','Issue Date'],customer:['العميل','Customer'],phone:['رقم الهاتف','Phone'],pickup:['الانطلاق','Pickup'],destination:['الوجهة','Destination'],vehicle:['السيارة','Vehicle'],start:d.type==='trip'?['تاريخ الرحلة','Trip Date']:['تاريخ البداية','Start Date'],end:['تاريخ النهاية','End Date'],days:['أيام التوصيل','Service Days'],schedule:['مواعيد التوصيل','Schedule'],time:['وقت الانطلاق','Pickup Time'],passengers:['الركاب','Passengers'],children:['منهم أطفال','Children included'],bags:['الحقائب','Luggage'],route:['نوع الرحلة','Trip Details'],duration:['مدة التأجير','Duration'],coverage:['تفاصيل الباقة','Package Details'],paid:['المبلغ المدفوع','Paid Amount'],payment:['طريقة الدفع','Payment Method'],paymentDate:['تاريخ السداد','Payment Date'],notes:['ملاحظات','Notes']};
 if(trip){labels.issue=['تاريخ الحجز','Booking Date'];labels.phone=['رقم العميل','Client No.'];labels.start=['التاريخ والوقت','Date & Time'];labels.pickup=['نقطة الانطلاق','Pickup Point'];}
 const unit=unitFields(d.type,modeFor(d)),qty=quantityFor(d);const ids=fullPage?[]:['number','issue','customer','phone','start','time','pickup','destination','vehicle',...extra[d.type].map(x=>x[0]).filter(x=>!['start','time'].includes(x)),'quantity','unitPrice',...(d.status==='partial'?['paid']:[]),'payment','paymentDate','notes'];
 const printable={...d};if(unit){labels.quantity=[unit[1],unit[3]];labels.unitPrice=[unit[0],unit[2]];if(fmt(d.unitPrice))printable.unitPrice=money(d.unitPrice);if(fmt(qty))printable.quantity=qty;}
 if(!fullPage){if(fmt(d.children))labels.children=['عدد الأطفال','Children'];if(fmt(d.route))printable.vehicle=tripVehicle(d);if(d.status==='partial'&&fmt(d.paid))printable.paid=money(d.paid);
 printable.start=[fmt(d.start)?displayDate(d.start):'',fmt(d.time)?displayTime(d.time):''].filter(Boolean).join('\n');}
 const labelRows=ids.filter(id=>!['time','route'].includes(id)&&fmt(printable[id])&&!(id==='paymentDate'&&d.status==='unpaid')).map(id=>[id,...labels[id],id==='start'?printable.start:['issue','end','paymentDate'].includes(id)?displayDate(d[id]):printable[id]]);
 const rowTop=trip?175:300,bodySize=trip?28:25,bodyWidth=trip?435:435,lineStep=trip?34:34;const rowInfo=labelRows.map(([id,label,en,value])=>({id,label,en,value:lines(String(value),bodyWidth,bodySize,true)}));const baseRowHeight=r=>trip?Math.max(44,r.value.length*lineStep+12):Math.max(58,r.value.length*34+22);
 const a4Height=1414.5,baseSum=rowInfo.reduce((s,r)=>s+baseRowHeight(r),0),naturalHeight=rowTop+baseSum+(trip?568:860)+noticeSpace;
 // Fill the A4 sheet naturally: extra height is distributed through the rows, not blank outer bands.
 const rowExtra=trip?Math.max(0,a4Height-naturalHeight)/Math.max(1,rowInfo.length):0;
 const tripBodyBottom=a4Height-568-noticeSpace;
 const tripBodyScale=!fullPage&&trip?Math.min(1,(tripBodyBottom-rowTop)/Math.max(1,baseSum)):1;
 if(tripBodyScale<.58)throw Error('التفاصيل أطول من صفحة A4 واحدة. اختصر الملاحظات دون حذف البيانات الأساسية.');
 const rowHeight=r=>baseRowHeight(r)+rowExtra;
 const sum=rowInfo.reduce((s,r)=>s+rowHeight(r),0),height=trip?a4Height:rowTop+sum+860+noticeSpace;
 // Render directly onto one full-quality A4 canvas. This avoids allocating two
 // 550-DPI page-sized surfaces on mobile, even if long details need scaling.
 const pageScale=trip?Math.min(A4_WIDTH/1000,A4_HEIGHT/height):RENDER_SCALE;
 const pageX=trip?(A4_WIDTH-1000*pageScale)/2:0;
 const pageY=trip?(A4_HEIGHT-height*pageScale)/2:0;
 canvas.width=A4_WIDTH;canvas.height=trip?A4_HEIGHT:Math.round(height*RENDER_SCALE);
 c=canvas.getContext('2d');c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
 c.fillStyle=bg;c.fillRect(0,0,canvas.width,canvas.height);
 c.translate(pageX,pageY);c.scale(pageScale,pageScale);
 c.fillStyle=bg;c.fillRect(0,0,1000,height);c.strokeStyle=accent;c.lineWidth=4;if(!trip)c.strokeRect(22,22,956,height-44);

 const [logo,skyline]=await Promise.all([
  invoiceImage('/assets/green-top-logo.webp','تعذّر تحميل شعار الشركة.'),skylineMask()
 ]);
 let subscriptionMark;
 function markPanel(x,y,w,h,dark=false,radius=0){
  // Clip in the current panel coordinates, then draw in page coordinates.
  // This keeps the crest aligned across compressed rows, the fee and the footer.
  c.save();c.beginPath();c.roundRect(x,y,w,h,radius);c.clip();
  c.setTransform(pageScale,0,0,pageScale,pageX,pageY);c.globalAlpha=dark ? .085 : .11;
  c.drawImage(dark?subscriptionMark.light:subscriptionMark.ink,15,12,970,height-24);
  c.restore();
 }
 if(trip){
  c.save();c.translate(0,rowTop);c.scale(1,tripBodyScale);c.translate(0,-rowTop);
  let rowY=rowTop;for(const [i,row] of rowInfo.entries()){const rh=rowHeight(row);c.fillStyle=d.type==='trip'?(i%2?'#FFF3DA':'#EFDEB5'):(i%2?'#fffdf7':'#fdfaf0');c.fillRect(48,rowY,904,rh-4);rowY+=rh;}
  c.restore();
  const wm=document.createElement('canvas');wm.width=530;wm.height=530;
  const wc=wm.getContext('2d',{willReadFrequently:true});
  wc.drawImage(logo,logo.naturalWidth*100/720,logo.naturalHeight*65/720,logo.naturalWidth*530/720,logo.naturalHeight*530/720,0,0,530,530);
  const mask=wc.getImageData(0,0,530,530),p=mask.data;
  for(let i=0;i<p.length;i+=4){const lum=.2126*p[i]+.7152*p[i+1]+.0722*p[i+2];const alpha=Math.max(0,Math.min(1,(lum-38)/115));p[i]=p[i+1]=p[i+2]=40;p[i+3]=Math.round(p[i+3]*alpha);}
  wc.putImageData(mask,0,0);
  if(fullPage){
   const light=document.createElement('canvas');light.width=light.height=530;
   const lc=light.getContext('2d');lc.drawImage(wm,0,0);
   lc.globalCompositeOperation='source-in';lc.fillStyle='#fff';lc.fillRect(0,0,530,530);
   subscriptionMark={ink:wm,light};
   markPanel(0,0,1000,height);
  }else{
   c.save();c.beginPath();c.rect(44,132,912,height-165);c.clip();c.globalAlpha=.055;
   c.drawImage(wm,45,132,910,height-165);c.restore();
  }
 }
 drawKuwaitHeader(c,d,logo,skyline,title,en,accent,markPanel);
 // Compact vector pictograms are embedded in every template, independent of emoji font support.
 function rowIcon(id,x,y){c.save();c.translate(x,y);c.lineJoin='round';c.lineCap='round';c.lineWidth=1.7;c.strokeStyle=accent;c.fillStyle=accent;
 if(id==='pickup'||id==='destination'){c.fillStyle=id==='pickup'?'#c6443d':'#367b50';c.beginPath();c.moveTo(0,11);c.bezierCurveTo(-4,4,-9,-1,-9,-6);c.arc(0,-6,9,Math.PI,0);c.bezierCurveTo(9,-1,4,4,0,11);c.fill();c.fillStyle='#fff';c.beginPath();c.arc(0,-6,3.1,0,Math.PI*2);c.fill();}
 else if(id==='notes'){c.fillStyle='#c69741';c.beginPath();c.roundRect(-8,-10,15,20,2);c.fill();c.strokeStyle='#fff';for(const k of [-5,0,5]){c.beginPath();c.moveTo(-5,k);c.lineTo(3,k);c.stroke();}c.strokeStyle='#775123';c.lineWidth=3;c.beginPath();c.moveTo(2,5);c.lineTo(10,-4);c.stroke();}
 else if(id==='passengers'||id==='children'||id==='customer'){c.fillStyle=id==='children'?'#ba8034':accent;c.beginPath();c.arc(-3,-5,3.6,0,Math.PI*2);c.fill();c.beginPath();c.arc(5,-4,3,0,Math.PI*2);c.fill();c.beginPath();c.roundRect(-9,0,11,10,4);c.roundRect(3,0,7,9,3);c.fill();}
 else if(id==='bags'){c.fillStyle='#9b743e';c.beginPath();c.roundRect(-8,-5,16,15,2);c.fill();c.strokeStyle='#9b743e';c.beginPath();c.roundRect(-3,-10,6,6,2);c.stroke();c.fillStyle='#fff';c.fillRect(-5,-4,2,12);c.fillRect(3,-4,2,12);}
 else if(id==='vehicle'||id==='route'){c.fillStyle='#b48a39';c.beginPath();c.roundRect(-10,-2,20,10,3);c.fill();c.beginPath();c.moveTo(-7,-2);c.lineTo(-4,-8);c.lineTo(4,-8);c.lineTo(7,-2);c.fill();c.fillStyle='#fff';c.fillRect(-4,-6,8,4);c.fillStyle='#333';for(const q of [-6,6]){c.beginPath();c.arc(q,8,2.6,0,Math.PI*2);c.fill();}}
 else if(id==='time'||id==='schedule'||id==='duration'){c.beginPath();c.arc(0,0,9,0,Math.PI*2);c.stroke();c.beginPath();c.moveTo(0,-5);c.lineTo(0,0);c.lineTo(5,3);c.stroke();}
 else if(['issue','start','end','days','paymentDate'].includes(id)){c.beginPath();c.roundRect(-8,-8,16,17,2);c.stroke();c.beginPath();c.moveTo(-8,-3);c.lineTo(8,-3);c.moveTo(-4,-11);c.lineTo(-4,-6);c.moveTo(4,-11);c.lineTo(4,-6);c.stroke();c.fillRect(-4,0,3,3);c.fillRect(2,0,3,3);}
 else if(id==='phone'){c.lineWidth=3.6;c.beginPath();c.moveTo(-6,-7);c.quadraticCurveTo(-7,4,7,7);c.stroke();c.beginPath();c.moveTo(-6,-7);c.lineTo(-3,-3);c.moveTo(7,7);c.lineTo(3,4);c.stroke();}
 else {c.beginPath();c.roundRect(-7,-9,14,18,2);c.stroke();for(const k of [-4,0,4]){c.beginPath();c.moveTo(-4,k);c.lineTo(4,k);c.stroke();}}
 c.restore();}
 let y=rowTop;
 if(rental){
  const daily=d.rentalKind==='daily',schedule=rentalSchedule(d);
  const rows=[];
  function add(id,ar,en,value=d[id]){
   if(!fmt(value))return;
   const wide=d.serviceVariant==='courier'&&['customer','pickup','notes'].includes(id);
   const values=lines(value,wide?886:435,25,true);
   rows.push({id,ar,en,values,wide,h:values.length*30+(wide?44:14)});
  }
  add('number','رقم الفاتورة','Invoice No.');
  add('issue','تاريخ الإصدار','Issue Date',displayDate(d.issue));
  add('customer','العميل','Customer',d.customer);
  add('phone','رقم العميل','Client No.');
  if(d.rentalKind&&fmt(d.start)&&fmt(schedule.end)&&fmt(schedule.count))rows.push({id:'schedule',h:132});
  else {
   if(d.rentalKind)add('rentalKind','نوع التأجير','Rental Type',daily?'يومي / Daily':'بالساعات / Hourly');
   add('start','تاريخ البداية','Start Date',displayDate(d.start));
   add('time','وقت البداية','Start Time',displayTime(d.time));
   if(daily){add('end','تاريخ النهاية','End Date',displayDate(d.end));add('endTime','وقت النهاية','End Time',displayTime(d.endTime));}
   if(unit)add('quantity',unit[1],unit[3],qty);
  }
  if(unit&&fmt(d.unitPrice))add('unitPrice',unit[0],unit[2],money(d.unitPrice));
  add('pickup',d.serviceVariant==='courier'?'نقطة الاستلام':'نقطة الانطلاق',d.serviceVariant==='courier'?'Pickup Location':'Pickup Point');
  add('destination','نطاق التنقّل','Service Area');
  add('vehicle',d.serviceVariant==='courier'?'نوع الخدمة':'السيارة',d.serviceVariant==='courier'?'Service Type':'Vehicle');
  add('coverage','تفاصيل الباقة','Package Details');
  add('notes',d.serviceVariant==='courier'?'تفاصيل التوزيع':'ملاحظات','Notes');
  if(d.status==='partial'&&fmt(d.paid))add('paid','المبلغ المدفوع','Paid Amount',money(d.paid));
  add('payment','طريقة الدفع','Payment Method');
  if(d.status!=='unpaid')add('paymentDate','تاريخ السداد','Payment Date',displayDate(d.paymentDate));
  const top=196,bottom=849-noticeSpace,space=bottom-top;
  const used=rows.reduce((sum,r)=>sum+r.h,0);
  const scale=Math.min(1,space/used);
  if(scale<.58)throw Error('التفاصيل أطول من صفحة A4 واحدة. اختصر النصوص ثم أعد المعاينة.');
  const extra=Math.max(0,space-used)/rows.length;
  const fit=(v,max,size)=>{font(size,true);return Math.min(size,max*size/Math.max(1,c.measureText(v).width));};
  const gold=rentalPalette.gold;
  c.save();c.translate(0,top);c.scale(1,scale);
  let pos=0;
  for(const [i,r] of rows.entries()){
   const h=r.h+extra,mid=pos+h/2;
   if(r.id==='schedule'){
    const left=30,w=940;
    c.fillStyle=rentalPalette.schedule;c.beginPath();c.roundRect(left,pos+3,w,h-6,9);c.fill();
    markPanel(left,pos+3,w,h-6,false,9);
    c.strokeStyle=gold;c.lineWidth=1.5;c.beginPath();c.roundRect(left,pos+3,w,h-6,9);c.stroke();
    for(const x of [343,657]){c.fillStyle=rentalPalette.scheduleDivider;c.fillRect(x,pos+18,1.5,h-36);}
    const cells=[
     [815,daily?'أول يوم':'البداية',daily?'First day':'Start',displayDate(d.start),displayTime(d.time)],
     [500,daily?'تأجير يومي':'تأجير بالساعات',daily?'Daily rental':'Hourly rental',String(schedule.count),null],
     [185,daily?'آخر يوم':'النهاية',daily?'Last day':'End',displayDate(schedule.end),displayTime(schedule.endTime)]
    ];
    for(const [x,ar,eng,value,time] of cells){
     headingText(ar,x,mid-33,31,accent,'center',285);
     headingText(eng,x,mid-7,23,accent,'center',285);
     if(x===500){
      const n=schedule.count;
      const unit=daily?(n===1?'يوم واحد':n===2?'يومان':n<=10?n+' أيام':n+' يومًا'):(n===1?'ساعة واحدة':n===2?'ساعتان':Number.isInteger(n)&&n>2&&n<=10?n+' ساعات':n+' ساعة');
      const duration=value+' '+(daily?(n===1?'day':'days'):(n===1?'hour':'hours'));
      valueText(duration,x,mid+35,27,bodyInk,'center',283);
     }else{
      valueText(value,x,mid+(time?21:34),26,bodyInk,'center',283);
      if(time){rowIcon('time',x-86,mid+40);valueText(time,x+9,mid+48,22,bodyInk,'center',260);}
     }
    }
   }else{
    c.fillStyle=i%2?rentalPalette.rowLight:rentalPalette.rowDeep;c.fillRect(28,pos,944,h-1);
    markPanel(28,pos,944,h-1);
    c.fillStyle=rentalPalette.rule;c.fillRect(28,pos+h-1,944,1);
    if(r.wide){
     rowIcon(r.id,950,pos+19);headingText(r.ar,929,pos+29,30,'#0A2D3D','right',380);headingText(r.en,47,pos+29,29,'#0A2D3D','left',364);
     r.values.forEach((v,j)=>valueText(v,500,pos+56+j*30,25,bodyInk,'center',886));
    }else{
     rowIcon(r.id,950,mid);
     headingText(r.ar,929,mid+10,32,'#0A2D3D','right',207);
     headingText(r.en,47,mid+10,31,'#0A2D3D','left',219);
     r.values.forEach((v,j)=>valueText(v,500,mid+8+(j-(r.values.length-1)/2)*30,25,bodyInk,'center',435));
    }
   }
   pos+=h;
  }
  c.restore();y=bottom;
 }else if(sub){
  const stopData=[{place:d.pickup,time:d.pickupTime,id:'pickup'},...stopRows(d.stops).map(({ar,en,time})=>({place:[ar,en].filter(Boolean).join(' | '),time,id:'stop'})),{place:d.destination,time:d.destinationTime,id:'destination'}].filter(({place,time})=>fmt(place)||fmt(time));
  const route=stopData.map(({place,time,id})=>{
   const parts=fmt(place).split(/\n|\|/).map(fmt).filter(Boolean);
   const group=ar=>parts.filter(t=>/[\u0600-\u06ff]/.test(t)===ar).flatMap(t=>lines(t,297,23,true));
   const ar=group(true),en=group(false);if(!ar.length&&!en.length&&fmt(time)&&id){ar.push(id==='pickup'?'توقيت الانطلاق':'توقيت الوجهة / العودة');en.push(id==='pickup'?'Pickup time':'Return time');}const times=fmt(time)?lines(clockValue(time)?displayTime(clockValue(time)):fmt(time),240,22,true):[];
   return {ar,en,times,id,h:Math.max(1,ar.length,en.length,times.length)*28+14};
  });
  const rows=[];
  function add(id,ar,en,v=d[id]){
   if(!fmt(v))return;
   const values=fmt(v)?lines(v,435,25,true):[];
   const notice=id==='vehicle'&&!d.legacyNoPolicy?lines(vehicleNotice,470,20,true):[];
   rows.push({id,ar,en,values,notice,h:values.length*29+notice.length*25+(notice.length?5:0)+11});
  }
  add('number','رقم الفاتورة','Invoice No.');
  add('issue','تاريخ الإصدار','Issue Date',displayDate(d.issue));
  add('customer','العميل','Customer',d.customer);add('phone','رقم العميل','Client No.');
  if(fmt(d.start)&&fmt(d.end))add('start','فترة الاشتراك','Subscription Period',displayDate(d.start)+' – '+displayDate(d.end));
  else{add('start','بداية الاشتراك','Start Date',displayDate(d.start));add('end','نهاية الاشتراك','End Date',displayDate(d.end));}
  add('subscriptionKind','نوع الاشتراك','Subscription Type',subscriptionKinds[d.subscriptionKind]);
  const total=r=>r.reduce((n,x)=>n+x.h,0);
  if(unit){add('quantity',unit[1],unit[3],qty);if(fmt(d.unitPrice))add('unitPrice',unit[0],unit[2],money(d.unitPrice));}
  const dayPair=languagePair(d.days),dayAr=dayPair.ar?lines(dayPair.ar,425,23,true):[],dayEn=dayPair.en?lines(dayPair.en,425,23,true):[];
  const dayCount=Math.max(dayAr.length,dayEn.length);
  const routeHeader=45+dayCount*28;
  if(route.length||dayCount)rows.push({id:'route',h:total(route)+routeHeader+10});
  add('vehicle','السيارة','Vehicle');
  if(d.status==='partial'&&fmt(d.paid))add('paid','المبلغ المدفوع','Paid Amount',money(d.paid));
  add('payment','طريقة الدفع','Payment Method');
  if(d.status!=='unpaid')add('paymentDate','تاريخ السداد','Payment Date',displayDate(d.paymentDate));
  add('notes','ملاحظات','Notes');
  const top=177,bottom=804-noticeSpace,space=bottom-top,scale=Math.min(1,space/total(rows));
  if(scale<.58)throw Error('المحتوى أطول من مساحة صفحة واحدة. اختصر النصوص مع الاحتفاظ بجميع المحطات.');
  const pad=Math.max(0,(space-total(rows))/rows.length);
  c.save();c.translate(0,top);c.scale(1,scale);
  let pos=0;
  for(const [i,r] of rows.entries()){
   const h=r.h+pad;
   c.fillStyle=i%2?subscriptionPalette.light:subscriptionPalette.deep;c.fillRect(28,pos,944,h-2);
   markPanel(28,pos,944,h-2);
   c.strokeStyle=subscriptionPalette.rule;c.lineWidth=1;c.strokeRect(28,pos+h-2,944,1);
   if(r.id==='route'){
    c.fillStyle=subscriptionPalette.route;c.beginPath();c.roundRect(30,pos+3,940,h-6,11);c.fill();c.stroke();
    markPanel(30,pos+3,940,h-6,false,11);
    headingText('مسار الاشتراك',951,pos+29,30,accent,'right',240);
    headingText('Subscription Route',48,pos+29,29,accent,'left',272);
    dayAr.forEach((v,j)=>valueText(v,929,pos+53+j*28,23,bodyInk,'right',425));
    dayEn.forEach((v,j)=>valueText(v,50,pos+53+j*28,23,bodyInk,'left',425));
    let sy=pos+routeHeader+pad/2;
    route.forEach(({ar,en,times,id,h},k)=>{
     if(k){c.strokeStyle=subscriptionPalette.rule;c.beginPath();c.moveTo(49,sy);c.lineTo(950,sy);c.stroke();}
     if(ar.length||en.length)rowIcon(id==='stop'?'destination':id||'destination',950,sy+18);
     ar.forEach((v,j)=>valueText(v,929,sy+25+j*28,23,bodyInk,'right',297));
     en.forEach((v,j)=>valueText(v,50,sy+25+j*28,23,bodyInk,'left',297));
     if(times.length){rowIcon('time',365,sy+18);times.forEach((v,j)=>{valueText(routeTimeText(v),495,sy+25+j*28,22,bodyInk,'center',222);if(/\b(?:AM|PM)$/i.test(v))valueText(/AM$/i.test(v)?'ص':'م',609,sy+25+j*28,20,bodyInk,'center',28);});}
     sy+=h;
    });
   }else{
    const base=pos+h/2+8;
    rowIcon(r.id,954,base-8);
    headingText(r.ar,934,base,32,accent,'right',210);
    headingText(r.en,36,base,31,accent,'left',235);
    r.values.forEach((v,j)=>{font(25,true);c.direction=/[\u0600-\u06ff]/.test(v)?'rtl':'ltr';c.textAlign='center';c.fillStyle=bodyInk;valueText(v,500,pos+pad/2+28+j*29,25,bodyInk,'center',435)});
    r.notice.forEach((v,j)=>text(v,500,pos+pad/2+28+r.values.length*29+j*25,20,'#87501d','center',true));
   }
   pos+=h;
  }
  c.restore();y=bottom;
 }else{
 c.save();c.translate(0,rowTop);c.scale(1,tripBodyScale);c.translate(0,-rowTop);
for(const [i,row] of rowInfo.entries()){const h=rowHeight(row);if(!trip&&d.type!=='subscription'){c.fillStyle=i%2?'#fffdf7':'#fdfaf0';c.fillRect(48,y,904,h-4);}c.strokeStyle=d.type==='trip'?'#B99A61':'#c9c4aa';c.lineWidth=d.type==='trip'?1.5:1;c.beginPath();c.moveTo(48,y+h-2);c.lineTo(952,y+h-2);c.stroke();const rowPad=trip?rowExtra/2:0;const rowInk=trip?'#243D30':null;rowIcon(row.id,938,y+(trip?23:26)+rowPad);if(trip){headingText(row.label,921,y+31+rowPad,32,rowInk,'right',205);headingText(row.en,55,y+31+rowPad,31,rowInk,'left',218);}else{text(row.label,921,y+35+rowPad,22,textInk,'right',true);text(row.en,72,y+35+rowPad,20,secondaryInk,'left',true);}row.value.forEach((v,j)=>{font(bodySize,true);c.fillStyle=bodyInk;c.textAlign='center';c.direction=/[\u0600-\u06ff]/.test(v)?'rtl':'ltr';valueText(v,500,y+(trip?31:34)+rowPad+j*lineStep,bodySize,bodyInk,'center',bodyWidth);});y+=h;}
 c.restore();if(trip)y=tripBodyBottom;
 }
 const stampY=y+210; y+=trip?6:420;
 // Integrated payment panel, with a soft transition into the bronze seal.
 if(fmt(d.amount)||fmt(d.status)){
 c.fillStyle=accent;if(trip){c.beginPath();c.roundRect(fullPage?28:48,y,fullPage?944:904,106,9);c.fill();}else{c.fillRect(48,y,650,146);}
 if(!trip&&d.status==='paid'){
  const transition=c.createLinearGradient(680,y,812,y);transition.addColorStop(0,accent);transition.addColorStop(.38,accent);transition.addColorStop(.78,bg);transition.addColorStop(1,bg);
  c.fillStyle=transition;c.beginPath();c.moveTo(680,y);c.lineTo(750,y);c.bezierCurveTo(786,y,812,y+24,812,y+73);c.bezierCurveTo(812,y+122,786,y+146,750,y+146);c.lineTo(680,y+146);c.closePath();c.fill();
 }else if(!trip){c.fillStyle=accent;c.fillRect(680,y,58,146);}
 if(sub)markPanel(28,y,944,106,true,9);
 if(rental)markPanel(28,y,944,106,true,9);
 if(fmt(d.amount)){
 if(rental){
  const amount=money(d.amount);font(48,true);
  const amountSize=Math.min(48,320*48/c.measureText(amount).width);
  headingText(d.serviceVariant==='courier'?'قيمة الخدمة':'قيمة التأجير',945,y+(d.status?33:60),30,'#F8E4BC','right',185);
  headingText(d.serviceVariant==='courier'?'Service Fee':'Rental Fee',48,y+60,28,'#F8E4BC','left',192);
  valueText(amount,407,y+(discountBreakdown?39:discountCompact?(d.status==='partial'?38:46):d.status==='partial'?47:59),(discountBreakdown||discountCompact)?Math.min(amountSize,d.status==='partial'?39:43):amountSize,'#F8E4BC','center',320);
 }else if(sub){headingText('قيمة الاشتراك',945,y+(d.status?33:57),28,'#F1D8AA','right',168);headingText('Subscription Fee',45,y+57,27,'#F1D8AA','left',174);valueText(money(d.amount),415,y+(discountCompact?(d.status==='partial'?38:46):d.status==='partial'?47:58),discountCompact?(d.status==='partial'?39:43):46,'#F1D8AA','center',298);}else if(trip){headingText('المبلغ الإجمالي',930,y+(d.status?33:57),28,'#F1D8AA','right',164);headingText('Total Amount',70,y+57,27,'#F1D8AA','left',170);valueText(money(d.amount),420,y+(discountCompact?(d.status==='partial'?38:46):d.status==='partial'?47:58),discountCompact?(d.status==='partial'?39:43):46,'#F1D8AA','center',298);}
 else{text('المبلغ الإجمالي',710,y+38,25,'#fff');text('Total Amount',75,y+38,22,'#fff','left',true);text(money(d.amount),393,y+79,46,'#fff','center',true);}
 const amountX=rental?407:sub?415:420,discountInk=rental?'#F8E4BC':'#F1D8AA';
 headingText('بعد الخصم / After discount',amountX,y+(discountBreakdown?57:discountCompact?(d.status==='partial'?56:66):d.status==='partial'?70:84),discountCompact?17:19,discountInk,'center',295);
 if(discountCompact&&!discountBreakdown){
  const rate=d.discountKind==='percent'?String(Number(d.discountValue))+'% — ':'';
  headingText('الخصم / Discount: '+rate+computedDiscount.discount+' K.D',amountX,y+(d.status==='partial'?76:89),17,discountInk,'center',390);
 }
 if(discountBreakdown){
  const run=n=>'\u2066'+String(n)+'%\u2069';
  headingText('(خصم '+run(discountBreakdown.orderPercent)+' لعدد الطلبات + خصم عرض نهاية العام '+run(discountBreakdown.yearEndPercent)+')',amountX,y+78,17,discountInk,'center',460);
  headingText('إجمالي الخصم '+run(discountBreakdown.totalPercent),amountX,y+97,17,discountInk,'center',300);
 }
 }if(d.status==='partial'&&fmt(d.amount)&&fmt(d.paid)){text('Remaining: '+money(d.amount-d.paid)+'  |  '+String.fromCharCode(8295)+'المتبقي'+String.fromCharCode(8297),rental?407:393,y+(trip?94:126),rental?19:21,trip?'#F1D8AA':'#fff','center',true);}
 if(['paid','partial','unpaid'].includes(d.status)){
  // Confine the luminous halo to the payment panel: it cannot mask a data row or cash notice.
  c.save();c.beginPath();c.roundRect(fullPage?28:48,y,fullPage?944:904,trip?106:146,9);c.clip();
  drawPaymentSeal(c,trip?704:818,y+(trip?53:73),d.status,trip?.79:1);c.restore();
  const sx=trip?939:945;
  text(statuses[d.status],sx,y+(trip?61:67),20,'#F8E8CC','right',true);
  text(d.status==='paid'?'PAID IN FULL':d.status==='partial'?'PARTIALLY PAID':'UNPAID',sx,y+(trip?82:94),14,'#F8E8CC','right',true);
 }
 }
 if(notice){
  const x=fullPage?28:48,w=fullPage?944:904,top=y+112;
  c.save();c.fillStyle='#FFF0CB';c.strokeStyle='#B98643';c.lineWidth=2;
  c.beginPath();c.roundRect(x,top,w,88,10);c.fill();c.stroke();
  c.direction='rtl';c.textAlign='center';c.fillStyle='#6D2439';
  font(27,true);c.fillText(notice[0],500,top+32,w-38);
  font(24,true);c.fillText(notice[1],500,top+65,w-38);
  c.restore();y+=noticeSpace;
 }
 if(sub){
 c.fillStyle='#f8eed9';c.strokeStyle='#af9367';c.lineWidth=1.4;c.beginPath();c.roundRect(28,y+116,944,124,10);c.fill();c.stroke();
 markPanel(28,y+116,944,124,false,10);
 text('سياسة الاشتراك',945,y+143,23,'#68451c','right',true);
 const policy=d.legacyNoPolicy?'إعادة تنسيق للفاتورة الأصلية؛ تظل شروط الاشتراك المتفق عليها عند الحجز دون تغيير.':'نظرًا لالتزامنا بتخصيص السيارة وحجز مواعيدها للعميل طوال مدة الاشتراك، تُسدَّد قيمة الاشتراك كاملة دون استرداد أو ترحيل عند عدم استخدامه للخدمة، ويُعَدُّ سداد الفاتورة موافقة من العميل على سياسة الاشتراك.';
 lines(policy,906,20,true).forEach((v,i)=>text(v,500,y+171+i*27,20,'#493b28','center',true));
 y+=132;c.translate(0,(y+120)*.17);c.scale(1,.83);
 }
 y+=trip?120:165;if(sub){c.save();c.translate(136,y);c.scale(.83,1);renderQr(c,link,-82,0,4);c.restore();}else renderQr(c,link,54,y,4);c.save();c.direction='rtl';font(20,true);c.fillStyle='#000000';c.textAlign='center';c.fillText('تحقق من الفاتورة',136,y+190,182);c.restore();text('Verify Invoice',136,y+211,16,'#000000','center',true);text('الحجز: 41151818  |  خدمة العملاء: 67794281',938,y+(trip?19:44),24,textInk,'right',true);text('البريد الإلكتروني: info@greentaxikw.com',938,y+(trip?43:88),22,textInk,'right',true);text('الموقع الرسمي: www.greentaxikw.com',938,y+(trip?67:132),22,textInk,'right',true);text(company,938,y+(trip?91:176),22,textInk,'right',true);
 if(!trip)text('ترخيص رقم : 2024/24966  |  سجل تجاري : 509275',938,y+212,22,textInk,'right',true);
 // Deterministic company ink impression: independent of other invoice rendering.
 const stamp=document.createElement('canvas');stamp.width=640;stamp.height=192;const s=stamp.getContext('2d',{willReadFrequently:true});
 let seed=2166136261;for(const ch of String(d.number)){seed=Math.imul(seed^ch.charCodeAt(0),16777619)>>>0;}
 const rnd=()=>{seed=(seed+0x6D2B79F5)>>>0;let t=seed;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
 const angle=-(.24+rnd()*.16),dx=(rnd()*2-1)*72,dy=(rnd()*2-1)*12,opacity=.98+rnd()*.02;
 const ink=s.createLinearGradient(rnd()*640,0,rnd()*640,192);
 ink.addColorStop(0,trip?'#0033A0':'#242450');ink.addColorStop(.43,trip?'#0033A0':'#25265e');ink.addColorStop(1,trip?'#0033A0':'#303064');
 s.strokeStyle=ink;s.fillStyle=ink;s.lineJoin='round';s.lineCap='round';
 // Slight irregularities in the rubber rim instead of a geometric distressed pattern.
 function rim(x0,y0,x1,y1,w){s.lineWidth=w;s.beginPath();s.moveTo(x0,y0);for(let x=x0+9;x<x1;x+=9)s.lineTo(x,y0+(rnd()-.5)*1.6);s.lineTo(x1,y0);for(let yy=y0+8;yy<y1;yy+=8)s.lineTo(x1+(rnd()-.5)*1.7,yy);s.lineTo(x1,y1);for(let x=x1-9;x>x0;x-=9)s.lineTo(x,y1+(rnd()-.5)*1.6);s.lineTo(x0,y1);for(let yy=y1-8;yy>y0;yy-=8)s.lineTo(x0+(rnd()-.5)*1.6,yy);s.closePath();s.stroke();}
 rim(18,18,622,174,trip?5.9:4.7);rim(26,26,614,166,trip?2.5:1.9);
 s.textAlign='center';s.direction='ltr';s.font='bold 44px Arial, sans-serif';if(trip){s.lineWidth=1.5;s.strokeText('GreenTop_Rotana',320,71);}s.fillText('GreenTop_Rotana',320,71);s.direction='rtl';s.font='bold 21px Arial, sans-serif';if(trip){s.lineWidth=.9;s.strokeText(company,320,106);}s.fillText(company,320,106);
 s.lineWidth=2.6;s.beginPath();s.moveTo(44,117);s.lineTo(596,117+(rnd()-.5)*1.4);s.stroke();s.direction='ltr';s.font='bold 32px Arial, sans-serif';if(trip){s.lineWidth=1.3;s.strokeText('41151818  •  67794281',320,150);}s.fillText('41151818  •  67794281',320,150);
 // Uneven pressure from a hand-applied ink pad: a strong side and a lighter side.
 const pressAngle=rnd()*Math.PI*2,px=Math.cos(pressAngle),py=Math.sin(pressAngle);
 const patches=Array.from({length:5},()=>({x:rnd()*640,y:rnd()*192,rx:35+rnd()*100,ry:8+rnd()*35,a:.12+rnd()*.30}));
 const dry=Array.from({length:5},()=>({x:25+rnd()*590,y:rnd()<.65?(rnd()<.5?18+rnd()*12:162+rnd()*12):47+rnd()*100,rx:10+rnd()*30,ry:3+rnd()*8,a:.14+rnd()*.27}));
 const dragAngle=rnd()*Math.PI*2,dragX=Math.cos(dragAngle),dragY=Math.sin(dragAngle),dragLen=7+rnd()*7;
 const wet=Array.from({length:5},()=>({x:45+rnd()*550,y:18+rnd()*156,rx:65+rnd()*100,ry:19+rnd()*34,a:.48+rnd()*.40}));
 // Focus actual ink transfer on the three printed lines, not just the outer frame.
 const innerWet=trip?[42,87,137].map(y=>({x:125+rnd()*390,y:y+(rnd()-.5)*12,rx:58+rnd()*65,ry:15+rnd()*9,a:.63+rnd()*.30})):[]; 
 const innerWear=trip?[49,92,140].map(y=>({x:110+rnd()*420,y:y+(rnd()-.5)*16,rx:28+rnd()*47,ry:4+rnd()*8,a:.24+rnd()*.27})):[];
 const im=s.getImageData(0,0,640,192),p=im.data,mask=new Uint8ClampedArray(p);
 const alphaAt=(x,y)=>x>=0&&x<640&&y>=0&&y<192?mask[(y*640+x)*4+3]/255:0;
 for(let yy=0;yy<192;yy++)for(let x=0;x<640;x++){
  const k=(yy*640+x)*4,base=mask[k+3]/255;
  const tilt=Math.max(0,Math.min(1,.5+px*(x-320)/640+py*(yy-96)/192));
  let pressure=.70+.30*tilt;for(const a of patches){const z=((x-a.x)/a.rx)**2+((yy-a.y)/a.ry)**2;if(z<1)pressure-=a.a*(1-z)**2;}for(const a of dry){const z=((x-a.x)/a.rx)**2+((yy-a.y)/a.ry)**2;if(z<1)pressure-=a.a*(1-z);}
  pressure=Math.max(.39,Math.min(1,pressure+.10));const grain=rnd(),drop=rnd();
  let solid=base*pressure*(.88+.12*grain);if(base&&drop<.022+Math.max(0,.8-pressure)*.10)solid*=.18+rnd()*.45;
  // A wet contact patch pulls a little pigment sideways, without a full duplicate outline.
  let load=0;for(const a of wet){const z=((x-a.x)/a.rx)**2+((yy-a.y)/a.ry)**2;if(z<1)load=Math.max(load,a.a*(1-z));}
  let trail=0;if(load>.015){for(let n=1;n<=Math.ceil(dragLen);n++){const a=alphaAt(Math.round(x-dragX*n),Math.round(yy-dragY*n));trail=Math.max(trail,a*load*(1-n/(dragLen+1))*(.60+.40*grain));}}
  let a=Math.max(solid,trail*(1-base*.35));
  if(trip){
   let wetness=0,wear=0;
   for(const q of innerWet){const z=((x-q.x)/q.rx)**2+((yy-q.y)/q.ry)**2;if(z<1)wetness=Math.max(wetness,q.a*(1-z*.65));}
   for(const q of innerWear){const z=((x-q.x)/q.rx)**2+((yy-q.y)/q.ry)**2;if(z<1)wear=Math.max(wear,q.a*(1-z));}
   if(wetness>.05){
    // Asymmetric spread of wet ink from real letter and numeral strokes.
    let pooled=0,dragged=0;
    for(let j=-3;j<=3;j++)for(let i=-4;i<=4;i++){const dist=Math.hypot(i*.8,j);if(dist>4.2)continue;pooled=Math.max(pooled,alphaAt(x-i,yy-j)*Math.max(0,1-dist/5));}
    for(let n=1;n<=17;n++){const kx=Math.round(x-dragX*n),ky=Math.round(yy-dragY*n);dragged=Math.max(dragged,alphaAt(kx,ky)*(1-n/18));}
    const texture=.73+.27*Math.sin(x*.37+Math.sin(yy*.72)*2);
    a=Math.max(a,pooled*wetness*.92*texture,dragged*wetness*.80*texture);
   }
   if(base>0&&wear>0){const chip=Math.sin(x*.61+yy*.93)+Math.sin(x*.22-yy*1.31);a*=1-wear*(chip>.25?.90:.25);}
  }
  if(a>0){p[k]=Math.round(trip?grain*4:31+grain*10);p[k+1]=Math.round(trip?51+grain*7:30+grain*9);p[k+2]=Math.round(trip?160+grain*12:76+grain*18);p[k+3]=Math.round(255*(trip?Math.min(1,a*1.19):a));}else p[k+3]=0;
 }
 s.putImageData(im,0,0);
 // Broken rim contacts and paper-grain pinholes, concentrated rather than globally faded.
 s.globalCompositeOperation='destination-out';
 for(const a of dry){const count=15+Math.floor(rnd()*18);for(let n=0;n<count;n++){const x=a.x+(rnd()-.5)*a.rx*2,yy=a.y+(rnd()-.5)*a.ry*2;s.globalAlpha=.27+rnd()*.42;s.beginPath();s.ellipse(x,yy,.65+rnd()*2.3,.35+rnd()*1.1,rnd()*Math.PI,0,Math.PI*2);s.fill();}}
 s.globalCompositeOperation='source-over';s.fillStyle=trip?'#0033A0':'#242454';
 // A few local ink deposits and short uneven smears along different edges.
 const marks=4+Math.floor(rnd()*3);
 for(let m=0;m<marks;m++){
  const side=rnd()<.5?0:1,spot=50+rnd()*540,edge=side?174:18,dir=side?1:-1,span=19+rnd()*45;
  s.globalAlpha=.49+rnd()*.27;s.beginPath();s.moveTo(spot-span*.7,edge+dir);s.bezierCurveTo(spot-span*.25,edge+dir*(6+rnd()*7),spot+span*.2,edge+dir*(1+rnd()*4),spot+span*.65,edge+dir*(2+rnd()*5));s.bezierCurveTo(spot+span*.2,edge+dir*.5,spot-span*.2,edge+dir*1.3,spot-span*.7,edge+dir);s.fill();
  for(let n=0;n<25+Math.floor(rnd()*28);n++){const x=spot+(rnd()+rnd()-1)*span,yy=edge+dir*(rnd()**2)*10;s.globalAlpha=.23+rnd()*.49;s.beginPath();s.ellipse(x,yy,.7+rnd()*2.4,.4+rnd()*1.35,rnd()*Math.PI,0,Math.PI*2);s.fill();}
 }
 s.globalAlpha=1;
 // Vary position in a reserved blank region; never cover QR, payment, or legal text.
 c.save();if(trip){
  c.translate(645+dx*.66,y+200+dy*.5);
  // Original decorative company approval flourish, drawn first so the ink stamp overlaps it.
  c.save();c.translate(3,37);c.rotate(-.19);c.strokeStyle='#1676b5';c.lineCap='round';c.lineJoin='round';
  c.lineWidth=4.4;c.beginPath();c.moveTo(-125,23);c.bezierCurveTo(-108,-2,-88,-39,-80,-51);c.bezierCurveTo(-89,-33,-114,10,-116,22);c.bezierCurveTo(-118,30,-98,22,-80,14);c.bezierCurveTo(-65,6,-56,-13,-59,-9);c.bezierCurveTo(-69,3,-89,24,-75,21);c.bezierCurveTo(-60,18,-49,2,-43,-2);c.bezierCurveTo(-49,11,-54,20,-42,15);c.bezierCurveTo(-25,8,-20,-6,-16,-4);c.bezierCurveTo(-27,11,-31,20,-17,14);c.bezierCurveTo(7,4,21,-18,15,-20);c.bezierCurveTo(8,-21,-5,8,-4,27);c.stroke();
  c.lineWidth=5.3;c.beginPath();c.moveTo(-101,24);c.bezierCurveTo(-24,8,62,-7,151,-23);c.bezierCurveTo(126,-10,66,1,19,8);c.stroke();
  c.lineWidth=2.3;c.beginPath();c.moveTo(-34,31);c.bezierCurveTo(14,24,61,10,104,-5);c.stroke();c.restore();
  c.rotate(angle);c.globalAlpha=opacity;c.drawImage(stamp,-150,-45,300,90);
 }else{c.translate(500+dx,stampY+dy);c.rotate(angle);c.globalAlpha=opacity;c.drawImage(stamp,-270,-81,540,162);}c.restore();
 if(trip){
  c.strokeStyle=accent;c.lineWidth=1.6;c.beginPath();c.moveTo(185,y+329);c.lineTo(335,y+329);c.moveTo(665,y+329);c.lineTo(815,y+329);c.stroke();
  text('GreenTop_Rotana',500,y+339,35,textInk,'center',true);
  text('ترخيص رقم : 2024/24966  |  سجل تجاري : 509275',500,y+365,23,textInk,'center',true);
  c.fillStyle=rental?rentalPalette.footer:'#e4e9ce';c.beginPath();c.roundRect(48,y+375,904,36,9);c.fill();
  if(rental)markPanel(48,y+375,904,36,false,9);
  if(sub)markPanel(48,y+375,904,36,false,9);
  c.save();c.direction='rtl';font(20,true);c.fillStyle=textInk;c.textAlign='center';c.fillText(fullPage?'يرجى تقييم الخدمة من خلال رابط التقييم الموجود في بوابة الفواتير.':'يرجى تقييم الرحلة بعد انتهائها من خلال رابط التقييم الموجود في بوابة الفواتير.',500,y+401,865);c.restore();
 }
 // The frame stays at the physical paper edge, independently of the content fit.
 if(trip){
  canvas.dataset.paper='a4';
  c.save();c.setTransform(1,0,0,1,0,0);
  c.strokeStyle=accent;c.lineWidth=4*RENDER_SCALE;
  if(fullPage)c.strokeRect(2*RENDER_SCALE,2*RENDER_SCALE,canvas.width-4*RENDER_SCALE,canvas.height-4*RENDER_SCALE);
  else c.strokeRect(22*RENDER_SCALE,22*RENDER_SCALE,canvas.width-44*RENDER_SCALE,canvas.height-44*RENDER_SCALE);
  c.restore();
 }
 return canvas;
}
function pdfFromCanvas(canvas,name){
 const b=atob(canvas.toDataURL('image/jpeg',.98).split(',')[1]);const image=Uint8Array.from(b,c=>c.charCodeAt(0));const enc=new TextEncoder();const chunks=[];let len=0;const add=x=>{const a=typeof x==='string'?enc.encode(x):x;chunks.push(a);len+=a.length;};const offsets=[0];const obj=(n,content)=>{offsets[n]=len;add(n+' 0 obj\n'+content+'\nendobj\n');};
 add('%PDF-1.4\n');const a4=canvas.dataset.paper==='a4',w=595.28,h=a4?841.89:w*canvas.height/canvas.width,iw=w,ih=h,ix=0,iy=0;
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
 offsets[4]=len;add('4 0 obj\n<< /Type /XObject /Subtype /Image /Width '+canvas.width+' /Height '+canvas.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+image.length+' >>\nstream\n');add(image);add('\nendstream\nendobj\n');
 const stream='q\n'+iw+' 0 0 '+ih+' '+ix+' '+iy+' cm\n/Im0 Do\nQ\n';obj(5,'<< /Length '+enc.encode(stream).length+' >>\nstream\n'+stream+'endstream');const start=len;add('xref\n0 6\n0000000000 65535 f \n');for(let i=1;i<=5;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');return new File(chunks,name+'.pdf',{type:'application/pdf'});
}
const stepDefs=[
  ['service','نوع الخدمة',['rentalKind','subscriptionKind']],
  ['customer','بيانات العميل والفاتورة',['number','issue','customer','customerGender','phone']],
  ['route','خط السير والسيارة',['pickup','destination','stops','vehicle']],
  ['schedule','المواعيد وتفاصيل الخدمة',['start','end','time','endTime','days','pickupTime','destinationTime','passengers','children','bags','coverage']],
  ['payment','المبلغ والسداد',['duration','quantity','unitPrice','baseAmount','discountEnabled','discountKind','discountValue','amount','status','paid','payment','paymentDate']],
  ['notes','ملاحظات إضافية',['notes']]
 ];
function invoiceFormSteps(defs){
 return stepDefs.map(([key,title,ids])=>[key,title,defs.filter(f=>ids.includes(f[0]))]).filter(([, ,items])=>items.length);
}
function mount(admin){
 const root=$('invoice-generator');if(!root)return;
 root.innerHTML=`<div class="panel-heading"><h3>إصدار فاتورة إلكترونية</h3></div>
  <div class="generator-body">
   <div class="field gen-type-field"><label for="gen-type">اختر الخدمة</label><select id="gen-type"><option value="subscription">الاشتراكات</option><option value="trip">الرحلات والمشاوير</option><option value="rental">تأجير سيارة مع سائق (يومي / بالساعات)</option></select></div>
   <details class="gen-draft-section" id="gen-draft-section">
    <summary><span>المسودات الجاهزة للمراجعة</span><span class="gen-draft-count" id="gen-draft-count"></span></summary>
    <div class="gen-draft-content"><div class="field">
     <label for="gen-drafts">اختر مسودة</label><select id="gen-drafts"><option value="">اختر مسودة</option></select>
     <button id="gen-refresh" class="secondary-button" type="button">تحديث المسودات</button>
     <p id="gen-drafts-status" role="status">المسودة بيانات فاتورة محفوظة قبل إصدارها.</p>
    </div></div>
   </details>
   <form id="gen-form">
    <div id="gen-fields"></div>
    <div class="gen-form-actions"><button class="primary-button" type="submit">معاينة الفاتورة</button></div>
   </form>
   <p id="gen-message" role="status"></p>
   <div id="gen-preview" hidden><div id="gen-canvas"></div><p id="gen-preview-warning" role="status" hidden></p><button id="gen-approve" class="primary-button" type="button">اعتماد وإصدار الفاتورة</button><button id="gen-edit" class="ghost-button" type="button">تعديل البيانات</button></div>
  </div>`;
 const form=$('gen-form'),type=$('gen-type'),preview=$('gen-preview'),msg=$('gen-message');let pending=null,draftId=null,drafts=[],busy=false,draftsLoading=false,reservedNumber='',reservationRequest=null;
 const say=(s)=>{msg.textContent=s;};
 async function ensureNumber(){
  if(reservedNumber)return reservedNumber;
  if(!reservationRequest){
   reservationRequest=(async()=>{
    const {data,error}=await admin.supabase.rpc('reserve_invoice_number');
    if(error||!/^GT-\d{8}-\d+$/.test(data||''))throw Error('تعذّر حجز رقم الفاتورة. أعد المحاولة.');
    reservedNumber=data;if($('gen-number'))$('gen-number').value=data;return data;
   })();
  }
  try{return await reservationRequest;}finally{reservationRequest=null;}
 }
 function requestNumber(){ensureNumber().catch(e=>say(e.message));}

 function resetPreview(){pending=null;preview.hidden=true;$('gen-canvas').replaceChildren();$('gen-preview-warning').hidden=true;$('gen-preview-warning').textContent='';form.hidden=false;type.disabled=false;$('gen-drafts').disabled=false;$('gen-refresh').disabled=false;}
 let completedSteps=new Set();
 function steps(){return [...form.querySelectorAll('.gen-step')];}
 function openStep(key,focus=false){
  for(const step of steps()){
   step.open=step.dataset.step===key;
   if(step.open&&focus){
    const summary=step.querySelector('summary');
    summary.focus({preventScroll:true});
    summary.scrollIntoView({block:'start',behavior:'instant'});
   }
  }
 }
 function markStep(step,complete){
  const key=step.dataset.step;
  if(complete)completedSteps.add(key);else completedSteps.delete(key);
  const mark=step.querySelector('.gen-step-mark');
  mark.textContent=complete?'✓':'';
  mark.setAttribute('aria-label',complete?'تمت المراجعة':'');
 }
 function buildSteps(defs,activeKey){
  const available=invoiceFormSteps(defs);
  $('gen-fields').innerHTML=available.map(([key,title,items],i)=>`<details class="gen-step gen-step-${key}" data-step="${key}">
   <summary><span>${title}</span><span class="gen-step-mark" aria-label=""></span></summary>
   <div class="gen-step-content"><div class="gen-step-fields">${items.map(field).join('')}</div>
   ${i<available.length-1?`<button class="gen-next secondary-button" type="button" data-next="${available[i+1][0]}">التالي</button>`:'<button class="gen-next secondary-button" type="button" data-next="">إنهاء المراجعة</button>'}</div>
  </details>`).join('');
  for(const step of steps()){
   markStep(step,completedSteps.has(step.dataset.step));
   step.querySelector('summary').addEventListener('click',e=>{
    e.preventDefault();openStep(step.open?'':step.dataset.step);
   });
   step.addEventListener('input',()=>markStep(step,false));
   step.querySelector('.gen-next').addEventListener('click',e=>{
    const invalid=[...step.querySelectorAll('input,select,textarea')].find(el=>el.willValidate&&!el.checkValidity());
    if(invalid){invalid.reportValidity();return;}
    markStep(step,true);
    if(e.currentTarget.dataset.next)openStep(e.currentTarget.dataset.next,true);
    else{openStep('');form.querySelector('[type=submit]').focus();}
   });
  }
  openStep(available.some(([key])=>key===activeKey)?activeKey:available[0]?.[0]);
 }
 let firstInvalid=false;
 form.addEventListener('invalid',e=>{
  if(firstInvalid)return;
  firstInvalid=true;const step=e.target.closest('.gen-step');
  if(step)openStep(step.dataset.step);
  queueMicrotask(()=>{firstInvalid=false;});
 },true);
 function fields(d={},switchMode=false){
  if(type.value==='trip'&&fmt(d.route))d={...d,vehicle:tripVehicle(d)};
  const kind=type.value==='rental'?d.rentalKind:d.subscriptionKind;
  if(switchMode){completedSteps.delete('service');completedSteps.delete('schedule');completedSteps.delete('payment');d={...d};for(const k of ['duration','quantity','unitPrice','baseAmount','amount'])delete d[k];if(type.value==='rental'){for(const k of ['start','end','endTime'])delete d[k];}}
  const active=steps().find(step=>step.open)?.dataset.step;
  if(!switchMode)completedSteps=new Set();
  resetPreview();buildSteps(invoiceFields(type.value,kind),switchMode?active:undefined);
  for(const [k,v] of Object.entries(d)){const el=$('gen-'+k);if(el&&k!=='type'&&k!=='number')el.value=v??'';}
  const customer=$('gen-customer'),english=$('gen-customerEnglish'),titleChoice=$('gen-customerGender');
  if(d.customerOriginal)customer.value=d.customerOriginal;
  let customEnglish=fmt(d.customerEnglish)||(d.customerOriginal?fmt(d.customer):'');
  function suggestName(){english.value=englishCustomer(customer.value,titleChoice.value,customEnglish);}
  customer.addEventListener('input',()=>{customEnglish='';suggestName();});
  english.addEventListener('input',()=>{customEnglish=english.value;});
  titleChoice.addEventListener('change',()=>{const plain=fmt(english.value).replace(/^(?:Mr|Mrs|Ms)\.\s+/i,'');customEnglish=plain;suggestName();});
  suggestName();
  if(type.value==='subscription'){
   for(const [id,suggest] of [['pickup',suggestPlace],['destination',suggestPlace],['days',suggestDays]]){
    const hidden=$('gen-'+id),ar=$('gen-'+id+'-ar'),en=$('gen-'+id+'-en'),pair=languagePair(hidden.value);
    ar.value=pair.ar;en.value=pair.en||suggest(ar.value);
    const syncPair=()=>{hidden.value=[fmt(ar.value),fmt(en.value)].filter(Boolean).join('\n');};
    ar.addEventListener('input',()=>{en.value=suggest(ar.value);syncPair();});en.addEventListener('input',syncPair);syncPair();
   }
   const list=$('gen-stop-list'),storage=$('gen-stops');
   const syncStops=()=>{storage.value=serializeStops([...list.children].map(row=>({ar:row.querySelector('[data-stop-ar]').value,en:row.querySelector('[data-stop-en]').value,time:row.querySelector('[data-stop-time]').value||row.dataset.legacyTime||''})));};
   function addStop(data={}){
    const row=document.createElement('div');row.className='gen-stop';
    row.innerHTML='<label>المحطة بالعربية<input type="text" data-stop-ar dir="rtl" maxlength="250" placeholder="المنطقة أو المدرسة"></label><label>بالإنجليزية<input type="text" data-stop-en dir="ltr" maxlength="250" placeholder="اقتراح قابل للتعديل"></label><label>موعد المحطة (اختياري)<input type="time" data-stop-time step="60"></label><button class="ghost-button gen-remove-stop" type="button">حذف المحطة</button>';
    const ar=row.querySelector('[data-stop-ar]'),en=row.querySelector('[data-stop-en]'),time=row.querySelector('[data-stop-time]');
    ar.value=data.ar||'';en.value=data.en||suggestPlace(ar.value);time.value=clockValue(data.time);if(data.time&&!time.value){row.dataset.legacyTime=data.time;const note=document.createElement('p');note.className='gen-language-hint';note.textContent='موعد محفوظ سابقًا: '+data.time;row.append(note);}
    ar.addEventListener('input',()=>{en.value=suggestPlace(ar.value);syncStops();});en.addEventListener('input',syncStops);
    time.addEventListener('input',()=>{delete row.dataset.legacyTime;syncStops();});time.addEventListener('change',()=>{delete row.dataset.legacyTime;syncStops();});
    row.querySelector('button').addEventListener('click',()=>{row.remove();syncStops();markStep(list.closest('.gen-step'),false);});
    list.append(row);syncStops();return ar;
   }
   const loaded=stopRows(storage.value);for(const row of loaded)addStop(row);
   $('gen-add-stop').addEventListener('click',()=>{addStop().focus();markStep(list.closest('.gen-step'),false);});
  }
  const pay=$('gen-payment'),other=$('gen-paymentOther');
  if(fmt(d.payment)){
   if(isCash(d.payment))pay.value=paymentMethods[0];
   else if(paymentMethods.includes(d.payment))pay.value=d.payment;
   else{pay.value='__other__';other.value=d.payment==='__other__'?fmt(d.paymentOther):fmt(d.payment);}
  }
  const syncPayment=()=>{other.hidden=pay.value!=='__other__';other.disabled=other.hidden;};
  pay.addEventListener('change',syncPayment);syncPayment();
  for(const id of ['pickupTime','destinationTime']){
   const manual=$('gen-'+id),picker=$('gen-'+id+'-picker');if(!manual||!picker)continue;
   let previous=clockValue(manual.value.split('\n')[0]);
   picker.value=previous;
   const update=()=>{
    const rows=manual.value.split('\n'),first=clockValue(rows[0]);
    if(previous&&first===previous)rows.shift();
    const value=picker.value;
    manual.value=[value?displayTime(value):'',...rows].filter(v=>fmt(v)).join('\n');
    previous=value;
   };
   picker.addEventListener('change',update);
   manual.addEventListener('input',()=>{previous=clockValue(manual.value.split('\n')[0]);picker.value=previous;});
  }
  const mode=$('gen-rentalKind')||$('gen-subscriptionKind');
  if(mode)mode.addEventListener('change',()=>{const values=Object.fromEntries(new FormData(form));fields(values,true);($('gen-rentalKind')||$('gen-subscriptionKind')).focus();say('');});
  if(type.value==='subscription'&&fmt(d.schedule)){const hint=document.createElement('p');hint.textContent='مواعيد المسودة السابقة (للمراجعة وإعادة توزيعها بجوار المحطات): '+d.schedule;hint.className='generator-legacy-schedule';$('gen-fields').querySelector('.gen-step-schedule .gen-step-fields')?.append(hint);}
  if(!Object.hasOwn(d,'issue'))$('gen-issue').value=dateToday();$('gen-number').value=reservedNumber;if(admin.activeWorkspace!=='drafts')requestNumber();
  const status=$('gen-status'),paid=$('gen-paid'),paymentDate=$('gen-paymentDate'),amount=$('gen-amount');
  const sync=()=>{paid.closest('.field').hidden=status.value!=='partial';paid.disabled=status.value!=='partial';paymentDate.closest('.field').hidden=status.value==='unpaid';paymentDate.disabled=status.value==='unpaid';};status.addEventListener('change',sync);sync();
  const rate=$('gen-unitPrice'),quantity=$('gen-duration')||$('gen-quantity');
  const base=$('gen-baseAmount'),enabled=$('gen-discountEnabled'),discountKind=$('gen-discountKind'),discountValue=$('gen-discountValue');
  amount.readOnly=true;amount.setAttribute('aria-readonly','true');
  const amountLabel=amount.closest('.field').querySelector('label'),baseLabel=base.closest('.field').querySelector('label'),discountLabel=discountValue.closest('.field').querySelector('label');
  const hint=document.createElement('p');hint.id='gen-calc-hint';hint.setAttribute('role','status');amount.after(hint);
  // Preserve a previously quoted original price, but never reuse a stale calculated amount.
  let original='';try{const initial=calculatedGross({...d,type:type.value});if(initial==='')original=fmt(d.baseAmount)||(!switchMode&&!d.automaticPricing&&d.discountEnabled!=='yes'?fmt(d.amount):'');}catch{}
  if(!['percent','fixed'].includes(discountKind.value))discountKind.value='percent';
  const toggle=(el,show)=>{el.closest('.field').hidden=!show;el.disabled=!show;};
  const clearPaidError=()=>paid.setCustomValidity('');
  function calculate(){
   const hasDiscount=enabled.value==='yes';
   toggle(discountKind,hasDiscount);toggle(discountValue,hasDiscount);
   discountValue.required=hasDiscount;discountValue.max=discountKind.value==='percent'?'100':'999999';
   discountLabel.textContent=discountKind.value==='percent'?'نسبة الخصم (%)':'قيمة الخصم (د.ك)';
   discountValue.setCustomValidity('');base.setCustomValidity('');clearPaidError();
   let computed='';let error='';try{computed=calculatedGross({type:type.value,...Object.fromEntries(new FormData(form))});}catch(e){error=e.message;}
   base.readOnly=computed!=='';base.setAttribute('aria-readonly',String(base.readOnly));
   base.value=computed!==''?computed:original;
   baseLabel.textContent=computed!==''?'المبلغ قبل الخصم (د.ك)':'سعر الخدمة قبل الخصم (د.ك)';
   toggle(base,hasDiscount||computed==='');base.required=hasDiscount&&computed==='';
   amountLabel.textContent=hasDiscount?'المبلغ الإجمالي بعد الخصم (د.ك)':'المبلغ الإجمالي (د.ك)';
   let totals=null;try{if(error)throw Error(error);totals=pricingSummary({type:type.value,...Object.fromEntries(new FormData(form))});}catch(e){error=e.message;}
   amount.value=totals?totals.net:'';
   if(error){hint.textContent=error;hint.dataset.error='true';if(hasDiscount){if(!base.value&&computed==='')base.setCustomValidity(error);else discountValue.setCustomValidity(error);}else if(base.value&&!base.readOnly)base.setCustomValidity(error);}
   else{delete hint.dataset.error;hint.textContent=totals?.net!==''&&totals?(hasDiscount?'قبل الخصم: '+totals.gross+' د.ك — الخصم: '+totals.discount+' د.ك — بعد الخصم: '+totals.net+' د.ك':'الإجمالي محسوب تلقائيًا: '+totals.net+' د.ك'):'أدخل العدد وسعر الوحدة، أو سعر الخدمة الأصلي.';}
   if(status.value==='partial'&&fmt(paid.value)&&totals?.net!==''&&totals&&Number(paid.value)>Number(totals.net))paid.setCustomValidity('لا يجوز أن يتجاوز المدفوع الإجمالي بعد الخصم.');
  }
  base.addEventListener('input',()=>{if(!base.readOnly)original=base.value;calculate();});
  enabled.addEventListener('change',()=>{if(enabled.value!=='yes'){discountValue.value='';discountKind.value='percent';}calculate();});
  discountKind.addEventListener('change',()=>{discountValue.value='';calculate();});
  for(const el of [quantity,rate,$('gen-start'),$('gen-end'),discountValue,paid].filter(Boolean))el.addEventListener('input',calculate);
  status.addEventListener('change',calculate);calculate();
  if(!switchMode&&fmt(d.amount)&&!d.automaticPricing&&d.discountEnabled!=='yes'&&fmt(amount.value)&&Number(d.amount)!==Number(amount.value))hint.textContent+=' — راجع المبلغ القديم ('+Number(d.amount).toFixed(3)+' د.ك)، فقد أعيد الحساب من المدخلات.';
 }
 async function loadDrafts(announce=false){
  if(draftsLoading)return;draftsLoading=true;
  const select=$('gen-drafts'),refresh=$('gen-refresh'),message=$('gen-drafts-status');
  if(!select||!refresh||!message){draftsLoading=false;return;}
  refresh.disabled=true;message.textContent='جارٍ تحديث المسودات…';
  try{
   const {data,error}=await admin.supabase.from('invoice_drafts').select('id,payload,created_at').is('issued_at',null).order('created_at',{ascending:false});
   if(error)throw error;
   drafts=data||[];
   $('gen-draft-count').textContent=String(drafts.length);
   select.replaceChildren(new Option(drafts.length?'اختر مسودة':'لا توجد مسودات جاهزة',''));
   for(const d of drafts)select.add(new Option((d.payload?.customer||'مسودة')+' — '+(d.payload?.number||'بدون رقم'),d.id));
   if(draftId&&drafts.some(d=>d.id===draftId))select.value=draftId;
   else if(draftId)draftId=null;
   message.textContent=(announce?'تم التحديث — ':'')+(drafts.length?'مسودات جاهزة للمراجعة: '+drafts.length+'؛ اختر مسودة لتعبئة بياناتها.':'لا توجد مسودات بانتظار الإصدار. يمكنك إدخال فاتورة جديدة مباشرة.');
  }catch(e){message.textContent='تعذّر تحديث المسودات. حاول مرة أخرى، أو أدخل البيانات يدويًا.';}
  finally{draftsLoading=false;if(preview.hidden)refresh.disabled=false;}
 }
 type.addEventListener('change',()=>{draftId=null;$('gen-drafts').value='';fields();say('');});$('gen-refresh').addEventListener('click',()=>loadDrafts(true));$('gen-drafts').addEventListener('change',()=>{const d=drafts.find(x=>x.id===$('gen-drafts').value);if(!d){draftId=null;fields();return;}draftId=d.id;if(types[d.payload?.type])type.value=d.payload.type;if(admin.activeWorkspace==='drafts')admin.openWorkspace('create');fields(d.payload);$('gen-draft-section').open=false;say('راجع المسودة وأكمل البيانات الناقصة.');});
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;try{const number=await ensureNumber();const d=validate({type:type.value,...Object.fromEntries(new FormData(form)),number,automaticPricing:true});const token=admin.generateSecureToken(),code=admin.generateShortCode(),invoiceId=admin.createUuid();const link=admin.buildCustomerLink({invoice_id:invoiceId,security_mode:'role_v1',short_code:code});const canvas=await renderInvoice(d,link);const file=pdfFromCanvas(canvas,d.number);pending={d,token,code,invoiceId,link,file,draftId};$('gen-canvas').replaceChildren(canvas);form.hidden=true;type.disabled=true;$('gen-drafts').disabled=true;$('gen-refresh').disabled=true;preview.hidden=false;const missing=bilingualWarnings(d),warning=$('gen-preview-warning');warning.hidden=!missing.length;warning.textContent=missing.length?'يُفضّل استكمال العربية والإنجليزية في: '+missing.join('، ')+'. يمكنك تعديل البيانات أو اعتماد الفاتورة كما هي.':'';say('مسودة للمعاينة فقط؛ الرابط لن يعمل قبل الاعتماد.');preview.scrollIntoView({behavior:'smooth',block:'start'});}catch(err){say(err.message||'تعذّرت المعاينة.');msg.scrollIntoView({block:'nearest'});}finally{busy=false;}});
 $('gen-edit').addEventListener('click',()=>{if(!busy){resetPreview();say('');}});
 $('gen-approve').addEventListener('click',async()=>{if(!pending||busy)return;busy=true;const btn=$('gen-approve');btn.disabled=true;$('gen-edit').disabled=true;let path='';let stored=false,inserted=false;const p=pending;try{
 const {data:session,error:sessionError}=await admin.supabase.auth.getUser();if(sessionError||!admin.isAuthorized(session?.user))throw Error('أعد تسجيل الدخول.');
 await admin.assertPdf(p.file);path=admin.createUuid()+'.pdf';const {error:up}=await admin.supabase.storage.from('invoices').upload(path,p.file,{contentType:'application/pdf',cacheControl:'3600',upsert:false});if(up)throw up;stored=true;
 const adminName=[fmt(p.d.customerOriginal),fmt(p.d.customer)].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' / ');
 const {error:db}=await admin.supabase.from('invoices').insert({id:p.invoiceId,customer_name:(adminName.length<=100?adminName:fmt(p.d.customer))||fmt(p.d.phone)||'بدون اسم',customer_email:null,invoice_number:p.d.number,file_path:path,file_size:p.file.size,notes:'قالب '+p.d.type,secure_token:p.token,short_code:p.code,is_enabled:true});if(db)throw db;inserted=true;
 let draftWarning='';const issued={payload:p.d,invoice_id:p.invoiceId,issued_at:new Date().toISOString()};const {error:sourceError}=p.draftId?await admin.supabase.from('invoice_drafts').update(issued).eq('id',p.draftId):await admin.supabase.from('invoice_drafts').insert(issued);if(sourceError)draftWarning=' (تعذّر حفظ بيانات إعادة التنسيق؛ الفاتورة محفوظة).';
 draftId=null;reservedNumber='';fields();say('تم إصدار الفاتورة بنجاح'+draftWarning);await admin.loadInvoices();admin.showLinkModal(p.d.number,p.link);await loadDrafts();
 }catch(err){if(stored&&!inserted)await admin.supabase.storage.from('invoices').remove([path]);if(String(err.message||'').includes('GT_NUMBER_STALE')){
 reservedNumber='';resetPreview();$('gen-number').value='';say('حُجز رقم أحدث بسبب إصدار آخر. راجع الفاتورة مرة أخرى قبل اعتمادها.');requestNumber();
 }else say(err.message||'تعذّر إصدار الفاتورة.');}finally{busy=false;btn.disabled=false;$('gen-edit').disabled=false;}});
 root.addEventListener('generator-activate',requestNumber);
 fields();loadDrafts();
}
window.GreenTopInvoiceGenerator=Object.freeze({mount,validate,requireBilingual,bilingualWarnings,englishCustomer,suggestPlace,suggestDays,stopRows,serializeStops,qrMatrix,renderInvoice,pdfFromCanvas,rentalSchedule,calculatedGross,pricingSummary,calculatedTotal,invoiceFields,invoiceFormSteps,cashNotice,isCash,clockValue,field,drawPaymentSeal,paymentSealPalettes,rentalPalette});
})();