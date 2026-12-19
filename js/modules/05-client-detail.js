// ==========================================================================
// grsds · 05-client-detail.js  —  公司名录 · 联系人 · 客户表单 · 软删除
// 源: js/app_v2.js 第 1282-2165 行（机械切片，未改一行代码）
// ==========================================================================
// === Companies Directory ===
async function loadCompanies(){
  try{
    var {data}=await sb.from('companies').select('*',{count:'exact'}).order('name').limit(50000);
    allCompanies=(data||[]);
    allCompaniesMap={};
    for(var i=0;i<allCompanies.length;i++){
      var c=allCompanies[i],key=(c.name||'').toLowerCase();
      if(key) allCompaniesMap[key]=c;
    }
    buildDirFilter();
  }catch(e){console.error('loadCompanies:',e)}
}
function buildDirFilter(){
  var cats={};
  for(var i=0;i<allCompanies.length;i++){var base=allCompanies[i].base||'未分类';cats[base]=(cats[base]||0)+1}
  var html='<option value="all">全部分类 ('+allCompanies.length+')</option>';
  var sorted=Object.keys(cats).sort(function(a,b){return cats[b]-cats[a]});
  for(var i=0;i<sorted.length;i++)html+='<option value="'+h(sorted[i])+'">'+h(sorted[i])+' ('+cats[sorted[i]]+')</option>';
  document.getElementById('dir-filter').innerHTML=html;
}
function showCompanies(){
  var ds=document.getElementById('dir-screen');
  document.body.appendChild(ds);
  ds.classList.remove('hidden');ds.style.position='fixed';ds.style.top='0';ds.style.left='0';ds.style.width='100%';ds.style.height='100vh';ds.style.zIndex='10000';ds.style.overflow='auto';ds.style.background='var(--bg)';
  renderDir();
}

async function showLeads(){
  closeMoreMenu();
  document.getElementById('settings-screen').style.display='none';
  document.getElementById('my-screen').style.display='none';
  var allViews=document.querySelectorAll('#main-screen > div[id$="-view"]');
  for(var i=0;i<allViews.length;i++)allViews[i].classList.add('hidden');
  var hv=document.getElementById('home-view');if(hv)hv.classList.add('hidden');
  var lv=document.getElementById('leads-view');
  if(lv)lv.classList.remove('hidden');
  document.getElementById('topbar-title').textContent='线索公海';
  document.getElementById('main-fab').classList.add('hidden');
  await loadPoolLeads();
  // 13 模块的待审核区：定义在后，运行时一定已加载，但守一手别把公海一起带挂
  if(typeof loadPendingLeads==='function')await loadPendingLeads();
}
function closeDir(){
  var ds=document.getElementById('dir-screen');
  ds.classList.add('hidden');ds.style.position='';ds.style.top='';ds.style.left='';ds.style.width='';ds.style.height='';ds.style.zIndex='';ds.style.overflow='';ds.style.background='';
  document.getElementById('main-screen').appendChild(ds);
}
function renderDir(){
  var q=(document.getElementById('dir-search').value||'').trim().toLowerCase();
  var cat=document.getElementById('dir-filter').value;
  var list=allCompanies;
  if(q) list=list.filter(function(c){return(c.name||'').toLowerCase().indexOf(q)>=0});
  if(cat!=='all') list=list.filter(function(c){return(c.base||'')===cat});
  // Stats
  var cats={},total=list.length;
  for(var i=0;i<list.length;i++){var base=list[i].base||'未分类';cats[base]=(cats[base]||0)+1}
  var sorted=Object.keys(cats).sort(function(a,b){return cats[b]-cats[a]});
  var sh='<div class="dir-stat" onclick="document.getElementById(\'dir-filter\').value=\'all\';renderDir()"><div class="ds-num">'+total+'</div><div class="ds-label">当前筛选</div></div><div class="dir-stat"><div class="ds-num">'+allCompanies.length+'</div><div class="ds-label">全库总计</div></div>';
  for(var i=0;i<Math.min(sorted.length,6);i++){
    sh+='<div class="dir-stat" onclick="document.getElementById(\'dir-filter\').value=\''+h(sorted[i]).replace(/'/g,"\\'")+'\';renderDir()"><div class="ds-num">'+cats[sorted[i]]+'</div><div class="ds-label">'+h(sorted[i])+'</div></div>';
  }
  document.getElementById('dir-stats').innerHTML=sh;
  // List
  var el=document.getElementById('dir-list'),emp=document.getElementById('dir-empty');
  if(!list.length){el.innerHTML='';emp.classList.remove('hidden');return}
  emp.classList.add('hidden');
  var html='';
  for(var i=0;i<list.length;i++){
    var c=list[i];
    var rows='';
    if(c.legal_person)rows+='<span>👔 '+h(c.legal_person)+'</span>';
    if(c.credit_code)rows+='<span>🆔 '+h(c.credit_code)+'</span>';
    if(c.reg_capital)rows+='<span>💰 '+h(c.reg_capital)+'</span>';
    if(c.reg_status)rows+='<span>📌 '+h(c.reg_status)+'</span>';
    var created=c.created_at?new Date(c.created_at).toLocaleDateString('zh-CN'):'';
    if(created)rows+='<span>📅 '+created+'</span>';
    html+='<div class="dir-item" onclick="showCompanyDetail(\''+h(c.name||'').replace(/'/g,"\\'")+'\')"><div class="di-name">'+h(c.name)+'</div>'+(rows?'<div class="di-row">'+rows+'</div>':'')+(c.base?'<span class="di-badge">'+h(c.base)+'</span>':'')+'</div>';
  }
  el.innerHTML=html;
}
function showCompanyDetail(name){
  var key=name.toLowerCase();
  var comp=allCompaniesMap[key];
  if(!comp){showToast('未找到公司信息');return}
  // 在名录内弹窗展示详情
  var rows='';
  if(comp.legal_person)rows+='<tr><td class="di-l">法人</td><td>'+h(comp.legal_person)+'</td></tr>';
  if(comp.credit_code)rows+='<tr><td class="di-l">信用代码</td><td>'+h(comp.credit_code)+'</td></tr>';
  if(comp.reg_capital)rows+='<tr><td class="di-l">注册资金</td><td>'+h(comp.reg_capital)+'</td></tr>';
  if(comp.reg_status)rows+='<tr><td class="di-l">状态</td><td>'+h(comp.reg_status)+'</td></tr>';
  if(comp.established)rows+='<tr><td class="di-l">成立日期</td><td>'+h(comp.established)+'</td></tr>';
  if(comp.address)rows+='<tr><td class="di-l">地址</td><td>'+h(comp.address)+'</td></tr>';
  if(comp.business_scope)rows+='<tr><td class="di-l">经营范围</td><td style="max-width:300px">'+h(comp.business_scope).substring(0,200)+'</td></tr>';
  var modal=document.createElement('div');modal.className='confirm-overlay';modal.style.zIndex='10100';
  modal.innerHTML='<div class="confirm-box" style="max-width:480px;max-height:80vh;overflow-y:auto"><h3 style="margin:0 0 12px">'+h(name)+'</h3>'
    +'<table style="width:100%;font-size:13px;border-collapse:collapse"><tbody>'+rows+'</tbody></table>'
    +'<div class="btns" style="margin-top:16px"><button class="btn-cancel" onclick="this.closest(\'.confirm-overlay\').remove()">关闭</button>'
    +'<button class="btn-confirm" onclick="this.closest(\'.confirm-overlay\').remove();addCompanyAsClient(\''+h(name).replace(/'/g,"\\'")+'\')">➕ 添加为客户</button></div></div>';
  document.body.appendChild(modal);
}
function addCompanyAsClient(name){
  closeDir();
  document.getElementById('search-input').value=name;
  renderList();
  var exists=allClients.find(function(c){return c.name.toLowerCase()===name.toLowerCase()});
  if(exists){openForm(exists.id);showToast('该客户已存在');return}
  // 先打开空白表单，再回填（否则 openForm 会清空所有字段）
  var fab=document.getElementById('main-fab');if(fab)fab.click();
  document.getElementById('f-name').value=name;
  var key=name.toLowerCase();
  if(allCompaniesMap[key]) fillCompanyInfo(allCompaniesMap[key]);
}
function fillCompanyInfo(comp){
  document.getElementById('ci-legal').value=comp.legal_person||'';
  document.getElementById('ci-credit').value=comp.credit_code||'';
  document.getElementById('ci-capital').value=comp.reg_capital||'';
  document.getElementById('ci-status').value=comp.reg_status||'';
  // 自动回填客户地址
  if(comp.address){
    var addr=document.getElementById('f-address');
    if(addr&&!addr.value.trim())addr.value=comp.address;
  }
  (function(){var s=document.getElementById('ci-source');if(s)s.value='来自企业名录';})();
}
function displayCompanyInfo(ci){
  document.getElementById('ci-legal').value=ci.legal_person||'';
  document.getElementById('ci-credit').value=ci.credit_code||'';
  document.getElementById('ci-capital').value=ci.reg_capital||'';
  document.getElementById('ci-status').value=ci.reg_status||'';
  (function(){var s=document.getElementById('ci-source');if(s)s.value=ci.legal_person?'已保存':'';})();
}

// ============================================================
// 批次B：列表分页 / 批量多选 / 全局搜索
// ============================================================
var clientPage=1,_clientPageSizeOverride=0,_clientFiltered=[],_clientVisible=[];
var clientBulkMode=false,clientSel={},clientSelOnly=false;
// 客户页「冲突筛选」（2026-11-29）：与搜索/类型/地区是「与」关系
var currentConflictFilter='all';
function onConflictFilterChange(){
  var sel=document.getElementById('conflict-filter');
  currentConflictFilter=sel?sel.value:'all';
  clientPage=1;
  renderList();
}
/** 从卡片上的冲突徽标点进来：打开 360 后直接落到联系人页签，方便就地处理 */
async function openClient360Conflicts(id){
  try{
    await openClient360(id);
    if(String(c360ClientId)===String(id))switchClient360Tab('contacts');
  }catch(e){console.error(e)}
}
/**
 * 联系人改动（确认 / 办公电话 / 采纳真名 / 忽略 / 增删改）写库成功后调用：
 * 先失效所有按 allContacts 引用缓存的索引，再重绘客户列表 ——
 * 冲突筛选计数和卡片徽标才会立刻跟着变。360 与表单共用这一条出口。
 */
function refreshClientsAfterContactEdit(){
  if(typeof invalidateContactIndexes==='function')invalidateContactIndexes();
  try{renderList()}catch(e){console.warn('[refreshClients] renderList failed',e)}
}
/** 刷新冲突筛选下拉的计数（复用 renderList 已算好的统计，不多扫一遍库） */
function updateConflictFilterCounts(cnt){
  var sel=document.getElementById('conflict-filter');
  if(!sel)return;
  var labs={all:'冲突：全部',any:'⚠️ 有冲突',conflict:'🔴 同号不同名',fill:'🟡 占位待补名',office:'📞 已标办公电话'};
  for(var i=0;i<sel.options.length;i++){
    var o=sel.options[i],v=o.value;
    o.textContent=labs[v]+(v==='all'?'':'（'+(cnt[v]||0)+'）');
  }
}
var orderPage=1,_orderPageSizeOverride=0,_orderFiltered=[];

// 联系人索引：避免每次搜索/渲染都 O(n×m) 遍历 allContacts
var _contactsIdx=null,_contactsIdxSrc=null;
function contactsIndex(){
  if(_contactsIdx&&_contactsIdxSrc===allContacts)return _contactsIdx;
  var m={};
  for(var i=0;i<allContacts.length;i++){
    var co=allContacts[i];if(!co||!co.client_id)continue;
    (m[co.client_id]||(m[co.client_id]=[])).push(co);
  }
  _contactsIdx=m;_contactsIdxSrc=allContacts;
  return m;
}
function contactsOf(id){return contactsIndex()[id]||[]}
// 按 id 反查联系人：项目 JSON 里的甲方负责人 / 中标人只记了 cid，
// 展示时要读联系人的**当前**姓名，否则联系人改名后项目里永远挂着旧名
var _contactByIdIdx=null,_contactByIdSrc=null;
function contactById(id){
  if(!id)return null;
  if(!_contactByIdIdx||_contactByIdSrc!==allContacts){
    var m={};
    for(var i=0;i<allContacts.length;i++){
      var co=allContacts[i];
      if(co&&co.id)m[String(co.id)]=co;
    }
    _contactByIdIdx=m;_contactByIdSrc=allContacts;
  }
  return _contactByIdIdx[String(id)]||null;
}
// 输入防抖
function _debounce(fn,ms){
  var t=null;
  return function(){var args=arguments,self=this;if(t)clearTimeout(t);t=setTimeout(function(){t=null;fn.apply(self,args)},ms||160)};
}
var _debouncedRenderList=_debounce(function(){renderList()},160);
var _debouncedRenderOrders=_debounce(function(){renderOrders()},160);

function clientPageSize(){
  if(_clientPageSizeOverride>0)return _clientPageSizeOverride;
  return window.innerWidth<768?12:24;
}
function orderPageSize(){
  if(_orderPageSizeOverride>0)return _orderPageSizeOverride;
  return window.innerWidth<768?12:24;
}
// === 客户排序：默认「最近修改」排前面 ============================
// 数据库查询已按 updated_at.desc，但 allClients 可能被缓存、其它页面的懒加载
// （线索公司联想 / 项目表单）覆盖成按名称排，所以渲染前再显式排一次：
// 无论数据从哪来，客户页顺序都稳定一致。选择记在 localStorage，刷新后保持。
var CLIENT_SORT_KEY='grsds_client_sort';
function clientSortModeOf(){
  var m='updated';
  try{var s=localStorage.getItem(CLIENT_SORT_KEY);if(s==='created'||s==='name'||s==='updated')m=s}catch(e){}
  var sel=document.getElementById('client-sort-select');
  if(sel&&sel.value!==m)sel.value=m;
  return m;
}
function onClientSortChange(){
  var sel=document.getElementById('client-sort-select');
  var m=(sel&&sel.value)||'updated';
  if(m!=='created'&&m!=='name'&&m!=='updated')m='updated';
  try{localStorage.setItem(CLIENT_SORT_KEY,m)}catch(e){}
  clientPage=1;renderList();
}
function clientSortTime(c,mode){
  var v=mode==='created'?(c&&(c.created_at||c.updated_at)):(c&&(c.updated_at||c.created_at));
  var t=v?Date.parse(v):NaN;
  return isFinite(t)?t:0;   // 没有时间戳的排最后，别占掉首屏
}
function sortClientsByMode(list,mode){
  if(!list||list.length<2)return list||[];
  var tmp=[];
  for(var i=0;i<list.length;i++)tmp.push({v:list[i],i:i,t:clientSortTime(list[i],mode)});
  if(mode==='name'){
    tmp.sort(function(a,b){
      var an=(a.v&&a.v.name)||'',bn=(b.v&&b.v.name)||'';
      var r=0;try{r=an.localeCompare(bn,'zh-CN')}catch(e){r=an<bn?-1:(an>bn?1:0)}
      return r||(a.i-b.i);
    });
  }else{
    tmp.sort(function(a,b){return (b.t-a.t)||(a.i-b.i)});
  }
  var out=[];for(var j=0;j<tmp.length;j++)out.push(tmp[j].v);
  return out;
}
function clientSearchInput(){clientPage=1;_debouncedRenderList();}
function orderSearchInput(){orderPage=1;_debouncedRenderOrders();}
function goClientPage(n){clientPage=parseInt(n,10)||1;renderList();try{window.scrollTo({top:0,behavior:'smooth'})}catch(e){window.scrollTo(0,0)}}
function goOrderPage(n){orderPage=parseInt(n,10)||1;renderOrders();try{window.scrollTo({top:0,behavior:'smooth'})}catch(e){window.scrollTo(0,0)}}

// 生成分页器 HTML（fnName 为页码跳转函数名）
function buildPagerHtml(total,size,page,pages,fnName){
  if(total<=size||pages<=1)return '';
  var h='';
  h+='<button class="pager-btn" '+(page<=1?'disabled':'')+' onclick="'+fnName+'(1)" title="首页">«</button>';
  h+='<button class="pager-btn" '+(page<=1?'disabled':'')+' onclick="'+fnName+'('+(page-1)+')" title="上一页">‹</button>';
  var start=Math.max(1,page-2),end=Math.min(pages,start+4);start=Math.max(1,end-4);
  if(start>1)h+='<span class="pager-dots">…</span>';
  for(var i=start;i<=end;i++)h+='<button class="pager-btn'+(i===page?' active':'')+'" onclick="'+fnName+'('+i+')">'+i+'</button>';
  if(end<pages)h+='<span class="pager-dots">…</span>';
  h+='<button class="pager-btn" '+(page>=pages?'disabled':'')+' onclick="'+fnName+'('+(page+1)+')" title="下一页">›</button>';
  h+='<button class="pager-btn" '+(page>=pages?'disabled':'')+' onclick="'+fnName+'('+pages+')" title="末页">»</button>';
  h+='<span class="pager-info">共 '+total+' 条 · 第 '+page+'/'+pages+' 页</span>';
  return h;
}
function renderPagerInto(elId,total,size,page,pages,fnName){
  var el=document.getElementById(elId);if(!el)return;
  var html=buildPagerHtml(total,size,page,pages,fnName);
  var grid=document.getElementById(elId==='client-pager'?'client-grid':(elId==='order-pager'?'order-grid':''));
  if(grid)grid.classList.toggle('has-pager',!!html);
  if(!html){el.innerHTML='';el.classList.add('hidden');return}
  el.innerHTML=html;el.classList.remove('hidden');
}

// ── 客户列表批量多选 ──
function toggleBulkMode(){
  clientBulkMode=!clientBulkMode;
  var b=document.getElementById('client-bulk-toggle');
  if(b){b.classList.toggle('on',clientBulkMode);b.textContent=clientBulkMode?'✕ 退出多选':'☑ 多选';}
  if(!clientBulkMode){clientSel={};clientSelOnly=false;}
  renderList();
}
function clientToggleSel(id){
  if(!id)return;
  if(clientSel[id])delete clientSel[id];else clientSel[id]=true;
  // 复核视图里取消掉最后一项时自动退出，避免停在空白列表
  if(clientSelOnly&&!clientSelCount())clientSelOnly=false;
  renderList();
}
function clientSelCount(){return Object.keys(clientSel).length}
function clientSelAllPage(){
  var ps=clientPageSize(),start=(clientPage-1)*ps,end=Math.min(start+ps,_clientVisible.length);
  for(var i=start;i<end;i++){if(_clientVisible[i]&&_clientVisible[i].id)clientSel[_clientVisible[i].id]=true}
  renderList();
}
function clientSelAllFiltered(){
  for(var i=0;i<_clientFiltered.length;i++){if(_clientFiltered[i]&&_clientFiltered[i].id)clientSel[_clientFiltered[i].id]=true}
  renderList();
}
function clientSelClear(){clientSel={};clientSelOnly=false;renderList();}
// 「只看已选」：把列表收敛成已勾选的客户，下手前复核用（100 选 30 时尤其需要）
function clientToggleSelOnly(){
  clientSelOnly=!clientSelOnly;
  clientPage=1;
  renderList();
}
function renderClientSelBar(){
  var el=document.getElementById('client-selbar');if(!el)return;
  if(!clientBulkMode){el.classList.add('hidden');el.innerHTML='';return}
  el.classList.remove('hidden');
  var n=clientSelCount(),ps=clientPageSize();
  var pageCount=Math.max(0,Math.min(ps,_clientVisible.length-(clientPage-1)*ps));
  el.innerHTML='<span>已选 <span class="bs-count">'+n+'</span> 项 · 本页 '+pageCount+' 项 · 筛选结果 '+_clientFiltered.length+' 项</span>'
    +'<span class="bs-spacer"></span>'
    +'<button onclick="clientSelAllPage()">全选本页</button>'
    +'<button onclick="clientSelAllFiltered()">全选结果</button>'
    +'<button onclick="clientToggleSelOnly()" class="'+(clientSelOnly?'on':'')+'" '+((n||clientSelOnly)?'':'disabled')+'>'+(clientSelOnly?'显示全部':'只看已选')+'</button>'
    +'<button onclick="clientSelClear()" '+(n?'':'disabled')+'>清除</button>'
    +'<button onclick="bulkEditClientAttrs()" '+(n?'':'disabled')+'>批量归类</button>'
    +'<button onclick="bulkExportClients()" '+(n?'':'disabled')+'>导出选中</button>'
    +'<button class="danger" onclick="bulkDeleteClients()" '+(n?'':'disabled')+'>批量删除</button>';
}

// ── 批量归类客户属性 ──
// 两个入口共用这一个弹窗：
//   · 列表工具条「🏷 批量归类」→ 默认范围「当前筛选结果」，不用先进多选模式
//   · 多选模式「批量改属性」  → 默认范围「已勾选」
// 范围 × 目标属性（追加/覆盖/移除）实时算出「原属性 → 新属性」预览，
// 可逐条取消，最后按「同一份补丁」分组批量写入，几百个客户也就十来个请求。
var _bulkTypes=[];
var _bulkScope='filtered';     // selected | filtered | smart
var _bulkPick={};              // id -> true，预览里保留的客户
var _bulkKw='';                // 名称关键词
var _bulkCalc={rows:[],sameN:0};
var _bulkBusy=false;
var _BULK_ATTRS=[
  {key:'grade',label:'客户分级',opts:[['A','A 级'],['B','B 级'],['C','C 级']]},
  {key:'industry',label:'行业',opts:['信息技术','制造业','建筑业','金融','教育','医疗','政府','能源','零售','物流','房地产','其他']},
  {key:'scale',label:'规模',opts:['小微企业','中小企业','中型企业','大型企业','集团企业']},
  {key:'source',label:'来源',opts:['自主开发','客户介绍','展会','网络推广','电话营销','合作伙伴','线索转化','招标采集','交易网','行采家','重庆政采','竞采中心','其他']},
  {key:'credit_rating',label:'信用等级',opts:['AAA','AA','A','BBB','BB','B','C']},
  // 归属地区：要给一批客户统一改到某个省（拓展外地市场时按省批量归档）
  {key:'province',label:'归属地区',opts:CN_PROVINCES}
];
/** 批量属性列表：province 列没建之前不出现（选了也写不进库） */
function bulkAttrs(){
  var out=[];
  for(var i=0;i<_BULK_ATTRS.length;i++){
    var f=_BULK_ATTRS[i];
    if(f.key==='province'&&!_provinceColReady)continue;
    out.push(f);
  }
  return out;
}

/** 按单位名称猜属性：直接复用的是线索入库那套关键词规则（13 才定义，运行时才取） */
function bulkGuessTypes(c){
  var nm=String((c&&c.name)||'');
  if(!nm)return [];
  try{
    if(typeof leadTypeLabels==='function')return leadTypeLabels({name:nm})||[];
    if(typeof LEAD_TYPE_RULES!=='undefined'){
      var out=[];
      for(var i=0;i<LEAD_TYPE_RULES.length;i++){if(LEAD_TYPE_RULES[i][0].test(nm))out.push(LEAD_TYPE_RULES[i][1])}
      return out;
    }
  }catch(e){}
  return [];
}
function bulkKeywordList(){
  return String(_bulkKw||'').split(/[,，、\s]+/).map(function(s){return s.trim()}).filter(Boolean);
}
function bulkTypeMode(){
  var r=document.querySelector('input[name="bulkTypeMode"]:checked');
  return r?r.value:'append';
}
/** 按当前「归类方式」算某个客户的新属性数组 */
function bulkNextTypes(cur){
  var t=_bulkTypes,m=bulkTypeMode();
  if(!t.length)return cur.slice();
  if(m==='replace')return t.slice();
  if(m==='remove')return cur.filter(function(x){return t.indexOf(x)<0});
  var a=cur.slice();
  for(var i=0;i<t.length;i++){if(a.indexOf(t[i])<0)a.push(t[i])}
  return a;
}
/** 名称智能识别的候选数（不选目标属性时为 0） */
function bulkSmartHitCount(){
  var want=_bulkTypes.slice(),kws=bulkKeywordList();
  if(!want.length&&!kws.length)return 0;
  var n=0;
  for(var i=0;i<allClients.length;i++){
    var c=allClients[i];if(!c||!c.id)continue;
    var hit=false;
    if(want.length){
      var g=bulkGuessTypes(c);
      for(var k=0;k<want.length;k++){if(g.indexOf(want[k])>=0){hit=true;break}}
    }
    if(!hit&&kws.length){
      var nm=String(c.name||'');
      for(var m=0;m<kws.length;m++){if(nm.indexOf(kws[m])>=0){hit=true;break}}
    }
    if(hit)n++;
  }
  return n;
}
/** 当前范围下的候选客户（去重） */
function bulkScopePool(){
  var seen={},out=[],kws=bulkKeywordList();
  var push=function(c){
    if(!c||!c.id||seen[c.id])return;
    // 智能识别里关键词是「补充匹配」，其它范围里是「再缩小范围」
    if(_bulkScope!=='smart'&&kws.length){
      var nm=String(c.name||''),hit=false;
      for(var i=0;i<kws.length;i++){if(nm.indexOf(kws[i])>=0){hit=true;break}}
      if(!hit)return;
    }
    seen[c.id]=true;out.push(c);
  };
  if(_bulkScope==='selected'){
    for(var i=0;i<allClients.length;i++){if(allClients[i]&&clientSel[allClients[i].id])push(allClients[i])}
  }else if(_bulkScope==='smart'){
    var want=_bulkTypes.slice();
    for(var j=0;j<allClients.length;j++){
      var c=allClients[j];if(!c||!c.id)continue;
      var hit=false;
      if(want.length){
        var g=bulkGuessTypes(c);
        for(var k=0;k<want.length;k++){if(g.indexOf(want[k])>=0){hit=true;break}}
      }
      if(!hit&&kws.length){
        var nm2=String(c.name||'');
        for(var m=0;m<kws.length;m++){if(nm2.indexOf(kws[m])>=0){hit=true;break}}
      }
      if(hit)push(c);
    }
  }else{
    for(var n=0;n<_clientFiltered.length;n++)push(_clientFiltered[n]);
  }
  return out;
}
/** 算出预览行：只保留「真的有变化」的客户，已符合的单列计数跳过 */
function bulkComputeRows(){
  var pool=bulkScopePool();
  var scalarPicked=false;
  var _battrs=bulkAttrs();
  for(var a=0;a<_battrs.length;a++){
    var cb=document.getElementById('bc-'+_battrs[a].key);
    if(cb&&cb.checked){scalarPicked=true;break}
  }
  var wantType=!!(_bulkTypes.length&&document.getElementById('bc-type')&&document.getElementById('bc-type').checked);
  // 一项都没勾时不谈「跳过」：那不是属性已符合，而是还没说要改什么
  if(!wantType&&!scalarPicked)return {rows:[],sameN:0,poolN:pool.length,none:true};
  var rows=[],sameN=0;
  for(var i=0;i<pool.length;i++){
    var c=pool[i],cur=parseTypes(c.type),next=wantType?bulkNextTypes(cur):cur;
    var typeChanged=wantType&&next.join('\u0001')!==cur.join('\u0001');
    if(!typeChanged&&!scalarPicked){sameN++;continue}
    rows.push({id:c.id,name:c.name||'',from:cur,to:next,typeChanged:typeChanged});
  }
  return {rows:rows,sameN:sameN,poolN:pool.length};
}
function bulkTagsHtml(arr){
  if(!arr||!arr.length)return '<span class="bc-tag bc-tag-empty">无</span>';
  var o='';
  for(var i=0;i<arr.length;i++){
    var col=tColor(arr[i]);if(!col||col==='#999')col='#64748B';
    o+='<span class="bc-tag" style="background:'+h(col)+'">'+h(arr[i])+'</span>';
  }
  return o;
}
function bulkPaintScope(){
  var nSel=clientSelCount();
  var e1=document.getElementById('bcsn-filtered'),e2=document.getElementById('bcsn-selected'),e3=document.getElementById('bcsn-smart');
  if(e1)e1.textContent=_clientFiltered.length;
  if(e2)e2.textContent=nSel;
  if(e3)e3.textContent=(_bulkTypes.length||bulkKeywordList().length)?bulkSmartHitCount():'—';
  ['filtered','selected','smart'].forEach(function(s){
    var b=document.getElementById('bcs-'+s);if(b)b.classList.toggle('on',_bulkScope===s);
  });
  var kw=document.getElementById('bulk-kw');
  if(kw)kw.placeholder=_bulkScope==='smart'?'补充名称关键词（如：移动、联通、电信），可留空':'再按名称缩小范围（多个关键词用逗号或空格）';
  var tip=document.getElementById('bulk-scope-tip');
  if(tip){
    var t='';
    if(_bulkScope==='filtered'){
      t='当前列表的筛选结果（含搜索词与类型筛选）：'+_clientFiltered.length+' 个客户。';
      if(currentFilter&&currentFilter!=='all')t+='已按「'+escHtml(currentFilter)+'」筛选。';
    }else if(_bulkScope==='selected'){
      t='只改多选里勾中的 '+nSel+' 个客户。';
    }else{
      t=_bulkTypes.length
        ? '按单位名称的关键词规则识别：命中所选属性、或名称含你补充的关键词，共 '+bulkSmartHitCount()+' 个。'
        : '先在上面勾选「客户类型」，才会按单位名称关键词识别（如「中国移动通信集团…」→ 运营商）。';
    }
    tip.textContent=t;
  }
}
function bulkPaintPreview(){
  var el=document.getElementById('bulk-preview');if(!el)return;
  var rows=_bulkCalc.rows||[],sameN=_bulkCalc.sameN||0,none=!!_bulkCalc.none;
  var nPick=0;
  for(var q=0;q<rows.length;q++){if(_bulkPick[rows[q].id])nPick++}
  var maxShow=200,shown=rows.slice(0,maxShow);
  var hh='<div class="bc-prev-head"><span>'+(none?'预览':'预览 <b>'+rows.length+'</b> 个将修改'
    +(sameN?('，跳过 '+sameN+' 个属性已符合的'):''))+'</span><span class="bs-spacer"></span>'
    +'<button type="button" onclick="bulkPickAll(1)">全选</button>'
    +'<button type="button" onclick="bulkPickAll(0)">全不选</button></div>';
  if(none){
    hh+='<div class="bc-empty">在上方勾选要改的属性（比如「客户类型 → 运营商」），这里会实时列出将修改的客户，可逐条取消。</div>';
  }else if(!rows.length){
    var why='当前范围内没有需要修改的客户。';
    if(_bulkScope==='smart'&&!_bulkTypes.length)why='先勾选上方的「客户类型」，才会按名称关键词识别客户。';
    else if(_bulkScope==='filtered')why='先用搜索或类型筛选出目标客户，或改用「名称智能识别」。';
    else if(_bulkScope==='selected')why='多选模式下先勾选客户，或把范围切到「当前筛选结果」。';
    hh+='<div class="bc-empty">'+why+'</div>';
  }else{
    hh+='<div class="bc-list">';
    for(var i=0;i<shown.length;i++){
      var r=shown[i];
      hh+='<label class="bc-item'+(_bulkPick[r.id]?' on':'')+'">'
        +'<input type="checkbox" data-bid="'+h(r.id)+'" '+(_bulkPick[r.id]?'checked':'')+' onchange="bulkPickToggle(this.getAttribute(\'data-bid\'))">'
        +'<span class="bc-name" title="'+h(r.name)+'">'+h(r.name)+'</span>'
        +'<span class="bc-move">'+bulkTagsHtml(r.from)+'<em>→</em>'+bulkTagsHtml(r.to)+'</span>'
        +'</label>';
    }
    hh+='</div>';
    if(rows.length>maxShow)hh+='<div class="bc-more-tip">只列出前 '+maxShow+' 个，其余 '+ (rows.length-maxShow) +' 个同样会被修改</div>';
  }
  el.innerHTML=hh;
  var b=document.getElementById('bulk-apply-btn');
  if(b)b.textContent='应用（'+nPick+'）';
}
/** keepPicks=true 时保留用户已取消的勾选（改属性/方式/关键词时不该被重置） */
function bulkRefreshPreview(keepPicks){
  _bulkCalc=bulkComputeRows();
  var np={},rows=_bulkCalc.rows;
  for(var i=0;i<rows.length;i++){
    var id=rows[i].id;
    np[id]=keepPicks?(id in _bulkPick?!!_bulkPick[id]:true):true;
  }
  _bulkPick=np;
  bulkPaintScope();
  bulkPaintPreview();
}
function bulkPickScope(s){
  if(_bulkBusy)return;
  _bulkScope=s;
  bulkRefreshPreview(false);
}
function bulkKwInput(v){
  _bulkKw=v||'';
  bulkRefreshPreview(false);
}
function bulkPickAll(on){
  var rows=_bulkCalc.rows||[];
  for(var i=0;i<rows.length;i++)_bulkPick[rows[i].id]=!!on;
  bulkPaintPreview();
}
function bulkPickToggle(id){
  if(!id)return;
  _bulkPick[id]=!_bulkPick[id];
  var el=document.getElementById('bulk-preview');
  if(el){
    var inp=el.querySelector('input[data-bid="'+id+'"]');
    if(inp&&inp.parentNode)inp.parentNode.classList.toggle('on',!!_bulkPick[id]);
  }
  var n=0,rows=_bulkCalc.rows||[];
  for(var i=0;i<rows.length;i++){if(_bulkPick[rows[i].id])n++}
  var b=document.getElementById('bulk-apply-btn');
  if(b)b.textContent='应用（'+n+'）';
}
/** 打开批量归类弹窗。opts.scope 指定默认范围，opts.preselect.type 预勾选类型行 */
function bulkEditClientAttrs(opts){
  opts=opts||{};
  var ids=Object.keys(clientSel),nSel=ids.length;
  _bulkTypes=[];_bulkPick={};_bulkKw='';_bulkBusy=false;
  _bulkScope=opts.scope||(nSel?'selected':'filtered');
  if(_bulkScope==='selected'&&!nSel)_bulkScope='filtered';

  var types=allTypes(),chips='';
  for(var i=0;i<types.length;i++){
    chips+='<div class="type-chk" id="bt-'+i+'" onclick="bulkToggleType('+i+')">'+escHtml(types[i])+'</div>';
  }
  var extraRows='';
  var rows='';
  rows+='<div class="bulk-row" id="brow-type">'
    +'<label class="bulk-head"><input type="checkbox" id="bc-type" onchange="bulkRowToggle(\'type\')"> 客户类型</label>'
    +'<div class="bulk-val">'
    +'<div id="bulk-type-grid" class="bulk-chips disabled">'+chips+'</div>'
    +'<div class="bulk-mode disabled" id="bulk-type-mode-box">'
    +'<label><input type="radio" name="bulkTypeMode" value="append" checked disabled onchange="bulkRefreshPreview(true)"> 追加（保留原有）</label>'
    +'<label><input type="radio" name="bulkTypeMode" value="replace" disabled onchange="bulkRefreshPreview(true)"> 覆盖（替换为所选）</label>'
    +'<label><input type="radio" name="bulkTypeMode" value="remove" disabled onchange="bulkRefreshPreview(true)"> 移除（删掉所选）</label>'
    +'</div></div></div>';
  var _battrs2=bulkAttrs();
  for(var a=0;a<_battrs2.length;a++){
    var f=_battrs2[a],oh='<option value="">（清空）</option>';
    for(var o=0;o<f.opts.length;o++){
      var it=f.opts[o],v=Array.isArray(it)?it[0]:it,t=Array.isArray(it)?it[1]:it;
      oh+='<option value="'+escHtml(v)+'">'+escHtml(t)+'</option>';
    }
    extraRows+='<div class="bulk-row" id="brow-'+f.key+'">'
      +'<label class="bulk-head"><input type="checkbox" id="bc-'+f.key+'" onchange="bulkRowToggle(\''+f.key+'\')"> '+f.label+'</label>'
      +'<div class="bulk-val"><select id="bv-'+f.key+'" disabled>'+oh+'</select></div>'
      +'</div>';
  }
  // 批量的绝大多数需求是改客户类型；分级/行业/规模/来源/信用等级收进折叠，
  // 弹窗一屏放得下「范围 + 类型 + 预览」，不用滚来滚去
  rows+='<button type="button" class="bulk-more-btn" id="bulk-more-btn" onclick="bulkToggleExtra()">＋ 其它属性（分级 / 行业 / 规模 / 来源 / 信用等级）</button>'
    +'<div class="bulk-extra hidden" id="bulk-extra">'+extraRows+'</div>';

  // 列表正按某属性筛选时自动带入：勾好类型行 + 预选该属性 + 默认「移除」
  // 用户流程：筛选「司法」→ 批量归类 → 应用，即可把错分的客户改回来
  var _at=allTypes();
  var fctx=(currentFilter&&currentFilter!=='all'&&_at.indexOf(currentFilter)>=0)?currentFilter:'';
  var hint=fctx?('<div class="bulk-hint">已按「'+escHtml(fctx)+'」筛选出 '+_clientFiltered.length+' 个客户，并默认「移除」该属性。</div>'):'';

  var scopeHtml='<div class="bc-scope" id="bulk-scope">'
    +'<div class="bc-scope-h">① 应用到哪些客户</div>'
    +'<div class="bc-scope-opts">'
    +'<button type="button" class="bc-scope-btn" id="bcs-filtered" onclick="bulkPickScope(\'filtered\')">当前筛选结果 <b id="bcsn-filtered">0</b></button>'
    +'<button type="button" class="bc-scope-btn" id="bcs-selected" onclick="bulkPickScope(\'selected\')">已勾选 <b id="bcsn-selected">0</b></button>'
    +'<button type="button" class="bc-scope-btn" id="bcs-smart" onclick="bulkPickScope(\'smart\')">名称智能识别 <b id="bcsn-smart">—</b></button>'
    +'</div>'
    +'<input type="text" class="bc-kw" id="bulk-kw" oninput="bulkKwInput(this.value)">'
    +'<div class="bc-scope-tip" id="bulk-scope-tip"></div>'
    +'</div>';

  var old=document.getElementById('bulk-type-overlay');if(old)old.remove();
  var m=document.createElement('div');m.className='confirm-overlay';m.id='bulk-type-overlay';m.style.zIndex='11000';
  m.innerHTML='<div class="confirm-box bulk-box">'
    +'<div class="bulk-body">'
    +'<h3 style="margin:0 0 6px;font-size:16px">批量归类客户</h3>'
    +'<p style="font-size:12px;color:var(--text3);margin:0 0 14px">先选范围，再勾选要改的属性。下方实时预览「原属性 → 新属性」，可逐条取消；未勾选的属性保持原样。</p>'
    +scopeHtml
    +hint
    +'<div class="bulk-scope-h" style="margin:14px 0 8px">② 勾选要改的属性</div>'
    +'<div class="bulk-rows">'+rows+'</div>'
    +'</div>'
    +'<div class="bulk-prev-wrap"><div id="bulk-preview"></div></div>'
    +'<div class="bulk-actions">'
    +'<div class="bc-progress hidden" id="bulk-progress"><div class="bc-bar"><i></i></div><span class="bc-ptxt">0 / 0</span></div>'
    +'<div class="btns">'
    +'<button style="flex:1;padding:11px;border:none;border-radius:var(--radius);font-size:14px;font-weight:600;cursor:pointer;background:var(--border);color:var(--text)" onclick="document.getElementById(\'bulk-type-overlay\').remove()">取消</button>'
    +'<button id="bulk-apply-btn" style="flex:2;padding:11px;border:none;border-radius:var(--radius);font-size:14px;font-weight:600;cursor:pointer;background:var(--primary);color:#fff" onclick="bulkApplyAttrs()">应用（0）</button>'
    +'</div></div></div>';
  document.body.appendChild(m);

  if(fctx){
    var fi=_at.indexOf(fctx);
    if(fi>=0)bulkToggleType(fi);
    var fcb=document.getElementById('bc-type');if(fcb){fcb.checked=true;bulkRowToggle('type')}
    var frm=document.querySelector('input[name="bulkTypeMode"][value="remove"]');if(frm)frm.checked=true;
  }else if(opts.preselect&&opts.preselect.type){
    var cb=document.getElementById('bc-type');if(cb){cb.checked=true;bulkRowToggle('type')}
  }
  bulkRefreshPreview(false);
}
// 兼容旧入口「批量改类型」与工具条入口
function bulkSetClientType(){bulkEditClientAttrs({preselect:{type:true}})}
function bulkOpenClassify(){bulkEditClientAttrs({scope:'filtered'})}
function bulkToggleExtra(){
  var box=document.getElementById('bulk-extra'),btn=document.getElementById('bulk-more-btn');
  if(!box)return;
  var open=box.classList.contains('hidden');
  box.classList.toggle('hidden',!open);
  if(btn)btn.textContent=open?'－ 收起其它属性':'＋ 其它属性（分级 / 行业 / 规模 / 来源 / 信用等级）';
}
// 勾选/取消某一行属性，联动其值控件的可用状态
function bulkRowToggle(key){
  var cb=document.getElementById('bc-'+key);if(!cb)return;
  var on=cb.checked,row=document.getElementById('brow-'+key);
  if(row)row.classList.toggle('on',on);
  if(key==='type'){
    var grid=document.getElementById('bulk-type-grid');if(grid)grid.classList.toggle('disabled',!on);
    var box=document.getElementById('bulk-type-mode-box');if(box)box.classList.toggle('disabled',!on);
    var radios=document.getElementsByName('bulkTypeMode');
    for(var i=0;i<radios.length;i++)radios[i].disabled=!on;
  }else{
    var sel=document.getElementById('bv-'+key);if(sel)sel.disabled=!on;
  }
  if(document.getElementById('bulk-preview'))bulkRefreshPreview(true);
}
function bulkToggleType(i){
  var el=document.getElementById('bt-'+i);if(!el)return;
  var label=allTypes()[i];
  var idx=_bulkTypes.indexOf(label);
  if(idx>=0)_bulkTypes.splice(idx,1);else _bulkTypes.push(label);
  el.classList.toggle('checked',_bulkTypes.indexOf(label)>=0);
  // 点属性胶囊就等于「我要改客户类型」：顺手把类型行勾上，
  // 否则勾了胶囊却因为类型行没勾而预览为空，看起来像坏了
  if(_bulkTypes.length){
    var cb=document.getElementById('bc-type');
    if(cb&&!cb.checked){cb.checked=true;bulkRowToggle('type');return}
  }
  if(document.getElementById('bulk-preview'))bulkRefreshPreview(true);
}
/**
 * 同一份补丁的客户合并成一次请求：追加/移除之后各客户的 type 串往往完全一致，
 * 几百个客户也就剩下十来组，比逐条 PATCH 快一个量级。
 * 组内没写全时再逐条重试 —— 既揪出被行级策略挡住的那些，也顺手报进度。
 */
async function bulkWriteGroup(payload,ids,onTick){
  var ok=0,fail=0,lastErr=null;
  var w=await safeWriteById('clients','update',payload,ids);
  if(w.hit>=ids.length){if(onTick)onTick(ids.length);return{ok:ids.length,fail:0,lastErr:null}}
  for(var i=0;i<ids.length;i++){
    var r=await safeWriteById('clients','update',payload,ids[i]);
    if(r.hit)ok++;
    else{fail++;lastErr=(r.error&&r.error.message)||lastErr}
    if(onTick)onTick(1);
  }
  return{ok:ok,fail:fail,lastErr:lastErr};
}
async function bulkRunApply(rows,scalar,typeCfg){
  _bulkBusy=true;
  var ov=document.getElementById('bulk-type-overlay');
  var btns=ov?ov.querySelectorAll('.btns button'):[];
  for(var i=0;i<btns.length;i++){btns[i].disabled=true;btns[i].style.opacity='.6'}
  var pr=document.getElementById('bulk-progress');
  var bar=pr?pr.querySelector('.bc-bar i'):null,pt=pr?pr.querySelector('.bc-ptxt'):null;
  if(pr)pr.classList.remove('hidden');
  var total=rows.length,done=0;
  var tick=function(k){
    done+=k;
    if(bar)bar.style.width=Math.min(100,Math.round(done*100/Math.max(1,total)))+'%';
    if(pt)pt.textContent=done+' / '+total;
  };
  var now=new Date().toISOString();
  var buckets={},order=[];
  for(var r=0;r<rows.length;r++){
    var row=rows[r],pl={};
    for(var k in scalar)pl[k]=scalar[k];
    if(row.typeChanged)pl.type=JSON.stringify(row.to);
    pl.updated_at=now;
    var key=JSON.stringify(pl);
    if(!buckets[key]){buckets[key]={payload:pl,ids:[]};order.push(key)}
    buckets[key].ids.push(row.id);
  }
  var okN=0,failN=0,lastErr='';
  for(var b=0;b<order.length;b++){
    var bu=buckets[order[b]];
    var res=await bulkWriteGroup(bu.payload,bu.ids,tick);
    okN+=res.ok;failN+=res.fail;if(res.lastErr)lastErr=res.lastErr;
  }
  clientSel={};clientSelOnly=false;
  _bulkBusy=false;
  await loadClients();
  if(ov)ov.remove();
  if(failN)showToast('更新完成：成功 '+okN+' / 失败 '+failN+(lastErr?'（'+lastErr+'）':''),'error');
  else showToast('已更新 '+okN+' 个客户');
  if(failN)console.error('[bulkApplyAttrs] failed '+failN+' of '+rows.length,lastErr);
  return{ok:okN,fail:failN};
}
function bulkApplyAttrs(){
  if(_bulkBusy)return;
  var scalar={},desc=[],typeCfg=null;
  var tcb=document.getElementById('bc-type');
  if(tcb&&tcb.checked){
    if(!_bulkTypes.length){showToast('请至少选择一种客户类型','error');return}
    var mode=bulkTypeMode();
    var _MODE_TXT={append:'（追加）',replace:'（覆盖）',remove:'（移除）'};
    typeCfg={mode:mode,vals:_bulkTypes.slice()};
    desc.push('客户类型'+(_MODE_TXT[mode]||'（追加）')+' → '+_bulkTypes.join('、'));
  }
  var _battrs3=bulkAttrs();
  for(var a=0;a<_battrs3.length;a++){
    var f=_battrs3[a],cb=document.getElementById('bc-'+f.key);
    if(cb&&cb.checked){
      var sel=document.getElementById('bv-'+f.key);
      var v=sel?sel.value:'';
      scalar[f.key]=v;desc.push(f.label+' → '+(v||'（清空）'));
    }
  }
  if(!desc.length){showToast('请至少勾选一项要修改的属性','error');return}
  // 以预览勾选为准（范围/关键词可能刚改过，这里重新算一遍防止用了旧结果）
  bulkRefreshPreview(true);
  var rows=(_bulkCalc.rows||[]).filter(function(r){return !!_bulkPick[r.id]});
  if(!rows.length){showToast('当前范围内没有需要修改的客户','error');return}
  var extra=_bulkCalc.sameN?('（另有 '+_bulkCalc.sameN+' 个属性已符合，自动跳过）'):'';
  uiConfirm('将把 '+rows.length+' 个客户的以下属性改为：'+desc.join('；')+extra+'？',{danger:false,okText:'应用'}).then(function(ok){
    if(!ok)return;
    bulkRunApply(rows,scalar,typeCfg);
  });
}

// 批量导出选中客户（含联系人）
async function bulkExportClients(){
  var ids=Object.keys(clientSel);
  if(!ids.length){showToast('请先选择客户','error');return}
  try{await ensureXlsx()}catch(e){showToast(e.message,'error');return}
  var clients=allClients.filter(function(c){return clientSel[c.id]});
  try{
    var wb=XLSX.utils.book_new();
    var crows=[["名称","归属地区","属性","等级","生命周期","招标日期","地址","备注"]];
    for(var i=0;i<clients.length;i++){
      var c=clients[i];
      crows.push([c.name||'',provOfClient(c)||'',parseTypes(c.type).join('、'),c.grade||'',c.lifecycle_stage||'',c.bidding_date||'',c.address||'',c.notes||'']);
    }
    var cs=XLSX.utils.aoa_to_sheet(crows);
    cs['!cols']=[{wch:30},{wch:10},{wch:22},{wch:8},{wch:12},{wch:12},{wch:30},{wch:30}];
    XLSX.utils.book_append_sheet(wb,cs,'客户');
    var prows=[["客户名称","姓名","部门","职务","电话","邮箱"]];
    for(var j=0;j<clients.length;j++){
      var cos=contactsOf(clients[j].id);
      for(var m=0;m<cos.length;m++){
        var co=cos[m],phs=[],ems=[];
        try{phs=JSON.parse(co.phone||'[]');if(!Array.isArray(phs))phs=[co.phone||'']}catch(e){phs=[co.phone||'']}
        try{ems=JSON.parse(co.email||'[]');if(!Array.isArray(ems))ems=[co.email||'']}catch(e){ems=[co.email||'']}
        prows.push([clients[j].name||'',co.name||'',co.dept||'',co.position||'',phs.filter(Boolean).join(' / '),ems.filter(Boolean).join(' / ')]);
      }
    }
    var ps=XLSX.utils.aoa_to_sheet(prows);
    ps['!cols']=[{wch:30},{wch:12},{wch:14},{wch:14},{wch:26},{wch:22}];
    XLSX.utils.book_append_sheet(wb,ps,'联系人');
    XLSX.writeFile(wb,'crm-selected-'+new Date().toISOString().slice(0,10)+'.xlsx');
    showToast('已导出 '+clients.length+' 个客户');
  }catch(e){console.error(e);showToast('导出失败: '+e.message,'error')}
}
// 批量删除客户
function bulkDeleteClients(){
  var ids=Object.keys(clientSel);
  if(!ids.length){showToast('请先选择客户','error');return}
  var msg=_softDeleteReady
    ? ('确定删除选中的 '+ids.length+' 个客户吗？删除后可到「设置 → 回收站」恢复。')
    : ('确定删除选中的 '+ids.length+' 个客户吗？该操作会同时删除其关联联系人，且不可恢复。');
  uiConfirm(msg,{danger:true,okText:'删除'}).then(function(ok){
    if(!ok)return;
    (async function(){
      showToast('正在删除...');
      var failed=0,soft=true,contactWarn=false;
      for(var i=0;i<ids.length;i+=10){
        var chunk=ids.slice(i,i+10);
        var r=await softDeleteClients(chunk);
        if(!r.ok)failed++;
        if(r.contactError)contactWarn=true;
        if(r.soft===false)soft=false;
      }
      clientSel={};clientSelOnly=false;
      await loadClients();
      if(failed)showToast('删除完成，但有 '+failed+' 批失败（可能无权限）','error');
      else if(contactWarn)showToast('客户已删除，但部分联系人未能同步（可能无权修改）','error');
      else showToast(soft?('已将 '+ids.length+' 个客户移入回收站'):('已删除 '+ids.length+' 个客户'));
    })();
  });
}

// ============================================================
// 全局搜索（Ctrl/Cmd+K）
// ============================================================
var _gsItems=[],_gsIdx=-1;
function openGlobalSearch(){
  var ov=document.getElementById('gs-overlay');if(!ov)return;
  ov.classList.remove('hidden');
  var inp=document.getElementById('gs-input');
  if(inp){inp.value='';inp.focus()}
  gsRun();
  // 浮层也要能搜到招标项目：没加载过就补一次，到位后重跑当前关键词
  if(!_gsLeads||!_gsLeads.length)_gsEnsureLeads(function(){
    var v=(document.getElementById('gs-input').value||'').trim();
    if(v&&!ov.classList.contains('hidden'))gsRun();
  });
}
function closeGlobalSearch(){
  var ov=document.getElementById('gs-overlay');if(ov)ov.classList.add('hidden');
  _gsItems=[];_gsIdx=-1;
}
function gsCollect(q, cap){
  var lim=cap||8;
  var out=[],i;
  if(!q)return out;
  // 客户
  var n=0;
  // 名称完全匹配/前缀匹配的排前面，否则「重庆市公安局」会被自家分局挤出前 8 条
  var _cc=[];
  for(i=0;i<allClients.length;i++){
    var _ci=allClients[i],hay=(_ci.name||'')+' '+(_ci.address||'')+' '+(_ci.notes||'')+' '+parseTypes(_ci.type).join(' ')+' '+(typeof clientRegionText==='function'?clientRegionText(_ci):'');
    if(searchHit(hay,q))_cc.push(_ci);
  }
  _cc=sortBySearchRank(_cc,q);
  for(i=0;i<_cc.length&&n<lim;i++){
    var c=_cc[i];
    out.push({group:'客户',icon:'🏢',title:c.name||'(未命名)',sub:[parseTypes(c.type).join('、'),c.address].filter(Boolean).join(' · '),type:'client',id:c.id});n++;
  }
  // 中标记录（clients.projects 里的项目档案：某家公司作为中标方/集成商出现在哪些甲方项目里）
  // 这是「搜一家公司，除了它自己还要看它在哪些客户的中标记录里」的关键数据源
  n=0;
  var _pi=_projIndex();
  var _pStrict=[],_pLoose=[];
  for(i=0;i<_pi.length;i++){
    var pr=_pi[i];
    if(searchHit(pr.hay,q))_pStrict.push(pr);
    // 宽松只对「甲方名 + 中标单位名」做（别拿长文本做 2 字滑窗，否则全中）
    else if(fuzzyHit(pr.cname+' '+pr.bidderAll,q))_pLoose.push(pr);
  }
  // 精确命中够多就不掺宽松结果，避免「重庆市公安局」被各区县局稀释
  var _pUse=_pStrict.length>=3?_pStrict:_pStrict.concat(_pLoose);
  for(i=0;i<_pUse.length&&n<lim;i++){
    var pr=_pUse[i];
    // 副标题带金额和编号：框架协议类客户几十条同名「框架协议类网站采购」，
    // 只写项目名+中标单位+日期，同一天多份合同时仍然分不清（与「招标项目」组口径保持一致）
    var _subAmt=(pr.amount&&typeof fmtMoneyExact==='function')?fmtMoneyExact(pr.amount):'';
    out.push({
      group:'中标记录',icon:'🏆',
      title:pr.cname||'(未命名客户)',
      sub:[pr.title,pr.bidderAll?'中标：'+pr.bidderAll:'',_subAmt,pr.no,pr.date].filter(Boolean).join(' · '),
      // clientproj：打开甲方客户 360 并定位到这一条中标记录（projIdx = clients.projects 下标，projTitle 兜底）
      // projNo / projBidder 必须一起传：同名项目（框架协议几十条同名）只有编号和中标单位能区分，
      // 只给项目名会让 c360FocusProject 命中第一张同名卡，看起来就是「搜森威却显示三成佩奇」。
      type:'clientproj',id:pr.cid,clientId:pr.cid,name:pr.title,projIdx:pr.idx,projTitle:pr.title,
      projNo:pr.no,projBidder:pr.bidder,projAmount:pr.amount,projDate:pr.date,projUrl:pr.url
    });
    n++;
  }
  // 招标项目（lead_pool：甲方招标公告 + 中标结果；全库模式下会分页拉全量，见 _gsEnsureLeads）
  // 口径：采购人单位名在 name；中标单位在 win_bidder（分包明细在 win_packages[].bidder）
  // 放在「中标记录」之后，是搜一家集成商时最该先看到的内容
  n=0;
  var _leads=_gsLeadsAll();
  var _lStrict=[],_lLoose=[];
  for(i=0;i<_leads.length;i++){
    var l=_leads[i];
    if(!l)continue;
    var hay4=[l.name,l.project_name,l.contact_name,l.contact_mobile,l.contact_phone,l.buyer_norm,
      l.win_bidder,arrText(l.win_packages),l.notes,l.region,l.industry,l.project_no,l.source_url,l.address].join(' ');
    if(hay4.toLowerCase().indexOf(q)>=0){_lStrict.push(l);continue}
    var orgHay=[l.name,l.buyer_norm,l.win_bidder,arrText(l.win_packages)].join(' ');
    if(fuzzyHit(orgHay,q))_lLoose.push(l);
  }
  var _lhits=_lStrict.length>=3?_lStrict:_lStrict.concat(_lLoose);
  // 「近期招标」——按中标/公告日期倒序，最近的排前面
  _lhits.sort(function(a,b){
    var da=_leadDate(a),db=_leadDate(b);
    if(da===db)return 0;
    return db>da?1:-1;
  });
  for(i=0;i<_lhits.length&&n<lim;i++){
    var l=_lhits[i];
    var buyer=l.name||l.buyer_norm||'';
    // 副标题带金额与编号：框架协议类客户的几十条标讯全叫同一个名字，
    // 只写「采购人 · 中标单位 · 日期」时几条看起来一模一样，分不出是哪一单
    var _lNo=String(l.project_no||'').trim();
    out.push({group:'招标项目',icon:'🎯',title:l.project_name||l.name||'(未命名项目)',
      sub:[buyer,l.win_bidder?'中标：'+l.win_bidder:'',l.win_amount?fmtMoneyExact(l.win_amount):'',_lNo,
        _leadDate(l)].filter(Boolean).join(' · '),
      type:'lead',id:l.id});
    n++;
  }
  // 联系人
  n=0;
  for(i=0;i<allContacts.length&&n<lim;i++){
    var co=allContacts[i];
    var cl=_clientById(co.client_id);
    var hay2=(co.name||'')+' '+(co.dept||'')+' '+(co.position||'')+' '+(co.phone||'')+' '+(co.landline||'')+' '+(co.email||'')+' '+(co.notes||'')+' '+(cl?cl.name:'');
    if(hay2.toLowerCase().indexOf(q)>=0){out.push({group:'联系人',icon:'👤',title:co.name||'(未命名)',sub:[co.position,co.dept,cl?cl.name:''].filter(Boolean).join(' · '),type:'contact',id:co.id,clientId:co.client_id});n++}
  }
  // 订单
  n=0;
  for(i=0;i<allOrders.length&&n<lim;i++){
    var o=allOrders[i],oc=_clientById(o.client_id),ocn=oc?oc.name:'';
    var hay3=(o.order_number||'')+' '+(o.project_name||'')+' '+(o.notes||'')+' '+ocn;
    if(hay3.toLowerCase().indexOf(q)>=0){out.push({group:'订单',icon:'📦',title:'#'+(o.order_number||'')+(o.project_name?' · '+o.project_name:''),sub:[ocn,formatMoney(o._amount||0)].filter(Boolean).join(' · '),type:'order',id:o.id});n++}
  }
  // 项目
  n=0;
  for(i=0;i<allProjects.length&&n<lim;i++){
    var p=allProjects[i];
    if((p.name||'').toLowerCase().indexOf(q)>=0){out.push({group:'项目',icon:'📋',title:p.name||'(未命名)',sub:(p.status||p.stage||'')+'',type:'project',id:p.id,name:p.name});n++}
  }
  return out;
}

/** 单位名宽松匹配：解决「重庆移动」↔「中国移动通信集团重庆有限公司」这类简称/全称差异。
 *  只对「单位名」字段用，不用于长文本，否则 2 字滑窗在长文里几乎必中，全是噪音。 */
var _ORG_STOP = ['股份有限公司', '有限责任公司', '有限公司', '分公司', '公司', '集团', '重庆市', '重庆', '中国', '股份'];
function _orgCore(s) {
  s = String(s || '').toLowerCase().replace(/[\s（）()【】\[\]、,，.。·\-—_]/g, '');
  for (var i = 0; i < _ORG_STOP.length; i++) s = s.split(_ORG_STOP[i]).join('');
  return s;
}
function fuzzyHit(hay, q) {
  var h = String(hay || '').toLowerCase();
  var s = String(q || '').toLowerCase().trim();
  if (!s) return true;
  if (h.indexOf(s) >= 0) return true;
  var core = _orgCore(s);
  if (core.length < 2) return false;          // 全被停用词吃掉（如只搜「重庆」）→ 交给严格匹配
  if (h.indexOf(core) >= 0) return true;      // 「重庆信安…有限公司」→「信安网络安全等级测评」
  if (core.length >= 4) {                     // 语序不同：核心词按 2 字滑窗全中才算
    for (var i = 0; i + 2 <= core.length; i++) {
      if (h.indexOf(core.substr(i, 2)) < 0) return false;
    }
    return true;
  }
  return false;
}

/** 数组/JSON 文本统一拍平成一行可搜索文本
 *  兼容三种元素形态：字符串、"name"（客户名/公司名）、"bidder"（lead_pool.win_packages 里的中标单位） */
function arrText(v){
  if(!v)return '';
  if(Array.isArray(v)){
    return v.map(function(x){
      if(x==null)return '';
      if(typeof x==='string'||typeof x==='number')return String(x);
      if(typeof x==='object')return [x.name,x.bidder,x.company,x.label,x.title].filter(function(s){return !!s}).join(' ')||'';
      return '';
    }).filter(Boolean).join(' ');
  }
  if(typeof v==='string'){
    var s=v.trim();
    if(!s)return '';
    if(s.charAt(0)==='['||s.charAt(0)==='{'){try{return arrText(JSON.parse(s))}catch(e){return v}}
    return v;
  }
  return '';
}

/** 客户 projects（jsonb 数组，也可能被前端存成 JSON 字符串）→ 数组 */
function _projsOf(c){
  var p=c&&c.projects;
  if(Array.isArray(p))return p;
  if(typeof p==='string'&&p){try{var a=JSON.parse(p);return Array.isArray(a)?a:[]}catch(e){return []}}
  return [];
}
/** 一个项目里的全部中标单位名（兼容 bidder_companies 元素是字符串或 {name}） */
function _bidderNames(p){
  var out=[],i,k;
  if(!p||typeof p!=='object')return out;
  if(p.bidder_company)out.push(String(p.bidder_company).trim());
  if(p.bidder_name)out.push(String(p.bidder_name).trim());
  var bc=p.bidder_companies;
  if(Array.isArray(bc)){
    for(i=0;i<bc.length;i++){
      var x=bc[i];
      if(!x)continue;
      if(typeof x==='string')out.push(x.trim());
      else if(typeof x==='object'){
        var nm=x.name||x.bidder||x.company;
        if(nm)out.push(String(nm).trim());
      }
    }
  }
  var seen={},uniq=[];
  for(i=0;i<out.length;i++){
    var s=out[i];
    if(!s||seen[s])continue;
    seen[s]=1;uniq.push(s);
  }
  return uniq;
}
// 中标记录索引：把每个客户 projects 里的项目拍平，供「搜公司名 → 看它在哪些客户的项目里中标」用
var _projIdxCache=null,_projIdxLen=-1,_projIdxAt=0;
function _projIndex(){
  var now=Date.now();
  if(_projIdxCache&&_projIdxLen===allClients.length&&(now-_projIdxAt)<60000)return _projIdxCache;
  var out=[],i,j;
  for(i=0;i<allClients.length;i++){
    var c=allClients[i],ps=_projsOf(c);
    if(!ps.length)continue;
    for(j=0;j<ps.length;j++){
      var p=ps[j];if(!p||typeof p!=='object')continue;
      var bidders=_bidderNames(p);
      var title=String(p.project_name||p.name||'').trim()||'(未命名项目)';
      var hay=[c.name,title,bidders.join(' '),p.bidder_phone,
        p.client_owner,p.notes,p.bid_amount,p.project_no].join(' ').toLowerCase();
      // 主编号：project_no 字段优先，没有就从 notes 开头那处「合同公告 · XXX」/「招标编号 XXX」提，
      // 与 13-crm360.js 的 c360MainNo、backfill-lead-projects.js 的 mainNoOf 同源。
      // ⛔ 框架协议类客户（渝北区财政局 37 条项目全叫「框架协议类网站采购」）只能靠它区分，
      //    只传项目名必然命中最先出现的那张卡 → 用户点了森威却看到三成佩奇。
      var pno=String(p.project_no||'').trim();
      if(!pno){
        var _mt=String(p.notes||'').match(/合同公告\s*[·・]?\s*([A-Za-z0-9\-_\/\.]+)/)
              ||String(p.notes||'').match(/招标编号[：:\s]*([A-Za-z0-9\-_\/\.]+)/);
        if(_mt)pno=_mt[1];
      }
      // 公告链接：不能用 \S+，会把「；〔已人工确认〕」一起吞掉
      var _mu=String(p.notes||'').match(/https?:\/\/[^\s；;，,）)〕」】]+/);
      // idx = 该客户 clients.projects 数组下标，客户 360 里项目折叠卡的 data-fold 就是「pj:<cid>:<idx>」，
      // 点中标记录时靠它精确定位到那一条（标题兜底，见 c360FocusProject）
      out.push({cid:c.id,cname:c.name||'',idx:j,title:title,bidder:bidders[0]||'',
        bidderAll:bidders.join('、'),date:p.bidding_date||p.date||'',hay:hay,
        no:pno,amount:p.bid_amount||p.amount||'',url:_mu?_mu[0]:''});
    }
  }
  _projIdxCache=out;_projIdxLen=allClients.length;_projIdxAt=now;
  return out;
}

/** 全库搜索用的线索集合：优先用已加载的，其次用懒加载缓存 */
var _gsLeads=null,_gsLeadsLoading=false,_gsLeadsCbs=[];
function _gsLeadsAll(){
  if(_gsLeads&&_gsLeads.length)return _gsLeads;
  var known=(typeof allLeads!=='undefined'&&allLeads?allLeads:[]).concat(typeof poolLeads!=='undefined'&&poolLeads?poolLeads:[]);
  return known;
}
/** lead_pool 真实列名。
 *  ⛔ 这里绝不能写 company_name / bidder_name / bidder_company / bidding_companies —— 这四列在表里不存在，
 *  PostgREST 会整条查询 42703 报错 → 全库「线索」组永远空白（搜集成商看不到甲方招标项目就是这个原因）。
 *  采购人单位名 = name；中标单位 = win_bidder；分包中标明细 = win_packages[{no,amount,bidder}]。 */
var GS_LEAD_COLS='id,name,project_name,contact_name,contact_mobile,contact_phone,'
  +'win_bidder,win_amount,win_date,win_packages,notes,status,review_status,'
  +'buyer_norm,publish_date,region,budget,source_url,address,industry,project_no';
var GS_LEAD_PAGE=2000,GS_LEAD_MAX=8000;
/** 进「全库」时把线索表分页拉全（PostgREST 单次最多 1000 行，`.limit(6000)` 会被静默截到 1000） */
function _gsEnsureLeads(cb){
  if(cb)_gsLeadsCbs.push(cb);
  if(_gsLeads&&_gsLeads.length){_gsFlushLeadsCbs();return}
  if(_gsLeadsLoading)return;
  _gsLeadsLoading=true;
  var got=[],finished=false,timer=null;
  var finish=function(){
    if(finished)return;
    finished=true;
    if(timer)clearTimeout(timer);
    _gsLeadsLoading=false;
    var known=_gsLeadsAll();
    _gsLeads=got.length?got:known;
    _gsFlushLeadsCbs();
  };
  // 兜底：网络挂住/被拦截时不能永远显示「加载中」，否则线索组一辈子出不来
  timer=setTimeout(function(){console.warn('全库搜索取线索超时，先用已加载的部分');finish()},8000);
  var step=function(from){
    sb.from('lead_pool')
      .select(GS_LEAD_COLS)
      .eq('company_id',currentCompanyId)
      .order('id',{ascending:true})
      .range(from,from+GS_LEAD_PAGE-1)
      .then(function(res){
        if(res&&res.error){console.warn('全库搜索取线索失败：',res.error.message||res.error);finish();return}
        var rows=(res&&res.data)||[];
        if(rows.length)got=got.concat(rows);
        if(rows.length<GS_LEAD_PAGE||got.length>=GS_LEAD_MAX){finish();return}
        step(from+GS_LEAD_PAGE);
      })
      // ⛔ PostgREST 的 thenable 只把结果传给第一个回调，失败必须用 catch，写 .then(ok,err) 会永久挂住
      .catch(function(e){console.warn('全库搜索取线索失败：',e&&e.message||e);finish()});
  };
  try{step(0)}catch(e){console.warn('全库搜索取线索异常：',e);finish()}
}
function _gsFlushLeadsCbs(){
  var cbs=_gsLeadsCbs;_gsLeadsCbs=[];
  for(var i=0;i<cbs.length;i++){try{cbs[i]()}catch(e){console.error(e)}}
}
/** 线索的“近期”排序键：中标日期 > 公告日期，取 YYYY-MM-DD */
function _leadDate(l){
  var s=String((l&&(l.win_date||l.publish_date))||'');
  return s?s.slice(0,10):'';
}
// 客户 id → 客户对象（全局搜索里原来每次都全表 for 循环找，条数一多就卡）
var _clientIdxCache=null,_clientIdxSize=-1;
function _clientById(id){
  if(!_clientIdxCache||_clientIdxSize!==allClients.length){
    _clientIdxCache={};_clientIdxSize=allClients.length;
    for(var i=0;i<allClients.length;i++)_clientIdxCache[allClients[i].id]=allClients[i];
  }
  return _clientIdxCache[id]||null;
}
function gsRun(){
  var q=(document.getElementById('gs-input').value||'').trim().toLowerCase();
  var box=document.getElementById('gs-results');if(!box)return;
  if(!q){_gsItems=[];_gsIdx=-1;box.innerHTML='<div class="gs-empty">输入关键词，搜公司名 / 联系人 / 中标记录 / 招标项目</div>';return}
  _gsItems=gsCollect(q);_gsIdx=_gsItems.length?0:-1;
  if(!_gsItems.length){box.innerHTML='<div class="gs-empty">未找到与「'+escHtml(q)+'」相关的结果</div>';return}
  var html='',lastGroup='';
  for(var i=0;i<_gsItems.length;i++){
    var it=_gsItems[i];
    if(it.group!==lastGroup){html+='<div class="gs-group">'+it.group+'</div>';lastGroup=it.group}
    html+='<div class="gs-item'+(i===_gsIdx?' active':'')+'" data-i="'+i+'" onclick="gsOpen('+i+')">'
      +'<div class="gsi-icon">'+it.icon+'</div>'
      +'<div class="gsi-main"><div class="gsi-title">'+escHtml(it.title)+'</div>'+(it.sub?'<div class="gsi-sub">'+escHtml(it.sub)+'</div>':'')+'</div>'
      +'<div class="gsi-go">打开 ›</div></div>';
  }
  box.innerHTML=html;
}
function gsHighlight(){
  var items=document.querySelectorAll('#gs-results .gs-item');
  for(var i=0;i<items.length;i++)items[i].classList.toggle('active',parseInt(items[i].getAttribute('data-i'),10)===_gsIdx);
  var cur=document.querySelector('#gs-results .gs-item.active');
  if(cur&&cur.scrollIntoView)cur.scrollIntoView({block:'nearest'});
}
function gsMove(d){
  if(!_gsItems.length)return;
  _gsIdx+=d;
  if(_gsIdx<0)_gsIdx=_gsItems.length-1;
  if(_gsIdx>=_gsItems.length)_gsIdx=0;
  gsHighlight();
}
function gsOpen(i){gsOpenItem(_gsItems[i])}
function gsOpenItem(it){
  if(!it)return;
  if(it.type==='client'){closeGlobalSearch();openClient360(it.id);}
  else if(it.type==='clientproj'){
    // 中标记录：打开项目所属的甲方客户 360，并自动展开/滚动/高亮到「这一条」标讯
    // （项目本身挂在客户的 projects 里，没有独立详情页，所以要定位到 360 里的项目折叠卡）
    closeGlobalSearch();
    var _cid=it.clientId||it.id;
    if(!_cid){showToast('未找到该标讯所属客户','error');return}
    switchTab('clients');
    var _extra={no:it.projNo,bidder:it.projBidder,amount:it.projAmount,date:it.projDate,url:it.projUrl};
    setTimeout(function(){
      if(typeof openClient360AtProject==='function')openClient360AtProject(_cid,it.projIdx,it.projTitle||it.name,_extra);
      else openClient360(_cid);
    },80);
  }
  else if(it.type==='contact'){
    closeGlobalSearch();
    if(it.clientId){switchTab('clients');setTimeout(function(){openClient360(it.clientId)},80)}
    else showToast('该联系人未关联客户','error');
  }
  else if(it.type==='order'){closeGlobalSearch();switchTab('orders');setTimeout(function(){openOrderForm(it.id)},80);}
  else if(it.type==='lead'){
    // 招标项目是 lead_pool 里的独立标讯，直接弹「标讯详情」（只读，含中标单位/金额/公告链接）。
    // ⛔ 不能再直接 openLeadForm：全库搜索用的是 _gsLeads 单独拉的全量，
    //    其中 status='converted'（已转客户）的行既不在 poolLeads 也不在 allLeads，
    //    openLeadForm 里 find 不到 → 弹出一个全空的编辑表单（用户反馈「弹窗里面是空的」）。
    closeGlobalSearch();
    openNoticeDetail(it.id);
  }
  else if(it.type==='project'){
    closeGlobalSearch();switchTab('projects');
    var tries=0;
    (function tryOpen(){
      tries++;
      var listEl=document.getElementById('pm-project-list');
      var busy=listEl&&/查询中|加载中/.test(listEl.textContent||'');
      if(!busy||tries>20){try{openProjectWorkbench(it.id,it.name)}catch(e){console.error(e);showToast('打开项目失败','error')}return}
      setTimeout(tryOpen,120);
    })();
  }
}

// ============================================================
// 标讯详情（招标项目 · 只读）
// ------------------------------------------------------------
// 场景：搜「重庆森威电子有限公司」→ 命中「框架协议类网站采购 · 重庆市渝北区财政局」，
// 点开要看的就是这条标讯本身：采购人、项目、中标单位、金额、日期、公告原文。
// 原来直接复用「编辑线索」表单有两处硬伤：
//   ① 采集线索里 status='converted'（已转客户）的行既不在 poolLeads 也不在 allLeads，
//      openLeadForm 里 find 不到 → 弹出全空表单（用户反馈「弹窗里面是空的」）；
//   ② 就算查到了，表单也没有中标单位/中标金额/公告链接这些字段，等于看不到标讯内容。
// 所以这里单独做一个只读详情，编辑仍走原表单（显式点「编辑线索」）。
// ============================================================
var _ndLeadId=null,_ndLeadObj=null;
function _ndStatusText(s){
  var m={new:'新线索',assigned:'已分配',contacted:'已联系',converted:'已转客户',junk:'无效',pending:'待审核'};
  return m[s]||s||'-';
}
/** 四个池子都找一遍：我的线索 / 公海 / 待审核 / 全库搜索自己拉的全量（含已转客户） */
function _ndFindLead(id){
  var pools=[allLeads,poolLeads,pendingLeads,(typeof _gsLeads!=='undefined'?_gsLeads:null)],i,j,p;
  for(i=0;i<pools.length;i++){
    p=pools[i];if(!p||!p.length)continue;
    for(j=0;j<p.length;j++){if(p[j]&&String(p[j].id)===String(id))return p[j]}
  }
  return null;
}
function _ndPackages(l){
  var v=l&&l.win_packages;
  if(!v)return [];
  if(Array.isArray(v))return v;
  try{var a=JSON.parse(v);return Array.isArray(a)?a:[]}catch(e){return []}
}
function _ndPhoneText(l){
  var out=[];
  function add(v){
    String(v||'').split(/[\/、,，;；]+/).forEach(function(x){
      x=String(x||'').trim();
      if(x&&out.indexOf(x)<0)out.push(x);
    });
  }
  add(l.contact_mobile);add(l.contact_phone);
  return out.join(' / ');
}
function closeNoticeDetail(){
  var m=document.getElementById('notice-detail-modal');if(m)m.classList.add('hidden');
  _ndLeadId=null;_ndLeadObj=null;
}
function openNoticeDetail(id){
  var l=_ndFindLead(id);
  if(!l){showToast('这条标讯还没加载出来，请刷新页面后重试','error');return}
  _ndLeadId=String(id);_ndLeadObj=l;
  var bodyEl=document.getElementById('nd-body');
  if(!bodyEl)return;
  var titleEl=document.getElementById('nd-title');
  var main=l.project_name||l.name||'(未命名标讯)';
  if(titleEl)titleEl.textContent='📄 标讯详情';

  var cliId=l.converted_client_id||l.client_id||'';
  var cliObj=cliId?_clientById(cliId):null;
  var cliName=(cliObj&&cliObj.name)||'';

  var rows=[];
  rows.push(['项目名称',main]);
  if(l.name&&l.name!==main)rows.push(['采购人',l.name]);
  if(l.buyer_norm&&l.buyer_norm!==l.name)rows.push(['采购人（归一）',l.buyer_norm]);
  if(l.project_no)rows.push(['项目编号',l.project_no]);
  if(l.region)rows.push(['所属地区',l.region]);
  if(l.industry)rows.push(['行业',l.industry]);
  if(l.budget)rows.push(['项目预算',fmtMoneyExact(l.budget)]);
  if(l.win_bidder)rows.push(['中标单位',l.win_bidder]);
  if(l.win_amount)rows.push(['中标金额',fmtMoneyExact(l.win_amount)]);
  if(l.win_date)rows.push(['中标日期',String(l.win_date).slice(0,10)]);
  if(l.publish_date)rows.push(['公告日期',String(l.publish_date).slice(0,10)]);
  var ph=_ndPhoneText(l);
  if(l.contact_name||ph)rows.push(['联系人',[l.contact_name,ph].filter(Boolean).join(' · ')]);
  if(l.address)rows.push(['地址',l.address]);
  rows.push(['状态',_ndStatusText(l.status)+(l.review_status==='pending'?'（待审核）':'')]);

  var html='';
  if(l.converted_client_id){
    html+='<div class="nd-tip">♻️ 这条标讯已转为客户'+(cliName?('「'+escHtml(cliName)+'」'):'')
      +'；要看它挂在客户档案的哪个项目下，点左下角「📍 在客户档案中定位这条标讯」。</div>';
  }
  for(var i=0;i<rows.length;i++){
    html+='<div class="c360-info-row"><span class="c360-info-label">'+escHtml(rows[i][0])+'</span>'
      +'<span class="c360-info-value">'+escHtml(rows[i][1]||'-')+'</span></div>';
  }
  // 分包中标明细：一个项目分几包，各包可能不同公司中标
  var packs=_ndPackages(l);
  if(packs.length){
    html+='<div class="c360-card-title" style="margin-top:12px">📦 分包中标明细</div>';
    for(var k=0;k<packs.length;k++){
      var pk=packs[k]||{},seg=[];
      if(pk.bidder)seg.push('中标：'+pk.bidder);
      if(pk.amount)seg.push('金额 '+fmtMoneyExact(pk.amount));
      if(pk.budget)seg.push('预算 '+fmtMoneyExact(pk.budget));
      if(pk.name)seg.push(String(pk.name));
      html+='<div class="c360-info-row"><span class="c360-info-label">标包 '+(k+1)+'</span>'
        +'<span class="c360-info-value">'+escHtml(seg.join(' · ')||'-')+'</span></div>';
    }
  }
  var u=String(l.source_url||'');
  if(/^https?:\/\//i.test(u)){
    html+='<div class="c360-info-row"><span class="c360-info-label">公告原文</span>'
      +'<span class="c360-info-value"><a href="'+escHtml(u)+'" target="_blank" rel="noopener">打开公告链接 ↗</a></span></div>';
  }
  if(l.notes){
    html+='<div class="c360-card-title" style="margin-top:12px">📝 备注 / 采集证据</div>'
      +'<div class="nd-notes">'+escHtml(l.notes)+'</div>';
  }
  if(cliId){
    html+='<div class="nd-foot-hint">客户档案：'+escHtml(cliName||cliId.slice(0,8))
      +'（点下方「📍 在客户档案中定位这条标讯」可直接展开并高亮到对应项目）</div>';
  }
  bodyEl.innerHTML=html;
  var cb=document.getElementById('nd-client-btn');
  if(cb){
    if(cliId)cb.classList.remove('hidden');
    else cb.classList.add('hidden');
  }
  document.getElementById('notice-detail-modal').classList.remove('hidden');
}
function ndOpenClient(){
  var l=_ndLeadObj;if(!l)return;
  var cid=l.converted_client_id||l.client_id||'';
  closeNoticeDetail();
  if(!cid){showToast('这条标讯没有关联客户','error');return}
  // 把这条标讯的唯一标识一起带过去，否则在客户 360 里只能按项目名找，
  // 而框架协议客户的几十条标讯全叫同一个名字（如「框架协议类网站采购」）→ 必然指错
  var extra={
    no:l.project_no||'',
    url:l.source_url||l.win_url||'',
    bidder:l.win_bidder||'',
    amount:l.win_amount||'',
    date:l.win_date||l.publish_date||''
  };
  switchTab('clients');
  setTimeout(function(){
    if(typeof openClient360AtProject==='function'){
      openClient360AtProject(cid,null,l.project_name||l.name||'',extra);
    }else{
      openClient360(cid);
      showToast('浏览器缓存较旧，按 Ctrl+F5 强刷后即可自动定位');
    }
  },80);
}
function ndEditLead(){
  var id=_ndLeadId,obj=_ndLeadObj;
  closeNoticeDetail();
  showLeads();
  // 把对象一起带过去：数组里查不到时（已转客户/未加载）也能把表单填满
  setTimeout(function(){
    try{openLeadForm(id,obj)}catch(e){console.error(e);showToast('打开线索失败','error')}
  },120);
}
document.addEventListener('keydown',function(e){
  var key=e.key||'';
  // Ctrl/Cmd+K 打开全局搜索
  if((e.ctrlKey||e.metaKey)&&(key==='k'||key==='K')){e.preventDefault();openGlobalSearch();return}
  var ov=document.getElementById('gs-overlay');
  var open=ov&&!ov.classList.contains('hidden');
  if(!open)return;
  if(key==='Escape'){e.preventDefault();closeGlobalSearch()}
  else if(key==='ArrowDown'){e.preventDefault();gsMove(1)}
  else if(key==='ArrowUp'){e.preventDefault();gsMove(-1)}
  else if(key==='Enter'){e.preventDefault();if(_gsIdx>=0)gsOpen(_gsIdx)}
});

// ============================================================
// 客户页搜索范围：客户 / 全库
//   客户 = 只筛下面的客户卡片（原行为，默认）
//   全库 = 关键词一搜，把客户 / 联系人 / 项目 / 订单 / 线索里所有相关的整页列出来
// ============================================================
var searchScope='client';
var _casItems=[];
function onSearchScopeChange(){
  var el=document.getElementById('search-scope');
  searchScope=(el&&el.value)==='all'?'all':'client';
  var inp=document.getElementById('search-input');
  if(inp)inp.placeholder=searchScope==='all'?'搜公司名 / 联系人 / 项目 / 中标记录 / 招标项目…':'搜索客户...';
  clientPage=1;
  if(searchScope==='all')_gsEnsureLeads(function(){var q=(document.getElementById('search-input').value||'').trim();if(q)_applySearchScope(q)});
  _debouncedRenderList();
}
function _setScopeHidden(id,hide){
  var n=document.getElementById(id);if(!n)return;
  if(hide)n.classList.add('hidden');else n.classList.remove('hidden');
}
function _applySearchScope(q){
  var box=document.getElementById('client-allsearch');
  if(!box)return false;
  if(searchScope!=='all'||!q){
    if(!box.classList.contains('hidden')){
      box.classList.add('hidden');box.innerHTML='';
      _setScopeHidden('client-grid',false);
      _setScopeHidden('stats-bar',false);
    }
    return false;
  }
  _setScopeHidden('client-grid',true);
  _setScopeHidden('stats-bar',true);
  _setScopeHidden('client-pager',true);
  _setScopeHidden('empty-state',true);
  box.classList.remove('hidden');
  renderAllSearch(q);
  // 线索之前没进过销售页签就是空的，这里分页拉全量再重画（拉过一次就缓存）
  if(!_gsLeads||!_gsLeads.length)_gsEnsureLeads(function(){if(searchScope==='all'){var v=(document.getElementById('search-input').value||'').trim();if(v)renderAllSearch(v)}});
  return true;
}
function renderAllSearch(q){
  var box=document.getElementById('client-allsearch');
  _casItems=gsCollect(q,400);
  if(!_casItems.length){
    if(_gsLeadsLoading){
      box.innerHTML='<div class="cas-empty">正在加载招标线索数据…<br>'
        +'<span style="font-size:12px;color:var(--text3)">首次进入「全库」要把 lead_pool 全量拉一次（约 3800 条），之后有缓存</span></div>';
      return;
    }
    box.innerHTML='<div class="cas-empty">未找到与「'+escHtml(q)+'」相关的内容<br>'
      +'<span style="font-size:12px;color:var(--text3)">客户名/地址、联系人姓名/电话、客户项目里的中标单位、招标项目（含中标结果）、订单号都能搜</span></div>';
    return;
  }
  var cnt={},order=[],i;
  for(i=0;i<_casItems.length;i++){var it=_casItems[i];if(!cnt[it.group]){cnt[it.group]=0;order.push(it.group)}cnt[it.group]++}
  var chips='';
  for(i=0;i<order.length;i++)chips+='<span class="cas-chip">'+order[i]+' '+cnt[order[i]]+'</span>';
  if(_gsLeadsLoading)chips+='<span class="cas-chip cas-chip-wait">线索加载中…</span>';
  var html='<div class="cas-head"><b>'+_casItems.length+'</b> 条与「'+escHtml(q)+'」相关'+chips+'</div><div class="cas-list">';
  var last='';
  for(i=0;i<_casItems.length;i++){
    var x=_casItems[i];
    if(x.group!==last){html+='<div class="cas-group">'+x.group+' · '+cnt[x.group]+' 条</div>';last=x.group}
    html+='<div class="cas-item" onclick="casOpen('+i+')">'
      +'<span class="cas-icon">'+x.icon+'</span>'
      +'<span class="cas-main"><span class="cas-title">'+escHtml(x.title)+'</span>'
      +(x.sub?'<span class="cas-sub">'+escHtml(x.sub)+'</span>':'')+'</span>'
      +'<span class="cas-go">打开 ›</span></div>';
  }
  html+='</div>';
  box.innerHTML=html;
}
function casOpen(i){gsOpenItem(_casItems[i])}

function renderList(){
  var q=(document.getElementById('search-input').value||'').trim().toLowerCase();
  // 全库搜索模式：搜索框里选了「全库」且有关键词 → 用整页结果列表替换客户卡片
  if(_applySearchScope(q)) return;
  var list=allClients;
  // 联系人冲突统计一次算全量：筛选、卡片徽标、下拉计数共用（口径见 clientConflictStats）
  var _cstMap={},_cstCnt={any:0,conflict:0,fill:0,office:0};
  for(var ci=0;ci<allClients.length;ci++){
    var cc=allClients[ci];if(!cc||cc.deleted_at)continue;
    var cs=clientConflictStats(cc,contactsOf(cc.id));
    _cstMap[cc.id]=cs;
    if(cs.total>0)_cstCnt.any++;
    if(cs.conflict>0)_cstCnt.conflict++;
    if(cs.fill>0)_cstCnt.fill++;
    if(cs.office>0)_cstCnt.office++;
  }
  updateConflictFilterCounts(_cstCnt);
  if(q) list=list.filter(function(c){
    // 项目名 / 中标单位 / 中标人 / 甲方负责人改到「项目标讯」页搜索，
    // 客户页只保留客户自身信息（名称、地址、备注、属性、联系人），不再解析 projects。
    var arr=[c.name,c.address,c.notes,provOfClient(c),clientRegionText(c)];
    var types=parseTypes(c.type);
    arr=arr.concat(types);
    var contacts=contactsOf(c.id);
    for(var j=0;j<contacts.length;j++){
      var co=contacts[j];
      arr.push(co.name,co.dept,co.position);
      try{var phs=JSON.parse(co.phone||'[]');if(Array.isArray(phs))arr=arr.concat(phs)}
      catch(exc){if(co.phone)arr.push(co.phone)}
    }
    return arr.some(function(v){return searchHit(v,q)});
  });
  if(currentFilter!=='all') list=list.filter(function(c){
    var types=parseTypes(c.type);
    return types.indexOf(currentFilter)>=0;
  });
  // 地区筛选：放在类型之后，与搜索、类型是「与」关系；批量归类的「当前筛选结果」也跟着收敛
  if(currentProvince&&currentProvince!=='all') list=list.filter(clientProvinceHit);
  // 冲突筛选：同上，与搜索/类型/地区是「与」关系
  if(currentConflictFilter&&currentConflictFilter!=='all') list=list.filter(function(c){
    var s=_cstMap[c.id]||{conflict:0,fill:0,office:0,total:0};
    if(currentConflictFilter==='any')return s.total>0;
    if(currentConflictFilter==='conflict')return s.conflict>0;
    if(currentConflictFilter==='fill')return s.fill>0;
    if(currentConflictFilter==='office')return s.office>0;
    return true;
  });
  // 排序：默认「最近修改」排前面；显式排一次，避免被别的模块懒加载的数组顺序带偏
  list=sortClientsByMode(list,clientSortModeOf());
  // 名称完全匹配的排最前：搜「重庆市公安局」不该被「重庆市公安局XX分局」顶掉
  // （同匹配度内沿用上面的排序作为稳定次序）
  if(q) list=sortBySearchRank(list,q);

  // 完整筛选结果：供「全选结果」与批量弹窗的提示条/预选使用，不受复核视图影响
  _clientFiltered=list;
  // 「只看已选」复核视图：只渲染已勾选的客户，100 选 30 时用于下手前核对
  var visible=(clientBulkMode&&clientSelOnly)?list.filter(function(c){return !!clientSel[c.id]}):list;
  _clientVisible=visible;
  var _csize=clientPageSize();
  var _cpages=Math.max(1,Math.ceil(visible.length/_csize));
  if(clientPage<1)clientPage=1;
  if(clientPage>_cpages)clientPage=_cpages;
  var pageList=visible.slice((clientPage-1)*_csize,clientPage*_csize);

  // Stats
  var statsBar=document.getElementById('stats-bar');
  var totalContacts=allContacts.length;
  var hasFilter=(currentFilter!=='all')||q||(currentProvince&&currentProvince!=='all')||(currentConflictFilter&&currentConflictFilter!=='all');
  statsBar.innerHTML=
    '<div class="stat-card"><div class="stat-num">'+visible.length+'</div><div class="stat-label">'+((clientBulkMode&&clientSelOnly)?'已选客户':(hasFilter?'筛选结果':'客户总数'))+'</div></div>'+(
    hasFilter?'<div class="stat-card"><div class="stat-num">'+allClients.length+'</div><div class="stat-label">全部客户</div></div>':'')+
    '<div class="stat-card"><div class="stat-num">'+totalContacts+'</div><div class="stat-label">联系人</div></div>';

  var grid=document.getElementById('client-grid'),empty=document.getElementById('empty-state');
  if(visible.length===0){grid.innerHTML='';empty.classList.remove('hidden');statsBar.innerHTML=allClients.length>0?'<div class="stat-card"><div class="stat-num">0</div><div class="stat-label">'+((clientBulkMode&&clientSelOnly)?'已选客户':'筛选结果')+'</div></div><div class="stat-card"><div class="stat-num">'+allClients.length+'</div><div class="stat-label">全部客户</div></div><div class="stat-card"><div class="stat-num">'+allContacts.length+'</div><div class="stat-label">联系人</div></div>':'<div class="stat-card"><div class="stat-num">0</div><div class="stat-label">客户总数</div></div><div class="stat-card"><div class="stat-num">0</div><div class="stat-label">联系人</div></div>'}
  else{
    empty.classList.add('hidden');
    var html='';
    for(var i=0;i<pageList.length;i++){
      var c=pageList[i],types=parseTypes(c.type);
      var date=c.bidding_date?new Date(c.bidding_date+'T00:00:00').toLocaleDateString('zh-CN'):'';
      var badges='',maxS=3;
      for(var j=0;j<types.length&&j<maxS;j++)badges+='<span class="card-type" style="background:'+tColor(types[j])+'">'+h(types[j])+'</span>';
      if(types.length>maxS)badges+='<span class="card-type-more">+'+(types.length-maxS)+'</span>';
      var contactHtml='';
      var contacts=contactsOf(c.id);
      if(contacts.length>0){
        contactHtml+='<span class="card-contact-count">👤 '+contacts.length+'人</span>';
        var shown=Math.min(contacts.length,2);
        for(var j=0;j<shown;j++){
          var co=contacts[j],phs=[];
          try{phs=JSON.parse(co.phone||'[]');if(!Array.isArray(phs))phs=[co.phone||'']}catch(e){phs=[co.phone||'']}
          try{var lls=JSON.parse(co.landline||'[]');if(Array.isArray(lls))phs=phs.concat(lls)}catch(e){}
          phs=phs.filter(Boolean);
          for(var k=0;k<phs.length;k++){
            var pn=phs[k].replace(/\s+/g,''),isMobile=pn.match(/^1\d{10}$/);
            var href='tel:'+pn;
            contactHtml+='<a class="contact-phone-link" href="'+href+'" onclick="event.stopPropagation()"><span class="ph-icon">'+((isMobile||k<1)?'📞':'🖥')+'</span>'+h(pn)+'</a>';
          }
          // Show emails
          try{var emls=JSON.parse(co.email||'[]');if(!Array.isArray(emls))emls=[co.email||'']}catch(e){emls=[]}
          emls=emls.filter(Boolean);
          for(var ek=0;ek<Math.min(emls.length,2);ek++){
            contactHtml+='<a class="contact-phone-link" href="mailto:'+h(emls[ek])+'" onclick="event.stopPropagation()"><span class="ph-icon">📧</span>'+h(emls[ek])+'</a>';
          }
        }
        if(contacts.length>shown)contactHtml+='<span style="font-size:11px;color:var(--text3)">等'+contacts.length+'人</span>';
      }
      var gradeBadge='';if(c.grade)gradeBadge='<span class="grade-badge '+h(c.grade)+'">'+h(c.grade)+'级</span>';
      var _sel=!!clientSel[c.id];
      // AI 采集来源标注：跟线索卡片同一套站点短名，销售一眼看出这家是自动抓来的
      var _srcBadge=(typeof isAiSource==='function'&&isAiSource(c.source))
        ?'<span class="card-source-badge" title="由招标公告自动采集录入">🤖 '+h(c.source)+'</span>':'';
      var _provBadge=provBadgeHtml(c);   // 重庆不显示（默认大本营），外地客户标出省份
      var _cst=_cstMap[c.id]||{total:0,conflict:0,fill:0,office:0};
      // 冲突徽标：点它直达 360 的联系人页签；多选模式下不拦截点击，仍走勾选
      var _cfBadge=_cst.total
        ?'<span class="card-conflict-badge"'+(clientBulkMode?'':' onclick="event.stopPropagation();openClient360Conflicts(\''+c.id+'\')"')+' title="同号不同名 '+_cst.conflict+' 处 · 占位待补名 '+_cst.fill+' 处；点此直接进入联系人页处理">⚠️ '+_cst.total+'</span>'
        :(_cst.office?'<span class="card-office-badge" title="已标注 '+_cst.office+' 处疑似单位办公电话">📞 '+_cst.office+'</span>':'');
      html+='<div class="client-card'+(clientBulkMode?' bulk-mode':'')+(_sel?' selected':'')+'" onclick="'+(clientBulkMode?'clientToggleSel(\''+c.id+'\')':'openClient360(\''+c.id+'\')')+'">'+
        (clientBulkMode?'<div class="card-check'+(_sel?' on':'')+'">✓</div>':'')+
        (badges?'<div class="card-types">'+badges+'</div>':'')+
        '<div class="card-name">'+h(c.name)+(_provBadge?' '+_provBadge:'')+(_srcBadge?' '+_srcBadge:'')+(_cfBadge?' '+_cfBadge:'')+(gradeBadge?' '+gradeBadge:'')+'</div>'+
        (c.address?'<div class="card-addr">📍 '+h(c.address)+'</div>':'')+
        (contactHtml?'<div class="card-contact">'+contactHtml+'</div>':'');
      var osum=getClientOrderSummary(c.id);
      if(osum.count>0)html+='<div class="card-contact" style="justify-content:space-between"><span style="font-size:11px;color:var(--text3)">📦 '+osum.count+'个订单</span><span style="font-size:12px;color:var(--primary);font-weight:600">'+formatMoney(osum.total)+'</span></div>';
      html+='</div>';
    }
    grid.innerHTML=html;
  }
  renderPagerInto('client-pager',visible.length,_csize,clientPage,_cpages,'goClientPage');
  renderClientSelBar();
}

// === Contacts Form ===
function refCt(){
  refreshPeOwnerLinks(); // 联系人增删改后，项目里的甲方负责人关联条要跟着更新
  refreshPeBidderLinks(); // 中标人 / 中标人电话的「已关联」小条同理
  var c=document.getElementById('contacts-container');
  if(formContacts.length===0){c.innerHTML='<div class="empty" style="padding:20px">暂无联系人，点击「＋ 添加」</div>';return}
  var html='';
  // 联系人一多（十几个），全展开要滚半天。条目数 ≤2 时照旧全部展开（没必要多点一次），
  // 超过就默认收起成一行摘要，点哪条展开哪条。
  // 展开状态存在 formContacts[i]._open 上：refCt() 会整块重建 DOM，
  // 存 DOM 会随重建丢失（改个手机号、加个号码就全收起来了）。
  var defOpen=formContacts.length<=2;
  for(var i=0;i<formContacts.length;i++){
    var co=formContacts[i],phones=co.phones||[],landlines=co.landlines||[];
    var _aiCt=aiCtOf(co),_aiMark=_aiCt?aiMarkHtml(_aiCt):'';
    var _muMark=multiUnitMarkHtml(co);
    var _phMark=ctPlaceholderMarkHtml(co);
    var _cfMark=ctConfirmMarkHtml(co);
    var _ofMark=ctOfficeMarkHtml(co);
    // AI 采集来的行还没被人工核对过 → 给一个显眼的「确认无误」按钮。
    // 点一下就等于「这行是我录入的」：写 〔已人工确认〕 进 notes，此后所有自动流程都不碰它。
    var _cfBtn=(ctIsAiRow(co)&&!ctConfirmedOf(co))
      ?'<button type="button" class="ct-confirm-btn" onclick="event.stopPropagation();ctConfirm('+i+')" title="核对无误后点这里，这条将按手工录入的数据保护">✅ 确认无误</button>'
      :'';
    // 疑似单位办公电话：同客户下同号不同名的特殊情况。已标则给「取消」按钮，未标则给「标注」按钮。
    var _ofBtn=ctOfficeOf(co)
      ?'<button type="button" class="ct-office-btn is-on" onclick="event.stopPropagation();ctToggleOffice('+i+')" title="点击取消「单位办公电话」标记">📞 取消办公电话</button>'
      :'<button type="button" class="ct-office-btn" onclick="event.stopPropagation();ctToggleOffice('+i+')" title="同一号码对应多个姓名？标为单位办公电话，系统不再按错挂/冲突提示">📞 疑似单位办公电话</button>';
    // 真名提示：姓名只是「王老师 / 号码占位」而同号别处有真名 → 提示，不自动改
    // 已标注「单位办公电话」→ 同号多名是多人共用的正常特殊情况，豁免「同号另有」冲突提示；补真名提示保留。
    var _nhCands=ctFormNameCands(co);
    var _nhConflict=(ctNameKind(co)==='real'&&ctOfficeOf(co));
    var _nhMark=(_nhCands.length&&!_nhConflict)
      ?('<button type="button" class="ct-name-hint" onclick="event.stopPropagation();ctUseNameHint('+i+')" title="系统按同手机号查到的姓名线索，点一下填入（会先问你一次）；不会自动改">🔎 '+(ctNameKind(co)==='real'?'同号另有「':'疑似真名「')+h(_nhCands[0].name)+'」</button>')
      :'';
    var _muOn=ctMultiOn(co);
    var _open=(co._open===undefined)?defOpen:!!co._open;
    var _sp=ctSumParts(co);
    if(!phones.length)phones=[''];
    var ph='';
    for(var p=0;p<phones.length;p++)ph+='<div class="phone-row"><input type="tel" value="'+h(phones[p]||'')+'" oninput="upCtPh('+i+','+p+',this.value)" placeholder="手机号">'+(phones.length>1?'<button class="rm-phone" onclick="rmPh('+i+','+p+')">✕</button>':'')+'</div>';
    ph+='<button class="add-phone-btn" onclick="addPh('+i+')">＋ 添加手机</button>';
    var emails=co.emails||[];
    if(!emails.length)emails=[''];
    if(!landlines.length)landlines=[''];
    var ll='';
    var em='';
    for(var l=0;l<landlines.length;l++)ll+='<div class="phone-row"><input type="text" value="'+h(landlines[l]||'')+'" oninput="upCtLl('+i+','+l+',this.value)" placeholder="座机号">'+(landlines.length>1?'<button class="rm-phone" onclick="rmLl('+i+','+l+')">✕</button>':'')+'</div>';
    ll+='<button class="add-phone-btn" onclick="addLl('+i+')">＋ 添加座机</button>';
    for(var e=0;e<emails.length;e++)em+='<div class="phone-row"><input type="email" value="'+h(emails[e]||'')+'" oninput="upCtEm('+i+','+e+',this.value)" placeholder="邮箱">'+(emails.length>1?'<button class="rm-phone" onclick="rmEm('+i+','+e+')">✕</button>':'')+'</div>';
    em+='<button class="add-phone-btn" onclick="addEm('+i+')">＋ 添加邮箱</button>';
    html+='<div class="contact-item'+(_open?'':' collapsed')+'" data-idx="'+i+'">\
      <button class="del-btn" onclick="rmCt('+i+')">✕</button>'+
      '<button class="mv-btn" onclick="openMoveModal('+i+')">转移</button>'+
      '      <div class="ct-sum" onclick="ctToggle(this)" title="'+h((_sp.name||'')+' '+(_sp.meta?('· '+_sp.meta+' '):'')+(_sp.phone||''))+'">\
        <span class="ct-caret">'+(_open?'▾':'▸')+'</span>\
        <span class="ct-name">'+h(_sp.name)+'</span>'+_aiMark+_muMark+_phMark+_cfMark+_ofMark+_nhMark+'\
        <span class="ct-meta">'+h(_sp.meta)+'</span>\
        <span class="ct-ph">'+h(_sp.phone)+'</span>'+_cfBtn+_ofBtn+'\
      </div>\
      <div class="ct-body">\
      <div class="contact-header">🧑 联系人 #'+(i+1)+_aiMark+_muMark+_phMark+_cfMark+_ofMark+((_cfBtn||_ofBtn)?'<span class="ct-header-actions">'+_cfBtn+_ofBtn+'</span>':'')+'</div>\
      <div class="form-row">\
        <div class="form-group"><label>姓名</label><input value="'+h(co.name||'')+'" oninput="upCt('+i+',\'name\',this.value)" placeholder="联系人姓名"></div>\
        <div class="form-group"><label>部门</label><input value="'+h(co.dept||'')+'" oninput="upCt('+i+',\'dept\',this.value)" placeholder="所属部门"></div>\
      </div>\
      <div class="form-row">\
        <div class="form-group"><label>职务</label><input value="'+h(co.position||'')+'" oninput="upCt('+i+',\'position\',this.value)" placeholder="职位"></div>\
        <div class="form-group"><label>办公室房号</label><input value="'+h(co.room||'')+'" oninput="upCt('+i+',\'room\',this.value)" placeholder="办公室房号"></div>\
      </div>\
      <div class="form-row">\
        <div class="form-group"><label>录入时间</label><input type="date" value="'+h(co.entered_date||'')+'" oninput="upCt('+i+',\'entered_date\',this.value)"></div>\
        <div class="form-group"></div>\
      </div>\
      <div class="form-group"><label>手机</label>'+ph+'</div>\
      <div class="form-group"><label>座机</label>'+ll+'</div>\
      <div class="form-group ct-mu-box"><label class="ct-mu-label"><input type="checkbox" '+(_muOn?'checked ':'')+'onchange="toggleCtMulti('+i+',this.checked)"> 兼职多个单位<span class="ct-mu-tip">勾选后允许该号码与其他单位共用，保存时不再拦截同号；备注会记「🔗兼职多个单位」</span></label></div>\
      <div class="form-group"><label>邮箱</label>'+em+'</div>\
    </div>'+
    '</div>';
  }
  c.innerHTML=html;
  var pis=c.querySelectorAll('.phone-row input[type="tel"]');
  for(var j=0;j<pis.length;j++)pis[j].addEventListener('input',function(){this.value=this.value.replace(/\s+/g,'')});
  ctUpdateAllBtn();
}

// ── 联系人折叠 ──
// 摘要行始终显示（收起时是唯一可见的一行，展开时当标题用），
// 内容从 formContacts 实时算，所以编辑时改了姓名/部门，一收起就能看到最新的。
// ── 真名核对提示（2026-11-28 用户要求）──
// 表单里只查「库内同手机号的真名」，不联网（表单打开要快，线索池留给客户 360）。
// 索引按 allContacts 引用缓存，全库 4500+ 行不能每渲染一次就重扫一遍。
var _ctFormNmIdx=null,_ctFormNmIdxSrc=null;
function ctFormNameIdx(){
  if(_ctFormNmIdxSrc!==allContacts){_ctFormNmIdx=ctMobileNameIndex(allContacts);_ctFormNmIdxSrc=allContacts}
  return _ctFormNmIdx;
}
function ctFormNameCands(co){
  try{
    var l=ctVisibleNameCands(co,ctMergeNameCandidates(ctNameCandidatesFromIndex(co,ctFormNameIdx()),[]));
    return l.filter(function(t){return !ctNameHintMuted(co&&co.id,t.name)});
  }catch(e){return []}
}
/** 点 🔎 → 用排第一的候选（同姓匹配 / 有链接的排前面），必须先经过用户确认 */
var ctUseNameHint=async function(i){
  var co=formContacts[i];
  if(!co)return;
  var cands=ctFormNameCands(co);
  if(!cands.length){showToast('没有可用的姓名线索');return}
  var t=cands[0];
  var r=await ctAdoptNameSmart(co,t.name,t.url||'');
  if(!r.ok)return;
  refreshClientsAfterContactEdit();
  if(r.merged){
    // 占位行已被并入已有真名行：从内存表单里也摘掉，避免保存时又被写回去
    var fi=formContacts.indexOf(co);
    if(fi>=0)formContacts.splice(fi,1);
    refCt();
    showToast('已合并，只保留一条「'+r.name+'」');
    return;
  }
  if(!co._new){
    var g=allContacts.filter(function(x){return String(x.id)===String(co.id)})[0];
    if(g){g.name=co.name;g.notes=co.notes}
  }
  refCt();
  showToast(co._new?('已填入「'+r.name+'」，保存客户后生效'):('已改成「'+r.name+'」，留痕写在备注里'));
};
function ctSumParts(co){
  co=co||{};
  var name=String(co.name||'').trim();
  var meta=[String(co.dept||'').trim(),String(co.position||'').trim()].filter(function(x){return !!x}).join(' · ');
  var mob=(co.phones||[]).filter(function(x){return String(x||'').trim()});
  var tel=(co.landlines||[]).filter(function(x){return String(x||'').trim()});
  var ph=mob[0]||tel[0]||'';
  var extra=mob.length>0?(mob.length-1):(tel.length-1);
  var phText=ph?(String(ph)+(extra>0?' +'+extra:'')):'';
  // 姓名本身就是号码（2026-11-28 起的占位写法）→ 摘要里不再重复显示同一个号，省空间
  if(/^\d{7,}$/.test(name.replace(/[\s\-()（）]/g,''))&&String(ph)===name){
    phText=extra>0?('+'+extra):'';
  }
  return {
    name:name||'（未填姓名）',
    meta:meta,
    phone:phText
  };
}
function ctSetOpen(item,open,idx){
  if(!item)return;
  item.classList.toggle('collapsed',!open);
  var caret=item.querySelector('.ct-caret');
  if(caret)caret.textContent=open?'▾':'▸';
  if(idx==null||isNaN(idx))idx=parseInt(item.getAttribute('data-idx'),10);
  if(!isNaN(idx)&&formContacts[idx])formContacts[idx]._open=open;
  if(!open&&!isNaN(idx)&&formContacts[idx])ctSyncSum(item,idx);
  ctUpdateAllBtn();
}
function ctSyncSum(item,idx){
  if(!item||!formContacts[idx])return;
  var p=ctSumParts(formContacts[idx]);
  var n=item.querySelector('.ct-name'),m=item.querySelector('.ct-meta'),ph=item.querySelector('.ct-ph');
  if(n)n.textContent=p.name;
  if(m)m.textContent=p.meta;
  if(ph)ph.textContent=p.phone;
}
function ctToggle(el){
  var item=el&&el.closest?el.closest('.contact-item'):null;
  if(!item)return;
  ctSetOpen(item,item.classList.contains('collapsed'));
}
// 全部展开 / 全部收起：以 DOM 当前状态为准（_open 可能是 undefined 的"默认值"）
function ctExpandAll(open){
  for(var i=0;i<formContacts.length;i++)formContacts[i]._open=!!open;
  refCt();
}
function ctAllToggle(){
  var items=document.querySelectorAll('#contacts-container .contact-item');
  var anyClosed=false;
  for(var i=0;i<items.length;i++)if(items[i].classList.contains('collapsed')){anyClosed=true;break}
  ctExpandAll(anyClosed);
}
function ctUpdateAllBtn(){
  var btn=document.getElementById('ct-all-btn');
  if(!btn)return;
  var items=document.querySelectorAll('#contacts-container .contact-item');
  // 2 条及以下本来就不折叠，按钮纯属噪音
  if(items.length<3){btn.style.display='none';return}
  btn.style.display='';
  var anyClosed=false;
  for(var i=0;i<items.length;i++)if(items[i].classList.contains('collapsed')){anyClosed=true;break}
  btn.textContent=anyClosed?'⇕ 展开全部':'⇕ 收起全部';
}
// global helpers for onclick
var addContact=function(){formContacts.push({id:'t'+Date.now()+Math.random().toString(36).slice(2,6),name:'',dept:'',position:'',phones:[''],landlines:[''],emails:[''],room:'',entered_date:todayLocalStr(),multi_unit:0,_new:true,_open:true});refCt();scrollToLastContact()};
// 新增联系人后滚到该条并聚焦姓名，省去用户手动滑到列表最下方
function scrollToLastContact(){
  try{
    var items=document.querySelectorAll('#contacts-container .contact-item');
    var it=items[items.length-1];
    if(!it)return;
    it.scrollIntoView({block:'nearest',behavior:'smooth'});
    var f=it.querySelector('input');
    if(f)setTimeout(function(){try{f.focus({preventScroll:true})}catch(e){f.focus()}},60);
  }catch(e){}
}
var rmCt=function(i){formContacts.splice(i,1);refCt()};
/**
 * 人工审核一条 AI 采集来的联系人（2026-11-28 用户要求）。
 * 点一下 ≈ 「这行是我自己录的」：往 notes 里写 〔已人工确认·日期〕，
 * 采集脚本 / 去重 / 补名 / 清理脚本看到这个标记就一律跳过它。
 * 已经落库的行立即 PATCH（不等整张表单保存，避免用户改别的字段没保存就丢了确认）；
 * 本次新建还没落库的行只标在内存里，随保存一起写。
 */
var ctConfirm=async function(i){
  var co=formContacts[i];
  if(!co)return;
  if(ctConfirmedOf(co))return;
  var okToGo=await uiConfirm(
    '确认这条联系人信息无误？\n\n确认后按你自己手工录入的数据保护：后续 AI 采集不会再改它的姓名、号码和备注。',
    {okText:'确认无误',danger:false}
  );
  if(!okToGo)return;
  var nn=ctConfirmNote(co.notes);
  if(co._new){co.notes=nn;refCt();showToast('已标记确认，保存客户后生效');return}
  var w=await safeWriteContacts('update',{notes:nn},co.id);
  if(!w.hit){showToast('确认失败：'+(((w.error||{}).message)||'未命中该行'),'error');return}
  co.notes=nn;
  refCt();
  refreshClientsAfterContactEdit();
  showToast('已确认，这条不会再被自动采集修改');
};
/**
 * 标注 / 取消「疑似单位办公电话」（2026-11-29 用户要求）。
 * 同客户下一号多名是单位办公电话多人共用的正常特殊情况，不是错挂。
 * 落库走 〔已人工确认〕 同一条即时 PATCH 通道：已落库行立即写 notes，
 * 新建未落库行只标内存，随保存一起写。toggle：已标则取消，未标则标注。
 */
var ctToggleOffice=async function(i){
  var co=formContacts[i];
  if(!co)return;
  var on=!ctOfficeOf(co);
  var nn=on?ctOfficeNote(co.notes):ctClearOfficeNote(co.notes);
  if(nn===String(co.notes==null?'':co.notes))return;
  if(co._new){co.notes=nn;refCt();showToast(on?'已标注，保存客户后生效':'已取消办公电话标记');return}
  var w=await safeWriteContacts('update',{notes:nn},co.id);
  if(!w.hit){showToast('标注失败：'+(((w.error||{}).message)||'未命中该行'),'error');return}
  co.notes=nn;
  refCt();
  refreshClientsAfterContactEdit();
  showToast(on?'已标注「单位办公电话」，不再按错挂/冲突提示':'已取消办公电话标记');
};
// 联系人改名 → 项目里关联这个联系人的「甲方负责人」chip 立刻跟着变，
// 不用等保存/重开表单；保存时 rebindProjectOwnerIds 还会再以联系人姓名为准落库一次。
function peOwnerNameSync(co){
  if(!co||!co.id)return;
  var chips=document.querySelectorAll('#project-list .pe-owner-chip');
  for(var i=0;i<chips.length;i++){
    if(String(chips[i].getAttribute('data-cid')||'')===String(co.id))peOwnerChipRefresh(chips[i]);
  }
}
// 收起状态下联系人只显示一行摘要，改名时要同步这一行（否则收起后还是旧名）
function ctSyncSumName(i){
  var item=document.querySelector('#contacts-container .contact-item[data-idx="'+i+'"]');
  var co=formContacts[i];
  if(!item||!co)return;
  var sp=ctSumParts(co),el=item.querySelector('.ct-name');
  if(el)el.textContent=sp.name;
  var sum=item.querySelector('.ct-sum');
  if(sum)sum.setAttribute('title',((sp.name||'')+' '+(sp.meta?('· '+sp.meta+' '):'')+(sp.phone||'')).trim());
}
var upCt=function(i,f,v){
  if(i<0||i>=formContacts.length)return;
  formContacts[i][f]=v;
  if(f==='name'){peOwnerNameSync(formContacts[i]);ctSyncSumName(i)}
};
var upCtPh=function(i,p,v){if(formContacts[i]&&formContacts[i].phones)formContacts[i].phones[p]=(v||'').replace(/\s+/g,'')};
// 兼职多个单位：勾选后 saveClient 的号码查重会跳过这条联系人，并把标记同步进 notes。
// 状态挂在 formContacts 上（refCt 会整块重建 DOM，存 DOM 会丢）。
var toggleCtMulti=function(i,on){
  if(!formContacts[i])return;
  formContacts[i].multi_unit=on?1:0;
  refCt();
};
var addPh=function(i){if(!formContacts[i].phones)formContacts[i].phones=[];formContacts[i].phones.push('');refCt()};
var rmPh=function(i,p){formContacts[i].phones.splice(p,1);if(!formContacts[i].phones.length)formContacts[i].phones=[''];refCt()};
var addLl=function(i){if(!formContacts[i].landlines)formContacts[i].landlines=[];formContacts[i].landlines.push('');refCt()};
var rmLl=function(i,l){formContacts[i].landlines.splice(l,1);if(!formContacts[i].landlines.length)formContacts[i].landlines=[''];refCt()};
var upCtLl=function(i,l,v){if(formContacts[i]&&formContacts[i].landlines)formContacts[i].landlines[l]=(v||'').replace(/\s+/g,'')};
var addEm=function(i){if(!formContacts[i].emails)formContacts[i].emails=[];formContacts[i].emails.push('');refCt()};
var rmEm=function(i,e){formContacts[i].emails.splice(e,1);if(!formContacts[i].emails.length)formContacts[i].emails=[''];refCt()};
var upCtEm=function(i,e,v){if(formContacts[i]&&formContacts[i].emails)formContacts[i].emails[e]=(v||'').trim()};


function selectGrade(grade){
  var hf=document.getElementById('f-grade');if(hf)hf.value=grade;
  updateGradeSelect(grade);
}
function updateGradeSelect(grade){
  var opts=document.querySelectorAll('#grade-select .grade-option');
  for(var i=0;i<opts.length;i++)opts[i].classList.toggle('selected',opts[i].textContent.trim()===grade);
}

function renderClientTags(){
  var el=document.getElementById('tag-chips');
  if(!el)return;
  var html='';
  for(var i=0;i<clientTags.length;i++)html+='<span class="tag-chip">'+h(clientTags[i])+'<span class="tag-remove" onclick="removeTag('+i+')">×</span></span>';
  el.innerHTML=html;
}

function addTag(tag){
  if(!tag)return;
  if(clientTags.indexOf(tag)>=0){showToast('标签已存在');return}
  clientTags.push(tag);
  renderClientTags();
}

function removeTag(idx){clientTags.splice(idx,1);renderClientTags()}

function renderClientAttachments(){
  var el=document.getElementById('attach-list');
  if(!el)return;
  var html='';
  for(var i=0;i<clientAttachments.length;i++){
    var a=clientAttachments[i];
    html+='<div class="attach-item"><span class="attach-name">'+h(a.name||a.file_name||'文件'+(i+1))+'</span><button class="attach-remove" onclick="removeAttachment('+i+')">×</button></div>';
  }
  if(!html)html='<span style="font-size:11px;color:var(--text3)">暂无附件</span>';
  el.innerHTML=html;
}

async function handleAttachFile(input){
  var files=input.files;
  if(!files||!files.length)return;
  var bucket='client-attachments';
  for(var i=0;i<files.length;i++){
    var f=files[i];
    var safeName=f.name.replace(/[^a-zA-Z0-9._\u4e00-\u9fff-]/g,'_');
    var filePath=currentCompanyId+'/'+Date.now()+'_'+safeName;
    try{
      var {data,error}=await sb.storage.from(bucket).upload(filePath,f,{cacheControl:'3600',upsert:false});
      if(error){showToast('\u4e0a\u4f20\u5931\u8d25: '+error.message);continue}
      var {data:urlData}=sb.storage.from(bucket).getPublicUrl(filePath);
      clientAttachments.push({name:f.name,size:f.size,type:f.type,url:urlData.publicUrl,path:filePath});
    }catch(e){showToast('\u4e0a\u4f20\u5f02\u5e38: '+e.message)}
  }
  renderClientAttachments();
  input.value='';
}

async function removeAttachment(idx){
  var a=clientAttachments[idx];
  if(a&&a.path){try{await sb.storage.from('client-attachments').remove([a.path])}catch(e){}}
  clientAttachments.splice(idx,1);renderClientAttachments();
}

async function openForm(id){
  editId=id||null;
  var _cfData={};
  document.getElementById('form-title').textContent=id?'编辑客户':'添加客户';
  document.getElementById('btn-delete').classList.toggle('hidden',!id);
  document.getElementById('type-err').textContent='';
  document.getElementById('f-name').value='';
  document.getElementById('f-address').value='';formProjects=[];document.getElementById('pm-project-list').innerHTML='';
  var _pl=document.getElementById('project-list');if(_pl)_pl.innerHTML='';
  document.getElementById('f-notes').value='';
  formContacts=[];

  if(id){
    var c=allClients.find(function(x){return x.id===id});
    if(c){
      document.getElementById('f-name').value=c.name||'';
      // Load projects (multi-project format, fallback to legacy)
      var projs=[];
      try{projs=JSON.parse(c.projects||'[]');if(!Array.isArray(projs))projs=[];}catch(e){projs=[]}
      if(projs.length===0&&(c.project||c.bidding_date)){
        projs=[{project_name:c.project||'',bidding_date:c.bidding_date||'',bidder_name:'',bidder_phone:'',bidder_company:'',bid_amount:'',client_owner:''}];
      }
      formProjects=projs;
      for(var pi=0;pi<projs.length;pi++)addProjectEntry(projs[pi]);
      sortProjectEntriesByBiddingDate();
      // 渲染完再统一决定展开/收起：边渲边判会出现「前两个展开、后面收起」
      peApplyDefaultCollapse();
      document.getElementById('f-address').value=c.address||'';
      document.getElementById('f-notes').value=c.notes||'';
      setSelectedTypes(parseTypes(c.type));
      // Load new fields
      var fIndustry=document.getElementById('f-industry');if(fIndustry)fIndustry.value=c.industry||'';
      var fScale=document.getElementById('f-scale');if(fScale)fScale.value=c.scale||'';
      var fSource=document.getElementById('f-source');if(fSource)fSource.value=c.source||'';
      var fCredit=document.getElementById('f-credit-rating');if(fCredit)fCredit.value=c.credit_rating||'';
      var fGrade=document.getElementById('f-grade');if(fGrade)fGrade.value=c.grade||'';updateGradeSelect(c.grade||'');
      var fLifecycle=document.getElementById('f-lifecycle-stage');if(fLifecycle)fLifecycle.value=c.lifecycle_stage||'prospect';
      // 归属地区：优先库里存的值；没存过就把实时解析的结果回显出来，方便用户确认/修正
      syncProvinceField();
      var fProv=document.getElementById('f-province');
      if(fProv)fProv.value=provNorm(c.province)||provOfClient(c)||'';
      // Load tags
      try{clientTags=JSON.parse(c.tags||'[]');if(!Array.isArray(clientTags))clientTags=[]}catch(e){clientTags=[]}
      renderClientTags();
      // Load attachments
      try{clientAttachments=JSON.parse(c.attachments||'[]');if(!Array.isArray(clientAttachments))clientAttachments=[]}catch(e){clientAttachments=[]}
      renderClientAttachments();
      // Load company_directory_id FK
      if(c.company_directory_id){
        for(var dk3 in allCompaniesMap){if(allCompaniesMap[dk3].id===c.company_directory_id){fillCompanyInfo(allCompaniesMap[dk3]);break}}
      }
      // Load company_info
      var ciStr=c.company_info||'{}';
      try{var ci=JSON.parse(ciStr);displayCompanyInfo(ci);}
      catch(e){displayCompanyInfo({});}
      // 自定义字段值：jsonb 可能回传对象，也可能（历史数据）是字符串
      try{
        var _cd=c.custom_data;
        if(_cd&&typeof _cd==='string')_cfData=JSON.parse(_cd)||{};
        else if(_cd&&typeof _cd==='object')_cfData=_cd;
        else _cfData={};
      }catch(e){_cfData={};}
    }else{
      setSelectedTypes([]);
    }
    // 软删的联系人（合并重复时收掉的）不该再出现在编辑表单里，
    // 否则「看起来还在」而且一保存又被写回去
    var {data}=await sb.from('contacts').select('*').eq('client_id',id).is('deleted_at',null).order('created_at',{ascending:true});
    if(data&&data.length>0){
      for(var i=0;i<data.length;i++){
        var co=data[i],phones=[],landlines=[];
        try{phones=JSON.parse(co.phone||'[]');if(!Array.isArray(phones))phones=co.phone?[co.phone]:['']}
        catch(e){phones=co.phone?[co.phone]:['']}
        if(!phones.length)phones=[''];
        try{landlines=JSON.parse(co.landline||'[]');if(!Array.isArray(landlines))landlines=co.landline?[co.landline]:['']}
        catch(e){landlines=co.landline?[co.landline]:['']}
        if(!landlines.length)landlines=[''];
        var emails=[];
        try{emails=JSON.parse(co.email||'[]');if(!Array.isArray(emails))emails=co.email?[co.email]:['']}
        catch(e){emails=co.email?[co.email]:['']}
        if(!emails.length)emails=[''];
        // 兼职多个单位：回显时以 notes 里的标记为准（采集端自动打的标也认），
        // 之后用户在表单里的勾选/取消就以 multi_unit 为唯一状态
        co.multi_unit=multiUnitOf(co)?1:0;
        co.phones=phones;co.landlines=landlines;co.emails=emails;formContacts.push(co);
      }
    }
  }else{
    setSelectedTypes([]);
    displayCompanyInfo({});
    clientTags=[];clientAttachments=[];renderClientTags();renderClientAttachments();
    var fIndustry=document.getElementById('f-industry');if(fIndustry)fIndustry.value='';
    var fScale=document.getElementById('f-scale');if(fScale)fScale.value='';
    var fSource=document.getElementById('f-source');if(fSource)fSource.value='';
    var fCredit=document.getElementById('f-credit-rating');if(fCredit)fCredit.value='';
    var fGrade=document.getElementById('f-grade');if(fGrade)fGrade.value='';updateGradeSelect('');
    var fLifecycle=document.getElementById('f-lifecycle-stage');if(fLifecycle)fLifecycle.value='prospect';
    syncProvinceField();
    var fProv=document.getElementById('f-province');if(fProv)fProv.value='';   // 新建留空 = 按地址/名称自动识别
  }
  // 联系人重建成折叠前后的最终态：回显时一律按「总条数」重新判定（_open 只代表用户在
  // 本次表单里点过的意图，不该被上一次打开/其它链路残留下来）。
  for(var _ci=0;_ci<formContacts.length;_ci++)delete formContacts[_ci]._open;
  refCt();
  // 项目也再来一次，且这次是 force：只要回显时条数 >2 就一定收起。
  // （打开表单前条目已渲过一次并折好，这里只兜底「之后被追加/被意外展开」的情况）
  peApplyDefaultCollapse(true);
  vfClearAll(document.getElementById('form-modal'));
  loadConfigCenter().then(function(){
    renderClientCustomFields(_cfData);
    renderTagSuggestions();
  });
  // 内容区是独立滚动容器，滚动位置不会随关闭自动复位；重开时回到顶部，
  // 否则上一次看到「联系人」这一段，这次打开会直接停在半中间。
  var _sb=document.querySelector('#form-modal .sheet-body');
  if(_sb)_sb.scrollTop=0;
  document.getElementById('form-modal').classList.remove('hidden');
}
function closeForm(){document.getElementById('form-modal').classList.add('hidden');editId=null;formContacts=[];selTypes=[]}

// === Contact Move ===
function openMoveModal(idx){
  moveContactIdx=idx;moveContactObj=formContacts[idx];
  document.getElementById('move-modal').classList.remove('hidden');
  searchMoveTarget();
}
function closeMoveModal(){document.getElementById('move-modal').classList.add('hidden');moveContactIdx=-1;moveContactObj=null}
function searchMoveTarget(){
  var q=(document.getElementById('move-search').value||'').trim().toLowerCase();
  var excludeId=editId||c360ClientId;
  var list=excludeId?allClients.filter(function(c){return c.id!==excludeId}):allClients;
  if(q){list=list.filter(function(c){return(c.name||'').toLowerCase().indexOf(q)>=0});list=sortBySearchRank(list,q)}
  var container=document.getElementById('move-list'),html='';
  if(list.length===0)html='<div class="empty">无匹配客户</div>';
  else{
    for(var i=0;i<list.length;i++){
      html+='<div class="search-list-item" onclick="doMove(\''+list[i].id+'\',\''+h(list[i].name||'').replace(/'/g,"\\'")+'\')"><div class="name">'+h(list[i].name)+'</div><div class="cnt">'+(list[i].contact_count||0)+'个联系人</div></div>';
    }
  }
  container.innerHTML=html;
}
async function doMove(targetId,targetName){
  var co=moveContactObj;
  if(!co)return;
  if(!await uiConfirm('确认将联系人「'+(co.name||co.contact_name||'')+'」转移到「'+targetName+'」？')) return;
  if(!co._new&&co.id){
    // 联系人写入同样受行级策略约束：命中 0 行时 supabase-js 不报错，
    // 旧写法只判 error → 会照样提示「已转移到」，刷新后联系人却还在原客户下。
    var w=await safeWriteContacts('update',{client_id:targetId},co.id);
    if(w.hit===0){showToast('转移失败: '+((w.error&&w.error.message)||'未命中该联系人'),'error');return}
  }
  // Remove from current form if editing
  if(moveContactIdx>=0){formContacts.splice(moveContactIdx,1);refCt()}
  // Update contact counts
  await updateContactCount(targetId);
  if(editId) await updateContactCount(editId);
  showToast('已转移到「'+targetName+'」');
  closeMoveModal();
  loadClients();
  // Refresh 360 view if open
  if(c360ClientId&&moveContactIdx<0){setTimeout(function(){if(c360ClientId)openClient360(c360ClientId)},500)}
}
function openMoveFrom360(contactObj){moveContactIdx=-1;moveContactObj=contactObj;document.getElementById('move-modal').classList.remove('hidden');searchMoveTarget()}
function transferFrom360(id){var co=allContacts.find(function(x){return x.id===id});if(co)openMoveFrom360(co);else showToast('联系人未找到')}
async function updateContactCount(clientId){
  // 软删的（合并重复时收掉的）不算人，否则卡片上会显示「3 人」实际只有 2 位
  var {count,error}=await sb.from('contacts').select('*',{count:'exact',head:true}).eq('client_id',clientId).is('deleted_at',null);
  // 计数同步同样走统一写通道：直连被 RLS 过滤时至少还能落到代理通道，避免计数器长期偏旧
  if(!error) await safeWriteById('clients','update',{contact_count:count||0},clientId);
}

// === Save ===

var formProjects=[];
// toTop=true 时新条目插到列表最前（供「+ 添加项目」使用，插完即在视野内）；
// 回显已有项目时不传，保持顺序 append，避免编辑时顺序被反转。
function addProjectEntry(prefill,toTop){
  prefill=prefill||{};
  var list=document.getElementById('project-list');
  if(!list)return;
  var idx=list.children.length+1;
  // 老数据没有 recur 字段、但项目名像年度服务（等保/测评/维保…）→ 表单里先按勾上显示，
  // 否则用户看到「没勾」却照旧被提醒，会以为坏了
  var _rnOn=(prefill.recur===true)||(prefill.recur===undefined&&typeof RN_INFER_RE!=='undefined'&&RN_INFER_RE.test(String(prefill.project_name||'')));
  // 复购项目：同客户里「同名 + 更早还有一次」就认定是复购（老数据自动认，免得统计全是 0）；
  // 显式 is_renewal 优先（false 表示用户确认过「这不是复购」）
  var _rwInfo=(typeof projectRenewalOf==='function')?projectRenewalOf(prefill,formProjects):null;
  var _rwOn=(prefill.is_renewal===true)||(prefill.is_renewal===undefined&&!!(_rwInfo&&_rwInfo.is));
  var div=document.createElement('div');
  div.className='project-entry';
  div.innerHTML=
    // 摘要行：收起时只有这一行可见（项目名 / 日期 / 金额 / 🔁♻️ 标记），
    // 点整行展开。删除按钮要拦掉冒泡，否则点 × 会顺手把条目展开。
    '<div class="pe-header" onclick="peToggle(this)">'+
      '<span class="pe-caret">▸</span>'+
      '<span class="pe-num">项目 '+idx+'</span>'+
      '<span class="pe-sum-name"></span>'+
      '<span class="pe-sum-tags"></span>'+
      '<span class="pe-sum-meta"></span>'+
      '<button type="button" class="pe-remove" onclick="event.stopPropagation();removeProjectEntry(this)">×</button>'+
    '</div>'+
    // AI 导入来源：表单里没有可见编辑入口，但保存时必须原样带回，
    // 否则销售改一次项目备注就把 🤖 标记抹掉了（与 recur_next 同一手法）
    '<input type="hidden" class="pe-ai-source" value="'+h(prefill.ai_source||'')+'">'+
    '<div class="pe-body">'+
    '<div class="form-row">'+
      '<div class="form-group"><label>项目名称</label><input class="pe-project" placeholder="项目名称" value="'+h(prefill.project_name||'')+'" oninput="peRecurNameHint(this);peRenewalSync(this)"></div>'+
      '<div class="form-group"><label>招标日期</label><input type="date" class="pe-bidding-date" value="'+(prefill.bidding_date||'')+'" oninput="peRecurSync(this);peRenewalSync(this)" onchange="peRecurSync(this);peRenewalSync(this)"></div>'+
    '</div>'+
    '<div class="form-row">'+
      '<div class="form-group pe-top-budget"><label>项目预算</label><input type="number" min="0" step="0.01" class="pe-budget" placeholder="元，如 1200000" value="'+h(prefill.project_budget==null?'':prefill.project_budget)+'"></div>'+
      '<div class="form-group pe-top-money"><label>中标金额</label><input class="pe-bid-amount" placeholder="元，如 980000" value="'+h(prefill.bid_amount||'')+'"></div>'+
    '</div>'+
    // 中标情况按「标包」渲染：不分包时就是一个标包，界面与原来一致；
    // 分包时每个包各自有中标公司 / 中标人 / 本包金额
    '<div class="pe-awards"></div>'+
    '<div class="pe-award-add-wrap">'+
      '<button type="button" class="pe-award-add" onclick="peAwardAdd(this)">＋ 按标包分别录入（分包 / 各包不同公司中标）</button>'+
    '</div>'+
    '<div class="form-row">'+
      '<div class="form-group" style="grid-column:1/-1"><label>备注</label><input class="pe-notes" placeholder="项目备注" value="'+h(prefill.notes||'')+'"></div>'+
    '</div>'+
    // 复购项目：只标记「这一单是把老项目又做了一遍」，不决定明年提不提醒
    // （那是下面「周期性采购」的事）。两者可以同时勾，也可以只勾一个。
    '<div class="form-row">'+
      '<div class="form-group" style="grid-column:1/-1">'+
        '<label class="pe-recur-row">'+
          '<input type="checkbox" class="pe-renewal" onchange="peRenewalToggle(this)"'+(_rwOn?' checked':'')+'>'+
          '<span class="pe-recur-name">♻️ 复购项目</span>'+
          '<span class="pe-renewal-hint">客户之前做过同类项目才勾，统计复购率用</span>'+
        '</label>'+
        // 预估金额：这一轮大概能做多少。留空就沿用上次中标额，
        // 填了就以填的为准（每年价格会波动，商机金额不该被历史锁死）
        '<div class="pe-renewal-est-wrap'+(_rwOn?'':' hidden')+'">'+
          '<span class="pe-recur-lbl">本轮预估</span>'+
          '<input type="number" min="0" step="0.01" class="pe-renewal-est" placeholder="元，留空＝沿用上次中标额" value="'+(prefill.renew_estimate==null?'':h(prefill.renew_estimate))+'" oninput="peRenewalEstInput(this)">'+
          '<span class="pe-renewal-est-hint"></span>'+
        '</div>'+
      '</div>'+
    '</div>'+
    // 周期性采购：等保测评 / 维保 / 年费这类每年都要做的服务，勾上就在明年到点提醒
    '<div class="form-row">'+
      '<div class="form-group" style="grid-column:1/-1">'+
        '<label class="pe-recur-row">'+
          '<input type="checkbox" class="pe-recur" onchange="peRecurToggle(this)"'+(_rnOn?' checked':'')+'>'+
          '<span class="pe-recur-name">🔁 周期性采购</span>'+
          '<span class="pe-recur-hint">等保测评、维保、年费这类每年都要做的，到期自动提醒</span>'+
        '</label>'+
        '<input type="hidden" class="pe-recur-next" value="'+h(prefill.recur_next||'')+'">'+
        '<input type="hidden" class="pe-recur-snooze" value="'+h(prefill.recur_snooze||'')+'">'+
        '<input type="hidden" class="pe-recur-off" value="'+(prefill.recur_off?'1':'')+'">'+
        '<div class="pe-recur-cfg'+(_rnOn?'':' hidden')+'">'+
          '<span class="pe-recur-lbl">周期</span>'+
          '<select class="pe-recur-months" onchange="peRecurSync(this)">'+
            '<option value="12"'+((!prefill.recur_months||parseInt(prefill.recur_months,10)===12)?' selected':'')+'>每年（12 个月）</option>'+
            '<option value="6"'+(parseInt(prefill.recur_months,10)===6?' selected':'')+'>每半年（6 个月）</option>'+
            '<option value="3"'+(parseInt(prefill.recur_months,10)===3?' selected':'')+'>每季度（3 个月）</option>'+
            '<option value="24"'+(parseInt(prefill.recur_months,10)===24?' selected':'')+'>每 2 年（24 个月）</option>'+
            '<option value="36"'+(parseInt(prefill.recur_months,10)===36?' selected':'')+'>每 3 年（36 个月）</option>'+
          '</select>'+
          '<span class="pe-recur-next-preview"></span>'+
          '<button type="button" class="pe-recur-resume'+(prefill.recur_off?'':' hidden')+'" onclick="peRecurResume(this)">已停止提醒，点此恢复</button>'+
        '</div>'+
      '</div>'+
    '</div>'+
    '<div class="form-row">'+
      '<div class="form-group pe-owner-group">'+
        '<label>甲方负责人 <span class="pe-owner-tip">可从下方联系人选择，支持多个</span></label>'+
        '<div class="pe-owner-wrap">'+
          '<input class="pe-client-owner" placeholder="搜索联系人姓名后回车添加，或直接输入姓名" autocomplete="off" onfocus="peOwnerOpen(this)" oninput="peOwnerInput(this)" onkeydown="peOwnerKey(event,this)" onblur="peOwnerBlur(this)">'+
          '<div class="name-suggestions pe-owner-dd hidden"></div>'+
        '</div>'+
        '<div class="pe-owner-chips"></div>'+
      '</div>'+
    '</div>'+
    '</div>';
  if(toTop&&list.firstChild)list.insertBefore(div,list.firstChild);else list.appendChild(div);
  renumberProjects();
  // 中标情况：按标包渲染（不分包＝就是原来的单包），每包内部再初始化中标公司与中标人
  peAwardInit(div,prefill);
  // 甲方负责人：一个项目可以挂多个负责人，各用一个 chip 表示（chip 是唯一数据源）
  peOwnerInit(div,projectOwnersOf(prefill));
  // 回显时联系人可能还没加载完（openForm 先渲染项目、后等接口回填联系人）→ pending=true，
  // 找不到人也不动 cid（否则打开一次编辑就把关联打断一次），等 refCt() 收尾时再判；
  // 已加载的场景这里就能显示联系人的最新姓名。
  peOwnerChipsRefresh(div.querySelector('.pe-owner-group'),true);
  // 周期性采购：回显时若勾着，先把周期/下次时间渲染出来
  if(_rnOn){
    // 只有「明确勾过」的才标记 touched；按项目名推定的保持可一键取消
    if(prefill.recur===true)div.setAttribute('data-recur-touched','1');
    peRecurRender(div);
  }
  // 复购：用户明确标过「不是复购」的不再自动勾回来；其余按同名旧项目自动认定
  if(prefill.is_renewal===false)div.setAttribute('data-renewal-touched','1');
  if(typeof peRenewalSync==='function')peRenewalSync(div);else peRenewalRender(div);
  // 摘要行任何时候都显示，先按当前内容填一遍。
  // 回显的条目不在这里决定展开/收起（data-open 留空），交给 openForm 末尾的
  // peApplyDefaultCollapse() 按总条数统一处理，避免「先来的展开、后来的收起」。
  peSyncSum(div);
  if(toTop){
    peSetOpen(div,true);
    try{div.scrollIntoView({block:'nearest',behavior:'smooth'})}catch(e){}
    var _pf=div.querySelector('.pe-project');
    if(_pf)setTimeout(function(){try{_pf.focus({preventScroll:true})}catch(e){_pf.focus()}},60);
  }
}
function removeProjectEntry(btn){
  var entry=btn.closest(".project-entry");
  if(entry)entry.remove();
  renumberProjects();
  peUpdateAllBtn();
}

// ── 项目折叠 ──
// 摘要读的是表单当前值（不是 prefill），所以录入过程中「招标日期 / 金额」一改，
// 收起后立刻能看到最新的那一行。
function peNumOf(v){
  var n=parseFloat(String(v==null?'':v).replace(/[^0-9.\-]/g,''));
  return isFinite(n)?n:0;
}
function peSumAmount(entry){
  if(!entry)return 0;
  // 分包时顶层「中标金额」是各包合计（peAwardRefresh 会写回），先认它；
  // 顶层空着但包里有数（表单一打开就分包、还没触发过汇总）再把各包加起来
  var top=peNumOf((entry.querySelector('.pe-bid-amount')||{}).value);
  if(top>0)return top;
  var tot=0,packs=entry.querySelectorAll('.pe-pack-amount');
  for(var i=0;i<packs.length;i++){
    var v=peNumOf(packs[i].value);
    if(v>0)tot+=v;
  }
  return tot;
}
function peSumMoney(n){
  if(!(n>0))return '';
  return (typeof rnMoney==='function')?rnMoney(n):String(Math.round(n));
}
function peSyncSum(entry){
  if(!entry)return;
  var nm=String((entry.querySelector('.pe-project')||{}).value||'').trim();
  var dt=String((entry.querySelector('.pe-bidding-date')||{}).value||'').trim();
  var amt=peSumAmount(entry);
  var tags='';
  var rc=entry.querySelector('.pe-recur');if(rc&&rc.checked)tags+='🔁';
  var rw=entry.querySelector('.pe-renewal');if(rw&&rw.checked)tags+='♻️';
  var aiV=String((entry.querySelector('.pe-ai-source')||{}).value||'').trim();
  if(aiV)tags+='🤖AI';
  var meta=[];
  if(dt)meta.push(dt);
  if(amt>0)meta.push('¥'+peSumMoney(amt));
  var nEl=entry.querySelector('.pe-sum-name');
  if(nEl){nEl.textContent=nm||'（未填项目名）';nEl.title=nm;}
  var tEl=entry.querySelector('.pe-sum-tags');if(tEl)tEl.textContent=tags;
  var mEl=entry.querySelector('.pe-sum-meta');if(mEl)mEl.textContent=meta.join(' · ');
}
function peSetOpen(entry,open){
  if(!entry)return;
  entry.classList.toggle('collapsed',!open);
  entry.setAttribute('data-open',open?'1':'0');
  var caret=entry.querySelector('.pe-caret');
  if(caret)caret.textContent=open?'▾':'▸';
  if(!open)peSyncSum(entry);   // 收起这一刻按最新内容刷新摘要
  peUpdateAllBtn();
}
function peToggle(el){
  var entry=el&&el.closest?el.closest('.project-entry'):null;
  if(!entry)return;
  peSetOpen(entry,entry.classList.contains('collapsed'));
}
// 回显时按总条数决定：≤2 条不折（没必要多点一次），多了就全部收起
// force=true 表示「这是回显场景，按总数说了算」：忽略 data-open，
// 避免某条被前面某次渲染写死成展开、之后就一直不折。
function peApplyDefaultCollapse(force){
  var entries=document.querySelectorAll('#project-list .project-entry');
  var open=entries.length<=2;
  for(var i=0;i<entries.length;i++){
    // 用户已经手动点过、或刚新增的条目（data-open 已写死）保持原样（force 时除外）
    if(!force&&entries[i].getAttribute('data-open')!==null)continue;
    peSetOpen(entries[i],open);
  }
  peUpdateAllBtn();
}
function peExpandAll(open){
  var entries=document.querySelectorAll('#project-list .project-entry');
  for(var i=0;i<entries.length;i++)peSetOpen(entries[i],!!open);
  peUpdateAllBtn();
}
function peAllToggle(){
  var entries=document.querySelectorAll('#project-list .project-entry');
  var anyClosed=false;
  for(var i=0;i<entries.length;i++)if(entries[i].classList.contains('collapsed')){anyClosed=true;break}
  peExpandAll(anyClosed);
}
function peUpdateAllBtn(){
  var btn=document.getElementById('pe-all-btn');
  if(!btn)return;
  var entries=document.querySelectorAll('#project-list .project-entry');
  if(entries.length<3){btn.style.display='none';return}
  btn.style.display='';
  var anyClosed=false;
  for(var i=0;i<entries.length;i++)if(entries[i].classList.contains('collapsed')){anyClosed=true;break}
  btn.textContent=anyClosed?'⇕ 展开全部':'⇕ 收起全部';
}
function renumberProjects(){
  var entries=document.querySelectorAll('#project-list .project-entry');
  for(var i=0;i<entries.length;i++)entries[i].querySelector('.pe-num').textContent='项目 '+(i+1);
}

// === 标包：一个项目可能分几个包，各包的中标公司 / 中标人 / 金额各自独立 ===
// 只有「真分包」（多于一个包，或填了包名）才写 project.packages；否则沿用原来的顶层字段，
// 老数据、老表单、老断言完全不受影响。分包时把各包汇总一份写回顶层
// （bidder_company / bidder_name / bidder_phone / bid_amount），列表卡片、客户搜索、
// 客户 360、导出等旧链路不用改也能读。
function projectPackagesOf(p){
  p=p||{};
  var out=[];
  if(Array.isArray(p.packages)&&p.packages.length){
    for(var i=0;i<p.packages.length;i++){
      var it=p.packages[i]||{};
      out.push({
        name:String(it.name==null?'':it.name).trim(),
        bid_amount:String(it.bid_amount==null?'':it.bid_amount).trim(),
        project_budget:String(it.project_budget==null?'':it.project_budget).trim(),
        bidders:projectBidderRefsOf(it),
        persons:projectBidderPersonsOf(it)
      });
    }
    if(out.length)return out;
  }
  return [{
    name:'',
    bid_amount:String(p.bid_amount==null?'':p.bid_amount).trim(),
    project_budget:String(p.project_budget==null?'':p.project_budget).trim(),
    bidders:projectBidderRefsOf(p),
    persons:projectBidderPersonsOf(p)
  }];
}
// 是不是真分包（有 packages 且不止一个包，或带包名）
function projectHasPackages(p){
  p=p||{};
  if(!Array.isArray(p.packages)||!p.packages.length)return false;
  if(p.packages.length>1)return true;
  return !!String((p.packages[0]||{}).name||'').trim();
}
function peAwardBlocks(entry){
  return entry?entry.querySelectorAll('.pe-award-block'):[];
}
function peAwardBlockHtml(pk){
  pk=pk||{};
  return '<div class="pe-award-head">'+
      '<span class="pe-award-num">标包 1</span>'+
      '<input class="pe-pack-name" placeholder="包名/包号，如 一包、A包、标段一" value="'+h(pk.name||'')+'" autocomplete="off" oninput="peAwardRefresh(this.closest(\'.project-entry\'))">'+
      '<button type="button" class="pe-award-del" aria-label="移除这个标包" onclick="peAwardRemove(this)">×</button>'+
    '</div>'+
    '<div class="form-row pe-award-money-row">'+
      '<div class="form-group"><label>本包预算</label><input class="pe-pack-budget" placeholder="元，如 600000" value="'+h(pk.project_budget||'')+'" oninput="peAwardMoneySync(this)"></div>'+
      '<div class="form-group"><label>本包中标金额</label><input class="pe-pack-amount" placeholder="元，如 500000" value="'+h(pk.bid_amount||'')+'" oninput="peAwardMoneySync(this)"></div>'+
    '</div>'+
    '<div class="form-row">'+
      '<div class="form-group pe-people-group" style="grid-column:1/-1">'+
        '<label>中标人 <span class="pe-owner-tip">可手填，也可选客户列表里的联系人；联合体每家可各填一位</span></label>'+
        '<div class="pe-people"></div>'+
        '<button type="button" class="pe-person-add" onclick="pePersonAdd(this)">＋ 添加中标人</button>'+
      '</div>'+
    '</div>'+
    '<div class="form-row">'+
      '<div class="form-group pe-bidders-group">'+
        '<label>中标公司 <span class="pe-owner-tip">可多家；可手填，也可从客户列表里选</span></label>'+
        '<div class="pe-bidders-wrap">'+
          '<input class="pe-bidder-company" placeholder="输入公司名后回车，或点开从客户列表选择" autocomplete="off" onfocus="peBidCoOpen(this)" oninput="peBidCoInput(this)" onkeydown="peBidderKey(event,this)" onblur="peBidderBlur(this)">'+
          '<div class="name-suggestions pe-bidco-dd hidden"></div>'+
        '</div>'+
        '<div class="pe-bidder-chips"></div>'+
      '</div>'+
    '</div>';
}
function peAwardInit(entry,prefill){
  var wrap=entry?entry.querySelector('.pe-awards'):null;
  if(!wrap)return;
  var packs=projectPackagesOf(prefill||{});
  wrap.innerHTML='';
  for(var i=0;i<packs.length;i++){
    var block=document.createElement('div');
    block.className='pe-award-block';
    block.innerHTML=peAwardBlockHtml(packs[i]);
    wrap.appendChild(block);
    pePeopleInit(block,packs[i]);
    peBidderInit(block,packs[i].bidders);
  }
  // 单包时金额 / 预算放在项目层（与原来完全一致），把包里的值回填过去
  var top=entry.querySelector('.pe-bid-amount');
  if(packs.length===1&&top&&!String(top.value||'').trim())top.value=packs[0].bid_amount||'';
  var topBud=entry.querySelector('.pe-budget');
  if(packs.length===1&&topBud&&!String(topBud.value||'').trim())topBud.value=packs[0].project_budget||'';
  peAwardRefresh(entry);
}
// 刷新编号 / 单包状态 / 项目层金额的「合计」样式
function peAwardRefresh(entry){
  if(!entry)return;
  var blocks=peAwardBlocks(entry);
  var multi=blocks.length>1,anyNamed=false;
  for(var i=0;i<blocks.length;i++){
    var b=blocks[i];
    var nmInp=b.querySelector('.pe-pack-name');
    var named=!!String(nmInp?nmInp.value:'').trim();
    if(named)anyNamed=true;
    // data-single=1 时隐藏包名行、包内金额行，等同「没有分包」
    b.setAttribute('data-single',(multi||named)?'0':'1');
    var num=b.querySelector('.pe-award-num');
    if(num)num.textContent='标包 '+(i+1);
  }
  var locked=multi||anyNamed;
  var topGroup=entry.querySelector('.pe-top-money');
  if(topGroup){
    var lab=topGroup.querySelector('label');
    if(lab){
      if(locked)lab.innerHTML='中标金额合计 <span class="pe-owner-tip">各标包自动相加</span>';
      else lab.textContent='中标金额';
    }
  }
  var topInp=entry.querySelector('.pe-bid-amount');
  if(topInp){
    if(locked){topInp.readOnly=true;topInp.classList.add('pe-readonly')}
    else{topInp.readOnly=false;topInp.classList.remove('pe-readonly')}
  }
  // 项目预算同理：分包后变成只读合计，各包的预算在包内填
  var budGroup=entry.querySelector('.pe-top-budget');
  if(budGroup){
    var bLab=budGroup.querySelector('label');
    if(bLab){
      if(locked)bLab.innerHTML='项目预算合计 <span class="pe-owner-tip">各标包自动相加</span>';
      else bLab.textContent='项目预算';
    }
  }
  var budInp=entry.querySelector('.pe-budget');
  if(budInp){
    if(locked){budInp.readOnly=true;budInp.classList.add('pe-readonly')}
    else{budInp.readOnly=false;budInp.classList.remove('pe-readonly')}
  }
  peAwardSum(entry);
  peAwardBudgetSum(entry);
}
// 项目层「中标金额合计」：多包相加；单包但保留了包名时与包内金额保持一致
function peAwardSum(entry){
  if(!entry)return '';
  var blocks=peAwardBlocks(entry);
  var top=entry.querySelector('.pe-bid-amount');
  if(!top)return '';
  if(blocks.length===1){
    var nmInp=blocks[0].querySelector('.pe-pack-name');
    if(!String(nmInp?nmInp.value:'').trim())return '';   // 没包名：用户在项目层直接填，不干涉
    var one=String((blocks[0].querySelector('.pe-pack-amount')||{}).value||'').trim();
    if(one)top.value=one;
    return top.value;
  }
  var sum=0,any=false;
  for(var i=0;i<blocks.length;i++){
    var raw=String((blocks[i].querySelector('.pe-pack-amount')||{}).value||'').replace(/[^\d.\-]/g,'');
    var v=parseFloat(raw);
    if(!isNaN(v)){sum+=v;any=true}
  }
  top.value=any?String(Math.round(sum*100)/100):'';
  return top.value;
}
// 项目层「项目预算合计」：多包相加；单包但保留了包名时与包内预算保持一致。
// 各包都没填预算时**不动**项目层那格：老的分包项目只有项目级预算，
// 一旦这里被清成空，用户只是改个备注也会把预算弄丢。
function peAwardBudgetSum(entry){
  if(!entry)return '';
  var blocks=peAwardBlocks(entry);
  var top=entry.querySelector('.pe-budget');
  if(!top)return '';
  if(blocks.length===1){
    var nmInp=blocks[0].querySelector('.pe-pack-name');
    if(!String(nmInp?nmInp.value:'').trim())return '';   // 没包名：用户在项目层直接填，不干涉
    var one=String((blocks[0].querySelector('.pe-pack-budget')||{}).value||'').trim();
    if(one)top.value=one;
    return top.value;
  }
  var sum=0,any=false;
  for(var i=0;i<blocks.length;i++){
    var raw=String((blocks[i].querySelector('.pe-pack-budget')||{}).value||'').replace(/[^\d.\-]/g,'');
    var v=parseFloat(raw);
    if(!isNaN(v)){sum+=v;any=true}
  }
  if(!any)return String(top.value||'');
  top.value=String(Math.round(sum*100)/100);
  return top.value;
}
function peAwardMoneySync(inp){
  var entry=inp&&inp.closest?inp.closest('.project-entry'):null;
  if(!entry)return;
  peAwardSum(entry);
  peAwardBudgetSum(entry);
}
function peAwardAdd(btn){
  if(!btn)return;
  var entry=btn.closest('.project-entry');
  if(!entry)return;
  var wrap=entry.querySelector('.pe-awards');
  if(!wrap)return;
  var block=document.createElement('div');
  block.className='pe-award-block';
  block.innerHTML=peAwardBlockHtml({});
  wrap.appendChild(block);
  pePeopleInit(block,{});
  peBidderInit(block,[]);
  peAwardRefresh(entry);
  var nm=block.querySelector('.pe-pack-name');
  if(nm){try{nm.focus({preventScroll:true})}catch(e){nm.focus()}}
}
function peAwardRemove(btn){
  var block=btn&&btn.closest?btn.closest('.pe-award-block'):null;
  if(!block)return;
  var entry=block.closest('.project-entry');
  var all=peAwardBlocks(entry);
  if(all.length>1){
    block.remove();
  }else{
    // 只剩一个包：只清空包名（等于取消分包），内容留着让用户自己改
    var nm=block.querySelector('.pe-pack-name');
    if(nm)nm.value='';
  }
  peAwardRefresh(entry);
}

// === 中标公司：支持联合中标（一个项目多家公司），并可关联客户列表 ===
// 存两套：bidder_companies 数组是准数据，bidder_company 仍写「A公司、B公司」单串，
// 因为列表卡片气泡、客户搜索、360 详情、导出等旧链路都按单串读，不能破。
// 关联信息另存 bidder_company_ids（与 bidder_companies 等长的平行数组，未关联处为空串），
// 这样 bidder_companies 仍是纯字符串数组，旧断言与旧读取零改动。
function projectBidderRefsOf(p){
  p=p||{};
  var out=[],seen={};
  function push(nm,cid){
    nm=String(nm==null?'':nm).replace(/\s+/g,' ').trim();
    if(!nm)return;
    var k=nm.toLowerCase();
    if(seen[k])return;
    seen[k]=1;
    cid=String(cid==null?'':cid).trim();
    out.push(cid?{name:nm,cid:cid}:{name:nm});
  }
  var ids=Array.isArray(p.bidder_company_ids)?p.bidder_company_ids:[];
  if(Array.isArray(p.bidder_companies)&&p.bidder_companies.length){
    for(var i=0;i<p.bidder_companies.length;i++){
      var it=p.bidder_companies[i];
      if(it&&typeof it==='object')push(it.name||it.company||'',it.cid||it.client_id||'');
      else push(it,ids[i]||'');
    }
  }else if(String(p.bidder_company||'').trim()){
    // 旧数据是单串，但有的本来就是「A公司、B公司」挤在一格里，顺手拆开
    var parts=String(p.bidder_company).split(/[、,，;；\/|\n]+/);
    for(var j=0;j<parts.length;j++)push(parts[j],'');
  }
  return out;
}
// 只取公司名（卡片气泡 / 搜索 / 360 只关心名字）
function projectBiddersOf(p){
  return projectBidderRefsOf(p).map(function(o){return o.name});
}
function peBidderGroupOf(inp){
  return (inp&&inp.closest)?inp.closest('.pe-bidders-group'):null;
}
function peBidderChips(group){
  return group?group.querySelectorAll('.pe-bidder-chip'):[];
}
function peBidderHas(group,nm,cid){
  var cs=peBidderChips(group),k=String(nm||'').toLowerCase();
  for(var i=0;i<cs.length;i++){
    if(String(cs[i].getAttribute('data-name')||'').toLowerCase()===k)return cs[i];
    // 同一家客户（哪怕 chip 上写的是简称）也算已添加，避免重复加两家
    if(cid&&String(cs[i].getAttribute('data-cid')||'')===String(cid))return cs[i];
  }
  return null;
}
function peBidderAddChip(inp,nm,cid){
  var group=peBidderGroupOf(inp);
  if(!group)return null;
  var box=group.querySelector('.pe-bidder-chips');
  if(!box)return null;
  nm=String(nm==null?'':nm).replace(/\s+/g,' ').trim();
  if(!nm)return null;
  cid=String(cid==null?'':cid).trim();
  if(peBidderHas(group,nm,cid))return null;
  var chip=document.createElement('span');
  // linked = 这行是客户列表里的公司（蓝色）；否则是自定义名称（灰色虚线）
  chip.className='pe-bidder-chip'+(cid?' linked':'');
  chip.setAttribute('data-name',nm);
  if(cid)chip.setAttribute('data-cid',cid);
  chip.setAttribute('title',nm+(cid?'（已关联客户）':'（自定义名称，未关联客户）'));
  chip.innerHTML='<span class="pe-bidder-chip-name"></span>'+
    '<button type="button" class="pe-bidder-chip-x" aria-label="移除该公司" onclick="peBidderRemoveChip(this)">×</button>';
  // 公司名可能含引号/尖括号，用 textContent 塞，别拼进 innerHTML
  chip.querySelector('.pe-bidder-chip-name').textContent=nm;
  box.appendChild(chip);
  return chip;
}
function peBidderRemoveChip(btn){
  var chip=btn&&btn.closest?btn.closest('.pe-bidder-chip'):null;
  if(chip)chip.remove();
}
// 手输的公司名若正好等于（或唯一包含）客户列表里的某家，自动挂上客户 id ——
// 用户手打「中建八局」也能变成关联，不用非得从下拉里点
function bidFindClientByName(nm){
  var n=bidNormName(nm);
  if(!n)return null;
  var clients=allClients||[],hit=null,hitN=0;
  for(var i=0;i<clients.length;i++){
    var cn=bidNormName(clients[i].name);
    if(!cn)continue;
    if(cn===n)return clients[i];
    if(cn.indexOf(n)>=0||n.indexOf(cn)>=0){hitN++;hit=clients[i]}
  }
  return hitN===1?hit:null;
}
function bidFindClientIdByName(nm){
  var c=bidFindClientByName(nm);
  return c?String(c.id||''):'';
}
// 把输入框里的内容提交成 chip：一次粘贴「A公司、B公司」也能拆成两条。
// 能对上客户列表的那家，名字统一成客户列表里的规范名（同一家公司不留两种写法）
function peBidderCommit(inp){
  if(!inp)return 0;
  var raw=String(inp.value==null?'':inp.value).trim();
  if(!raw)return 0;
  var parts=raw.split(/[、,，;；\/|\n]+/),n=0;
  for(var i=0;i<parts.length;i++){
    var nm=parts[i],c=bidFindClientByName(nm);
    if(peBidderAddChip(inp,c?String(c.name||nm):nm,c?String(c.id||''):''))n++;
  }
  inp.value='';
  return n;
}
function peBidderKey(e,inp){
  if(!e||!inp)return;
  var group=peBidderGroupOf(inp);
  var dd=group?group.querySelector('.pe-bidco-dd'):null;
  var open=!!(dd&&!dd.classList.contains('hidden'));
  if(e.key==='Escape'){if(dd)dd.classList.add('hidden');return}
  // 下拉里上下移动高亮：命中后回车就等于点选（选客户列表里的公司）
  if(open&&(e.key==='ArrowDown'||e.key==='ArrowUp')){
    var items=dd.querySelectorAll('.name-suggestion'),act=-1;
    if(!items.length)return;
    e.preventDefault();
    for(var i=0;i<items.length;i++){if(items[i].classList.contains('active')){act=i;break}}
    var next=e.key==='ArrowDown'?(act<0?0:Math.min(act+1,items.length-1)):(act<0?items.length-1:Math.max(act-1,0));
    for(var j=0;j<items.length;j++)items[j].classList.remove('active');
    items[next].classList.add('active');
    try{items[next].scrollIntoView({block:'nearest'})}catch(err){}
    return;
  }
  if(e.key==='Enter'){
    if(e.preventDefault)e.preventDefault();
    if(open){
      var hit=dd.querySelector('.name-suggestion.active');
      if(hit&&!hit.classList.contains('disabled')){peBidCoPick(null,hit);return}
    }
    peBidderCommit(inp);
    peBidCoRender(inp,true);
    return;
  }
  // 输入框空着时按退格删掉最后一家，省得去点那个小 ×
  if(e.key==='Backspace'&&!String(inp.value||'')){
    if(!group)return;
    var cs=peBidderChips(group);
    if(cs.length)cs[cs.length-1].remove();
    if(open)peBidCoRender(inp,true);
  }
}
// 失焦即提交：用户只输入不回车就点保存时，内容不能丢
function peBidderBlur(inp){
  peBidderCommit(inp);
  setTimeout(function(){peBidCoClose(inp)},130);
}
function peBidderInit(entry,refs){
  var group=(entry&&entry.querySelector)?entry.querySelector('.pe-bidders-group'):null;
  if(!group)return;
  var inp=group.querySelector('.pe-bidder-company');
  for(var i=0;i<(refs||[]).length;i++){
    var it=refs[i];
    if(it&&typeof it==='object')peBidderAddChip(inp,it.name,it.cid);
    else peBidderAddChip(inp,it,'');
  }
}

// --- 中标公司下拉：候选来自客户列表 ---
function peBidCoCandidates(inp,kwOverride){
  var kw=kwOverride==null?String(inp.value||'').trim().toLowerCase():String(kwOverride);
  var clients=allClients||[],out=[];
  for(var i=0;i<clients.length;i++){
    var c=clients[i],nm=String(c.name||'').trim();
    if(!nm)continue;
    if(kw){
      var hay=(nm+' '+String(c.address||'')+' '+String(c.industry||'')+' '+parseTypes(c.type).join(' ')).toLowerCase();
      if(hay.indexOf(kw)<0)continue;
    }
    out.push(c);
  }
  // 名称完全匹配的放最前（选中标公司时同样容易点到「XX分局」）
  return sortBySearchRank(out,kw);
}
// all=true 时不按输入框内容过滤（点开就先看全部）
function peBidCoRender(inp,all){
  var group=peBidderGroupOf(inp);
  if(!group)return;
  var dd=group.querySelector('.pe-bidco-dd');
  if(!dd)return;
  var chips=peBidderChips(group),haveName=[],haveCid={};
  for(var i=0;i<chips.length;i++){
    var hn=bidNormName(chips[i].getAttribute('data-name'));
    if(hn)haveName.push(hn);
    var hc=String(chips[i].getAttribute('data-cid')||'').trim();
    if(hc)haveCid[hc]=1;
  }
  var list=peBidCoCandidates(inp,all?'':null).slice(0,40),html='';
  if(!list.length){
    html='<div class="ns-empty">客户列表里没有匹配的公司，直接输入公司名回车即可</div>';
  }else{
    for(var j=0;j<list.length;j++){
      var c=list[j],nm=String(c.name||'').trim(),cn=bidNormName(nm),added=!!haveCid[String(c.id)];
      // 同名或写法相近（「华为技术」↔「华为技术有限公司」）也算已添加
      if(!added&&cn){
        for(var k=0;k<haveName.length;k++){
          if(haveName[k]===cn||cn.indexOf(haveName[k])>=0||haveName[k].indexOf(cn)>=0){added=true;break}
        }
      }
      var dt=[parseTypes(c.type).join('·'),String(c.address||'').trim()].filter(Boolean).join(' · ');
      html+='<div class="name-suggestion'+(added?' disabled':'')+'" data-cid="'+h(c.id)+'" data-name="'+h(nm)+'" onmousedown="peBidCoPick(event,this)">'+
        '<div class="ns-main"><div class="ns-name">'+h(nm)+'</div>'+(dt?'<div class="ns-detail">'+h(dt)+'</div>':'')+'</div>'+
        '<span class="ns-source'+(added?'':' ns-add')+'">'+(added?'✓ 已添加':'＋')+'</span></div>';
    }
  }
  dd.innerHTML=html;
  dd.classList.remove('hidden');
}
function peBidCoOpen(inp){peBidCoRender(inp,true)}
function peBidCoInput(inp){peBidCoRender(inp)}
function peBidCoClose(inp){
  var group=peBidderGroupOf(inp);
  var dd=group?group.querySelector('.pe-bidco-dd'):null;
  if(dd)dd.classList.add('hidden');
}
// 点选客户列表里的公司：加一条蓝色（已关联）chip，并清空输入框继续加下一家
function peBidCoPick(e,el){
  if(e){if(e.preventDefault)e.preventDefault();if(e.stopPropagation)e.stopPropagation()}
  var group=(el&&el.closest)?el.closest('.pe-bidders-group'):null;
  if(!group)return;
  var inp=group.querySelector('.pe-bidder-company');
  if(!inp)return;
  if(el.classList.contains('disabled'))return;
  var nm=el.getAttribute('data-name')||'',cid=el.getAttribute('data-cid')||'';
  var chip=peBidderAddChip(inp,nm,cid);
  inp.value='';
  peBidCoRender(inp,true);
  if(chip){try{inp.focus({preventScroll:true})}catch(err){inp.focus()}}
}

// === 中标人 / 中标人电话：可直接填，也可从客户列表里选联系人 ===
// 关联状态挂在 input.dataset（cid=联系人 id、client=客户 id、name=联系人姓名、phone=选中的号码），
// 下方「🔗 已关联」小条只是它的可视呈现。用户一旦手改文本就不再是关联，立刻清 dataset ——
// 否则会存下一个跟文本对不上的 id（下次打开会显示成别人公司的联系人）。
function bidClientName(id){
  if(!id)return '';
  var list=allClients||[];
  for(var i=0;i<list.length;i++){if(String(list[i].id)===String(id))return String(list[i].name||'')}
  return '';
}
function bidContactOf(cid){
  if(!cid)return null;
  var list=allContacts||[];
  for(var i=0;i<list.length;i++){if(String(list[i].id)===String(cid))return list[i]}
  return null;
}
function bidContactPhoneList(c){
  var out=[];
  if(!c)return out;
  function pushArr(raw){
    var arr=[];
    try{arr=JSON.parse(raw||'[]');if(!Array.isArray(arr))arr=raw?[String(raw)]:[]}
    catch(e){arr=raw?[String(raw)]:[]}
    for(var i=0;i<arr.length;i++){var v=String(arr[i]==null?'':arr[i]).trim();if(v)out.push(v)}
  }
  pushArr(c.phone);pushArr(c.landline);
  return out;
}
// 客户名归一：去空白、去括号，便于「中标公司」与客户列表做包含匹配
function bidNormName(s){
  return String(s||'').replace(/[\s（）()【】\[\]]+/g,'').toLowerCase();
}
// 中标公司 chips 能对上客户列表的公司 → {clientId:1}（这些客户的联系人排前面）
function bidLinkedClientIds(entry){
  var ids={},names=[];
  var chips=entry?entry.querySelectorAll('.pe-bidder-chip'):[];
  for(var i=0;i<chips.length;i++){
    // 从下拉里点选的公司已经明确关联到某个客户，直接用它的 id，不必再靠名字猜
    var cid=String(chips[i].getAttribute('data-cid')||'').trim();
    if(cid)ids[cid]=1;
    var nm=bidNormName(chips[i].getAttribute('data-name'));
    if(nm)names.push(nm);
  }
  if(!names.length)return ids;
  var clients=allClients||[];
  for(var n=0;n<names.length;n++){
    for(var c=0;c<clients.length;c++){
      var cn=bidNormName(clients[c].name);
      if(!cn)continue;
      // 双向包含：「中建八局」能对上「中建八局（上海）有限公司」
      if(cn===names[n]||cn.indexOf(names[n])>=0||names[n].indexOf(cn)>=0)ids[String(clients[c].id)]=1;
    }
  }
  return ids;
}
function peBidNameCandidates(inp,kwOverride){
  // 分包时只取「本包」的中标公司来给联系人候选排序，别串到别的包
  var entry=(inp&&inp.closest)?(inp.closest('.pe-award-block')||inp.closest('.project-entry')):null;
  var prefer=bidLinkedClientIds(entry);
  var kw=kwOverride==null?String(inp.value||'').trim().toLowerCase():String(kwOverride);
  var list=(allContacts||[]).filter(function(c){return String(c.name||'').trim()});
  var out=[];
  for(var i=0;i<list.length;i++){
    var c=list[i],co=bidClientName(c.client_id);
    var hay=(String(c.name||'')+' '+String(c.position||'')+' '+String(c.dept||'')+' '+co).toLowerCase();
    if(kw&&hay.indexOf(kw)<0)continue;
    out.push(c);
  }
  // 排在前面的优先：本项目中标的公司（能对上客户列表的）→ 其余按公司聚在一起，便于分组显示
  out.sort(function(a,b){
    var pa=prefer[String(a.client_id)]?0:1,pb=prefer[String(b.client_id)]?0:1;
    if(pa!==pb)return pa-pb;
    var ca=bidClientName(a.client_id),cb=bidClientName(b.client_id);
    return ca===cb?0:(ca<cb?-1:1);
  });
  return out;
}
// all=true 时不按输入框内容过滤：点开输入框先看到全部（框里往往已有关联出来的姓名），
// 一旦开始输入才收窄 —— 否则「想换个人」时下拉里只剩当前这个人。
function peBidNameRender(inp,all){
  var group=(inp&&inp.closest)?inp.closest('.pe-bidname-group'):null;
  if(!group)return;
  var dd=group.querySelector('.pe-bidname-dd');
  if(!dd)return;
  var list=peBidNameCandidates(inp,all?'':null).slice(0,40),html='',lastCo=null;
  if(!list.length){
    html='<div class="ns-empty">客户列表里没有匹配的联系人，直接输入姓名即可</div>';
  }else{
    for(var i=0;i<list.length;i++){
      var c=list[i],nm=String(c.name||'').trim(),co=bidClientName(c.client_id);
      if(co!==lastCo){
        html+='<div class="ns-group-label">🏢 '+h(co||'未归属客户')+'</div>';
        lastCo=co;
      }
      var pos=String(c.position||'').trim()||String(c.dept||'').trim();
      var phs=bidContactPhoneList(c);
      var dt=[pos,phs[0]||''].filter(Boolean).join(' · ');
      html+='<div class="name-suggestion" data-cid="'+h(c.id)+'" data-client="'+h(c.client_id||'')+'" data-name="'+h(nm)+'" data-phone="'+h(phs[0]||'')+'" onmousedown="peBidNamePick(event,this)">'+
        '<div class="ns-main"><div class="ns-name">'+h(nm)+'</div>'+(dt?'<div class="ns-detail">'+h(dt)+'</div>':'')+'</div>'+
        '<span class="ns-source ns-add">＋</span></div>';
    }
  }
  dd.innerHTML=html;
  dd.classList.remove('hidden');
}
function peBidNameLinkRender(inp){
  var group=(inp&&inp.closest)?inp.closest('.pe-bidname-group'):null;
  if(!group)return;
  var box=group.querySelector('.pe-bidname-link');
  if(!box)return;
  var ds=inp.dataset||{},cid=String(ds.cid||'');
  if(!cid){box.innerHTML='';return}
  var co=bidClientName(ds.client),nm=String(ds.name||inp.value||'');
  box.innerHTML='<span class="pe-bid-link">🔗 已关联：'+h(co||'客户')+' · '+h(nm)+
    '<button type="button" class="pe-bid-link-x" aria-label="解除关联" onclick="peBidNameUnlink(this)">×</button></span>';
}
// 姓名侧的关联变化会影响到同行电话条的显示（同一人时电话条是隐藏的），一起刷
function peBidNameRefreshRow(inp){
  peBidNameLinkRender(inp);
  var group=(inp&&inp.closest)?inp.closest('.pe-bidname-group'):null;
  if(!group)return;
  var row=group.closest('.pe-person');
  var ph=row?row.querySelector('.pe-bidder-phone'):null;
  if(ph)peBidPhoneLinkRender(ph);
}
function peBidNameUnlink(btn){
  var group=(btn&&btn.closest)?btn.closest('.pe-bidname-group'):null;
  if(!group)return;
  var inp=group.querySelector('.pe-bidder');
  if(inp&&inp.dataset){delete inp.dataset.cid;delete inp.dataset.client;delete inp.dataset.name}
  peBidNameRefreshRow(inp);
}
function peBidNameClearLink(inp){
  if(!inp||!inp.dataset)return;
  delete inp.dataset.cid;delete inp.dataset.client;delete inp.dataset.name;
}
function peBidNameOpen(inp){peBidNameRender(inp,true)}
function peBidNameInput(inp){
  // 手改了姓名 → 关联已失效，清掉（保存时只按文本落库）
  var ds=inp.dataset||{};
  if(ds.cid&&String(inp.value||'')!==String(ds.name||''))peBidNameClearLink(inp);
  peBidNameRefreshRow(inp);
  peBidNameRender(inp);
}
function peBidNamePick(e,el){
  if(e){if(e.preventDefault)e.preventDefault();if(e.stopPropagation)e.stopPropagation()}
  var group=(el&&el.closest)?el.closest('.pe-bidname-group'):null;
  if(!group)return;
  var inp=group.querySelector('.pe-bidder');
  if(!inp)return;
  var cid=el.getAttribute('data-cid')||'',nm=el.getAttribute('data-name')||'';
  var client=el.getAttribute('data-client')||'',phone=el.getAttribute('data-phone')||'';
  var prevCid=String((inp.dataset||{}).cid||'');   // 换人前是谁（判断电话是不是上一次自动带出的）
  inp.value=nm;
  if(inp.dataset){inp.dataset.cid=cid;inp.dataset.client=client;inp.dataset.name=nm}
  peBidNameLinkRender(inp);
  // 电话联动：空着就带出该联系人的第一个号码；若当前号码正是上一个关联人自动带出的，也跟着换新人的
  // 多人中标时每位一行，只联动「本行」的电话输入框
  var row=group.closest('.pe-person')||group.closest('.form-row');
  var phInp=row?row.querySelector('.pe-bidder-phone'):null;
  if(phInp&&phone){
    var phDs=phInp.dataset||{};
    var fromSamePerson=!!phDs.cid&&(phDs.cid===prevCid||phDs.cid===cid);
    // 电话还是「上一个关联人自动带出来的号码」（哪怕中标人已被手改成别的名字）→ 也跟着换，
    // 否则会出现「名字换了、电话还留着上一个人」的错误组合；手填的号码不会被覆盖。
    var prevContact=phDs.cid?bidContactOf(phDs.cid):null;
    var prevPhones=prevContact?bidContactPhoneList(prevContact):[];
    var autoPhone=prevPhones.indexOf(String(phInp.value||'').trim())>=0;
    if(!String(phInp.value||'').trim()||fromSamePerson||autoPhone){
      phInp.value=phone;
      if(phInp.dataset){phInp.dataset.cid=cid;phInp.dataset.name=nm;phInp.dataset.phone=phone}
      peBidPhoneLinkRender(phInp);
    }
  }
  var dd=group.querySelector('.pe-bidname-dd');
  if(dd)dd.classList.add('hidden');
}
function peBidNameKey(e,inp){
  var group=(inp&&inp.closest)?inp.closest('.pe-bidname-group'):null;
  if(!group)return;
  var dd=group.querySelector('.pe-bidname-dd');
  if(!dd)return;
  if(e.key==='Escape'){dd.classList.add('hidden');return}
  if(dd.classList.contains('hidden')){if(e.key==='ArrowDown')peBidNameRender(inp,true);else return}
  var items=dd.querySelectorAll('.name-suggestion'),act=-1;
  for(var i=0;i<items.length;i++){if(items[i].classList.contains('active')){act=i;break}}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    if(!items.length)return;
    e.preventDefault();
    var next=e.key==='ArrowDown'?(act<0?0:Math.min(act+1,items.length-1)):(act<0?items.length-1:Math.max(act-1,0));
    for(var j=0;j<items.length;j++)items[j].classList.remove('active');
    items[next].classList.add('active');
    try{items[next].scrollIntoView({block:'nearest'})}catch(err){}
  }else if(e.key==='Enter'){
    if(act>=0&&items[act]){if(e.preventDefault)e.preventDefault();peBidNamePick(null,items[act]);return}
    // 没有高亮候选：走自由输入，关掉下拉即可（不是 <form>，回车不会提交）
    dd.classList.add('hidden');
  }
}
function peBidNameBlur(inp){
  setTimeout(function(){
    var group=(inp&&inp.closest)?inp.closest('.pe-bidname-group'):null;
    if(!group)return;
    var dd=group.querySelector('.pe-bidname-dd');
    if(dd)dd.classList.add('hidden');
  },120);
}

function peBidPhoneCandidates(inp,kwOverride){
  // 分包时只取「本包」的中标公司来给联系人候选排序，别串到别的包
  var entry=(inp&&inp.closest)?(inp.closest('.pe-award-block')||inp.closest('.project-entry')):null;
  // 多人中标：只参考「本行」的中标人，别把第一行的姓名当成所有人
  var row=(inp&&inp.closest)?inp.closest('.pe-person'):null;
  var nameInp=row?row.querySelector('.pe-bidder'):(entry?entry.querySelector('.pe-bidder'):null);
  var prefNameCid=nameInp&&nameInp.dataset?String(nameInp.dataset.cid||''):'';
  var prefClients=bidLinkedClientIds(entry);
  var kw=kwOverride==null?String(inp.value||'').trim().toLowerCase():String(kwOverride);
  var contacts=allContacts||[],out=[];
  for(var i=0;i<contacts.length;i++){
    var c=contacts[i],phs=bidContactPhoneList(c);
    if(!phs.length)continue;
    var co=bidClientName(c.client_id),nm=String(c.name||'').trim(),pos=String(c.position||'');
    for(var p=0;p<phs.length;p++){
      var num=phs[p];
      var hay=(num+' '+nm+' '+co+' '+pos).toLowerCase();
      if(kw&&hay.indexOf(kw)<0)continue;
      var rank=2;
      if(prefNameCid&&String(c.id)===prefNameCid)rank=0;
      else if(prefClients[String(c.client_id)])rank=1;
      out.push({num:num,cid:String(c.id),name:nm,company:co,pos:pos,rank:rank});
    }
  }
  // 中标人本人的号码最前，其次是本项目中标的公司，最后才是其它客户
  out.sort(function(a,b){return a.rank-b.rank});
  return out;
}
function peBidPhoneRender(inp,all){
  var group=(inp&&inp.closest)?inp.closest('.pe-bidphone-group'):null;
  if(!group)return;
  var dd=group.querySelector('.pe-bidphone-dd');
  if(!dd)return;
  var list=peBidPhoneCandidates(inp,all?'':null).slice(0,40),html='';
  if(!list.length){
    html='<div class="ns-empty">客户列表里没有可用的联系人电话，直接输入号码即可</div>';
  }else{
    for(var i=0;i<list.length;i++){
      var it=list[i];
      var dt=[it.name,it.company].filter(Boolean).join(' · ');
      html+='<div class="name-suggestion" data-phone="'+h(it.num)+'" data-cid="'+h(it.cid)+'" data-name="'+h(it.name)+'" onmousedown="peBidPhonePick(event,this)">'+
        '<div class="ns-main"><div class="ns-name">'+h(it.num)+'</div>'+(dt?'<div class="ns-detail">'+h(dt)+'</div>':'')+'</div>'+
        '<span class="ns-source'+(it.rank===0?' ns-add':'')+'">'+(it.rank===0?'中标人':'＋')+'</span></div>';
    }
  }
  dd.innerHTML=html;
  dd.classList.remove('hidden');
}
function peBidPhoneLinkRender(inp){
  var group=(inp&&inp.closest)?inp.closest('.pe-bidphone-group'):null;
  if(!group)return;
  var box=group.querySelector('.pe-bidphone-link');
  if(!box)return;
  var ds=inp.dataset||{},cid=String(ds.cid||'');
  if(!cid){box.innerHTML='';return}
  // 姓名与电话关联的是同一个人时只留姓名那条，避免同一行把同样的信息写两遍
  var row=group.closest('.pe-person');
  var nameInp=row?row.querySelector('.pe-bidder'):null;
  var nameCid=nameInp&&nameInp.dataset?String(nameInp.dataset.cid||''):'';
  if(nameCid&&nameCid===cid){box.innerHTML='';return}
  var c=bidContactOf(cid),co=c?bidClientName(c.client_id):'';
  var nm=String(ds.name||(c?c.name:''));
  box.innerHTML='<span class="pe-bid-link">🔗 已关联：'+h([nm,co].filter(Boolean).join(' · ')||'联系人')+
    '<button type="button" class="pe-bid-link-x" aria-label="解除关联" onclick="peBidPhoneUnlink(this)">×</button></span>';
}
function peBidPhoneUnlink(btn){
  var group=(btn&&btn.closest)?btn.closest('.pe-bidphone-group'):null;
  if(!group)return;
  var inp=group.querySelector('.pe-bidder-phone');
  if(inp&&inp.dataset){delete inp.dataset.cid;delete inp.dataset.name;delete inp.dataset.phone}
  peBidPhoneLinkRender(inp);
}
function peBidPhoneOpen(inp){peBidPhoneRender(inp,true)}
function peBidPhoneInput(inp){
  var ds=inp.dataset||{};
  if(ds.cid&&String(inp.value||'')!==String(ds.phone||'')){
    delete ds.cid;delete ds.name;delete ds.phone;
  }
  peBidPhoneLinkRender(inp);
  peBidPhoneRender(inp);
}
function peBidPhonePick(e,el){
  if(e){if(e.preventDefault)e.preventDefault();if(e.stopPropagation)e.stopPropagation()}
  var group=(el&&el.closest)?el.closest('.pe-bidphone-group'):null;
  if(!group)return;
  var inp=group.querySelector('.pe-bidder-phone');
  if(!inp)return;
  var num=el.getAttribute('data-phone')||'';
  inp.value=num;
  if(inp.dataset){
    inp.dataset.cid=el.getAttribute('data-cid')||'';
    inp.dataset.name=el.getAttribute('data-name')||'';
    inp.dataset.phone=num;
  }
  peBidPhoneLinkRender(inp);
  var dd=group.querySelector('.pe-bidphone-dd');
  if(dd)dd.classList.add('hidden');
}
function peBidPhoneKey(e,inp){
  var group=(inp&&inp.closest)?inp.closest('.pe-bidphone-group'):null;
  if(!group)return;
  var dd=group.querySelector('.pe-bidphone-dd');
  if(!dd)return;
  if(e.key==='Escape'){dd.classList.add('hidden');return}
  if(dd.classList.contains('hidden')){if(e.key==='ArrowDown')peBidPhoneRender(inp,true);else return}
  var items=dd.querySelectorAll('.name-suggestion'),act=-1;
  for(var i=0;i<items.length;i++){if(items[i].classList.contains('active')){act=i;break}}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    if(!items.length)return;
    e.preventDefault();
    var next=e.key==='ArrowDown'?(act<0?0:Math.min(act+1,items.length-1)):(act<0?items.length-1:Math.max(act-1,0));
    for(var j=0;j<items.length;j++)items[j].classList.remove('active');
    items[next].classList.add('active');
    try{items[next].scrollIntoView({block:'nearest'})}catch(err){}
  }else if(e.key==='Enter'){
    if(act>=0&&items[act]){if(e.preventDefault)e.preventDefault();peBidPhonePick(null,items[act]);return}
    dd.classList.add('hidden');
  }
}
function peBidPhoneBlur(inp){
  setTimeout(function(){
    var group=(inp&&inp.closest)?inp.closest('.pe-bidphone-group'):null;
    if(!group)return;
    var dd=group.querySelector('.pe-bidphone-dd');
    if(dd)dd.classList.add('hidden');
  },120);
}
// === 中标人（可多位）：每位一行「姓名 + 电话」，各自可关联客户列表里的联系人 ===
// 存 bidder_contacts: [{name,phone,contact_id?,client_id?,phone_contact_id?}] 为准，
// 同时把 bidder_name / bidder_phone 写成「张三、李四」单串，旧链路（卡片/搜索/360）继续可用。
function splitBidderList(v){
  return String(v==null?'':v).split(/[、,，;；\/|\n]+/).map(function(s){return s.trim()}).filter(Boolean);
}
function projectBidderPersonsOf(p){
  p=p||{};
  var out=[];
  if(Array.isArray(p.bidder_contacts)&&p.bidder_contacts.length){
    for(var i=0;i<p.bidder_contacts.length;i++){
      var it=p.bidder_contacts[i]||{};
      out.push({
        name:String(it.name==null?'':it.name).trim(),
        phone:String(it.phone==null?'':it.phone).trim(),
        contact_id:String(it.contact_id||it.cid||''),
        client_id:String(it.client_id||''),
        phone_contact_id:String(it.phone_contact_id||'')
      });
    }
    return out;
  }
  // 旧格式：bidder_name / bidder_phone 单串（有的本来就把多人挤在一格，拆开）
  var names=splitBidderList(p.bidder_name),phones=splitBidderList(p.bidder_phone);
  if(names.length>1&&phones.length>0&&phones.length<names.length)phones=[phones.join('、')];
  var n=Math.max(names.length,phones.length);
  for(var j=0;j<n;j++)out.push({name:names[j]||'',phone:phones[j]||'',contact_id:'',client_id:'',phone_contact_id:''});
  if(out.length){
    out[0].contact_id=String(p.bidder_contact_id||'');
    out[0].client_id=String(p.bidder_client_id||'');
    if(out.length===1)out[0].phone_contact_id=String(p.bidder_phone_contact_id||'');
  }
  return out;
}
function pePersonRowHtml(){
  return '<div class="form-group pe-bidname-group">'+
      '<input class="pe-bidder" placeholder="中标人姓名" autocomplete="off" onfocus="peBidNameOpen(this)" oninput="peBidNameInput(this)" onkeydown="peBidNameKey(event,this)" onblur="peBidNameBlur(this)">'+
      '<div class="name-suggestions pe-bidname-dd hidden"></div>'+
      '<div class="pe-bidname-link"></div>'+
    '</div>'+
    '<div class="form-group pe-bidphone-group">'+
      '<input class="pe-bidder-phone" placeholder="联系电话" autocomplete="off" onfocus="peBidPhoneOpen(this)" oninput="peBidPhoneInput(this)" onkeydown="peBidPhoneKey(event,this)" onblur="peBidPhoneBlur(this)">'+
      '<div class="name-suggestions pe-bidphone-dd hidden"></div>'+
      '<div class="pe-bidphone-link"></div>'+
    '</div>'+
    '<button type="button" class="pe-person-del" aria-label="移除这个中标人" onclick="pePersonRemove(this)">×</button>';
}
// 只剩一行时不给删（清空内容即可），避免出现「一个人也没有」的空壳
function pePeopleDelSync(box){
  if(!box)return;
  var rows=box.querySelectorAll('.pe-person');
  for(var i=0;i<rows.length;i++){
    var btn=rows[i].querySelector('.pe-person-del');
    if(btn)btn.style.visibility=rows.length>1?'visible':'hidden';
  }
}
function pePersonFill(row,p){
  p=p||{};
  var n=row.querySelector('.pe-bidder'),ph=row.querySelector('.pe-bidder-phone');
  if(n){
    n.value=String(p.name||'');
    if(p.contact_id&&n.dataset){
      n.dataset.cid=String(p.contact_id);
      n.dataset.client=String(p.client_id||'');
      n.dataset.name=String(p.name||'');
      peBidNameLinkRender(n);
    }
  }
  if(ph){
    ph.value=String(p.phone||'');
    if(p.phone_contact_id&&ph.dataset){
      ph.dataset.cid=String(p.phone_contact_id);
      ph.dataset.name='';
      ph.dataset.phone=String(p.phone||'');
      peBidPhoneLinkRender(ph);
    }
  }
}
function pePeopleInit(entry,prefill){
  var box=entry?entry.querySelector('.pe-people'):null;
  if(!box)return;
  // 既接受项目原始对象（内部按 bidder_contacts / bidder_name 解析），
  // 也接受标包已经解析好的 {persons:[...]}，避免二次解析把旧格式拆行结果吃掉
  var persons=Array.isArray(prefill&&prefill.persons)?prefill.persons:projectBidderPersonsOf(prefill||{});
  if(!persons.length)persons=[{name:'',phone:''}];
  box.innerHTML='';
  for(var i=0;i<persons.length;i++){
    var row=document.createElement('div');
    row.className='pe-person';
    row.innerHTML=pePersonRowHtml();
    box.appendChild(row);
    pePersonFill(row,persons[i]);
  }
  pePeopleDelSync(box);
}
function pePersonAdd(btn){
  var group=btn&&btn.parentNode?btn.parentNode:null;
  var box=group?group.querySelector('.pe-people'):null;
  if(!box)return;
  var row=document.createElement('div');
  row.className='pe-person';
  row.innerHTML=pePersonRowHtml();
  box.appendChild(row);
  pePeopleDelSync(box);
  var n=row.querySelector('.pe-bidder');
  if(n){try{n.focus({preventScroll:true})}catch(e){n.focus()}}
}
function pePersonRemove(btn){
  var row=btn&&btn.closest?btn.closest('.pe-person'):null;
  if(!row)return;
  var box=row.parentNode;
  if(box&&box.querySelectorAll('.pe-person').length>1){
    row.remove();
  }else{
    // 只剩一行：清空内容而不是删行
    var n=row.querySelector('.pe-bidder'),ph=row.querySelector('.pe-bidder-phone');
    if(n){n.value='';if(n.dataset){delete n.dataset.cid;delete n.dataset.client;delete n.dataset.name}peBidNameLinkRender(n)}
    if(ph){ph.value='';if(ph.dataset){delete ph.dataset.cid;delete ph.dataset.name;delete ph.dataset.phone}peBidPhoneLinkRender(ph)}
  }
  pePeopleDelSync(box);
}
// 联系人数据到位 / 被增删改后刷新关联显示；关联的联系人已经没了就丢掉关联（文本保留）
// 一个项目里中标人可能有多位，每人一行，必须逐行刷，不能只取第一个
function refreshPeBidderLinks(){
  var entries=document.querySelectorAll('#project-list .project-entry');
  var hasContacts=!!((allContacts||[]).length);
  for(var i=0;i<entries.length;i++){
    var e=entries[i];
    var names=e.querySelectorAll('.pe-bidder');
    for(var ni=0;ni<names.length;ni++){
      var n=names[ni];
      if(n&&n.dataset&&n.dataset.cid){
        var c=bidContactOf(n.dataset.cid);
        if(c){
          n.dataset.name=String(c.name||'');
          if(!n.dataset.client)n.dataset.client=String(c.client_id||'');
        }else if(hasContacts){
          delete n.dataset.cid;delete n.dataset.client;delete n.dataset.name;
        }
        peBidNameLinkRender(n);
      }
    }
    var phones=e.querySelectorAll('.pe-bidder-phone');
    for(var pi=0;pi<phones.length;pi++){
      var p=phones[pi];
      if(p&&p.dataset&&p.dataset.cid){
        var pc=bidContactOf(p.dataset.cid);
        if(pc)p.dataset.name=String(pc.name||'');
        else if(hasContacts){delete p.dataset.cid;delete p.dataset.name;delete p.dataset.phone}
        peBidPhoneLinkRender(p);
      }
    }
  }
}
// 展示用：中标人带出关联客户名（360 项目卡 / 卡片 tooltip），多位用「、」连接
// 用「 · 」而不是括号：客户名本身常带括号，套起来会变成「张三（中建八局（上海）有限公司）」
function bidderLabel(p){
  var persons=projectBidderPersonsOf(p||{});
  var arr=[];
  for(var i=0;i<persons.length;i++){
    var nm=String(persons[i].name||'').trim();
    if(!nm)continue;
    var co=bidClientName(persons[i].client_id);
    arr.push(co?nm+' · '+co:nm);
  }
  return arr.join('、');
}

// === 甲方负责人：关联本客户联系人 ===
// 候选列表必须「用的时候」再读 formContacts：openForm 是先渲染项目、后 await 回填联系人，
// 渲染那一刻联系人往往还是空的，把候选固化进 DOM 会得到一份永远为空的下拉。
// 关联用 data-cid 记录（值可能是本次新建联系人的临时 id，保存时由 saveClient 换绑真实 id）。
function peOwnerDetail(c){
  var parts=[],pos=String(c.position||'').trim();
  if(pos)parts.push(pos);
  else if(String(c.dept||'').trim())parts.push(String(c.dept).trim());
  var phs=(c.phones||[]).filter(function(p){return String(p||'').trim()});
  if(phs.length)parts.push('📞 '+phs[0]);
  return parts.join(' · ');
}
function peOwnerFind(cid){
  if(!cid)return null;
  var list=formContacts||[];
  for(var i=0;i<list.length;i++){if(String(list[i].id)===String(cid))return list[i]}
  return null;
}
// 把项目里存的负责人统一读成 [{name,cid}]：
// · 新格式 client_owners: [{name,cid}]（一个项目可多个）
// · 旧格式 client_owner（单串，可能是「张三、李四」）+ client_owner_contact_id
// 关联了联系人的一律以联系人**当前姓名**为准：项目 JSON 里的 name 只是保存那一刻的快照，
// 联系人改名后如果照读快照，项目详情 / 列表气泡 / 客户 360 都还挂着旧名。
// 老数据不用重存也能自动显示新名；联系人已被删掉时退回快照里的名字。
function projectOwnersOf(p){
  p=p||{};
  var out=[],seen={};
  function push(name,cid){
    name=String(name||'').trim();cid=String(cid||'').trim();
    if(cid){
      var _co=contactById(cid),nm=_co?String(_co.name||'').trim():'';
      if(nm)name=nm;
    }
    if(!name&&!cid)return;
    var key=cid?('id:'+cid):('nm:'+name);
    if(seen[key])return;seen[key]=1;
    out.push({name:name,cid:cid});
  }
  if(Array.isArray(p.client_owners)&&p.client_owners.length){
    for(var i=0;i<p.client_owners.length;i++){
      var o=p.client_owners[i]||{};
      push(o.name,o.cid||o.contact_id);
    }
  }else if(String(p.client_owner||'').trim()){
    var legacyId=String(p.client_owner_contact_id||'').trim();
    var parts=String(p.client_owner).split(/[、,，;；\/|]+/).map(function(s){return s.trim()}).filter(Boolean);
    for(var j=0;j<parts.length;j++)push(parts[j],parts.length===1?legacyId:'');
  }
  return out;
}
function peOwnerGroupOf(inp){
  return (inp&&inp.closest)?inp.closest('.pe-owner-group'):null;
}
function peOwnerChipList(group){
  return group?group.querySelectorAll('.pe-owner-chip'):[];
}
function peOwnerHasChip(group,cid,name){
  var cs=peOwnerChipList(group);
  for(var i=0;i<cs.length;i++){
    var c=cs[i],cc=String(c.getAttribute('data-cid')||'');
    if(cid){if(cc===String(cid))return c}
    else if(!cc&&String(c.getAttribute('data-name')||'')===String(name||''))return c;
  }
  return null;
}
// 关联 id 指向的联系人已不在表单里时：丢掉 id、保留姓名，退化成纯文本，不挂指向空行的引用。
// 但「找不到人」有两种原因，不能一概清空：
//   ① openForm 是「先渲染项目、后 await 回填联系人」，渲染那一刻 formContacts 还是空的 ——
//      这时候清 cid 等于每打开一次编辑就把甲方负责人的关联打断一次（历史 bug）；
//   ② 联系人真被删掉了 —— 才该退化成纯文本。
// pending=true 表示「联系人还没就绪，先别判死刑」；refCt() 收尾时用 pending=false 再判一次。
function peOwnerChipRefresh(chip,pending){
  if(!chip)return;
  var cid=String(chip.getAttribute('data-cid')||''),co=cid?peOwnerFind(cid):null;
  var nmEl=chip.querySelector('.pe-owner-chip-name'),mEl=chip.querySelector('.pe-owner-chip-meta');
  var nm=co?String(co.name||'').trim():String(chip.getAttribute('data-name')||'').trim();
  if(co&&!nm)nm=String(chip.getAttribute('data-name')||'').trim();
  if(co&&nm)chip.setAttribute('data-name',nm);
  var dt=co?peOwnerDetail(co):'';
  if(nmEl)nmEl.textContent=nm||'未命名';
  if(mEl)mEl.textContent=dt?' · '+dt:'';
  chip.setAttribute('title',(nm||'未命名')+(dt?' · '+dt:'')+(co?'':'（未关联联系人，仅记录姓名）'));
  chip.classList.toggle('linked',!!co);
  if(cid&&!co&&!pending)chip.setAttribute('data-cid','');
}
function peOwnerChipsRefresh(group,pending){
  if(!group)return;
  var cs=peOwnerChipList(group);
  for(var i=0;i<cs.length;i++)peOwnerChipRefresh(cs[i],pending);
}
function peOwnerAddChip(inp,cid,name){
  var group=peOwnerGroupOf(inp);
  if(!group)return null;
  var box=group.querySelector('.pe-owner-chips');
  if(!box)return null;
  name=String(name||'').trim();
  if(!name)return null;
  if(peOwnerHasChip(group,cid,name))return null;
  var chip=document.createElement('span');
  chip.className='pe-owner-chip';
  chip.setAttribute('data-cid',cid||'');
  chip.setAttribute('data-name',name);
  chip.innerHTML='<span class="pe-owner-chip-name"></span><span class="pe-owner-chip-meta"></span>'+
    '<button type="button" class="pe-owner-chip-x" aria-label="移除该负责人" onclick="peOwnerRemoveChip(this)">×</button>';
  box.appendChild(chip);
  // pending=true：chip 可能是在「联系人还没回填」的回显阶段建的（openForm 先渲染项目），
  // 此时找不到人是正常的，不能顺手把刚写上的 cid 抹掉 —— 那正是关联被打开的编辑框打断的根因
  peOwnerChipRefresh(chip,true);
  return chip;
}
function peOwnerRemoveChip(btn){
  var chip=btn&&btn.closest?btn.closest('.pe-owner-chip'):null;
  if(!chip)return;
  var group=chip.closest('.pe-owner-group');
  chip.remove();
  // 下拉若是开着的，取消它的「已选」标记
  if(group&&group.querySelector('.pe-owner-dd')&&!group.querySelector('.pe-owner-dd').classList.contains('hidden')){
    peOwnerRender(group.querySelector('.pe-client-owner'));
  }
}
function peOwnerInit(entry,owners){
  var group=(entry&&entry.querySelector)?entry.querySelector('.pe-owner-group'):null;
  if(!group)return;
  var inp=group.querySelector('.pe-client-owner');
  for(var i=0;i<(owners||[]).length;i++){
    var o=owners[i]||{};
    peOwnerAddChip(inp,o.cid||o.contact_id||'',o.name);
  }
}
function peOwnerCandidates(inp){
  var all=(formContacts||[]).filter(function(c){return String(c.name||'').trim()});
  var kw=String(inp.value||'').trim().toLowerCase();
  if(!kw)return all;
  return all.filter(function(c){
    return (String(c.name||'')+' '+(c.position||'')+' '+(c.dept||'')).toLowerCase().indexOf(kw)>=0;
  });
}
function peOwnerRender(inp){
  var group=peOwnerGroupOf(inp);
  if(!group)return;
  var dd=group.querySelector('.pe-owner-dd');
  if(!dd)return;
  var list=peOwnerCandidates(inp),html='';
  if(!list.length){
    html='<div class="ns-empty">'+((formContacts&&formContacts.length)?'没有匹配的联系人，回车可直接添加姓名':'该客户暂无联系人，可先在下方「＋ 添加联系人」')+'</div>';
  }else{
    for(var i=0;i<list.length;i++){
      var c=list[i],nm=String(c.name||'').trim(),dt=peOwnerDetail(c),on=!!peOwnerHasChip(group,c.id,'');
      html+='<div class="name-suggestion'+(on?' active':'')+'" data-cid="'+h(c.id)+'" data-name="'+h(nm)+'" onmousedown="peOwnerPick(event,this)">'+
        '<div class="ns-main"><div class="ns-name">'+h(nm)+'</div>'+(dt?'<div class="ns-detail">'+h(dt)+'</div>':'')+'</div>'+
        (on?'<span class="ns-source">✓ 已选</span>':'<span class="ns-source ns-add">＋</span>')+
      '</div>';
    }
  }
  dd.innerHTML=html;
  dd.classList.remove('hidden');
}
function peOwnerOpen(inp){peOwnerRender(inp)}
// 点候选项是「切换」：没选过就加上，已选过就移除 —— 多选场景下比反复开下拉直观。
function peOwnerPick(e,el){
  if(e){if(e.preventDefault)e.preventDefault();if(e.stopPropagation)e.stopPropagation()}
  var group=el&&el.closest?el.closest('.pe-owner-group'):null;
  if(!group)return;
  var inp=group.querySelector('.pe-client-owner');
  if(!inp)return;
  var cid=el.getAttribute('data-cid')||'',nm=el.getAttribute('data-name')||'';
  var exist=peOwnerHasChip(group,cid,nm);
  if(exist)exist.remove();else peOwnerAddChip(inp,cid,nm);
  inp.value='';
  peOwnerRender(inp); // 保持下拉打开，方便连着选下一个
  try{inp.focus({preventScroll:true})}catch(err){}
}
function peOwnerInput(inp){peOwnerRender(inp)}
function peOwnerKey(e,inp){
  var group=peOwnerGroupOf(inp);
  if(!group)return;
  var dd=group.querySelector('.pe-owner-dd');
  if(!dd)return;
  if(e.key==='Escape'){dd.classList.add('hidden');return}
  if(dd.classList.contains('hidden')){if(e.key==='ArrowDown')peOwnerRender(inp);else return}
  var items=dd.querySelectorAll('.name-suggestion');
  var act=-1;
  for(var i=0;i<items.length;i++){if(items[i].classList.contains('active')){act=i;break}}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    if(!items.length)return;
    e.preventDefault();
    var next=e.key==='ArrowDown'?(act<0?0:Math.min(act+1,items.length-1)):(act<0?items.length-1:Math.max(act-1,0));
    for(var j=0;j<items.length;j++)items[j].classList.remove('active');
    items[next].classList.add('active');
    try{items[next].scrollIntoView({block:'nearest'})}catch(err){}
  }else if(e.key==='Enter'){
    e.preventDefault();
    if(act>=0&&items[act]){peOwnerPick(null,items[act]);return}
    // 没有命中候选：把输入内容当成自定义姓名加进去（允许不关联联系人）
    var typed=String(inp.value||'').trim();
    if(typed){
      peOwnerAddChip(inp,'',typed);
      inp.value='';
      peOwnerRender(inp);
    }
  }
}
function peOwnerBlur(inp){
  setTimeout(function(){
    var group=peOwnerGroupOf(inp);
    if(!group)return;
    var dd=group.querySelector('.pe-owner-dd');
    if(dd)dd.classList.add('hidden');
  },120);
}
function refreshPeOwnerLinks(){
  var groups=document.querySelectorAll('#project-list .pe-owner-group');
  for(var i=0;i<groups.length;i++)peOwnerChipsRefresh(groups[i]);
}
// 项目里的甲方负责人可能指向「本次刚新建的联系人」（临时 id）：联系人落库后才有真实 id，
// 而客户行在联系人之前就写过一次，所以保存流程末尾要用它把临时 id 换掉。就地修改，返回是否有改动。
// 联系人已被删掉时丢掉该关联、只保留姓名，避免长期挂一个指向空行的 id。
function rebindProjectOwnerIds(projectsArr,contacts,savedIds){
  var changed=false,list=projectsArr||[],cs=contacts||[],ids=savedIds||[];
  for(var i=0;i<list.length;i++){
    var p=list[i];
    if(!p)continue;
    // 旧格式（单条 client_owner_contact_id）先归一成数组，下面的逻辑就只需要处理一种结构
    if(!Array.isArray(p.client_owners)){
      var legacyId=String(p.client_owner_contact_id||'').trim();
      if(!legacyId)continue;
      p.client_owners=[{name:String(p.client_owner||'').trim(),cid:legacyId}];
      delete p.client_owner_contact_id;
      changed=true;
    }
    for(var k=0;k<p.client_owners.length;k++){
      var o=p.client_owners[k];
      if(!o)continue;
      var cid=String(o.cid||o.contact_id||'').trim();
      if(!cid)continue;
      var idx=-1;
      for(var j=0;j<cs.length;j++){if(String(cs[j].id)===String(cid)){idx=j;break}}
      // 联系人已被删掉：丢掉关联、只保留姓名，避免长期挂一个指向空行的 id
      if(idx<0){delete o.cid;delete o.contact_id;changed=true;continue}
      var real=ids[idx];
      if(real&&String(real)!==String(cid)){o.cid=real;changed=true}
      if(o.contact_id){o.cid=cid;delete o.contact_id;changed=true}
      // 姓名跟着联系人走：关联了 cid 的人，姓名真相在联系人表里。
      // 不刷新的话，联系人改名后项目里（列表气泡 / 项目详情 / 客户 360）一直是旧名，
      // 而且旧名会被一直写回去，永远纠正不了。
      var nowName=String(cs[idx].name||'').trim();
      if(nowName&&String(o.name||'')!==nowName){o.name=nowName;changed=true}
    }
    // client_owner 是「姓名用、连接」的旧单串（列表卡片 / 搜索 / 旧代码都还在读），
    // 名字改了必须一起重写，否则旧链路读到的还是旧名
    if(Array.isArray(p.client_owners)&&p.client_owners.length){
      var ownerNames=[];
      for(var n2=0;n2<p.client_owners.length;n2++){
        var _nm=String((p.client_owners[n2]||{}).name||'').trim();
        if(_nm)ownerNames.push(_nm);
      }
      var joined=ownerNames.join('、');
      // 只在项目本来就有这列时才重写（老结构没有 client_owner 就别凭空多写一个字段，
      // 否则「已是真实 id、名字也没变」的项目也会被判成有改动，白写一次库）
      if(p.client_owner!==undefined&&joined!==String(p.client_owner||'')){p.client_owner=joined;changed=true}
    }
  }
  return changed;
}
