// ==========================================================================
// grsds · 23-toc-crm.js — ToC 个人客户 CRM（模式切换 + 评分体系）
// 评分口径来自《计划你的工作 工作你的计划》客户评分表：
//   名单来源 A~J + 7 个计分项 + 行业 / 职业背景 / 推荐客户的能力
//   总分 >80 A级；66~80 B级；45~65 C级；<45 D级
// 数据存于独立表 toc_customers，与项目模式 clients 完全隔离。
// ==========================================================================

var TOC_MODE_KEY = 'grsds_crm_mode';
var TOC_LOCAL_KEY = 'grsds_toc_local_';
var currentCrmMode = 'project';
var tocRows = [];
var tocEditId = null;
var tocDetailId = null;
var tocLocalMode = false;
var tocLoaded = false;
var tocSearchTimer = null;
var tocNewColsReady = null; // null=未检测，true/false=线上表是否已含新增字段
var tocIdTypeReady = null;  // 线上表是否已含 id_type（证件类型）列
var TOC_NEW_COLS = ['id_card','age','birthday','anniversary','occupation','education','school','email','country','province','district','family_members','policies'];
var tocFamilyDraft = [];  // 表单中的家庭成员明细（编辑中）
var tocPolicyDraft = [];  // 表单中的保单明细（编辑中）
var tocLegacyAgeGroup = ''; // 编辑历史记录且未填年龄时，沿用的已存年龄层
var tocGeoDict = null;      // 国家行政区划字典（复用 data/geo/regions.json）
var tocGeoPromise = null;
var TOC_GEO_V = '20261219cq500157';
// 省级直接辖区县（直辖市 + 港澳特别行政区）
var TOC_DIRECT_PROV_CODES = [110000,120000,310000,500000,810000,820000];

// ── 评分表字典（严格照图片录入） ────────────────────────────────────────
var TOC_SOURCES = [
  {code:'A', label:'A 本人及配偶的亲属'},
  {code:'B', label:'B 同学及校友'},
  {code:'C', label:'C 本人及配偶的朋友'},
  {code:'D', label:'D 邻居'},
  {code:'E', label:'E 以前的同事、主管'},
  {code:'F', label:'F 合作伙伴（顾客）'},
  {code:'G', label:'G 社团成员'},
  {code:'H', label:'H 宗教信仰认识的人'},
  {code:'I', label:'I 日常生活往来的人'},
  {code:'J', label:'J 其他'}
];
var TOC_EDUCATIONS = ['小学','初中','高中/中专','大专','本科','硕士','博士','其他'];
// 家庭状况（家庭成员明细）列
var TOC_FAMILY_FIELDS = [
  {key:'name', label:'姓名', ph:'姓名'},
  {key:'gender', label:'性别', type:'select', options:['','男','女']},
  {key:'relation', label:'关系', ph:'配偶/子女/父母…', list:'toc-relation-list'},
  {key:'id_card', label:'身份证号', ph:'身份证号'},
  {key:'contact', label:'联系方式', ph:'手机号/微信'},
  {key:'occupation', label:'职业', ph:'职业'},
  {key:'annual_income', label:'年收入', ph:'如 20万'}
];
var TOC_RELATIONS = ['配偶','子女','父亲','母亲','岳父','岳母','公公','婆婆','兄弟姐妹','其他'];
// 保障状况（保单明细）列
var TOC_POLICY_FIELDS = [
  {key:'product_id', label:'关联产品', type:'product'},
  {key:'ins_name', label:'保险名称', ph:'如 重疾险/年金险'},
  {key:'applicant', label:'投保人', ph:'投保人'},
  {key:'insured', label:'被保险人', ph:'被保险人'},
  {key:'beneficiary', label:'受益人', ph:'受益人'},
  {key:'premium', label:'保费', ph:'如 5000元/年'},
  {key:'coverage', label:'保额', ph:'如 50万'},
  {key:'pay_period', label:'缴费期间', ph:'如 20年'},
  {key:'cover_period', label:'保险期间', ph:'如 终身'}
];
// 详情页展示：多一列「缴费方案」（表单里方案是下拉，不占独立列）
var TOC_POLICY_DETAIL_FIELDS = TOC_POLICY_FIELDS.slice(0, 2)
  .concat([{key:'plan_name', label:'缴费方案'}], TOC_POLICY_FIELDS.slice(2));
function tocDraftList(kind){return kind==='family'?tocFamilyDraft:tocPolicyDraft}
function tocDraftFields(kind){return kind==='family'?TOC_FAMILY_FIELDS:TOC_POLICY_FIELDS}
function tocDraftChange(kind,idx,key,val){var l=tocDraftList(kind);if(l[idx])l[idx][key]=val}
function tocDraftAdd(kind){tocDraftList(kind).push({});tocRenderDraft(kind)}
function tocDraftRemove(kind,idx){tocDraftList(kind).splice(idx,1);tocRenderDraft(kind)}
function tocRenderDraft(kind){
  var body=document.getElementById(kind==='family'?'toc-family-body':'toc-policy-body');if(!body)return;
  var list=tocDraftList(kind),fields=tocDraftFields(kind);
  if(!list.length){
    body.innerHTML='<tr><td colspan="'+(fields.length+1)+'" class="toc-draft-empty">暂无记录，点击下方「＋ 添加」</td></tr>';
    return;
  }
  body.innerHTML=list.map(function(row,idx){
    return '<tr>'+fields.map(function(f){
      var v=row&&row[f.key]!=null?String(row[f.key]):'';
      if(f.type==='product'){
        var opts=(typeof insWsProductOptionsHtml==='function')?insWsProductOptionsHtml(v):'<option value="">不关联 / 手动填写</option>';
        var planSel='';
        if(typeof insWsPlanOptionsHtml==='function'){
          var pOpts=insWsPlanOptionsHtml(v, row&&row.plan_id);
          if(pOpts)planSel='<select class="toc-draft-plan" title="常用缴费方案（套用后仍可手改金额/期限）" onchange="tocPolicyPickPlan('+idx+',this.value)">'+pOpts+'</select>';
        }
        return '<td class="toc-draft-product"><select onchange="tocPolicyPickProduct('+idx+',this.value)">'+opts+'</select>'+planSel+'</td>';
      }
      if(f.type==='select'){
        return '<td><select onchange="tocDraftChange(\''+kind+'\','+idx+',\''+f.key+'\',this.value)">'+
          f.options.map(function(o){return '<option value="'+tocEsc(o)+'"'+(o===v?' selected':'')+'>'+(o||'请选择')+'</option>'}).join('')+'</select></td>';
      }
      return '<td><input value="'+tocEsc(v)+'" placeholder="'+tocEsc(f.ph||'')+'"'+
        (f.list?' list="'+f.list+'"':'')+' oninput="tocDraftChange(\''+kind+'\','+idx+',\''+f.key+'\',this.value)"></td>';
    }).join('')+
    '<td class="toc-draft-op"><button type="button" title="删除该行" onclick="tocDraftRemove(\''+kind+'\','+idx+')">✕</button></td></tr>';
  }).join('');
}
function tocAsArray(x){
  if(Array.isArray(x))return x;
  if(typeof x==='string'&&x){try{var a=JSON.parse(x);return Array.isArray(a)?a:[]}catch(e){return []}}
  return [];
}
function tocCleanDraft(list){
  return (Array.isArray(list)?list:[]).map(function(x){
    var o={};
    Object.keys(x||{}).forEach(function(k){o[k]=typeof x[k]==='string'?x[k].trim():x[k]});
    return o;
  }).filter(function(o){
    return Object.keys(o).some(function(k){var v=o[k];return v!==''&&v!=null});
  });
}
var TOC_COUNTRIES = [
  '中国','中国香港','中国澳门','中国台湾','日本','韩国','新加坡','马来西亚','泰国','越南','印度尼西亚','菲律宾','印度',
  '阿联酋','沙特阿拉伯','土耳其','美国','加拿大','墨西哥','巴西','英国','法国','德国',
  '意大利','西班牙','荷兰','瑞士','俄罗斯','澳大利亚','新西兰','南非','其他'
];

// 兼容旧数据（只存代号 A~J）与新数据（存完整标记「A 本人及配偶的亲属」）
function tocSourceLabel(val){
  if(!val)return '';
  var hit=TOC_SOURCES.find(function(x){return x.code===val||x.label===val});
  return hit?hit.label:String(val);
}
// 证件类型：内地身份证之外，支持港澳台居民证件与护照等（港澳台及外籍客户常用户照 / 通行证 / 当地身份证）
// extract=true 表示号码内含出生日期，可自动提取生日与年龄
var TOC_ID_TYPES = [
  {code:'内地身份证', short:'身份证', label:'内地居民身份证', ph:'18 位内地身份证号码', max:18, extract:true,
    re:/^(?:\d{17}[\dXx]|\d{15})$/, err:'内地身份证号码格式不正确（应为 18 位或 15 位）'},
  {code:'港澳台居民居住证', short:'居住证', label:'港澳台居民居住证', ph:'18 位港澳台居民居住证号码', max:18, extract:true,
    re:/^\d{17}[\dXx]$/, err:'港澳台居民居住证号码格式不正确（应为 18 位）'},
  {code:'港澳居民来往内地通行证', short:'回乡证', label:'港澳居民来往内地通行证（回乡证）', ph:'如 H12345678 / M12345678', max:12, extract:false,
    re:/^[HMhm]\d{8,10}$/, err:'回乡证号码格式不正确（H 或 M 开头 + 8-10 位数字）'},
  {code:'台湾居民来往大陆通行证', short:'台胞证', label:'台湾居民来往大陆通行证（台胞证）', ph:'8 位台胞证号码', max:18, extract:false,
    re:/^(?:\d{8}|\d{17}[\dXx])$/, err:'台胞证号码格式不正确（8 位数字）'},
  {code:'香港身份证', short:'香港身份证', label:'香港居民身份证', ph:'如 A123456(7)', max:12, extract:false,
    re:/^[A-Za-z]{1,2}\d{6}\(?[0-9Aa]\)?$/, err:'香港身份证格式不正确（如 A123456(7)）'},
  {code:'澳门身份证', short:'澳门身份证', label:'澳门居民身份证', ph:'如 1234567(8)', max:12, extract:false,
    re:/^\d{7}\(?[0-9]\)?$/, err:'澳门身份证格式不正确（如 1234567(8)）'},
  {code:'台湾身份证', short:'台湾身份证', label:'台湾居民身份证', ph:'如 A123456789', max:10, extract:false,
    re:/^[A-Za-z]\d{9}$/, err:'台湾身份证格式不正确（1 位字母 + 9 位数字）'},
  {code:'护照', short:'护照', label:'护照', ph:'护照号码，如 E12345678', max:20, extract:false,
    re:/^[A-Za-z0-9]{5,20}$/, err:'护照号码格式不正确（5-20 位字母或数字）'},
  {code:'其他证件', short:'其他证件', label:'其他证件', ph:'证件号码', max:30, extract:false,
    re:/^.{2,30}$/, err:'证件号码至少 2 位'}
];
function tocIdTypeOf(type){
  return TOC_ID_TYPES.find(function(t){return t.code===type})||TOC_ID_TYPES[0];
}
function tocIdValid(id, idType){
  var s=String(id||'').trim(), def=tocIdTypeOf(idType);
  if(!s)return false;
  if(!def.re.test(s))return false;
  if(def.extract)return tocAgeFromIdCard(s, idType)!=null;
  return true;
}
// 从证件号提取出生日期 YYYY-MM-DD（仅内含出生日期的证件：内地身份证 18/15 位、港澳台居民居住证 18 位）
function tocBirthdayFromIdCard(id, idType){
  var def=tocIdTypeOf(idType);
  if(!def.extract)return '';
  var s=String(id||'').trim().toUpperCase(),y,m,d;
  if(/^\d{17}[\dX]$/.test(s)){y=s.slice(6,10);m=s.slice(10,12);d=s.slice(12,14)}
  else if(def.code==='内地身份证'&&/^\d{15}$/.test(s)){y=String(1900+(+s.slice(6,8)));m=s.slice(8,10);d=s.slice(10,12)}
  else return '';
  var mm=+m,dd=+d;
  if(+y<1900||mm<1||mm>12||dd<1||dd>31)return '';
  var dt=new Date(+y,mm-1,dd);
  if(dt.getFullYear()!==+y||dt.getMonth()!==mm-1||dt.getDate()!==dd)return '';
  return y+'-'+m+'-'+d;
}
// 从出生日期（YYYY-MM-DD）计算周岁年龄
function tocAgeFromBirthday(bd){
  var m=String(bd||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m)return null;
  var y=+m[1],mo=+m[2],d=+m[3],now=new Date();
  if(mo<1||mo>12||d<1||d>31)return null;
  var age=now.getFullYear()-y;
  if(now.getMonth()+1<mo||(now.getMonth()+1===mo&&now.getDate()<d))age--;
  return (age>=0&&age<130)?age:null;
}
// 从证件号提取周岁年龄（仅含出生日期的证件类型可提取）
function tocAgeFromIdCard(id, idType){
  var bd=tocBirthdayFromIdCard(id, idType);
  return bd?tocAgeFromBirthday(bd):null;
}
function tocMaskIdCard(id){
  var s=String(id||'').trim();
  if(/^\d{17}[\dXx]$/.test(s))return s.slice(0,6)+'********'+s.slice(-4);
  if(/^\d{15}$/.test(s))return s.slice(0,6)+'*****'+s.slice(-4);
  if(s.length>=9)return s.slice(0,3)+'****'+s.slice(-3);
  if(s.length>=5)return s.slice(0,2)+'***'+s.slice(-2);
  return s?s.charAt(0)+'***':'';
}
// 客户卡片上的证件摘要：非内地身份证标注证件类型
function tocIdCardSummary(r){
  if(!r||!r.id_card)return '';
  var def=tocIdTypeOf(r.id_type);
  return (def.code==='内地身份证'?'':def.short+' ')+tocMaskIdCard(r.id_card);
}
// 切换证件类型：更新输入框提示与长度限制，并按该类型重新判断是否可提取生日/年龄
function tocOnIdTypeChange(){
  var sel=document.getElementById('toc-f-id_type');
  var def=tocIdTypeOf(sel?sel.value:'');
  var inp=document.getElementById('toc-f-id_card');
  if(inp){inp.placeholder=def.ph;inp.maxLength=def.max}
  tocOnIdCardInput();
}
function tocOnIdCardInput(){
  var typeSel=document.getElementById('toc-f-id_type');
  var type=typeSel?typeSel.value:'内地身份证';
  var def=tocIdTypeOf(type);
  var id=((document.getElementById('toc-f-id_card')||{}).value||'').trim();
  var ageEl=document.getElementById('toc-f-age');
  var bdEl=document.getElementById('toc-f-birthday');
  var hint=document.getElementById('toc-f-age-hint');
  var bd=def.extract?tocBirthdayFromIdCard(id,type):'';
  var age=bd?tocAgeFromBirthday(bd):null;
  if(bd){if(ageEl)ageEl.value=age;if(bdEl)bdEl.value=bd}
  if(hint){
    if(!id){
      hint.textContent='未填证件号码时，可直接手动填写生日与年龄'+(def.extract?'（'+def.short+'可自动提取生日/年龄）':'（'+def.short+'不含出生日期，需手动填写）');
    }else if(!def.extract){
      hint.textContent='「'+def.short+'」不含出生日期，请手动填写生日或年龄（已填写的生日/年龄不会变动）';
    }else if(bd){
      hint.textContent='已从「'+def.short+'」自动提取：生日 '+bd+'，'+age+' 岁';
    }else{
      hint.textContent=def.err+'，无法提取生日/年龄，可手动填写';
    }
  }
  tocOnAgeInput();
}
function tocOnBirthdayChange(){
  var bd=(document.getElementById('toc-f-birthday')||{}).value||'';
  var ageEl=document.getElementById('toc-f-age');
  var hint=document.getElementById('toc-f-age-hint');
  var age=tocAgeFromBirthday(bd);
  if(age!=null){
    if(ageEl)ageEl.value=age;
    if(hint)hint.textContent='已按生日自动计算周岁年龄，也可手动修改年龄';
  }else if(hint){
    hint.textContent='未填身份证时，可直接手动填写生日与年龄';
  }
  tocOnAgeInput();
}
// 年龄层评分项与档案年龄实时联动（表单内只读展示，不可手选）
function tocSyncAgeGroup(){
  var ageEl=document.getElementById('toc-f-age');
  var sel=document.getElementById('toc-f-age_group');
  var hint=document.getElementById('toc-f-age-group-hint');
  if(!sel)return;
  var raw=ageEl?String(ageEl.value||'').trim():'';
  var g=tocAgeGroupOf(raw);
  if(g){
    sel.value=g;
    if(hint)hint.textContent='由档案年龄 '+raw+' 岁自动判定：'+g+'（'+tocScoreOf('age_group',g)+' 分）';
  }else if(raw!==''){
    sel.value='';
    if(hint)hint.textContent='年龄需为 0-129 的整数，暂无法判定年龄层';
  }else{
    sel.value=tocLegacyAgeGroup||'';
    if(hint)hint.textContent=sel.value?'未填年龄，暂按历史记录计分；填写年龄后自动判定':'请填写客户档案中的年龄（身份证/生日自动算或手动输入），年龄层将自动判定';
  }
}
function tocOnAgeInput(){
  tocSyncAgeGroup();
  tocRecalcPreview();
}

// ── 国家 / 省 / 市 / 区县 行政区划联动（复用项目本地字典） ─────────────
function tocLoadGeoDict(){
  if(tocGeoDict)return Promise.resolve(tocGeoDict);
  if(!tocGeoPromise){
    tocGeoPromise=fetch('data/geo/regions.json?v='+TOC_GEO_V,{cache:'force-cache'})
      .then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json()})
      .then(function(d){tocGeoDict=d;return d})
      .catch(function(e){tocGeoPromise=null;console.warn('[tocGeo]',e);return null});
  }
  return tocGeoPromise;
}
function tocProvOf(dict,name){
  if(!dict||!name)return null;
  var s=String(name).trim();
  return dict.p.find(function(p){return p.n===s||s.indexOf(p.n)===0})||null;
}
function tocCityOf(prov,name){
  if(!prov||!name)return null;
  var s=String(name).trim();
  if(TOC_DIRECT_PROV_CODES.indexOf(prov.c)>=0)return prov.n===s?[prov.n,prov.c,prov.ds||[]]:null;
  return (prov.cs||[]).find(function(c){return c[0]===s||s.indexOf(c[0])===0})||null;
}
function tocCityOptions(prov){
  if(!prov)return [];
  if(TOC_DIRECT_PROV_CODES.indexOf(prov.c)>=0)return [[prov.n,prov.n]];
  return (prov.cs||[]).map(function(c){return [c[0],c[0]]});
}
function tocDistrictOptions(prov,city){
  if(!prov)return [];
  if(TOC_DIRECT_PROV_CODES.indexOf(prov.c)>=0){
    // 直辖市 districts 在 ds；港澳特别行政区的区在 cs
    var dsrc=(prov.ds&&prov.ds.length)?prov.ds:(prov.cs||[]).map(function(c){return [c[0],c[0]]});
    return dsrc.map(function(d){return [d[0],d[0]]});
  }
  var hit=tocCityOf(prov,city);
  return hit?(hit[2]||[]).map(function(d){return [d[0],d[0]]}):[];
}
function tocFillSelect(id,options,val,placeholder){
  var el=document.getElementById(id);if(!el)return;
  var found=!val,html='<option value="">'+tocEsc(placeholder||'请选择')+'</option>';
  options.forEach(function(o){
    var v=typeof o==='string'?o:o[0],t=typeof o==='string'?o:o[1];
    if(v===val)found=true;
    html+='<option value="'+tocEsc(v)+'"'+(v===val?' selected':'')+'>'+tocEsc(t)+'</option>';
  });
  // 旧数据里的自由文本不在行政区划内时原样保留，避免编辑后丢失
  if(val&&!found)html+='<option value="'+tocEsc(val)+'" selected>'+tocEsc(val)+'（原录入值）</option>';
  el.innerHTML=html;
  el.value=val||'';
}
function tocSelectedCountry(){
  var sel=document.getElementById('toc-f-country');
  var c=sel?sel.value:'中国';
  if(c==='其他')return (document.getElementById('toc-f-country-other')||{}).value||'';
  return c;
}
function tocOnCountryChange(keepRegion){
  var sel=document.getElementById('toc-f-country');
  var c=sel?sel.value:'中国';
  var isCn=c==='中国', isOther=c==='其他';
  var region=document.getElementById('toc-f-region-row');
  var otherWrap=document.getElementById('toc-f-country-other-wrap');
  var overseas=document.getElementById('toc-f-overseas-city-wrap');
  var overseasInput=document.getElementById('toc-f-overseas-city');
  if(region)region.classList.toggle('toc-hide',!isCn);
  if(otherWrap)otherWrap.classList.toggle('toc-hide',!isOther);
  if(overseas)overseas.classList.toggle('toc-hide',isCn);
  if(!isCn){
    if(overseasInput&&!keepRegion&&!(overseasInput.value||'').trim()){
      var citySel=document.getElementById('toc-f-city');
      if(citySel&&citySel.value)overseasInput.value=citySel.value;
    }
    if(!keepRegion){
      ['toc-f-province','toc-f-city','toc-f-district'].forEach(function(id){
        var e=document.getElementById(id);if(e)e.value='';
      });
    }
    return Promise.resolve();
  }
  return tocLoadGeoDict().then(function(dict){
    if(!dict)return;
    tocFillSelect('toc-f-province',dict.p.map(function(p){return [p.n,p.n]}),
      keepRegion?(document.getElementById('toc-f-province')||{}).value:'','请选择省 / 直辖市');
    if(!keepRegion){
      tocFillSelect('toc-f-city',[],'','请选择市 / 自治州');
      tocFillSelect('toc-f-district',[],'','请选择区 / 县');
    }
  });
}
function tocOnProvinceChange(){
  return tocLoadGeoDict().then(function(dict){
    if(!dict)return;
    var p=(document.getElementById('toc-f-province')||{}).value||'';
    var prov=tocProvOf(dict,p);
    var cities=tocCityOptions(prov);
    var currentCity=(document.getElementById('toc-f-city')||{}).value||'';
    // 直辖市 / 港澳：市一级自动填为省级名称，直接列出区县
    if(prov&&TOC_DIRECT_PROV_CODES.indexOf(prov.c)>=0){
      tocFillSelect('toc-f-city',cities,prov.n,'');
    }else{
      tocFillSelect('toc-f-city',cities,currentCity,'请选择市 / 自治州');
    }
    return tocOnCityChange();
  });
}
function tocOnCityChange(){
  return tocLoadGeoDict().then(function(dict){
    if(!dict)return;
    var p=(document.getElementById('toc-f-province')||{}).value||'';
    var c=(document.getElementById('toc-f-city')||{}).value||'';
    var prov=tocProvOf(dict,p);
    var dists=tocDistrictOptions(prov,c);
    tocFillSelect('toc-f-district',dists,(document.getElementById('toc-f-district')||{}).value||'',
      dists.length?'请选择区 / 县':'无下辖区县（可留空）');
  });
}
function tocInitRegionFields(row){
  var country=row.country||'中国';
  var sel=document.getElementById('toc-f-country');
  var other=document.getElementById('toc-f-country-other');
  var overseas=document.getElementById('toc-f-overseas-city');
  var known=TOC_COUNTRIES.indexOf(country)>=0;
  if(known){if(sel)sel.value=country;if(other)other.value=''}
  else{if(sel)sel.value='其他';if(other)other.value=country}
  if(overseas)overseas.value=country==='中国'?'':(row.city||'');
  return tocOnCountryChange(true).then(function(){
    if(country!=='中国')return;
    return tocLoadGeoDict().then(function(dict){
      if(!dict)return;
      var provName=row.province||'';
      var prov=tocProvOf(dict,provName);
      // 兼容旧数据：只有手填城市时，尽量按字典反推所属省
      if(!prov&&row.city)prov=tocProvOf(dict,row.city);
      if(!prov&&row.city){
        dict.p.some(function(p){
          if((p.cs||[]).some(function(c){return c[0]===row.city||row.city.indexOf(c[0])===0})||(p.ds||[]).some(function(d){return d[0]===row.city})){
            prov=p;return true;
          }
          return false;
        });
      }
      if(prov)provName=prov.n;
      tocFillSelect('toc-f-province',dict.p.map(function(p){return [p.n,p.n]}),provName,'请选择省 / 直辖市');
      if(!prov){tocFillSelect('toc-f-city',[],row.city||'','请选择市 / 自治州');return}
      tocFillSelect('toc-f-city',tocCityOptions(prov),row.city||(TOC_DIRECT_PROV_CODES.indexOf(prov.c)>=0?prov.n:''),'请选择市 / 自治州');
      tocFillSelect('toc-f-district',tocDistrictOptions(prov,(document.getElementById('toc-f-city')||{}).value||''),row.district||'','请选择区 / 县');
    });
  });
}
function tocRegionText(r){
  var parts=[],seen={};
  function add(x){x=String(x||'').trim();if(x&&!seen[x]){seen[x]=1;parts.push(x)}}
  add(r.country);add(r.province);add(r.city);add(r.district);
  return parts.join(' ');
}

var TOC_SCORE_FIELDS = [
  {key:'annual_income', label:'家庭年收入（税前）', options:[
    ['10万及以下',5], ['10-30万（含）',10], ['30-50万（含）',15], ['50-75万（含）',20], ['75万以上',25]
  ]},
  {key:'age_group', label:'年龄层', options:[
    ['25岁以下',5], ['25-34岁',10], ['35-44岁',10], ['45岁以上',5]
  ]},
  {key:'family_status', label:'家庭状况', options:[
    ['单身未婚',5], ['已婚无小孩',10], ['已婚有成年小孩',15], ['已婚有未成年小孩',15]
  ]},
  {key:'know_time', label:'认识时间', options:[
    ['3个月以内',5], ['3个月-1年',8], ['1年以上',10]
  ]},
  {key:'reachability', label:'可接触程度', options:[
    ['极为容易',10], ['颇为容易',8], ['一点困难',5], ['十分困难',2]
  ]},
  {key:'relationship_level', label:'交往的程度', options:[
    ['密友',10], ['普通朋友',5], ['泛泛之交',3], ['陌生',1]
  ]},
  {key:'annual_meetups', label:'一年见面次数', options:[
    ['5次以上',15], ['3-5次',12], ['1次',8], ['没有见面',5]
  ]}
];

// 年龄层由客户档案中的年龄自动判定（身份证/生日推算或手动输入的周岁年龄）
// 口径：25岁以下 5分 / 25-34岁 10分 / 35-44岁 10分 / 45岁以上 5分
function tocAgeGroupOf(age){
  if(age===''||age==null)return '';
  var n=Number(age);
  if(!isFinite(n)||n<0||n>129)return '';
  if(n<25)return '25岁以下';
  if(n<35)return '25-34岁';
  if(n<45)return '35-44岁';
  return '45岁以上';
}
// 评分/展示取用的年龄层：档案有年龄时一律以年龄为准；未填年龄时才兼容历史已存的 age_group
function tocAgeGroupScoreVal(row){
  return tocAgeGroupOf(row&&row.age)||((row&&row.age_group)||'');
}

var TOC_INDUSTRIES = [
  '金融','服务','贸易/物流/采购','建筑业','制造业','法律','教育',
  '餐饮业','旅游业','医疗/医药/医疗器械','政府机构/事业单位','其他'
];
var TOC_CAREERS = [
  '专业人士','财务/人力资源/行政','企业主','企业管理层（金领）',
  '企业职员（白领）','销售','客服','其他'
];
var TOC_REFERRALS = ['很好 5人以上','好 3-5人','普通 1-2人','差 0人'];
var TOC_GENDERS = ['男','女','未知'];
var TOC_MAX_SCORE = 95; // 25+10+15+10+10+10+15

function tocEsc(s){
  return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

// ── 评分与分级 ──────────────────────────────────────────────────────────
function tocScoreOf(key, val){
  var f=TOC_SCORE_FIELDS.find(function(x){return x.key===key});
  if(!f||!val)return 0;
  var hit=f.options.find(function(o){return o[0]===val});
  return hit?hit[1]:0;
}
function tocCalc(row){
  var total=0, answered=0;
  TOC_SCORE_FIELDS.forEach(function(f){
    var v=f.key==='age_group'?tocAgeGroupScoreVal(row):(row&&row[f.key]);
    if(v){answered++;total+=tocScoreOf(f.key,v)}
  });
  var grade='待评分';
  if(answered>0){
    if(total>80)grade='A级';
    else if(total>=66)grade='B级';
    else if(total>=45)grade='C级';
    else grade='D级';
  }
  return {total:total, answered:answered, grade:grade};
}
function tocGradeBadge(grade){
  var cls={'A级':'toc-grade-a','B级':'toc-grade-b','C级':'toc-grade-c','D级':'toc-grade-d'}[grade]||'toc-grade-none';
  return '<span class="toc-grade '+cls+'">'+tocEsc(grade||'待评分')+'</span>';
}

// ── 模式切换 ────────────────────────────────────────────────────────────
function currentCrmModeGet(){return currentCrmMode}
function setCrmMode(mode){
  if(mode!=='toc')mode='project';
  currentCrmMode=mode;
  try{localStorage.setItem(TOC_MODE_KEY,mode)}catch(e){}
  applyCrmMode();
}
// restoring=true 表示「页面刚打开 / 会话恢复」，不要覆盖项目模式本来的落地页
function applyCrmMode(restoring){
  var stored=null;
  try{stored=localStorage.getItem(TOC_MODE_KEY)}catch(e){}
  if(stored==='toc'||stored==='project')currentCrmMode=stored;
  var isToc=currentCrmMode==='toc';
  var tabs=document.getElementById('topbar-tabs');
  var tocScreen=document.getElementById('toc-screen');
  var title=document.getElementById('topbar-title');
  var bp=document.getElementById('mode-btn-project');
  var bt=document.getElementById('mode-btn-toc');
  if(bp)bp.classList.toggle('active',!isToc);
  if(bt)bt.classList.toggle('active',isToc);
  if(tabs)tabs.classList.toggle('hidden',isToc);
  if(tocScreen)tocScreen.classList.toggle('hidden',!isToc);
  if(title)title.textContent=isToc?'ToC 个人客户管理':'客户管理';
  if(isToc){
    // 隐藏项目模式的全部视图与悬浮按钮，避免两套 UI 混在一起
    document.querySelectorAll('#main-screen > div').forEach(function(el){
      if(el.id!=='toc-screen'&&el.id!=='member-panel'&&!el.classList.contains('topbar')){
        if(!el.classList.contains('hidden'))el.classList.add('hidden');
      }
    });
    var fab=document.getElementById('main-fab');if(fab)fab.classList.add('hidden');
    // 预加载国内险/港险工作区产品，供保单关联、详情页与成交统计使用
    if(typeof insWsEnsureForm==='function'){try{insWsEnsureForm()}catch(e){console.warn('[insWsEnsureForm]',e)}}
    tocFillFilterOptions();
    tocSwitchTab('customers');
    tocLoad();
  }else{
    tocCloseForm();tocCloseDetail();
    if(!restoring&&typeof switchTab==='function')switchTab('clients');
  }
}
function tocSwitchTab(tab){
  var panels={customers:'toc-panel-customers',analytics:'toc-panel-analytics',
    domestic:'toc-panel-domestic',hk:'toc-panel-hk',rules:'toc-panel-rules'};
  if(!panels[tab])tab='customers';
  Object.keys(panels).forEach(function(k){
    var p=document.getElementById(panels[k]);if(p)p.classList.toggle('hidden',k!==tab);
    var t=document.getElementById('toc-tab-'+k);if(t)t.classList.toggle('active',k===tab);
  });
  if(tab==='rules')tocRenderRules();
  else if(tab==='analytics'&&typeof tocAnalyticsRender==='function')tocAnalyticsRender();
  else if((tab==='domestic'||tab==='hk')&&typeof insWsEnter==='function')insWsEnter(tab);
}

// ── 本地暂存兜底（云端表尚未创建时也能先用） ────────────────────────────
function tocLocalLoad(){
  try{return JSON.parse(localStorage.getItem(TOC_LOCAL_KEY+(currentCompanyId||'0'))||'[]')}catch(e){return []}
}
function tocLocalSave(rows){
  try{localStorage.setItem(TOC_LOCAL_KEY+(currentCompanyId||'0'),JSON.stringify(rows))}catch(e){}
}
function tocShowDbWarn(){
  var el=document.getElementById('toc-db-warn');
  if(!el)return;
  var localCount=tocLocalLoad().length;
  el.classList.remove('hidden');
  el.innerHTML='<div><b>⚠️ 云端 ToC 客户表尚未创建</b>：当前为「本机暂存」模式（已暂存 '+localCount+' 条）。'+
    '请在 Supabase SQL Editor 执行 <code>sql/toc_customers.sql</code> 后点击下方按钮同步到云端。</div>'+
    '<button type="button" class="btn btn-primary" onclick="tocSyncLocal()">☁ 同步到云端</button>';
}
function tocHideDbWarn(){
  var el=document.getElementById('toc-db-warn');
  if(el)el.classList.add('hidden');
}
async function tocDetectNewCols(force){
  if(tocNewColsReady!==null&&!force)return tocNewColsReady;
  // 先同时探测基础新增列 + id_type（证件类型）；id_type 单独缺失时只降级该字段，不阻塞其他字段保存
  var r=await sb.from('toc_customers').select(TOC_NEW_COLS.join(',')+',id_type').limit(1);
  if(!r.error){tocNewColsReady=true;tocIdTypeReady=true}
  else{
    var r2=await sb.from('toc_customers').select(TOC_NEW_COLS.join(',')).limit(1);
    tocNewColsReady=!r2.error;
    tocIdTypeReady=false;
  }
  var el=document.getElementById('toc-db-warn');
  if(tocLocalMode||!el)return tocNewColsReady;
  if(!tocNewColsReady){
    el.classList.remove('hidden');
    el.innerHTML='<div><b>⚠️ ToC 新增字段尚未建列</b>：请在 Supabase SQL Editor 执行 <code>sql/toc_customers_add_fields.sql</code>，然后点右侧按钮重新检测。</div>'+
      '<button type="button" class="btn btn-primary" onclick="tocDetectNewCols(true).then(function(){tocLoad(true)})">↻ 重新检测</button>';
  }else if(!tocIdTypeReady){
    el.classList.remove('hidden');
    el.innerHTML='<div><b>⚠️ 证件类型字段（id_type）尚未建列</b>：港澳台证件 / 护照等证件类型暂无法保存。请在 Supabase SQL Editor 重新执行 <code>sql/toc_customers_add_fields.sql</code>，然后点右侧按钮重新检测。</div>'+
      '<button type="button" class="btn btn-primary" onclick="tocDetectNewCols(true)">↻ 重新检测</button>';
  }else if(/新增字段尚未建列|证件类型字段/.test(el.innerHTML)){
    el.classList.add('hidden');
  }
  return tocNewColsReady;
}
async function tocSyncLocal(){
  var locals=tocLocalLoad();
  if(!locals.length){tocLocalMode=false;tocHideDbWarn();await tocLoad(true);showToast('本地无待同步客户');return}
  var ok=0,fail=0;
  for(var i=0;i<locals.length;i++){
    var r=locals[i];
    var payload=tocPayload(r);
    var res=await callAdmin('insert','toc_customers',{payload:payload});
    if(res&&!res.error)ok++;else fail++;
  }
  if(fail===0){
    try{localStorage.removeItem(TOC_LOCAL_KEY+(currentCompanyId||'0'))}catch(e){}
    tocLocalMode=false;tocHideDbWarn();await tocLoad(true);
    showToast('已同步 '+ok+' 条到云端');
  }else{
    showToast('同步完成：成功 '+ok+' 条，失败 '+fail+' 条（请检查表结构或权限）','error');
  }
}

// ── 数据加载 ────────────────────────────────────────────────────────────
async function tocLoad(force){
  if(!currentCompanyId){tocRender();return}
  if(tocLoaded&&!force&&tocLocalMode){tocRender();return}
  var r={data:null,error:null};
  try{
    r=await sb.from('toc_customers').select('*')
      .eq('company_id',currentCompanyId).is('deleted_at',null)
      .order('updated_at',{ascending:false});
  }catch(e){r={data:null,error:{message:e.message||String(e)}}}
  if(r.error){
    var em=String(r.error.message||'');
    if(/42P01|does not exist|Could not find the table/i.test(em)){
      tocLocalMode=true;tocRows=tocLocalLoad();tocLoaded=true;tocShowDbWarn();tocRender();return;
    }
    // 直连被 RLS 拦时回退 admin-proxy
    var a=await callAdmin('select','toc_customers',{query:'*',filters:[{col:'company_id',op:'eq',val:currentCompanyId}]});
    if(a&&!a.error){
      tocLocalMode=false;
      tocRows=(a.data||[]).filter(function(x){return !x.deleted_at});
      tocLoaded=true;tocHideDbWarn();await tocDetectNewCols();tocRender();return;
    }
    if(/42P01|does not exist|Could not find the table/i.test(String((a&&a.error&&a.error.message)||''))){
      tocLocalMode=true;tocRows=tocLocalLoad();tocLoaded=true;tocShowDbWarn();tocRender();return;
    }
    console.error('[tocLoad]',r.error,a&&a.error);
    showToast('ToC 客户加载失败: '+em,'error');tocRender();return;
  }
  tocLocalMode=false;tocRows=r.data||[];tocLoaded=true;tocHideDbWarn();await tocDetectNewCols();tocRender();
}
function tocPayload(row){
  var p={
    company_id:currentCompanyId,
    name:(row.name||'').trim(),
    phone:row.phone||'',
    wechat:row.wechat||'',
    email:row.email||'',
    gender:row.gender||'',
    country:row.country||'中国',
    province:row.province||'',
    city:row.city||'',
    district:row.district||'',
    address:row.address||'',
    id_card:row.id_card||'',
    id_type:row.id_type||'内地身份证',
    age:row.age===''||row.age==null?null:Number(row.age),
    birthday:row.birthday||null,
    anniversary:row.anniversary||null,
    occupation:row.occupation||'',
    education:row.education||'',
    school:row.school||'',
    family_members:tocAsArray(row.family_members),
    policies:tocAsArray(row.policies),
    notes:row.notes||'',
    source_code:row.source_code||'',
    annual_income:row.annual_income||'',
    age_group:tocAgeGroupOf(row.age)||row.age_group||'',
    family_status:row.family_status||'',
    know_time:row.know_time||'',
    reachability:row.reachability||'',
    relationship_level:row.relationship_level||'',
    annual_meetups:row.annual_meetups||'',
    industry:row.industry||'',
    career_background:row.career_background||'',
    referral_ability:row.referral_ability||'',
    updated_at:new Date().toISOString()
  };
  var c=tocCalc(row);
  p.total_score=c.total;p.grade=c.grade;
  return p;
}

// ── 筛选选项与渲染 ──────────────────────────────────────────────────────
function tocFillFilterOptions(){
  function fill(id, list, labelFn){
    var el=document.getElementById(id);if(!el)return;
    var cur=el.value;
    el.innerHTML='<option value="all">全部'+labelFn()+'</option>'+list.map(function(x){
      var val=typeof x==='string'?x:x.code;
      var txt=typeof x==='string'?x:x.label;
      return '<option value="'+tocEsc(val)+'">'+tocEsc(txt)+'</option>';
    }).join('');
    el.value=cur||'all';
  }
  fill('toc-source-filter',TOC_SOURCES.map(function(s){return s.label}),function(){return '来源'});
  fill('toc-industry-filter',TOC_INDUSTRIES,function(){return '行业'});
  fill('toc-career-filter',TOC_CAREERS,function(){return '职业背景'});
  tocLoadGeoDict().then(function(dict){
    if(!dict)return;
    fill('toc-province-filter',dict.p.map(function(p){return p.n}),function(){return '省份'});
  });
}
function tocOnSearch(){
  clearTimeout(tocSearchTimer);
  tocSearchTimer=setTimeout(tocRender,180);
}
function tocFilteredRows(){
  var kw=(document.getElementById('toc-search')||{}).value||'';
  kw=kw.trim().toLowerCase();
  var g=(document.getElementById('toc-grade-filter')||{}).value||'all';
  var s=(document.getElementById('toc-source-filter')||{}).value||'all';
  var ind=(document.getElementById('toc-industry-filter')||{}).value||'all';
  var car=(document.getElementById('toc-career-filter')||{}).value||'all';
  var pr=(document.getElementById('toc-province-filter')||{}).value||'all';
  var sort=(document.getElementById('toc-sort')||{}).value||'score';
  var rows=tocRows.filter(function(r){
    if(g!=='all'&&tocCalc(r).grade!==g)return false;
    if(s!=='all'&&tocSourceLabel(r.source_code)!==s)return false;
    if(ind!=='all'&&r.industry!==ind)return false;
    if(car!=='all'&&r.career_background!==car)return false;
    if(pr!=='all'&&r.province!==pr)return false;
    if(kw){
      var hay=[r.name,r.phone,r.wechat,r.email,r.country,r.province,r.city,r.district,r.address,r.id_card,r.id_type,r.age,r.age_group,tocAgeGroupScoreVal(r),r.birthday,r.anniversary,
        r.occupation,r.education,r.school,r.notes,r.industry,r.career_background,tocSourceLabel(r.source_code),
        tocAsArray(r.family_members).map(function(x){return [x.name,x.relation,x.occupation,x.contact].join(' ')}).join(' '),
        tocAsArray(r.policies).map(function(x){return [x.ins_name,x.applicant,x.insured,x.beneficiary].join(' ')}).join(' ')]
        .join(' ').toLowerCase();
      if(hay.indexOf(kw)<0)return false;
    }
    return true;
  });
  rows.sort(function(a,b){
    if(sort==='score')return tocCalc(b).total-tocCalc(a).total||String(b.updated_at||'').localeCompare(String(a.updated_at||''));
    if(sort==='name')return String(a.name||'').localeCompare(String(b.name||''),'zh-CN');
    if(sort==='created')return String(b.created_at||'').localeCompare(String(a.created_at||''));
    return String(b.updated_at||'').localeCompare(String(a.updated_at||''));
  });
  return rows;
}
function tocRender(){
  var rows=tocFilteredRows();
  var all=tocRows;
  var counts={A:0,B:0,C:0,D:0,un:0},sum=0,scored=0;
  all.forEach(function(r){
    var c=tocCalc(r);
    if(c.answered===0)counts.un++;
    else{sum+=c.total;scored++;var k=c.grade.charAt(0);if(counts[k]!=null)counts[k]++}
  });
  var stats=document.getElementById('toc-stats');
  if(stats){
    stats.innerHTML=
      '<div class="stat-chip"><span class="stat-num">'+all.length+'</span><span class="stat-label">个人客户</span></div>'+
      '<div class="stat-chip"><span class="stat-num toc-s-a">'+counts.A+'</span><span class="stat-label">A级</span></div>'+
      '<div class="stat-chip"><span class="stat-num toc-s-b">'+counts.B+'</span><span class="stat-label">B级</span></div>'+
      '<div class="stat-chip"><span class="stat-num toc-s-c">'+counts.C+'</span><span class="stat-label">C级</span></div>'+
      '<div class="stat-chip"><span class="stat-num toc-s-d">'+counts.D+'</span><span class="stat-label">D级</span></div>'+
      '<div class="stat-chip"><span class="stat-num">'+(scored?(sum/scored).toFixed(1):'—')+'</span><span class="stat-label">平均分</span></div>'+
      '<div class="stat-chip"><span class="stat-num">'+(counts.un?counts.un:0)+'</span><span class="stat-label">待评分</span></div>';
  }
  var grid=document.getElementById('toc-grid');
  var empty=document.getElementById('toc-empty');
  if(grid)grid.innerHTML=rows.map(tocCardHtml).join('');
  if(empty)empty.classList.toggle('hidden',rows.length>0);
  // 客户数据变化后，联动刷新已打开的国内险 / 港险工作区面板
  if(typeof insWsOnCustomersChanged==='function'){
    try{insWsOnCustomersChanged()}catch(e){console.warn('[insWsOnCustomersChanged]',e)}
  }
}
function tocCardHtml(r){
  var c=tocCalc(r);
  var pct=Math.min(100,Math.round(c.total/TOC_MAX_SCORE*100));
  var src=tocSourceLabel(r.source_code);
  var tags=[];
  if(src)tags.push(src);
  if(r.industry)tags.push(r.industry);
  if(r.career_background)tags.push(r.career_background);
  if(r.occupation)tags.push(r.occupation);
  if(r.education)tags.push(r.education);
  if(r.referral_ability)tags.push('推荐：'+r.referral_ability);
  return '<div class="toc-card" onclick="tocOpenDetail(\''+tocEsc(r.id)+'\')">'+
    '<div class="toc-card-top">'+
      '<div class="toc-card-name">'+tocEsc(r.name||'未命名')+'</div>'+
      tocGradeBadge(c.grade)+
    '</div>'+
    '<div class="toc-score-row"><span class="toc-score-val">'+c.total+' <small>/ '+TOC_MAX_SCORE+' 分</small></span>'+
      '<span class="toc-score-cnt">已评 '+c.answered+'/7 项</span></div>'+
    '<div class="toc-progress"><div class="toc-progress-bar" style="width:'+pct+'%"></div></div>'+
    '<div class="toc-card-info">'+
      (r.phone?'<span>📞 '+tocEsc(r.phone)+'</span>':'')+
      (r.wechat?'<span>💬 '+tocEsc(r.wechat)+'</span>':'')+
      (r.email?'<span>✉ '+tocEsc(r.email)+'</span>':'')+
      (r.age!=null&&r.age!==''?'<span>🎂 '+tocEsc(r.age)+'岁</span>':'')+
      (tocRegionText(r)?'<span>📍 '+tocEsc(tocRegionText(r))+'</span>':'')+
      (tocAsArray(r.family_members).length?'<span>👨‍👩‍👧 家庭成员 '+tocAsArray(r.family_members).length+' 人</span>':'')+
    '</div>'+
    (typeof insWsCustomerPoliciesHtml==='function'?insWsCustomerPoliciesHtml(r):'')+
    (r.id_card?'<div class="toc-card-id">🪪 '+tocEsc(tocIdCardSummary(r))+'</div>':'')+
    (tags.length?'<div class="toc-card-tags">'+tags.map(function(t){return '<span class="toc-tag">'+tocEsc(t)+'</span>'}).join('')+'</div>':'')+
    (r.notes?'<div class="toc-card-notes">'+tocEsc(r.notes)+'</div>':'')+
  '</div>';
}

// ── 评分标准页 ──────────────────────────────────────────────────────────
function tocRenderRules(){
  var el=document.getElementById('toc-panel-rules');if(!el)return;
  var srcHtml=TOC_SOURCES.map(function(s){return '<tr><td><b>'+s.code+'</b></td><td>'+tocEsc(s.label.replace(/^[A-J]\s*/,''))+'</td></tr>'}).join('');
  var scoreHtml=TOC_SCORE_FIELDS.map(function(f){
    return '<tr><td rowspan="'+f.options.length+'" class="toc-rule-cat">'+tocEsc(f.label)+'</td>'+
      '<td>'+tocEsc(f.options[0][0])+'</td><td class="toc-rule-pt">'+f.options[0][1]+'</td></tr>'+
      f.options.slice(1).map(function(o){return '<tr><td>'+tocEsc(o[0])+'</td><td class="toc-rule-pt">'+o[1]+'</td></tr>'}).join('');
  }).join('');
  el.innerHTML=
    '<div class="toc-rules-title">📐 客户评分标准 <small>《计划你的工作 工作你的计划》</small></div>'+
    '<div class="toc-rules-grid">'+
      '<div class="toc-rules-card"><h4>名单来源（来源代号，不计分）</h4>'+
        '<table class="toc-rule-table"><thead><tr><th>代号</th><th>名单来源</th></tr></thead><tbody>'+srcHtml+'</tbody></table>'+
      '</div>'+
      '<div class="toc-rules-card"><h4>评分标准（7 项计分，满分 '+TOC_MAX_SCORE+' 分）</h4>'+
        '<table class="toc-rule-table"><thead><tr><th>项目</th><th>选项</th><th>评分</th></tr></thead><tbody>'+scoreHtml+'</tbody></table>'+
        '<div class="toc-rule-list" style="margin-top:8px"><b>说明：</b>「年龄层」不单独手选，按客户档案中的年龄（身份证/生日自动推算或手动输入）自动判定并计分；未填年龄时该项暂不计分。</div>'+
      '</div>'+
      '<div class="toc-rules-card"><h4>评级标准（按总分自动评定）</h4>'+
        '<table class="toc-rule-table"><thead><tr><th>总分</th><th>等级</th></tr></thead><tbody>'+
        '<tr><td>80 分以上</td><td>'+tocGradeBadge('A级')+'</td></tr>'+
        '<tr><td>66 - 80 分</td><td>'+tocGradeBadge('B级')+'</td></tr>'+
        '<tr><td>45 - 65 分</td><td>'+tocGradeBadge('C级')+'</td></tr>'+
        '<tr><td>45 分以下</td><td>'+tocGradeBadge('D级')+'</td></tr>'+
        '</tbody></table>'+
        '<h4 style="margin-top:16px">画像属性（不计分）</h4>'+
        '<div class="toc-rule-list"><b>行业：</b>'+TOC_INDUSTRIES.map(tocEsc).join(' / ')+'</div>'+
        '<div class="toc-rule-list"><b>职业背景：</b>'+TOC_CAREERS.map(tocEsc).join(' / ')+'</div>'+
        '<div class="toc-rule-list"><b>推荐客户的能力：</b>'+TOC_REFERRALS.map(tocEsc).join(' / ')+'</div>'+
      '</div>'+
    '</div>';
}

// ── 表单 ────────────────────────────────────────────────────────────────
function tocSelectHtml(id, label, options, val, showScore){
  var opts='<option value="">请选择</option>'+options.map(function(o){
    var v=typeof o==='string'?o:o[0];
    var t=typeof o==='string'?o:(showScore?o[0]+'（'+o[1]+'分）':o[0]);
    return '<option value="'+tocEsc(v)+'"'+(val===v?' selected':'')+'>'+tocEsc(t)+'</option>';
  }).join('');
  return '<div class="toc-field"><label for="'+id+'">'+tocEsc(label)+'</label><select id="'+id+'" onchange="tocRecalcPreview()">'+opts+'</select></div>';
}
function tocOpenForm(id){
  tocEditId=id||null;
  var row=id?tocRows.find(function(x){return x.id===id}):null;
  if(id&&!row){showToast('未找到该客户');return}
  row=row||{};
  tocFamilyDraft=tocAsArray(row.family_members).map(function(x){return Object.assign({},x)});
  tocPolicyDraft=tocAsArray(row.policies).map(function(x){return Object.assign({},x)});
  tocLegacyAgeGroup=tocAgeGroupOf(row.age)?'':(row.age_group||'');
  var title=document.getElementById('toc-form-title');if(title)title.textContent=id?'编辑 ToC 客户':'新增 ToC 客户';
  var del=document.getElementById('toc-btn-delete');if(del)del.classList.toggle('hidden',!id);
  var body=document.getElementById('toc-form-body');if(!body)return;
  var srcOpts=TOC_SOURCES.map(function(s){return [s.label,s.label]});
  var html='<div class="toc-form-sec"><div class="toc-sec-title">📝 基础信息</div><div class="toc-field-grid">'+
    '<div class="toc-field"><label>姓名 *</label><input id="toc-f-name" value="'+tocEsc(row.name||'')+'" placeholder="客户姓名/称呼"></div>'+
    '<div class="toc-field"><label>手机号</label><input id="toc-f-phone" value="'+tocEsc(row.phone||'')+'" placeholder="手机号"></div>'+
    '<div class="toc-field"><label>微信号</label><input id="toc-f-wechat" value="'+tocEsc(row.wechat||'')+'" placeholder="微信号"></div>'+
    '<div class="toc-field"><label>邮箱</label><input id="toc-f-email" type="email" value="'+tocEsc(row.email||'')+'" placeholder="邮箱地址"></div>'+
    '<div class="toc-field"><label>性别</label><select id="toc-f-gender"><option value="">请选择</option>'+
      TOC_GENDERS.map(function(g){return '<option value="'+g+'"'+(row.gender===g?' selected':'')+'>'+g+'</option>'}).join('')+'</select></div>'+
    '<div class="toc-field"><label>国家</label><select id="toc-f-country" onchange="tocOnCountryChange()">'+
      TOC_COUNTRIES.map(function(c){return '<option value="'+tocEsc(c)+'"'+(c===(row.country||'中国')?' selected':'')+'>'+tocEsc(c)+'</option>'}).join('')+'</select></div>'+
    '<div class="toc-field toc-hide" id="toc-f-country-other-wrap"><label>国家名称（自填）</label>'+
      '<input id="toc-f-country-other" value="'+tocEsc((row.country&&TOC_COUNTRIES.indexOf(row.country)<0)?row.country:'')+'" placeholder="输入国家/地区名称"></div>'+
    '<div class="toc-region-row" id="toc-f-region-row">'+
      '<div class="toc-field"><label>省 / 直辖市 / 自治区</label><select id="toc-f-province" onchange="tocOnProvinceChange()"><option value="">加载行政区划中…</option></select></div>'+
      '<div class="toc-field"><label>市 / 自治州 / 盟</label><select id="toc-f-city" onchange="tocOnCityChange()"><option value="">请选择</option></select></div>'+
      '<div class="toc-field"><label>区 / 县</label><select id="toc-f-district"><option value="">请选择</option></select></div>'+
    '</div>'+
    '<div class="toc-field toc-hide" id="toc-f-overseas-city-wrap"><label>城市 / 地区</label>'+
      '<input id="toc-f-overseas-city" value="'+tocEsc(row.country&&row.country!=='中国'?(row.city||''):'')+'" placeholder="城市 / 地区"></div>'+
    '<div class="toc-field"><label>详细地址</label><input id="toc-f-address" value="'+tocEsc(row.address||'')+'" placeholder="街道、门牌号等详细地址"></div>'+
    '</div></div>';
  html+='<div class="toc-form-sec"><div class="toc-sec-title">🪪 身份与家庭</div><div class="toc-field-grid">'+
    '<div class="toc-field"><label for="toc-f-id_type">证件类型</label><select id="toc-f-id_type" onchange="tocOnIdTypeChange()">'+
      TOC_ID_TYPES.map(function(t){return '<option value="'+tocEsc(t.code)+'"'+(t.code===tocIdTypeOf(row.id_type).code?' selected':'')+'>'+tocEsc(t.label)+'</option>'}).join('')+'</select></div>'+
    '<div class="toc-field"><label for="toc-f-id_card">证件号码</label><input id="toc-f-id_card" value="'+tocEsc(row.id_card||'')+'" placeholder="'+tocEsc(tocIdTypeOf(row.id_type).ph)+'" maxlength="'+tocIdTypeOf(row.id_type).max+'" oninput="tocOnIdCardInput()"></div>'+
    '<div class="toc-field"><label>生日（可手动输入）</label><input id="toc-f-birthday" type="date" value="'+tocEsc(row.birthday||'')+'" onchange="tocOnBirthdayChange()"></div>'+
    '<div class="toc-field"><label>年龄（周岁，可手动输入）</label><input id="toc-f-age" type="number" min="0" max="129" value="'+tocEsc(row.age!=null?row.age:'')+'" placeholder="填生日/身份证自动算，也可手填" oninput="tocOnAgeInput()"><small id="toc-f-age-hint" class="toc-field-hint"></small></div>'+
    '<div class="toc-field"><label>结婚纪念日（可选）</label><input id="toc-f-anniversary" type="date" value="'+tocEsc(row.anniversary||'')+'"></div>'+
    '</div></div>';
  html+='<div class="toc-form-sec"><div class="toc-sec-title">👨‍👩‍👧 家庭状况（家庭成员）</div>'+
    '<div class="toc-subtable-wrap"><table class="toc-subtable"><thead><tr>'+
    TOC_FAMILY_FIELDS.map(function(f){return '<th>'+tocEsc(f.label)+'</th>'}).join('')+'<th></th></tr></thead>'+
    '<tbody id="toc-family-body"></tbody></table></div>'+
    '<button type="button" class="toc-draft-add" onclick="tocDraftAdd(\'family\')">＋ 添加家庭成员</button>'+
    '<datalist id="toc-relation-list">'+TOC_RELATIONS.map(function(r){return '<option value="'+tocEsc(r)+'">'}).join('')+'</datalist></div>';
  html+='<div class="toc-form-sec"><div class="toc-sec-title">🛡 保障状况（已有保单）</div>'+
    '<div class="toc-subtable-wrap"><table class="toc-subtable"><thead><tr>'+
    TOC_POLICY_FIELDS.map(function(f){return '<th>'+tocEsc(f.label)+'</th>'}).join('')+'<th></th></tr></thead>'+
    '<tbody id="toc-policy-body"></tbody></table></div>'+
    '<button type="button" class="toc-draft-add" onclick="tocDraftAdd(\'policy\')">＋ 添加保单</button>'+
    '<div class="toc-field-hint" style="margin-top:6px">同一产品只需在产品库建一次：选中「关联产品」后可在「常用方案」里套用预设金额 / 期限，也可直接改本客户的保费、保额、缴费期间、保险期间（只影响本客户，不改产品库）。</div></div>';
  html+='<div class="toc-form-sec"><div class="toc-sec-title">🔗 名单来源（来源代号 + 备注）</div><div class="toc-field-grid">'+
    tocSelectHtml('toc-f-source','名单来源',srcOpts,tocSourceLabel(row.source_code),false)+'</div></div>';
  html+='<div class="toc-form-sec"><div class="toc-sec-title">⭐ 客户评分（7 项计分）</div>'+
    '<div class="toc-preview"><span>当前总分 <b id="toc-preview-score">0</b> / '+TOC_MAX_SCORE+'</span><span id="toc-preview-grade">'+tocGradeBadge('待评分')+'</span></div>'+
    '<div class="toc-field-grid">'+TOC_SCORE_FIELDS.map(function(f){
      if(f.key==='age_group'){
        // 年龄层不单独选择：由档案年龄自动判定，表单内只读展示
        var cur=tocAgeGroupOf(row.age)||tocLegacyAgeGroup||'';
        return '<div class="toc-field toc-autofield"><label for="toc-f-age_group">年龄层（按档案年龄自动判定）</label>'+
          '<select id="toc-f-age_group" disabled><option value="">未判定（请填写年龄）</option>'+
          f.options.map(function(o){
            return '<option value="'+tocEsc(o[0])+'"'+(o[0]===cur?' selected':'')+'>'+tocEsc(o[0])+'（'+o[1]+'分）</option>';
          }).join('')+'</select><small id="toc-f-age-group-hint" class="toc-field-hint"></small></div>';
      }
      return tocSelectHtml('toc-f-'+f.key,f.label,f.options,row[f.key],true);
    }).join('')+'</div></div>';
  html+='<div class="toc-form-sec"><div class="toc-sec-title">🏷 客户画像（不计分）</div><div class="toc-field-grid">'+
    tocSelectHtml('toc-f-industry','行业',TOC_INDUSTRIES,row.industry,false)+
    tocSelectHtml('toc-f-career','职业背景',TOC_CAREERS,row.career_background,false)+
    '<div class="toc-field"><label>职业</label><input id="toc-f-occupation" value="'+tocEsc(row.occupation||'')+'" placeholder="具体职业，如工程师"></div>'+
    '<div class="toc-field"><label>学历</label><input id="toc-f-education" list="toc-edu-list" value="'+tocEsc(row.education||'')+'" placeholder="选择或输入学历">'+
      '<datalist id="toc-edu-list">'+TOC_EDUCATIONS.map(function(e){return '<option value="'+tocEsc(e)+'">'}).join('')+'</datalist></div>'+
    '<div class="toc-field"><label>毕业学校</label><input id="toc-f-school" value="'+tocEsc(row.school||'')+'" placeholder="毕业院校"></div>'+
    tocSelectHtml('toc-f-referral','推荐客户的能力',TOC_REFERRALS,row.referral_ability,false)+
    '</div></div>';
  html+='<div class="toc-form-sec"><div class="toc-sec-title">💬 备注</div>'+
    '<textarea id="toc-f-notes" rows="3" placeholder="记录客户情况、跟进要点...">'+tocEsc(row.notes||'')+'</textarea></div>';
  body.innerHTML=html;
  tocRenderDraft('family');
  tocRenderDraft('policy');
  tocOnIdTypeChange();
  tocRecalcPreview();
  document.getElementById('toc-form-modal').classList.remove('hidden');
  tocInitRegionFields(row);
  // 预加载国内险/港险工作区产品，供保单「关联产品」下拉使用
  if(typeof insWsEnsureForm==='function'){try{insWsEnsureForm()}catch(e){console.warn('[insWsEnsureForm]',e)}}
}
function tocCloseForm(){
  var m=document.getElementById('toc-form-modal');if(m)m.classList.add('hidden');
  tocEditId=null;
}
function tocReadForm(){
  function v(id){var e=document.getElementById('toc-f-'+id);return e?e.value.trim():''}
  var country=tocSelectedCountry()||'中国';
  var city=country==='中国'?v('city'):(document.getElementById('toc-f-overseas-city')||{}).value.trim();
  var row={
    name:v('name'), phone:v('phone'), wechat:v('wechat'), email:v('email'), gender:v('gender'),
    country:country, province:country==='中国'?v('province'):'', city:city,
    district:country==='中国'?v('district'):'',
    address:v('address'), id_card:v('id_card'), id_type:v('id_type')||'内地身份证', birthday:v('birthday'), anniversary:v('anniversary'),
    source_code:v('source'), industry:v('industry'), career_background:v('career'),
    occupation:v('occupation'), education:v('education'), school:v('school'),
    referral_ability:v('referral'),
    notes:(document.getElementById('toc-f-notes')||{}).value||''
  };
  // 年龄以输入框为准：填了身份证/生日会自动算好并填入，也可手动修改
  var ageRaw=v('age');
  row.age=ageRaw===''?'':Number(ageRaw);
  row.family_members=tocCleanDraft(tocFamilyDraft);
  row.policies=tocCleanDraft(tocPolicyDraft);
  TOC_SCORE_FIELDS.forEach(function(f){row[f.key]=v(f.key)});
  // 年龄层以档案年龄为准，自动写入，保证与年龄一致
  row.age_group=tocAgeGroupOf(row.age)||tocLegacyAgeGroup||'';
  return row;
}
function tocRecalcPreview(){
  var row=tocReadForm();
  var c=tocCalc(row);
  var se=document.getElementById('toc-preview-score');
  var ge=document.getElementById('toc-preview-grade');
  if(se)se.textContent=c.total;
  if(ge)ge.innerHTML=tocGradeBadge(c.grade)+' <small style="color:var(--text3)">（已评 '+c.answered+'/7 项）</small>';
}
async function tocSave(){
  var row=tocReadForm();
  if(!row.name){showToast('请填写客户姓名');var e=document.getElementById('toc-f-name');if(e)e.focus();return}
  if(row.id_card&&!tocIdValid(row.id_card,row.id_type)){showToast(tocIdTypeOf(row.id_type).err);var e2=document.getElementById('toc-f-id_card');if(e2)e2.focus();return}
  if(row.age!==''&&(isNaN(row.age)||row.age<0||row.age>129||Math.floor(row.age)!==row.age)){showToast('年龄请填写 0-129 的整数');var e3=document.getElementById('toc-f-age');if(e3)e3.focus();return}
  if(!tocLocalMode)await tocDetectNewCols();
  // 之前检测缺列时，保存前强制重检一次：用户刚执行完 SQL 可直接保存，无需刷新
  if(!tocLocalMode&&(tocNewColsReady===false||tocIdTypeReady===false))await tocDetectNewCols(true);
  if(!tocLocalMode&&tocNewColsReady===false){
    var filledNew=TOC_NEW_COLS.filter(function(k){
      var v=row[k];
      if(Array.isArray(v))return v.length>0;
      return !(k==='country'&&v==='中国')&&v!==''&&v!=null;
    });
    if(filledNew.length){showToast('新增字段尚未建列，请先执行 sql/toc_customers_add_fields.sql 后刷新页面','error');return}
  }
  if(!tocLocalMode&&tocIdTypeReady===false&&row.id_type&&row.id_type!=='内地身份证'){
    showToast('证件类型字段尚未建列，请先执行 sql/toc_customers_add_fields.sql 后刷新页面','error');return;
  }
  var payload=tocPayload(row);
  if(!tocLocalMode&&tocNewColsReady===false)TOC_NEW_COLS.forEach(function(k){delete payload[k]});
  if(!tocLocalMode&&tocIdTypeReady===false)delete payload.id_type;
  if(currentUser&&currentUser.id&&!tocEditId)payload.created_by=currentUser.id;
  if(tocLocalMode){
    if(tocEditId){
      var idx=tocRows.findIndex(function(x){return x.id===tocEditId});
      if(idx>=0)tocRows[idx]=Object.assign({},tocRows[idx],payload,{id:tocEditId,created_at:tocRows[idx].created_at});
    }else{
      payload.id='local-'+Date.now()+'-'+Math.random().toString(36).slice(2,7);
      payload.created_at=new Date().toISOString();
      tocRows.unshift(payload);
    }
    tocLocalSave(tocRows);tocHideDbWarn();tocShowDbWarn();
    tocCloseForm();tocRender();showToast('已保存到本机（待同步云端）');return;
  }
  if(tocEditId){
    var w=await safeWriteById('toc_customers','update',payload,tocEditId);
    if(w.hit===0){showToast('保存失败：'+(((w.error||{}).message)||'未命中任何行'),'error');return}
    var i=tocRows.findIndex(function(x){return x.id===tocEditId});
    if(i>=0)tocRows[i]=Object.assign({},tocRows[i],payload);
  }else{
    var r=await sb.from('toc_customers').insert(payload).select('*').single();
    if(r.error){
      console.error('[tocSave] direct insert failed:',r.error);
      // 直连 RLS 受限时回退代理通道
      var a=await callAdmin('insert','toc_customers',{payload:payload});
      if(a&&a.error){console.error('[tocSave] admin insert failed:',a.error);showToast('保存失败：'+a.error.message,'error');return}
      tocRows.unshift(Object.assign({id:a.data&&a.data.id},payload));
    }else{
      tocRows.unshift(r.data||Object.assign({id:'tmp-'+Date.now()},payload));
    }
  }
  tocCloseForm();tocRender();showToast('已保存');
}
async function tocDelete(){
  if(!tocEditId)return;
  if(!uiConfirm||!await uiConfirm('确定删除该 ToC 客户吗？'))return;
  var id=tocEditId;
  if(tocLocalMode){
    tocRows=tocRows.filter(function(x){return x.id!==id});
    tocLocalSave(tocRows);tocShowDbWarn();
  }else{
    var w=await safeWriteById('toc_customers','update',{deleted_at:new Date().toISOString()},id);
    if(w.hit===0){showToast('删除失败：'+(((w.error||{}).message)||'未命中任何行'),'error');return}
    tocRows=tocRows.filter(function(x){return x.id!==id});
  }
  tocCloseForm();tocRender();showToast('已删除');
}

// ── 详情 ────────────────────────────────────────────────────────────────
function tocOpenDetail(id){
  var r=tocRows.find(function(x){return x.id===id});
  if(!r){showToast('未找到该客户');return}
  tocDetailId=id;
  var c=tocCalc(r);
  var dt=document.getElementById('toc-detail-title');if(dt)dt.textContent=r.name||'客户详情';
  var src=tocSourceLabel(r.source_code);
  var rowsHtml=TOC_SCORE_FIELDS.map(function(f){
    var val=(f.key==='age_group'?tocAgeGroupScoreVal(r):r[f.key])||'';
    var note=(f.key==='age_group'&&val&&r.age!=null&&r.age!=='')?' <span style="color:var(--text3);font-size:11px">（按档案年龄 '+tocEsc(r.age)+' 岁自动判定）</span>':'';
    return '<tr><td>'+tocEsc(f.label)+'</td><td>'+(tocEsc(val)||'<span style="color:var(--text3)">未填写</span>')+note+'</td><td class="toc-rule-pt">'+(val?tocScoreOf(f.key,val):'—')+'</td></tr>';
  }).join('');
  function detailTable(fields,list){
    if(!list.length)return '<div class="toc-detail-notes">未填写</div>';
    return '<div class="toc-subtable-wrap"><table class="toc-subtable"><thead><tr>'+
      fields.map(function(f){return '<th>'+tocEsc(f.label)+'</th>'}).join('')+'</tr></thead><tbody>'+
      list.map(function(x){
        return '<tr>'+fields.map(function(f){
          var v=x&&x[f.key]!=null?String(x[f.key]):'';
          if(f.type==='product')v=(typeof insWsProductName==='function')?insWsProductName(v):v;
          return '<td>'+(v?tocEsc(v):'<span style="color:var(--text3)">—</span>')+'</td>';
        }).join('')+'</tr>';
      }).join('')+'</tbody></table></div>';
  }
  var fmList=tocAsArray(r.family_members),polList=tocAsArray(r.policies);
  var body=document.getElementById('toc-detail-body');if(!body)return;
  body.innerHTML=
    '<div class="toc-detail-hero"><div><div class="toc-detail-name">'+tocEsc(r.name||'未命名')+'</div>'+
      '<div class="toc-detail-sub">'+[r.phone?('📞 '+tocEsc(r.phone)):'',r.wechat?('💬 '+tocEsc(r.wechat)):'',r.email?('✉ '+tocEsc(r.email)):'',r.age!=null&&r.age!==''?(tocEsc(r.age)+'岁'):'',tocRegionText(r)?('📍 '+tocEsc(tocRegionText(r))):''].filter(Boolean).join('　')+'</div></div>'+
      '<div class="toc-detail-score">'+tocGradeBadge(c.grade)+'<div><b>'+c.total+'</b> / '+TOC_MAX_SCORE+' 分</div></div></div>'+
    '<div class="toc-form-sec"><div class="toc-sec-title">⭐ 评分明细</div>'+
      '<table class="toc-rule-table"><thead><tr><th>项目</th><th>选项</th><th>得分</th></tr></thead><tbody>'+rowsHtml+
      '<tr class="toc-total-row"><td colspan="2">合计（已评 '+c.answered+'/7 项）</td><td class="toc-rule-pt">'+c.total+'</td></tr>'+
      '</tbody></table></div>'+
    '<div class="toc-form-sec"><div class="toc-sec-title">👤 基础与画像</div>'+
      '<div class="toc-kv-grid">'+
        '<div><span>名单来源</span><b>'+tocEsc(src||'未填写')+'</b></div>'+
        '<div><span>性别</span><b>'+tocEsc(r.gender||'未填写')+'</b></div>'+
        '<div><span>国家</span><b>'+tocEsc(r.country||'未填写')+'</b></div>'+
        '<div><span>省 / 直辖市</span><b>'+tocEsc(r.province||'未填写')+'</b></div>'+
        '<div><span>市 / 自治州</span><b>'+tocEsc(r.city||'未填写')+'</b></div>'+
        '<div><span>区 / 县</span><b>'+tocEsc(r.district||'未填写')+'</b></div>'+
        '<div><span>证件类型</span><b>'+tocEsc(tocIdTypeOf(r.id_type).label)+'</b></div>'+
        '<div><span>证件号码</span><b>'+tocEsc(r.id_card||'未填写')+'</b></div>'+
        '<div><span>生日</span><b>'+tocEsc(r.birthday||'未填写')+'</b></div>'+
        '<div><span>年龄</span><b>'+(r.age!=null&&r.age!==''?tocEsc(r.age)+' 岁':'未填写')+'</b></div>'+
        '<div><span>结婚纪念日</span><b>'+tocEsc(r.anniversary||'未填写')+'</b></div>'+
        '<div><span>邮箱</span><b>'+tocEsc(r.email||'未填写')+'</b></div>'+
        '<div><span>行业</span><b>'+tocEsc(r.industry||'未填写')+'</b></div>'+
        '<div><span>职业背景</span><b>'+tocEsc(r.career_background||'未填写')+'</b></div>'+
        '<div><span>职业</span><b>'+tocEsc(r.occupation||'未填写')+'</b></div>'+
        '<div><span>学历</span><b>'+tocEsc(r.education||'未填写')+'</b></div>'+
        '<div><span>毕业学校</span><b>'+tocEsc(r.school||'未填写')+'</b></div>'+
        '<div><span>推荐客户的能力</span><b>'+tocEsc(r.referral_ability||'未填写')+'</b></div>'+
        '<div><span>地址</span><b>'+tocEsc(r.address||'未填写')+'</b></div>'+
      '</div></div>'+
    '<div class="toc-form-sec"><div class="toc-sec-title">👨‍👩‍👧 家庭状况（家庭成员）</div>'+detailTable(TOC_FAMILY_FIELDS,fmList)+'</div>'+
    '<div class="toc-form-sec"><div class="toc-sec-title">🛡 保障状况（已有保单）</div>'+detailTable(TOC_POLICY_DETAIL_FIELDS,polList)+'</div>'+
    (r.notes?'<div class="toc-form-sec"><div class="toc-sec-title">💬 备注</div><div class="toc-detail-notes">'+tocEsc(r.notes)+'</div></div>':'');
  document.getElementById('toc-detail-modal').classList.remove('hidden');
  if(typeof insWsEnsureForm==='function'){try{insWsEnsureForm()}catch(e){console.warn('[insWsEnsureForm]',e)}}
}
function tocCloseDetail(){
  var m=document.getElementById('toc-detail-modal');if(m)m.classList.add('hidden');
  tocDetailId=null;
}
function tocEditFromDetail(){
  var id=tocDetailId;tocCloseDetail();if(id)tocOpenForm(id);
}
