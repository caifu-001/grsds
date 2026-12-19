// ==========================================================================
// grsds · 01-core.js  —  全局常量 / 全局状态 / callAdmin / dbg
// 源: js/app_v2.js 第 1-38 行（机械切片，未改一行代码）
// ==========================================================================
// === app.js — 模块化 JS，从 index.html 提取 ===
// 全局变量 (SUPABASE_URL, SUPABASE_ANON_KEY, SUPAFUNC_BASE) 已通过 HTML 中的 <script> 标签设置，此文件无需重复声明

// === 安全管理 API 代理 (P0-2 修复) ===
// 所有需 service_role 的操作统一走 Supabase Edge Function
// session 保障（第 5 轮）：supabase-js@2 的 getSession() 读的是内存里的 session。
// 浏览器阻止第三方存储（Tracking Prevention blocked access to storage）时，
// 刷新拿到的新 token 可能没写回 localStorage；页面重载后读回已被轮换作废的旧
// refresh_token → GoTrue 返回 400 "Refresh token is not valid"，自动刷新救不回来。
// 因此这里：
//  1) 发请求前只读 session，绝不主动刷新（并发刷新 + token 轮换正是 400 的元凶）；
//  2) 只在 401 时刷新，且全局单飞 —— N 个并发请求共用一次 refresh；
//  3) 刷新被 GoTrue 明确拒绝时熔断、清掉本地坏 session、提示重新登录。
var _adminRefreshFlight=null;      // refreshSession 单飞 Promise
var _adminAuthDead=false;          // refresh token 已判无效，必须重新登录
var _adminDeadToken='';            // 判死时的 token，用于识别「已重新登录」
var _adminAuthDeadNotified=false;  // 提示只弹一次，避免刷屏
function resetAdminAuthGuard(){_adminAuthDead=false;_adminDeadToken='';_adminAuthDeadNotified=false;_adminRefreshFlight=null}
async function validAdminSession(){
  // 只读内存，不触发网络请求；是否过期交给 401 分支统一处理。
  try{var r=await sb.auth.getSession();return (r&&r.data&&r.data.session)||null}catch(e){return null}
}
function _adminClearDeadSession(){
  // 只清 supabase-js@2 持久化的 session 键，避免页面重载后继续读回已作废的 refresh token
  try{for(var i=localStorage.length-1;i>=0;i--){var k=localStorage.key(i);if(k&&k.indexOf('auth-token')>=0)localStorage.removeItem(k)}}catch(e){}
}
function _adminNotifyReLogin(){
  if(_adminAuthDeadNotified)return;
  _adminAuthDeadNotified=true;
  var msg='登录状态已失效，请重新登录后再操作';
  try{if(typeof showToast==='function')showToast(msg,'error')}catch(e){}
  console.warn('[callAdmin] '+msg+'（refresh token 已被吊销或轮换作废，自动刷新无法恢复）');
}
function _adminMarkDead(token){
  _adminAuthDead=true;_adminDeadToken=token||'';_adminClearDeadSession();_adminNotifyReLogin();
}
async function refreshAdminSession(deadToken){
  if(_adminRefreshFlight)return _adminRefreshFlight;      // 单飞：并发 401 只发一次刷新
  _adminRefreshFlight=(async function(){
    try{
      var r=await sb.auth.refreshSession();
      if(r&&r.error){
        var m=String(r.error.message||r.error.msg||'');
        var st=Number(r.error.status||r.error.code||0);
        if(st===400||/refresh token|invalid_grant|already used|not valid|not found/i.test(m)){
          _adminMarkDead(deadToken);return null;
        }
        return null;
      }
      var s=r&&r.data&&r.data.session;
      if(s&&s.access_token){_adminAuthDead=false;return s}
      return null;
    }catch(e){
      var em=String((e&&(e.message||e.msg))||'');
      if((e&&Number(e.status)===400)||/refresh token|invalid_grant|already used|not valid|not found/i.test(em))_adminMarkDead(deadToken);
      return null;
    }
  })();
  var done=function(){_adminRefreshFlight=null};
  _adminRefreshFlight.then(done,done);
  return _adminRefreshFlight;
}
async function callAdmin(op,table,opts){
  opts=opts||{};
  if(_adminAuthDead){
    // 同页重新登录（doLogout 不 reload）后自动解除熔断：token 变了就是新会话
    var cur=await validAdminSession();
    var ct=(cur&&cur.access_token)||'';
    if(ct&&ct!==_adminDeadToken)resetAdminAuthGuard();
    else return{data:null,error:{message:'登录状态已失效，请重新登录后再操作',authExpired:true}};
  }
  try{
    var bodyObj={op:op,table:table,method:opts.method||'GET',payload:opts.payload||null,query:opts.query||'*',filters:opts.filters||null};
    // 透传额外参数（如 auth 操作的 userId/password）
    if(opts.userId!==undefined)bodyObj.userId=opts.userId;
    if(opts.password!==undefined)bodyObj.password=opts.password;
    var body=JSON.stringify(bodyObj);
    var ses=await validAdminSession();
    // 括号必须包住 token：原来写成 'Bearer '+token||'' ，+ 优先级高于 || ，
    // session 为 null 时会拼出字符串 'Bearer undefined' → 代理 401。
    // 没有 token 时不在这里短路，仍发一次请求，由 401 分支强制刷新重试兜底。
    var token=(ses&&ses.access_token)||'';
    var post=function(t){return fetch(SUPAFUNC_BASE,{method:'POST',headers:{'Content-Type':'application/json','apikey':SUPABASE_ANON_KEY,Authorization:'Bearer '+t},body:body})};
    var r=await post(token);
    if(r.status===401){
      await refreshAdminSession(token);                  // 单飞：并发只刷一次
      if(_adminAuthDead)return{data:null,error:{message:'登录状态已失效，请重新登录后再操作',authExpired:true}};
      // 重新读内存里的 session，不用 refresh 的返回值（并发时可能被覆盖）
      var g=await validAdminSession();
      var t2=(g&&g.access_token)||'';
      if(t2&&t2!==token)r=await post(t2);               // 只有拿到新 token 才重试一次
    }
    if(!r.ok){
      var txt=await r.text();
      console.error('callAdmin failed:',r.status,txt);
      if(r.status===401){
        _adminNotifyReLogin();
        return{data:null,error:{message:'登录状态已失效，请重新登录后再操作（代理仍返回 401）',authExpired:true}};
      }
      return{data:null,error:{message:'Admin API error: HTTP ' + r.status + ' - ' + (txt||'empty response')}};
    }
    return await r.json();
  }catch(e){console.error('callAdmin error:',e);return{data:null,error:{message:e.message||'Network error'}};}
}
// === 统一写通道（受 RLS 约束的表，如 clients / contacts）===
// 背景：clients 的读链路走 admin-proxy（service_role，绕过 RLS）能读到全公司数据，
// 写链路却是 anon key 直连、受 RLS 约束，两条链路权限不一致。当行级策略
// （如 users can update own clients）不覆盖目标行时，PostgREST 的 update / delete
// 会「命中 0 行却返回 200 且无 error」—— 静默失败：界面提示成功，数据实际没变。
// 因此统一走本函数：先直连写入并带 select('id') 取回真实受影响行数；0 行则按需回退
// 代理通道。admin-proxy 对非超管会自动注入 company_id 过滤，不会跨公司越权。
// 返回 { hit:实际命中行数, via:'direct'|'proxy'|'none', error:null|{message} }
// 注意：调用方必须判断 hit —— hit===0 即「没写进去」，不能再当成功。
// opts.col        过滤列名，默认 'id'（按其它列批量定位时用，如 col:'client_id'）
// opts.allowProxy 默认 true；false 表示只直连并如实上报，绝不回退代理
async function safeWriteById(table,op,payload,ids,opts){
  opts=opts||{};
  // 「最近修改」排序依赖 clients.updated_at：客户本体、归类、联系人计数、项目回写、
  // 回收站等都走这里，统一刷新时间戳，改完才会排到前面。调用方自带 updated_at 时以它为准；
  // 复制一份再改，不污染调用方随后用来更新本地缓存的那个对象。
  if(table==='clients'&&op==='update'&&payload&&typeof payload==='object'&&!Array.isArray(payload)&&payload.updated_at===undefined){
    var _p={};
    for(var _pk in payload)if(Object.prototype.hasOwnProperty.call(payload,_pk))_p[_pk]=payload[_pk];
    _p.updated_at=new Date().toISOString();
    payload=_p;
  }
  var col=opts.col||'id',allowProxy=opts.allowProxy!==false;
  ids=Array.isArray(ids)?ids.filter(Boolean):(ids==null?[]:[ids]);
  if(!ids.length)return{hit:0,via:'none',error:null};
  var r=null;
  try{
    var qb=sb.from(table);
    qb=op==='delete'?qb.delete():qb.update(payload);
    qb=ids.length===1?qb.eq(col,ids[0]):qb.in(col,ids);
    r=await qb.select('id');
  }catch(e){r={error:{message:(e&&e.message)||String(e)}}}
  if(r&&!r.error&&Array.isArray(r.data)&&r.data.length>0){
    return{hit:r.data.length,via:'direct',error:null};
  }
  // 0 行有两种可能：真的没有匹配行，或被 RLS 过滤掉了。
  // miss:true 表示「没有报错但一行都没写进去」这种合成文案，调用方据此区分
  // 「真报错（如列不存在）」与「只是没命中」，前者要中止，后者要再读一次去确认。
  var lastErr=(r&&r.error)||{message:'未命中任何行（可能被行级策略过滤）',miss:true};
  // 仅按主键 id 定位时才回退代理：回退靠 id 逐条 eq（不依赖代理未验证过的 in 语法），
  // 按其它列批量回退既无法逐条收敛、也可能越权。
  if(!allowProxy||col!=='id')return{hit:0,via:'none',error:lastErr};
  var hit=0;
  for(var i=0;i<ids.length;i++){
    var pr=await callAdmin(op,table,{payload:payload,filters:[{col:'id',op:'eq',val:ids[i]}]});
    if(pr&&!pr.error)hit+=Array.isArray(pr.data)?pr.data.length:1;
    else lastErr=(pr&&pr.error)||lastErr;
  }
  return{hit:hit,via:'proxy',error:hit?null:lastErr};
}
// contacts 专用：联系人的**读取本身也受 RLS 约束**（loadClients / 客户详情里的
// contacts 查询都是 anon 直连，没有走 callAdmin），所以「看不到 = 改不了」是一致的。
// 也正因如此，写入**绝不能**回退代理通道 —— 那等于替用户修改他根本看不见的数据，属越权。
// 这里只做「直连 + 行数校验」，把原来被静默吞掉的失败如实报出来。
async function safeWriteContacts(op,payload,ids,opts){
  opts=opts||{};
  return safeWriteById('contacts',op,payload,ids,{col:opts.col,allowProxy:false});
}
window.addEventListener('error',function(e){console.error('[global err]',e.message,e.filename,e.lineno)});
window.addEventListener('unhandledrejection',function(e){console.error('[unhandled promise]',e.reason)});
window.__wfDiag=false;  // 工作流诊断开关（生产默认关闭）
// 调试日志：生产环境静默（仅本地调试或显式打开诊断时输出；console.warn / console.error 始终保留）
var _CRM_DEBUG=(location.protocol==='file:')||/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
function dbg(){
  if(!_CRM_DEBUG&&!window.__wfDiag)return;
  try{console.log.apply(console,arguments)}catch(e){}
}
var _slc=document.getElementById('script-loaded-check');if(_slc)_slc.style.display='none';

const BUILTIN_TYPES=['甲方','集成商','设计院','运营商','国央企','党政','厂家','制造业','军队','司法','教育','医疗','供应商'];
const BUILTIN_COLORS=['#3B82F6','#10B981','#8B5CF6','#F59E0B','#EF4444','#DC2626','#06B6D4','#EC4899','#84CC16','#6366F1','#F97316','#14B8A6','#A855F7'];
const PALETTE=['#3B82F6','#10B981','#8B5CF6','#F59E0B','#EF4444','#06B6D4','#EC4899','#84CC16','#6366F1','#F97316','#14B8A6','#78716C','#0EA5E9','#D946EF','#E84C3D'];

let loginMode='login',currentUser=null,allClients=[],allContacts=[],allCompanies=[],allCompaniesMap={},currentFilter='all',currentProvince='all',selTypes=[],customTypes=[],newTypeColor=PALETTE[0];
// === 多公司支持 ===
let currentCompanyId=null,currentCompanyRole='member',currentCompanyName='',allMyCompanies=[];
// 显式声明：原先为隐式全局变量，登录前被读取会抛 ReferenceError
var isSuperAdmin=false;

// === 加载占位：骨架屏 ===
// 统一各列表的「加载中...」纯文字占位为骨架屏。返回的是可直接塞进已有网格/列表容器的 HTML 片段。
function skCards(n){
  var s='';
  for(var i=0;i<n;i++){
    s+='<div class="sk-card">'
      +'<div class="sk sk-line" style="width:34%"></div>'
      +'<div class="sk sk-line" style="width:72%;height:16px;margin-top:14px"></div>'
      +'<div class="sk sk-line" style="width:56%"></div>'
      +'<div class="sk sk-line" style="width:90%"></div>'
      +'<div class="sk sk-line" style="width:66%"></div>'
      +'<div class="sk sk-line" style="width:78%"></div>'
      +'<div class="sk sk-line" style="width:44%"></div>'
      +'</div>';
  }
  return s;
}
function skStatCards(n){
  var s='';
  for(var i=0;i<n;i++){
    s+='<div class="stat-card sk-stat">'
      +'<div class="sk sk-line" style="width:46px;height:24px;margin:2px auto 9px"></div>'
      +'<div class="sk sk-line" style="width:58px;margin:0 auto"></div>'
      +'</div>';
  }
  return s;
}
function skRows(n){
  var s='';
  for(var i=0;i<n;i++){
    s+='<div class="sk-row"><div class="sk sk-avatar"></div><div class="sk-grow">'
      +'<div class="sk sk-line" style="width:40%"></div>'
      +'<div class="sk sk-line" style="width:68%"></div></div>'
      +'<div class="sk sk-line sk-tail"></div></div>';
  }
  return s;
}
function skLines(n,widths){
  var s='';
  for(var i=0;i<n;i++){s+='<div class="sk sk-line" style="width:'+((widths&&widths[i])||'100%')+'"></div>'}
  return s;
}

// ==========================================================================
// 搜索排序：名称「完全匹配」永远排最前
// --------------------------------------------------------------------------
// 客户库里同一家单位常常挂着一堆下级：「重庆市公安局」下面有「重庆市公安局渝中分局」
// 「重庆市公安局XX派出所」。按录入顺序排列时，搜「重庆市公安局」分局反而排到本部前面，
// 选错客户的概率很高。统一口径：
//   0 名称完全匹配 → 1 名称前缀匹配 → 2 名称包含 → 3 只靠地址/项目/联系人等其它字段命中
// 比对前先去掉空白，避免「重庆市 公安局」这类录入差异让完全匹配失效。
// ==========================================================================
function searchNorm(s){return String(s==null?'':s).replace(/\s+/g,'').toLowerCase()}
// 关键词命中：原文命中即通过；输入里带空白时再去掉空白比一次（「重庆市 公安局」也能搜到）
function searchHit(text,kw){
  var s=String(text==null?'':text).toLowerCase();
  var q=String(kw==null?'':kw).toLowerCase();
  if(!q)return true;
  if(s.indexOf(q)>=0)return true;
  return /\s/.test(q)&&searchNorm(s).indexOf(searchNorm(q))>=0;
}
function searchNameRank(name,kw){
  var n=searchNorm(name);
  var q=searchNorm(kw);
  if(!q)return 0;
  if(!n)return 3;
  if(n===q)return 0;
  if(n.indexOf(q)===0)return 1;
  if(n.indexOf(q)>=0)return 2;
  return 3;
}
// 按名称匹配度稳定排序：同分保持原有顺序（客户列表不按招标日期排序，别打乱原有观感）
function sortBySearchRank(list,kw){
  var arr=list||[];
  if(arr.length<2)return arr.slice();
  var tmp=[];
  for(var i=0;i<arr.length;i++)tmp.push({v:arr[i],i:i,r:searchNameRank(arr[i]&&arr[i].name,kw)});
  tmp.sort(function(a,b){return (a.r-b.r)||(a.i-b.i)});
  var out=[];
  for(var j=0;j<tmp.length;j++)out.push(tmp[j].v);
  return out;
}
// ==========================================================================
// 省份 / 地区解析（客户分类用）
// ---------------------------------------------------------------------------
// 现状：甲方客户绝大多数在重庆，后续要拓外地市场。clients 表原本没有省份列，
// 全靠地址猜；这里做统一解析，前端任何地方都用同一套口径：
//   1) 手工指定的 c.province（执行 add_client_province.sql 后才有）优先
//   2) 详细地址里的省份名
//   3) 单位名称里的省份名（很多客户地址为空，但名字带「重庆」「北京」）
//   4) 重庆区县名兜底（地址只写「奉节县…」「学府大道…」的也是重庆）
// 名称兜底有轻微误伤风险（如「重庆XX四川分公司」会判重庆），但比"未知"有用得多，
// 且手工指定省份可以覆盖。
// ==========================================================================
var _provinceColReady=false;   // clients.province 列是否已建（执行 sql/add_client_province.sql 后为 true）
var CN_PROVINCES=['重庆','北京','天津','上海','河北','山西','内蒙古','辽宁','吉林','黑龙江',  '江苏','浙江','安徽','福建','江西','山东','河南','湖北','湖南','广东','广西','海南',
  '四川','贵州','云南','西藏','陕西','甘肃','青海','宁夏','新疆','香港','澳门','台湾'];
// 匹配顺序很重要：「上海南」「河南」这类交叉词按长名优先，「内蒙古」要排在「内蒙古」自身
var CN_PROV_RE=[
  ['内蒙古',/内蒙古/],['黑龙江',/黑龙江/],
  ['重庆',/重庆/],['北京',/北京/],['天津',/天津/],['上海',/上海/],
  ['河北',/河北|石家庄|唐山|秦皇岛|邯郸|邢台|保定|张家口|承德|沧州|廊坊|衡水/],
  ['山西',/山西|太原|大同|阳泉|长治|晋城|朔州|晋中|运城|忻州|临汾|吕梁/],
  ['辽宁',/辽宁|沈阳|大连|鞍山|抚顺|本溪|丹东|锦州|营口|阜新|辽阳|盘锦|铁岭|朝阳|葫芦岛/],
  ['吉林',/吉林|长春|四平|辽源|通化|白山|松原|白城|延边/],
  ['江苏',/江苏|南京|无锡|徐州|常州|苏州|南通|连云港|淮安|盐城|扬州|镇江|泰州|宿迁/],
  ['浙江',/浙江|杭州|宁波|温州|嘉兴|湖州|绍兴|金华|衢州|舟山|台州|丽水/],
  ['安徽',/安徽|合肥|芜湖|蚌埠|淮南|马鞍山|淮北|铜陵|安庆|黄山|滁州|阜阳|宿州|六安|亳州|池州|宣城/],
  ['福建',/福建|福州|厦门|莆田|三明|泉州|漳州|南平|龙岩|宁德/],
  ['江西',/江西|南昌|景德镇|萍乡|九江|新余|鹰潭|赣州|吉安|宜春|抚州|上饶/],
  ['山东',/山东|济南|青岛|淄博|枣庄|东营|烟台|潍坊|济宁|泰安|威海|日照|临沂|德州|聊城|滨州|菏泽/],
  ['河南',/河南|郑州|开封|洛阳|平顶山|安阳|鹤壁|新乡|焦作|濮阳|许昌|漯河|三门峡|南阳|商丘|信阳|周口|驻马店|济源/],
  ['湖北',/湖北|武汉|黄石|十堰|宜昌|襄阳|鄂州|荆门|孝感|荆州|黄冈|咸宁|随州|恩施|仙桃|潜江|天门/],
  ['湖南',/湖南|长沙|株洲|湘潭|衡阳|邵阳|岳阳|常德|张家界|益阳|郴州|永州|怀化|娄底|湘西/],
  ['广东',/广东|广州|韶关|深圳|珠海|汕头|佛山|江门|湛江|茂名|肇庆|惠州|梅州|汕尾|河源|阳江|清远|东莞|中山|潮州|揭阳|云浮/],
  ['广西',/广西|南宁|柳州|桂林|梧州|北海|防城港|钦州|贵港|玉林|百色|贺州|河池|来宾|崇左/],
  ['海南',/海南省|海南|海口|三亚|三沙|儋州/],
  ['四川',/四川|成都|自贡|攀枝花|泸州|德阳|绵阳|广元|遂宁|内江|乐山|南充|眉山|宜宾|广安|达州|雅安|巴中|资阳|阿坝|甘孜|凉山/],
  ['贵州',/贵州|贵阳|六盘水|遵义|安顺|毕节|铜仁|黔西南|黔东南|黔南/],
  ['云南',/云南|昆明|曲靖|玉溪|保山|昭通|丽江|普洱|临沧|楚雄|红河|文山|西双版纳|大理|德宏|怒江|迪庆/],
  ['西藏',/西藏|拉萨|日喀则|昌都|林芝|山南|那曲|阿里/],
  ['陕西',/陕西|西安|铜川|宝鸡|咸阳|渭南|延安|汉中|榆林|安康|商洛/],
  ['甘肃',/甘肃|兰州|嘉峪关|金昌|白银|天水|武威|张掖|平凉|酒泉|庆阳|定西|陇南|临夏|甘南/],
  ['青海',/青海|西宁|海东|海北|黄南|果洛|玉树|海西/],
  ['宁夏',/宁夏|银川|石嘴山|吴忠|固原|中卫/],
  ['新疆',/新疆|乌鲁木齐|克拉玛依|吐鲁番|哈密|昌吉|博尔塔拉|巴音郭楞|阿克苏|克孜勒苏|喀什|和田|伊犁|塔城|阿勒泰/],
  ['香港',/香港/],['澳门',/澳门/],['台湾',/台湾|台北|高雄|台中/]
];
// 重庆 38 个区县 + 直管区：地址只有区县名时也能归属重庆
var CQ_DISTRICT_RE=/(万州|涪陵|渝中|大渡口|江北区|沙坪坝|九龙坡|南岸|北碚|綦江|大足|渝北|巴南|黔江|长寿|江津|合川|永川|南川|璧山|铜梁|潼南|荣昌|开州|梁平|武隆|城口|丰都|垫江|忠县|云阳|奉节|巫山|巫溪|石柱|秀山|酉阳|彭水|两江新区|万盛|高新区)/;

/* ── 地址防误判（2026-11-27：用户报「巫山县人民医院被归到广东」）─────────────
   旧逻辑直接在整段文字里找省名，地址里的「路名 / 机构名」会被当成行政区：
     「巫山县高唐街道广东西路168号」→ 命中「广东」→ 判成广东（实际重庆巫山）
     「重庆市璧山区中山南路133号」→ 命中「中山」→ 判成广东中山
     「重庆市万州区上海医院」      → 命中「上海」
   现在三档判定，从强到弱：
     ① 原文里有「重庆市 / 广东省 / 广西壮族自治区」这种行政后缀 → 直接采信
     ② 文本以省简称开头且不是路名（「重庆大学」「重庆道华科技」算，「上海南路」不算）
     ③ 抹掉路名/机构名之后再认省名
   GEO_NOISE_RE 只收「地址设施」词（路/街/道/广场/大厦/小区…），**不收 公司/集团/大学/医院**
   —— 收了会把「重庆长寿开发投资（集团）有限公司」整段吃掉；名称里的地名本来就该参与判定，
   机构名误伤交给 geoRoadAt 的位置判断（「上海医院」只在没有其他线索时才会误判，概率极低）。
   GEO_NOISE_RE 的前缀不能含「省市区县镇乡州盟旗」，否则「巫山县高唐街」会把「巫山县」一起吃掉
────────────────────────────────────────────────────────────────────────── */
var GEO_NOISE_RE=/[^\s省市区县镇乡州盟旗0-9A-Za-z]{2,6}?(?:大道|大街|中路|东路|西路|南路|北路|支路|正街|路|街|道|巷|广场|大厦|花园|小区|公寓|酒店|宾馆|酒楼|公园|市场|大楼|立交|隧道|车站|收费站|码头|机场)/g;
var GEO_ADMIN_FULL_RE=/(重庆|北京|天津|上海)市|(河北|山西|辽宁|吉林|黑龙江|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|广西|海南|四川|贵州|云南|西藏|陕西|甘肃|青海|宁夏|新疆|台湾)(?:省|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区)|(香港|澳门)特别行政区/;
/** 抹掉地址里的路名与机构名，只留省/市/区县这类行政信息 */
function geoStripNoise(txt){
  return String(txt==null?'':txt).replace(GEO_NOISE_RE,' ').replace(/[\s　]+/g,' ').trim();
}
/** pos 处的地名后面紧跟「路 / 街 / 大道 / 中山四路…」→ 是路名，不是行政区 */
function geoRoadAt(t,pos,len){
  var tail=String(t).slice(pos+len,pos+len+4);
  if(/^[东南西北中]?(?:路|街|巷)/.test(tail))return true;                       // 上海南路 / 北京路 / 广东西路
  if(/^[东南西北中]?(?:大街|大道)/.test(tail))return true;                        // 中山大道
  if(/^[一二三四五六七八九十百0-9]{1,2}(?:路|街|巷)/.test(tail))return true;      // 中山四路 / 人民三街
  if(/^(?:支路|正街)/.test(tail))return true;                                    // 人民支路
  return false;
}
/**
 * 原文里逐个找省名 / 地市名，跳过被当成路名的位置。
 * 这是「（重庆）有限公司」「中国移动重庆分公司」这类无地址客户的主要判据。
 */
function provScanNoRoad(t){
  for(var i=0;i<CN_PROV_RE.length;i++){
    var re=new RegExp(CN_PROV_RE[i][1].source,'g'),m,guard=0;
    while((m=re.exec(t))&&guard++<80){
      if(!geoRoadAt(t,m.index,m[0].length))return CN_PROV_RE[i][0];
      if(re.lastIndex===m.index)re.lastIndex++;
    }
  }
  return '';
}
/** 省份名归一：'重庆市' / '重庆省' / '广西壮族自治区' → 简称；识别不了返回 '' */
function provNorm(v){
  var t=String(v==null?'':v).replace(/[\s　]+/g,'');
  if(!t)return '';
  for(var i=0;i<CN_PROV_RE.length;i++)if(CN_PROV_RE[i][1].test(t))return CN_PROV_RE[i][0];
  return '';
}
/** 从一段文字（地址 / 客户名）里识别省份，识别不了返回 '' */
function provOfText(txt){
  var t=String(txt==null?'':txt);
  if(!t)return '';
  // ① 行政后缀最可信：机构名（重庆大学、广州中医药大学…）不会把它抹掉
  var m=t.match(GEO_ADMIN_FULL_RE);
  if(m)return m[1]||m[2]||m[3];
  // ② 以省简称开头，且紧跟的不是路名
  var head=t.replace(/[\s　]+/g,'');
  for(var i=0;i<CN_PROVINCES.length;i++){
    var nm=CN_PROVINCES[i];
    if(head.indexOf(nm)===0&&!geoRoadAt(head,0,nm.length))return nm;
  }
  // ③ 原文逐省扫描，路名位置跳过（「（重庆）有限公司」→ 重庆，「广东西路」→ 不是广东）
  var hit=provScanNoRoad(t);
  if(hit)return hit;
  // ④ 抹掉路名 / 机构名之后再认（兜底）
  var s=geoStripNoise(t);
  for(var j=0;j<CN_PROV_RE.length;j++)if(CN_PROV_RE[j][1].test(s))return CN_PROV_RE[j][0];
  return '';
}
/** 客户归属省份：手工 province > 地址 > 名称 > 重庆区县名；都判断不了返回 ''（未知） */
function provOfClient(c){
  if(!c)return '';
  var manual=provNorm(c.province);
  if(manual)return manual;
  var byAddr=provOfText(c.address);
  if(byAddr)return byAddr;
  var byName=provOfText(c.name);
  if(byName)return byName;
  if(CQ_DISTRICT_RE.test(String(c.address||'')+String(c.name||'')))return '重庆';
  return '';
}
/** 是否本地（重庆）。判断不了的情况按本地算，避免把未知客户误当外地 */
function provIsLocal(p){return !p||p==='重庆'}
/** 客户卡片上的地区徽标：重庆不显示（默认大本营），外地才标出来 */
function provBadgeHtml(c){
  var p=provOfClient(c);
  if(!p||p==='重庆')return '';
  return '<span class="prov-badge" title="客户归属地区：'+escHtml(p)+'（非重庆）">🌏 '+escHtml(p)+'</span>';
}

// ==========================================================================
// 客户「省 / 市 / 区县」三级定位（依据客户注册地址）
// ---------------------------------------------------------------------------
// 用户口径（2026-12-19）：客户省市区县定位可以根据客户注册地址准确定位。
// 字典 data/geo/regions.json（由 .workbuddy/tools/build-region-dict.js 从本地 34 省地理数据生成：
//   34 省 / 389 地市 / 2813 区县 + 重庆 958 条街道→区县兜底；2025 重庆撤江北/渝北设两江新区）。
// 口径与 .workbuddy/tools/region-lib.js 完全一致（门禁 check-client-region.js 逐条比对）：
//   1) 只从**注册地址**（company_info.reg_address 优先，其次 clients.address）解析，
//      不拿单位名称猜区县；
//   2) 省级沿用 provOfText / provOfClient（含防路名误判：「广东西路」≠ 广东）；
//   3) 省 → 市 → 区县 逐级在字典里匹配，全名命中优先于核心词（「乌鲁木齐」不会顶掉「天山区」）；
//      - 直辖市：省下直接是区县，city 记为直辖市本身
//      - 省直辖县级市（仙桃市…）：city=该市，无区县
//      - 地址没写市（「四川省都江堰市」）：在全省区县里找
//      - 地址没写省（「黔江」「秀山县」）：直辖市/重庆区县名反推省份
//      - 重庆只写到街道（「桂阳街道…」）：街道表反查区县
//   4) 匹配不到的一级保持为空，**绝不猜**；判断不了省返回 null
// ==========================================================================
var _geoRegionDict=null,_geoRegionPromise=null;
// 区划数据变更后要换版本号（fetch 带 force-cache，否则老用户浏览器会一直用旧区县表）
var GEO_DATA_V='20261219cq500157';
function geoRegionLoad(){
  if(_geoRegionDict)return Promise.resolve(_geoRegionDict);
  if(_geoRegionPromise)return _geoRegionPromise;
  _geoRegionPromise=Promise.all([
    fetch('data/geo/regions.json?v='+GEO_DATA_V,{cache:'force-cache'}).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.text()}),
    fetch('data/geo/cq-roads.json?v='+GEO_DATA_V,{cache:'force-cache'}).then(function(r){return r.ok?r.text():'{"r":{},"p":{}}'}).catch(function(){return '{"r":{},"p":{}}'})
  ]).then(function(arr){
    _geoRegionDict=JSON.parse(String(arr[0]).replace(/^\uFEFF/,''));
    try{_geoRoads=JSON.parse(String(arr[1]).replace(/^\uFEFF/,''))||{r:{},p:{}}}catch(e){_geoRoads={r:{},p:{}}}
    return _geoRegionDict;
  }).catch(function(){
    _geoRegionPromise=null;   // 允许下次重试
    return null;
  });
  return _geoRegionPromise;
}
var _geoRoads=null;
// 民族名清单（把「石柱土家族自治县」削成「石柱」；长名在前，防「土家族」被切成「家族」）
var GEO_ETHNIC_ALT='土家|布依|傈僳|哈尼|哈萨克|柯尔克孜|蒙古|维吾尔|达斡尔|鄂温克|鄂伦春|塔吉克|塔塔尔|乌孜别克|俄罗斯|景颇|仡佬|仫佬|毛南|撒拉|东乡|保安|裕固|锡伯|门巴|珞巴|基诺|德昂|阿昌|普米|拉祜|纳西|布朗|独龙|赫哲|高山|朝鲜|满|回|藏|蒙古|壮|苗|侗|瑶|白|傣|彝|羌|黎|畲|水|怒|佤|京|土';
var GEO_ETHNIC_TAIL_RE=new RegExp('(?:'+GEO_ETHNIC_ALT+')族$');
/** 去行政后缀 + 民族名：「石柱土家族自治县」→「石柱」，「黔东南苗族侗族自治州」→「黔东南」 */
function geoRegionCore(name){
  var s=String(name||'');
  s=s.replace(/(自治州|自治县|自治旗|地区|矿区|林区|新区|盟|区|县|市|旗)$/,'');
  var guard=0;
  while(GEO_ETHNIC_TAIL_RE.test(s)&&guard++<8)s=s.replace(GEO_ETHNIC_TAIL_RE,'');
  return s;
}
/**
 * 在文本里找行政区名。全名命中整类优先于核心词命中（避免「乌鲁木齐」把「天山区」顶掉）；
 * 同类里取「命中更完整 → 位置更靠前」（score 越大越优）。items: [[name,code,...]]
 */
function geoRegionMatchInText(text,items){
  var t=String(text||'');
  if(!t||!items||!items.length)return null;
  var bestFull=null,bestFullScore=-1,bestCore=null,bestCoreScore=-1;
  for(var i=0;i<items.length;i++){
    var it=items[i],nm=it&&it[0];
    if(!nm)continue;
    var pos=t.indexOf(nm);
    while(pos>=0&&geoRoadAt(t,pos,nm.length))pos=t.indexOf(nm,pos+1);
    if(pos>=0){
      var score=nm.length*1000-pos;
      if(score>bestFullScore){bestFullScore=score;bestFull=it;}
      continue;
    }
    var core=geoRegionCore(nm);
    if(core.length>=2&&core!==nm){
      var p2=t.indexOf(core);
      while(p2>=0&&geoRoadAt(t,p2,core.length))p2=t.indexOf(core,p2+1);
      if(p2>=0){
        var sc2=core.length*1000-p2;
        if(sc2>bestCoreScore){bestCoreScore=sc2;bestCore=it;}
      }
    }
  }
  return bestFull||bestCore;
}
/** 重庆街道/镇/乡 → 区县（「桂阳街道南阳西路10号」这种地址只写到街道时兜底） */
function geoRegionStreetDistrict(text,streets){
  if(!streets)return '';
  var t=String(text||''),re=/(街道|镇|乡)/g,m;
  while((m=re.exec(t))){
    var end=m.index,sfx=m[1];
    for(var len=4;len>=2;len--){
      var nm=t.slice(end-len,end)+sfx;
      if(nm.length>sfx.length&&streets[nm])return streets[nm];
    }
  }
  return '';
}
/** 重庆功能区/已撤区县 → 所属正式行政区（万盛→綦江、双桥→大足、老江北/渝北→两江新区） */
var GEO_CQ_ZONE_ALIAS=[
  ['万盛经济技术开发区','綦江区'],['万盛经开区','綦江区'],['万盛区','綦江区'],['万盛','綦江区'],
  ['双桥经济技术开发区','大足区'],['双桥经开区','大足区'],['双桥区','大足区'],['双桥','大足区'],
  // 2025 区划调整：江北区/渝北区已撤销，历史地址仍按两江新区归集
  ['江北区','两江新区'],['渝北区','两江新区']
];
function geoRegionZoneDistrict(text){
  var t=String(text||'').replace(/[\s　]+/g,'');
  for(var i=0;i<GEO_CQ_ZONE_ALIAS.length;i++)if(t.indexOf(GEO_CQ_ZONE_ALIAS[i][0])>=0)return GEO_CQ_ZONE_ALIAS[i][1];
  return '';
}
/** 客户名称里明确写出的区县（仅在注册地址解析不出区县时兜底；全名优先于核心词，「[原江北]」这类标注不算） */
function geoRegionDistrictInName(name,ds){
  var n=String(name||'').replace(/[\s　]+/g,'');
  if(!n||!ds||!ds.length)return null;
  var bestFull=null,bl=0;
  for(var i=0;i<ds.length;i++){
    var nm=ds[i][0];
    if(nm&&n.indexOf(nm)>=0&&nm.length>bl){bestFull=ds[i];bl=nm.length}
  }
  if(bestFull)return bestFull;
  var best=null,bcore=0;
  for(var j=0;j<ds.length;j++){
    var core=geoRegionCore(ds[j][0]);
    if(core.length<2||core===ds[j][0])continue;
    var pos=n.indexOf(core);
    while(pos>=0){
      var prev=n.slice(Math.max(0,pos-2),pos);
      if(!/[原\[（(]/.test(prev)&&core.length>bcore){best=ds[j];bcore=core.length}
      pos=n.indexOf(core,pos+1);
    }
  }
  return best;
}
/** 地址里的道路名候选（长的在前）：路名前 2~4 个汉字，遇行政/路段后缀停 */
function geoRoadTokensOf(raw){
  var t=String(raw||'').replace(/[\s　]+/g,''),set={},out=[];
  var re=/(大道|大街|正街|支路|路|街|巷)/g,m;
  while((m=re.exec(t))){
    var sfx=m[1],end=m.index,chars='',i=end-1;
    while(i>=0&&chars.length<4){
      var ch=t[i];
      if(!/[\u4e00-\u9fa5]/.test(ch))break;
      if(/[省市区县镇乡街道路巷号]/.test(ch))break;
      chars=ch+chars;i--;
    }
    for(var len=Math.min(chars.length,4);len>=2;len--){
      var tok=chars.slice(chars.length-len)+sfx;
      if(!set[tok]){set[tok]=1;out.push(tok)}
    }
  }
  return out.sort(function(a,b){return b.length-a.length});
}
/** 注册地址只写到路名/地标时，按 data/geo/cq-roads.json 的「道路/地标 → 区县」定位 */
function geoRegionRoadDistrict(text){
  var t=String(text||'').replace(/[\s　]+/g,'');
  if(!t||!_geoRoads)return '';
  var pl=_geoRoads.p||{},r=_geoRoads.r||{},k;
  for(k in pl)if(Object.prototype.hasOwnProperty.call(pl,k)&&t.indexOf(k)>=0)return pl[k];
  var toks=geoRoadTokensOf(t);
  for(var i=0;i<toks.length;i++)if(r[toks[i]])return r[toks[i]];
  return '';
}
/**
 * 注册地址本身解析不出区县时的兜底（只补 district，不改省/市）：
 *   1) 重庆：用注册地址里的道路名/地标查 cq-roads.json（地址自带的信息优先）
 *   2) 单位名称里明确写出的区县（「重庆市铜梁区人民医院」→ 铜梁区）
 */
function geoRegionApplyFallbacks(r,c,dict){
  if(!r||r.district||!c)return r;
  var prov=null,ps=dict&&dict.p||[];
  for(var i=0;i<ps.length;i++){if(provNorm(ps[i].n)===r.prov||ps[i].n===r.prov){prov=ps[i];break}}
  if(!prov)return r;
  if(r.prov==='重庆'){
    var rd=geoRegionRoadDistrict(clientRegAddrOf(c));
    if(rd){
      r.district=rd;
      for(var k=0;k<(prov.ds||[]).length;k++)if(prov.ds[k][0]===rd){r.distCode=prov.ds[k][1];break}
      return r;
    }
  }
  // 名称里带着已撤区县（老「渝北区/江北区」）也按新区归集
  if(r.prov==='重庆'&&c.name){
    var zn=geoRegionZoneDistrict(c.name);
    if(zn){
      r.district=zn;
      for(var zi=0;zi<(prov.ds||[]).length;zi++)if(prov.ds[zi][0]===zn){r.distCode=prov.ds[zi][1];break}
      return r;
    }
  }
  var scope=null;
  if(prov.m===1)scope=prov.ds||[];
  else if(r.cityCode){
    for(var ci=0;ci<(prov.cs||[]).length;ci++)if(prov.cs[ci][1]===r.cityCode){scope=prov.cs[ci][2]||[];break}
  }
  var hit=scope?geoRegionDistrictInName(c.name,scope):null;
  if(!hit&&prov.m!==1){
    var all=[];
    for(var a=0;a<(prov.cs||[]).length;a++)for(var b=0;b<(prov.cs[a][2]||[]).length;b++)all.push([prov.cs[a][2][b][0],prov.cs[a][2][b][1],prov.cs[a][0],prov.cs[a][1]]);
    var h=geoRegionDistrictInName(c.name,all);
    if(h){hit=h;r.city=h[2];r.cityCode=h[3]}
  }
  if(hit){r.district=hit[0];r.distCode=hit[1]||0}
  return r;
}
/** 已定省份后，在该省字典里解析市 / 区县 */
function geoRegionInProvince(prov,text,dict){
  var raw=String(text||'').replace(/[\s　]+/g,'');
  var out={prov:provNorm(prov.n)||prov.n,city:'',district:'',provCode:prov.c,cityCode:0,distCode:0};
  if(prov.m===1){
    out.city=prov.n;
    var d=geoRegionMatchInText(raw,prov.ds||[]);
    if(!d&&prov.c===500000&&dict&&dict.s){
      var dn=geoRegionStreetDistrict(raw,dict.s);
      var hit='';
      for(var k=0;k<(prov.ds||[]).length;k++)if(prov.ds[k][0]===dn){hit=prov.ds[k];break}
      if(hit)d=hit;
    }
    if(!d&&prov.c===500000){
      var zn=geoRegionZoneDistrict(raw);
      if(zn){for(var z=0;z<(prov.ds||[]).length;z++)if(prov.ds[z][0]===zn){d=prov.ds[z];break}}
    }
    if(d){out.district=d[0];out.distCode=d[1];}
    return out;
  }
  var c=geoRegionMatchInText(raw,prov.cs||[]);
  if(c){
    out.city=c[0];out.cityCode=c[1];
    if(c[2]&&c[2].length){
      var d2=geoRegionMatchInText(raw,c[2]);
      if(d2){out.district=d2[0];out.distCode=d2[1];}
    }
    return out;
  }
  // 没写市：在全省区县里找
  var all=[];
  for(var ci=0;ci<(prov.cs||[]).length;ci++){
    var cc=prov.cs[ci];
    for(var di=0;di<(cc[2]||[]).length;di++)all.push([cc[2][di][0],cc[2][di][1],cc[0],cc[1]]);
  }
  var d3=geoRegionMatchInText(raw,all);
  if(d3){out.district=d3[0];out.distCode=d3[1];out.city=d3[2];out.cityCode=d3[3];}
  return out;
}
/** 注册地址 → 省 / 市 / 区县（判断不了省返回 null） */
function geoRegionOfAddress(addr,dict){
  if(!dict){dict=_geoRegionDict;}
  if(!dict)return null;
  var raw=String(addr==null?'':addr).replace(/[\s　]+/g,'');
  if(!raw)return null;
  var prov=null,short=provOfText(raw);
  if(short){
    for(var i=0;i<(dict.p||[]).length;i++)if(provNorm(dict.p[i].n)===short){prov=dict.p[i];break}
  }
  var inferred=null;
  if(!prov){
    // 没写省名：直辖市下的区县名（「黔江」「秀山县」）——只在唯一命中时反推
    var hits=[];
    for(var j=0;j<(dict.p||[]).length;j++){
      var p=dict.p[j];
      if(p.m!==1)continue;
      var d=geoRegionMatchInText(raw,p.ds||[]);
      if(d)hits.push({p:p,d:d});
    }
    if(hits.length===1){prov=hits[0].p;inferred=hits[0].d;}
  }
  if(!prov)return null;
  if(prov.m===1&&inferred)return {prov:provNorm(prov.n)||prov.n,city:prov.n,district:inferred[0],provCode:prov.c,cityCode:0,distCode:inferred[1]};
  return geoRegionInProvince(prov,raw,dict);
}
/** 客户的注册地址：优先 company_info.reg_address，其次 clients.address */
function clientRegAddrOf(c){
  if(!c)return '';
  var ci=c.company_info;
  if(typeof ci==='string'){try{ci=JSON.parse(ci||'{}')}catch(e){ci=null}}
  var ra=(ci&&typeof ci==='object')?String(ci.reg_address||'').trim():'';
  if(ra)return ra;
  return String(c.address||'').trim();
}
/**
 * 表单保存时构造 company_info：
 *  - 保留企查查补全写入的 reg_address / info_source / info_fetched_at 等键，
 *    不再用表单里的 4 个字段整列覆盖（以前会把 reg_address 抹掉）；
 *  - 用户改了「客户地址」就同步写进 reg_address —— 地区解析优先读它，
 *    地图才能在保存后立刻按新地址重新定位（2026-12-19 用户口径）。
 */
function clientCompanyInfoForSave(c,formCi,addr){
  var ci={},src=(c&&c.company_info);
  if(typeof src==='string'){try{src=JSON.parse(src||'{}')}catch(e){src=null}}
  if(src&&typeof src==='object')for(var k in src)if(Object.prototype.hasOwnProperty.call(src,k))ci[k]=src[k];
  if(formCi&&typeof formCi==='object')for(var k2 in formCi)if(Object.prototype.hasOwnProperty.call(formCi,k2))ci[k2]=formCi[k2];
  var a=String(addr==null?'':addr).trim();
  var old=String((c&&c.address)||'').trim();
  // 地址被改过（含清空）→ 以用户输入为准；没改过但没注册地址 → 顺手补一份
  if(a!==old||!String(ci.reg_address||'').trim())ci.reg_address=a;
  return JSON.stringify(ci);
}
/** 写库成功后同步内存里的客户行：loadClients 忙/失败时地图也能立刻拿到新地址 */
function patchClientInMemory(clientId,patch){
  var n=0;
  if(!clientId||!patch)return n;
  var src=(typeof allClients!=='undefined'&&allClients)?allClients:[];
  for(var i=0;i<src.length;i++){
    if(!src[i]||String(src[i].id)!==String(clientId))continue;
    for(var k in patch)if(Object.prototype.hasOwnProperty.call(patch,k))src[i][k]=patch[k];
    n++;
  }
  return n;
}
/**
 * 客户三级地区（省 / 市 / 区县）：
 *   1) 手工 province 优先（地址同省就继续解析市/区县）
 *   2) 注册地址能解析出省 → 用它解析市 / 区县
 *   3) 地址没写省（「桂阳街道…」「学府大道66号」）→ provOfClient 判省（名称 / 重庆区县名兜底），
 *      再在该省字典里解析（重庆含街道兜底）
 * 字典还没加载好或判断不了省 → 返回 null
 */
function clientRegionOf(c){
  if(!c)return null;
  var dict=_geoRegionDict;
  if(!dict)return null;
  var addr=clientRegAddrOf(c);
  var manual=provNorm(c.province);
  if(manual){
    for(var i=0;i<(dict.p||[]).length;i++)if(provNorm(dict.p[i].n)===manual)return geoRegionApplyFallbacks(geoRegionInProvince(dict.p[i],addr,dict),c,dict);
  }
  if(addr){
    var r=geoRegionOfAddress(addr,dict);
    if(r)return geoRegionApplyFallbacks(r,c,dict);
  }
  var pv=provOfClient(c);
  if(!pv)return null;
  for(var j=0;j<(dict.p||[]).length;j++)if(provNorm(dict.p[j].n)===pv)return geoRegionApplyFallbacks(geoRegionInProvince(dict.p[j],addr,dict),c,dict);
  return null;
}
/** 展示文案：直辖市「重庆 · 两江新区」；普通省「四川 · 成都市 · 武侯区」；只到市「湖北 · 仙桃市」 */
function clientRegionLabel(r){
  if(!r)return '';
  var muni=(r.prov==='重庆'||r.prov==='北京'||r.prov==='天津'||r.prov==='上海');
  var out=[];
  if(muni){if(r.prov)out.push(r.prov);if(r.district)out.push(r.district);}
  else{if(r.prov)out.push(r.prov);if(r.city)out.push(r.city);if(r.district)out.push(r.district);}
  return out.join(' · ');
}
/** 客户地区文案（解析不了返回 ''） */
function clientRegionText(c){return clientRegionLabel(clientRegionOf(c))}

// 客户名搜索：只按名称命中，完全匹配优先；limit 用于下拉候选（传 8）
function searchClientsByName(kw,limit){
  var q=searchNorm(kw);
  var src=(typeof allClients!=='undefined'&&allClients)?allClients:[];
  var out=[];
  for(var i=0;i<src.length;i++){
    var c=src[i];
    if(!c||!c.name)continue;
    if(q&&searchNorm(c.name).indexOf(q)<0)continue;
    out.push(c);
  }
  out=sortBySearchRank(out,q);
  return (limit&&out.length>limit)?out.slice(0,limit):out;
}


// 省市区县字典预加载（不阻断首屏；网络/本地 file:// 拿不到时静默失败，用到时再重试）
(function(){
  if(typeof window==='undefined'||typeof fetch!=='function')return;
  try{setTimeout(function(){geoRegionLoad()},0)}catch(e){}
})();
