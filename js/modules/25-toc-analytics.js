// ==========================================================================
// grsds · 25-toc-analytics.js — ToC 客户大数据分析
// 完全基于客户档案（tocRows）实时计算，不额外存储。
// 维度：等级 / 评分 / 年龄 / 性别 / 地域 / 名单来源 / 行业 / 职业背景 /
//       学历 / 家庭年收入 / 家庭状况 / 关系深度 / 保障配置 / 评分短板
// 并自动生成可执行的经营洞察。
// ==========================================================================

var TOC_AN_GRADE_COLORS = {'A级':'#10B981','B级':'#3B82F6','C级':'#F59E0B','D级':'#EF4444','待评分':'#94A3B8'};
var TOC_AN_POLICY_TYPES = ['重疾险','医疗险','意外险','寿险','年金/教育金','理财/储蓄险','其他'];
var TOC_AN_AGE_BUCKETS = ['25岁以下','25-34岁','35-44岁','45-54岁','55-64岁','65岁及以上'];

function tocAnEsc(s){return typeof tocEsc==='function'?tocEsc(s):String(s==null?'':s)}
function tocAnPad2(n){return n<10?'0'+n:''+n}
// 带币种符号的金额缩写：CNY→¥ / USD→US$ / HKD→HK$ / 其他用币种代码
function tocAnMoneyWith(n,cur){
  n=Number(n)||0;
  var sym={CNY:'¥',USD:'US$',HKD:'HK$'}[cur]||(cur?(String(cur).split(' ')[0]+' '):'');
  var txt;
  if(n>=100000000)txt=(n/100000000).toFixed(2).replace(/\.?0+$/,'')+'亿';
  else if(n>=10000){var w=n/10000;txt=(Math.abs(w-Math.round(w))<0.005?Math.round(w):w.toFixed(1))+'万'}
  else txt=String(Math.round(n));
  return sym+txt;
}
// 按币种分桶汇总：{币种:{sum,rec}} → 「¥3.2万 + US$1.5万」；未填币种按「未标币种」处理
function tocAnCurSummary(map){
  var keys=Object.keys(map||{}).filter(function(k){return map[k]&&map[k].rec>0});
  if(!keys.length)return '—';
  keys.sort(function(a,b){return map[b].sum-map[a].sum});
  var shown=keys.slice(0,3).map(function(k){return tocAnMoneyWith(map[k].sum,k==='未标币种'?'':k)});
  return shown.join(' + ')+(keys.length>3?' 等':'');
}
// 按币种求平均值再汇总（件均保费）
function tocAnCurAvgSummary(map){
  var avg={};
  Object.keys(map||{}).forEach(function(k){if(map[k]&&map[k].rec)avg[k]={sum:map[k].sum/map[k].rec,rec:1}});
  return tocAnCurSummary(avg);
}
function tocAnMoney(n){
  n=Number(n)||0;
  if(n>=100000000)return (n/100000000).toFixed(2).replace(/\.?0+$/,'')+'亿';
  if(n>=10000){var w=n/10000;return (Math.abs(w-Math.round(w))<0.005?Math.round(w):w.toFixed(1))+'万'}
  return Math.round(n)+'元';
}
function tocAnParseAmount(s){
  var str=String(s||'').replace(/,/g,'');
  var m=str.match(/(\d+(?:\.\d+)?)\s*(万|w|W)?/);
  if(!m)return null;
  var n=parseFloat(m[1]);if(!isFinite(n))return null;
  if(m[2])n*=10000;
  return n;
}
function tocAnClassifyPolicy(name,category){
  // 有产品分类时优先结合分类判断（如港险的「储蓄分红险」「万能寿险」「增额终身寿」应归入理财/储蓄险）
  var s=String(category||'')+' '+String(name||'');
  if(/意外/.test(s))return '意外险';
  if(/医疗|住院|百万医|医保|津贴/.test(s))return '医疗险';
  if(/重疾|重大疾病|大病|防癌/.test(s))return '重疾险';
  if(/年金|教育金|养老金|养老/.test(s))return '年金/教育金';
  if(/分红|万能|投连|理财|增额|储蓄/.test(s))return '理财/储蓄险';
  if(/寿险|定期寿|终身寿|定寿|两全/.test(s))return '寿险';
  return '其他';
}
// 保单所属业务线：优先取保单上的 line（成交关联写入），其次按关联产品归属，都没有则视为未关联业务线
function tocAnPolicyLine(p,prod){
  if(p&&(p.line==='domestic'||p.line==='hk'))return p.line;
  if(prod&&(prod.line==='domestic'||prod.line==='hk'))return prod.line;
  return 'none';
}
function tocAnNewLine(key,icon,name){
  return {key:key,icon:icon,name:name,customers:0,policyCount:0,
    premiumByCur:{},coverageByCur:{},polTypes:{},_cust:{},premiumRec:0,coverageRec:0};
}
function tocAnAgeOf(r){
  if(r&&r.age!=null&&r.age!==''&&isFinite(Number(r.age)))return Number(r.age);
  return null;
}
function tocAnTopList(counts,limit){
  var arr=Object.keys(counts).map(function(k){return {label:k,value:counts[k]}}).sort(function(a,b){return b.value-a.value});
  return limit&&arr.length>limit?arr.slice(0,limit):arr;
}
function tocAnBarList(items,opt){
  opt=opt||{};
  var max=opt.max||0;
  if(!max)items.forEach(function(it){if(it.value>max)max=it.value});
  if(!max)max=1;
  if(!items.length)return '<div class="toc-an-none">暂无数据</div>';
  return '<div class="toc-an-bars">'+items.map(function(it){
    var w=Math.max(0,Math.min(100,Math.round((it.value/max)*100)));
    var valTxt=it.valueText!=null?it.valueText:it.value;
    return '<div class="toc-an-bar-row">'+
      '<span class="toc-an-bar-label" title="'+tocAnEsc(it.label)+'">'+tocAnEsc(it.label)+'</span>'+
      '<div class="toc-an-bar-track"><i class="toc-an-bar-fill '+(it.cls||'')+'" style="width:'+(it.value>0?Math.max(w,2):0)+'%"></i></div>'+
      '<span class="toc-an-bar-val">'+tocAnEsc(valTxt)+'</span>'+
    '</div>';
  }).join('')+'</div>';
}
function tocAnDonut(segments,centerVal,centerSub){
  var total=segments.reduce(function(a,s){return a+s.value},0);
  var r=42,c=2*Math.PI*r,off=0,circles='';
  if(total){
    segments.forEach(function(s){
      if(!s.value)return;
      var len=(s.value/total)*c;
      circles+='<circle cx="50" cy="50" r="'+r+'" fill="none" stroke="'+s.color+'" stroke-width="11" stroke-dasharray="'+len.toFixed(2)+' '+(c-len).toFixed(2)+'" stroke-dashoffset="'+(-off).toFixed(2)+'" transform="rotate(-90 50 50)"><title>'+tocAnEsc(s.label+'：'+s.value+' 位（'+Math.round(s.value/total*100)+'%）')+'</title></circle>';
      off+=len;
    });
  }else{
    circles='<circle cx="50" cy="50" r="'+r+'" fill="none" stroke="var(--border)" stroke-width="11"></circle>';
  }
  var legend=segments.map(function(s){
    return '<div class="toc-an-legend-item"><i style="background:'+s.color+'"></i><span>'+tocAnEsc(s.label)+'</span><b>'+s.value+'</b><small>'+(total?Math.round(s.value/total*100)+'%':'0%')+'</small></div>';
  }).join('');
  return '<div class="toc-an-donut-wrap"><svg class="toc-an-donut" viewBox="0 0 100 100" role="img" aria-label="分布图">'+circles+
    '<text x="50" y="47" text-anchor="middle" class="toc-an-donut-num">'+tocAnEsc(centerVal)+'</text>'+
    '<text x="50" y="61" text-anchor="middle" class="toc-an-donut-sub">'+tocAnEsc(centerSub)+'</text></svg>'+
    '<div class="toc-an-legend">'+legend+'</div></div>';
}

// ── 核心统计计算 ────────────────────────────────────────────────────────
function tocAnalyticsCompute(){
  var rows=(tocRows||[]).slice();
  var n=rows.length;
  var a={
    n:n,scored:0,unscored:0,scoreSum:0,avgScore:0,
    grades:{'A级':0,'B级':0,'C级':0,'D级':0,'待评分':0},
    gradeRows:{'A级':[],'B级':[],'C级':[],'D级':[],'待评分':[]},
    scoreBuckets:[
      {label:'81-95 分（A级）',min:81,max:95,count:0},
      {label:'66-80 分（B级）',min:66,max:80,count:0},
      {label:'45-65 分（C级）',min:45,max:65,count:0},
      {label:'0-44 分（D级）',min:0,max:44,count:0}
    ],
    ageCount:0,ageSum:0,avgAge:null,
    ageBuckets:{},ageUnknown:0,
    gender:{'男':0,'女':0,'未知':0},
    region:{},source:{},industry:{},career:{},education:{},
    optionDist:{}, // 各评分选项分布（按选项顺序）
    polCustomers:0,polTotal:0,noPolicyCustomers:0,polTypes:{},
    lines:{
      domestic:tocAnNewLine('domestic','🇨🇳','国内险'),
      hk:tocAnNewLine('hk','🇭🇰','港险'),
      none:tocAnNewLine('none','❔','未关联业务线')
    },
    lineCustomerMix:{domesticOnly:0,hkOnly:0,both:0,none:0},
    premiumSum:0,premiumRec:0,coverageSum:0,coverageRec:0,
    premiumByCur:{},coverageByCur:{},
    dims:[],
    bdays:[],annivs:[],
    rows:rows
  };
  TOC_AN_AGE_BUCKETS.forEach(function(k){a.ageBuckets[k]=0});
  TOC_AN_POLICY_TYPES.forEach(function(k){a.polTypes[k]=0});
  // 按币种分桶累加：{币种:{sum,rec}}
  function addCur(map,amt,cur){var k=cur||'未标币种';if(!map[k])map[k]={sum:0,rec:0};map[k].sum+=amt;map[k].rec++}
  TOC_SCORE_FIELDS.forEach(function(f){
    a.optionDist[f.key]={};
    f.options.forEach(function(o){a.optionDist[f.key][o[0]]=0});
  });
  var now=new Date(),todayD=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  var dimAgg={};
  TOC_SCORE_FIELDS.forEach(function(f){
    var max=0;f.options.forEach(function(o){if(o[1]>max)max=o[1]});
    dimAgg[f.key]={key:f.key,label:f.label,max:max,sum:0,cnt:0};
  });

  rows.forEach(function(r){
    var c=tocCalc(r);
    if(c.answered>0){
      a.scored++;a.scoreSum+=c.total;
      var g=c.grade;
      if(a.grades[g]==null){a.grades[g]=0;a.gradeRows[g]=[]}
      a.grades[g]++;a.gradeRows[g].push(r);
      a.scoreBuckets.forEach(function(b){if(c.total>=b.min&&c.total<=b.max)b.count++});
    }else{
      a.unscored++;a.grades['待评分']++;a.gradeRows['待评分'].push(r);
    }
    // 年龄
    var age=tocAnAgeOf(r);
    if(age!=null){
      a.ageCount++;a.ageSum+=age;
      var bk=age<25?'25岁以下':age<35?'25-34岁':age<45?'35-44岁':age<55?'45-54岁':age<65?'55-64岁':'65岁及以上';
      a.ageBuckets[bk]++;
    }else a.ageUnknown++;
    // 性别
    var gd=String(r.gender||'').trim();
    if(gd==='男'||gd==='女')a.gender[gd]++;else a.gender['未知']++;
    // 地域：中国按省份，海外按国家
    var country=String(r.country||'中国').trim()||'中国';
    var region=country==='中国'?(String(r.province||'').trim()||String(r.city||'').trim()||'未填写'):country;
    a.region[region]=(a.region[region]||0)+1;
    // 名单来源
    var src=tocSourceLabel(r.source_code)||'未填写';
    if(!a.source[src])a.source[src]={count:0,scoreSum:0,scored:0,ab:0};
    var s=a.source[src];s.count++;
    if(c.answered>0){s.scored++;s.scoreSum+=c.total;if(c.grade==='A级'||c.grade==='B级')s.ab++}
    // 画像
    var ind=String(r.industry||'').trim()||'未填写';
    a.industry[ind]=(a.industry[ind]||0)+1;
    var car=String(r.career_background||'').trim()||'未填写';
    a.career[car]=(a.career[car]||0)+1;
    var edu=String(r.education||'').trim()||'未填写';
    a.education[edu]=(a.education[edu]||0)+1;
    // 选项分布 + 评分项得分
    TOC_SCORE_FIELDS.forEach(function(f){
      var v=f.key==='age_group'?tocAgeGroupScoreVal(r):r[f.key];
      v=String(v||'').trim();
      if(!v)return;
      if(a.optionDist[f.key][v]!=null)a.optionDist[f.key][v]++;
      if(dimAgg[f.key]){
        var sc=tocScoreOf(f.key,v);
        dimAgg[f.key].sum+=sc;dimAgg[f.key].cnt++;
      }
    });
    // 保障状况（含业务线拆分：国内险 / 港险 / 未关联业务线）
    var pol=tocAsArray(r.policies);
    var custLines={};
    if(pol.length)a.polCustomers++;else a.noPolicyCustomers++;
    pol.forEach(function(p){
      if(!p||typeof p!=='object')return;
      a.polTotal++;
      var prod=null;
      if(p.product_id&&typeof insWsProductById==='function'){try{prod=insWsProductById(p.product_id)}catch(e){}}
      var lineKey=tocAnPolicyLine(p,prod);
      var L=a.lines[lineKey];
      L.policyCount++;L._cust[r.id||('__row'+a.polTotal)]=1;
      custLines[lineKey]=1;
      var cls=tocAnClassifyPolicy(p.ins_name||'',prod&&prod.category);
      a.polTypes[cls]=(a.polTypes[cls]||0)+1;
      L.polTypes[cls]=(L.polTypes[cls]||0)+1;
      var cur=String(p.currency||(prod&&prod.currency)||'').trim().split(' ')[0];
      var pr=tocAnParseAmount(p.premium);
      if(pr!=null){a.premiumSum+=pr;a.premiumRec++;L.premiumRec++;addCur(a.premiumByCur,pr,cur);addCur(L.premiumByCur,pr,cur)}
      var cv=tocAnParseAmount(p.coverage);
      if(cv!=null){a.coverageSum+=cv;a.coverageRec++;L.coverageRec++;addCur(a.coverageByCur,cv,cur);addCur(L.coverageByCur,cv,cur)}
    });
    if(custLines.domestic&&custLines.hk)a.lineCustomerMix.both++;
    else if(custLines.domestic)a.lineCustomerMix.domesticOnly++;
    else if(custLines.hk)a.lineCustomerMix.hkOnly++;
    else a.lineCustomerMix.none++;
    // 未来 30 天生日 / 结婚纪念日
    var bd=String(r.birthday||'');
    if(!bd&&r.id_card&&typeof tocBirthdayFromIdCard==='function'){var b=tocBirthdayFromIdCard(r.id_card,r.id_type);if(b)bd=b}
    if(/^\d{4}-\d{2}-\d{2}$/.test(bd)){
      var bm=+bd.slice(5,7),bday=+bd.slice(8,10);
      var bDate=new Date(now.getFullYear(),bm-1,bday);
      if(bDate<todayD)bDate=new Date(now.getFullYear()+1,bm-1,bday);
      var diff=Math.round((bDate-todayD)/86400000);
      if(diff>=0&&diff<=30)a.bdays.push({name:r.name||'客户',md:bm+'月'+bday+'日',diff:diff});
    }
    var anv=String(r.anniversary||'');
    if(/^\d{4}-\d{2}-\d{2}$/.test(anv)){
      var am=+anv.slice(5,7),ad=+anv.slice(8,10);
      var aDate=new Date(now.getFullYear(),am-1,ad);
      if(aDate<todayD)aDate=new Date(now.getFullYear()+1,am-1,ad);
      var adiff=Math.round((aDate-todayD)/86400000);
      if(adiff>=0&&adiff<=30)a.annivs.push({name:r.name||'客户',md:am+'月'+ad+'日',diff:adiff});
    }
  });

  if(a.scored)a.avgScore=Math.round(a.scoreSum/a.scored*10)/10;
  if(a.ageCount)a.avgAge=Math.round(a.ageSum/a.ageCount*10)/10;
  ['domestic','hk','none'].forEach(function(k){
    var L=a.lines[k];
    L.customers=Object.keys(L._cust).length;
    delete L._cust;
  });
  a.dims=TOC_SCORE_FIELDS.map(function(f){
    var d=dimAgg[f.key];
    return {key:f.key,label:f.label,max:d.max,avg:d.cnt?Math.round(d.sum/d.cnt*10)/10:0,cnt:d.cnt,ratio:d.cnt?Math.round(d.sum/d.cnt/d.max*100):0};
  });
  a.scoredDims=a.dims.filter(function(d){return d.cnt>0});
  a.abCount=(a.grades['A级']||0)+(a.grades['B级']||0);
  return a;
}

// ── 自动洞察 ────────────────────────────────────────────────────────────
function tocAnalyticsInsights(a){
  var out=[];
  function add(icon,tone,text){out.push({icon:icon,tone:tone,text:text})}
  var n=a.n;
  var scoredPct=n?Math.round(a.scored/n*100):0;
  if(!n)return out;
  add('📊','info','共 '+n+' 位客户，已评分 '+a.scored+' 位（'+scoredPct+'%），平均分 '+a.avgScore+' 分；A级 '+a.grades['A级']+' · B级 '+a.grades['B级']+' · C级 '+a.grades['C级']+' · D级 '+a.grades['D级']+(a.unscored?' · 待评分 '+a.unscored:'')+'。');
  if(a.abCount>0){
    add('⭐','good','A/B 级核心客户共 '+a.abCount+' 位（占 '+Math.round(a.abCount/n*100)+'%），建议优先投入经营时间：A级每月至少联系 1 次，B级每季度至少 1 次深度面谈。');
  }else if(a.scored>0){
    add('⭐','warn','目前暂无 A/B 级客户，建议先完善客户档案与评分，优先从关系较近的客户中培养核心客户。');
  }
  // 年龄
  if(a.ageCount>0){
    var topAge=tocAnTopList(a.ageBuckets,1)[0];
    var tail='';
    if(a.avgAge>=35)tail='整体处于家庭责任与保障需求高峰期，适合围绕家庭经济支柱做保障规划。';
    else tail='整体偏年轻，适合从基础保障与储蓄规划切入，长期经营。';
    add('🎂','info','客户平均年龄 '+a.avgAge+' 岁（已填 '+(a.ageCount+(a.ageUnknown?'，未填 '+a.ageUnknown:''))+' 位），「'+topAge.label+'」占比最高（'+Math.round(topAge.value/a.ageCount*100)+'%）；'+tail);
  }
  // 来源质量
  var srcList=Object.keys(a.source).filter(function(k){return k!=='未填写'&&a.source[k].scored>0}).map(function(k){
    var s=a.source[k];
    return {label:k,count:s.count,avg:Math.round(s.scoreSum/s.scored*10)/10,abPct:Math.round(s.ab/s.scored*100)};
  }).sort(function(x,y){return y.avg-x.avg||y.count-x.count});
  if(srcList.length){
    // 优先选样本量 >= 2 的来源，避免单个客户抬高结论
    var qualified=srcList.filter(function(x){return x.count>=2});
    var best=(qualified.length?qualified:srcList)[0];
    add('🧲','good','名单来源中「'+best.label+'」平均分最高（'+best.avg+' 分 / '+best.count+' 位，A/B 级占比 '+best.abPct+'%），是质量最高的获客渠道，建议加大该渠道的转介绍与经营投入。');
  }
  // 评分短板
  if(a.scoredDims.length){
    var weak=a.scoredDims.slice().sort(function(x,y){return x.ratio-y.ratio})[0];
    var tips={
      annual_income:'多了解客户家庭收入结构与理财目标，从收入规划切入保障与储蓄',
      age_group:'补齐客户年龄信息，并按不同年龄层的保障侧重准备话术',
      family_status:'补全客户家庭角色信息，围绕家庭责任谈保障',
      know_time:'保持定期触点，让关系持续升温',
      reachability:'通过转介绍人或共同朋友搭桥，降低接触难度',
      relationship_level:'增加线下见面与关怀活动，把普通朋友经营成密友',
      annual_meetups:'提高见面频次，安排保单检视或家庭保障检视面谈'
    };
    add('🎯','warn','7 项评分中「'+weak.label+'」平均得分率最低（'+weak.ratio+'%，均分 '+weak.avg+'/'+weak.max+'），是客户关系的整体短板：'+(tips[weak.key]||'针对性加强经营')+'。');
  }
  // 保障
  var polPct=n?Math.round(a.polCustomers/n*100):0;
  if(a.polTotal>0||a.noPolicyCustomers>0){
    var txt='共 '+a.polCustomers+' 位客户有保单记录（占 '+polPct+'%），保单 '+a.polTotal+' 张'+(a.polCustomers?'，户均 '+(Math.round(a.polTotal/a.polCustomers*10)/10)+' 张':'')+'；';
    if(a.noPolicyCustomers>0)txt+=a.noPolicyCustomers+' 位客户的保障档案为空，建议优先安排家庭保障检视、建立保障规划。';
    else txt+='客户保障档案覆盖完整，可进一步做保额充足度与加保分析。';
    add('🛡',a.noPolicyCustomers?'warn':'good',txt);
  }
  var topPol=tocAnTopList(a.polTypes,1).filter(function(x){return x.value>0})[0];
  if(topPol){
    add('📋','info','已配置保单中「'+topPol.label+'」最多（'+topPol.value+' 张）；重疾、医疗、意外是家庭基础保障组合，可对照检查每位客户的保障是否完整。'+(a.premiumRec?'可识别年缴保费合计 '+tocAnCurSummary(a.premiumByCur)+'，可识别总保额 '+tocAnCurSummary(a.coverageByCur)+'。':''));
  }
  // 业务线结构（国内险 / 港险）
  var Ld=a.lines.domestic,Lh=a.lines.hk,Ln=a.lines.none,mix=a.lineCustomerMix;
  if(Ld.policyCount>0||Lh.policyCount>0){
    var lp=[];
    if(Ld.policyCount)lp.push('🇨🇳 国内险 '+Ld.policyCount+' 张 / '+Ld.customers+' 位客户'+(Ld.premiumRec?'（可识别年缴保费 '+tocAnCurSummary(Ld.premiumByCur)+'）':''));
    if(Lh.policyCount)lp.push('🇭🇰 港险 '+Lh.policyCount+' 张 / '+Lh.customers+' 位客户'+(Lh.premiumRec?'（可识别年缴保费 '+tocAnCurSummary(Lh.premiumByCur)+'）':''));
    var ltxt='业务线分布：'+lp.join('；')+'。';
    if(mix.both)ltxt+='两线同时持有的客户 '+mix.both+' 位，可围绕「境内基础保障 + 境外储蓄/多元配置」做交叉经营；';
    if(mix.domesticOnly)ltxt+='仅持有国内险 '+mix.domesticOnly+' 位'+(mix.hkOnly||mix.both?'（可挖掘港险需求）':'')+'；';
    if(mix.hkOnly)ltxt+='仅持有港险 '+mix.hkOnly+' 位'+(mix.domesticOnly||mix.both?'（可补齐境内基础保障）':'')+'；';
    if(Ln.policyCount)ltxt+='另有 '+Ln.policyCount+' 张保单未关联业务线（手工填写），可在客户档案保单里选择「关联产品」归入对应工作区。';
    add('🏦','info',ltxt);
    // 分业务线的险种结构差异
    function lineTop(L){return tocAnTopList(L.polTypes,1).filter(function(x){return x.value>0})[0]}
    var td=lineTop(Ld),th=lineTop(Lh);
    if(td&&th){
      add('🧩','info','分业务线看险种结构：国内险以「'+td.label+'」为主（'+td.value+' 张），港险以「'+th.label+'」为主（'+th.value+' 张）；两类客户需求侧重不同，建议分别准备保障型与储蓄型的产品对比资料。');
    }
    if(!Lh.policyCount&&Ld.policyCount>0){
      add('🇭🇰','warn','目前还没有港险保单记录：如有客户购买港险，请在「🇭🇰 港险」工作区的「成交关联」直接录入客户与产品，数据分析会自动拆分出港险维度。');
    }else if(!Ld.policyCount&&Lh.policyCount>0){
      add('🇨🇳','warn','目前还没有国内险保单记录：如有客户购买国内险，请在「🇨🇳 国内险」工作区的「成交关联」直接录入，数据分析会自动拆分出国内险维度。');
    }
  }
  // 近期生日 / 纪念日
  if(a.bdays.length){
    var bn=a.bdays.slice().sort(function(x,y){return x.diff-y.diff});
    add('🎁','good','未来 30 天内有 '+a.bdays.length+' 位客户生日（'+bn.slice(0,3).map(function(x){return x.name+' '+x.md}).join('、')+(bn.length>3?' 等':'')+'），可提前准备生日关怀，顺势邀约保单检视。');
  }
  if(a.annivs.length){
    var an=a.annivs.slice().sort(function(x,y){return x.diff-y.diff});
    add('💐','info','未来 30 天内有 '+a.annivs.length+' 位客户结婚纪念日（'+an.slice(0,3).map(function(x){return x.name+' '+x.md}).join('、')+(an.length>3?' 等':'')+'），适合送上祝福维系关系。');
  }
  // 地域
  var topRegion=tocAnTopList(a.region,1).filter(function(x){return x.label!=='未填写'})[0];
  if(topRegion){
    add('📍','info','客户主要集中在「'+topRegion.label+'」（'+topRegion.value+' 位，占 '+Math.round(topRegion.value/n*100)+'%），便于安排集中拜访与线下客户活动。');
  }
  // 行业 / 职业
  var topInd=tocAnTopList(a.industry,1).filter(function(x){return x.label!=='未填写'})[0];
  var topCar=tocAnTopList(a.career,1).filter(function(x){return x.label!=='未填写'})[0];
  if(topInd||topCar){
    var t='客户画像：';
    if(topInd)t+='行业以「'+topInd.label+'」为主（'+topInd.value+' 位）';
    if(topInd&&topCar)t+='，';
    if(topCar)t+='职业背景以「'+topCar.label+'」为主（'+topCar.value+' 位）';
    add('🏷','info',t+'；可结合客群职业特点准备对应的保障与理财话题。');
  }
  if(a.unscored>0){
    add('📝','warn','仍有 '+a.unscored+' 位客户尚未评分，建议尽快补全评分项与档案信息，评分后可自动识别 A/B 级重点客户。');
  }
  return out;
}

// ── 渲染 ────────────────────────────────────────────────────────────────
function tocAnCard(title,sub,body,cls){
  return '<div class="toc-an-card '+(cls||'')+'"><div class="toc-an-card-head"><h4>'+tocAnEsc(title)+'</h4>'+(sub?'<small>'+tocAnEsc(sub)+'</small>':'')+'</div>'+body+'</div>';
}
function tocAnOptionItems(a,key,valueFn){
  var f=TOC_SCORE_FIELDS.find(function(x){return x.key===key});
  if(!f)return [];
  return f.options.map(function(o){
    return {label:o[0],value:a.optionDist[key][o[0]]||0};
  });
}
function tocAnDistTotal(a,key){
  var s=0;var d=a.optionDist[key]||{};Object.keys(d).forEach(function(k){s+=d[k]});return s;
}
function tocAnUnknownNote(a,key){
  var s=0;var d=a.optionDist[key]||{};Object.keys(d).forEach(function(k){s+=d[k]});
  return a.n-s;
}

function tocAnalyticsRender(){
  var el=document.getElementById('toc-panel-analytics');if(!el)return;
  var a=tocAnalyticsCompute();
  var now=new Date();
  var stamp=tocAnPad2(now.getHours())+':'+tocAnPad2(now.getMinutes());
  var head='<div class="toc-an-head"><div><h3>📊 客户数据分析</h3>'+
    '<div class="toc-an-sub">基于 '+a.n+' 位客户的档案实时计算 · 更新于 '+stamp+'</div></div>'+
    '<button type="button" class="btn btn-primary" onclick="tocAnalyticsRender()">↻ 重新分析</button></div>';
  if(!a.n){
    el.innerHTML='<div class="toc-analytics-wrap">'+head+
      '<div class="toc-an-empty"><div class="toc-an-empty-icon">📊</div>暂无客户数据<br><span>请先在「👥 个人客户」中录入客户档案，此处会自动生成分析。</span></div></div>';
    return;
  }
  var abPct=Math.round(a.abCount/a.n*100);
  var polPct=Math.round(a.polCustomers/a.n*100);
  var Ld=a.lines.domestic,Lh=a.lines.hk,Ln=a.lines.none,mix=a.lineCustomerMix;
  var kpis='<div class="toc-an-kpis">'+
    '<div class="toc-an-kpi"><span>👥 客户总数</span><b>'+a.n+'</b><small>已评分 '+a.scored+' · 待评分 '+a.unscored+'</small></div>'+
    '<div class="toc-an-kpi"><span>⭐ A/B 级核心客户</span><b>'+a.abCount+' <em>'+abPct+'%</em></b><small>A级 '+a.grades['A级']+' · B级 '+a.grades['B级']+'</small></div>'+
    '<div class="toc-an-kpi"><span>🏆 平均评分</span><b>'+a.avgScore+' <em>/ '+TOC_MAX_SCORE+'</em></b><small>已评分 '+a.scored+' 位</small></div>'+
    '<div class="toc-an-kpi"><span>🎂 平均年龄</span><b>'+(a.avgAge!=null?a.avgAge+' <em>岁</em>':'—')+'</b><small>已填年龄 '+a.ageCount+' 位</small></div>'+
    '<div class="toc-an-kpi"><span>🛡 保单总数</span><b>'+a.polTotal+' <em>张</em></b><small>🇨🇳 国内险 '+Ld.policyCount+' 张 · 🇭🇰 港险 '+Lh.policyCount+' 张 · 有保单 '+a.polCustomers+' 位</small></div>'+
    '<div class="toc-an-kpi"><span>💰 可识别年缴保费</span><b>'+tocAnEsc(tocAnCurSummary(a.premiumByCur))+'</b><small>国内险 '+tocAnEsc(tocAnCurSummary(Ld.premiumByCur))+' · 港险 '+tocAnEsc(tocAnCurSummary(Lh.premiumByCur))+'</small></div>'+
  '</div>';

  // 自动洞察
  var insights=tocAnalyticsInsights(a);
  var insightHtml='<div class="toc-an-insights"><div class="toc-an-sec-title">💡 自动洞察与经营建议</div>'+
    '<div class="toc-an-insight-list">'+insights.map(function(it){
      return '<div class="toc-an-insight is-'+it.tone+'"><span class="toc-an-insight-icon">'+it.icon+'</span><span>'+tocAnEsc(it.text)+'</span></div>';
    }).join('')+'</div></div>';

  // 等级分布
  var gradeSegs=['A级','B级','C级','D级','待评分'].map(function(g){
    return {label:g,value:a.grades[g]||0,color:TOC_AN_GRADE_COLORS[g]};
  });
  var gradeCard=tocAnCard('客户等级分布','按总分自动评定',tocAnDonut(gradeSegs,String(a.n),'位客户'));

  // 分数段
  var bucketItems=a.scoreBuckets.map(function(b){
    return {label:b.label,value:b.count,cls:b.label.indexOf('A级')>=0?'toc-an-ca':b.label.indexOf('B级')>=0?'toc-an-cb':b.label.indexOf('C级')>=0?'toc-an-cc':'toc-an-cd'};
  });
  var scoreCard=tocAnCard('评分区间分布','已评分 '+a.scored+' 位',tocAnBarList(bucketItems)+
    (a.unscored?'<div class="toc-an-foot">另有 '+a.unscored+' 位待评分</div>':''));

  // 年龄分布
  var ageItems=TOC_AN_AGE_BUCKETS.map(function(k){return {label:k,value:a.ageBuckets[k]||0}});
  var ageCard=tocAnCard('年龄分布','平均 '+(a.avgAge!=null?a.avgAge+' 岁':'—')+(a.ageUnknown?' · 未填年龄 '+a.ageUnknown+' 位':''),
    tocAnBarList(ageItems)+'<div class="toc-an-foot">年龄层评分项已与客户档案年龄自动关联</div>');

  // 性别
  var genderItems=[{label:'男',value:a.gender['男'],cls:'toc-an-cb'},{label:'女',value:a.gender['女'],cls:'toc-an-cp'},{label:'未知',value:a.gender['未知']}];
  var genderCard=tocAnCard('性别分布','',tocAnBarList(genderItems));

  // 名单来源质量
  var srcKeys=Object.keys(a.source).sort(function(x,y){
    var ix=TOC_SOURCES.findIndex(function(s){return s.label===x}),iy=TOC_SOURCES.findIndex(function(s){return s.label===y});
    if(ix<0)ix=99;if(iy<0)iy=99;
    return ix-iy;
  });
  var srcMax=0;srcKeys.forEach(function(k){srcMax=Math.max(srcMax,a.source[k].count)});
  var srcRows=srcKeys.map(function(k){
    var s=a.source[k];
    return '<tr><td>'+tocAnEsc(k)+'</td><td><div class="toc-an-mini-cell"><b>'+s.count+'</b><span class="toc-an-mini-track"><i style="width:'+(srcMax?Math.round(s.count/srcMax*100):0)+'%"></i></span></div></td>'+
      '<td>'+(s.scored?Math.round(s.scoreSum/s.scored*10)/10:'—')+'</td>'+
      '<td>'+(s.scored?Math.round(s.ab/s.scored*100)+'%':'—')+'</td></tr>';
  }).join('');
  var srcCard=tocAnCard('名单来源质量','各渠道客户数 / 平均分 / A·B级占比',
    '<div class="toc-an-table-wrap"><table class="toc-an-table"><thead><tr><th>名单来源</th><th>客户数</th><th>平均分</th><th>A/B占比</th></tr></thead><tbody>'+srcRows+'</tbody></table></div>');

  // 地域
  var regionTop=tocAnTopList(a.region,8);
  var regionCard=tocAnCard('客户地域分布','Top '+regionTop.length+'（中国按省份，海外按国家）',
    tocAnBarList(regionTop.map(function(x){return {label:x.label,value:x.value}})));

  // 行业 / 职业背景 / 学历
  var indCard=tocAnCard('行业分布','Top 8',tocAnBarList(tocAnTopList(a.industry,8).map(function(x){return {label:x.label,value:x.value}})));
  var carCard=tocAnCard('职业背景分布','Top 8',tocAnBarList(tocAnTopList(a.career,8).map(function(x){return {label:x.label,value:x.value}})));
  var eduCard=tocAnCard('学历分布','Top 8',tocAnBarList(tocAnTopList(a.education,8).map(function(x){return {label:x.label,value:x.value}})));

  // 家庭年收入 / 家庭状况
  var incomeCard=tocAnCard('家庭年收入分布（税前）','计分项',tocAnBarList(tocAnOptionItems(a,'annual_income'))+
    (tocAnUnknownNote(a,'annual_income')?'<div class="toc-an-foot">未填写 '+tocAnUnknownNote(a,'annual_income')+' 位</div>':''));
  var famCard=tocAnCard('家庭状况分布','计分项',tocAnBarList(tocAnOptionItems(a,'family_status'))+
    (tocAnUnknownNote(a,'family_status')?'<div class="toc-an-foot">未填写 '+tocAnUnknownNote(a,'family_status')+' 位</div>':''));

  // 关系深度（4 项合并）
  function miniDist(key){
    var f=TOC_SCORE_FIELDS.find(function(x){return x.key===key});
    return '<div class="toc-an-subgroup"><div class="toc-an-subgroup-title">'+tocAnEsc(f.label)+'</div>'+
      tocAnBarList(tocAnOptionItems(a,key))+
      (tocAnUnknownNote(a,key)?'<div class="toc-an-foot">未填写 '+tocAnUnknownNote(a,key)+' 位</div>':'')+'</div>';
  }
  var relCard=tocAnCard('关系深度分析','认识时间 / 可接触程度 / 交往程度 / 一年见面次数',
    '<div class="toc-an-subgrid">'+miniDist('know_time')+miniDist('reachability')+miniDist('relationship_level')+miniDist('annual_meetups')+'</div>');

  // 评分项平均得分率
  var dimItems=a.dims.slice().sort(function(x,y){return y.ratio-x.ratio}).map(function(d){
    var cls=d.ratio>=80?'toc-an-ca':d.ratio>=60?'toc-an-cb':d.ratio>=40?'toc-an-cc':'toc-an-cd';
    return {label:d.label,value:d.ratio,valueText:(d.cnt?d.ratio+'%':'—'),cls:cls};
  });
  var dimCard=tocAnCard('评分项平均得分率','各项均分 ÷ 该项满分',tocAnBarList(dimItems,{max:100}));

  // 保障配置
  var polTypeItems=TOC_AN_POLICY_TYPES.map(function(k){return {label:k,value:a.polTypes[k]||0}});
  var polCard=tocAnCard('保障配置分析','保单 '+a.polTotal+' 张 · 有保单客户 '+a.polCustomers+' 位 · 保单空白客户 '+a.noPolicyCustomers+' 位',
    '<div class="toc-an-subgroup-title">险种分布（按保险名称 / 产品分类识别）</div>'+tocAnBarList(polTypeItems)+
    '<div class="toc-an-pol-kpis">'+
      '<span>🛡 保障覆盖率 <b>'+polPct+'%</b></span>'+
      '<span>💰 可识别年缴保费 <b>'+tocAnEsc(tocAnCurSummary(a.premiumByCur))+'</b>（'+a.premiumRec+' 张可识别）</span>'+
      '<span>📈 可识别总保额 <b>'+tocAnEsc(tocAnCurSummary(a.coverageByCur))+'</b>（'+a.coverageRec+' 张可识别）</span>'+
    '</div>'+
    '<div class="toc-an-foot">险种按关联产品的分类 / 保单「保险名称」关键词自动归类；保费 / 保额按文本中的数字与「万」字解析，按币种分别汇总，仅作参考。</div>');

  // 业务线分析（国内险 vs 港险）
  function lineBlock(L){
    if(!L.policyCount){
      return '<div class="toc-an-line is-empty"><div class="toc-an-line-head"><span class="toc-an-line-icon">'+L.icon+'</span><div><b>'+tocAnEsc(L.name)+'</b><small>暂无成交保单记录</small></div></div>'+
        '<div class="toc-an-line-empty">还没有'+tocAnEsc(L.name)+'保单：可在「'+L.icon+' '+tocAnEsc(L.name)+'」工作区的「成交关联」直接录入，或在客户档案「保障状况」的「关联产品」里选择该业务线产品。</div></div>';
    }
    var types=tocAnTopList(L.polTypes).filter(function(x){return x.value>0});
    var perCustPol=L.customers?(Math.round(L.policyCount/L.customers*10)/10)+' 张':'—';
    var curNote=Object.keys(L.premiumByCur).sort(function(x,y){return L.premiumByCur[y].sum-L.premiumByCur[x].sum}).map(function(k){
      return (k==='未标币种'?'未标币种':k)+' '+L.premiumByCur[k].rec+' 张';
    }).join(' · ');
    return '<div class="toc-an-line">'+
      '<div class="toc-an-line-head"><span class="toc-an-line-icon">'+L.icon+'</span><div><b>'+tocAnEsc(L.name)+'</b><small>'+L.policyCount+' 张保单 · '+L.customers+' 位客户</small></div></div>'+
      '<div class="toc-an-line-nums">'+
        '<div><span>可识别年缴保费</span><b title="按原币种分别汇总，未折算汇率">'+tocAnEsc(tocAnCurSummary(L.premiumByCur))+'</b></div>'+
        '<div><span>可识别总保额</span><b title="按原币种分别汇总，未折算汇率">'+tocAnEsc(tocAnCurSummary(L.coverageByCur))+'</b></div>'+
        '<div><span>件均保费</span><b>'+tocAnEsc(L.premiumRec?tocAnCurAvgSummary(L.premiumByCur):'—')+'</b></div>'+
        '<div><span>户均保单</span><b>'+perCustPol+'</b></div>'+
      '</div>'+
      '<div class="toc-an-subgroup-title">险种结构</div>'+
      (types.length?tocAnBarList(types.map(function(x){return {label:x.label,value:x.value}})):'<div class="toc-an-none">暂无已识别险种</div>')+
      '<div class="toc-an-line-note">'+(curNote?'保单币种：'+tocAnEsc(curNote)+'（各币种分别汇总，未折算汇率）':'保单未填写币种，金额按同一数值汇总。')+'</div>'+
    '</div>';
  }
  var lineCard=tocAnCard('业务线分析（国内险 vs 港险）','按客户保单 / 关联产品所属业务线拆分',
    '<div class="toc-an-lines">'+lineBlock(Ld)+lineBlock(Lh)+'</div>'+
    '<div class="toc-an-line-cross">'+
      '<span>🇨🇳 仅持有国内险 <b>'+mix.domesticOnly+'</b> 位</span>'+
      '<span>🇭🇰 仅持有港险 <b>'+mix.hkOnly+'</b> 位</span>'+
      '<span>🔁 两线都有 <b>'+mix.both+'</b> 位</span>'+
      '<span>⬜ 暂无保单 <b>'+mix.none+'</b> 位</span>'+
    '</div>'+
    (Ln.policyCount?'<div class="toc-an-line-note">另有 '+Ln.policyCount+' 张保单（'+Ln.customers+' 位客户）未关联业务线，可能是手工填写的保单；在客户档案保单的「关联产品」里选择产品即可自动归入国内险 / 港险。</div>':'')+
    '<div class="toc-an-line-note">业务线按保单归属（成交关联写入的业务线 / 关联产品所在工作区）统计，国内险与港险独立计算；不同币种金额分别展示，不做汇率折算。</div>',
    'toc-an-span2');

  el.innerHTML='<div class="toc-analytics-wrap">'+head+kpis+insightHtml+
    '<div class="toc-an-grid">'+
      lineCard+
      gradeCard+scoreCard+ageCard+genderCard+
      srcCard+
      polCard+
      dimCard+
      relCard+
      regionCard+indCard+carCard+eduCard+incomeCard+famCard+
    '</div>'+
    '<div class="toc-an-foot toc-an-foot-end">数据来源：ToC 个人客户档案（实时计算，不上传第三方）。</div>'+
  '</div>';
}
