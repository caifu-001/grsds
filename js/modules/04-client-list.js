// ==========================================================================
// grsds · 04-client-list.js  —  类型解析 · 筛选 · 客户列表（分页/搜索/批量）
// 源: js/app_v2.js 第 763-1281 行（机械切片，未改一行代码）
// ==========================================================================
// === Parse types ===
function parseTypes(raw){
  if(!raw)return[];
  if(Array.isArray(raw))return raw;
  if(typeof raw==='string'){
    try{var p=JSON.parse(raw);if(Array.isArray(p))return p}catch(e){}
    return allTypes().indexOf(raw)>=0?[raw]:[];
  }
  return[];
}

// ============================================================
// 批次D：回收站（软删除）+ 客户查重合并
// ============================================================
var allDeletedClients=[],allDeletedContacts=[],_softDeleteReady=false,_customDataReady=false;

// 联系人级联结果的判定依据。
// 按 client_id 批量更新时命中 0 行有两种可能：这些客户本就没有（当前用户可见的）联系人，
// 或被 RLS 过滤。用一次**同权限范围的读取**来区分 —— 联系人读取走的就是 RLS，看到的正是
// 能改的那批，所以「读得到却改不动」才能判定为真失败，避免把「本来就没人」误报成错误。
// mode: 'active' 不该再有未进回收站的联系人 / 'trashed' 不该再有未恢复的 / 'any' 不该有残留
async function contactsLeftBehind(ids,mode){
  try{
    var q=sb.from('contacts').select('id').in('client_id',ids).limit(1);
    if(mode==='active')q=q.is('deleted_at',null);
    else if(mode==='trashed')q=q.not('deleted_at','is',null);
    var r=await q;
    if(r&&!r.error&&Array.isArray(r.data)&&r.data.length>0){
      return {message:'仍有联系人未同步（可能无权修改这些联系人）'};
    }
  }catch(e){}
  return null;
}
// 软删除一批客户（自动探测 deleted_at 列；缺列时回退物理删除）
async function softDeleteClients(ids){
  ids=(ids||[]).filter(Boolean);
  if(!ids.length)return {ok:true,soft:true,count:0,contactError:null};
  var nowIso=new Date().toISOString();
  var w=await safeWriteById('clients','update',{deleted_at:nowIso},ids);
  if(w.hit===0){
    // 疑似「无 deleted_at 列」（未执行 soft_delete_clients.sql）→ 回退物理删除
    if(/deleted_at/i.test((w.error&&w.error.message)||'')){
      var d=await safeWriteById('clients','delete',null,ids);
      if(d.hit===0)return {ok:false,soft:false,error:d.error||{message:'物理删除未命中任何行'},contactError:null};
      var cd=await safeWriteContacts('delete',null,ids,{col:'client_id'});
      return {ok:true,soft:false,count:d.hit,contactError:cd.hit===0?await contactsLeftBehind(ids,'any'):null};
    }
    // hit=0 且无「缺列」特征 —— 就是被 RLS 静默过滤了，必须如实上报失败
    return {ok:false,soft:true,error:w.error||{message:'软删除未命中任何行（可能被行级策略过滤）'},contactError:null};
  }
  // 联系人没跟着进回收站，就会出现「客户在回收站、联系人却还活着」的错位
  var cw=await safeWriteContacts('update',{deleted_at:nowIso},ids,{col:'client_id'});
  return {ok:true,soft:true,count:w.hit,contactError:cw.hit===0?await contactsLeftBehind(ids,'active'):null};
}
async function restoreClients(ids){
  ids=(ids||[]).filter(Boolean);
  if(!ids.length)return {ok:true,count:0,contactError:null};
  var w=await safeWriteById('clients','update',{deleted_at:null},ids);
  if(w.hit===0)return {ok:false,error:w.error||{message:'恢复未命中任何行（可能被行级策略过滤）'},contactError:null};
  // 客户回来了、联系人还躺在回收站 → 用户会看到「客户恢复了但联系人不见了」
  var cw=await safeWriteContacts('update',{deleted_at:null},ids,{col:'client_id'});
  return {ok:true,count:w.hit,contactError:cw.hit===0?await contactsLeftBehind(ids,'trashed'):null};
}
async function purgeClients(ids){
  ids=(ids||[]).filter(Boolean);
  if(!ids.length)return {ok:true,count:0,contactError:null};
  var cw=await safeWriteContacts('delete',null,ids,{col:'client_id'});
  var w=await safeWriteById('clients','delete',null,ids);
  if(w.hit===0)return {ok:false,error:w.error||{message:'彻底删除未命中任何行（可能被行级策略过滤）'},contactError:null};
  // 客户被物理删除但联系人残留 → 库里会留下永久孤儿行，必须告知
  return {ok:true,count:w.hit,contactError:cw.hit===0?await contactsLeftBehind(ids,'any'):null};
}

function updateRecycleBadge(){
  var el=document.getElementById('recycle-count');
  if(el){
    var n=allDeletedClients.length;
    el.textContent=n?'('+n+')':'';
    el.style.color=n?'var(--danger)':'var(--text3)';
  }
  var hint=document.getElementById('data-maint-hint');
  if(hint)hint.textContent=_softDeleteReady
    ? '删除客户后会先进入回收站，可随时恢复或彻底删除。'
    : '提示：如需「删除后可恢复」，请在 Supabase 执行 sql/soft_delete_clients.sql（未执行时删除仍为物理删除）。';
}
function openRecycleBin(){
  var old=document.getElementById('recycle-overlay');if(old)old.remove();
  var m=document.createElement('div');
  m.className='confirm-overlay';m.id='recycle-overlay';m.style.zIndex='11000';
  m.innerHTML='<div class="confirm-box" style="max-width:760px;width:94vw;max-height:84vh;overflow-y:auto;text-align:left">'
    +'<h3 style="margin:0 0 4px;font-size:16px">🗑 回收站</h3>'
    +'<p id="recycle-hint" style="font-size:12px;color:var(--text3);margin:0 0 12px;text-align:left"></p>'
    +'<div id="recycle-body"></div>'
    +'<div class="btns" style="margin-top:16px"><button style="flex:1;padding:11px;border:none;border-radius:var(--radius);font-size:14px;font-weight:600;cursor:pointer;background:var(--border);color:var(--text)" onclick="document.getElementById(\'recycle-overlay\').remove()">关闭</button></div>'
    +'</div>';
  document.body.appendChild(m);
  renderRecycleBody();
}
function renderRecycleBody(){
  var body=document.getElementById('recycle-body'),hint=document.getElementById('recycle-hint');
  if(!body)return;
  if(!_softDeleteReady){
    body.innerHTML='<div style="padding:24px;text-align:center;color:var(--text3);font-size:13px">当前数据表尚未启用软删除。</div>';
    if(hint)hint.textContent='';
    return;
  }
  if(hint)hint.textContent='已删除的客户会保留在此处，可随时恢复。';
  var list=allDeletedClients;
  if(!list.length){body.innerHTML='<div style="padding:26px;text-align:center;color:var(--text3);font-size:13px">回收站是空的</div>';return}
  var html='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">'
    +'<span style="font-size:13px;color:var(--text2)">共 <b>'+list.length+'</b> 个客户</span>'
    +'<button style="padding:6px 12px;border-radius:var(--radius-sm);border:1px solid #FECACA;background:var(--card);color:var(--danger);font-size:12px;font-weight:600;cursor:pointer" onclick="purgeAllDeleted()">清空回收站</button></div>';
  html+='<table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr style="border-bottom:2px solid var(--border)">'
    +'<th style="padding:8px;text-align:left">客户名称</th><th style="padding:8px;text-align:left">类型</th>'
    +'<th style="padding:8px;text-align:left">删除时间</th><th style="padding:8px;text-align:center">操作</th></tr></thead><tbody>';
  for(var i=0;i<list.length;i++){
    var c=list[i];
    var dt=c.deleted_at?new Date(c.deleted_at).toLocaleString('zh-CN'):'-';
    html+='<tr style="border-bottom:1px solid var(--border)">'
      +'<td style="padding:8px">'+h(c.name||'(未命名)')+'</td>'
      +'<td style="padding:8px;color:var(--text2)">'+escapeOrDash(parseTypes(c.type).join('、'))+'</td>'
      +'<td style="padding:8px;color:var(--text3);font-size:12px">'+h(dt)+'</td>'
      +'<td style="padding:8px;text-align:center;white-space:nowrap">'
      +'<a href="javascript:void(0)" onclick="doRestoreClient(\''+c.id+'\')" style="color:var(--primary);font-size:13px">恢复</a>'
      +'<a href="javascript:void(0)" onclick="doPurgeClient(\''+c.id+'\')" style="color:var(--danger);font-size:13px;margin-left:10px">彻底删除</a>'
      +'</td></tr>';
  }
  html+='</tbody></table>';
  body.innerHTML=html;
}
function escapeOrDash(s){return s?'<span>'+h(s)+'</span>':'<span style="color:var(--text3)">-</span>'}
function doRestoreClient(id){
  uiConfirm('恢复该客户及其联系人？',{danger:false,okText:'恢复'}).then(function(ok){
    if(!ok)return;
    (async function(){
      var r=await restoreClients([id]);
      if(!r.ok){showToast('恢复失败: '+(r.error&&r.error.message||'未知错误'),'error');return}
      await loadClients();renderRecycleBody();
      if(r.contactError)showToast('客户已恢复，但'+r.contactError.message,'error');
      else showToast('已恢复');
    })();
  });
}
function doPurgeClient(id){
  uiConfirm('彻底删除后无法恢复，确定继续？',{danger:true,okText:'彻底删除'}).then(function(ok){
    if(!ok)return;
    (async function(){
      var r=await purgeClients([id]);
      if(!r.ok){showToast('删除失败: '+(r.error&&r.error.message||'未知错误'),'error');return}
      await loadClients();renderRecycleBody();
      if(r.contactError)showToast('客户已删除，但'+r.contactError.message,'error');
      else showToast('已彻底删除');
    })();
  });
}
function purgeAllDeleted(){
  var ids=allDeletedClients.map(function(c){return c.id}).filter(Boolean);
  if(!ids.length)return;
  uiConfirm('确定清空回收站？将彻底删除 '+ids.length+' 个客户及其联系人，不可恢复。',{danger:true,okText:'全部删除'}).then(function(ok){
    if(!ok)return;
    (async function(){
      var r=await purgeClients(ids);
      if(!r.ok){showToast('清空失败: '+(r.error&&r.error.message||'未知错误'),'error');return}
      await loadClients();renderRecycleBody();
      if(r.contactError)showToast('回收站已清空，但'+r.contactError.message,'error');
      else showToast('回收站已清空');
    })();
  });
}

// ── 查重合并 ──
function normalizeClientName(s){
  return String(s||'').toLowerCase()
    .replace(/[\s\u3000]+/g,'')
    .replace(/[()（）\[\]【】{}<>《》]/g,'')
    .replace(/[·・.,，。、\-—_/\\|:：;；'"`~!！?？*#￥$&+]/g,'');
}
function findDuplicateGroups(){
  var map={};
  for(var i=0;i<allClients.length;i++){
    var c=allClients[i],k=normalizeClientName(c.name);
    if(!k)continue;
    (map[k]||(map[k]=[])).push(c);
  }
  var groups=[];
  for(var key in map)if(Object.prototype.hasOwnProperty.call(map,key)&&map[key].length>1)groups.push(map[key]);
  groups.sort(function(a,b){return b.length-a.length});
  return groups;
}
function clientContactCount(id){return contactsOf(id).length}
function openDedupeMerge(){
  var groups=findDuplicateGroups();
  var old=document.getElementById('dedupe-overlay');if(old)old.remove();
  var m=document.createElement('div');
  m.className='confirm-overlay';m.id='dedupe-overlay';m.style.zIndex='11000';
  var head='<h3 style="margin:0 0 4px;font-size:16px">🔎 客户查重合并</h3>'
    +'<p style="font-size:12px;color:var(--text3);margin:0 0 12px;text-align:left">按「去掉空格与符号后的名称」分组，勾选要保留的一条，其余会被合并过去并移入回收站。</p>';
  var bodyHtml='';
  if(!groups.length){
    bodyHtml='<div style="padding:26px;text-align:center;color:var(--text3);font-size:13px">未发现重复客户 🎉</div>';
  }else{
    for(var gi=0;gi<groups.length;gi++){
      var g=groups[gi];
      bodyHtml+='<div style="border:1px solid var(--border);border-radius:var(--radius);padding:10px 12px;margin-bottom:10px">'
        +'<div style="font-size:12px;color:var(--text3);margin-bottom:6px">重复组 '+(gi+1)+' · '+g.length+' 条</div>';
      for(var k=0;k<g.length;k++){
        var c=g[k];
        var checked=k===0?' checked':'';
        bodyHtml+='<label style="display:flex;align-items:center;gap:8px;padding:6px 4px;font-size:13px;cursor:pointer">'
          +'<input type="radio" name="dp-'+gi+'" value="'+c.id+'"'+checked+' style="flex:0 0 auto">'
          +'<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+h(c.name||'(未命名)')+'</span>'
          +'<span style="color:var(--text3);font-size:12px;white-space:nowrap">联系人 '+clientContactCount(c.id)+' · '+h((c.address||'').slice(0,12))+'</span>'
          +'</label>';
      }
      bodyHtml+='<div style="text-align:right;margin-top:6px"><button data-gi="'+gi+'" class="dp-merge-btn" style="padding:6px 14px;border:none;border-radius:var(--radius-sm);background:var(--primary);color:#fff;font-size:12px;font-weight:600;cursor:pointer">合并这一组</button></div></div>';
    }
  }
  m.innerHTML='<div class="confirm-box" style="max-width:700px;width:94vw;max-height:84vh;overflow-y:auto;text-align:left">'
    +head+'<div id="dedupe-body">'+bodyHtml+'</div>'
    +'<div class="btns" style="margin-top:14px"><button style="flex:1;padding:11px;border:none;border-radius:var(--radius);font-size:14px;font-weight:600;cursor:pointer;background:var(--border);color:var(--text)" onclick="document.getElementById(\'dedupe-overlay\').remove()">关闭</button></div>'
    +'</div>';
  document.body.appendChild(m);
  var btns=m.querySelectorAll('.dp-merge-btn');
  for(var bi=0;bi<btns.length;bi++){
    btns[bi].onclick=(function(gi2){return function(){mergeDuplicateGroup(gi2)}})(parseInt(btns[bi].getAttribute('data-gi'),10));
  }
  m._groups=groups;
}
function mergeDuplicateGroup(gi){
  var ov=document.getElementById('dedupe-overlay');if(!ov||!ov._groups)return;
  var g=ov._groups[gi];if(!g||g.length<2)return;
  var sel=ov.querySelector('input[name="dp-'+gi+'"]:checked');
  var keepId=sel?sel.value:g[0].id;
  var dups=g.filter(function(c){return c.id!==keepId});
  if(!dups.length)return;
  uiConfirm('将以选中客户为主，合并 '+dups.length+' 条重复客户（联系人会转移过来，其余移入回收站）。',{danger:false,okText:'确认合并'}).then(function(ok){
    if(!ok)return;
    (async function(){
      showToast('正在合并...');
      var keep=allClients.find(function(c){return c.id===keepId});
      if(!keep){showToast('目标客户不存在','error');return}
      var dupIds=dups.map(function(c){return c.id});
      // 1) 联系人转移
      var cr=await safeWriteContacts('update',{client_id:keepId},dupIds,{col:'client_id'});
      if(cr.hit===0){
        // 真报错（列不存在之类）直接中止；只是没命中则再读一次确认，避免误伤「这批客户本就没有联系人」
        if(cr.error&&!cr.error.miss){showToast('合并失败(联系人): '+cr.error.message,'error');return}
        var left=await contactsLeftBehind(dupIds,'any');
        if(left){showToast('合并失败(联系人未能转移): '+left.message,'error');return}
      }
      // 2) 合并 projects / types / notes
      var projs=[],seen={};
      try{projs=JSON.parse(keep.projects||'[]');if(!Array.isArray(projs))projs=[]}catch(e){projs=[]}
      for(var i=0;i<projs.length;i++)seen[(projs[i]&&projs[i].project_name)||'']=true;
      var types=parseTypes(keep.type).slice();
      var notes=[keep.notes||''];
      for(var j=0;j<dups.length;j++){
        var d=dups[j];
        var dp=[];try{dp=JSON.parse(d.projects||'[]');if(!Array.isArray(dp))dp=[]}catch(e){dp=[]}
        for(var m=0;m<dp.length;m++){var nm=(dp[m]&&dp[m].project_name)||'';if(!seen[nm]){seen[nm]=true;projs.push(dp[m])}}
        var dt=parseTypes(d.type);
        for(var n=0;n<dt.length;n++)if(types.indexOf(dt[n])<0)types.push(dt[n]);
        if(d.notes&&notes.indexOf(d.notes)<0)notes.push(d.notes);
        if(d.created_at&&keep.created_at&&d.created_at<keep.created_at)keep.created_at=d.created_at;
      }
      var upd={projects:JSON.stringify(projs),type:JSON.stringify(types),notes:notes.filter(Boolean).join('\n')};
      var ur=await safeWriteById('clients','update',upd,keepId);
      if(ur.hit===0){showToast('合并失败(主客户未写入): '+(((ur.error||{}).message)||'未命中任何行'),'error');return}
      // 3) 重复项进回收站（未启用软删除则物理删除）
      var delRes=await softDeleteClients(dupIds);
      if(!delRes.ok){showToast('合并部分完成：重复项移除失败 '+(delRes.error&&delRes.error.message||''),'error');await loadClients();return}
      await loadClients();
      openDedupeMerge();
      showToast('已合并 '+(dups.length+1)+' 条为 1 条');
    })();
  });
}
function openDedupeDialog(){openDedupeMerge()}

// ============================================================
// 批次E：表单字段级校验 + 配置中心打通
// ============================================================
// ── E1 字段级校验 ──
function vfGroup(el){
  if(!el)return null;
  var p=el.parentNode;
  for(var i=0;i<4&&p;i++){if(p.classList&&p.classList.contains('form-group'))return p;p=p.parentNode}
  return el.parentNode;
}
function vfMark(el,msg){
  if(!el)return false;
  var g=vfGroup(el);if(!g)return false;
  g.classList.add('field-error');
  var m=g.querySelector('.field-err-msg');
  if(!m){m=document.createElement('div');m.className='field-err-msg';g.appendChild(m)}
  m.textContent=msg;
  return false;
}
function vfClearAll(scope){
  var s=scope||document,els=s.querySelectorAll('.field-error');
  for(var i=0;i<els.length;i++)els[i].classList.remove('field-error');
}
function vfScrollToError(){
  var e=document.querySelector('.field-error');
  if(!e)return;
  try{e.scrollIntoView({block:'center',behavior:'smooth'})}catch(err){try{e.scrollIntoView()}catch(e2){}}
}
// 用户一输入就自动消掉红框
document.addEventListener('input',function(e){
  var t=e.target;
  if(t&&t.closest){var g=t.closest('.field-error');if(g)g.classList.remove('field-error')}
},true);
document.addEventListener('change',function(e){
  var t=e.target;
  if(t&&t.closest){var g=t.closest('.field-error');if(g)g.classList.remove('field-error')}
},true);

// ── E2 配置中心：统一加载 ──
var cfgStages=[],cfgTags=[],cfgNumRules=[],cfgClientFields=[],_cfgLoaded=false,_cfgPromise=null;
function loadConfigCenter(force){
  if(_cfgLoaded&&!force)return Promise.resolve();
  if(_cfgPromise)return _cfgPromise;
  if(!currentCompanyId)return Promise.resolve();
  _cfgPromise=(function(){
    var fl=function(extra){
      var a=[{col:'company_id',op:'eq',val:currentCompanyId}];
      (extra||[]).forEach(function(x){a.push(x)});
      return a;
    };
    return Promise.all([
      callAdmin('select','sales_stages_def',{query:'*',filters:fl([{col:'',op:'order',val:'sort_order.asc'}])}),
      callAdmin('select','custom_tags',{query:'*',filters:fl([{col:'',op:'order',val:'sort_order.asc'}])}),
      callAdmin('select','numbering_rules',{query:'*',filters:fl([])}),
      callAdmin('select','custom_field_defs',{query:'*',filters:fl([{col:'entity_type',op:'eq',val:'client'},{col:'',op:'order',val:'sort_order.asc'}])})
    ]).then(function(res){
      cfgStages=(res[0]&&res[0].data)||[];
      cfgTags=(res[1]&&res[1].data)||[];
      cfgNumRules=(res[2]&&res[2].data)||[];
      cfgClientFields=(res[3]&&res[3].data)||[];
      _cfgLoaded=true;
      try{buildOrderStageFilter()}catch(e){console.error(e)}
    }).catch(function(e){console.error('loadConfigCenter:',e)}).then(function(){_cfgPromise=null});
  })();
  return _cfgPromise;
}

// ── E3 销售阶段：订单表单 + 阶段筛选 ──
// 阶段只表达「推进到哪一步」，赢/输是结果不是阶段：
//   · 推进态（ORDER_STAGES）线性向前，命中赢单关键词即计入业绩
//   · 输单/放弃是独立动作，落到 ORDER_CLOSED_STAGE（历史数据里的「已取消」同样识别）
var ORDER_STAGES=['谈判中','已签约','执行中','已完成'];
var ORDER_CLOSED_STAGE='已关闭';
var ORDER_WON_STAGES=['已签约','执行中','已完成'];
var ORDER_LOST_RE=/取消|关闭|终止|流失|输单|丢单|废单|作废|暂停|放弃/;
var ORDER_WON_RE=/签约|签订|中标|赢单|成交|执行|完成|交付|结项|验收/;
var ORDER_WON_FILTER='__won';   // 订单筛选里「已赢单」的哨兵值

// 配置中心默认种子阶段就叫「赢单/输单」（sales_stages_def · stage_key=closed）。
// 这类把成败合写在一个名字里的阶段是「结果」，既不是推进态、也不能算关闭，
// 否则整条阶段链会被判成已关闭（历史 bug：orderIsClosed('赢单/输单') 曾返回 true）。
function orderIsResultStage(stage){
  var s=String(stage==null?'':stage).trim();
  return !!s&&ORDER_WON_RE.test(s)&&ORDER_LOST_RE.test(s);
}
function orderIsClosed(stage){
  var s=String(stage==null?'':stage).trim();
  if(!s)return false;
  if(orderIsResultStage(s))return false;
  return ORDER_LOST_RE.test(s);
}
// 仅供「阶段名本身表达赢单」的旧数据兼容判断；
// 新数据的业绩判据一律走 orderResultOf()，与阶段无关。
function orderIsWon(stage){
  var s=String(stage==null?'':stage).trim();
  if(!s)return false;
  if(orderIsClosed(s))return false;
  if(ORDER_WON_STAGES.indexOf(s)>=0)return true;
  return ORDER_WON_RE.test(s);
}

// 订单结果：'won' | 'lost' | 'open'
// 赢单不再靠改阶段名实现（阶段名是客户在配置中心自定义的，永远猜不准），
// 而是落在 won_date 上：有赢单日期 = 赢单。旧数据（阶段名即赢单）继续兼容。
function orderResultOf(o){
  if(!o)return 'open';
  var s=String(o.stage==null?'':o.stage).trim();
  if(orderIsClosed(s))return 'lost';
  if(String(o.won_date||'').trim())return 'won';
  if(orderIsWon(s))return 'won';
  return 'open';
}
// 没有 won_date 列时的降级目标阶段：配置里那个合并结果阶段（「赢单/输单」）
function orderWonResultStage(){
  var list=orderStageList();
  for(var i=0;i<list.length;i++)if(orderIsResultStage(list[i]))return list[i];
  for(var j=0;j<list.length;j++)if(orderIsWon(list[j]))return list[j];
  return ORDER_WON_STAGES[0]||'已签约';
}
// 展示用：历史「已取消」统一显示为「已关闭」
function orderStageLabel(stage){
  var s=String(stage==null?'':stage).trim();
  return orderIsClosed(s)?ORDER_CLOSED_STAGE:s;
}
// 只取推进态（去掉输单/关闭、去掉「赢单/输单」这类结果阶段），供订单表单阶段选择使用
function orderWonStageList(){
  var base=orderStageList(),out=[];
  for(var i=0;i<base.length;i++){
    var n=base[i];
    if(orderIsClosed(n)||orderIsResultStage(n))continue;
    if(out.indexOf(n)<0)out.push(n);
  }
  if(!out.length)out=ORDER_STAGES.slice();
  return out;
}
function orderStageList(){
  if(cfgStages&&cfgStages.length){
    var a=[];
    for(var i=0;i<cfgStages.length;i++){var n=cfgStages[i]&&cfgStages[i].stage_name;if(n&&a.indexOf(n)<0)a.push(n)}
    if(a.length)return a;
  }
  return ORDER_STAGES;
}
function buildOrderStageFilter(){
  var sel=document.getElementById('order-stage-filter');if(!sel)return;
  var cur=sel.value||'all',list=orderWonStageList();
  var html='<option value="all">全部阶段</option>';
  html+='<option value="'+ORDER_WON_FILTER+'">✅ 已赢单</option>';
  for(var i=0;i<list.length;i++)html+='<option value="'+h(list[i])+'">'+h(list[i])+'</option>';
  html+='<option value="'+ORDER_CLOSED_STAGE+'">🚫 已关闭（丢单）</option>';
  sel.innerHTML=html;
  var ok=(cur&&(cur==='all'||cur===ORDER_WON_FILTER||cur===ORDER_CLOSED_STAGE||list.indexOf(cur)>=0));
  sel.value=ok?cur:'all';
}

// ── E4 自定义标签：客户表单快捷标签 ──
var DEFAULT_TAG_SUGGESTIONS=['重点客户','长期合作','新开发','高利润','需维护','战略伙伴','年框','潜在'];
function tagSuggestionList(){
  if(cfgTags&&cfgTags.length){
    var a=[];
    for(var i=0;i<cfgTags.length;i++){
      var t=cfgTags[i],n=t&&(t.tag_name||t.name);
      if(n&&a.indexOf(n)<0)a.push(n);
    }
    if(a.length)return a;
  }
  return DEFAULT_TAG_SUGGESTIONS;
}
function renderTagSuggestions(){
  var box=document.getElementById('tag-suggestions-box');if(!box)return;
  var list=tagSuggestionList(),isCfg=!!(cfgTags&&cfgTags.length),html='';
  for(var i=0;i<list.length;i++){
    html+='<span class="tag-suggestion'+(isCfg?' tag-cfg':'')+'" onclick="addTag(\''+jsStr(list[i])+'\')">'+h(list[i])+'</span>';
  }
  box.innerHTML=html;
}

// ── E5 自定义字段：客户表单 ──
function cfFieldKey(f,i){return String((f&&(f.field_key||f.key))||('cf'+i))}
function cfFieldLabel(f,i){return String((f&&(f.label||f.field_label))||cfFieldKey(f,i))}
function cfFieldType(f){return String((f&&(f.field_type||f.type))||'text')}
function cfFieldRequired(f){return !!(f&&(f.required||f.is_required||f.is_required===1))}
function cfFieldOptions(f){
  var o=f&&f.options;
  if(typeof o==='string'){try{o=JSON.parse(o)}catch(e){o=String(o).split(',')}}
  if(!Array.isArray(o))o=[];
  return o.filter(function(x){return x!==null&&x!==undefined&&String(x).trim()!==''});
}
function renderClientCustomFields(data){
  var sec=document.getElementById('cf-client-section'),box=document.getElementById('cf-client-fields');
  if(!sec||!box)return;
  if(!cfgClientFields||!cfgClientFields.length){sec.style.display='none';box.innerHTML='';return}
  sec.style.display='';
  var html='';
  for(var i=0;i<cfgClientFields.length;i++){
    var f=cfgClientFields[i],key=cfFieldKey(f,i),label=cfFieldLabel(f,i),type=cfFieldType(f);
    var val=(data&&data[key]!=null)?data[key]:'';
    var req=cfFieldRequired(f)?'<span class="cf-req">*</span>':'';
    html+='<div class="form-group"><label>'+h(label)+req+'</label>';
    if(type==='select'){
      html+='<select class="cf-input" data-cfkey="'+h(key)+'"><option value="">请选择</option>';
      var opts=cfFieldOptions(f);
      for(var k=0;k<opts.length;k++)html+='<option value="'+h(opts[k])+'"'+(String(val)===String(opts[k])?' selected':'')+'>'+h(opts[k])+'</option>';
      html+='</select>';
    }else if(type==='textarea'){
      html+='<textarea class="cf-input" data-cfkey="'+h(key)+'">'+h(val)+'</textarea>';
    }else{
      var t=type==='number'?'number':(type==='date'?'date':'text');
      html+='<input class="cf-input" type="'+t+'" data-cfkey="'+h(key)+'" value="'+h(val)+'">';
    }
    html+='</div>';
  }
  if(!_customDataReady){
    html+='<div style="font-size:12px;color:var(--warning);line-height:1.5;padding:4px 0">⚠ 尚未启用自定义字段存储，保存时不会写入。请在 Supabase 执行 sql/custom_fields_values.sql。</div>';
  }
  box.innerHTML=html;
}
function collectClientCustomFields(){
  var out={},box=document.getElementById('cf-client-fields');
  if(!box)return out;
  var els=box.querySelectorAll('.cf-input');
  for(var i=0;i<els.length;i++)out[els[i].getAttribute('data-cfkey')]=String(els[i].value||'').trim();
  return out;
}
function validateClientCustomFields(){
  var box=document.getElementById('cf-client-fields');if(!box)return true;
  var ok=true;
  for(var i=0;i<cfgClientFields.length;i++){
    if(!cfFieldRequired(cfgClientFields[i]))continue;
    var el=box.querySelector('.cf-input[data-cfkey="'+cfFieldKey(cfgClientFields[i],i)+'"]');
    if(el&&!String(el.value||'').trim()){vfMark(el,'此项为必填');ok=false}
  }
  return ok;
}
function renderClientCustomValues(container,data){
  if(!container)return;
  if(!cfgClientFields||!cfgClientFields.length){container.innerHTML='';return}
  var rows='',any=false;
  for(var i=0;i<cfgClientFields.length;i++){
    var key=cfFieldKey(cfgClientFields[i],i);
    var v=data&&data[key];
    if(v===null||v===undefined||String(v).trim()==='')continue;
    any=true;
    rows+='<div class="cf-row"><span class="cf-k">'+h(cfFieldLabel(cfgClientFields[i],i))+'</span><span class="cf-v">'+h(v)+'</span></div>';
  }
  container.innerHTML=any?rows:'<div style="color:var(--text3);font-size:13px">暂无自定义字段内容</div>';
}

// ── E6 编号规则：新建订单自动编号 ──
function numRuleFor(entity){
  for(var i=0;i<cfgNumRules.length;i++){var r=cfgNumRules[i];if(r&&r.entity_type===entity)return r}
  return null;
}
function numRuleFormat(r,seq){
  if(!r)return '';
  var s=String(seq).padStart(parseInt(r.seq_length,10)||4,'0');
  var d='';
  if(r.date_format&&r.date_format!=='none'){
    var dt=new Date();
    var y=String(dt.getFullYear()),m=String(dt.getMonth()+1).padStart(2,'0'),dd=String(dt.getDate()).padStart(2,'0');
    if(r.date_format==='YYYY')d=y;
    else if(r.date_format==='YYYYMM')d=y+m;
    else d=y+m+dd;
  }
  return String(r.prefix||'')+(d?'-'+d:'')+'-'+s;
}
async function autoFillOrderNumber(){
  var el=document.getElementById('of-number');
  if(!el||el.value.trim())return;
  var r=numRuleFor('order');
  if(!r)return;
  var next=(parseInt(r.current_seq,10)||0)+1;
  el.value=numRuleFormat(r,next);
  var res=await callAdmin('update','numbering_rules',{payload:{current_seq:next},filters:[{col:'id',op:'eq',val:r.id}]});
  if(res&&res.error)console.error('[编号规则] 递增序号失败:',res.error);
  else r.current_seq=next;
}

// === Clients ===
async function doRefresh(){
  var btn=document.querySelector('.topbar-btn');btn.classList.add('refreshing');
  try{await loadClients();showToast('已刷新')}
  catch(e){showToast('刷新失败')}
  finally{setTimeout(function(){btn.classList.remove('refreshing')},300)}
}
let _loadClientsBusy=false;
// ── 客户页秒开：会话内缓存 + 后台静默校正 ─────────────────────────────
// 全量 clients 约 2600 行 / 5MB，contacts 约 4600 行 / 2.4MB，单次拉完要 4~5 秒；
// 以前每次点「客户」都重拉一遍并把列表换成骨架屏，所以每次都像重新加载。
// 现在把成功拉到的原始行留在内存：切回客户页先同步渲染缓存（0 延迟），
// 再后台静默拉一次校正，只在数据真的变了才重绘 —— 写操作后的刷新仍走全量，不吃缓存。
var _clientCache={at:0,raw:null,contacts:null,sig:''};
var CLIENT_CACHE_TTL=5*60*1000;   // 5 分钟内切页直接用缓存
var _clientBgRefreshing=false;

function clientRowsSig(raw,contacts){
  var r=raw||[],c=contacts||[];
  var head=r.length?String(r[0].updated_at||r[0].id||''):'';
  return r.length+'/'+c.length+'/'+head;
}

// 客户与联系人互不依赖 → 拆成两个请求并行（原来串行等，白等一倍）
async function fetchClientRows(){
  // 非管理员用 callAdmin 绕过 RLS，再前端 canAccess 过滤
  if(!isAdmin()){
    var r=await callAdmin('select','clients',{query:'*',filters:[{col:'company_id',op:'eq',val:currentCompanyId},{col:'',op:'order',val:'updated_at.desc'},{col:'',op:'limit',val:'50000'}]});
    return {data:(r&&r.data)||[],error:r&&r.error};
  }
  var res=await sb.from('clients').select('*').eq('company_id',currentCompanyId).order('updated_at',{ascending:false});
  return {data:(res&&res.data)||[],error:res&&res.error};
}
async function fetchContactRows(){
  var res=await sb.from('contacts').select('*').eq('company_id',currentCompanyId);
  return {data:(res&&res.data)||[],error:res&&res.error};
}

// 把原始行应用成全局状态并渲染。缓存路径与网络路径共用同一段逻辑，避免两套走偏。
function applyClientRows(raw,contacts,opts){
  opts=opts||{};
  var clientsData=raw||[];
  allClients=clientsData;
  if(!isAdmin()){
    var _before=allClients.length;
    allClients=allClients.filter(function(cl){return canAccess('clients',cl.id)});
    if(_before!==allClients.length)dbg('[loadClients] grants filter: '+_before+' → '+allClients.length);
  }else{
    allClients=allClients.slice();   // 与缓存数组脱钩，别处原地改动不会污染缓存
  }
  allContacts=(contacts||[]).slice();
  // 回收站：把软删除的客户分离出来，其余逻辑完全不受影响
  _softDeleteReady=false;_customDataReady=false;
  for(var _di=0;_di<allClients.length;_di++){
    if(!allClients[_di])continue;
    if(allClients[_di].deleted_at!==undefined)_softDeleteReady=true;
    if(allClients[_di].custom_data!==undefined)_customDataReady=true;
    // province 列是后加的（sql/add_client_province.sql）：存在才显示表单里的归属地区，
    // 不存在就只靠地址/名称实时解析，保存时不发这个字段，避免整条写库失败
    if(allClients[_di].province!==undefined)_provinceColReady=true;
    if(_softDeleteReady&&_customDataReady)break;
  }
  if(typeof syncProvinceField==='function')syncProvinceField();
  if(_softDeleteReady){
    var _alive=[],_trash=[];
    for(var _dj=0;_dj<allClients.length;_dj++){var _c=allClients[_dj];if(_c&&_c.deleted_at)_trash.push(_c);else _alive.push(_c)}
    allDeletedClients=_trash;
    allClients=_alive;
    allDeletedContacts=allContacts.filter(function(co){return co&&co.deleted_at});
    allContacts=allContacts.filter(function(co){return !co||!co.deleted_at});
  }else{
    allDeletedClients=[];allDeletedContacts=[];
  }
  updateRecycleBadge();
  _clientOrderCache={};       // 订单数据变了，卡片上的成交概览要重算
  buildFilterSelect();        // 客户数据变了，刷新筛选下拉的计数
  renderList();
  // 客户数据变了（含写库后刷新、企查查后台补地址后的静默校正）：地图若开着，
  // 必须按新地址重算聚合——mapRenderSide 只重绘旧快照，不会重新解析地区
  if(typeof refreshMapAfterClientChange==='function')refreshMapAfterClientChange();
  if(typeof checkBirthdayReminders==='function')checkBirthdayReminders();
}

async function _bgRefreshClients(){
  if(_clientBgRefreshing)return;
  _clientBgRefreshing=true;
  try{await loadClients({silent:true})}
  catch(e){dbg('[loadClients] bg refresh failed:',e&&e.message)}
  finally{_clientBgRefreshing=false}
}

async function loadClients(opts){
  opts=opts||{};
  var silent=!!opts.silent;
  // 切页秒开：缓存还新鲜就直接渲染，再后台校正（写操作后的刷新不传 cache，照旧全量）
  if(opts.cache&&_clientCache.raw&&(Date.now()-_clientCache.at<CLIENT_CACHE_TTL)){
    dbg('[loadClients] cache hit rows='+_clientCache.raw.length+' age='+(Date.now()-_clientCache.at)+'ms');
    applyClientRows(_clientCache.raw,_clientCache.contacts,{fromCache:true});
    if(!_loadClientsBusy&&Date.now()-_clientCache.at>15000)_bgRefreshClients();
    return;
  }
  if(_loadClientsBusy){dbg('[loadClients] skipped (busy)');return}
  _loadClientsBusy=true;
  var grid=document.getElementById('client-grid');
  var statsBar=document.getElementById('stats-bar');
  // 静默校正时绝不清空列表 —— 那一下闪骨架屏正是「每次都很慢」的观感来源
  if(!silent&&grid){grid.innerHTML=skCards(6);statsBar.innerHTML=skStatCards(3)}
  var _scrollY=window.scrollY||0;
  try{
    // clients / contacts / orders 三者互不依赖 → 一次并行，别串行等
    var out=await Promise.all([
      fetchClientRows(),
      fetchContactRows(),
      loadOrders().then(function(){return null},function(e){return e})
    ]);
    var cres=out[0],kres=out[1];
    if(cres.error){
      if(!silent&&grid){grid.innerHTML='<div class="empty"><div class="empty-icon">⚠️</div>加载失败<br><span style="font-size:12px;color:var(--text3)">'+h(cres.error.message||'')+'</span></div>';statsBar.innerHTML=''}
      return;
    }
    // 联系人拉失败不该挡住客户列表：退化成沿用上一批联系人
    if(kres.error)console.warn('[loadClients] contacts failed:',kres.error);
    var _kRows=kres.error?(allContacts||[]):kres.data;
    dbg('[loadClients] fetched '+cres.data.length+' clients / '+_kRows.length+' contacts, role='+currentCompanyRole);
    _clientCache={at:Date.now(),raw:cres.data,contacts:_kRows,sig:clientRowsSig(cres.data,_kRows)};
    applyClientRows(cres.data,_kRows,{silent:silent});
    // 静默校正后把滚动位置还原，别让用户翻到一半被弹回顶部
    if(silent&&_scrollY)try{window.scrollTo(0,_scrollY)}catch(e){}
  }catch(e){
    dbg('[loadClients] error:',e&&e.message);
    if(!silent&&grid){grid.innerHTML='<div class="empty"><div class="empty-icon">⚠️</div>加载失败</div>';statsBar.innerHTML=''}
  }
  finally{_loadClientsBusy=false;}
}

