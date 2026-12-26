// ==========================================================================
// grsds · 02-auth.js  —  资源授权 · 登录 · 多公司 · 成员管理面板
// 源: js/app_v2.js 第 39-452 行（机械切片，未改一行代码）
// ==========================================================================
// === 资源授权缓存（member 只能看授权的资源）===
// 平台超级管理员：role 与邮箱必须同时匹配（与 sql/tenant_security_hardening.sql、
// admin-proxy v5 保持同一口径）。只把 profiles.role 改成 super_admin 不再算超管。
var PLATFORM_SUPER_EMAIL='767142066@qq.com';
function isPlatformSuperProfile(p){
  var em=String((p&&p.email)||(currentUser&&currentUser.email)||'').trim().toLowerCase();
  return !!p&&p.role==='super_admin'&&em===PLATFORM_SUPER_EMAIL;
}
let memberGrants={clients:'all',products:'all',suppliers:'all'};
async function loadMemberGrants(){
  if(isSuperAdmin){memberGrants={clients:'all',products:'all',suppliers:'all'};return}
  if(currentCompanyRole==='admin'){memberGrants={clients:'all',products:'all',suppliers:'all'};return}
  dbg('[loadMemberGrants] loading for user:',currentUser.id,'company:',currentCompanyId);
  try{
    // 直接查 resource_grants 表（由创建者自授权写入），不用 RPC 避免 404
    var r=await callAdmin('select','resource_grants',{
      query:'resource_type,resource_id',
      filters:[{col:'user_id',op:'eq',val:currentUser.id},{col:'company_id',op:'eq',val:currentCompanyId},{col:'',op:'limit',val:'50000'}]
    });
    var rows=r&&r.data||[];
    dbg('[loadMemberGrants] rows:',rows.length);
    if(rows.length>0){
      // 只有对应类型有授权行才覆盖默认 'all'
      for(var i=0;i<rows.length;i++){
        var row=rows[i];
        var type=row.resource_type;
        if(memberGrants[type]==='all')memberGrants[type]=[];
        memberGrants[type].push(String(row.resource_id||'').toLowerCase());
      }
    }
    dbg('[loadMemberGrants] clients:',Array.isArray(memberGrants.clients)?memberGrants.clients.length:memberGrants.clients,'products:',Array.isArray(memberGrants.products)?memberGrants.products.length:memberGrants.products,'suppliers:',Array.isArray(memberGrants.suppliers)?memberGrants.suppliers.length:memberGrants.suppliers);
  }catch(e){console.error('[loadMemberGrants] exception:',e)}
}
function canAccess(type,id){
  if(isSuperAdmin)return true;
  if(currentCompanyRole==='admin')return true;
  if(memberGrants[type]==='all')return true;
  var grants=memberGrants[type];if(!grants||!Array.isArray(grants))return false;
  var ok=grants.indexOf(String(id||'').toLowerCase())>=0;
  if(!ok)dbg('[canAccess] DENY:',type,id,'grants count:',grants.length);
  return ok;
}
let allUsers=[];
let editId=null,deleteId=null,formContacts=[],pendingImport=null;
let moveContactIdx=-1,moveContactObj=null;
let clientTags=[],clientAttachments=[],leadEditId=null,leadAssignId=null,allLeads=[],leadFormSource='pool';
let c360ClientId=null,c360ActiveTab='overview',c360Orders=[];

function h(s){if(s===null||s===undefined)return'';return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')}
// 与 h() 同义（旧名，400+ 处调用）。定义在 02 而非 08：拆成多模块后，
// 各模块的顶层语句（如 03-settings.js 的 setTimeout(buildTypeGrid,0)）可能在
// 后续模块下载期间抢先执行，若定义留在 08 会偶发 ReferenceError。
function escHtml(s){return h(s)}
// 把任意字符串安全地嵌进「双引号 HTML 属性内的单引号 JS 字符串」，如 onclick="f('...')"
function jsStr(s){
  return String(s===null||s===undefined?'':s)
    .replace(/\\/g,'\\\\')
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;')
    .replace(/'/g,'\\&#39;');
}
// SheetJS 按需加载（xlsx.full.min.js 约 900KB，仅导入/导出用得到，避免首屏阻塞）
// ---------------------------------------------------------------------------
// 三个必须：多源、超时、可重试。
// 原来只挂 cdn.sheetjs.com 一个源，该域名在国内经常直接连不通；而「连不通」和
// 「明确失败」在浏览器里表现不同——连不通时 onerror 要等浏览器自己超时（可能 1~2 分钟），
// 这期间 ensureXlsx 的 Promise 既不 resolve 也不 reject，用户看到的就是
// 「点了导出，什么反应都没有」。所以每个源都加 8 秒超时，超时即换下一个源。
// 顺序按国内可达性排：360 前端库 → jsdelivr(主) → jsdelivr(fastly)。
var XLSX_CDN=[
  'https://lib.baomitu.com/xlsx/0.18.5/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  'https://fastly.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
];
var _xlsxPromise=null;
function ensureXlsx(){
  if(window.XLSX)return Promise.resolve(window.XLSX);
  if(_xlsxPromise)return _xlsxPromise;
  _xlsxPromise=new Promise(function(resolve,reject){
    var idx=0;
    function cleanup(node){try{node&&node.parentNode&&node.parentNode.removeChild(node)}catch(e){}}
    function tryNext(){
      if(window.XLSX)return resolve(window.XLSX);
      if(idx>=XLSX_CDN.length){_xlsxPromise=null;return reject(new Error('表格组件加载失败，请检查网络后重试'))}
      var src=XLSX_CDN[idx++],settled=false;
      var s=document.createElement('script');
      s.async=true;s.src=src;
      var timer=setTimeout(function(){if(settled)return;settled=true;cleanup(s);tryNext()},8000);
      s.onload=function(){
        if(settled)return;settled=true;clearTimeout(timer);
        if(window.XLSX)resolve(window.XLSX);else{cleanup(s);tryNext()}
      };
      s.onerror=function(){if(settled)return;settled=true;clearTimeout(timer);cleanup(s);tryNext()};
      document.head.appendChild(s);
    }
    tryNext();
  });
  return _xlsxPromise;
}
// showToast defined below (with type/color support)
function tColor(label){
  var i=BUILTIN_TYPES.indexOf(label);
  if(i>=0)return BUILTIN_COLORS[i];
  var c=customTypes.find(function(ct){return ct.label===label});
  return c?c.color:'#999';
}
// AI 采集来源短名（与 13 · LEAD_SITE_LABEL 的 value 一一对应）。
// 采集线索转成客户后，clients.source 存的就是这些短名，卡片与详情据此标注
// 「AI 采集」，跟销售手工录入的「自主开发 / 客户介绍」区分开。
var AI_SOURCE_SITES=['交易网','行采家','政采网','重庆政采','竞采中心','招标采集'];
function isAiSource(s){return AI_SOURCE_SITES.indexOf(String(s||'').trim())>=0}

// source_site（域名）→ 站点短名。13 的 LEAD_SITE_LABEL 也指向这张表，
// 线索 / 客户 / 项目 / 联系人四处必须用同一套名字，别各写各的。
var AI_SITE_LABEL={'cqggzy.com':'交易网','gec123.com':'行采家','ccgp.gov.cn':'政采网','ccgp-chongqing.gov.cn':'重庆政采','xj.ccgp-chongqing.gov.cn':'竞采中心'};
function aiSiteOf(l){
  l=l||{};
  return AI_SITE_LABEL[String(l.source_site||'')]||((l.auto_fetched||l.source_url)?'招标采集':'');
}
// 项目 JSON 里的 AI 来源（近期项目 / 360 项目共用）
function aiProjOf(p){return String((p&&p.ai_source)||'').trim()}
// 联系人没有 source 列，AI 标记写在 notes 里（联系人表单不显示也不保存 notes，
// 用户改姓名电话不会抹掉它）；存量 1512 位联系人 notes 全空，不会误伤人工备注。
function aiCtOf(co){
  var m=String((co&&co.notes)||'').match(/^AI导入[:：](.+)$/);
  if(!m)return '';
  // 只取「AI导入:」后面的站点/公告类型这一段。notes 后面还有「；〔已人工确认…〕」、
  // 「 · 公告:https://…」这些内部标记，全部塞进徽标会变成一条长串盖住整行。
  return String(m[1])
    .split(/[；;]/)[0]
    .split(' · 公告')[0]
    .replace(/〔[^〕]*〕/g,'')
    .trim();
}
function aiMarkHtml(src){
  src=String(src||'').trim();
  if(!src)return '';
  var tip='AI 自动采集导入'+(src?(' · '+src):'');
  var txt='🤖 AI导入'+(src&&src!=='招标采集'?('·'+src):'');
  return '<span class="ai-import-mark" title="'+escHtml(tip)+'">'+escHtml(txt)+'</span>';
}
/* ==============================================================
   人工审核（2026-11-28 用户要求）
   AI 采集进来的联系人，销售核对后点「确认无误」，就在 notes 里落一个
   〔已人工确认·YYYY-MM-DD〕标记。此后这条与手工录入的数据同等对待：
   采集脚本、去重、补名、清理脚本一律不许再改它。
   与采集端 G.originOf()（.workbuddy/tools/contact-guard.js）保持同一套判定。
   ============================================================== */
var CT_CONFIRM_TAG = '〔已人工确认';
function ctConfirmedWhen(co){
  var m=String((co&&co.notes)||'').match(/〔已人工确认[·・]?([\d-]{8,10})/);
  return m?m[1]:'';
}
function ctConfirmedOf(co){ return String((co&&co.notes)||'').indexOf(CT_CONFIRM_TAG)>=0 }
/** 追加确认标记（幂等：已确认过原样返回） */
function ctConfirmNote(notes){
  var s=String(notes==null?'':notes);
  if(s.indexOf(CT_CONFIRM_TAG)>=0)return s;
  var d=new Date(),p=function(n){return (n<10?'0':'')+n};
  var tag=CT_CONFIRM_TAG+'·'+d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'〕';
  return s?s+'；'+tag:tag;
}
function ctConfirmMarkHtml(co){
  var when=ctConfirmedWhen(co);
  if(!when&&!ctConfirmedOf(co))return '';
  return '<span class="ct-confirmed-mark" title="已人工确认，AI 采集不会再修改这条联系人">✅ 已确认'+(when?' · '+escHtml(when):'')+'</span>';
}
/** 姓名是不是「号码占位」（2026-11-28 起：不知道姓名就填号码本身） */
function ctPlaceholderOf(co){
  if(!co)return false;
  var n=String(co.name||'').trim();
  if(!n)return false;
  if(n==='甲方联系人'||n==='集成商联系人')return true;
  var compact=n.replace(/[\s\-()（）]/g,'');
  if(!/^\d{7,}$/.test(compact))return false;
  var nums=[];
  var push=function(v){
    if(Array.isArray(v)){v.forEach(function(x){nums.push(String(x==null?'':x))})}
    else if(v!=null){nums.push(String(v))}
    try{var j=JSON.parse(v);if(Array.isArray(j))j.forEach(function(x){nums.push(String(x==null?'':x))})}catch(e){}
  };
  push(co.phone);push(co.landline);
  if(Array.isArray(co.phones))co.phones.forEach(function(x){nums.push(String(x==null?'':x))});
  if(Array.isArray(co.landlines))co.landlines.forEach(function(x){nums.push(String(x==null?'':x))});
  return nums.some(function(v){return String(v||'').replace(/\D/g,'')===compact});
}
function ctPlaceholderMarkHtml(co){
  if(!ctPlaceholderOf(co))return '';
  return '<span class="ct-placeholder-mark" title="只知道号码、还不知道姓名；查到真名后直接把姓名改掉即可">📱 号码占位·待补姓名</span>';
}
/**
 * 这条联系人是不是「AI 采集来的、还没被人工审核」——决定要不要给「确认无误」按钮。
 * 与 .workbuddy/tools/contact-guard.js 的 originOf() 保持同一套判定：
 * 备注空 = 人工（不给按钮，避免让用户误以为要审核自己录的数据）。
 */
function ctIsAiRow(co){
  var n=String((co&&co.notes)||'');
  if(!n.trim())return false;
  if(ctConfirmedOf(co))return false;
  if(/^\s*AI导入/.test(n))return true;
  return /🔗兼职多个单位|⚠冲突待确认|⚠疑似一套班子两块牌子|〔代理机构经办人|〔占位·待补姓名〕|公告:http|AI采集/.test(n);
}

// 「一套人马多块牌子」联系人在采集时被打了「兼职多个单位」备注（写在 notes，表单不展示不覆盖）。// 这里按固定标记解析成小徽标，让销售在客户详情 / 360 里一眼看到；与 AI 标记互不干扰。
var MULTI_UNIT_TAG='🔗兼职多个单位';
function multiUnitOf(co){
  var s=String((co&&co.notes)||''),i=s.indexOf(MULTI_UNIT_TAG);
  if(i<0)return '';
  // 备注里可能还有「· 公告:url」这类幂等标记，别让它跟进 tooltip
  var t=s.slice(i).split(/[；;\n]/)[0].split(' · 公告')[0].trim();
  return t||MULTI_UNIT_TAG;
}
/** 一条联系人是否被标记为「兼职多个单位」。
 *  表单里用 multi_unit（0/1）表示本次编辑的勾选状态，未定义时回落到 notes 里的标记。 */
function ctMultiOn(co){
  if(!co)return false;
  if(co.multi_unit!==undefined&&co.multi_unit!==null)
    return !!(co.multi_unit===true||co.multi_unit===1||co.multi_unit==='1');
  return !!multiUnitOf(co);
}
/** 人工勾选「兼职」时写进备注的文案（与采集端自动生成的区分开） */
function ctManualMultiNote(){
  return MULTI_UNIT_TAG+'：人工标记为兼职多个单位，该联系人号码可与其他单位共用，请人工确认';
}
/**
 * 把「兼职多个单位」标记按勾选状态同步进备注：
 *  - on  = true  → 已有标记就保留，没有就追加（不覆盖 AI 前缀等其它内容）
 *  - on  = false → 只摘掉这一个分段，其余（AI 前缀 / 公告:url / 冲突提示）原样保留
 * 幂等：重复调用结果一致。
 */
function ctNotesWithMulti(notes,on){
  var s=String(notes==null?'':notes);
  // 标记段落在「；」或「 · 公告」或结尾处结束，避免把公告幂等标记一起吃掉
  var re=new RegExp(MULTI_UNIT_TAG+'[^；;\\n]*?(?=[；;]|\\s·\\s|$)','g');
  s=s.replace(re,'');
  // 收拾摘除后残留的分隔符
  s=s.replace(/^[；;·\s]+/,'').replace(/[；;]\s*·/g,' ·').replace(/；{2,}/g,'；').replace(/[；;]\s*$/,'').replace(/\s+$/,'');
  if(!on)return s;
  return s?(s+'；'+ctManualMultiNote()):ctManualMultiNote();
}
function multiUnitMarkHtml(co){
  // 表单里刚取消勾选：笔记还没落库，但徽标要立刻消失
  if(co&&(co.multi_unit===false||co.multi_unit===0||co.multi_unit==='0'))return '';
  var t=multiUnitOf(co);
  if(!t&&!ctMultiOn(co))return '';
  return '<span class="multi-unit-mark" title="'+escHtml(t||MULTI_UNIT_TAG)+'">🔗 兼职多单位</span>';
}

/* ==============================================================
   疑似单位办公电话（2026-11-29 用户要求）
   同一个客户下，一个号码挂了两个/多个不同姓名 —— 这是单位办公电话、
   多人共用的正常特殊情况，不是错挂。销售点「📞 疑似单位办公电话」按钮后
   往 notes 写固定标记 〔疑似单位办公电话〕，落 〔已人工确认〕 同样的即时 PATCH 通道。
   标记后：① 显示青色徽标；② 同号不同名的「可能挂错人 / 疑似真名」提示对该行豁免；
   ③ 采集端 contact-guard 认这个标记（见 .workbuddy/tools/contact-guard.js 的 isOfficePhone）。
   ============================================================== */
var CT_OFFICE_TAG='〔疑似单位办公电话〕';
function ctOfficeOf(co){ return !!co&&String(co.notes||'').indexOf(CT_OFFICE_TAG)>=0 }
/** 追加办公电话标记（幂等：已有原样返回），不覆盖 AI 前缀 / 公告:url 等其它分段 */
function ctOfficeNote(notes){
  var s=String(notes==null?'':notes);
  if(s.indexOf(CT_OFFICE_TAG)>=0)return s;
  var tag=CT_OFFICE_TAG+'：同一号码对应多个姓名，系单位办公电话多人共用，非错挂';
  return s?s+'；'+tag:tag;
}
/** 取消办公电话标记：只摘这一个分段，其余（AI 前缀 / 公告:url / 冲突提示）原样保留 */
function ctClearOfficeNote(notes){
  var s=String(notes==null?'':notes);
  var re=new RegExp(CT_OFFICE_TAG+'[^；;\\n]*?(?=[；;]|\\s·\\s|$)','g');
  s=s.replace(re,'');
  s=s.replace(/^[；;·\s]+/,'').replace(/[；;]\s*·/g,' ·').replace(/；{2,}/g,'；').replace(/[；;]\s*$/,'').replace(/\s+$/,'');
  return s;
}
function ctOfficeMarkHtml(co){
  if(!ctOfficeOf(co))return '';
  return '<span class="ct-office-mark" title="同一号码对应多个姓名，系单位办公电话多人共用，非错挂；点击可取消">📞 单位办公电话</span>';
}

// === Auth ===
var loginFailCount=0,loginLockUntil=null;
function switchMode(){
  loginMode=loginMode==='login'?'register':'login';
  document.getElementById('login-btn').textContent=loginMode==='register'?'注册':'登录';
  document.getElementById('register-btn').textContent=loginMode==='register'?'返回登录':'注册新账号';
  document.getElementById('login-err').textContent='';
  var b=document.getElementById('pw-strength-bars'),h=document.getElementById('pw-hint');
  b.classList.toggle('hidden',loginMode!=='register');h.classList.toggle('hidden',loginMode!=='register');
}
function checkPwStrength(pw){
  if(!pw||pw.length<8)return{ok:false,level:0,msg:'密码至少8位'};
  var hasLetter=/[a-zA-Z]/.test(pw),hasDigit=/[0-9]/.test(pw),hasSpecial=/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pw);
  if(!hasLetter)return{ok:false,level:1,msg:'需包含字母'};
  if(!hasDigit)return{ok:false,level:1,msg:'需包含数字'};
  if(!hasSpecial)return{ok:false,level:2,msg:'需包含特殊字符（如!@#$%等）'};
  if(pw.length>=12)return{ok:true,level:3,msg:'密码强度：强'};
  return{ok:true,level:2,msg:'密码强度：中'};
}
document.getElementById('login-pass').addEventListener('input',function(){
  if(loginMode!=='register')return;
  var r=checkPwStrength(this.value),b1=document.getElementById('pw-b1'),b2=document.getElementById('pw-b2'),b3=document.getElementById('pw-b3');
  b1.className='bar'+(r.level>=1?' l1':'');b2.className='bar'+(r.level>=2?' l2':'');b3.className='bar'+(r.level>=3?' l3':'');
  document.getElementById('pw-hint').textContent=r.msg;
  document.getElementById('pw-hint').style.color=r.ok?'#10B981':'#EF4444';
});
document.getElementById('login-pass').addEventListener('keydown',function(e){if(e.key==='Enter')handleLogin()});

function trErr(msg){
  if(msg.indexOf('Invalid login')>=0)return'邮箱或密码错误';
  if(msg.indexOf('not found')>=0)return'账号不存在，请先注册';
  if(msg.indexOf('already registered')>=0)return'该邮箱已注册';
  if(msg.indexOf('locked')>=0||msg.indexOf('security')>=0||msg.indexOf('rate')>=0||msg.indexOf('many requests')>=0||msg.indexOf('too many')>=0)return'密码错误次数过多，账号已临时锁定。请联系超级管理员或公司管理员重置密码';
  return msg;
}
var captchaCode='';
function refreshCaptcha(){
  var canvas=document.getElementById('captcha-canvas');
  if(!canvas)return;
  var ctx=canvas.getContext('2d');
  var chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  captchaCode='';
  for(var i=0;i<4;i++)captchaCode+=chars[Math.floor(Math.random()*chars.length)];
  ctx.fillStyle='#f0f4ff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  for(var i=0;i<40;i++){ctx.fillStyle='rgba('+Math.floor(Math.random()*180)+','+Math.floor(Math.random()*180)+','+Math.floor(Math.random()*220)+',0.25)';ctx.fillRect(Math.random()*canvas.width,Math.random()*canvas.height,3,3)}
  for(var i=0;i<4;i++){ctx.strokeStyle='rgba(100,120,200,0.25)';ctx.beginPath();ctx.moveTo(Math.random()*canvas.width,Math.random()*canvas.height);ctx.lineTo(Math.random()*canvas.width,Math.random()*canvas.height);ctx.stroke()}
  for(var i=0;i<captchaCode.length;i++){ctx.font='bold '+(22+Math.random()*8)+'px "Segoe UI","Microsoft YaHei",Arial';ctx.fillStyle='rgb('+Math.floor(Math.random()*140)+','+Math.floor(Math.random()*90)+','+Math.floor(Math.random()*200)+')';var x=8+i*30+Math.random()*8;var y=30+Math.random()*8;ctx.save();ctx.translate(x,y);ctx.rotate((Math.random()-0.5)*0.45);ctx.fillText(captchaCode[i],0,0);ctx.restore()}
}
async function handleLogin(){
  var er=document.getElementById('login-err'),btn=document.getElementById('login-btn');
  // 登录频率限制 (P2-10 修复)
  if(loginLockUntil&&Date.now()<loginLockUntil){var sec=Math.ceil((loginLockUntil-Date.now())/1000);er.textContent='登录过于频繁，请'+sec+'秒后重试';return}
  if(loginFailCount>=5){loginLockUntil=Date.now()+60000;loginFailCount=0;er.textContent='密码错误次数过多，请1分钟后重试';return}
  var captchaInput=document.getElementById('login-captcha').value.trim().toUpperCase();
  er.textContent='';
  if(captchaInput!==captchaCode){er.textContent='验证码错误，请重新输入';refreshCaptcha();document.getElementById('login-captcha').value='';document.getElementById('login-captcha').focus();return}
  var un=document.getElementById('login-user').value.trim(),pw=document.getElementById('login-pass').value.trim();
  if(!un||!pw){er.textContent='请输入邮箱和密码';return}
  btn.disabled=true;btn.textContent='请稍候...';
  try{
    if(loginMode==='login'){
      var r=await sb.auth.signInWithPassword({email:un,password:pw});
      if(r.error){loginFailCount++;er.textContent=trErr(r.error.message);return}
      loginFailCount=0;await onLoginSuccess(r.data.user);
    }else{
      var s=checkPwStrength(pw);if(!s.ok){er.textContent=s.msg;return}
      var r=await sb.auth.signUp({email:un,password:pw});
      if(r.error){er.textContent=trErr(r.error.message);return}
      if(r.data.user&&!r.data.session){er.textContent='请联系管理员关闭邮件确认';return}
      loginFailCount=0;await onLoginSuccess(r.data.user);
    }
  }catch(e){er.textContent='登录失败: '+(e.message||e.toString());console.error('handleLogin error:',e)}
  finally{btn.disabled=false;btn.textContent=loginMode==='register'?'注册':'登录'}
}
async function onLoginSuccess(user){
  currentUser=user;
  // Upsert profile
  var profile=null;
  try{var r2=await sb.from('profiles').upsert({user_id:user.id,email:user.email},{onConflict:'user_id'}).select('*').single();profile=r2.data}catch(e){console.error('profile upsert failed:',e);throw new Error('无法加载用户档案: '+(e.message||JSON.stringify(e)))}
  try{sb.from('profiles').update({last_login_at:new Date().toISOString()}).eq('user_id',user.id).then(function(){}).catch(function(){})}catch(e){}

  // === 多公司支持 ===
  isSuperAdmin=isPlatformSuperProfile(profile);
  document.getElementById('login-user').value='';
  document.getElementById('login-pass').value='';
  document.getElementById('login-screen').classList.add('hidden');

  // 获取所有公司成员关系
  var memberships=[];
  dbg('profile after upsert:',{role:profile&&profile.role,company_id:profile&&profile.company_id,active_company_id:profile&&profile.active_company_id});
  try{
    var memResp=await sb.rpc('get_my_memberships');
    if(!memResp.error&&memResp.data)memberships=memResp.data;
  }catch(e){console.error('get_my_memberships error:',e)}

  // 兼容旧数据：如果 memberships 为空但有 profile.company_id
  if(memberships.length===0&&profile&&profile.company_id){
    memberships.push({company_id:profile.company_id,company_name:'默认公司',role:profile.role==='super_admin'?'admin':(profile.role||'member'),status:'active'});
  }

  allMyCompanies=memberships;
  dbg('allMyCompanies set to:',JSON.parse(JSON.stringify(allMyCompanies)));

  // 决定激活哪家公司
  if(memberships.length===0){
    // 无任何公司：检查注册中的公司或邀请
    var {data:pend}=await sb.from('companies').select('id,name,status').eq('created_by',user.id).order('created_at',{ascending:false}).limit(1);
    if(pend&&pend.length>0&&pend[0].status==='pending'){showPendingScreen(pend[0].name);return}
    // 检查邀请
    var {data:invites}=await sb.from('invitations').select('*').eq('to_email',user.email).eq('status','pending');
    if(invites&&invites.length>0){showMyInvitations(invites);return}
    showCompanyRegScreen();return;
  }

  if(memberships.length===1){
    // 只有一家公司，直接激活
    currentCompanyId=memberships[0].company_id;
    currentCompanyRole=memberships[0].role||'member';
    currentCompanyName=memberships[0].company_name||'';
  }else{
    // 多家公司，尝试从 profiles.active_company_id 恢复
    var activeCid=profile&&profile.active_company_id;
    var found=memberships.find(function(m){return m.company_id===activeCid});
    if(found){
      currentCompanyId=found.company_id;
      currentCompanyRole=found.role||'member';
      currentCompanyName=found.company_name||'';
    }else{
      // 弹公司选择器
      showCompanySelector(memberships);
      return;
    }
  }

  // 更新 profiles.active_company_id（只写激活公司；role 由数据库守卫，
  // 前端写 role 会被 guard_profile_privileges 还原，且超管身份不再靠这条写入维持）
  try{await sb.from('profiles').update({active_company_id:currentCompanyId}).eq('user_id',user.id)}catch(e){}
  // Load departments and set currentUser.department for permission checks
  if(currentCompanyId){
    var {data:depts}=await sb.from('departments').select('*').eq('company_id',currentCompanyId);
    if(depts&&depts.length){
      allDepartments=depts;
      if(profile&&profile.department_id){
        var myDept=depts.find(function(d){return d.id===profile.department_id});
        if(myDept)currentUser.department=myDept.name;
      }
    }
  }
  // Sync currentUserRole for code that still uses the old variable
  currentUserRole=isSuperAdmin?'super_admin':currentCompanyRole; // 平台超管身份来自 profiles.role+平台邮箱，不能被 company_memberships.role(超管在 1734 只是 admin)覆盖
  document.getElementById('main-screen').classList.remove('hidden');
  updateCompanyUIBadge();
  if(isAdmin())document.getElementById('tab-admin').classList.remove('hidden');
  if(isSuperAdmin){document.getElementById('admin-tab-companies-manage').classList.remove('hidden');document.getElementById('admin-tab-companies').classList.remove('hidden');}
  pollNotifications();
  writeOpLog('login','auth',currentUser.id,currentUser.email,'用户登录');
  switchTab('analytics');
  // 恢复上次使用的模式（项目模式 / ToC 模式）
  if(typeof applyCrmMode==='function')applyCrmMode();
}

// === 多公司：切换激活公司 ===
async function switchActiveCompany(companyId){
  var mem=allMyCompanies.find(function(m){return m.company_id===companyId});
  if(!mem)return;
  try{await sb.rpc('set_active_company',{p_company_id:companyId})}catch(e){console.error('set_active_company failed:',e)}
  currentCompanyId=companyId;
  currentCompanyRole=mem.role||'member';
  currentCompanyName=mem.company_name||'';
  currentUserRole=isSuperAdmin?'super_admin':currentCompanyRole; // 平台超管身份来自 profiles.role+平台邮箱，不能被 company_memberships.role(超管在 1734 只是 admin)覆盖
  updateCompanyUIBadge();
  // 重新加载所有数据
  location.reload();
}

function updateCompanyUIBadge(){
  var badge=document.getElementById('current-company-badge');
  if(badge){
    badge.textContent=currentCompanyName||'未选择公司';
    badge.title='点击切换公司';
  }
}

// === 多公司：公司选择器 ===
function showCompanySelector(memberships){
  dbg('showCompanySelector incoming:',JSON.parse(JSON.stringify(memberships)));
  var overlay=document.createElement('div');
  overlay.className='modal-overlay';
  overlay.style.cssText='position:fixed;top:0;left:0;width:100vw;height:100vh;background:rgba(0,0,0,0.5);z-index:20000;display:flex;align-items:center;justify-content:center';
  var html='<div class="modal" style="background:var(--card);border-radius:12px;padding:24px;max-width:420px;width:90%;max-height:80vh;overflow-y:auto">';
  html+='<h3 style="margin:0 0 16px">选择公司</h3>';
  html+='<p style="color:var(--muted);font-size:14px;margin:0 0 16px">你在以下公司有职位，请选择进入哪家公司：</p>';
  for(var i=0;i<memberships.length;i++){
    var m=memberships[i];
    var roleLabel=m.role==='admin'?'管理员':m.role==='editor'?'编辑':'成员';
    html+='<div onclick="closeModal();switchActiveCompany('+m.company_id+')" style="cursor:pointer;padding:12px;border:1px solid var(--border);border-radius:8px;margin-bottom:8px;transition:all 0.2s" onmouseenter="this.style.borderColor=&#39;var(--primary)&#39;;this.style.background=&#39;var(--bg)&#39;" onmouseleave="this.style.borderColor=&#39;var(--border)&#39;;this.style.background=&#39;transparent&#39;">';
    html+='<div style="font-weight:600">'+escHtml(m.company_name||'未命名公司')+'</div>';
    html+='<div style="font-size:13px;color:var(--muted)">'+roleLabel+'</div>';
    html+='</div>';
  }
  html+='<button class="btn-sm btn-sm-primary" onclick="closeModal();showCompanyRegScreen()" style="width:100%;margin-bottom:8px">＋ 注册新公司</button>';
  html+='<button class="btn-sm" onclick="closeModal()" style="width:100%">取消</button>';
  html+='</div>';
  overlay.innerHTML=html;
  overlay.onclick=function(e){if(e.target===overlay)closeModal()};
  document.body.appendChild(overlay);
}

function closeModal(){
  var overlays=document.querySelectorAll('.modal-overlay');
  for(var i=overlays.length-1;i>=0;i--){
    var ov=overlays[i];
    if(ov.style.zIndex&&parseInt(ov.style.zIndex)>=20000){ov.remove();break}
  }
  // Clean up temp overlays
  var allOv=document.querySelectorAll('.modal-overlay');
  for(var j=allOv.length-1;j>=0;j--){
    var o=allOv[j];
    if(parseInt(o.style.zIndex||'0')>=20000)o.remove();
  }
}

// === 多公司：我的邀请列表 ===
function showMyInvitations(invitations){
  var overlay=document.createElement('div');
  overlay.className='modal-overlay';
  overlay.style.cssText='position:fixed;top:0;left:0;width:100vw;height:100vh;background:rgba(0,0,0,0.5);z-index:20000;display:flex;align-items:center;justify-content:center';
  var html='<div class="modal" style="background:var(--card);border-radius:12px;padding:24px;max-width:450px;width:90%;max-height:80vh;overflow-y:auto">';
  html+='<h3 style="margin:0 0 16px">入职邀请</h3>';
  html+='<p style="color:var(--muted);font-size:14px;margin:0 0 16px">以下公司邀请你加入：</p>';
  for(var i=0;i<invitations.length;i++){
    var inv=invitations[i];
    html+='<div style="padding:12px;border:1px solid var(--border);border-radius:8px;margin-bottom:8px">';
    html+='<div style="font-weight:600;margin-bottom:6px">公司ID: '+inv.from_company_id+'</div>';
    html+='<div style="display:flex;gap:8px">';
    html+='<button class="btn-sm btn-sm-primary" onclick="handleInvite('+inv.id+',&quot;accept&quot;)">接受</button>';
    html+='<button class="btn-sm" onclick="handleInvite('+inv.id+',&quot;reject&quot;)">拒绝</button>';
    html+='</div></div>';
  }
  html+='<button class="btn-sm" onclick="closeModal()" style="width:100%;margin-top:8px">关闭</button>';
  html+='</div>';
  overlay.innerHTML=html;
  overlay.onclick=function(e){if(e.target===overlay)closeModal()};
  document.body.appendChild(overlay);
}

async function handleInvite(invitationId,action){
  try{
    var r=await sb.rpc('handle_invitation',{p_invitation_id:invitationId,p_action:action});
    if(r.error){showToast(r.error.message||'操作失败');return}
    closeModal();
    if(action==='accept'){
      showToast('已加入公司！正在刷新...');
      // Reload memberships and activate
      var memResp=await sb.rpc('get_my_memberships');
      if(!memResp.error&&memResp.data){
        allMyCompanies=memResp.data;
        closeModal();
        location.reload();
      }
    }else{
      showToast('已拒绝邀请');
    }
  }catch(e){showToast('操作失败: '+(e.message||e.toString()))}
}

// === 管理面板：成员管理 ===
async function loadCompanyMembersForAdmin(){
  var list=document.getElementById('member-list');
  if(!list)return;
  list.innerHTML='<div style="text-align:center;color:var(--muted);padding:20px">加载中...</div>';
  try{
    var r=await sb.rpc('list_company_members',{p_company_id:currentCompanyId});
    if(r.error){list.innerHTML='<div class="empty-state">加载失败: '+r.error.message+'</div>';return}
    // 服务端 list_company_members 已剔除平台超管，这里再兜一层：
    // 其他公司的任何成员都不应看到超管账号
    var members=(r.data||[]).filter(function(m){
      return String((m&&m.email)||'').trim().toLowerCase()!==PLATFORM_SUPER_EMAIL;
    });
    if(members.length===0){list.innerHTML='<div class="empty-state">暂无成员</div>';return}
    var html='';
    for(var i=0;i<members.length;i++){
      var m=members[i];
      var roleLabel=m.role==='admin'?'管理员':m.role==='editor'?'编辑':'成员';
      var canManage=currentCompanyRole==='admin'&&m.user_id!==currentUser.id;
      html+='<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid var(--border)">';
      html+='<div><div style="font-weight:600">'+escHtml(m.display_name||m.email||'未命名')+'</div><div style="font-size:12px;color:var(--muted)">'+escHtml(m.email||'')+(m.department_name?' · '+escHtml(m.department_name):'')+' · '+roleLabel+'</div></div>';
      if(canManage){
        html+='<div style="display:flex;gap:6px">';
        if(m.role!=='admin')html+='<button class="btn-sm" onclick="promoteMember(&quot;'+m.user_id+'&quot;)" title="提升为管理员">设管理</button>';
        html+='<button class="btn-sm" style="color:var(--danger)" onclick="removeMemberFromCompany(&quot;'+m.user_id+'&quot;)">移除</button>';
        html+='</div>';
      }
      html+='</div>';
    }
    list.innerHTML=html;
  }catch(e){list.innerHTML='<div class="empty-state">加载失败</div>';console.error(e)}
}

async function promoteMember(userId){
  if(!await uiConfirm('确认提升该成员为管理员？'))return;
  try{
    // 直连改成员关系会命中 RLS 的 0 行静默失败，统一走代理（校验本公司管理员身份）
    var r=await callAdmin('update','company_memberships',{payload:{role:'admin'},filters:[{col:'user_id',op:'eq',val:userId},{col:'company_id',op:'eq',val:currentCompanyId}],query:'id'});
    if(!r||r.error){showToast('提升失败: '+((r&&r.error&&r.error.message)||'未知错误'));return}
    if(!r.data||r.data.length===0){showToast('未生效：目标不是本公司成员');return}
    showToast('已提升为管理员');
    loadCompanyMembersForAdmin();
  }catch(e){showToast('操作失败: '+(e.message||e.toString()))}
}

async function removeMemberFromCompany(userId){
  if(!await uiConfirm('确认移除该成员？该成员将失去对该公司数据的访问权限。'))return;
  try{
    var r=await sb.rpc('remove_member',{p_company_id:currentCompanyId,p_user_id:userId});
    if(r.error){showToast(r.error.message);return}
    showToast('已移除');
    loadCompanyMembersForAdmin();
  }catch(e){showToast('操作失败: '+(e.message||e.toString()))}
}

// === 多公司：成员管理面板开关 ===
function toggleMemberPanel(){
  var panel=document.getElementById('member-panel');
  if(!panel)return;
  var hidden=panel.classList.contains('hidden');
  if(hidden){panel.classList.remove('hidden');loadCompanyMembersForAdmin()}else{panel.classList.add('hidden')}
}

async function inviteMemberToCompany(){
  var email=document.getElementById('invite-email-input');
  var role=document.getElementById('invite-role-select');
  if(!email||!email.value.trim()){showToast('请输入邮箱');return}
  try{
    var r=await sb.rpc('invite_member',{p_company_id:currentCompanyId,p_email:email.value.trim(),p_role:role?role.value:'member'});
    if(r.error){showToast(r.error.message);return}
    showToast('邀请已发送！');
    if(email)email.value='';
  }catch(e){showToast('邀请失败: '+(e.message||e.toString()))}
}

// === 多公司：currentUserRole 是 profiles.role（超管保持 super_admin）
// currentCompanyRole 是当前企业内的角色（admin/editor/member）
// 不再用代理覆盖 currentUserRole，改为分别判断
let currentUserRole='user';
async function doLogout(){await sb.auth.signOut();currentUser=null;allClients=[];allContacts=[];customTypes=[];document.getElementById('main-screen').classList.add('hidden');document.getElementById('login-screen').classList.remove('hidden')}


/* ==============================================================
   真名核对提示（2026-11-28 用户要求）
   --------------------------------------------------------------
   用户原话：「如果（查到）真名，即使我确认过的也可能不准，比如『王老师』，
             真名可能叫『王海』，后续你查到了要给我提示让我确认。」
   于是定下三条：
     1) 已确认（〔已人工确认〕）与手工录入的行，**任何自动流程都不许改姓名**
        —— 采集端的 contact-guard 已经拦住，前端这里也不做任何自动回写；
     2) 但「查到的真名」必须摆到界面上：联系人条目上出 🔎 提示，
        用户点「用这个」才落库，点「忽略」就不再提示；
     3) 采纳时留痕：〔改名留痕·原「王老师」→王海·日期〕依据:<url>
        **必须用「依据:」不能用「公告:」** —— 后者会让 contact-guard 把这行
        判成 derived（脚本派生），人工/已确认的保护就丢了。
   ============================================================== */

/* 称谓后缀：出现即说明这只是「姓 + 称呼」，不是完整姓名 */
var CT_NAME_HONORIFIC=['老师','主任','经理','科长','处长','局长','部长','院长','校长','书记','队长',
  '站长','所长','厂长','店长','主管','会计','出纳','师傅','先生','女士','小姐','专员','助理','秘书','工','总'];
/* 纯角色词：连姓都没有 */
var CT_NAME_ROLE=/^(联系人|经办人|负责人|采购人|甲方联系人|集成商联系人|甲方|采购单位|未知|不详|待定|无名|姓名不详|暂无|无)$/;
/* 掩码：王某 / 李某某 / 王XX / 张* */
var CT_NAME_MASK=/[某Xx*＊]{1,}$/;

/** 去掉括号补充说明与首尾空白：「王老师（采购科）」→「王老师」 */
function ctCleanName(name){
  return String(name==null?'':name).replace(/[（(][^）)]*[）)]/g,'').replace(/\s+/g,'').trim();
}
/** 拆出称谓：「王老师」→ {stem:'王', suffix:'老师'}；不是称谓返回 null */
function ctHonorificOf(name){
  var n=ctCleanName(name);
  for(var i=0;i<CT_NAME_HONORIFIC.length;i++){
    var s=CT_NAME_HONORIFIC[i];
    if(n.length>s.length&&n.slice(-s.length)===s)return {stem:n.slice(0,n.length-s.length),suffix:s};
  }
  return null;
}
/**
 * 姓名可信度：
 *   'placeholder' 号码占位（姓名就是号码，或根本没填）
 *   'role'        纯角色词（联系人 / 经办人）
 *   'masked'      掩码（王某 / 李某某）
 *   'honorific'   称谓（王老师 / 李主任 / 张工）
 *   'real'        看起来是真名
 */
function ctNameKind(co){
  var n=ctCleanName(co&&co.name);
  if(!n)return 'placeholder';
  if(ctPlaceholderOf(co))return 'placeholder';
  if(CT_NAME_ROLE.test(n))return 'role';
  if(CT_NAME_MASK.test(n))return 'masked';
  if(ctHonorificOf(n))return 'honorific';
  return 'real';
}
/** 姓名不够可信 → 值得提示真名候选 */
function ctNameFuzzy(co){ return ctNameKind(co)!=='real'; }

/** 一行身上的手机号（11 位、1[3-9] 开头）。座机不参与跨行比人（总机一号多人是常态） */
function ctRowMobiles(row){
  var out=[],seen={};
  var add=function(v){
    if(Array.isArray(v)){v.forEach(add);return}
    if(v==null)return;
    var s=String(v).trim();
    if(!s)return;
    try{
      var j=JSON.parse(s);
      if(Array.isArray(j)){j.forEach(add);return}
    }catch(e){}
    s.split(/[\/,，;；\s]+/).forEach(function(x){
      var d=String(x||'').replace(/\D/g,'');
      if(/^1[3-9]\d{9}$/.test(d)&&!seen[d]){seen[d]=1;out.push(d)}
    });
  };
  add(row&&row.phone);add(row&&row.landline);
  add(row&&row.phones);add(row&&row.landlines);
  return out;
}

/** 备注追加（幂等；保留原有分隔符风格） */
function ctAppendNote(notes,text){
  var s=String(notes==null?'':notes).trim();
  var t=String(text||'').trim();
  if(!t)return s;
  if(s.indexOf(t)>=0)return s;
  if(!s)return t;
  return /[；;]\s*$/.test(s)?s+t:s+'；'+t;
}
/**
 * 改名留痕。**「依据:」不能写成「公告:」**，否则这行会被判成脚本派生（derived），
 * 已确认/人工保护失效。
 */
function ctNameTraceNote(oldName,newName,url,at){
  var d=at?String(at).slice(0,10):(function(){
    var x=new Date(),p=function(n){return (n<10?'0':'')+n};
    return x.getFullYear()+'-'+p(x.getMonth()+1)+'-'+p(x.getDate());
  })();
  var from=ctCleanName(oldName)||'（空）';
  var t='〔改名留痕·原「'+from+'」→'+ctCleanName(newName)+'·'+d+'〕';
  var u=String(url||'').trim();
  if(u)t+='依据:'+u;
  return t;
}

/** 候选去重 + 打分：同姓/同前缀的排前面，其次有公告链接的，再次出现次数多的 */
function ctRankNameCandidates(co,list){
  var cur=ctCleanName(co&&co.name);
  var kind=ctNameKind(co);
  var hon=ctHonorificOf(cur);
  var stem=hon?hon.stem:'';
  var by={},out=[];
  (list||[]).forEach(function(it){
    var nm=ctCleanName(it&&it.name);
    if(!nm)return;
    if(nm===cur)return;                       // 与当前一致，没必要提示
    if(CT_NAME_ROLE.test(nm))return;
    if(CT_NAME_MASK.test(nm))return;
    if(ctHonorificOf(nm))return;               // 候选本身也是「王老师」，不算真名
    if(/^\d{7,}$/.test(nm.replace(/\D/g,'')))return;
    var k=nm;
    if(!by[k]){by[k]={name:nm,froms:[],url:'',cnt:0,why:''}}
    var t=by[k];t.cnt++;
    var f=String(it.from||'').trim();
    if(f&&t.froms.indexOf(f)<0)t.froms.push(f);
    if(!t.url&&it.url)t.url=String(it.url);
    if(!t.why&&it.why)t.why=String(it.why);
  });
  Object.keys(by).forEach(function(k){
    var t=by[k];
    // 号码占位：号码本身就是身份，同号即同一人 → 都算强证据
    // 「王老师」：只有同姓才算强证据（王老师 → 王海）；
    //            「杨老师 → 廖婷婷」多半是同号的另一个人，不能当候选
    if(kind!=='honorific')t.strong=true;
    else if(stem&&t.name.indexOf(stem)===0)t.strong=true;
    else t.strong=false;
    out.push(t);
  });
  out.sort(function(a,b){
    if(a.strong!==b.strong)return a.strong?-1:1;
    if(!!a.url!==!!b.url)return a.url?-1:1;
    return b.cnt-a.cnt;
  });
  return out;
}

/**
 * 从全量联系人（allContacts）里找「同手机号的真名」。
 * 只认同手机号：座机是单位总机，一个号挂好几个人属正常，拿来做候选会把别人的名字贴过来。
 */
function ctNameCandidatesFromContacts(co,pool){
  var mine=ctRowMobiles(co);
  if(!mine.length)return [];
  var list=[],seenId={};
  (pool||[]).forEach(function(o){
    if(!o||String(o.id)===String(co&&co.id))return;
    if(seenId[o.id])return;
    if(ctNameKind(o)!=='real')return;
    var nums=ctRowMobiles(o);
    for(var i=0;i<nums.length;i++){
      if(mine.indexOf(nums[i])>=0){
        seenId[o.id]=1;
        list.push({name:o.name,from:(o.client_id&&co&&o.client_id===co.client_id)?'本公司同号':'库内同号',url:'',why:''});
        break;
      }
    }
  });
  return ctRankNameCandidates(co,list);
}
/** 从线索池（lead_pool）行里找候选：号码对上才认，姓名必须是真名 */
function ctNameCandidatesFromLeads(co,leads){
  var mine=ctRowMobiles(co);
  if(!mine.length)return [];
  var list=[];
  (leads||[]).forEach(function(l){
    var nums=ctRowMobiles({phone:(l&&(l.contact_mobile||l.contact_phone))||''});
    var hit=false;
    for(var i=0;i<nums.length;i++)if(mine.indexOf(nums[i])>=0){hit=true;break}
    if(!hit)return;
    var nm=ctCleanName(l&&l.contact_name);
    if(!nm)return;
    list.push({name:nm,from:'线索池',url:String((l&&l.source_url)||''),why:String((l&&l.project_name)||'')});
  });
  return ctRankNameCandidates(co,list);
}
/** 两路候选合并（联系人池优先，线索池补充） */
function ctMergeNameCandidates(a,b){
  var m={},out=[];
  (a||[]).concat(b||[]).forEach(function(t){
    if(!t||!t.name)return;
    if(!m[t.name]){m[t.name]={name:t.name,froms:[],url:t.url||'',cnt:0,why:t.why||'',strong:!!t.strong};out.push(m[t.name])}
    var x=m[t.name];
    (t.froms||[]).forEach(function(f){if(x.froms.indexOf(f)<0)x.froms.push(f)});
    if(!x.url&&t.url)x.url=t.url;
    if(!x.why&&t.why)x.why=t.why;
    if(t.strong)x.strong=true;
    x.cnt+=(t.cnt||1);
  });
  out.sort(function(a,b){
    if(a.strong!==b.strong)return a.strong?-1:1;
    if(!!a.url!==!!b.url)return a.url?-1:1;
    return b.cnt-a.cnt;
  });
  return out;
}

/* ── 忽略记录（localStorage，不写任何库表） ── */
var CT_NAME_HINT_MUTE_KEY='grsds_ct_name_hint_mute';
function ctNameHintMuteMap(){
  try{
    var raw=localStorage.getItem(CT_NAME_HINT_MUTE_KEY);
    var o=raw?JSON.parse(raw):{};
    return (o&&typeof o==='object')?o:{};
  }catch(e){return {}}
}
function ctNameHintMuted(id,name){
  var m=ctNameHintMuteMap();
  return !!m[String(id)+'|'+ctCleanName(name)];
}
function ctMuteNameHint(id,name){
  try{
    var m=ctNameHintMuteMap();
    m[String(id)+'|'+ctCleanName(name)]=Date.now();
    localStorage.setItem(CT_NAME_HINT_MUTE_KEY,JSON.stringify(m));
    return true;
  }catch(e){return false}
}

/**
 * 对外可展示的候选：称谓类姓名只留同姓候选。
 * 「杨老师 → 廖婷婷」这种同号不同姓的，宁可不提示，也不能把别人的名字贴上去。
 */
function ctVisibleNameCands(co,cands){
  var l=cands||[];
  if(ctNameKind(co)!=='honorific')return l;
  var hon=ctHonorificOf(co&&co.name);
  var stem=hon?hon.stem:'';
  if(!stem)return [];
  return l.filter(function(t){return t.name.indexOf(stem)===0});
}
/**
 * 联系人 → 提示对象。没有可提示内容返回 null。
 *   mode='fill'     当前姓名不可信（号码占位/称谓/角色词）→ 帮你补真名
 *   mode='conflict' 当前是真名，但同号别处出现不同真名 → 提醒你核对（可能挂错人了）
 */
function ctNameHintOf(co,pool,leads){
  var cands=ctVisibleNameCands(co,ctMergeNameCandidates(ctNameCandidatesFromContacts(co,pool),ctNameCandidatesFromLeads(co,leads)));
  if(!cands.length)return null;
  var visible=cands.filter(function(t){return !ctNameHintMuted(co&&co.id,t.name)});
  if(!visible.length)return null;
  var kind=ctNameKind(co);
  return {mode:kind==='real'?'conflict':'fill',kind:kind,items:visible};
}

/* ── 客户页「冲突筛选」统计（2026-11-29 用户要求）─────────────────────
 * 口径与联系人行上那条 🔎 提示完全一致，不另造一套：
 *   conflict 同号不同名（真名行同号另有不同真名）→ 疑似错挂，需核对
 *   fill     号码占位/称谓行同号查到更完整真名 → 待补名
 *   office   已标注「疑似单位办公电话」→ 已确认的特殊情况，不计入待处理冲突
 * 已标 office 的行 conflict 豁免（与表单/360 的提示豁免一致）；被「忽略」的候选不再计数。
 * 客户页没有线索池缓存，只算库内同号候选（leads 传空数组）。
 */
var _ctConflictIdx=null,_ctConflictIdxSrc=null;
function ctConflictIndex(){
  if(_ctConflictIdxSrc!==allContacts){_ctConflictIdx=ctMobileNameIndex(allContacts);_ctConflictIdxSrc=allContacts}
  return _ctConflictIdx;
}
/**
 * 联系人「内容」被改了（数组引用没变，只是某行 notes/name/phone 被 PATCH）→
 * 所有按 allContacts 引用缓存的索引都必须显式失效，否则客户页冲突统计、360 提示、联系人查找
 * 都还拿着旧数据 —— 表现就是「改完了，客户卡片还显示冲突」。
 * 各模块里的索引变量都是全局 var，这里统一清；调用方再 renderList() 重绘客户页。
 */
function invalidateContactIndexes(){
  _ctConflictIdx=null;_ctConflictIdxSrc=null;
  _contactsIdx=null;_contactsIdxSrc=null;
  _contactByIdIdx=null;_contactByIdSrc=null;
  _c360NmIdx=null;_c360NmIdxSrc=null;
}
/** 与 c360NameHintOf 同口径，但走手机号索引（客户页要一次扫全库，不能用 O(n) 的数组版） */
function ctNameHintFromIndex(co,idx){
  var cands=ctVisibleNameCands(co,ctMergeNameCandidates(ctNameCandidatesFromIndex(co,idx),[]));
  var items=cands.filter(function(t){return !ctNameHintMuted(co&&co.id,t.name)});
  if(!items.length)return null;
  var kind=ctNameKind(co);
  return {mode:kind==='real'?'conflict':'fill',kind:kind,items:items};
}
function clientConflictStats(c,rows){
  var out={conflict:0,fill:0,office:0,total:0};
  if(!c)return out;
  if(!rows)rows=(typeof contactsOf==='function')?contactsOf(c.id):[];
  var idx=ctConflictIndex();
  for(var i=0;i<(rows||[]).length;i++){
    var co=rows[i];
    if(!co)continue;
    var isOffice=ctOfficeOf(co);
    if(isOffice)out.office++;
    var hint=ctNameHintFromIndex(co,idx);
    if(!hint)continue;
    if(hint.mode==='conflict'){
      if(isOffice)continue;   // 办公电话是已确认的特殊情况，不再当冲突
      out.conflict++;
    }else if(hint.mode==='fill')out.fill++;
  }
  out.total=out.conflict+out.fill;
  return out;
}

/* ── 补充：占位标记清理 + 手机号→真名索引（360 一次构建，避免逐行扫全库） ── */

/** 与采集端 G.clearPlaceholderTag() 同一套规则：只摘标记本身，其它备注原样保留 */
function ctClearPlaceholderTag(notes){
  return String(notes==null?'':notes)
    .replace(/〔占位·待补姓名〕[^；;]*/g,'')
    .replace(/[；;]\s*[；;]/g,'；')
    .replace(/^[；;\s]+|[；;\s]+$/g,'');
}

/**
 * 建「手机号 → 真名行」索引。
 * 全库 4500+ 联系人逐行扫一遍要几十毫秒，客户 360 里有十几个联系人就会卡，
 * 所以只建一次（调用方按 allContacts 的引用做缓存）。
 */
function ctMobileNameIndex(pool){
  var idx={};
  (pool||[]).forEach(function(o){
    if(!o)return;
    if(ctNameKind(o)!=='real')return;
    var nm=ctCleanName(o.name);
    if(!nm)return;
    ctRowMobiles(o).forEach(function(m){
      if(!idx[m])idx[m]=[];
      var hit=idx[m].some(function(x){return String(x.id)===String(o.id)});
      if(!hit)idx[m].push({id:o.id,name:nm,client_id:o.client_id});
    });
  });
  return idx;
}
/** 用索引找同手机号的真名候选（与 ctNameCandidatesFromContacts 等价，只是快） */
function ctNameCandidatesFromIndex(co,idx){
  if(!idx)return [];
  var mine=ctRowMobiles(co);
  if(!mine.length)return [];
  var list=[],seen={};
  mine.forEach(function(m){
    (idx[m]||[]).forEach(function(o){
      if(!o||String(o.id)===String(co&&co.id))return;
      if(seen[o.id])return;
      seen[o.id]=1;
      list.push({name:o.name,from:(o.client_id&&co&&o.client_id===co.client_id)?'本公司同号':'库内同号',url:'',why:''});
    });
  });
  return ctRankNameCandidates(co,list);
}

/**
 * 采纳真名（**唯一允许改姓名的入口**，必须用户亲自点）。
 *   表单（coObj._new=true）→ 只改内存，随保存一起落库；
 *   已落库的行            → 立即 PATCH name+notes（notes 里写改名留痕）。
 * 返回 true = 已采纳；false = 用户取消 / 失败。
 */
async function ctAdoptNameFor(coObj,newName,url,opts){
  opts=opts||{};
  if(!coObj)return false;
  var old=String(coObj.name||'');
  var nn=ctCleanName(newName);
  if(!nn||nn===ctCleanName(old))return false;
  var okToGo=await uiConfirm(
    '把姓名「'+(old||'（空）')+'」改成「'+nn+'」？\n\n'
    +(url?('依据：'+url+'\n\n'):'')
    +'改完会在备注里留一条「原『'+(old||'（空）')+'』→'+nn+'」的记录，方便日后核对。\n'
    +'这条仍是你自己的数据，AI 采集不会自动修改它。',
    {okText:'用「'+nn+'」',danger:false}
  );
  if(!okToGo)return false;
  var notes=String(coObj.notes||'');
  if(ctPlaceholderOf(coObj))notes=ctClearPlaceholderTag(notes);   // 真名到了，占位标记就该摘掉
  notes=ctAppendNote(notes,ctNameTraceNote(old,nn,url));
  if(opts.memoryOnly||coObj._new){
    coObj.name=nn;coObj.notes=notes;
    return true;
  }
  var w=await safeWriteContacts('update',{name:nn,notes:notes},coObj.id);
  if(!w||!w.hit){
    showToast('改名失败：'+(((w&&w.error)||{}).message||'未命中该行'),'error');
    return false;
  }
  coObj.name=nn;coObj.notes=notes;
  return true;
}

/* ==========================================================================
   采纳真名时去重（2026-11-29 用户要求）
   场景：同一客户下同一个手机号，一条是占位行（姓名=号码），一条是已录入的真名行。
   点「疑似真名 → 用这个」后，不再把占位行改成真名造成两条一模一样，
   而是把占位行并入已有的真名行：保留真名行、删掉占位行，字段取并集，
   项目里的甲方负责人 / 中标人引用改指真名行，最终只留一条。
   ========================================================================== */
/** 列表字段归一：兼容库里的 JSON 字符串、表单里的数组、以及分隔串 */
function ctListOf(v){
  if(Array.isArray(v))return v.filter(function(x){return String(x==null?'':x).trim()}).map(function(x){return String(x).trim()});
  var s=String(v==null?'':v).trim();
  if(!s)return [];
  try{var j=JSON.parse(s);if(Array.isArray(j))return j.filter(function(x){return String(x==null?'':x).trim()}).map(function(x){return String(x).trim()})}catch(e){}
  return s.split(/[\/,，;；\s]+/).filter(Boolean);
}
/** 在同客户、同手机号里找「已经是待采纳真名」的真名行（库内其他联系人） */
function ctFindDupRealRow(coObj,newName,pool){
  var nn=ctCleanName(newName);
  var mine=ctRowMobiles(coObj);
  if(!nn||!mine.length)return null;
  var list=pool||allContacts||[];
  for(var i=0;i<list.length;i++){
    var x=list[i];
    if(!x||String(x.id)===String(coObj&&coObj.id))continue;
    if(x.client_id&&coObj&&coObj.client_id&&String(x.client_id)!==String(coObj.client_id))continue;
    if(ctNameKind(x)!=='real')continue;
    if(ctCleanName(x.name)!==nn)continue;
    var xm=ctRowMobiles(x),hit=false;
    for(var k=0;k<mine.length&&!hit;k++)hit=xm.indexOf(mine[k])>=0;
    if(hit)return x;
  }
  return null;
}
/**
 * 把占位行 drop 并入已有真名行 keep：保留 keep，删除 drop，迁移项目引用。
 * @returns {{ok:boolean}}
 */
async function ctMergeDupContact(drop,keep,newName){
  var patch={};
  // 号码 / 座机 / 邮箱取并集，只补 keep 没有的
  [['phone','phones'],['landline','landlines'],['email','emails']].forEach(function(pair){
    var k=pair[0];
    var base=ctListOf(keep[k]!==undefined?keep[k]:keep[pair[1]]);
    var extra=ctListOf(drop[pair[1]]!==undefined?drop[pair[1]]:drop[k]);
    var add=extra.filter(function(x){return base.indexOf(x)<0});
    if(add.length)patch[k]=JSON.stringify(base.concat(add));
  });
  // 文本字段：keep 空才取 drop
  ['dept','position','room','entered_date'].forEach(function(k){
    if(!String(keep[k]==null?'':keep[k]).trim()&&String(drop[k]==null?'':drop[k]).trim())patch[k]=drop[k];
  });
  // 备注：合并留痕 + 占位行里人工写的片段（AI 前缀不带过去，避免污染保留行来源判定）
  var d=new Date(),p=function(n){return (n<10?'0':'')+n};
  var day=d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());
  var trace='〔合并去重·占位行「'+ctCleanName(drop.name||'（空）')+'」并入「'+ctCleanName(keep.name||newName)+'」·'+day+'〕';
  var notes=ctAppendNote(String(keep.notes||''),trace);
  String(drop.notes||'').split(/[；;]/).forEach(function(seg){
    var s=String(seg||'').trim();
    if(!s||/^AI(导入|录入)/.test(s))return;
    notes=ctAppendNote(notes,s);
  });
  patch.notes=notes;

  // 1) 先更新保留行（成功后再删占位行，避免信息丢失）
  var uw=await safeWriteContacts('update',patch,keep.id);
  if(uw.hit===0){
    showToast('合并失败：更新已存在的联系人未成功'+(uw.error?'（'+((uw.error||{}).message||'')+'）':''),'error');
    return {ok:false};
  }
  for(var pk in patch)if(Object.prototype.hasOwnProperty.call(patch,pk))keep[pk]=patch[pk];

  // 2) 删除占位行（表单里刚新建、还没入库的行没有库记录，跳过）
  if(!drop._new){
    var dw=await safeWriteContacts('delete',null,drop.id);
    if(dw.hit===0){
      showToast('保留行已更新，但占位行删除失败，请手动删除','error');
      return {ok:false};
    }
  }
  // 内存里摘掉占位行
  [allContacts,formContacts].forEach(function(arr){
    if(!Array.isArray(arr))return;
    var ix=-1;
    for(var i=0;i<arr.length;i++)if(String(arr[i]&&arr[i].id)===String(drop.id)){ix=i;break}
    if(ix>=0)arr.splice(ix,1);
  });
  // 联系人索引按 allContacts 数组引用缓存，数组被 splice 后这个引用没变（原地改），
  // 必须显式失效，否则 contactById(占位id) 仍返回旧行、项目 chip 仍显示旧名。
  _contactByIdIdx=null;_contactByIdSrc=null;

  // 3) 「近期项目」里甲方负责人 / 中标人的关联改指保留行。
  //    ⚠ 不依赖 allClients 缓存（360 场景 / 客户未加载全时缓存里没有这一行）——
  //    直接从数据库现读该客户的 projects，改完再回写，最后同步内存里的客户行。
  var cidOfClient=String(keep.client_id||drop.client_id||'');
  if(cidOfClient){
    try{
      var raw=null;
      var q=await sb.from('clients').select('id,projects').eq('id',cidOfClient).limit(1);
      if(q&&!q.error&&q.data&&q.data.length)raw=q.data[0].projects;
      if(raw==null){
        var cliMem=(allClients||[]).filter(function(x){return String(x.id)===cidOfClient})[0];
        raw=cliMem?cliMem.projects:null;
      }
      var projs=[];
      try{projs=JSON.parse(raw||'[]');if(!Array.isArray(projs))projs=[]}catch(e){projs=[]}
      var from=String(drop.id),to=String(keep.id),changed=false;
      // 联系人 id 字段全集：甲方负责人（新/旧格式）+ 中标人姓名/电话；
      // bidder_client_id 是「客户 id」不是联系人 id，绝不能改。
      var ID_KEYS={cid:1,contact_id:1,phone_contact_id:1,client_owner_contact_id:1,bidder_contact_id:1,bidder_phone_contact_id:1};
      var walk=function(o){
        if(Array.isArray(o)){o.forEach(walk);return}
        if(!o||typeof o!=='object')return;
        for(var k in o)if(Object.prototype.hasOwnProperty.call(o,k)){
          if(ID_KEYS[k]){
            if(from&&String(o[k]==null?'':o[k])===from){
              o[k]=to;changed=true;
              // 负责人 chip 上的名字也是占位号码 → 一并换成真名
              if(String(o.name==null?'':o.name).trim()===String(drop.name||'').trim()){o.name=keep.name;changed=true}
            }
          }else if(o[k]&&typeof o[k]==='object')walk(o[k]);
        }
      };
      walk(projs);
      // 旧格式单串 client_owner 也带号码 → 顺手换成真名
      for(var pi=0;pi<projs.length;pi++){
        var p=projs[pi];
        if(p&&String(p.client_owner||'').trim()===String(drop.name||'').trim()){
          p.client_owner=keep.name;changed=true;
        }
      }
      if(changed){
        var rw=await safeWriteById('clients','update',{projects:JSON.stringify(projs)},cidOfClient);
        if(rw.hit){
          var cliMem2=(allClients||[]).filter(function(x){return String(x.id)===cidOfClient})[0];
          if(cliMem2)cliMem2.projects=JSON.stringify(projs);
        }else console.warn('[merge] 项目引用回写失败',rw.error);
      }
    }catch(e){console.warn('[merge] 项目引用迁移异常',e)}
  }
  return {ok:true};
}
/**
 * 采纳姓名线索的唯一入口：同客户同号已有同名真名行时合并为一条，否则普通改名。
 * @returns {{ok:boolean, merged:boolean, name:string}}
 */
async function ctAdoptNameSmart(coObj,newName,url){
  if(!coObj)return {ok:false};
  var nn=ctCleanName(newName);
  if(!nn)return {ok:false};
  var dup=ctFindDupRealRow(coObj,nn);
  if(!dup){
    var done=await ctAdoptNameFor(coObj,newName,url);
    return {ok:!!done,merged:false,name:done?ctCleanName(coObj.name):''};
  }
  var cli=(allClients||[]).filter(function(x){return String(x.id)===String(coObj.client_id)})[0];
  var cliName=cli?(cli.name||''):'';
  var ok=await uiConfirm(
    '「'+cliName+'」下，这个手机号已经有一条真名联系人「'+ctCleanName(dup.name)+'」。\n\n'
    +'确认后会把当前占位行合并进去：保留原有的「'+ctCleanName(dup.name)+'」，删除占位行；'
    +'占位行上它还没有的号码、邮箱、部门、职务、备注会补过去，项目里指向占位行的关联也会改到原有联系人。\n\n'
    +'最终只保留一条，不会出现两条一模一样的联系人。',
    {okText:'合并，只保留一条',danger:false}
  );
  if(!ok)return {ok:false};
  var r=await ctMergeDupContact(coObj,dup,nn);
  return {ok:!!r.ok,merged:!!r.ok,name:ctCleanName(dup.name)};
}
