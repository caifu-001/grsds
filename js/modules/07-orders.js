// ==========================================================================
// grsds · 07-orders.js  —  金额加密 · 订单状态 · Tab 切换 · 汇总 · 订单表单
// 源: js/app_v2.js 第 2610-4171 行（机械切片，未改一行代码）
// ==========================================================================
// === Crypto helpers (AES-GCM for amount encryption) ===
var _cryptoKey=null;
async function getCryptoKey(){
  if(_cryptoKey)return _cryptoKey;
  try{
    var enc=new TextEncoder();
    var km=await crypto.subtle.importKey('raw',enc.encode((currentUser?currentUser.id:'default')+'-crm-order-key-2026'),'PBKDF2',false,['deriveKey']);
    _cryptoKey=await crypto.subtle.deriveKey({name:'PBKDF2',salt:enc.encode('order-amount-salt'),iterations:100000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }catch(e){_cryptoKey=null}
  return _cryptoKey;
}
async function encryptAmount(amountStr){
  try{
    var key=await getCryptoKey();if(!key)return amountStr;
    var iv=crypto.getRandomValues(new Uint8Array(12));
    var ct=await crypto.subtle.encrypt({name:'AES-GCM',iv:iv},key,new TextEncoder().encode(amountStr));
    var combined=new Uint8Array(iv.length+ct.byteLength);
    combined.set(iv);combined.set(new Uint8Array(ct),iv.length);
    var bin='';for(var i=0;i<combined.length;i++)bin+=String.fromCharCode(combined[i]);
    return btoa(bin);
  }catch(e){console.error('encrypt error:',e);return amountStr}
}
async function decryptAmount(encStr){
  try{
    if(!encStr||encStr.indexOf('.')>=0)return encStr;
    var key=await getCryptoKey();if(!key)return encStr;
    var bin=atob(encStr);var data=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++)data[i]=bin.charCodeAt(i);
    var iv=data.slice(0,12),ct=data.slice(12);
    var dec=await crypto.subtle.decrypt({name:'AES-GCM',iv:iv},key,ct);
    return new TextDecoder().decode(dec);
  }catch(e){return encStr}
}

// === Order State ===
// 阶段枚举与赢/输判定见 04-client-list.js（orderStageList / orderIsWon / orderIsClosed）
var allOrders=[],orderEditId=null,orderDeleteId=null;
var orderStage='谈判中',orderClientId=null,orderClientName='';
var _orderHasWonCols=null;   // orders 表是否已有 won_date / owner_id 两列（null=未知）

// 业绩归属人：优先 owner_id，回退录单人
function orderOwnerId(o){
  if(!o)return '';
  return o.owner_id||o.user_id||'';
}

// 业绩归月用的「赢单日期」：won_date → 实际完成 → 开始日期 → 创建日期
function orderWonDate(o){
  if(!o)return '';
  var d=o.won_date||o.actual_date||o.start_date||'';
  if(!d&&o.created_at)d=String(o.created_at);
  return String(d||'').slice(0,10);
}

// 取某个月（year, month 从 1 起）内赢单的订单
function ordersWonInMonth(year,month){
  var out=[];
  for(var i=0;i<allOrders.length;i++){
    var o=allOrders[i];
    if(orderResultOf(o)!=='won')continue;
    var d=orderWonDate(o);
    if(!d)continue;
    if(parseInt(d.slice(0,4),10)!==year)continue;
    if(parseInt(d.slice(5,7),10)!==month)continue;
    out.push(o);
  }
  return out;
}

function stageClass(stage){
  if(orderIsClosed(stage))return 'stage-cancelled';
  switch(stage){
    case '已签约':return 'stage-signed';
    case '执行中':return 'stage-executing';
    case '已完成':return 'stage-completed';
    default:return 'stage-negotiating';
  }
}

function stageColor(stage){
  if(orderIsClosed(stage))return '#EF4444';
  switch(stage){
    case '谈判中':return '#F59E0B';
    case '已签约':return '#3B82F6';
    case '执行中':return '#10B981';
    case '已完成':return '#8B5CF6';
    default:return '#999';
  }
}

// === Tab Switching ===

// ============================================================
// DASHBOARD CHARTS (Chart.js)
// ============================================================
var _chartInstances={};
function _destroyChart(key){
  if(_chartInstances[key]){_chartInstances[key].destroy();_chartInstances[key]=null;}
}
function _destroyAllCharts(){
  for(var k in _chartInstances){_destroyChart(k);}
}

async function renderDashboardCharts(){
  try{
    var now=new Date();
    var thisMonth=now.getMonth();
    var thisYear=now.getFullYear();
    
    // ── 1. Revenue Trend (6-month line) ──
    var months=[];
    for(var i=5;i>=0;i--){
      var d=new Date(thisYear,thisMonth-i,1);
      months.push({year:d.getFullYear(),month:d.getMonth()+1,label:d.getMonth()+1+'月'});
    }
    var revData=[];
    await ensureOrdersLoaded();
    for(var ri=0;ri<months.length;ri++){
      var wonList=ordersWonInMonth(months[ri].year,months[ri].month);
      var sum=0;
      for(var j=0;j<wonList.length;j++)sum+=wonList[j]._amount||0;
      revData.push(sum);
    }
    _destroyChart('revenue');
    var ctx1=document.getElementById('chart-revenue-trend');
    if(ctx1){
      _chartInstances.revenue=new Chart(ctx1,{
        type:'line',
        data:{labels:months.map(function(m){return m.label}),
          datasets:[{label:'销售额',data:revData,borderColor:'#4F6EF7',backgroundColor:'rgba(79,110,247,0.08)',fill:true,tension:0.35,pointRadius:4,pointBackgroundColor:'#4F6EF7'}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{y:{ticks:{callback:function(v){return v>=10000?'¥'+(v/10000).toFixed(1)+'万':v>=1000?'¥'+(v/1000).toFixed(1)+'k':'¥'+v}}}}}});
    }

    // ── 2. Lead Distribution (horizontal bar) ──
    var stages=['new','assigned','contacted','qualified','negotiation','won','lost'];
    var stageLabels=['新线索','已分配','已联系','已确认','谈判中','赢单','输单'];
    var stageColors=['#1565C0','#1E88E5','#E65100','#2E7D32','#6B21A8','#166534','#991B1B'];
    var leadCounts=[];
    for(var si=0;si<stages.length;si++){
      var lr=await sb.from('lead_pool').select('id',{count:'exact',head:true}).eq('company_id',currentCompanyId).eq('status',stages[si]);
      leadCounts.push(lr.count||0);
    }
    _destroyChart('leadFunnel');
    var ctx2=document.getElementById('chart-lead-funnel');
    if(ctx2){
      _chartInstances.leadFunnel=new Chart(ctx2,{
        type:'bar',
        data:{labels:stageLabels,datasets:[{label:'数量',data:leadCounts,backgroundColor:stageColors,borderRadius:4}]},
        options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{x:{ticks:{stepSize:1}}}}});
    }

    // ── 3. Client Type Distribution (doughnut) ──
    var cr=await sb.from('clients').select('type').eq('company_id',currentCompanyId);
    var typeMap={};
    if(cr.data)for(var ci=0;ci<cr.data.length;ci++){var tp=cr.data[ci].type||'未分类';typeMap[tp]=(typeMap[tp]||0)+1}
    var typeLabels=Object.keys(typeMap);
    var typeValues=typeLabels.map(function(t){return typeMap[t]});
    _destroyChart('clientTypes');
    var ctx3=document.getElementById('chart-client-types');
    if(ctx3){
      _chartInstances.clientTypes=new Chart(ctx3,{
        type:'doughnut',
        data:{labels:typeLabels,datasets:[{data:typeValues,
          backgroundColor:['#4F6EF7','#10B981','#F59E0B','#EF4444','#8B5CF6','#EC4899','#06B6D4','#F97316','#84CC16','#6366F1']}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{position:'bottom',labels:{boxWidth:12,font:{size:11}}}}}});
    }

    // ── 4. Performance Comparison (this month) ──
    // Load targets if not already loaded
    if(!allTargets||!allTargets.length){
      try{var tq=await sb.from('sales_targets').select('*').eq('company_id',currentCompanyId).eq('target_year',thisYear);allTargets=tq.data||[];}catch(ee){allTargets=[];}
    }
    var actualTotal=0;
    var _pmList=ordersWonInMonth(thisYear,thisMonth+1);
    for(var pi=0;pi<_pmList.length;pi++)actualTotal+=_pmList[pi]._amount||0;
    var targetTotal2=0;
    for(var ti=0;ti<(allTargets||[]).length;ti++){
      var tt=allTargets[ti];
      if(tt.target_year===thisYear&&tt.target_month===thisMonth+1)targetTotal2+=parseFloat(tt.amount)||0;
    }
    _destroyChart('perfCompare');
    var ctx4=document.getElementById('chart-perf-compare');
    if(ctx4){
      _chartInstances.perfCompare=new Chart(ctx4,{
        type:'bar',
        data:{labels:['实际业绩','目标业绩'],datasets:[{data:[actualTotal,targetTotal2],
          backgroundColor:['#4F6EF7','rgba(79,110,247,0.2)'],borderColor:['#4F6EF7','#4F6EF7'],borderWidth:1,borderRadius:6}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{y:{ticks:{callback:function(v){return v>=10000?'¥'+(v/10000).toFixed(1)+'万':'¥'+v;}}}}}});
    }

    // ── 5. Order Status Distribution (doughnut) ──
    var thisMonthStart=new Date(thisYear,thisMonth,1).toISOString();
    var or=await sb.from('orders').select('stage').eq('company_id',currentCompanyId).gte('created_at',thisMonthStart);
    var stageMap={};var orderStages=['谈判中','已签约','执行中','已完成','已取消'];
    if(or.data)for(var oi=0;oi<or.data.length;oi++){var os=or.data[oi].stage||'未知';stageMap[os]=(stageMap[os]||0)+1}
    var osValues=orderStages.map(function(s){return stageMap[s]||0});
    _destroyChart('orderStatus');
    var ctx5=document.getElementById('chart-order-status');
    if(ctx5){
      _chartInstances.orderStatus=new Chart(ctx5,{
        type:'doughnut',
        data:{labels:orderStages,datasets:[{data:osValues,
          backgroundColor:['#3B82F6','#10B981','#8B5CF6','#F59E0B','#EF4444']}]},
        options:{responsive:true,maintainAspectRatio:false,cutout:'65%',
          plugins:{legend:{position:'bottom',labels:{boxWidth:12,font:{size:11}}}}}});
    }
  }catch(e){console.warn('Dashboard charts render failed:',e);}
}
// ============================================================
// 报表与BI分析模块 — Chart.js 升级版
// 替换原有报表 JS 函数
// ============================================================

// 报表图表实例管理
var _reportCharts={};
function _destroyReportChart(key){ if(_reportCharts[key]){_reportCharts[key].destroy();_reportCharts[key]=null;} }
function _destroyAllReportCharts(){ for(var k in _reportCharts)_destroyReportChart(k); }

// ===== Tab 切换 =====
function switchReportsTab(sub){
  // 报表中心所有面板都是深色驾驶舱：统一开时钟 + 图表深色默认值
  if(typeof cpChartTheme==='function')cpChartTheme(true);
  if(typeof cpStartClock==='function')cpStartClock();
  // 销毁当前活跃tab的所有图表实例
  _destroyAllReportCharts();
  var panels={'sales':'rp-sales-panel','clients':'rp-clients-panel','collections':'rp-collections-panel','orders':'rp-orders-panel','vendor':'rp-vendor-panel','buyer':'rp-buyer-panel','dashboard':'rp-dashboard-panel'};
  var tabs=document.querySelectorAll('#reports-tabs-bar .biz-subtab');
  for(var i=0;i<tabs.length;i++)tabs[i].classList.remove('active');
  for(var k in panels){var p=document.getElementById(panels[k]);if(p)p.classList.add('hidden');}
  var active=document.getElementById(panels[sub]);if(active)active.classList.remove('hidden');
  var idx={'sales':0,'clients':1,'collections':2,'orders':3,'vendor':4,'buyer':5,'dashboard':6};
  if(tabs[idx[sub]])tabs[idx[sub]].classList.add('active');
  if(sub==='sales')renderReportSales();
  else if(sub==='clients')renderReportClients();
  else if(sub==='collections')renderReportCollections();
  else if(sub==='orders')renderReportOrders();
  else if(sub==='vendor')renderVendorPanel();
  else if(sub==='buyer')renderBuyerPanel();
  else if(sub==='dashboard'){renderCustomDashboard();}
}

// ===== 汇总卡片数据加载 =====
function loadReportSummary(){
  var now=new Date();
  ensureOrdersLoaded().then(function(){
    var list=ordersWonInMonth(now.getFullYear(),now.getMonth()+1);
    var sum=0,completed=0;
    for(var i=0;i<list.length;i++){sum+=list[i]._amount||0;if(list[i].stage==='已完成')completed++}
    document.getElementById('rp-monthly-sales').textContent='¥'+sum.toLocaleString('zh-CN',{minimumFractionDigits:0,maximumFractionDigits:0});
    document.getElementById('rp-order-complete').textContent=completed;
  }).catch(function(){});
  var mStart=new Date(now.getFullYear(),now.getMonth(),1).toISOString();
  sb.from('clients').select('id',{count:'exact',head:true}).eq('company_id',currentCompanyId).gte('created_at',mStart).then(function(r){
    document.getElementById('rp-monthly-clients').textContent=r.count||0;
  }).catch(function(){});
  sb.from('contracts').select('total_amount').eq('company_id',currentCompanyId).not('archive_status','eq','archived').then(function(r){
    var total=0,paid=0;
    if(r.data)for(var i=0;i<r.data.length;i++){total+=parseFloat(r.data[i].total_amount)||0;}
    var rate=total>0?Math.round(paid/total*100):0;
    document.getElementById('rp-collect-rate').textContent=rate+'%';
  }).catch(function(){});
}

// 获取year/quarter筛选范围（返回月份数组）
function _getReportMonths(yearElId,quarterElId){
  var year=parseInt(document.getElementById(yearElId).value)||new Date().getFullYear();
  var quarter=parseInt(document.getElementById(quarterElId||'').value)||0;
  var months=[];
  var startM=1,endM=12;
  if(quarter>0){startM=(quarter-1)*3+1;endM=Math.min(startM+2,12);}
  for(var m=startM;m<=endM;m++){
    months.push({month:m,label:year+'年'+m+'月',shortLabel:m+'月',start:new Date(year,m-1,1).toISOString(),end:new Date(year,m,0,23,59,59).toISOString()});
  }
  return {year:year,months:months};
}

// 初始化year选择器
function _initYearSelector(elId,year){
  var sy=document.getElementById(elId);
  if(!sy.options.length){
    var cy=new Date().getFullYear();
    for(var y=cy-3;y<=cy;y++){var o=document.createElement('option');o.value=y;o.textContent=y+'年';if(y===year)o.selected=true;sy.appendChild(o);}
  }
}

// 构建Supabase查询（超管绕过company_id过滤）
function _reportQuery(table){
  var q=sb.from(table).select('*');
  if(!isSuperAdmin)q=q.eq('company_id',currentCompanyId);
  return q;
}

// ============================================================
// 📈 销售报表
// ============================================================
async function renderReportSales(){
  _destroyAllReportCharts();
  var sel=_getReportMonths('rp-sales-year','rp-sales-quarter');
  _initYearSelector('rp-sales-year',sel.year);
  await Promise.all([
    renderSalesFunnel(sel.year),
    renderWinRate(sel),
    renderDealCycle(sel),
    renderAvgDealPrice(sel),
    renderRegionalPerf(sel.year)
  ]);
}

async function renderSalesFunnel(year){
  try{
    var yStart=new Date(year,0,1).toISOString();
    var yEnd=new Date(year,11,31,23,59,59).toISOString();
    var stages=['new','assigned','contacted','qualified','negotiation','won','lost'];
    var stageLabels=['新线索','已分配','已联系','已确认','谈判中','赢单','输单'];
    var stageColors=['#1565C0','#1E88E5','#E65100','#2E7D32','#6B21A8','#166534','#991B1B'];
    var counts=[];
    for(var si=0;si<stages.length;si++){
      var r=await _reportQuery('lead_pool').eq('status',stages[si]).gte('created_at',yStart).lte('created_at',yEnd);
      counts.push((r.data||[]).length);
    }
    _destroyReportChart('salesFunnel');
    var ctx=document.getElementById('rp-sales-salesFunnel');
    if(ctx){
      _reportCharts.salesFunnel=new Chart(ctx,{type:'bar',
        data:{labels:stageLabels,datasets:[{label:'线索数',data:counts,backgroundColor:stageColors,borderRadius:4}]},
        options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{x:{ticks:{stepSize:Math.max(1,Math.ceil(Math.max.apply(null,counts)/6))}}}}});
    }
  }catch(e){console.warn('renderSalesFunnel failed:',e);}
}

async function renderWinRate(sel){
  try{
    var labels=[],rates=[];
    for(var mi=0;mi<sel.months.length;mi++){
      var mo=sel.months[mi];
      var won=await _reportQuery('lead_pool').eq('status','won').gte('created_at',mo.start).lte('created_at',mo.end);
      var lost=await _reportQuery('lead_pool').eq('status','lost').gte('created_at',mo.start).lte('created_at',mo.end);
      var w=(won.data||[]).length,l=(lost.data||[]).length;
      var total=w+l;
      labels.push(mo.shortLabel);
      rates.push(total>0?Math.round(w/total*100):0);
    }
    _destroyReportChart('winRate');
    var ctx=document.getElementById('rp-sales-winRate');
    if(ctx){
      _reportCharts.winRate=new Chart(ctx,{type:'line',
        data:{labels:labels,datasets:[{label:'赢单率(%)',data:rates,borderColor:'#10B981',backgroundColor:'rgba(16,185,129,0.1)',fill:true,tension:0.35,pointRadius:3,pointBackgroundColor:'#10B981'}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{y:{min:0,max:100,ticks:{callback:function(v){return v+'%'}}}}}});
    }
  }catch(e){console.warn('renderWinRate failed:',e);}
}

async function renderDealCycle(sel){
  try{
    var labels=[],cycles=[];
    for(var mi=0;mi<sel.months.length;mi++){
      var mo=sel.months[mi];
      var r=await _reportQuery('orders').select('created_at,updated_at').eq('stage','已完成').gte('created_at',mo.start).lte('created_at',mo.end);
      var totalDays=0,count=0;
      if(r.data)for(var i=0;i<r.data.length;i++){
        var c=new Date(r.data[i].created_at);
        var u=r.data[i].updated_at?new Date(r.data[i].updated_at):new Date();
        var days=Math.round((u-c)/(1000*60*60*24));
        if(days>=0){totalDays+=days;count++;}
      }
      labels.push(mo.shortLabel);
      cycles.push(count>0?Math.round(totalDays/count):0);
    }
    _destroyReportChart('dealCycle');
    var ctx=document.getElementById('rp-sales-dealCycle');
    if(ctx){
      _reportCharts.dealCycle=new Chart(ctx,{type:'bar',
        data:{labels:labels,datasets:[{label:'平均成单天数',data:cycles,backgroundColor:'#8B5CF6',borderRadius:4}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{y:{ticks:{callback:function(v){return v+'天'}}}}}});
    }
  }catch(e){console.warn('renderDealCycle failed:',e);}
}

async function renderAvgDealPrice(sel){
  try{
    await ensureOrdersLoaded();
    var labels=[],prices=[];
    for(var mi=0;mi<sel.months.length;mi++){
      var mo=sel.months[mi];
      var list=ordersWonInMonth(sel.year,mo.month);
      var total=0,count=list.length;
      for(var i=0;i<list.length;i++)total+=list[i]._amount||0;
      labels.push(mo.shortLabel);
      prices.push(count>0?Math.round(total/count):0);
    }
    _destroyReportChart('avgDealPrice');
    var ctx=document.getElementById('rp-sales-avgDealPrice');
    if(ctx){
      _reportCharts.avgDealPrice=new Chart(ctx,{type:'line',
        data:{labels:labels,datasets:[{label:'成交均价',data:prices,borderColor:'#F59E0B',backgroundColor:'rgba(245,158,11,0.1)',fill:true,tension:0.35,pointRadius:3,pointBackgroundColor:'#F59E0B'}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{y:{ticks:{callback:function(v){return v>=10000?'¥'+(v/10000).toFixed(1)+'万':'¥'+v;}}}}}});
    }
  }catch(e){console.warn('renderAvgDealPrice failed:',e);}
}

async function renderRegionalPerf(year){
  try{
    var yStart=new Date(year,0,1).toISOString();
    var yEnd=new Date(year,11,31,23,59,59).toISOString();
    var r=await _reportQuery('clients').select('name,address,province').gte('created_at',yStart).lte('created_at',yEnd);
    if(r&&r.error)r=await _reportQuery('clients').select('name,address').gte('created_at',yStart).lte('created_at',yEnd);
    var regionMap={};
    if(r.data)for(var i=0;i<r.data.length;i++){var p=provOfClient(r.data[i])||'未知';regionMap[p]=(regionMap[p]||0)+1;}
    var labels=Object.keys(regionMap).sort(function(a,b){return regionMap[b]-regionMap[a];});
    var values=labels.map(function(k){return regionMap[k];});
    var regionColors=['#4F6EF7','#10B981','#F59E0B','#EF4444','#8B5CF6','#EC4899','#06B6D4','#F97316','#84CC16','#6366F1','#A855F7','#14B8A6'];
    _destroyReportChart('regionalPerf');
    var ctx=document.getElementById('rp-sales-regionalPerf');
    if(ctx){
      _reportCharts.regionalPerf=new Chart(ctx,{type:'doughnut',
        data:{labels:labels.slice(0,12),datasets:[{data:values.slice(0,12),backgroundColor:regionColors.slice(0,Math.min(labels.length,12))}]},
        options:{responsive:true,maintainAspectRatio:false,cutout:'60%',
          plugins:{legend:{position:'bottom',labels:{boxWidth:10,font:{size:10},padding:8}}}}});
    }
  }catch(e){console.warn('renderRegionalPerf failed:',e);}
}

// ============================================================
// 👥 客户分析
// ============================================================
async function renderReportClients(){
  _destroyAllReportCharts();
  var sel=_getReportMonths('rp-clients-year','rp-clients-quarter');
  _initYearSelector('rp-clients-year',sel.year);
  await Promise.all([
    renderNewClientsTrend(sel),
    renderChurnAnalysis(sel),
    renderRepurchaseRate(sel),
    renderRFMAnalysis(),
    renderChannelAnalysis(sel)
  ]);
}

async function renderNewClientsTrend(sel){
  try{
    var labels=[],counts=[];
    for(var mi=0;mi<sel.months.length;mi++){
      var mo=sel.months[mi];
      var r=await _reportQuery('clients').select('id',{count:'exact',head:true}).gte('created_at',mo.start).lte('created_at',mo.end);
      labels.push(mo.shortLabel);
      counts.push(r.count||0);
    }
    _destroyReportChart('newClientsTrend');
    var ctx=document.getElementById('rp-clients-newClientsTrend');
    if(ctx){
      _reportCharts.newClientsTrend=new Chart(ctx,{type:'line',
        data:{labels:labels,datasets:[{label:'新增客户',data:counts,borderColor:'#10B981',backgroundColor:'rgba(16,185,129,0.1)',fill:true,tension:0.35,pointRadius:3,pointBackgroundColor:'#10B981'}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{y:{ticks:{stepSize:Math.max(1,Math.ceil(Math.max.apply(null,counts.concat([1]))/6))}}}}});
    }
  }catch(e){console.warn('renderNewClientsTrend failed:',e);}
}

async function renderChurnAnalysis(sel){
  try{
    // 流失定义：该月之前3个月有订单但该月及之后无新订单的客户数
    var labels=[],churnCounts=[];
    for(var mi=0;mi<sel.months.length;mi++){
      var mo=sel.months[mi];
      // 本月有订单的客户
      var activeR=await _reportQuery('orders').select('client_id').gte('created_at',mo.start).lte('created_at',mo.end);
      var activeSet={};if(activeR.data)for(var ai=0;ai<activeR.data.length;ai++)activeSet[activeR.data[ai].client_id]=true;
      // 过去3个月有订单的客户
      var threeMonthsAgo=new Date(sel.year,mo.month-4,1).toISOString();
      var prevR=await _reportQuery('orders').select('client_id').gte('created_at',threeMonthsAgo).lte('created_at',mo.end);
      var prevSet={};if(prevR.data)for(var pi=0;pi<prevR.data.length;pi++)prevSet[prevR.data[pi].client_id]=true;
      // 流失 = 过去3个月有但本月无
      var churn=0;
      for(var cid in prevSet){if(!activeSet[cid])churn++;}
      labels.push(mo.shortLabel);
      churnCounts.push(churn);
    }
    _destroyReportChart('churnAnalysis');
    var ctx=document.getElementById('rp-clients-churnAnalysis');
    if(ctx){
      _reportCharts.churnAnalysis=new Chart(ctx,{type:'bar',
        data:{labels:labels,datasets:[{label:'流失客户数',data:churnCounts,backgroundColor:'#EF4444',borderRadius:4}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{y:{ticks:{stepSize:Math.max(1,Math.ceil(Math.max.apply(null,churnCounts.concat([1]))/6))}}}}});
    }
  }catch(e){console.warn('renderChurnAnalysis failed:',e);}
}

async function renderRepurchaseRate(sel){
  try{
    var labels=[],rates=[];
    for(var mi=0;mi<sel.months.length;mi++){
      var mo=sel.months[mi];
      var r=await _reportQuery('orders').select('client_id').gte('created_at',mo.start).lte('created_at',mo.end);
      var clientOrders={};var repurchase=0,totalClients=0;
      if(r.data){
        for(var i=0;i<r.data.length;i++){var cid=r.data[i].client_id;clientOrders[cid]=(clientOrders[cid]||0)+1;}
        totalClients=Object.keys(clientOrders).length;
        for(var k in clientOrders){if(clientOrders[k]>=2)repurchase++;}
      }
      labels.push(mo.shortLabel);
      rates.push(totalClients>0?Math.round(repurchase/totalClients*100):0);
    }
    // 更新指标卡
    var lastRate=rates.length>0?rates[rates.length-1]:0;
    var metricEl=document.getElementById('rp-clients-repurchaseMetric');
    if(metricEl)metricEl.textContent=lastRate+'%';
    _destroyReportChart('repurchaseRate');
    var ctx=document.getElementById('rp-clients-repurchaseRate');
    if(ctx){
      _reportCharts.repurchaseRate=new Chart(ctx,{type:'line',
        data:{labels:labels,datasets:[{label:'复购率(%)',data:rates,borderColor:'#8B5CF6',backgroundColor:'rgba(139,92,246,0.1)',fill:true,tension:0.35,pointRadius:3,pointBackgroundColor:'#8B5CF6'}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{y:{min:0,max:100,ticks:{callback:function(v){return v+'%'}}}}}});
    }
  }catch(e){console.warn('renderRepurchaseRate failed:',e);}
}

async function renderRFMAnalysis(){
  try{
    var now=new Date();
    // 获取所有订单（不限时间）
    var r=await _reportQuery('orders').select('client_id,amount,created_at');
    if(!r.data||!r.data.length){document.getElementById('rp-clients-rfmTable').querySelector('tbody').innerHTML='<tr><td colspan="5" style="text-align:center;color:var(--text3)">暂无数据</td></tr>';return;}
    // 获取客户名称映射
    var cr=await _reportQuery('clients').select('id,name');
    var clientNames={};if(cr.data)for(var ci=0;ci<cr.data.length;ci++)clientNames[cr.data[ci].id]=cr.data[ci].name||'未知';
    // 按客户聚合
    var rfm={};
    for(var i=0;i<r.data.length;i++){
      var o=r.data[i];var cid=o.client_id;if(!cid)continue;
      if(!rfm[cid])rfm[cid]={clientId:cid,recency:99999,frequency:0,monetary:0};
      var days=(now-new Date(o.created_at))/(1000*60*60*24);
      if(days<rfm[cid].recency)rfm[cid].recency=Math.round(days);
      rfm[cid].frequency++;
      rfm[cid].monetary+=parseFloat(o.amount)||0;
    }
    // 计算RFM评分（1-5分）
    var arr=Object.values(rfm);
    arr.sort(function(a,b){return a.recency-b.recency;});for(var ri=0;ri<arr.length;ri++)arr[ri].r=Math.ceil((ri+1)/arr.length*5);
    arr.sort(function(a,b){return a.frequency-b.frequency;});for(var fi=0;fi<arr.length;fi++)arr[fi].f=Math.ceil((fi+1)/arr.length*5);
    arr.sort(function(a,b){return a.monetary-b.monetary;});for(var mi=0;mi<arr.length;mi++)arr[mi].m=Math.ceil((mi+1)/arr.length*5);
    // 按R+F+M总分排序,取Top20
    arr.sort(function(a,b){return (b.r+b.f+b.m)-(a.r+a.f+a.m);});
    var top=arr.slice(0,20);
    var tbody=document.getElementById('rp-clients-rfmTable').querySelector('tbody');
    var html='';
    for(var ti=0;ti<top.length;ti++){
      var tr=top[ti];
      html+='<tr><td>'+escHtml(clientNames[tr.clientId]||'客户#'+tr.clientId)+'</td><td>'+tr.recency+'</td><td>'+tr.frequency+'</td><td>¥'+tr.monetary.toLocaleString('zh-CN',{minimumFractionDigits:0,maximumFractionDigits:0})+'</td><td style="font-weight:700;color:'+(tr.r+tr.f+tr.m>=12?'#10B981':tr.r+tr.f+tr.m>=8?'#F59E0B':'#EF4444')+'">'+(tr.r+tr.f+tr.m)+'分</td></tr>';
    }
    tbody.innerHTML=html;
  }catch(e){console.warn('renderRFMAnalysis failed:',e);}
}

async function renderChannelAnalysis(sel){
  try{
    var start=sel.months[0].start,end=sel.months[sel.months.length-1].end;
    var r=await _reportQuery('lead_pool').select('source').gte('created_at',start).lte('created_at',end);
    var sourceMap={};
    if(r.data)for(var i=0;i<r.data.length;i++){var s=r.data[i].source||'未知';sourceMap[s]=(sourceMap[s]||0)+1;}
    var labels=Object.keys(sourceMap);
    var values=labels.map(function(k){return sourceMap[k];});
    var colors=['#4F6EF7','#10B981','#F59E0B','#EF4444','#8B5CF6','#EC4899','#06B6D4','#F97316'];
    _destroyReportChart('channelAnalysis');
    var ctx=document.getElementById('rp-clients-channelAnalysis');
    if(ctx){
      _reportCharts.channelAnalysis=new Chart(ctx,{type:'doughnut',
        data:{labels:labels,datasets:[{data:values,backgroundColor:colors.slice(0,labels.length)}]},
        options:{responsive:true,maintainAspectRatio:false,cutout:'60%',
          plugins:{legend:{position:'bottom',labels:{boxWidth:10,font:{size:10},padding:8}}}}});
    }
  }catch(e){console.warn('renderChannelAnalysis failed:',e);}
}

// ============================================================
// 💳 回款分析
// ============================================================
async function renderReportCollections(){
  _destroyAllReportCharts();
  var sel=_getReportMonths('rp-collections-year','rp-collections-quarter');
  _initYearSelector('rp-collections-year',sel.year);
  await Promise.all([
    renderARAging(sel.year),
    renderPaymentTrend(sel),
    renderContractStats(sel),
    renderBadDebt()
  ]);
}

async function renderARAging(year){
  try{
    var yStart=new Date(year,0,1).toISOString();
    var yEnd=new Date(year,11,31,23,59,59).toISOString();
    var now=new Date();
    var r=await _reportQuery('contracts').select('total_amount,end_date').not('archive_status','eq','archived').gte('created_at',yStart).lte('created_at',yEnd);
    // 按账龄分组：未到期、1-30天、31-60天、61-90天、90天+
    var aging={unexpired:0,days30:0,days60:0,days90:0,over90:0};
    if(r.data)for(var i=0;i<r.data.length;i++){
      var unpaid=parseFloat(r.data[i].total_amount)||0;
      var due=r.data[i].end_date?new Date(r.data[i].end_date):now;
      var overdue=(now-due)/(1000*60*60*24);
      if(overdue<=0)aging.unexpired+=unpaid;
      else if(overdue<=30)aging.days30+=unpaid;
      else if(overdue<=60)aging.days60+=unpaid;
      else if(overdue<=90)aging.days90+=unpaid;
      else aging.over90+=unpaid;
    }
    _destroyReportChart('ARAging');
    var ctx=document.getElementById('rp-collections-ARAging');
    if(ctx){
      _reportCharts.ARAging=new Chart(ctx,{type:'bar',
        data:{labels:['未到期','1-30天','31-60天','61-90天','90天以上'],datasets:[
          {label:'未到期',data:[aging.unexpired,0,0,0,0],backgroundColor:'#10B981',borderRadius:4},
          {label:'1-30天',data:[0,aging.days30,0,0,0],backgroundColor:'#F59E0B',borderRadius:4},
          {label:'31-60天',data:[0,0,aging.days60,0,0],backgroundColor:'#F97316',borderRadius:4},
          {label:'61-90天',data:[0,0,0,aging.days90,0],backgroundColor:'#EF4444',borderRadius:4},
          {label:'90天以上',data:[0,0,0,0,aging.over90],backgroundColor:'#991B1B',borderRadius:4}
        ]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{position:'bottom',labels:{boxWidth:10,font:{size:9},padding:6}}},
          scales:{x:{stacked:true},y:{stacked:true,ticks:{callback:function(v){return v>=10000?'¥'+(v/10000).toFixed(1)+'万':'¥'+v;}}}}}});
    }
  }catch(e){console.warn('renderARAging failed:',e);}
}

async function renderPaymentTrend(sel){
  try{
    var labels=[],amounts=[];
    for(var mi=0;mi<sel.months.length;mi++){
      var mo=sel.months[mi];
      var r=await _reportQuery('payments').select('amount').gte('payment_date',mo.start).lte('payment_date',mo.end);
      var sum=0;if(r.data)for(var i=0;i<r.data.length;i++)sum+=parseFloat(r.data[i].amount)||0;
      labels.push(mo.shortLabel);
      amounts.push(sum);
    }
    _destroyReportChart('paymentTrend');
    var ctx=document.getElementById('rp-collections-paymentTrend');
    if(ctx){
      _reportCharts.paymentTrend=new Chart(ctx,{type:'line',
        data:{labels:labels,datasets:[{label:'回款金额',data:amounts,borderColor:'#10B981',backgroundColor:'rgba(16,185,129,0.1)',fill:true,tension:0.35,pointRadius:3,pointBackgroundColor:'#10B981'}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false}},
          scales:{y:{ticks:{callback:function(v){return v>=10000?'¥'+(v/10000).toFixed(1)+'万':'¥'+v;}}}}}});
    }
  }catch(e){console.warn('renderPaymentTrend failed:',e);}
}

async function renderContractStats(sel){
  try{
    var labels=[],totals=[],paids=[];
    for(var mi=0;mi<sel.months.length;mi++){
      var mo=sel.months[mi];
      var r=await _reportQuery('contracts').select('total_amount').gte('created_at',mo.start).lte('created_at',mo.end);
      var total=0,paid=0;
      if(r.data)for(var i=0;i<r.data.length;i++){total+=parseFloat(r.data[i].total_amount)||0;}
      labels.push(mo.shortLabel);
      totals.push(total);paids.push(paid);
    }
    _destroyReportChart('contractStats');
    var ctx=document.getElementById('rp-collections-contractStats');
    if(ctx){
      _reportCharts.contractStats=new Chart(ctx,{type:'bar',
        data:{labels:labels,datasets:[
          {label:'合同总金额',data:totals,backgroundColor:'#4F6EF7',borderRadius:4},
          {label:'已回款金额',data:paids,backgroundColor:'#10B981',borderRadius:4}
        ]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{position:'bottom',labels:{boxWidth:10,font:{size:9},padding:6}}},
          scales:{y:{ticks:{callback:function(v){return v>=10000?'¥'+(v/10000).toFixed(1)+'万':'¥'+v;}}}}}});
    }
  }catch(e){console.warn('renderContractStats failed:',e);}
}

async function renderBadDebt(){
  try{
    var now=new Date();
    var r=await _reportQuery('contracts').select('id,total_amount,end_date').not('archive_status','eq','archived').not('status','eq','completed');
    if(!r.data||!r.data.length){document.getElementById('rp-collections-badDebtTable').querySelector('tbody').innerHTML='<tr><td colspan="6" style="text-align:center;color:var(--text3)">暂无超期合同</td></tr>';return;}
    // 筛选超期且未完成
    var badList=[];
    for(var i=0;i<r.data.length;i++){
      var c=r.data[i];
      var unpaid=parseFloat(c.total_amount)||0;
      var due=c.end_date?new Date(c.end_date):null;
      if(!due)continue;
      var overdue=Math.round((now-due)/(1000*60*60*24));
      if(overdue<=0)continue;
      badList.push({id:c.id,total:parseFloat(c.total_amount)||0,paid:0,unpaid:unpaid,dueDate:due.toLocaleDateString('zh-CN'),overdueDays:overdue});
    }
    badList.sort(function(a,b){return b.overdueDays-a.overdueDays;});
    var tbody=document.getElementById('rp-collections-badDebtTable').querySelector('tbody');
    if(!badList.length){tbody.innerHTML='<tr><td colspan="6" style="text-align:center;color:var(--text3)">暂无超期合同</td></tr>';return;}
    var html='';
    for(var bi=0;bi<badList.length;bi++){
      var b=badList[bi];
      html+='<tr><td>合同#'+b.id+'</td><td>'+b.dueDate+'</td><td>¥'+b.total.toLocaleString('zh-CN',{minimumFractionDigits:0,maximumFractionDigits:0})+'</td><td style="color:#10B981">¥'+b.paid.toLocaleString('zh-CN',{minimumFractionDigits:0,maximumFractionDigits:0})+'</td><td style="color:#EF4444">¥'+b.unpaid.toLocaleString('zh-CN',{minimumFractionDigits:0,maximumFractionDigits:0})+'</td><td style="color:#EF4444;font-weight:700">'+b.overdueDays+'天</td></tr>';
    }
    tbody.innerHTML=html;
  }catch(e){console.warn('renderBadDebt failed:',e);}
}

// ============================================================
// 📦 订单统计（Chart.js升级版）
// ============================================================
async function renderReportOrders(){
  _destroyAllReportCharts();
  var sel=_getReportMonths('rp-orders-year','rp-orders-quarter');
  _initYearSelector('rp-orders-year',sel.year);
  var labels=[],totals=[],completed=[],cancelled=[],rates=[];
  for(var mi=0;mi<sel.months.length;mi++){
    var mo=sel.months[mi];
    var r=await _reportQuery('orders').select('stage').gte('created_at',mo.start).lte('created_at',mo.end);
    var total=0,cmp=0,can=0;
    if(r.data)for(var i=0;i<r.data.length;i++){total++;if(r.data[i].stage==='已完成')cmp++;if(r.data[i].stage==='已取消')can++;}
    labels.push(mo.shortLabel);
    totals.push(total);completed.push(cmp);cancelled.push(can);
    rates.push(total>0?Math.round(cmp/total*100):0);
  }
  // 柱状图：月度订单量
  _destroyReportChart('monthlyOrders');
  var ctx1=document.getElementById('rp-orders-monthlyOrders');
  if(ctx1){
    _reportCharts.monthlyOrders=new Chart(ctx1,{type:'bar',
      data:{labels:labels,datasets:[
        {label:'订单总数',data:totals,backgroundColor:'#4F6EF7',borderRadius:4},
        {label:'已完成',data:completed,backgroundColor:'#10B981',borderRadius:4},
        {label:'已取消',data:cancelled,backgroundColor:'#EF4444',borderRadius:4}
      ]},
      options:{responsive:true,maintainAspectRatio:false,
        plugins:{legend:{position:'bottom',labels:{boxWidth:10,font:{size:9},padding:6}}},
        scales:{y:{ticks:{stepSize:Math.max(1,Math.ceil(Math.max.apply(null,totals.concat([1]))/6))}}}}});
  }
  // 折线图：完成率
  _destroyReportChart('completeRate');
  var ctx2=document.getElementById('rp-orders-completeRate');
  if(ctx2){
    _reportCharts.completeRate=new Chart(ctx2,{type:'line',
      data:{labels:labels,datasets:[{label:'完成率(%)',data:rates,borderColor:'#10B981',backgroundColor:'rgba(16,185,129,0.1)',fill:true,tension:0.35,pointRadius:3,pointBackgroundColor:'#10B981'}]},
      options:{responsive:true,maintainAspectRatio:false,
        plugins:{legend:{display:false}},
        scales:{y:{min:0,max:100,ticks:{callback:function(v){return v+'%'}}}}}});
  }
  // 明细表
  var tbody=document.getElementById('rp-orders-detailTable').querySelector('tbody');
  var thtml='';
  for(var ti=0;ti<labels.length;ti++){
    thtml+='<tr><td>'+labels[ti]+'</td><td>'+totals[ti]+'</td><td style="color:#10B981">'+completed[ti]+'</td><td style="color:#EF4444">'+cancelled[ti]+'</td><td>'+rates[ti]+'%</td></tr>';
  }
  tbody.innerHTML=thtml;
}

// ============================================================
// ⚙️ 自定义仪表盘
// ============================================================
var _currentDashboardId=null;
var _currentDashboardCards=[];

async function renderCustomDashboard(){
  _destroyAllReportCharts();
  await loadDashboardList();
  var sel=document.getElementById('rp-dashboard-selector');
  var dashId=sel.value;
  _currentDashboardId=dashId||null;
  _currentDashboardCards=[];
  if(!dashId){
    document.getElementById('rp-dashboard-title').value='我的仪表盘';
    document.getElementById('rp-dashboard-scope').value='personal';
    document.getElementById('rp-dashboard-grid').innerHTML='<div style="text-align:center;color:var(--text3);padding:60px 0;grid-column:1/-1">点击「添加卡片」开始构建你的仪表盘</div>';
    return;
  }
  try{
    var r=await sb.from('custom_dashboards').select('*').eq('id',parseInt(dashId)).single();
    if(!r.data)return;
    document.getElementById('rp-dashboard-title').value=r.data.title||'我的仪表盘';
    document.getElementById('rp-dashboard-scope').value=r.data.scope||'personal';
    var layout=r.data.layout||[];
    if(typeof layout==='string')layout=JSON.parse(layout);
    _currentDashboardCards=layout;
    var grid=document.getElementById('rp-dashboard-grid');
    if(!layout.length){grid.innerHTML='<div style="text-align:center;color:var(--text3);padding:60px 0;grid-column:1/-1">仪表盘为空，点击「添加卡片」添加图表</div>';return;}
    grid.innerHTML='';
    for(var ci=0;ci<layout.length;ci++){
      var card=layout[ci];
      var cardEl=document.createElement('div');
      cardEl.className='report-chart';
      cardEl.id='rp-dash-card-'+ci;
      cardEl.style.position='relative';
      cardEl.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span style="font-weight:600;font-size:12px">'+escHtml(card.title||'图表')+'</span><button style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:14px;padding:0 4px" onclick="removeDashboardCard('+ci+')" title="删除">✕</button></div><canvas id="rp-dash-canvas-'+ci+'" style="max-height:260px"></canvas>';
      grid.appendChild(cardEl);
      renderDashboardCard(card,document.getElementById('rp-dash-canvas-'+ci),ci);
    }
  }catch(e){console.warn('renderCustomDashboard failed:',e);}
}

async function loadDashboardList(){
  try{
    var sel=document.getElementById('rp-dashboard-selector');
    var curVal=sel.value;
    sel.innerHTML='<option value="">新建仪表盘</option>';
    var r=await sb.from('custom_dashboards').select('id,title').eq('company_id',currentCompanyId).order('updated_at',{ascending:false});
    if(r.data)for(var i=0;i<r.data.length;i++){
      var o=document.createElement('option');
      o.value=r.data[i].id;
      o.textContent=r.data[i].title||'未命名';
      if(curVal&&parseInt(curVal)===r.data[i].id)o.selected=true;
      sel.appendChild(o);
    }
  }catch(e){console.warn('loadDashboardList failed:',e);}
}

async function saveDashboardLayout(){
  var title=document.getElementById('rp-dashboard-title').value||'我的仪表盘';
  var scope=document.getElementById('rp-dashboard-scope').value||'personal';
  var layout=_currentDashboardCards;
  try{
    if(_currentDashboardId){
      await sb.from('custom_dashboards').update({title:title,layout:layout,scope:scope,updated_at:new Date().toISOString()}).eq('id',_currentDashboardId);
    }else{
      var r=await sb.from('custom_dashboards').insert({company_id:currentCompanyId,user_id:currentUser.id,title:title,layout:layout,scope:scope}).select('id').single();
      if(r.data){_currentDashboardId=r.data.id;}
    }
    showToast('仪表盘已保存','success');
    loadDashboardList();
  }catch(e){console.warn('saveDashboardLayout failed:',e);showToast('保存失败：'+e.message,'error');}
}

async function addDashboardCard(){
  var cardTypes=[
    {type:'salesFunnel',title:'销售漏斗',chart:'bar',desc:'线索状态分布'},
    {type:'winRate',title:'赢单率趋势',chart:'line',desc:'月度赢单率变化'},
    {type:'newClients',title:'新增客户趋势',chart:'line',desc:'月度新增客户数'},
    {type:'paymentTrend',title:'回款趋势',chart:'line',desc:'月度回款金额'},
    {type:'orderStats',title:'订单统计',chart:'bar',desc:'月度订单量统计'},
    {type:'channelDist',title:'获客渠道',chart:'doughnut',desc:'线索来源分布'},
    {type:'regionalDist',title:'区域分布',chart:'doughnut',desc:'客户地域分布'},
    {type:'contractStats',title:'合同统计',chart:'bar',desc:'合同金额对比'}
  ];
  var type=await uiPrompt('选择图表类型：\n1.销售漏斗  2.赢单率  3.新增客户\n4.回款趋势  5.订单统计  6.获客渠道\n7.区域分布  8.合同统计\n\n请输入编号(1-8)：','1');
  var idx=parseInt(type)-1;
  if(isNaN(idx)||idx<0||idx>=cardTypes.length)return;
  var ct=cardTypes[idx];
  var title=await uiPrompt('卡片标题：',ct.title)||ct.title;
  var card={type:ct.type,title:title,chart:ct.chart,desc:ct.desc};
  _currentDashboardCards.push(card);
  // 创建新卡片DOM
  var grid=document.getElementById('rp-dashboard-grid');
  if(grid.querySelector('[style*="padding:60px"]'))grid.innerHTML='';
  var ci=_currentDashboardCards.length-1;
  var cardEl=document.createElement('div');
  cardEl.className='report-chart';
  cardEl.id='rp-dash-card-'+ci;
  cardEl.style.position='relative';
  cardEl.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span style="font-weight:600;font-size:12px">'+escHtml(title)+'</span><button style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:14px;padding:0 4px" onclick="removeDashboardCard('+ci+')" title="删除">✕</button></div><canvas id="rp-dash-canvas-'+ci+'" style="max-height:260px"></canvas>';
  grid.appendChild(cardEl);
  renderDashboardCard(card,document.getElementById('rp-dash-canvas-'+ci),ci);
}

function removeDashboardCard(cardId){
  _destroyReportChart('dashCanvas_'+cardId);
  _currentDashboardCards.splice(cardId,1);
  var el=document.getElementById('rp-dash-card-'+cardId);
  if(el)el.remove();
  if(!_currentDashboardCards.length){
    document.getElementById('rp-dashboard-grid').innerHTML='<div style="text-align:center;color:var(--text3);padding:60px 0;grid-column:1/-1">仪表盘为空，点击「添加卡片」添加图表</div>';
  }
}

async function renderDashboardCard(card,canvas,idx){
  if(!canvas)return;
  try{
    var year=new Date().getFullYear();
    var chartKey='dashCanvas_'+idx;
    _destroyReportChart(chartKey);
    var ctx=canvas.getContext('2d');
    if(card.type==='salesFunnel'){
      var stages=['new','assigned','contacted','qualified','negotiation','won','lost'];
      var stageLabels=['新线索','已分配','已联系','已确认','谈判中','赢单','输单'];
      var stageColors=['#1565C0','#1E88E5','#E65100','#2E7D32','#6B21A8','#166534','#991B1B'];
      var yStart=new Date(year,0,1).toISOString(),yEnd=new Date(year,11,31,23,59,59).toISOString();
      var counts=[];
      for(var si=0;si<stages.length;si++){
        var lr=await _reportQuery('lead_pool').eq('status',stages[si]).gte('created_at',yStart).lte('created_at',yEnd);
        counts.push((lr.data||[]).length);
      }
      _reportCharts[chartKey]=new Chart(ctx,{type:'bar',data:{labels:stageLabels,datasets:[{label:'数量',data:counts,backgroundColor:stageColors,borderRadius:4}]},options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}}}});
    }else if(card.type==='winRate'){
      var labels=[],rates=[];
      for(var m=1;m<=12;m++){
        var ms=new Date(year,m-1,1).toISOString(),me=new Date(year,m,0,23,59,59).toISOString();
        var wonR=await _reportQuery('lead_pool').eq('status','won').gte('created_at',ms).lte('created_at',me);
        var lostR=await _reportQuery('lead_pool').eq('status','lost').gte('created_at',ms).lte('created_at',me);
        var w=(wonR.data||[]).length,l=(lostR.data||[]).length,total2=w+l;
        labels.push(m+'月');rates.push(total2>0?Math.round(w/total2*100):0);
      }
      _reportCharts[chartKey]=new Chart(ctx,{type:'line',data:{labels:labels,datasets:[{label:'赢单率(%)',data:rates,borderColor:'#10B981',backgroundColor:'rgba(16,185,129,0.1)',fill:true,tension:0.35,pointRadius:2}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{min:0,max:100}}}});
    }else if(card.type==='newClients'){
      var labels2=[],counts2=[];
      for(var m2=1;m2<=12;m2++){
        var ms2=new Date(year,m2-1,1).toISOString(),me2=new Date(year,m2,0,23,59,59).toISOString();
        var cr2=await _reportQuery('clients').select('id',{count:'exact',head:true}).gte('created_at',ms2).lte('created_at',me2);
        labels2.push(m2+'月');counts2.push(cr2.count||0);
      }
      _reportCharts[chartKey]=new Chart(ctx,{type:'line',data:{labels:labels2,datasets:[{label:'新增客户',data:counts2,borderColor:'#10B981',backgroundColor:'rgba(16,185,129,0.1)',fill:true,tension:0.35,pointRadius:2}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}}}});
    }else if(card.type==='paymentTrend'){
      var labels3=[],amounts3=[];
      for(var m3=1;m3<=12;m3++){
        var ms3=new Date(year,m3-1,1).toISOString(),me3=new Date(year,m3,0,23,59,59).toISOString();
        var pr3=await _reportQuery('payments').select('amount').gte('payment_date',ms3).lte('payment_date',me3);
        var sum3=0;if(pr3.data)for(var pj=0;pj<pr3.data.length;pj++)sum3+=parseFloat(pr3.data[pj].amount)||0;
        labels3.push(m3+'月');amounts3.push(sum3);
      }
      _reportCharts[chartKey]=new Chart(ctx,{type:'line',data:{labels:labels3,datasets:[{label:'回款金额',data:amounts3,borderColor:'#10B981',backgroundColor:'rgba(16,185,129,0.1)',fill:true,tension:0.35,pointRadius:2}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{ticks:{callback:function(v){return v>=10000?'¥'+(v/10000).toFixed(1)+'万':'¥'+v;}}}}}});
    }else if(card.type==='orderStats'){
      var labels4=[],totals4=[],completed4=[];
      for(var m4=1;m4<=12;m4++){
        var ms4=new Date(year,m4-1,1).toISOString(),me4=new Date(year,m4,0,23,59,59).toISOString();
        var or4=await _reportQuery('orders').select('stage').gte('created_at',ms4).lte('created_at',me4);
        var t4=0,c4=0;if(or4.data)for(var oj=0;oj<or4.data.length;oj++){t4++;if(or4.data[oj].stage==='已完成')c4++;}
        labels4.push(m4+'月');totals4.push(t4);completed4.push(c4);
      }
      _reportCharts[chartKey]=new Chart(ctx,{type:'bar',data:{labels:labels4,datasets:[{label:'总数',data:totals4,backgroundColor:'#4F6EF7',borderRadius:4},{label:'已完成',data:completed4,backgroundColor:'#10B981',borderRadius:4}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}}}});
    }else if(card.type==='channelDist'){
      var sr=await _reportQuery('lead_pool').select('source');
      var smap={};if(sr.data)for(var sk=0;sk<sr.data.length;sk++){var ss=sr.data[sk].source||'未知';smap[ss]=(smap[ss]||0)+1;}
      var slabels=Object.keys(smap),svalues=slabels.map(function(k){return smap[k];});
      var scolors=['#4F6EF7','#10B981','#F59E0B','#EF4444','#8B5CF6','#EC4899','#06B6D4','#F97316'];
      _reportCharts[chartKey]=new Chart(ctx,{type:'doughnut',data:{labels:slabels,datasets:[{data:svalues,backgroundColor:scolors.slice(0,slabels.length)}]},options:{responsive:true,maintainAspectRatio:false,cutout:'60%',plugins:{legend:{position:'bottom',labels:{boxWidth:10,font:{size:9}}}}}});
    }else if(card.type==='regionalDist'){
      // 「客户地域分布」按归属省份统计：统一用 provOfClient，地址为空但有名称线索也能归类
      var rr=await _reportQuery('clients').select('name,address,province');
      // province 列是后加的：没建列就退回只取名称/地址，靠实时解析归类
      if(rr&&rr.error)rr=await _reportQuery('clients').select('name,address');
      var rmap={};if(rr.data)for(var rk=0;rk<rr.data.length;rk++){var pp=provOfClient(rr.data[rk])||'未知';rmap[pp]=(rmap[pp]||0)+1;}
      var rlabels=Object.keys(rmap).sort(function(a,b){return rmap[b]-rmap[a];}).slice(0,12);
      var rvalues=rlabels.map(function(k){return rmap[k];});
      var rcolors=['#4F6EF7','#10B981','#F59E0B','#EF4444','#8B5CF6','#EC4899','#06B6D4','#F97316','#84CC16','#6366F1','#A855F7','#14B8A6'];
      _reportCharts[chartKey]=new Chart(ctx,{type:'doughnut',data:{labels:rlabels,datasets:[{data:rvalues,backgroundColor:rcolors.slice(0,rlabels.length)}]},options:{responsive:true,maintainAspectRatio:false,cutout:'60%',plugins:{legend:{position:'bottom',labels:{boxWidth:10,font:{size:9}}}}}});
    }else if(card.type==='contractStats'){
      var clabels=[],ctotals=[],cpaids=[];
      for(var cm=1;cm<=12;cm++){
        var cms=new Date(year,cm-1,1).toISOString(),cme=new Date(year,cm,0,23,59,59).toISOString();
        var crr=await _reportQuery('contracts').select('total_amount').gte('created_at',cms).lte('created_at',cme);
        var ctotal=0,cpaid=0;if(crr.data)for(var cj=0;cj<crr.data.length;cj++){ctotal+=parseFloat(crr.data[cj].total_amount)||0;}
        clabels.push(cm+'月');ctotals.push(ctotal);cpaids.push(cpaid);
      }
      _reportCharts[chartKey]=new Chart(ctx,{type:'bar',data:{labels:clabels,datasets:[{label:'总额',data:ctotals,backgroundColor:'#4F6EF7',borderRadius:4},{label:'已回',data:cpaids,backgroundColor:'#10B981',borderRadius:4}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{ticks:{callback:function(v){return v>=10000?'¥'+(v/10000).toFixed(1)+'万':'¥'+v;}}}}}});
    }
  }catch(e){console.warn('renderDashboardCard failed:',e);}
}

// ============================================================
// 📥 导出CSV
// ============================================================
function exportReportCSV(type){
  var year,quarter;
  if(type==='sales'){year=document.getElementById('rp-sales-year').value;quarter=document.getElementById('rp-sales-quarter').value;}
  else if(type==='clients'){year=document.getElementById('rp-clients-year').value;quarter=document.getElementById('rp-clients-quarter').value;}
  else if(type==='collections'){year=document.getElementById('rp-collections-year').value;quarter=document.getElementById('rp-collections-quarter').value;}
  else if(type==='orders'){year=document.getElementById('rp-orders-year').value;quarter=document.getElementById('rp-orders-quarter').value;}
  else{return;}
  year=year||new Date().getFullYear();quarter=quarter||'0';
  var prefix=type+'_'+year+(quarter!=='0'?'_Q'+quarter:'');
  var sel=_getReportMonths('rp-'+type+'-year','rp-'+type+'-quarter');
  var csvHeaders,csvData=[];
  if(type==='sales'){
    csvHeaders=['月份','线索新','线索已分配','线索已联系','线索已确认','线索谈判','赢单','输单'];
    // 异步生成比较复杂，简化：收集当前画布中的图表数据
    var chart=_reportCharts.salesFunnel;
    if(chart){csvData=[['-','-(详见图表)']];}else{csvData=[['-','-']];}
  }else if(type==='clients'){
    csvData=[];var chart2=_reportCharts.newClientsTrend;
    if(chart2&&chart2.data&&chart2.data.datasets[0]){
      csvHeaders=['月份','新增客户数'];
      var d=chart2.data;for(var di=0;di<d.labels.length;di++)csvData.push([d.labels[di],d.datasets[0].data[di]]);
    }else{csvHeaders=['月份','数据'];csvData=[['无','-']];}
  }else if(type==='collections'){
    csvData=[];var chart3=_reportCharts.paymentTrend;
    if(chart3&&chart3.data&&chart3.data.datasets[0]){
      csvHeaders=['月份','回款金额'];
      var d2=chart3.data;for(var dj=0;dj<d2.labels.length;dj++)csvData.push([d2.labels[dj],d2.datasets[0].data[dj]]);
    }else{csvHeaders=['月份','数据'];csvData=[['无','-']];}
  }else if(type==='orders'){
    var tbody=document.getElementById('rp-orders-detailTable');
    if(tbody){
      csvHeaders=['月份','订单数','已完成','已取消','完成率'];
      var rows=tbody.querySelectorAll('tbody tr');
      for(var ri=0;ri<rows.length;ri++){var cells=rows[ri].querySelectorAll('td');if(cells.length>=5)csvData.push([cells[0].textContent,cells[1].textContent,cells[2].textContent,cells[3].textContent,cells[4].textContent]);}
    }else{csvHeaders=['月份'];csvData=[['无']];}
  }
  var csv=csvHeaders.join(',')+'\n';
  for(var ci2=0;ci2<csvData.length;ci2++)csv+=csvData[ci2].map(function(v){return '"'+String(v).replace(/"/g,'""')+'"';}).join(',')+'\n';
  var blob=new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'});
  var url=URL.createObjectURL(blob);
  var a=document.createElement('a');a.href=url;a.download=prefix+'_report.csv';a.click();
  URL.revokeObjectURL(url);
}
var notifUnread=0;

function toggleNotifPanel(){
  var p=document.getElementById('notif-panel');
  p.classList.toggle('hidden');
  if(!p.classList.contains('hidden')){switchNotifTab('notifications')}
}

function switchNotifTab(sub){
  var tabs=document.querySelectorAll('#notif-panel .biz-subtab');
  for(var i=0;i<tabs.length;i++)tabs[i].classList.remove('active');
  document.getElementById('notif-list').classList.add('hidden');
  document.getElementById('activity-list').classList.add('hidden');
  document.getElementById('invitation-list').classList.add('hidden');
  if(sub==='notifications'){tabs[0].classList.add('active');loadNotifs();document.getElementById('notif-list').classList.remove('hidden')}
  else if(sub==='invitations'){tabs[2].classList.add('active');loadMyInvitations();document.getElementById('invitation-list').classList.remove('hidden')}
  else{tabs[1].classList.add('active');loadActivityLogs();document.getElementById('activity-list').classList.remove('hidden')}
}

async function loadNotifs(){
  var el=document.getElementById('notif-list');
  el.innerHTML=skRows(5);
  if(!currentUser)return;
  var d1=Date.now();
  var {data:notifs,error}=await sb.from('notifications').select('*').eq('user_id',currentUser.id).order('created_at',{ascending:false}).limit(50);
  dbg('loadNotifs:',Date.now()-d1+'ms, rows:',(notifs||[]).length,'err:',error);
  var unread=0;
  if(notifs&&notifs.length){
    var h='';
    for(var i=0;i<notifs.length;i++){
      var n=notifs[i];if(!n.is_read)unread++;
      var icon={info:'ℹ️',warning:'⚠️',success:'✅',error:'❌'}[n.type]||'🔔';
      var d=new Date(n.created_at);var timeStr=isToday(d)?d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString('zh-CN')+' '+d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
      h+='<div class="notif-item'+(n.is_read?'':' notif-unread')+'" data-nid="'+n.id+'" data-link="'+escAttr(n.link)+'"><span class="notif-icon">'+icon+'</span><div class="notif-body"><div class="notif-title">'+escHtml(n.title)+'</div><div class="notif-text">'+escHtml(n.body)+'</div><div class="notif-time">'+timeStr+'</div></div></div>';
    }
    el.innerHTML=h;
  }else{el.innerHTML='<div class="empty-state">暂无通知</div>'}
  notifUnread=unread;
  updateBellBadge();
  // Event delegation for notif clicks
  el.onclick=function(ev){
    var item=ev.target.closest(".notif-item");
    if(!item)return;
    var nid=parseInt(item.getAttribute('data-nid'));
    var link=item.getAttribute('data-link')||'';
    if(nid)openNotif(nid,link);
  };
}

async function openNotif(id,link){
  await sb.from('notifications').update({is_read:true}).eq('id',id);
  notifUnread=Math.max(0,notifUnread-1);
  updateBellBadge();
  loadNotifs();
  toggleNotifPanel();
  if(link==='invitations'){switchNotifTab('invitations')}
  else if(link){var parts=link.split('/');if(parts[0])switchTab(parts[0])}
}

function updateBellBadge(){
  var b=document.getElementById('notif-badge');
  if(b){b.textContent=notifUnread>99?'99+':notifUnread;b.classList.toggle('hidden',notifUnread===0)}
}

async function markAllNotifsRead(){
  await sb.from('notifications').update({is_read:true}).eq('company_id',currentCompanyId).eq('is_read',false);
  notifUnread=0;updateBellBadge();loadNotifs();
}

async function addNotif(type,title,body,link){
  if(!currentUser||!currentCompanyId)return;
  await sb.from('notifications').insert({company_id:currentCompanyId,user_id:currentUser.id,type:type,title:title,body:body,link:link||''}).then(function(){
    notifUnread++;updateBellBadge();
  }).catch(function(){});
}

// Activity logging
async function logActivity(action,entityType,entityId,entityName,details){
  if(!currentUser||!currentCompanyId)return;
  sb.from('activity_logs').insert({company_id:currentCompanyId,user_id:currentUser.id,action:action,entity_type:entityType,entity_id:entityId||null,entity_name:entityName||'',details:details||{}}).then(function(){}).catch(function(){});
}

async function loadMyInvitations(){
  var el=document.getElementById('invitation-list');
  el.innerHTML=skRows(5);
  if(!currentUser)return;
  dbg('loadMyInvitations: email=',currentUser.email);
  var resp=await sb.from('invitations').select('*').eq('to_email',currentUser.email).eq('status','pending').order('created_at',{ascending:false});
  dbg('invitations resp:',resp);
  var invites=resp.data;
  if(invites&&invites.length){
    // 确保公司名录已加载
    if(!allCompanies||!allCompanies.length)await loadCompanies();
    var companyMap={};if(allCompanies)for(var k=0;k<allCompanies.length;k++)companyMap[allCompanies[k].id]=allCompanies[k];
    var h='';
    for(var i=0;i<invites.length;i++){
      var inv=invites[i];
      var c=companyMap[inv.from_company_id];
      var cname=c?c.name:('公司#'+inv.from_company_id);
      var d=new Date(inv.created_at);var t=d.toLocaleDateString('zh-CN')+' '+d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
      h+='<div style="padding:14px;border:1px solid var(--border);border-radius:10px;margin-bottom:10px;background:var(--card)">';
      h+='<div style="font-weight:600;margin-bottom:4px">'+escHtml(cname)+'</div>';
      h+='<div style="font-size:13px;color:var(--text2);margin-bottom:8px">邀请你加入 · '+t+'</div>';
      h+='<div style="display:flex;gap:8px">';
      h+='<button class="btn-sm btn-sm-primary" onclick="acceptInvitation('+inv.id+')">✓ 接受</button>';
      h+='<button class="btn-sm" onclick="rejectInvitation('+inv.id+')" style="color:#ef4444">✗ 拒绝</button>';
      h+='</div></div>';
    }
    el.innerHTML=h;
  }else{el.innerHTML='<div class="empty-state">暂无邀请</div>'}
}

async function acceptInvitation(id){
  try{
    dbg('acceptInvitation id=',id);
    // get invitation
    var invs=await callAdmin('select','invitations',{query:'*',filters:[{col:'id',op:'eq',val:id}]});
    var inv=(invs&&invs.data&&invs.data.length>0)?invs.data[0]:null;
    dbg('inv found:',inv);
    if(!inv){showToast('邀请不存在');return}
    // check already member
    var mems=await callAdmin('select','company_memberships',{query:'*',filters:[{col:'user_id',op:'eq',val:currentUser.id},{col:'company_id',op:'eq',val:inv.from_company_id}]});
    if(mems&&mems.data&&mems.data.length>0&&mems.data[0].status==='active'){
      await callAdmin('update','invitations',{filters:[{col:'id',op:'eq',val:id}],payload:{status:'accepted'}});
      showToast('已是该公司成员，刷新中...');setTimeout(function(){location.reload()},800);return;
    }
    // insert membership
    var mr=await callAdmin('insert','company_memberships',{payload:{user_id:currentUser.id,company_id:inv.from_company_id,role:inv.role||'member',status:'active'}});
    dbg('membership insert:',mr);
    if(mr&&mr.error&&mr.error.code!=='23505'){showToast('加入失败: '+(mr.error.message||''));return}
    // update profiles
    await callAdmin('update','profiles',{filters:[{col:'user_id',op:'eq',val:currentUser.id}],payload:{company_id:inv.from_company_id}});
    // mark accepted
    await callAdmin('update','invitations',{filters:[{col:'id',op:'eq',val:id}],payload:{status:'accepted'}});
    showToast('已加入公司！刷新中...');
    setTimeout(function(){location.reload()},800);
  }catch(e){console.error('acceptInvitation error:',e);showToast('操作失败: '+(e.message||e.toString()))}
}

async function rejectInvitation(id){
  try{
    await callAdmin('update','invitations',{filters:[{col:'id',op:'eq',val:id},{col:'to_email',op:'eq',val:currentUser.email}],payload:{status:'rejected'}});
    showToast('已拒绝');
    loadMyInvitations();
  }catch(e){console.error('rejectInvitation error:',e);showToast('操作失败: '+(e.message||e.toString()))}
}

async function loadActivityLogs(){
  var el=document.getElementById('activity-list');
  el.innerHTML=skRows(5);
  if(!currentUser)return;
  var {data:logs}=await sb.from('activity_logs').select('*').eq('company_id',currentCompanyId).order('created_at',{ascending:false}).limit(80);
  if(logs&&logs.length){
    var actionIcon={create:'➕',update:'✏️',delete:'🗑️',status_change:'🔄'};
    var h='';
    for(var i=0;i<logs.length;i++){
      var l=logs[i];var d=new Date(l.created_at);
      var timeStr=isToday(d)?d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString('zh-CN')+' '+d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
      var detail=typeof l.details==='string'?JSON.parse(l.details):(l.details||{});
      h+='<div class="log-item"><span class="log-icon">'+(actionIcon[l.action]||'📋')+'</span><div class="log-body"><div class="log-title">'+escHtml(l.action==='create'?'创建了':l.action==='update'?'更新了':l.action==='delete'?'删除了':'变更了')+' '+escHtml(l.entity_type)+'#'+l.entity_id+(l.entity_name?' ('+escHtml(l.entity_name)+')':'')+'</div><div class="log-time">'+timeStr+'</div></div></div>';
    }
    el.innerHTML=h;
  }else{el.innerHTML='<div class="empty-state">暂无操作记录</div>'}
}

function isToday(d){var now=new Date();return d.getFullYear()===now.getFullYear()&&d.getMonth()===now.getMonth()&&d.getDate()===now.getDate()}

function escAttr(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')}

// Toast system
function showToast(msg,type){
  dbg("[TOAST] "+msg);

  type=type||'info';
  var colors={info:'var(--primary)',success:'#10B981',warning:'#F59E0B',error:'#EF4444'};
  var icons={info:'ℹ️',success:'✅',warning:'⚠️',error:'❌'};
  var tc=document.getElementById('toast-container');
  if(!tc)return;
  var t=document.createElement('div');t.className='toast toast-'+type;
  t.innerHTML='<span class="toast-icon">'+(icons[type]||'')+'</span>'+escHtml(msg);
  t.style.borderLeftColor=colors[type]||'var(--primary)';
  tc.appendChild(t);
  setTimeout(function(){t.classList.add('toast-out');setTimeout(function(){if(t.parentNode)t.parentNode.removeChild(t)},300)},3500);
}

// Hook: auto-notify on key events (called after successful CRUD)

// Poll notifications periodically (called in onLoginSuccess + switchTab)
async function pollNotifications(){
  if(!currentUser||!currentCompanyId)return;
  var {count}=await sb.from('notifications').select('id',{count:'exact',head:true}).eq('company_id',currentCompanyId).eq('is_read',false);
  notifUnread=count||0;updateBellBadge();
}
function switchTab(tab){
  var cv=document.getElementById('client-view');
  var ov=document.getElementById('order-view');
  var rv=document.getElementById('reports-view');
  var av=document.getElementById('admin-view');
  var sv=document.getElementById('sales-view');
  var iv=document.getElementById('inventory-view');
  var spv=document.getElementById('suppliers-view');
  var pv=document.getElementById('performance-view');
  var purchv=document.getElementById('purchase-view');
  var tc=document.getElementById('tab-clients');
  var to=document.getElementById('tab-orders');
  var ta=document.getElementById('tab-admin');
  var ti=document.getElementById('tab-inventory');
  var fab=document.getElementById('main-fab');
  closeMoreMenu();
  _destroyAllCharts();
  // Chart.js 的默认配色是全局的：全站深色皮肤（body.dk）下不能还原成浅色，
  // 否则客户详情、订单等页面的图表在深底上出现黑字黑轴。
  if(typeof cpChartTheme==='function')cpChartTheme(document.body.classList.contains('dk'));
  document.getElementById('settings-screen').style.display='none';
  document.getElementById('my-screen').style.display='none';
  // Hide all views first
    var anv=document.getElementById('analytics-view');
  var lv=document.getElementById('leads-view');
  var tdv=document.getElementById('tender-view');
  var allViews=[cv,ov,rv,av,sv,iv];if(tdv)allViews.push(tdv);if(spv)allViews.push(spv);if(pv)allViews.push(pv);if(lv)allViews.push(lv);var colv2=document.getElementById('collab-view');if(colv2)allViews.push(colv2);var sv2=document.getElementById('service-view');if(sv2)allViews.push(sv2);if(purchv)allViews.push(purchv);var pjv=document.getElementById('projects-view');if(pjv)allViews.push(pjv);if(anv)allViews.push(anv);var insv=document.getElementById('insights-view');if(insv)allViews.push(insv);
  var fwv=document.getElementById('fieldwork-view');if(fwv)allViews.push(fwv);
  for(var i=0;i<allViews.length;i++)if(allViews[i]){allViews[i].classList.add('hidden');allViews[i].style.display='';allViews[i].style.visibility='';}
  // Admin sub-panels outside admin-view must also hide
  var ag=document.getElementById('admin-grants');if(ag)ag.classList.add('hidden');
  // Deactivate all tabs
  var tr=document.getElementById('tab-reports');var tan=document.getElementById('tab-analytics');
  var allTabs=[tc,to,document.getElementById('tab-service'),document.getElementById('tab-collab'),document.getElementById('tab-projects'),tr,ta,ti];var tt=document.getElementById('tab-tenders');if(tt)allTabs.push(tt);if(tan)allTabs.push(tan);var tfw=document.getElementById('tab-fieldwork');if(tfw)allTabs.push(tfw);var tins=document.getElementById('tab-insights');if(tins)allTabs.push(tins);for(var j=0;j<allTabs.length;j++)if(allTabs[j])allTabs[j].classList.remove('active');
  fab.classList.add('hidden');

      if(tab==='clients'){
    cv.classList.remove('hidden');tc.classList.add('active');
    fab.classList.remove('hidden');fab.textContent='+';fab.onclick=function(){openForm()};
    document.getElementById('topbar-title').textContent='客户管理';
    // cache:true → 有会话内缓存就秒开（先渲染再静默校正），没有再全量拉
    loadClients({cache:true});
  }else if(tab==='tenders'){
    tdv.classList.remove('hidden');
    var tt0=document.getElementById('tab-tenders');if(tt0)tt0.classList.add('active');
    document.getElementById('topbar-title').textContent='项目标讯';
    fab.classList.add('hidden');
    if(typeof openTenders==='function')openTenders();
  }else if(tab==='insights'){
    var inv=document.getElementById('insights-view');
    if(inv){inv.classList.remove('hidden');inv.style.display='';inv.style.visibility='visible';}
    var tin=document.getElementById('tab-insights');if(tin)tin.classList.add('active');
    document.getElementById('topbar-title').textContent='数据分析';
    fab.classList.add('hidden');
    if(typeof openInsights==='function')openInsights();
    return;
  }else if(tab==='orders'){
    ov.classList.remove('hidden');to.classList.add('active');
    fab.classList.remove('hidden');fab.textContent='+';fab.onclick=function(){openOrderForm()};
    document.getElementById('topbar-title').textContent='业务管理';
    switchBizTab('orders');
  }else if(tab==='sales'){
    // Sales accessed via biz-tabs or more-menu → go through orders
    ov.classList.remove('hidden');to.classList.add('active');
    fab.classList.remove('hidden');fab.textContent='+';fab.onclick=function(){openSalesForm()};
    document.getElementById('topbar-title').textContent='业务管理';
    switchBizTab('sales');
  }else if(tab==='performance'){
    // Performance accessed via biz-tabs or more-menu → go through orders
    ov.classList.remove('hidden');to.classList.add('active');
    document.getElementById('topbar-title').textContent='业务管理';
    switchBizTab('performance');
  }else if(tab==='inventory'){
    iv.classList.remove('hidden');ti.classList.add('active');
    document.getElementById('topbar-title').textContent='供应链';
    switchResTab('scouting');
  }else if(tab==='suppliers'){
    iv.classList.remove('hidden');ti.classList.add('active');
    document.getElementById('topbar-title').textContent='供应链';
    switchResTab('suppliers');
  }else if(tab==='reports'){
    rv.classList.remove('hidden');tr.classList.add('active');
    fab.classList.add('hidden');
    document.getElementById('topbar-title').textContent='报表中心';
    loadReportSummary();switchReportsTab('sales');
  }else if(tab==='service'){
    var sv2=document.getElementById('service-view');
    if(sv2)sv2.classList.remove('hidden');
    switchServiceTab('tickets');return}
  if(tab==='analytics'){
    var anv=document.getElementById('analytics-view');
    if(anv){anv.classList.remove('hidden');anv.style.display='';anv.style.visibility='visible';}
    var tan=document.getElementById('tab-analytics');if(tan)tan.classList.add('active');
    document.getElementById('topbar-title').textContent='经营分析';
    fab.classList.add('hidden');
    switchAnalyticsTab('overview');
    return;
  }
  if(tab==='projects'){
    var pjv=document.getElementById('projects-view');
    pjv.classList.remove('hidden');pjv.style.display='';pjv.style.visibility='visible';
    document.getElementById('tab-projects').classList.add('active');
    document.getElementById('topbar-title').textContent='项目管理';
    fab.classList.add('hidden');
    if(typeof switchProjectTab==='function'){switchProjectTab('list')}else{console.error('switchProjectTab not defined')};
    return;
  }
  if(tab==='admin'){
    av.classList.remove('hidden');ta.classList.add('active');
    document.getElementById('topbar-title').textContent='组织管理';
    switchAdminTab('users');
  }else if(tab==='collab'){
  var colv=document.getElementById('collab-view');
  colv.classList.remove('hidden');document.getElementById('tab-collab').classList.add('active');
  document.getElementById('topbar-title').textContent='协同办公';
  switchCollabTab('schedule');
} else if(tab==='fieldwork'){
    var fwv=document.getElementById('fieldwork-view');
    fwv.classList.remove('hidden');
    document.getElementById('tab-fieldwork').classList.add('active');
    document.getElementById('topbar-title').textContent='外勤管理';
    fab.classList.add('hidden');


  dbg("[FW] switchTab fieldwork triggered");
  // DEBUG: force visibility
  var fwv2=document.getElementById("fieldwork-view");
  if(fwv2){
    fwv2.style.display="block";
    fwv2.style.visibility="visible";
    fwv2.style.opacity="1";
    fwv2.style.height="auto";
    fwv2.style.overflow="visible";
    dbg("[FW] fieldwork-view offsetWidth:",fwv2.offsetWidth,"offsetHeight:",fwv2.offsetHeight);
    dbg("[FW] fieldwork-view computed display:",getComputedStyle(fwv2).display);
    dbg("[FW] fieldwork-view computed visibility:",getComputedStyle(fwv2).visibility);
  }
  // Check fw-overview
  var fwov=document.getElementById("fw-overview");
  if(fwov){
    dbg("[FW] fw-overview offsetWidth:",fwov.offsetWidth,"offsetHeight:",fwov.offsetHeight);
    dbg("[FW] fw-overview classList:",fwov.className);
  }
  // Check fw-ov-kpi
  var fwok=document.getElementById("fw-ov-kpi");
  if(fwok){
    dbg("[FW] fw-ov-kpi exists, offsetHeight:",fwok.offsetHeight);
  }else{
    dbg("[FW] ⛔ fw-ov-kpi NOT FOUND in DOM!");
  }

    switchFWTab('overview');
  }

}

function handleFab(){
  var ov=document.getElementById('order-view');
  if(ov.classList.contains('hidden'))openForm();else openOrderForm();
}

// === Order Form ===
async function openOrderForm(id){
  // Ensure client data is loaded for the search input
  if(!allClients.length) await loadClients();
  orderEditId=id||null;
  orderClientId=null;orderClientName='';
  orderStage='谈判中';
  document.getElementById('order-form-title').textContent=id?'编辑订单':'创建订单';
  document.getElementById('order-btn-delete').classList.toggle('hidden',!id);
  document.getElementById('of-client-search').value='';
  document.getElementById('of-client-list').classList.add('hidden');
  var cs=document.getElementById('of-client-selected');cs.style.display='none';cs.textContent='';
  document.getElementById('of-project').value='';
  document.getElementById('of-amount').value='';
  _ordAmtSrc=null;renderOrderAmountSrc(null);
  document.getElementById('of-start-date').value='';
  document.getElementById('of-expected-date').value='';
  document.getElementById('of-actual-date').value='';
  var _wd=document.getElementById('of-won-date');if(_wd)_wd.value='';
  document.getElementById('of-notes').value='';
  renderOrderOwnerOptions('');
  buildStageGrid();
  syncOrderWonFields();
  if(id){
    var o=allOrders.find(function(x){return x.id===id});
    if(o){
      orderClientId=o.client_id;
      orderStage=o.stage||'';
      // 历史数据直接停在「赢单/输单」这类结果阶段上的：落到最后一个推进阶段，
      // 赢的语义交给「赢单日期」承担，阶段选择器里不再出现合并结果项
      if(orderIsResultStage(orderStage)){
        var _pl=orderWonStageList();
        if(_pl.length)orderStage=_pl[_pl.length-1];
      }
      document.getElementById('of-number').value=o.order_number||'';
      document.getElementById('of-project').value=o.project_name||'';
      document.getElementById('of-start-date').value=o.start_date||'';
      document.getElementById('of-expected-date').value=o.expected_date||'';
      document.getElementById('of-actual-date').value=o.actual_date||'';
      document.getElementById('of-notes').value=o.notes||'';
      // 赢单日期：优先已存值，其次按「完成→开始→创建」推一个，方便直接改
      if(_wd)_wd.value=o.won_date||(orderResultOf(o)==='won'?orderWonDate(o):'');
      renderOrderOwnerOptions(o.owner_id||o.user_id||'');
      buildStageGrid();
      syncOrderWonFields();
      // Decrypt amount
      decryptAmount(o.amount_enc||'').then(function(v){
        var box=document.getElementById('of-amount');
        box.value=v||'';
        if(!String(box.value||'').trim())orderAutoFillAmount(false);   // 老单金额是空的也按项目中标价补
      });
      // Set client name
      var cl=allClients.find(function(x){return x.id===o.client_id});
      if(cl){orderClientName=cl.name;cs.style.display='block';cs.textContent='已选择: '+cl.name}
    }
  }else{
    orderStage=ORDER_STAGES[0]||'谈判中';   // 新建：避免残留上一单的关闭态
    document.getElementById('of-number').value='';
    ensureOrderOwners().then(function(){renderOrderOwnerOptions(currentUser?currentUser.id:'');syncOrderWonFields()});
    loadConfigCenter().then(function(){
      buildStageGrid();
      syncOrderWonFields();
      if(orderEditId)return;
      autoFillOrderNumber().then(function(){
        if(!document.getElementById('of-number').value.trim()){
          document.getElementById('of-number').value='ORD-'+Date.now().toString(36).toUpperCase();
        }
      });
    });
  }
  document.getElementById('order-form-modal').classList.remove('hidden');
}

// === 业绩归属人下拉 ===
var _orderOwners=null;
async function ensureOrderOwners(){
  if(_orderOwners)return _orderOwners;
  var list=[];
  function push(id,name){if(!id)return;for(var i=0;i<list.length;i++)if(list[i].id===id)return;list.push({id:id,name:name||''})}
  if(allUsers&&allUsers.length){
    for(var i=0;i<allUsers.length;i++)push(allUsers[i].user_id,allUsers[i].display_name||allUsers[i].email);
  }else{
    try{
      var r=await sb.from('profiles').select('user_id,display_name,email').eq('company_id',currentCompanyId);
      if(!r.error&&r.data)for(var j=0;j<r.data.length;j++)push(r.data[j].user_id,r.data[j].display_name||r.data[j].email);
    }catch(e){}
  }
  if(currentUser)push(currentUser.id,currentUser.email||'我');
  _orderOwners=list;
  return list;
}

function renderOrderOwnerOptions(selectedId){
  var sel=document.getElementById('of-owner');
  if(!sel)return;
  var list=_orderOwners||[];
  var cur=selectedId||sel.value||(currentUser?currentUser.id:'');
  var html='';
  for(var i=0;i<list.length;i++){
    html+='<option value="'+escHtml(list[i].id)+'"'+(list[i].id===cur?' selected':'')+'>'+escHtml(list[i].name||list[i].id)+'</option>';
  }
  if(!list.length&&currentUser)html='<option value="'+escHtml(currentUser.id)+'">'+(escHtml(currentUser.email||'我'))+'</option>';
  sel.innerHTML=html;
  if(cur)sel.value=cur;
}

// 当前表单上的结果判定（赢单看「赢单日期」，不是看阶段名）
function orderUiResult(){
  if(orderIsClosed(orderStage))return 'lost';
  var d=document.getElementById('of-won-date');
  if(d&&String(d.value||'').trim())return 'won';
  if(orderIsWon(orderStage))return 'won';
  return 'open';
}

// ==========================================================================
// 金额自动带入：从「关联客户的项目」里取中标金额
//   触发：选客户 / 项目名失焦 / 阶段落到赢单 / 点「赢单」/ 保存兜底 / 手动点链接
//   规则：只认中标金额（分包合计优先），**不拿项目预算充数**（预算≠成交额）；
//        已有金额一律不覆盖，除非显式 force（用户点「从客户项目带入」）
// ==========================================================================
var _ordAmtSrc=null;   // 本次带入的来源 {proj,amount,how}，供提示条渲染

// 项目名归一化：去空白与常见标点、全角括号转半角，避免「（」与「(」被判成两个项目
function ordNameKey(s){
  return String(s==null?'':s)
    .replace(/[\s\u3000]/g,'')
    .replace(/（/g,'(').replace(/）/g,')')
    .replace(/[·・、，,。.．;；:：'"“”‘’\-—_/\\|]/g,'')
    .toLowerCase();
}

// 再宽一层：连括号也去掉。只用来兜「客户项目里带（…）、订单里没写括号」这种复制粘贴差异
function ordNameKeyLoose(s){
  return ordNameKey(s).replace(/[()]/g,'');
}

// 单个项目的中标金额：有分包就合计分包中标额，否则取顶层 bid_amount
function ordProjBidAmount(p){
  p=p||{};
  var sum=0,any=false;
  try{
    if(typeof projectHasPackages==='function'&&typeof projectPackagesOf==='function'&&projectHasPackages(p)){
      var packs=projectPackagesOf(p)||[];
      for(var i=0;i<packs.length;i++){
        var v=parseFloat(packs[i]&&packs[i].bid_amount);
        if(v>0){sum+=v;any=true}
      }
    }
  }catch(e){}
  if(!any){
    var t=parseFloat(p.bid_amount);
    if(t>0){sum=t;any=true}
  }
  return any?sum:0;
}

// 客户身上的项目列表（兼容 JSON 串 / 数组 / 早期平铺字段）
function orderClientProjects(clientId){
  if(!clientId)return [];
  var c=null,list=allClients||[];
  for(var i=0;i<list.length;i++){if(list[i]&&list[i].id===clientId){c=list[i];break}}
  if(!c)return [];
  var raw=c.projects;
  if(typeof raw==='string'){
    try{raw=JSON.parse(raw)}catch(e){raw=[]}
  }
  if(!Array.isArray(raw)){
    raw=c.project?[{project_name:c.project,bidding_date:c.bidding_date,bid_amount:c.bid_amount,bidder_company:c.bidder_company}]:[];
  }
  var out=[];
  for(var j=0;j<raw.length;j++)if(raw[j]&&typeof raw[j]==='object')out.push(raw[j]);
  return out;
}

// 按项目名在该客户的项目里找中标金额：全等 → 双向包含 → 项目名为空且只有一个候选
function orderMatchProjectAmount(clientId,projectName){
  var list=orderClientProjects(clientId),cands=[];
  for(var i=0;i<list.length;i++){
    var amt=ordProjBidAmount(list[i]);
    if(amt>0)cands.push({proj:list[i],amount:amt});
  }
  if(!cands.length)return null;
  var key=ordNameKey(projectName);
  if(key){
    for(var a=0;a<cands.length;a++){
      if(ordNameKey(cands[a].proj.project_name)===key)return {proj:cands[a].proj,amount:cands[a].amount,how:'exact'};
    }
    // 双向包含要够长，否则「等保测评」这种泛词会把不同年份的项目串起来
    if(key.length>=6){
      var best=null;
      for(var b=0;b<cands.length;b++){
        var pk=ordNameKey(cands[b].proj.project_name);
        if(pk.length>=6&&(pk.indexOf(key)>=0||key.indexOf(pk)>=0)){
          if(!best||cands[b].amount>best.amount)best={proj:cands[b].proj,amount:cands[b].amount,how:'contain'};
        }
      }
      if(best)return best;
    }
    // 只差括号（客户项目带「（…）」、订单里没写）：唯一候选就认，多候选不猜
    if(cands.length===1&&ordNameKeyLoose(cands[0].proj.project_name)===ordNameKeyLoose(projectName)&&ordNameKeyLoose(projectName)){
      return {proj:cands[0].proj,amount:cands[0].amount,how:'loose'};
    }
    return null;   // 项目名对不上就是不带，宁可让用户手填
  }
  if(cands.length===1&&!key)return {proj:cands[0].proj,amount:cands[0].amount,how:'only'};
  return null;
}

function ordMoney(v){
  var n=Number(v);
  if(!isFinite(n))return String(v);
  return n.toLocaleString('zh-CN',{maximumFractionDigits:2});
}

// 金额下方的来源提示条
function renderOrderAmountSrc(src){
  var box=document.getElementById('of-amount-src');
  if(!box)return;
  if(!src){box.classList.add('hidden');box.innerHTML='';return}
  var p=src.proj||{};
  var d=p.bidding_date||p.bid_date||'';
  var tone=src.how==='exact'?'':(src.how==='contain'?'（项目名近似匹配，请核对）':(src.how==='loose'?'（项目名只差括号，请核对）':'（该客户仅这一个带金额的项目）'));
  box.classList.remove('hidden');
  box.innerHTML='💡 已从客户项目「'+escHtml(p.project_name||'未命名项目')+'」带入中标金额 <b>¥'+ordMoney(src.amount)+'</b>'
    +(d?'（招标 '+escHtml(String(d).slice(0,10))+'）':'')+tone+'，可直接修改';
}

/**
 * 带入金额。
 * @param {boolean} force  true=覆盖已填金额；false=只补空
 * @returns {object|null}  带入的来源，未带入返回 null
 */
function orderAutoFillAmount(force){
  var el=document.getElementById('of-amount');
  if(!el)return null;
  var cur=String(el.value||'').trim();
  if(cur&&!(parseFloat(cur)===0)&&!force)return null;       // 手填过就不动
  var pjEl=document.getElementById('of-project');
  var m=orderMatchProjectAmount(orderClientId,pjEl?pjEl.value:'');
  if(!m){
    if(force)showToast(orderClientId?'该客户的项目里没有可用的中标金额':'请先选择关联客户');
    return null;
  }
  el.value=String(Math.round(m.amount*100)/100);
  _ordAmtSrc=m;
  renderOrderAmountSrc(m);
  try{vfClear&&vfClear(el)}catch(e){}
  return m;
}

// 赢单瞬间的带入 + 口语化提示（用户点「赢单」时最容易漏填金额）
function orderAutoFillOnWon(){
  var before=String((document.getElementById('of-amount')||{}).value||'').trim();
  var m=orderAutoFillAmount(false);
  if(m&&!before){
    showToast('已从客户项目带入中标金额 ¥'+ordMoney(m.amount)+'，保存前请核对');
  }
  return m;
}

// ── 项目签约转订单 ──
// 标讯页 / 项目管理页共用：打开新建订单表单并带入客户、项目、金额、
// 签约阶段与赢单日期。确认框与「是否已转过」由调用方判断，这里只负责录入。
// opt: {clientId,clientName,projectName,amount,amountProj,amountHow,date,bidders,notePrefix}
async function orderOpenFromSignedProject(opt){
  opt=opt||{};
  switchTab('orders');
  await openOrderForm();
  // openOrderForm 里配置中心/自动编号是异步的，等一个 tick 再覆盖阶段，避免被默认值冲掉
  await new Promise(function(res){setTimeout(res,0)});
  var hasClient=!!opt.clientId;
  if(hasClient){
    orderClientId=opt.clientId;
    orderClientName=String(opt.clientName||'');
    var cs=document.getElementById('of-client-selected');
    if(cs){cs.style.display='block';cs.textContent='已选择: '+orderClientName}
    var search=document.getElementById('of-client-search');if(search)search.value='';
  }else{
    var search2=document.getElementById('of-client-search');
    if(search2)search2.value=String(opt.clientName||'');
    showToast('没匹配到客户档案，请在订单表单里选一下关联客户');
  }
  var pj=document.getElementById('of-project');
  if(pj)pj.value=String(opt.projectName||'');
  var amtEl=document.getElementById('of-amount');
  var amt=Number(opt.amount)||0;
  if(amtEl){
    if(amt>0){
      amtEl.value=String(Math.round(amt*100)/100);
      _ordAmtSrc={proj:opt.amountProj||{project_name:opt.projectName},amount:amt,how:opt.amountHow||'exact'};
      renderOrderAmountSrc(_ordAmtSrc);
    }else orderAutoFillAmount(false);
  }
  // 签约成功 = 落到签约阶段 + 赢单日期（业绩按赢单日期归月）
  var stages=(typeof orderWonStageList==='function')?orderWonStageList():ORDER_STAGES.slice();
  var signed='';
  for(var si=0;si<stages.length;si++)if(/签约|签订|中标|成交/.test(stages[si])){signed=stages[si];break}
  orderStage=signed||stages[stages.length-1]||'已签约';
  buildStageGrid();
  var wd=document.getElementById('of-won-date');
  if(wd&&!wd.value)wd.value=_todayStr();
  var note=[];
  note.push(String(opt.notePrefix||'')+'「'+String(opt.projectName||'')+'」签约转入');
  if(opt.date)note.push('项目日期 '+String(opt.date).slice(0,10));
  if(opt.bidders&&opt.bidders.length)note.push('中标单位 '+opt.bidders.join('、'));
  var notesEl=document.getElementById('of-notes');if(notesEl)notesEl.value=note.join(' · ');
  renderOrderResult();
  syncOrderWonFields();
  if(hasClient)showToast('项目资料已带入，核对后点保存即生成订单');
  return hasClient;
}

// 赢单日期 / 归属人 的显示（说明文字统一交给结果区，这里只留字段缺失告警）
function syncOrderWonFields(){
  var row=document.getElementById('of-won-row');
  var hint=document.getElementById('of-won-hint');
  if(!row||!hint)return;
  hint.textContent='';
  if(orderIsClosed(orderStage)){
    row.classList.add('hidden');
    return;
  }
  if(_orderHasWonCols===false){
    row.classList.add('hidden');
    hint.textContent='⚠ 订单表还没加「赢单日期 / 业绩归属人」字段：执行 sql/order_won_date_owner.sql 后才能按赢单日期归月（现在只能靠阶段名标记赢单）。';
    return;
  }
  row.classList.remove('hidden');
}

function closeOrderForm(){
  document.getElementById('order-form-modal').classList.add('hidden');
  orderEditId=null;orderClientId=null;orderClientName='';
}

function buildStageGrid(){
  var g=document.getElementById('order-stage-grid');
  if(!g)return;
  var list=orderWonStageList();
  // 只在阶段为空时给默认值。客户自定义阶段 / 历史结果阶段（「赢单/输单」）一律原样保留，
  // 不能因为「不在列表里」就改写成第一个阶段（这正是「点赢单跳到初步接触」的根因）。
  if(!orderStage)orderStage=list[0]||ORDER_STAGES[0]||'谈判中';
  var out='';
  for(var i=0;i<list.length;i++){
    out+='<div class="order-stage-opt'+(list[i]===orderStage?' selected':'')+'" onclick="selOrderStage(\''+jsStr(list[i])+'\')">'+h(list[i])+'</div>';
  }
  g.innerHTML=out;
  renderOrderResult();
  syncOrderWonFields();
}

// 订单结果区：赢单（绿）/ 丢单（红）二选一，未判定则都不亮
function renderOrderResult(){
  var res=orderUiResult(),won=res==='won',lost=res==='lost';
  var ew=document.getElementById('of-result-won');
  var el=document.getElementById('of-result-lost');
  if(ew)ew.classList.toggle('won-on',won);
  if(el)el.classList.toggle('lost-on',lost);
  var hint=document.getElementById('of-result-hint');
  if(!hint)return;
  if(lost){
    hint.innerHTML='🚫 已丢单：此单已关闭，不计入业绩 · <a href="javascript:void(0)" onclick="reopenOrder()">改为继续跟进</a>';
  }else if(won){
    hint.innerHTML='✅ 已赢单：计入业绩看板，按赢单日期归月';
  }else{
    hint.innerHTML='未判定：还没赢的订单不计入业绩，点「赢单」或「丢单」标记结果';
  }
}

// 第一个「算赢单」的阶段（配置中心自定义阶段名时也能落到正确的那个）
function firstWonStage(){
  return orderWonResultStage();
}

// 赢单：计入业绩。阶段原地不动（阶段是推进到哪一步，赢单是结果）
function markOrderWon(){
  var wasClosed=orderIsClosed(orderStage);
  var apply=function(){
    // 只有从「已关闭 / 空」恢复时才需要补一个推进阶段，落到最后一个推进态（赢=走到最后）
    if(wasClosed||!orderStage){
      var pl=orderWonStageList();
      orderStage=pl.length?pl[pl.length-1]:(ORDER_STAGES[0]||'谈判中');
    }
    var d=document.getElementById('of-won-date');
    if(d&&!d.value)d.value=_todayStr();
    // 没有 won_date 列的降级模式：只能靠阶段名表达结果，落到配置里的「赢单/输单」
    if(_orderHasWonCols===false){
      var rs=orderWonResultStage();
      if(rs)orderStage=rs;
    }
    buildStageGrid();
    syncOrderWonFields();
    // 标记赢单时金额还空着：按客户项目的中标金额补上（拿不到就保持原样，保存时会拦住）
    var _filled=orderAutoFillOnWon();
    var _wonMsg=wasClosed?'已撤销丢单并标记赢单，保存后计入业绩':'已标记赢单，保存后计入业绩';
    if(_filled)_wonMsg+='（金额已从客户项目带入）';
    showToast(_wonMsg);
  };
  if(wasClosed){
    confirmDialog('这单之前标记为丢单，要改成赢单并计入业绩吗？').then(function(ok){if(ok)apply()});
  }else apply();
}

// 丢单：关闭订单，不计业绩。已经计入业绩的需确认（业绩会消失）
function markOrderLost(){
  var wasWon=(orderUiResult()==='won');
  var apply=function(){
    orderStage=ORDER_CLOSED_STAGE;
    var d=document.getElementById('of-won-date');
    if(d)d.value='';
    buildStageGrid();
    syncOrderWonFields();
    showToast('已标记丢单，保存后关闭');
  };
  if(wasWon){
    confirmDialog('这单已经计入业绩，改成丢单后会从业绩看板移除，确定吗？').then(function(ok){if(ok)apply()});
  }else apply();
}

// 兼容旧入口
function closeOrderAsLost(){markOrderLost()}

function reopenOrder(){
  var list=orderWonStageList();
  orderStage=list[0]||'谈判中';
  buildStageGrid();
  syncOrderWonFields();
  showToast('已重新打开，当前阶段「'+orderStage+'」，保存后生效');
}

function selOrderStage(stage){
  orderStage=stage;
  var opts=document.querySelectorAll('.order-stage-opt');
  for(var i=0;i<opts.length;i++)opts[i].classList.toggle('selected',opts[i].textContent===stage);
  // 配置里的阶段名本身带赢单语义（如「已签约 / 中标」）时，顺手补赢单日期
  if(orderIsWon(stage)){
    var d=document.getElementById('of-won-date');
    if(d&&!String(d.value||'').trim())d.value=_todayStr();
    orderAutoFillAmount(false);   // 落到赢单阶段，金额空着就按项目中标价补上
  }
  renderOrderResult();
  syncOrderWonFields();
}

function searchOrderClient(){
  var q=(document.getElementById('of-client-search').value||'').trim().toLowerCase();
  var list=document.getElementById('of-client-list');
  if(q.length<2){list.classList.add('hidden');list.innerHTML='';return}
  // Show spinner while potentially loading
  if(!allClients.length){list.classList.remove('hidden');list.innerHTML='<div class="search-list-item" style="color:var(--text3)">加载客户中...</div>';loadClients().then(function(){searchOrderClient()});return}
  var matches=searchClientsByName(q,8);
  if(!matches.length){list.innerHTML='<div class="search-list-item" style="color:var(--text3)">无匹配客户</div>';list.classList.remove('hidden');return}
  var h='';
  for(var i=0;i<matches.length;i++)h+='<div class="search-list-item" onclick="pickOrderClient(\''+matches[i].id+'\',\''+escHtml(matches[i].name)+'\')"><div class="name">'+escHtml(matches[i].name)+'</div></div>';
  list.innerHTML=h;list.classList.remove('hidden');
}

function pickOrderClient(id,name){
  orderClientId=id;orderClientName=name;
  document.getElementById('of-client-search').value='';
  document.getElementById('of-client-list').classList.add('hidden');
  var cs=document.getElementById('of-client-selected');cs.style.display='block';cs.textContent='已选择: '+name;
  // 选中客户即可试着补金额（只补空，手填过的不动）
  orderAutoFillAmount(false);
}

// === Save Order ===
async function saveOrder(){
  dbg('[saveOrder] start',{orderEditId,orderClientId,orderStage,currentCompanyId});
  vfClearAll(document.getElementById('order-form-modal'));
  if(!orderClientId){vfMark(document.getElementById('of-client-search'),'请先选择关联客户');vfScrollToError();showToast('请选择关联客户');return}
  var numEl=document.getElementById('of-number');
  var number=numEl.value.trim();if(!number){vfMark(numEl,'请填写订单编号');vfScrollToError();return}
  var amtEl=document.getElementById('of-amount');
  // 兜底：金额还空着但客户项目里有中标金额，直接补上，别让必填校验把用户卡住
  if(!String(amtEl.value||'').trim())orderAutoFillAmount(false);
  var amountStr=amtEl.value.trim();
  if(!amountStr||isNaN(parseFloat(amountStr))||parseFloat(amountStr)<0){vfMark(amtEl,'请填写有效金额（不小于 0）');vfScrollToError();return}
  var amount=parseFloat(amountStr);
  var amountEnc=await encryptAmount(amount.toFixed(2));

  var order={
    client_id:orderClientId,
    order_number:number,
    project_name:document.getElementById('of-project').value.trim(),
    amount_enc:amountEnc,
    stage:orderStage,
    start_date:document.getElementById('of-start-date').value||null,
    expected_date:document.getElementById('of-expected-date').value||null,
    actual_date:document.getElementById('of-actual-date').value||null,
    notes:document.getElementById('of-notes').value.trim(),
    updated_at:new Date().toISOString()
  };
  if(!orderEditId)order.user_id=currentUser.id;

  // 业绩口径：赢单是「结果」，落在 won_date 上，与阶段名无关
  var wonEl=document.getElementById('of-won-date');
  var wonVal=wonEl?String(wonEl.value||'').trim():'';
  var _res=orderIsClosed(orderStage)?'lost':((wonVal||orderIsWon(orderStage))?'won':'open');
  if(_res!=='won')wonVal='';                        // 丢单 / 未判定不写，避免残留脏值
  else if(!wonVal)wonVal=_todayStr();               // 赢了就必须有归属月，没填用今天
  // 降级模式（订单表还没有 won_date 列）：只能靠阶段名表达结果，补一个结果阶段
  if(_res==='won'&&_orderHasWonCols===false&&!orderIsWon(orderStage)){
    var _rs=orderWonResultStage();
    if(_rs){orderStage=_rs;order.stage=_rs}
  }
  // 先按结果定好 stage，再取 order 里的值，避免上面改了 orderStage 但没同步
  if(_res==='lost')order.stage=ORDER_CLOSED_STAGE;
  var ownerEl=document.getElementById('of-owner');
  var ownerVal=(ownerEl&&ownerEl.value)||(currentUser?currentUser.id:'');
  if(_orderHasWonCols!==false){
    order.won_date=wonVal||null;
    order.owner_id=ownerVal||null;
  }

  var _degraded=false;
  // 降级（订单表还没有 won_date 列）时，赢单只能靠阶段名表达，否则业绩会凭空消失
  var _applyDegradedResult=function(){
    if(_res==='won'&&!orderIsWon(order.stage)){
      var rs=orderWonResultStage();
      if(rs)order.stage=rs;
    }
  };
  if(!orderEditId){
    order.company_id=currentCompanyId;
    dbg('[saveOrder] inserting order',{cols:Object.keys(order),vals:JSON.stringify(order)});
    var {error}=await sb.from('orders').insert(order);
    if(error&&_isMissingWonColError(error)){
      // 数据库还没执行升级 SQL：降级保存，避免阻塞下单
      _orderHasWonCols=false;_degraded=true;
      delete order.won_date;delete order.owner_id;
      _applyDegradedResult();
      var r2=await sb.from('orders').insert(order);
      error=r2.error;
    }
    if(error){console.error('[saveOrder] insert error',JSON.stringify(error));showToast('创建失败: '+(error.message||JSON.stringify(error)));return}
    showToast(_degraded?'订单已创建（订单表缺赢单日期字段，赢单已用阶段名标记，建议尽快执行 sql/order_won_date_owner.sql）':'订单已创建');
  }else{
    var {error:uerr}=await sb.from('orders').update(order).eq('id',orderEditId);
    if(uerr&&_isMissingWonColError(uerr)){
      _orderHasWonCols=false;_degraded=true;
      delete order.won_date;delete order.owner_id;
      _applyDegradedResult();
      var r3=await sb.from('orders').update(order).eq('id',orderEditId);
      uerr=r3.error;
    }
    if(uerr){showToast('更新失败: '+uerr.message);return}
    showToast(_degraded?'订单已更新（订单表缺赢单日期字段，赢单已用阶段名标记，建议尽快执行 sql/order_won_date_owner.sql）':'订单已更新');
  }
  closeOrderForm();
  await loadOrders();
  if(!document.getElementById('order-view').classList.contains('hidden'))renderOrders();
  else renderList();
}

// orders 表缺 won_date / owner_id 列的报错识别
function _isMissingWonColError(err){
  if(!err)return false;
  if(err.code==='42703'||err.code==='PGRST204')return true;
  var m=String(err.message||'')+' '+String(err.details||'');
  return /won_date|owner_id/.test(m);
}

function _todayStr(){
  var t=new Date();
  return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
}

async function loadOrders(){
  try{
    if(currentCompanyId)loadConfigCenter();
    var {data,error}=await sb.from('orders').select('*').eq('company_id',currentCompanyId).order('updated_at',{ascending:false});
    if(error){console.error('loadOrders:',error);return}
    allOrders=(data||[]);
    // 探测 orders 表是否已完成 won_date / owner_id 升级（空表时保持未知，保存时再兜底）
    if(allOrders.length)_orderHasWonCols=('won_date' in allOrders[0]);
    // Decrypt amounts + 归一化业绩字段
    for(var i=0;i<allOrders.length;i++){
      allOrders[i]._amount=allOrders[i].amount||0;
      try{
        var dec=await decryptAmount(allOrders[i].amount_enc||'');
        if(dec)allOrders[i]._amount=parseFloat(dec)||0;
      }catch(e){}
      allOrders[i]._wonDate=orderWonDate(allOrders[i]);
      allOrders[i]._won=(orderResultOf(allOrders[i])==='won');
      allOrders[i]._owner=orderOwnerId(allOrders[i]);
    }
  }catch(e){console.error('loadOrders error:',e)}
}

// 报表/业绩页可能先于订单页打开，这里保证 allOrders 已解密可用
async function ensureOrdersLoaded(){
  if(allOrders&&allOrders.length)return allOrders;
  await loadOrders();
  return allOrders;
}

function renderOrders(){
  var stageF=document.getElementById('order-stage-filter').value;
  var query=(document.getElementById('order-search').value||'').trim().toLowerCase();
  var list=allOrders.slice();

  if(stageF!=='all'){
    if(stageF===ORDER_CLOSED_STAGE)list=list.filter(function(o){return orderResultOf(o)==='lost'});
    else if(stageF===ORDER_WON_FILTER)list=list.filter(function(o){return orderResultOf(o)==='won'});
    else list=list.filter(function(o){return o.stage===stageF&&orderResultOf(o)!=='lost'});
  }
  if(query){
    list=list.filter(function(o){
      var cn='';var cl=allClients.find(function(x){return x.id===o.client_id});if(cl)cn=cl.name.toLowerCase();
      return (o.order_number||'').toLowerCase().indexOf(query)>=0||cn.indexOf(query)>=0||(o.project_name||'').toLowerCase().indexOf(query)>=0||(o.notes||'').toLowerCase().indexOf(query)>=0;
    });
  }

  _orderFiltered=list;
  var _osize=orderPageSize();
  var _opages=Math.max(1,Math.ceil(list.length/_osize));
  if(orderPage<1)orderPage=1;
  if(orderPage>_opages)orderPage=_opages;
  var pageList=list.slice((orderPage-1)*_osize,orderPage*_osize);

  // Stats（按「结果」统计，不再依赖客户自定义的阶段名）
  var statHtml='',totalAmt=0,wonAmt=0,lostAmt=0,openAmt=0;
  for(var i=0;i<list.length;i++){
    var a=list[i]._amount||0;
    totalAmt+=a;
    var _r=orderResultOf(list[i]);
    if(_r==='won')wonAmt+=a;
    else if(_r==='lost')lostAmt+=a;
    else openAmt+=a;
  }
  statHtml='<div class="order-stat"><div class="os-num">'+list.length+'</div><div class="os-label">订单数</div></div>';
  statHtml+='<div class="order-stat"><div class="os-num">'+formatMoney(totalAmt)+'</div><div class="os-label">总额</div></div>';
  statHtml+='<div class="order-stat"><div class="os-num">'+formatMoney(openAmt)+'</div><div class="os-label">推进中</div></div>';
  document.getElementById('order-stats').innerHTML=statHtml;

  // Grid
  var grid=document.getElementById('order-grid'),empty=document.getElementById('order-empty');
  if(list.length===0){grid.innerHTML='';empty.classList.remove('hidden');renderPagerInto('order-pager',0,_osize,orderPage,_opages,'goOrderPage');return}
  empty.classList.add('hidden');
  var html='';
  for(var i=0;i<pageList.length;i++){
    var o=pageList[i],sc=stageClass(o.stage);
    var cn='';var cl=allClients.find(function(x){return x.id===o.client_id});if(cl)cn=h(cl.name);
    var _ores=orderResultOf(o);
    // 赢单是结果，阶段徽标旁边单独标一个，避免和推进阶段混在一起
    var _obadge=(_ores==='won')?' <span class="stage-badge stage-won">赢单</span>':'';
    html+='<div class="order-card" onclick="openOrderForm(\''+o.id+'\')" style="--card-bar:'+stageColor(o.stage)+'">';
    html+='<div class="oc-number">#'+h(o.order_number||'')+' · <span class="stage-badge '+sc+'">'+h(orderStageLabel(o.stage))+'</span>'+_obadge+'</div>';
    html+='<div class="oc-header"><span class="oc-client">'+cn+'</span><span class="oc-amount">'+formatMoney(o._amount||0)+'</span></div>';
    if(o.project_name)html+='<div class="oc-project">📋 '+h(o.project_name)+'</div>';
    var dates=[];
    if(o.start_date)dates.push('起: '+o.start_date);
    if(o.expected_date)dates.push('预: '+o.expected_date);
    if(o.actual_date)dates.push('完: '+o.actual_date);
    if(dates.length)html+='<div class="oc-dates">'+dates.join(' · ')+'</div>';
    if(o.notes)html+='<div class="oc-notes">💬 '+h(o.notes)+'</div>';
    html+='</div>';
  }
  grid.innerHTML=html;
  renderPagerInto('order-pager',list.length,_osize,orderPage,_opages,'goOrderPage');
}

function formatMoney(v){
  if(v==null||isNaN(v=parseFloat(v)))return '0';
  if(v>=10000)return (v/10000).toFixed(1)+'万';
  return v.toFixed(0);
}
/** 精确金额：合同/中标金额要能核对到个位，「4.8万」会把 47,980 和 48,200 抹成同一个数 */
function fmtMoneyExact(v){
  var n=parseFloat(v);
  if(n==null||isNaN(n))return '';
  var neg=n<0;n=Math.abs(n);
  var s=n.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g,',');
  return (neg?'-¥':'¥')+s;
}
var fmtNum=formatMoney;

// === Delete Order ===
function confirmDeleteOrder(){document.getElementById('order-confirm').classList.remove('hidden');orderDeleteId=orderEditId}
async function doDeleteOrder(){
  if(!orderDeleteId)return;
  document.getElementById('order-confirm').classList.add('hidden');
  var {error}=await sb.from('orders').delete().eq('id',orderDeleteId);
  if(error){showToast('删除失败: '+error.message);return}
  showToast('订单已删除');
  closeOrderForm();
  await loadOrders();
  renderOrders();
  renderList();
}

// === Client Card: Add order summary ===
var _clientOrderCache={};
function getClientOrderSummary(clientId){
  if(_clientOrderCache[clientId])return _clientOrderCache[clientId];
  var orders=allOrders.filter(function(o){return o.client_id===clientId});
  var total=0,count=orders.length;
  for(var i=0;i<orders.length;i++)total+=orders[i]._amount||0;
  var r={count:count,total:total};
  _clientOrderCache[clientId]=r;
  return r;
}

// ============================================================
// 🏢 集成商分析：按集成商公司名聚合「做过的项目 / 历年中标金额 / 甲方客户」
// 数据源两处合并：
//   1) clients.projects 里的 bidder_company / bidder_name / bid_amount / bidding_date
//   2) lead_pool 里的 win_bidder / win_amount / win_date / buyer_norm
// 同一集成商 + 项目名 + 甲方 + 年份算一条（两处都记的项目不重复计数），
// 金额取较大的那条；金额口径为「中标金额」，没有填金额的单独计数不当作 0 拉低。
// ============================================================
// ============================================================
// 🎛 驾驶舱公共装饰：霓虹渐变 + 实时时钟（纯视觉，不参与数据口径）
// ============================================================
var _cpClockTimer=null;
function cpGradient(cv,from,to){
  try{
    var h=cv.height>10?cv.height:((cv.parentNode&&cv.parentNode.clientHeight)||240);
    var g=cv.getContext('2d').createLinearGradient(0,0,0,h);
    g.addColorStop(0,from);g.addColorStop(1,to);
    return g;
  }catch(e){return from}
}
function cpStartClock(){
  function tick(){
    var t=new Date();
    var s=('0'+t.getHours()).slice(-2)+':'+('0'+t.getMinutes()).slice(-2)+':'+('0'+t.getSeconds()).slice(-2);
    // 所有带 data-cp-time 的驾驶舱抬头统一走秒（报表 7 个面板 + 总览 5 个面板）
    var els=document.querySelectorAll('[data-cp-time]');
    for(var i=0;i<els.length;i++)els[i].textContent=s;
  }
  tick();
  if(_cpClockTimer)return;
  _cpClockTimer=setInterval(tick,1000);
}

// 驾驶舱下的 Chart.js 全局配色：报表页 / 总览页打开时切成深色，离开时还原，
// 避免客户详情、订单等浅色页面的图表被一起改黑。
var _cpChartOrig=null;
function cpChartTheme(on){
  if(typeof Chart==='undefined'||!Chart.defaults)return;
  var tt=Chart.defaults.plugins&&Chart.defaults.plugins.tooltip;
  if(!_cpChartOrig){
    _cpChartOrig={
      color:Chart.defaults.color,
      borderColor:Chart.defaults.borderColor,
      tooltipBg:tt?tt.backgroundColor:undefined,
      tooltipTitle:tt?tt.titleColor:undefined,
      tooltipBody:tt?tt.bodyColor:undefined,
      tooltipBorder:tt?tt.borderColor:undefined,
      tooltipBorderWidth:tt?tt.borderWidth:undefined
    };
  }
  var o=_cpChartOrig;
  if(on){
    Chart.defaults.color='#A9BCDD';
    Chart.defaults.borderColor='rgba(88,166,255,.14)';
    if(tt){
      tt.backgroundColor='rgba(8,18,36,.94)';
      tt.titleColor='#E6EEFF';
      tt.bodyColor='#CFE6FF';
      tt.borderColor='rgba(88,166,255,.30)';
      tt.borderWidth=1;
    }
  }else{
    Chart.defaults.color=o.color;
    Chart.defaults.borderColor=o.borderColor;
    if(tt){
      tt.backgroundColor=o.tooltipBg;
      tt.titleColor=o.tooltipTitle;
      tt.bodyColor=o.tooltipBody;
      tt.borderColor=o.tooltipBorder;
      tt.borderWidth=o.tooltipBorderWidth;
    }
  }
}

var _vendorCache=null;
var _vendorLoading=null;
var _vendorLastRows=[];
var _vendorLastCompany='';

function vendorNorm(s){
  return String(s==null?'':s).replace(/[\s\u3000（）()\[\]【】"']/g,'').toLowerCase();
}
function vendorNames(v){
  if(v==null||v==='')return [];
  if(Array.isArray(v))return v.map(function(x){return String(x||'').trim()}).filter(Boolean);
  var s=String(v).trim();
  if(s.charAt(0)==='['){
    try{var a=JSON.parse(s);if(Array.isArray(a))return vendorNames(a)}catch(e){}
  }
  return s.split(/[、,，;；|\/]+/).map(function(x){return x.trim()}).filter(Boolean);
}
function vendorNum(v){
  if(v==null||v==='')return 0;
  if(typeof v==='number')return v>0?v:0;
  var s=String(v).replace(/[,，¥￥\s]/g,'');
  var m=s.match(/^([0-9.]+)(万|亿)?$/i);
  if(!m)return 0;
  var n=parseFloat(m[1]);
  if(!(n>0))return 0;
  return m[2]==='万'?n*10000:(m[2]==='亿'?n*100000000:n);
}
function vendorMoney(v){
  if(!(v>0))return '—';
  if(v>=100000000)return '¥'+(v/100000000).toFixed(2)+'亿';
  if(v>=10000)return '¥'+(v/10000).toFixed(1)+'万';
  return '¥'+v.toFixed(0);
}
function vendorDateOf(p){
  var d=String(p&&(p.win_date||p.bidding_date||p.date||p.publish_date)||'').slice(0,10);
  return /^\d{4}-\d{2}-\d{2}/.test(d)?d:'';
}
function vendorRowsBuild(clients,leads){
  var map={};
  function add(vendor,project,buyer,date,amount,source,clientId){
    if(!vendor)return;
    var key=vendorNorm(vendor)+'|'+vendorNorm(project)+'|'+vendorNorm(buyer)+'|'+String(date||'').slice(0,4);
    var row=map[key];
    if(!row){
      row={vendor:vendor,project:String(project||'').trim()||'未命名项目',
        buyer:String(buyer||'').trim(),date:date||'',year:String(date||'').slice(0,4)||'未知',
        amount:0,source:source||'',clientId:clientId||'',hits:0};
      map[key]=row;
    }
    row.hits++;
    var amt=vendorNum(amount);
    if(amt>row.amount)row.amount=amt;
    if(!row.date&&date){row.date=date;row.year=date.slice(0,4)}
    if(source&&!row.source)row.source=source;
  }
  (clients||[]).forEach(function(c){
    var ps=[];
    try{ps=JSON.parse(c.projects||'[]');if(!Array.isArray(ps))ps=[]}catch(e){ps=[]}
    ps.forEach(function(p){
      p=p||{};
      var firms=vendorNames(p.bidder_company);
      if(!firms.length)firms=vendorNames(p.bidder_name);
      var src=p.ai_source?('AI导入:'+p.ai_source):'客户项目';
      firms.forEach(function(f){add(f,p.project_name,c.name,vendorDateOf(p),p.bid_amount,src,c.id)});
    });
  });
  (leads||[]).forEach(function(l){
    var firms=vendorNames(l.win_bidder);
    if(!firms.length)return;
    firms.forEach(function(f){add(f,l.project_name,l.buyer_norm||l.name,vendorDateOf(l),l.win_amount,'中标线索','')});
  });
  var rows=[];
  for(var k in map)rows.push(map[k]);
  rows.sort(function(a,b){return a.date<b.date?1:(a.date>b.date?-1:0)});
  return rows;
}
async function vendorLeadsAll(){
  try{
    var r=await callAdmin('select','lead_pool',{query:'*',filters:[
      {col:'company_id',op:'eq',val:currentCompanyId},{col:'',op:'limit',val:'50000'}]});
    if(r&&Array.isArray(r.data)&&r.data.length)return r.data;
  }catch(e){}
  var out=[],off=0;
  try{
    for(;;){
      var q=await sb.from('lead_pool').select('*').eq('company_id',currentCompanyId).range(off,off+999);
      if(q.error||!q.data||!q.data.length)break;
      out=out.concat(q.data);
      if(q.data.length<1000)break;
      off+=1000;
    }
  }catch(e){}
  return out;
}
async function vendorEnsureData(force){
  if(_vendorCache&&!force)return _vendorCache;
  if(_vendorLoading)return _vendorLoading;
  _vendorLoading=(async function(){
    if(!allClients||!allClients.length){try{await loadClients()}catch(e){}}
    var leads=await vendorLeadsAll();
    var rows=vendorRowsBuild(allClients||[],leads);
    var byName={},counts={};
    rows.forEach(function(r){
      var k=vendorNorm(r.vendor);
      if(!byName[k])byName[k]=r.vendor;
      counts[k]=(counts[k]||0)+1;
    });
    var names=Object.keys(byName).map(function(k){return byName[k]});
    names.sort(function(a,b){return (counts[vendorNorm(b)]||0)-(counts[vendorNorm(a)]||0)});
    _vendorCache={rows:rows,byName:byName,names:names,counts:counts};
    return _vendorCache;
  })();
  try{return await _vendorLoading}finally{_vendorLoading=null}
}
function vendorCacheNames(){return _vendorCache?_vendorCache.names:[]}
function vendorMatch(q){
  var needle=vendorNorm(q);
  if(!needle)return [];
  var exact=[],partial=[];
  vendorCacheNames().forEach(function(name){
    var k=vendorNorm(name);
    if(k===needle)exact.push(name);
    else if(k.indexOf(needle)>=0)partial.push(name);
  });
  return exact.concat(partial.sort(function(a,b){return a.length-b.length}));
}
function vendorPick(name){
  var inp=document.getElementById('rp-vendor-q');
  if(inp)inp.value=name;
  renderVendorAnalysis(name);
}
async function vendorSuggest(){
  var inp=document.getElementById('rp-vendor-q');
  if(!inp)return;
  var q=inp.value.trim();
  var dl=document.getElementById('rp-vendor-list');
  var hint=document.getElementById('rp-vendor-match');
  var cands=document.getElementById('rp-vendor-cands');
  if(!q){
    if(dl)dl.innerHTML='';
    if(hint)hint.textContent='';
    if(cands){cands.innerHTML='';cands.classList.add('hidden')}
    return;
  }
  await vendorEnsureData();
  var ms=vendorMatch(q).slice(0,30);
  if(dl)dl.innerHTML=ms.map(function(n){return '<option value="'+h(n)+'"></option>'}).join('');
  if(hint)hint.textContent=ms.length?('匹配 '+ms.length+' 家'):'没有匹配的公司';
  if(cands){
    if(ms.length>1&&vendorNorm(ms[0])!==vendorNorm(q)){
      cands.classList.remove('hidden');
      cands.innerHTML='<span style="font-size:12px;color:var(--text3)">候选：</span>'+
        ms.slice(0,12).map(function(n){return '<span class="vendor-chip" data-name="'+h(n)+'" onclick="vendorPick(this.dataset.name)">'+h(n)+'</span>'}).join('');
    }else{cands.innerHTML='';cands.classList.add('hidden')}
  }
}
async function renderVendorPanel(){
  var hot=document.getElementById('rp-vendor-hot');
  if(!hot)return;
  cpStartClock();
  await vendorEnsureData();
  var c=_vendorCache;
  if(!c||!c.names.length){hot.innerHTML='暂无集成商数据：先在客户项目里录入中标单位或采集中标公告';return}
  hot.innerHTML='<b>热门集成商：</b> '+c.names.slice(0,12).map(function(n){
    return '<span class="vendor-chip" data-name="'+h(n)+'" onclick="vendorPick(this.dataset.name)">'+h(n)+'（'+c.counts[vendorNorm(n)]+'）</span>';
  }).join('');
}
async function renderVendorAnalysis(name){
  var box=document.getElementById('rp-vendor-result');
  if(!box)return;
  var inp=document.getElementById('rp-vendor-q');
  var q=String(name==null?(inp?inp.value:''):name).trim();
  if(!q){box.innerHTML='<div class="empty-state">请先输入集成商公司名称</div>';return}
  await vendorEnsureData();
  var ms=vendorMatch(q);
  if(!ms.length){box.innerHTML='<div class="empty-state">没找到「'+h(q)+'」的集成商记录，可试试关键词或核对项目里的中标单位名称。</div>';return}
  var chosen=ms[0];
  if(ms.length>1&&vendorNorm(chosen)!==vendorNorm(q)){
    box.innerHTML='<div class="empty-state">匹配到 '+ms.length+' 家，请点上方的候选公司查看。</div>';
    return;
  }
  var rows=_vendorCache.rows.filter(function(r){return vendorNorm(r.vendor)===vendorNorm(chosen)});
  _vendorLastRows=rows;_vendorLastCompany=chosen;
  var sum=0,miss=0,years={},customers={};
  rows.forEach(function(r){
    if(r.amount>0){sum+=r.amount}else{miss++}
    years[r.year]=(years[r.year]||0)+r.amount;
    var b=r.buyer||'（未填甲方）';
    if(!customers[b])customers[b]={count:0,amount:0,last:''};
    customers[b].count++;
    customers[b].amount+=r.amount;
    if(r.date>customers[b].last)customers[b].last=r.date;
  });
  var custNames=Object.keys(customers).sort(function(a,b){return customers[b].amount-customers[a].amount});
  var yKeys=Object.keys(years).filter(function(y){return y!=='未知'}).sort();
  var html='<div class="vendor-kpis">'
    +'<div class="vendor-kpi"><span><i>🧩</i>做过的项目</span><b>'+rows.length+'</b></div>'
    +'<div class="vendor-kpi"><span><i>🏛</i>甲方客户</span><b>'+custNames.length+'</b></div>'
    +'<div class="vendor-kpi"><span><i>💰</i>中标金额合计</span><b>'+vendorMoney(sum)+'</b></div>'
    +'<div class="vendor-kpi"><span><i>📝</i>金额待补</span><b>'+miss+' 项</b></div>'
    +'</div>';
  if(yKeys.length){
    html+='<div class="vendor-sec"><h4>📊 历年中标金额</h4><div class="an-chart-wrap" style="height:220px"><canvas id="rp-vendor-chart"></canvas></div></div>';
  }
  html+='<div class="vendor-sec"><h4>📋 做过的项目（'+rows.length+'）</h4><div style="overflow-x:auto"><table class="report-table"><thead><tr><th>中标日期</th><th>项目</th><th>甲方客户</th><th>中标金额</th><th>来源</th></tr></thead><tbody>';
  rows.forEach(function(r){
    html+='<tr><td>'+h(r.date||'—')+'</td><td>'+h(r.project)+'</td><td>'+h(r.buyer||'—')+'</td><td>'+vendorMoney(r.amount)+'</td><td>'+h(r.source||'—')+'</td></tr>';
  });
  html+='</tbody></table></div></div>';
  html+='<div class="vendor-sec"><h4>🏛 他的客户（'+custNames.length+'）</h4><div style="overflow-x:auto"><table class="report-table"><thead><tr><th>甲方客户</th><th>项目数</th><th>累计金额</th><th>最近合作</th></tr></thead><tbody>';
  custNames.forEach(function(b){
    var x=customers[b];
    html+='<tr><td>'+h(b)+'</td><td>'+x.count+'</td><td>'+vendorMoney(x.amount)+'</td><td>'+h(x.last||'—')+'</td></tr>';
  });
  html+='</tbody></table></div></div>';
  // 集成商自己的客户档案下若已有联系人，一并列出来（手机号从 CRM 读，不猜）
  var firm=null;
  (allClients||[]).forEach(function(c){
    if(vendorNorm(c.name)===vendorNorm(chosen)&&/集成商|供应商|科技|信息技术|网络/.test(String(c.type||'')))firm=c;
  });
  if(!firm)(allClients||[]).forEach(function(c){if(vendorNorm(c.name)===vendorNorm(chosen))firm=c});
  if(firm){
    var cs=(allContacts||[]).filter(function(c){return c.client_id===firm.id&&!c.deleted_at});
    html+='<div class="vendor-sec"><h4>👤 该集成商档案下的联系人（'+cs.length+'）</h4>';
    if(cs.length){
      html+='<div style="overflow-x:auto"><table class="report-table"><thead><tr><th>姓名</th><th>职位</th><th>电话</th><th>备注</th></tr></thead><tbody>';
      cs.forEach(function(c){
        var phones=[];try{phones=JSON.parse(c.phone||'[]')}catch(e){}
        html+='<tr><td>'+h(c.name)+'</td><td>'+h(c.position||'—')+'</td><td>'+h((Array.isArray(phones)?phones:[]).join(' / ')||'—')+'</td><td>'+h(c.notes||'—')+'</td></tr>';
      });
      html+='</tbody></table></div>';
    }else html+='<div class="empty-state">该集成商客户档案下暂无联系人</div>';
    html+='</div>';
  }
  box.innerHTML=html;
  if(yKeys.length){
    _destroyReportChart('vendorYear');
    var ctx=document.getElementById('rp-vendor-chart');
    if(ctx){
      _reportCharts.vendorYear=new Chart(ctx,{
        type:'bar',
        data:{labels:yKeys,datasets:[{label:'中标金额',data:yKeys.map(function(y){return years[y]}),
          backgroundColor:cpGradient(ctx,'rgba(34,211,238,.85)','rgba(34,211,238,.08)'),
          borderColor:'#22D3EE',borderWidth:1,borderRadius:6,hoverBackgroundColor:'#67E8F9'}]},
        options:{responsive:true,maintainAspectRatio:false,
          plugins:{legend:{display:false},tooltip:{backgroundColor:'rgba(8,16,32,.94)',borderColor:'rgba(56,189,248,.35)',borderWidth:1,titleColor:'#E6EEFF',bodyColor:'#BBD2F2',padding:10,cornerRadius:8,callbacks:{label:function(c){return '中标金额 '+vendorMoney(c.parsed.y)}}}},
          scales:{
            x:{grid:{color:'rgba(120,170,255,.07)'},border:{color:'rgba(120,170,255,.16)'},ticks:{color:'#8FA9CE',font:{size:11}}},
            y:{grid:{color:'rgba(120,170,255,.09)'},border:{display:false},ticks:{color:'#8FA9CE',font:{size:11},callback:function(v){return v>=10000?(v/10000).toFixed(0)+'万':v}}}
          }}
      });
    }
  }
}
function exportVendorCSV(){
  if(!_vendorLastRows.length){showToast('请先查询一家集成商');return}
  var csv=['年份,项目名称,甲方客户,中标日期,金额(元),数据来源'].join('\n');
  _vendorLastRows.forEach(function(r){
    csv+=[r.year,r.project,r.buyer,r.date,r.amount,r.source].map(function(v){
      return '"'+String(v==null?'':v).replace(/"/g,'""')+'"';
    }).join(',')+'\n';
  });
  try{
    var blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='集成商_'+_vendorLastCompany+'.csv';
    document.body.appendChild(a);a.click();document.body.removeChild(a);
    setTimeout(function(){URL.revokeObjectURL(a.href)},1000);
    showToast('已导出 '+_vendorLastRows.length+' 条');
  }catch(e){showToast('导出失败：'+e.message)}
}

// ============================================================
// 🏛 甲方分析：按甲方名称聚合「近年招标走势 / 合作单位 / 项目明细」
// 数据源与集成商分析相同（clients.projects + lead_pool），视角换成甲方：
// 同一甲方 + 项目 + 合作单位 + 年份算一条，金额取两处较大的那条；
// 未填中标单位的项目也计入招标走势，但不算作合作单位。
// ============================================================
var _buyerCache=null;
var _buyerLoading=null;
var _buyerLastRows=[];
var _buyerLastCompany='';

function buyerNorm(s){return vendorNorm(s)}

function buyerRowsBuild(clients,leads){
  var map={};
  function add(buyer,project,vendor,date,amount,source,clientId){
    if(!buyer)return;
    var key=buyerNorm(buyer)+'|'+buyerNorm(project)+'|'+buyerNorm(vendor)+'|'+String(date||'').slice(0,4);
    var row=map[key];
    if(!row){
      row={buyer:buyer,project:String(project||'').trim()||'未命名项目',
        vendor:String(vendor||'').trim(),date:date||'',year:String(date||'').slice(0,4)||'未知',
        amount:0,source:source||'',clientId:clientId||'',hits:0};
      map[key]=row;
    }
    row.hits++;
    var amt=vendorNum(amount);
    if(amt>row.amount)row.amount=amt;
    if(!row.date&&date){row.date=date;row.year=date.slice(0,4)}
    if(source&&!row.source)row.source=source;
  }
  (clients||[]).forEach(function(c){
    var ps=[];
    try{ps=JSON.parse(c.projects||'[]');if(!Array.isArray(ps))ps=[]}catch(e){ps=[]}
    ps.forEach(function(p){
      p=p||{};
      var firms=vendorNames(p.bidder_company);
      if(!firms.length)firms=vendorNames(p.bidder_name);
      if(!firms.length)firms=[''];   // 没有中标单位也计入该甲方的招标走势
      var src=p.ai_source?('AI导入:'+p.ai_source):'客户项目';
      firms.forEach(function(f){add(c.name,p.project_name,f,vendorDateOf(p),p.bid_amount,src,c.id)});
    });
  });
  (leads||[]).forEach(function(l){
    var buyer=l.buyer_norm||l.name;
    if(!buyer)return;
    var firms=vendorNames(l.win_bidder);
    if(!firms.length)firms=[''];
    firms.forEach(function(f){add(buyer,l.project_name,f,vendorDateOf(l),l.win_amount,'中标线索','')});
  });
  var rows=[];
  for(var k in map)rows.push(map[k]);
  rows.sort(function(a,b){return a.date<b.date?1:(a.date>b.date?-1:0)});
  return rows;
}
async function buyerLeadsAll(){
  try{
    var r=await callAdmin('select','lead_pool',{query:'*',filters:[
      {col:'company_id',op:'eq',val:currentCompanyId},{col:'',op:'limit',val:'50000'}]});
    if(r&&Array.isArray(r.data)&&r.data.length)return r.data;
  }catch(e){}
  var out=[],off=0;
  try{
    for(;;){
      var q=await sb.from('lead_pool').select('*').eq('company_id',currentCompanyId).range(off,off+999);
      if(q.error||!q.data||!q.data.length)break;
      out=out.concat(q.data);
      if(q.data.length<1000)break;
      off+=1000;
    }
  }catch(e){}
  return out;
}
async function buyerEnsureData(force){
  if(_buyerCache&&!force)return _buyerCache;
  if(_buyerLoading)return _buyerLoading;
  _buyerLoading=(async function(){
    if(!allClients||!allClients.length){try{await loadClients()}catch(e){}}
    var leads=await buyerLeadsAll();
    var rows=buyerRowsBuild(allClients||[],leads);
    var byName={},counts={};
    rows.forEach(function(r){
      var k=buyerNorm(r.buyer);
      if(!byName[k])byName[k]=r.buyer;
      counts[k]=(counts[k]||0)+1;
    });
    var names=Object.keys(byName).map(function(k){return byName[k]});
    names.sort(function(a,b){return (counts[buyerNorm(b)]||0)-(counts[buyerNorm(a)]||0)});
    _buyerCache={rows:rows,byName:byName,names:names,counts:counts};
    return _buyerCache;
  })();
  try{return await _buyerLoading}finally{_buyerLoading=null}
}
function buyerCacheNames(){return _buyerCache?_buyerCache.names:[]}
function buyerMatch(q){
  var needle=buyerNorm(q);
  if(!needle)return [];
  var exact=[],partial=[];
  buyerCacheNames().forEach(function(name){
    var k=buyerNorm(name);
    if(k===needle)exact.push(name);
    else if(k.indexOf(needle)>=0)partial.push(name);
  });
  return exact.concat(partial.sort(function(a,b){return a.length-b.length}));
}
function buyerPick(name){
  var inp=document.getElementById('rp-buyer-q');
  if(inp)inp.value=name;
  renderBuyerAnalysis(name);
}
async function buyerSuggest(){
  var inp=document.getElementById('rp-buyer-q');
  if(!inp)return;
  var q=inp.value.trim();
  var dl=document.getElementById('rp-buyer-list');
  var hint=document.getElementById('rp-buyer-match');
  var cands=document.getElementById('rp-buyer-cands');
  if(!q){
    if(dl)dl.innerHTML='';
    if(hint)hint.textContent='';
    if(cands){cands.innerHTML='';cands.classList.add('hidden')}
    return;
  }
  await buyerEnsureData();
  var ms=buyerMatch(q).slice(0,30);
  if(dl)dl.innerHTML=ms.map(function(n){return '<option value="'+h(n)+'"></option>'}).join('');
  if(hint)hint.textContent=ms.length?('匹配 '+ms.length+' 家'):'没有匹配的甲方';
  if(cands){
    if(ms.length>1&&buyerNorm(ms[0])!==buyerNorm(q)){
      cands.classList.remove('hidden');
      cands.innerHTML='<span style="font-size:12px;color:var(--text3)">候选：</span>'+
        ms.slice(0,12).map(function(n){return '<span class="vendor-chip" data-name="'+h(n)+'" onclick="buyerPick(this.dataset.name)">'+h(n)+'</span>'}).join('');
    }else{cands.innerHTML='';cands.classList.add('hidden')}
  }
}
async function renderBuyerPanel(){
  var hot=document.getElementById('rp-buyer-hot');
  if(!hot)return;
  cpStartClock();
  await buyerEnsureData();
  var c=_buyerCache;
  if(!c||!c.names.length){hot.innerHTML='暂无甲方招标数据：先在客户项目里录入项目或采集中标公告';return}
  hot.innerHTML='<b>热门甲方：</b> '+c.names.slice(0,12).map(function(n){
    return '<span class="vendor-chip" data-name="'+h(n)+'" onclick="buyerPick(this.dataset.name)">'+h(n)+'（'+c.counts[buyerNorm(n)]+'）</span>';
  }).join('');
}
async function renderBuyerAnalysis(name){
  var box=document.getElementById('rp-buyer-result');
  if(!box)return;
  var inp=document.getElementById('rp-buyer-q');
  var q=String(name==null?(inp?inp.value:''):name).trim();
  if(!q){box.innerHTML='<div class="empty-state">请先输入甲方公司名称</div>';return}
  await buyerEnsureData();
  var ms=buyerMatch(q);
  if(!ms.length){box.innerHTML='<div class="empty-state">没找到「'+h(q)+'」的甲方记录，可试试关键词或核对客户名称。</div>';return}
  var chosen=ms[0];
  if(ms.length>1&&buyerNorm(chosen)!==buyerNorm(q)){
    box.innerHTML='<div class="empty-state">匹配到 '+ms.length+' 家，请点上方的候选甲方查看。</div>';
    return;
  }
  var rows=_buyerCache.rows.filter(function(r){return buyerNorm(r.buyer)===buyerNorm(chosen)});
  _buyerLastRows=rows;_buyerLastCompany=chosen;
  var sum=0,miss=0,years={},partners={};
  rows.forEach(function(r){
    if(r.amount>0){sum+=r.amount}else{miss++}
    if(!years[r.year])years[r.year]={count:0,amount:0};
    years[r.year].count++;
    years[r.year].amount+=r.amount;
    var v=r.vendor||'（未填中标单位）';
    if(!partners[v])partners[v]={count:0,amount:0,last:''};
    partners[v].count++;
    partners[v].amount+=r.amount;
    if(r.date>partners[v].last)partners[v].last=r.date;
  });
  var partnerNames=Object.keys(partners).filter(function(v){return v!=='（未填中标单位）'})
    .sort(function(a,b){return partners[b].count-partners[a].count||partners[b].amount-partners[a].amount});
  var noVendor=partners['（未填中标单位）']||null;
  var maxCount=partnerNames.length?partners[partnerNames[0]].count:0;
  var yKeys=Object.keys(years).filter(function(y){return y!=='未知'}).sort();
  var html='<div class="vendor-kpis">'
    +'<div class="vendor-kpi"><span><i>🎯</i>招标项目</span><b>'+rows.length+'</b></div>'
    +'<div class="vendor-kpi"><span><i>🤝</i>合作单位</span><b>'+partnerNames.length+'</b></div>'
    +'<div class="vendor-kpi"><span><i>💰</i>招标金额合计</span><b>'+vendorMoney(sum)+'</b></div>'
    +'<div class="vendor-kpi"><span><i>📝</i>金额待补</span><b>'+miss+' 项</b></div>'
    +'</div>';
  if(yKeys.length){
    html+='<div class="vendor-sec"><h4>📈 近几年招标走势</h4><div class="an-chart-wrap" style="height:240px"><canvas id="rp-buyer-chart"></canvas></div></div>';
    html+='<div class="vendor-sec"><h4>🗓 逐年明细</h4><div style="overflow-x:auto"><table class="report-table"><thead><tr><th>年份</th><th>项目数</th><th>招标金额</th><th>占总额</th></tr></thead><tbody>';
    yKeys.forEach(function(y){
      var yy=years[y];
      html+='<tr><td>'+h(y)+'</td><td>'+yy.count+'</td><td>'+vendorMoney(yy.amount)+'</td><td>'+(sum>0?(yy.amount/sum*100).toFixed(1)+'%':'—')+'</td></tr>';
    });
    html+='</tbody></table></div></div>';
  }
  html+='<div class="vendor-sec"><h4>🤝 合作单位（按合作次数排序）</h4><div style="overflow-x:auto"><table class="report-table"><thead><tr><th>合作单位</th><th>合作次数</th><th>累计中标金额</th><th>最近合作</th></tr></thead><tbody>';
  if(!partnerNames.length)html+='<tr><td colspan="4" style="color:var(--text3)">该甲方暂未录入中标合作单位</td></tr>';
  partnerNames.forEach(function(v){
    var x=partners[v];
    var top=(maxCount>1&&x.count===maxCount)?' class="buyer-top"':'';
    html+='<tr'+top+'><td>'+h(v)+'</td><td>'+x.count+'</td><td>'+vendorMoney(x.amount)+'</td><td>'+h(x.last||'—')+'</td></tr>';
  });
  html+='</tbody></table></div>';
  if(noVendor)html+='<div class="buyer-note">另有 '+noVendor.count+' 个项目未填中标单位，已计入招标走势但不算合作单位</div>';
  html+='</div>';
  html+='<div class="vendor-sec"><h4>📋 招标项目明细（'+rows.length+'）</h4><div style="overflow-x:auto"><table class="report-table"><thead><tr><th>招标日期</th><th>项目</th><th>中标/合作单位</th><th>金额</th><th>来源</th></tr></thead><tbody>';
  rows.forEach(function(r){
    html+='<tr><td>'+h(r.date||'—')+'</td><td>'+h(r.project)+'</td><td>'+h(r.vendor||'—')+'</td><td>'+vendorMoney(r.amount)+'</td><td>'+h(r.source||'—')+'</td></tr>';
  });
  html+='</tbody></table></div></div>';
  var firm=null;
  (allClients||[]).forEach(function(c){if(buyerNorm(c.name)===buyerNorm(chosen))firm=c});
  if(firm){
    var cs=(allContacts||[]).filter(function(c){return c.client_id===firm.id&&!c.deleted_at});
    html+='<div class="vendor-sec"><h4>👤 该甲方档案下的联系人（'+cs.length+'）</h4>';
    if(cs.length){
      html+='<div style="overflow-x:auto"><table class="report-table"><thead><tr><th>姓名</th><th>职位</th><th>电话</th><th>备注</th></tr></thead><tbody>';
      cs.forEach(function(c){
        var phones=[];try{phones=JSON.parse(c.phone||'[]')}catch(e){}
        html+='<tr><td>'+h(c.name)+'</td><td>'+h(c.position||'—')+'</td><td>'+h((Array.isArray(phones)?phones:[]).join(' / ')||'—')+'</td><td>'+h(c.notes||'—')+'</td></tr>';
      });
      html+='</tbody></table></div>';
    }else html+='<div class="empty-state">该甲方客户档案下暂无联系人</div>';
    html+='</div>';
  }
  box.innerHTML=html;
  if(yKeys.length){
    _destroyReportChart('buyerYear');
    var ctx=document.getElementById('rp-buyer-chart');
    if(ctx){
      _reportCharts.buyerYear=new Chart(ctx,{
        type:'bar',
        data:{labels:yKeys,datasets:[
          {label:'招标金额',data:yKeys.map(function(y){return years[y].amount}),
            backgroundColor:cpGradient(ctx,'rgba(34,211,238,.85)','rgba(34,211,238,.08)'),
            borderColor:'#22D3EE',borderWidth:1,borderRadius:6,hoverBackgroundColor:'#67E8F9',yAxisID:'y',order:2},
          {label:'项目数',data:yKeys.map(function(y){return years[y].count}),type:'line',
            borderColor:'#A78BFA',backgroundColor:'rgba(167,139,250,.12)',borderWidth:2,
            pointBackgroundColor:'#A78BFA',pointBorderColor:'#0B1220',pointBorderWidth:2,pointRadius:3,pointHoverRadius:5,
            tension:.35,fill:false,yAxisID:'y1',order:1}
        ]},
        options:{responsive:true,maintainAspectRatio:false,
          interaction:{mode:'index',intersect:false},
          plugins:{legend:{display:true,labels:{color:'#A9BCDD',usePointStyle:true,boxWidth:8,font:{size:11}}},
            tooltip:{backgroundColor:'rgba(8,16,32,.94)',borderColor:'rgba(56,189,248,.35)',borderWidth:1,titleColor:'#E6EEFF',bodyColor:'#BBD2F2',padding:10,cornerRadius:8,
              callbacks:{label:function(c){
                return c.datasetIndex===0?('招标金额 '+vendorMoney(c.parsed.y)):('项目数 '+c.parsed.y);
              }}}},
          scales:{
            x:{grid:{color:'rgba(120,170,255,.07)'},border:{color:'rgba(120,170,255,.16)'},ticks:{color:'#8FA9CE',font:{size:11}}},
            y:{position:'left',grid:{color:'rgba(120,170,255,.09)'},border:{display:false},
              ticks:{color:'#8FA9CE',font:{size:11},callback:function(v){return v>=10000?(v/10000).toFixed(0)+'万':v}}},
            y1:{position:'right',grid:{drawOnChartArea:false},border:{display:false},
              ticks:{color:'#A78BFA',stepSize:1,font:{size:11}}}
          }}
      });
    }
  }
}
function exportBuyerCSV(){
  if(!_buyerLastRows.length){showToast('请先查询一家甲方');return}
  var csv=['年份,项目名称,中标/合作单位,招标日期,金额(元),数据来源'].join('\n');
  _buyerLastRows.forEach(function(r){
    csv+=[r.year,r.project,r.vendor,r.date,r.amount,r.source].map(function(v){
      return '"'+String(v==null?'':v).replace(/"/g,'""')+'"';
    }).join(',')+'\n';
  });
  try{
    var blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='甲方_'+_buyerLastCompany+'.csv';
    document.body.appendChild(a);a.click();document.body.removeChild(a);
    setTimeout(function(){URL.revokeObjectURL(a.href)},1000);
    showToast('已导出 '+_buyerLastRows.length+' 条');
  }catch(e){showToast('导出失败：'+e.message)}
}

// 全站深色皮肤（body.dk）：Chart.defaults 是全局配置，启动即切深色，
// 否则总览/订单/业绩等页面首次渲染的图表仍是黑轴黑字。
if(document.body.classList.contains('dk')&&typeof cpChartTheme==='function')cpChartTheme(true);
