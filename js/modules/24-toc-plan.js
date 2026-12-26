// ==========================================================================
// grsds · 24-toc-plan.js — ToC 保险业务工作计划
// 参考大型寿险公司个险营销管理思路：
//   1) 目标管理：年保费 / 年件数 / 新增客户 / 转介绍 + 每日活动量目标
//   2) 活动量管理：电话邀约、面访面谈、微信触达、计划书、转介绍、成交记录
//   3) 客户经营待办：等级经营节奏 + 生日/纪念日/保障缺口自动生成跟进建议
//   4) 经营日历：月度活动量视图
//   5) 月度营销节奏：月初启动 → 蓄客经营 → 方案促成 → 冲刺促成 → 复盘规划
// 数据存 toc_workplan（每公司一行 JSONB），表未创建时自动本机暂存。
// ==========================================================================

var TOC_PLAN_LOCAL_KEY = 'grsds_toc_workplan_';
var tocPlanData = null;
var tocPlanCloud = false;
var tocPlanLoaded = false;
var tocPlanCompany = null;
var tocPlanMonth = '';
var tocPlanActDate = '';
var tocPlanTaskView = 'pending';
var tocPlanTaskTypeFilter = 'all';
var tocPlanEditTaskId = null;
var tocPlanSaving = false;
var tocPlanSaveQueued = false;
var tocPlanSaveTimer = null;

var TOC_PLAN_TASK_TYPES = [
  {key:'call', label:'电话邀约', icon:'📞'},
  {key:'visit', label:'面访面谈', icon:'🤝'},
  {key:'plan', label:'方案设计', icon:'📝'},
  {key:'review', label:'保单检视', icon:'🔍'},
  {key:'birthday', label:'生日关怀', icon:'🎂'},
  {key:'festival', label:'节日问候', icon:'🎁'},
  {key:'renewal', label:'续期提醒', icon:'🔔'},
  {key:'referral', label:'转介绍', icon:'🔗'},
  {key:'other', label:'其他', icon:'📌'}
];
var TOC_PLAN_ACT_FIELDS = [
  {key:'calls', label:'电话邀约', unit:'通', goalKey:'dailyCalls', icon:'📞'},
  {key:'visits', label:'面访面谈', unit:'次', goalKey:'dailyVisits', icon:'🤝'},
  {key:'wechat', label:'微信触达', unit:'人', goalKey:'dailyWechat', icon:'💬'},
  {key:'proposals', label:'计划书/方案', unit:'份', goalKey:'dailyProposals', icon:'📝'},
  {key:'referrals', label:'转介绍获取', unit:'个', goalKey:'dailyReferrals', icon:'🔗'}
];
var TOC_PLAN_GOAL_FIELDS = [
  {key:'annualPremium', label:'年保费目标（元）', group:'year'},
  {key:'annualCases', label:'年签单件数目标（件）', group:'year'},
  {key:'newCustomers', label:'年新增客户目标（人）', group:'year'},
  {key:'referrals', label:'年转介绍目标（个）', group:'year'},
  {key:'dailyCalls', label:'每日电话邀约（通）', group:'day'},
  {key:'dailyVisits', label:'每日面访面谈（次）', group:'day'},
  {key:'dailyWechat', label:'每日微信触达（人）', group:'day'},
  {key:'dailyProposals', label:'每日计划书/方案（份）', group:'day'},
  {key:'dailyReferrals', label:'每日转介绍获取（个）', group:'day'}
];
var TOC_PLAN_RHYTHM = [
  {from:1, to:5, key:'start', icon:'🚀', name:'月初启动', goal:'定目标、盘名单、排计划',
   actions:['复盘上月活动量与成交数据','拆解本月保费 / 件数目标到每周','盘点 A/B 级客户名单，逐一预约本月见面','整理本月生日、纪念日与续期客户清单']},
  {from:6, to:12, key:'warm', icon:'🌱', name:'蓄客经营', goal:'扩大接触面、做需求分析',
   actions:['完成本月第一批电话邀约与面访','为 3-5 位重点客户做家庭保障检视','收集并记录转介绍名单','补全客户档案中的家庭状况与保障状况']},
  {from:13, to:20, key:'close', icon:'🎯', name:'方案促成', goal:'方案讲解、异议处理、促成签单',
   actions:['向意向客户讲解保障方案与计划书','家庭经济支柱优先配置重疾 + 医疗 + 意外','对犹豫客户做二次跟进与异议处理','促成签单并完善投保资料']},
  {from:21, to:27, key:'sprint', icon:'⚡', name:'冲刺促成', goal:'集中促成、加保与续期提醒',
   actions:['重点客户二次促成，解决最后顾虑','为已有保单客户做加保 / 家庭保障补全建议','提醒临近续期客户及时缴费','请已成交客户转介绍']},
  {from:28, to:31, key:'review', icon:'🧭', name:'复盘规划', goal:'月度复盘、更新档案、制定下月计划',
   actions:['统计本月活动量、件数与保费达成','复盘未成交客户原因，更新跟进待办','更新客户评分与档案，标记下月重点客户','制定下月目标与重点客户经营计划']}
];
var TOC_PLAN_RHYTHM_TASKS = [
  {key:'start', day:1, title:'【月初启动】复盘上月活动量与成交，拆解本月保费/件数目标，盘点 A/B 级客户并预约面谈'},
  {key:'warm', day:6, title:'【蓄客经营】完成本月第一批电话邀约与面访，为重点客户做家庭保障检视，补全客户档案'},
  {key:'close', day:13, title:'【方案促成】向意向客户讲解保障方案与计划书，跟进异议处理，推动签单'},
  {key:'sprint', day:21, title:'【冲刺促成】重点客户二次促成，加保/续期提醒，请已成交客户转介绍'},
  {key:'review', day:28, title:'【复盘规划】统计本月达成、复盘未成交客户、更新客户评分与下月计划'}
];

// ── 基础工具 ────────────────────────────────────────────────────────────
function tocPlanPad2(n){return n<10?'0'+n:''+n}
function tocPlanFmtDate(d){return d.getFullYear()+'-'+tocPlanPad2(d.getMonth()+1)+'-'+tocPlanPad2(d.getDate())}
function tocPlanToday(){return tocPlanFmtDate(new Date())}
function tocPlanNum(v){var n=Number(v);return isFinite(n)&&n>0?n:0}
function tocPlanMoney(n){
  n=Number(n)||0;
  if(n>=10000){
    var w=n/10000;
    return '¥'+(Math.abs(w-Math.round(w))<0.005?Math.round(w):w.toFixed(1))+'万';
  }
  return '¥'+Math.round(n);
}
function tocPlanPct(a,b){return b>0?Math.min(100,Math.round(a/b*100)):0}
function tocPlanDateObj(dateStr){
  var p=String(dateStr||'').split('-');
  return new Date(+p[0]||1970,(+p[1]||1)-1,+p[2]||1);
}
function tocPlanDaysBetween(from,to){
  if(!from||!to)return 0;
  return Math.round((tocPlanDateObj(to)-tocPlanDateObj(from))/86400000);
}
function tocPlanNewId(){return 't'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function tocPlanWeekRange(){
  var now=new Date(),day=(now.getDay()+6)%7;
  var mon=new Date(now.getFullYear(),now.getMonth(),now.getDate()-day);
  var sun=new Date(mon.getFullYear(),mon.getMonth(),mon.getDate()+6);
  return [tocPlanFmtDate(mon),tocPlanFmtDate(sun)];
}
function tocPlanEntry(date){
  return tocPlanData.daily[date]||{calls:0,visits:0,wechat:0,proposals:0,referrals:0,cases:0,premium:0};
}
function tocPlanRangeSum(from,to,field){
  var s=0;
  Object.keys(tocPlanData.daily||{}).forEach(function(d){
    if(d>=from&&d<=to)s+=tocPlanNum(tocPlanData.daily[d][field]);
  });
  return s;
}
function tocPlanDateRangeSum(from,to){
  var out={calls:0,visits:0,wechat:0,proposals:0,referrals:0,cases:0,premium:0,days:0};
  Object.keys(tocPlanData.daily||{}).forEach(function(d){
    if(d<from||d>to)return;
    var e=tocPlanData.daily[d]||{};
    out.days++;
    ['calls','visits','wechat','proposals','referrals','cases','premium'].forEach(function(k){out[k]+=tocPlanNum(e[k])});
  });
  return out;
}

// ── 数据模型与存取 ──────────────────────────────────────────────────────
function tocPlanDefault(){
  return {
    v:1,
    goals:{annualPremium:300000,annualCases:24,newCustomers:50,referrals:24,
      dailyCalls:5,dailyVisits:2,dailyWechat:3,dailyProposals:1,dailyReferrals:1},
    daily:{},tasks:[],dismissedAuto:[]
  };
}
function tocPlanNormalize(raw){
  var def=tocPlanDefault();
  if(!raw||typeof raw!=='object')return def;
  if(raw.goals&&typeof raw.goals==='object'){
    TOC_PLAN_GOAL_FIELDS.forEach(function(f){
      if(raw.goals[f.key]!=null&&raw.goals[f.key]!=='')def.goals[f.key]=tocPlanNum(raw.goals[f.key]);
    });
  }
  if(raw.daily&&typeof raw.daily==='object'){
    Object.keys(raw.daily).forEach(function(d){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return;
      var e=raw.daily[d]||{},o={};
      ['calls','visits','wechat','proposals','referrals','cases','premium'].forEach(function(k){o[k]=tocPlanNum(e[k])});
      if(o.calls||o.visits||o.wechat||o.proposals||o.referrals||o.cases||o.premium)def.daily[d]=o;
    });
  }
  if(Array.isArray(raw.tasks)){
    var validTypes={};TOC_PLAN_TASK_TYPES.forEach(function(t){validTypes[t.key]=1});
    def.tasks=raw.tasks.filter(function(t){return t&&typeof t==='object'}).map(function(t,i){
      return {
        id:String(t.id||('t'+Date.now().toString(36)+i+Math.random().toString(36).slice(2,5))),
        customerId:String(t.customerId||''),
        customerName:String(t.customerName||''),
        type:validTypes[t.type]?t.type:'other',
        title:String(t.title||'跟进客户'),
        date:/^\d{4}-\d{2}-\d{2}$/.test(String(t.date||''))?String(t.date):tocPlanToday(),
        note:String(t.note||''),
        done:!!t.done,
        doneAt:t.doneAt||null,
        autoKey:String(t.autoKey||''),
        auto:!!t.autoKey,
        createdAt:t.createdAt||new Date().toISOString()
      };
    });
  }
  if(Array.isArray(raw.dismissedAuto)){
    def.dismissedAuto=raw.dismissedAuto.filter(function(x){return typeof x==='string'}).slice(-300);
  }
  return def;
}
function tocPlanLocalGet(){
  try{return JSON.parse(localStorage.getItem(TOC_PLAN_LOCAL_KEY+(currentCompanyId||'0'))||'null')}catch(e){return null}
}
function tocPlanLocalSet(d){
  try{localStorage.setItem(TOC_PLAN_LOCAL_KEY+(currentCompanyId||'0'),JSON.stringify(d))}catch(e){}
}
function tocPlanIsMissingTable(err){
  return /42P01|does not exist|Could not find the table|schema cache/i.test(String((err&&err.message)||err||''));
}
function tocPlanEnter(){
  if(!currentCompanyId)return;
  if(!tocPlanLoaded||tocPlanCompany!==currentCompanyId)tocPlanLoad();
  else tocPlanRender();
}
async function tocPlanLoad(force){
  if(!currentCompanyId){tocPlanData=tocPlanDefault();tocPlanLoaded=true;tocPlanRender();return}
  if(tocPlanLoaded&&tocPlanCompany===currentCompanyId&&!force)return;
  tocPlanCompany=currentCompanyId;tocPlanLoaded=false;
  var raw=null,cloud=false,done=false;
  try{
    var r=await sb.from('toc_workplan').select('data').eq('company_id',currentCompanyId).limit(1);
    if(r.error){
      if(tocPlanIsMissingTable(r.error)){cloud=false;raw=tocPlanLocalGet();done=true}
    }else if(r.data&&r.data.length){
      cloud=true;raw=r.data[0].data;done=true;
    }
  }catch(e){
    if(tocPlanIsMissingTable(e)){cloud=false;raw=tocPlanLocalGet();done=true}
  }
  if(!done){
    // 直连无结果或失败：尝试 admin-proxy 兜底（RLS 受限 / 超管跨公司查看）
    var a=null;
    try{a=await callAdmin('select','toc_workplan',{query:'data',filters:[{col:'company_id',op:'eq',val:currentCompanyId}]});}catch(e){}
    if(a&&!a.error){
      cloud=true;
      raw=(a.data&&a.data[0])?a.data[0].data:(tocPlanLocalGet()||null);
    }else if(a&&tocPlanIsMissingTable(a.error&&a.error.message)){
      cloud=false;raw=tocPlanLocalGet();
    }else{
      cloud=false;raw=tocPlanLocalGet();
      if(a)console.warn('[tocPlanLoad] fallback local:',a.error&&a.error.message);
    }
  }
  tocPlanCloud=cloud;
  tocPlanData=tocPlanNormalize(raw);
  tocPlanLoaded=true;
  if(!tocPlanMonth)tocPlanMonth=tocPlanToday().slice(0,7);
  if(!tocPlanActDate)tocPlanActDate=tocPlanToday();
  tocPlanRender();
}
function tocPlanPersist(immediate){
  if(!tocPlanLoaded||!tocPlanData)return;
  tocPlanLocalSet(tocPlanData);
  if(!tocPlanCloud){tocPlanRenderWarnOnly();return}
  if(tocPlanSaveTimer){clearTimeout(tocPlanSaveTimer);tocPlanSaveTimer=null}
  if(immediate)tocPlanDoSave();
  else tocPlanSaveTimer=setTimeout(function(){tocPlanSaveTimer=null;tocPlanDoSave()},600);
}
async function tocPlanWriteCloud(){
  var payload={company_id:currentCompanyId,data:tocPlanData,updated_at:new Date().toISOString()};
  if(currentUser&&currentUser.id)payload.updated_by=currentUser.id;
  var ok=false,msg='';
  try{
    var r=await sb.from('toc_workplan').upsert(payload,{onConflict:'company_id'});
    if(!r.error)ok=true;else msg=String(r.error.message||'');
  }catch(e){msg=String(e.message||e)}
  if(!ok){
    try{
      var a=await callAdmin('upsert','toc_workplan',{payload:payload});
      if(a&&!a.error)ok=true;else msg=(a&&a.error&&a.error.message)||msg;
    }catch(e2){msg=msg||String(e2.message||e2)}
  }
  return {ok:ok,msg:msg};
}
async function tocPlanDoSave(){
  if(tocPlanSaving){tocPlanSaveQueued=true;return}
  tocPlanSaving=true;
  var res=await tocPlanWriteCloud();
  tocPlanSaving=false;
  if(!res.ok){showToast('工作计划保存失败：'+res.msg,'error');console.warn('[tocPlanDoSave]',res.msg)}
  if(tocPlanSaveQueued){tocPlanSaveQueued=false;tocPlanDoSave()}
}
async function tocPlanSyncCloud(){
  if(!tocPlanData)return;
  var res=await tocPlanWriteCloud();
  if(res.ok){tocPlanCloud=true;showToast('工作计划已同步到云端');tocPlanLoad(true)}
  else showToast('同步失败：'+res.msg,'error');
}
function tocPlanWarnHtml(){
  if(tocPlanCloud)return '';
  return '<div class="toc-db-warn toc-plan-warn"><div><b>⚠️ 工作计划云端表尚未创建</b>：当前数据暂存在本机浏览器（换设备不同步）。'+
    '请在 Supabase SQL Editor 执行 <code>sql/toc_workplan.sql</code>，然后点右侧按钮同步到云端。</div>'+
    '<button type="button" class="btn btn-primary" onclick="tocPlanSyncCloud()">☁ 同步到云端</button></div>';
}
function tocPlanRenderWarnOnly(){
  var el=document.getElementById('toc-plan-db-warn');
  if(el)el.innerHTML='';
  tocPlanRender();
}

// 客户档案变化后联动（由 23-toc-crm.js 的 tocRender 调用）
function tocOnCustomersChanged(){
  var pa=document.getElementById('toc-panel-analytics');
  if(pa&&!pa.classList.contains('hidden')&&typeof tocAnalyticsRender==='function')tocAnalyticsRender();
  var pp=document.getElementById('toc-panel-plan');
  if(pp&&!pp.classList.contains('hidden')&&tocPlanLoaded)tocPlanRender();
}

// ── 页面渲染 ────────────────────────────────────────────────────────────
function tocPlanRender(){
  var el=document.getElementById('toc-panel-plan');if(!el)return;
  if(!tocPlanData)return;
  el.innerHTML='<div class="toc-plan-wrap">'+
    tocPlanWarnHtml()+
    tocPlanGoalsHtml()+
    tocPlanTodayHtml()+
    tocPlanTasksHtml()+
    tocPlanCalendarHtml()+
    tocPlanRhythmHtml()+
  '</div>';
}
function tocPlanYearStats(){
  var y=String(new Date().getFullYear());
  var from=y+'-01-01',to=y+'-12-31';
  var newCust=0;
  (tocRows||[]).forEach(function(r){
    var c=String(r.created_at||r.createdAt||'').slice(0,4);
    if(c===y)newCust++;
  });
  return {
    year:y,
    premium:tocPlanRangeSum(from,to,'premium'),
    cases:tocPlanRangeSum(from,to,'cases'),
    referrals:tocPlanRangeSum(from,to,'referrals'),
    newCustomers:newCust
  };
}
function tocPlanGoalItem(label,val,goal,fmt){
  var pct=tocPlanPct(val,goal),over=goal>0&&val>=goal;
  return '<div class="toc-plan-kpi">'+
    '<div class="toc-plan-kpi-top"><span>'+label+'</span><b>'+fmt(val)+' <small>/ '+fmt(goal)+'</small></b></div>'+
    '<div class="toc-plan-bar"><i class="'+(over?'is-done':'')+'" style="width:'+pct+'%"></i></div>'+
    '<div class="toc-plan-kpi-sub">'+(goal>0?('完成 '+pct+'%'+(over?' · 已达成 🎉':' · 还差 '+fmt(Math.max(0,goal-val)))):'未设目标')+'</div>'+
  '</div>';
}
function tocPlanGoalsHtml(){
  var s=tocPlanYearStats(),g=tocPlanData.goals;
  return '<section class="toc-plan-card">'+
    '<div class="toc-plan-card-head"><h3>🎯 '+s.year+' 年度目标 <small>活动量驱动保费，过程指标决定结果指标</small></h3>'+
    '<div class="toc-plan-actions"><button type="button" class="toc-plan-mini" onclick="tocPlanOpenGoals()">✎ 设置目标</button></div></div>'+
    '<div class="toc-plan-kpis">'+
      tocPlanGoalItem('💰 年保费',s.premium,g.annualPremium,tocPlanMoney)+
      tocPlanGoalItem('📑 年签单件数',s.cases,g.annualCases,function(v){return v+' 件'})+
      tocPlanGoalItem('👤 年新增客户',s.newCustomers,g.newCustomers,function(v){return v+' 人'})+
      tocPlanGoalItem('🔗 年转介绍',s.referrals,g.referrals,function(v){return v+' 个'})+
    '</div></section>';
}
function tocPlanTodayHtml(){
  var date=tocPlanActDate||tocPlanToday();
  var e=tocPlanEntry(date);
  var today=tocPlanToday();
  var g=tocPlanData.goals;
  var wk=tocPlanWeekRange();
  var wkSum=tocPlanDateRangeSum(wk[0],wk[1]);
  var mon=date.slice(0,7);
  var monSum=tocPlanDateRangeSum(mon+'-01',mon+'-31');
  var inputs=TOC_PLAN_ACT_FIELDS.map(function(f){
    var goal=tocPlanNum(g[f.goalKey]);
    return '<label class="toc-act-item"><span class="toc-act-label">'+f.icon+' '+f.label+'</span>'+
      '<span class="toc-act-input"><input type="number" min="0" step="1" id="toc-act-'+f.key+'" value="'+(e[f.key]||'')+'" placeholder="0"><em>'+f.unit+'</em></span>'+
      '<small>'+(goal>0?('日目标 '+goal+' '+f.unit):'未设日目标')+'</small></label>';
  }).join('');
  inputs+='<label class="toc-act-item"><span class="toc-act-label">✅ 成交件数</span>'+
    '<span class="toc-act-input"><input type="number" min="0" step="1" id="toc-act-cases" value="'+(e.cases||'')+'" placeholder="0"><em>件</em></span>'+
    '<small>本月累计 '+monSum.cases+' 件</small></label>';
  inputs+='<label class="toc-act-item"><span class="toc-act-label">💰 成交保费</span>'+
    '<span class="toc-act-input"><input type="number" min="0" step="100" id="toc-act-premium" value="'+(e.premium||'')+'" placeholder="0"><em>元</em></span>'+
    '<small>本月累计 '+tocPlanMoney(monSum.premium)+'</small></label>';
  function chips(s){
    return '📞 '+s.calls+' · 🤝 '+s.visits+' · 💬 '+s.wechat+' · 📝 '+s.proposals+' · 🔗 '+s.referrals+' · ✅ '+s.cases+' 件 · 💰 '+tocPlanMoney(s.premium);
  }
  return '<section class="toc-plan-card toc-plan-today-sec">'+
    '<div class="toc-plan-card-head"><h3>📋 活动量记录 <small>每天固定动作：访量定江山</small></h3>'+
    '<div class="toc-plan-actions toc-plan-date-wrap"><button type="button" class="toc-plan-mini" onclick="tocPlanSetActDate(\''+today+'\')">回到今天</button>'+
    '<input type="date" id="toc-plan-act-date" value="'+tocEsc(date)+'" onchange="tocPlanOnActDateChange(this.value)"></div></div>'+
    '<div class="toc-act-grid">'+inputs+'</div>'+
    '<div class="toc-plan-today-foot">'+
      '<button type="button" class="btn btn-primary" onclick="tocPlanSaveToday()">💾 保存 '+(date===today?'今日':tocEsc(date))+' 记录</button>'+
      '<span class="toc-plan-save-hint">'+(date===today?'':'正在补录 '+tocEsc(date)+' 的记录；')+'保存后自动写入云端</span>'+
    '</div>'+
    '<div class="toc-plan-chips">'+
      '<span class="toc-plan-chip">🗓 本周（'+wk[0].slice(5)+'~'+wk[1].slice(5)+'）：'+chips(wkSum)+'</span>'+
      '<span class="toc-plan-chip">📅 本月（'+mon+'）：'+chips(monSum)+'</span>'+
    '</div>'+
  '</section>';
}
function tocPlanSaveToday(){
  var date=tocPlanActDate||tocPlanToday();
  var e={};
  TOC_PLAN_ACT_FIELDS.forEach(function(f){
    var el=document.getElementById('toc-act-'+f.key);
    e[f.key]=Math.floor(tocPlanNum(el?el.value:0));
  });
  e.cases=Math.floor(tocPlanNum((document.getElementById('toc-act-cases')||{}).value));
  e.premium=Math.round(tocPlanNum((document.getElementById('toc-act-premium')||{}).value));
  var any=e.calls||e.visits||e.wechat||e.proposals||e.referrals||e.cases||e.premium;
  if(any)tocPlanData.daily[date]=e;else delete tocPlanData.daily[date];
  tocPlanPersist(true);tocPlanRender();
  showToast(any?('已保存 '+date+' 活动量'):('已清空 '+date+' 记录'));
}
function tocPlanOnActDateChange(v){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v||''))return;
  tocPlanActDate=v;tocPlanMonth=v.slice(0,7);tocPlanRender();
}
function tocPlanSetActDate(ds){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(ds||''))return;
  tocPlanActDate=ds;tocPlanMonth=ds.slice(0,7);tocPlanRender();
  var el=document.querySelector('.toc-plan-today-sec');
  if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'start'});
}

// ── 客户跟进待办 ────────────────────────────────────────────────────────
function tocPlanTaskType(key){
  return TOC_PLAN_TASK_TYPES.find(function(x){return x.key===key})||TOC_PLAN_TASK_TYPES[TOC_PLAN_TASK_TYPES.length-1];
}
function tocPlanSetTaskView(v){
  tocPlanTaskView=(v==='done'||v==='all')?v:'pending';tocPlanRender();
}
function tocPlanSetTaskType(v){
  tocPlanTaskTypeFilter=v||'all';tocPlanRender();
}
function tocPlanTasksHtml(){
  var tasks=(tocPlanData.tasks||[]).slice();
  var today=tocPlanToday();
  var pending=tasks.filter(function(t){return !t.done});
  var done=tasks.filter(function(t){return t.done});
  var overdueN=pending.filter(function(t){return t.date&&t.date<today}).length;
  var todayN=pending.filter(function(t){return t.date===today}).length;
  var shown=tocPlanTaskView==='done'?done:(tocPlanTaskView==='all'?tasks:pending);
  if(tocPlanTaskTypeFilter!=='all')shown=shown.filter(function(t){return t.type===tocPlanTaskTypeFilter});
  shown.sort(function(a,b){
    if(a.done!==b.done)return a.done?1:-1;
    if(a.done)return String(b.doneAt||'').localeCompare(String(a.doneAt||''));
    return String(a.date||'').localeCompare(String(b.date||''))||String(b.createdAt||'').localeCompare(String(a.createdAt||''));
  });
  var listHtml=shown.length?shown.map(function(t){return tocPlanTaskRow(t,today)}).join(''):
    '<div class="toc-plan-empty">'+(tocPlanTaskView==='done'?'还没有已完成的待办':'暂无待办。点击「✨ 智能生成跟进建议」，按客户等级、生日、保障缺口自动安排跟进；也可以手动新增。')+'</div>';
  var typeOpts='<option value="all"'+(tocPlanTaskTypeFilter==='all'?' selected':'')+'>全部类型</option>'+
    TOC_PLAN_TASK_TYPES.map(function(x){return '<option value="'+x.key+'"'+(tocPlanTaskTypeFilter===x.key?' selected':'')+'>'+x.icon+' '+x.label+'</option>'}).join('');
  return '<section class="toc-plan-card">'+
    '<div class="toc-plan-card-head"><h3>📌 客户跟进待办 <small>待办 '+pending.length+' · 今日 '+todayN+' · 逾期 '+overdueN+'</small></h3>'+
    '<div class="toc-plan-actions">'+
      '<button type="button" class="toc-plan-mini" onclick="tocPlanOpenTask()">＋ 新增待办</button>'+
      '<button type="button" class="toc-plan-mini is-accent" onclick="tocPlanAutoTasks()">✨ 智能生成跟进建议</button>'+
    '</div></div>'+
    '<div class="toc-plan-subtabs">'+
      '<button type="button" class="toc-plan-subtab'+(tocPlanTaskView==='pending'?' active':'')+'" onclick="tocPlanSetTaskView(\'pending\')">待办 ('+pending.length+')</button>'+
      '<button type="button" class="toc-plan-subtab'+(tocPlanTaskView==='done'?' active':'')+'" onclick="tocPlanSetTaskView(\'done\')">已完成 ('+done.length+')</button>'+
      '<button type="button" class="toc-plan-subtab'+(tocPlanTaskView==='all'?' active':'')+'" onclick="tocPlanSetTaskView(\'all\')">全部 ('+tasks.length+')</button>'+
      '<select class="toc-plan-type-sel" onchange="tocPlanSetTaskType(this.value)" title="按任务类型筛选">'+typeOpts+'</select>'+
    '</div>'+
    '<div class="toc-task-list">'+listHtml+'</div>'+
  '</section>';
}
function tocPlanTaskRow(t,today){
  var ty=tocPlanTaskType(t.type);
  var overdue=!t.done&&t.date&&t.date<today;
  var dueToday=!t.done&&t.date===today;
  var diff=overdue?tocPlanDaysBetween(t.date,today):0;
  var badge='';
  if(t.done)badge='<span class="toc-task-badge is-done">已完成</span>';
  else if(overdue)badge='<span class="toc-task-badge is-overdue">逾期 '+diff+' 天</span>';
  else if(dueToday)badge='<span class="toc-task-badge is-today">今天</span>';
  var note=t.note?'<div class="toc-task-note">'+tocEsc(t.note)+'</div>':'';
  return '<div class="toc-task'+(t.done?' is-done':'')+(overdue?' is-overdue':'')+'">'+
    '<button type="button" class="toc-task-check" title="'+(t.done?'标记为未完成':'标记完成')+'" onclick="tocPlanToggleTask(\''+tocEsc(t.id)+'\')">'+(t.done?'✓':'○')+'</button>'+
    '<div class="toc-task-main" onclick="tocPlanOpenTask(\''+tocEsc(t.id)+'\')">'+
      '<div class="toc-task-title"><span class="toc-task-type">'+ty.icon+' '+tocEsc(ty.label)+'</span><span>'+tocEsc(t.title)+'</span>'+badge+'</div>'+
      '<div class="toc-task-meta">'+(t.customerName?'👤 '+tocEsc(t.customerName)+' · ':'')+(t.date?'📅 '+tocEsc(t.date):'')+(t.autoKey?' · <span class="toc-task-auto">智能建议</span>':'')+'</div>'+note+
    '</div>'+
    '<div class="toc-task-ops">'+
      '<button type="button" title="编辑" onclick="event.stopPropagation();tocPlanOpenTask(\''+tocEsc(t.id)+'\')">✏️</button>'+
      '<button type="button" title="删除" onclick="event.stopPropagation();tocPlanDeleteTask(\''+tocEsc(t.id)+'\')">✕</button>'+
    '</div>'+
  '</div>';
}
async function tocPlanToggleTask(id){
  var t=tocPlanData.tasks.find(function(x){return x.id===id});if(!t)return;
  t.done=!t.done;t.doneAt=t.done?new Date().toISOString():null;
  tocPlanPersist(true);tocPlanRender();
  showToast(t.done?'待办已完成':'已恢复为待办');
}
function tocPlanOpenTask(id){
  if(!tocPlanData)return;
  tocPlanEditTaskId=id||null;
  var t=id?tocPlanData.tasks.find(function(x){return x.id===id}):null;
  if(id&&!t){showToast('未找到该待办');return}
  var title=document.getElementById('toc-task-title');if(title)title.textContent=t?'编辑跟进待办':'新增跟进待办';
  var body=document.getElementById('toc-task-body');if(!body)return;
  var custs=(tocRows||[]).slice().sort(function(a,b){return tocCalc(b).total-tocCalc(a).total||String(a.name||'').localeCompare(String(b.name||''),'zh-CN')});
  var custOpts='<option value="">（不关联客户）</option>'+custs.map(function(r){
    var c=tocCalc(r);
    return '<option value="'+tocEsc(r.id)+'"'+((t&&t.customerId===r.id)?' selected':'')+'>'+tocEsc((r.name||'未命名')+' · '+c.grade+' · '+c.total+'分')+'</option>';
  }).join('');
  var typeOpts=TOC_PLAN_TASK_TYPES.map(function(x){
    return '<option value="'+x.key+'"'+((t&&t.type===x.key)?' selected':'')+'>'+x.icon+' '+x.label+'</option>';
  }).join('');
  body.innerHTML=
    '<div class="toc-field-grid">'+
      '<div class="toc-field"><label>关联客户</label><select id="toc-task-customer">'+custOpts+'</select></div>'+
      '<div class="toc-field"><label>任务类型</label><select id="toc-task-type">'+typeOpts+'</select></div>'+
      '<div class="toc-field"><label>计划日期</label><input id="toc-task-date" type="date" value="'+tocEsc(t&&t.date?t.date:tocPlanToday())+'"></div>'+
    '</div>'+
    '<div class="toc-field" style="margin-top:10px"><label>任务内容</label><input id="toc-task-title-input" value="'+tocEsc(t?t.title:'')+'" placeholder="留空自动生成，如：为张先生做家庭保障检视"></div>'+
    '<div class="toc-field" style="margin-top:10px"><label>备注</label><textarea id="toc-task-note" rows="3" placeholder="补充说明、客户情况、准备材料等">'+tocEsc(t?t.note:'')+'</textarea></div>';
  document.getElementById('toc-task-modal').classList.remove('hidden');
  setTimeout(function(){var e=document.getElementById('toc-task-customer');if(e&&e.focus)e.focus()},50);
}
function tocPlanCloseTask(){
  var m=document.getElementById('toc-task-modal');if(m)m.classList.add('hidden');
  tocPlanEditTaskId=null;
}
function tocPlanSaveTask(){
  if(!tocPlanData)return;
  var custId=(document.getElementById('toc-task-customer')||{}).value||'';
  var type=(document.getElementById('toc-task-type')||{}).value||'other';
  var date=(document.getElementById('toc-task-date')||{}).value||tocPlanToday();
  var titleIn=((document.getElementById('toc-task-title-input')||{}).value||'').trim();
  var note=((document.getElementById('toc-task-note')||{}).value||'').trim();
  var cust=custId?(tocRows||[]).find(function(x){return x.id===custId}):null;
  var ty=tocPlanTaskType(type);
  var title=titleIn||((cust?(cust.name||'客户')+'：':'')+ty.label);
  if(tocPlanEditTaskId){
    var t=tocPlanData.tasks.find(function(x){return x.id===tocPlanEditTaskId});
    if(t){
      t.customerId=custId;t.customerName=cust?String(cust.name||''):'';
      t.type=type;t.date=date;t.title=title;t.note=note;
    }
  }else{
    tocPlanData.tasks.unshift({
      id:tocPlanNewId(),customerId:custId,customerName:cust?String(cust.name||''):'',
      type:type,date:date,title:title,note:note,
      done:false,doneAt:null,autoKey:'',auto:false,createdAt:new Date().toISOString()
    });
  }
  tocPlanCloseTask();tocPlanPersist(true);tocPlanRender();showToast('待办已保存');
}
async function tocPlanDeleteTask(id){
  var t=(tocPlanData.tasks||[]).find(function(x){return x.id===id});if(!t)return;
  if(typeof uiConfirm==='function'){
    var ok=await uiConfirm('删除这条待办？'+(t.autoKey?'\n（自动生成的建议删除后不再重复出现）':''));
    if(!ok)return;
  }
  if(t.autoKey&&tocPlanData.dismissedAuto.indexOf(t.autoKey)<0)tocPlanData.dismissedAuto.push(t.autoKey);
  tocPlanData.tasks=tocPlanData.tasks.filter(function(x){return x.id!==id});
  tocPlanPersist(true);tocPlanRender();
}

// ── 智能跟进建议（按客户档案自动生成） ──────────────────────────────────
function tocPlanAutoCandidates(){
  var cands=[],today=tocPlanToday(),todayD=tocPlanDateObj(today);
  var y=todayD.getFullYear(),q=Math.floor(todayD.getMonth()/3)+1,h=todayD.getMonth()<6?'H1':'H2';
  var tasks=tocPlanData.tasks||[];
  var lastByCust={};
  tasks.forEach(function(t){
    if(!t.customerId||!t.done)return;
    var d=(t.doneAt?String(t.doneAt).slice(0,10):t.date)||'';
    if(d&&(!lastByCust[t.customerId]||d>lastByCust[t.customerId]))lastByCust[t.customerId]=d;
  });
  (tocRows||[]).forEach(function(r){
    var c=tocCalc(r),name=r.name||'客户';
    // 1) 生日关怀：未来 30 天内
    var bd=r.birthday;
    if(!bd&&r.id_card){var b=tocBirthdayFromIdCard(r.id_card);if(b)bd=b}
    if(bd&&/^\d{4}-\d{2}-\d{2}$/.test(bd)){
      var bm=+bd.slice(5,7),bday=+bd.slice(8,10);
      var bdDate=new Date(y,bm-1,bday);
      if(bdDate<todayD)bdDate=new Date(y+1,bm-1,bday);
      var bdiff=Math.round((bdDate-todayD)/86400000);
      if(bdiff>=0&&bdiff<=30){
        cands.push({autoKey:'bd-'+r.id+'-'+bdDate.getFullYear(),type:'birthday',date:tocPlanFmtDate(bdDate),customer:r,
          title:name+' 生日关怀（'+bm+'月'+bday+'日）',note:'提前准备生日祝福/小礼物，关心家庭近况与保障需求'});
      }
    }
    // 2) 结婚纪念日问候：未来 30 天内
    if(r.anniversary&&/^\d{4}-\d{2}-\d{2}$/.test(r.anniversary)){
      var am=+r.anniversary.slice(5,7),ad=+r.anniversary.slice(8,10);
      var anvDate=new Date(y,am-1,ad);
      if(anvDate<todayD)anvDate=new Date(y+1,am-1,ad);
      var adiff=Math.round((anvDate-todayD)/86400000);
      if(adiff>=0&&adiff<=30){
        cands.push({autoKey:'anv-'+r.id+'-'+anvDate.getFullYear(),type:'festival',date:tocPlanFmtDate(anvDate),customer:r,
          title:name+' 结婚纪念日问候（'+am+'月'+ad+'日）',note:'节日问候，维系关系温度'});
      }
    }
    // 3) 保障缺口（A/B 级重点客户）
    var pol=tocAsArray(r.policies),fam=tocAsArray(r.family_members);
    if((c.grade==='A级'||c.grade==='B级')&&!pol.length){
      cands.push({autoKey:'gap-'+r.id+'-'+y+'-Q'+q,type:'review',date:today,customer:r,
        title:name+'：保障档案空白，安排家庭保障检视',note:'客户评分 '+c.total+' 分（'+c.grade+'），尚无保单记录，优先做需求分析与基础保障规划'});
    }else if(pol.length&&fam.length){
      var insured=[];
      pol.forEach(function(p){if(p&&p.insured)insured.push(String(p.insured).trim())});
      var uncovered=fam.filter(function(f){return f&&f.name&&insured.indexOf(String(f.name).trim())<0});
      if(uncovered.length){
        cands.push({autoKey:'gapm-'+r.id+'-'+y+'-Q'+q,type:'review',date:today,customer:r,
          title:name+'：家庭成员 '+uncovered.map(function(x){return x.name}).join('、')+' 尚未出现在保单被保人中',
          note:'建议做家庭保单整理与保障缺口分析，补齐家庭成员保障'});
      }
    }
    // 4) 等级经营节奏：A 级每 30 天 / B 级每 90 天 / C 级每 180 天
    var last=lastByCust[r.id]||'';
    var cycle=c.grade==='A级'?30:(c.grade==='B级'?90:(c.grade==='C级'?180:0));
    var hasCadence=false;
    if(cycle&&(!last||tocPlanDaysBetween(last,today)>=cycle)){
      hasCadence=true;
      var key='cad-'+r.id+'-'+y+(c.grade==='A级'?('-'+tocPlanPad2(todayD.getMonth()+1)):c.grade==='B级'?('-Q'+q):('-'+h));
      cands.push({autoKey:key,type:c.grade==='A级'?'visit':'call',date:today,customer:r,
        title:name+'：'+c.grade+'客户例行回访（建议每 '+cycle+' 天一次）',
        note:last?('上次联系 '+last+'，已超过 '+cycle+' 天'):'尚无跟进记录，先电话邀约建立联系'});
    }
    // 5) 新客户首次跟进（建档 30 天内且从未跟进；已有等级回访建议的客户不重复生成）
    var created=String(r.created_at||r.createdAt||'').slice(0,10);
    if(created&&!last&&!hasCadence&&tocPlanDaysBetween(created,today)>=0&&tocPlanDaysBetween(created,today)<=30){
      cands.push({autoKey:'new-'+r.id,type:'call',date:today,customer:r,
        title:name+'：新客户首次跟进',note:'建档于 '+created+'，尽快电话/微信建立联系并补全客户档案'});
    }
    // 6) 请求转介绍（A 级且推荐能力好）
    if(c.grade==='A级'&&/很好|^好/.test(String(r.referral_ability||''))){
      cands.push({autoKey:'ref-'+r.id+'-'+y+'-'+h,type:'referral',date:today,customer:r,
        title:name+'：请求转介绍',note:'客户评分高（'+c.total+' 分）、推荐能力：'+(r.referral_ability||'')+'，合适时机请求转介绍'});
    }
  });
  return cands;
}
function tocPlanAutoTasks(){
  if(!tocPlanLoaded||!tocPlanData){showToast('工作计划加载中，请稍候');return}
  var cands=tocPlanAutoCandidates();
  var haveKey={},openType={};
  (tocPlanData.tasks||[]).forEach(function(t){
    if(t.autoKey)haveKey[t.autoKey]=1;
    if(!t.done&&t.customerId)openType[t.customerId+'|'+t.type]=1;
  });
  var dismissed={};(tocPlanData.dismissedAuto||[]).forEach(function(k){dismissed[k]=1});
  var added=0,skipped=0;
  cands.forEach(function(c){
    if(haveKey[c.autoKey]||dismissed[c.autoKey]){skipped++;return}
    if(openType[c.customer.id+'|'+c.type]){skipped++;return}
    tocPlanData.tasks.unshift({
      id:tocPlanNewId(),customerId:c.customer.id,customerName:String(c.customer.name||''),
      type:c.type,title:c.title,date:c.date,note:c.note,
      done:false,doneAt:null,autoKey:c.autoKey,auto:true,createdAt:new Date().toISOString()
    });
    haveKey[c.autoKey]=1;openType[c.customer.id+'|'+c.type]=1;added++;
  });
  if(!added){
    showToast(skipped?('暂无新的跟进建议（现有待办已覆盖 '+skipped+' 条）'):'暂无跟进建议，先完善客户档案（生日 / 评分 / 保单等）');
    return;
  }
  tocPlanPersist(true);
  tocPlanTaskView='pending';tocPlanTaskTypeFilter='all';
  tocPlanRender();
  showToast('已生成 '+added+' 条跟进建议'+(skipped?'（跳过已有 '+skipped+' 条）':''));
}

// ── 活动量日历 ──────────────────────────────────────────────────────────
function tocPlanShiftMonth(delta){
  if(delta===0){tocPlanMonth=tocPlanToday().slice(0,7);tocPlanRender();return}
  var p=(tocPlanMonth||tocPlanToday().slice(0,7)).split('-');
  var d=new Date(+p[0],+p[1]-1+delta,1);
  tocPlanMonth=d.getFullYear()+'-'+tocPlanPad2(d.getMonth()+1);
  tocPlanRender();
}
function tocPlanCalendarHtml(){
  var month=tocPlanMonth||tocPlanToday().slice(0,7);
  var p=month.split('-'),y=+p[0],m=+p[1];
  var first=new Date(y,m-1,1),startDow=(first.getDay()+6)%7;
  var daysInMonth=new Date(y,m,0).getDate();
  var today=tocPlanToday();
  var cells='';
  for(var i=0;i<startDow;i++)cells+='<div class="toc-cal-cell is-empty"></div>';
  for(var d=1;d<=daysInMonth;d++){
    var ds=month+'-'+tocPlanPad2(d);
    var e=tocPlanData.daily[ds];
    var tot=e?(e.calls+e.visits+e.wechat+e.proposals+e.referrals+e.cases):0;
    var lv=!e?0:(tot>=8?3:tot>=4?2:1);
    var mark=e?('<span class="toc-cal-sum">'+((e.visits?'访'+e.visits+' ':'')+(e.calls?'电'+e.calls+' ':'')+(e.proposals?'书'+e.proposals+' ':'')+(e.referrals?'转'+e.referrals:'')).trim()+'</span>'):'';
    var deal=(e&&(e.cases||e.premium))?'<span class="toc-cal-deal">'+(e.cases?e.cases+'件 ':'')+tocPlanMoney(e.premium)+'</span>':'';
    cells+='<button type="button" class="toc-cal-cell'+(ds===today?' is-today':'')+(ds===tocPlanActDate?' is-active':'')+(e?' has-rec lv'+lv:'')+'" onclick="tocPlanSetActDate(\''+ds+'\')">'+
      '<span class="toc-cal-day">'+d+'</span>'+mark+deal+'</button>';
  }
  var s=tocPlanDateRangeSum(month+'-01',month+'-31');
  return '<section class="toc-plan-card">'+
    '<div class="toc-plan-card-head"><h3>🗓 活动量日历 <small>点击日期可补录 / 修改当天记录</small></h3>'+
    '<div class="toc-plan-actions">'+
      '<button type="button" class="toc-plan-mini" onclick="tocPlanShiftMonth(-1)">‹ 上月</button>'+
      '<button type="button" class="toc-plan-mini" onclick="tocPlanShiftMonth(0)">本月</button>'+
      '<button type="button" class="toc-plan-mini" onclick="tocPlanShiftMonth(1)">下月 ›</button>'+
    '</div></div>'+
    '<div class="toc-plan-chips">'+
      '<span class="toc-plan-chip">📅 '+y+' 年 '+m+' 月：记录 '+s.days+' 天</span>'+
      '<span class="toc-plan-chip">📞 '+s.calls+' · 🤝 '+s.visits+' · 💬 '+s.wechat+' · 📝 '+s.proposals+' · 🔗 '+s.referrals+'</span>'+
      '<span class="toc-plan-chip">✅ 成交 '+s.cases+' 件 · 💰 '+tocPlanMoney(s.premium)+'</span>'+
    '</div>'+
    '<div class="toc-cal-grid">'+
      ['一','二','三','四','五','六','日'].map(function(x){return '<div class="toc-cal-dow">'+x+'</div>'}).join('')+
      cells+
    '</div>'+
  '</section>';
}

// ── 月度经营节奏 ────────────────────────────────────────────────────────
function tocPlanRhythmHtml(){
  var day=new Date().getDate();
  var g=tocPlanData.goals;
  var cards=TOC_PLAN_RHYTHM.map(function(p){
    var cur=day>=p.from&&day<=p.to;
    var span=p.to-p.from+1;
    var target='📞 电话 '+(tocPlanNum(g.dailyCalls)*span)+' · 🤝 面访 '+(tocPlanNum(g.dailyVisits)*span)+' · 📝 计划书 '+(tocPlanNum(g.dailyProposals)*span);
    return '<div class="toc-rhy-card'+(cur?' is-current':'')+'">'+
      '<div class="toc-rhy-head"><span class="toc-rhy-icon">'+p.icon+'</span>'+
        '<div><b>'+p.name+'</b><small>每月 '+p.from+'–'+p.to+' 日 · '+p.goal+'</small></div>'+
        (cur?'<span class="toc-rhy-now">当前阶段</span>':'')+'</div>'+
      '<ul class="toc-rhy-list">'+p.actions.map(function(a){return '<li>'+tocEsc(a)+'</li>'}).join('')+'</ul>'+
      '<div class="toc-rhy-target">阶段活动量参考：'+target+'</div>'+
    '</div>';
  }).join('');
  return '<section class="toc-plan-card">'+
    '<div class="toc-plan-card-head"><h3>🧭 月度经营节奏 <small>参考大型寿险公司个险营销：月初启动 → 蓄客 → 促成 → 冲刺 → 复盘</small></h3>'+
    '<div class="toc-plan-actions"><button type="button" class="toc-plan-mini is-accent" onclick="tocPlanAddRhythmTasks()">＋ 生成当月节奏任务</button></div></div>'+
    '<div class="toc-rhy-grid">'+cards+'</div>'+
  '</section>';
}
function tocPlanAddRhythmTasks(){
  if(!tocPlanLoaded||!tocPlanData){showToast('工作计划加载中，请稍候');return}
  var month=tocPlanToday().slice(0,7);
  var haveKey={},dismissed={};
  (tocPlanData.tasks||[]).forEach(function(t){if(t.autoKey)haveKey[t.autoKey]=1});
  (tocPlanData.dismissedAuto||[]).forEach(function(k){dismissed[k]=1});
  var added=0;
  TOC_PLAN_RHYTHM_TASKS.forEach(function(rt){
    var key='rhythm-'+month+'-'+rt.key;
    if(haveKey[key]||dismissed[key])return;
    tocPlanData.tasks.push({
      id:tocPlanNewId(),customerId:'',customerName:'',type:'other',
      title:rt.title,date:month+'-'+tocPlanPad2(rt.day),note:'',
      done:false,doneAt:null,autoKey:key,auto:true,createdAt:new Date().toISOString()
    });
    added++;
  });
  if(!added){showToast('本月节奏任务已存在，无需重复生成');return}
  tocPlanPersist(true);tocPlanRender();showToast('已生成本月 '+added+' 条经营节奏任务');
}

// ── 目标设置弹窗 ────────────────────────────────────────────────────────
function tocPlanOpenGoals(){
  if(!tocPlanData)return;
  var g=tocPlanData.goals,y=new Date().getFullYear();
  var body=document.getElementById('toc-goal-body');if(!body)return;
  function fields(group){
    return TOC_PLAN_GOAL_FIELDS.filter(function(f){return f.group===group}).map(function(f){
      return '<div class="toc-field"><label>'+tocEsc(f.label)+'</label>'+
        '<input id="toc-goal-'+f.key+'" type="number" min="0" step="'+(f.key==='annualPremium'?'1000':'1')+'" value="'+tocEsc(g[f.key])+'"></div>';
    }).join('');
  }
  body.innerHTML=
    '<div class="toc-goal-sec-title">🎯 年度目标（'+y+' 年）</div>'+
    '<div class="toc-field-grid">'+fields('year')+'</div>'+
    '<div class="toc-goal-sec-title">📋 每日活动量目标</div>'+
    '<div class="toc-field-grid">'+fields('day')+'</div>'+
    '<div class="toc-goal-hint">年度保费 / 签单件数 / 转介绍由「活动量记录」里的成交数据自动累计；新增客户按客户档案建档时间统计。</div>';
  document.getElementById('toc-goal-modal').classList.remove('hidden');
}
function tocPlanCloseGoals(){
  var m=document.getElementById('toc-goal-modal');if(m)m.classList.add('hidden');
}
function tocPlanSaveGoals(){
  if(!tocPlanData)return;
  var g={};
  TOC_PLAN_GOAL_FIELDS.forEach(function(f){
    var v=parseFloat((document.getElementById('toc-goal-'+f.key)||{}).value);
    g[f.key]=isFinite(v)&&v>0?v:0;
  });
  tocPlanData.goals=g;
  tocPlanCloseGoals();tocPlanPersist(true);tocPlanRender();showToast('目标已保存');
}
