// ==========================================================================
// grsds · 26-insurance-workspace.js — 保险业务工作区（国内险 / 港险）
//   每个工作区：① 产品库（录入保险产品）② 工作拓展计划（目标/渠道/任务/节奏）
//              ③ 成交关联（客户保单关联产品后自动汇总）
//   数据存 insurance_workspaces（每公司每业务线一行 JSONB），表未创建时本机暂存。
//   客户保单 toc_customers.policies[].product_id 引用 products[].id。
// ==========================================================================

var INS_WS_LOCAL_KEY = 'grsds_ins_ws_';
var insWsCurrent = 'domestic';
var insWsModalSaveFn = null;
var insWsModalCtx = null;

var INS_WS_LINES = {
  domestic: {
    key: 'domestic', icon: '🇨🇳', name: '国内险工作区', short: '国内险',
    desc: '内地保险公司产品 · 健康告知 / 双录 / 回访等境内投保流程',
    currency: 'CNY', currencies: ['CNY 人民币', 'USD 美元', '其他'],
    insurers: ['中国人寿', '平安人寿', '太保寿险', '新华保险', '泰康人寿', '太平人寿', '人保寿险',
      '友邦人寿', '中信保诚', '招商信诺', '中意人寿', '工银安盛', '阳光人寿', '华夏人寿', '其他'],
    categories: ['重疾险', '医疗险', '意外险', '寿险', '定额终身寿', '增额终身寿', '年金险', '教育金', '万能账户', '团险', '其他'],
    channelTypes: ['缘故名单', '转介绍', '老客户加保', '社群经营', '内容获客', '异业合作', '企业团险', '其他'],
    taskTypes: [
      { key: 'visit', label: '客户拜访', icon: '🤝' },
      { key: 'plan', label: '方案设计', icon: '📝' },
      { key: 'underwriting', label: '核保预检', icon: '🩺' },
      { key: 'close', label: '促成签单', icon: '🎯' },
      { key: 'referral', label: '转介绍', icon: '🔗' },
      { key: 'study', label: '产品学习', icon: '📚' },
      { key: 'review', label: '复盘规划', icon: '🧭' },
      { key: 'other', label: '其他', icon: '📌' }
    ],
    rhythmHints: ['健康告知预审与核保前置', '产品对比表与计划书准备', '双录、回访与保单送达']
  },
  hk: {
    key: 'hk', icon: '🇭🇰', name: '港险工作区', short: '港险',
    desc: '香港保险公司产品 · 赴港签单 / 内地见证 / 续缴与汇率管理',
    currency: 'USD', currencies: ['USD 美元', 'HKD 港币', 'CNY 人民币', '其他'],
    insurers: ['友邦 AIA', '保诚 Prudential', '宏利 Manulife', '安盛 AXA', '永明 Sun Life',
      '富卫 FWD', '万通 YF Life', '中国太平香港', '中国人寿海外', '忠意 Generali', '其他'],
    categories: ['储蓄分红险', '重疾险', '医疗险', '寿险', '年金险', '万能寿险', '投连险', '意外险', '其他'],
    channelTypes: ['高净值客户', '转介绍', '赴港签单团', '内地见证服务', '跨境客户经营', '理财顾问合作', '内容获客', '其他'],
    taskTypes: [
      { key: 'visit', label: '客户拜访', icon: '🤝' },
      { key: 'plan', label: '方案设计', icon: '📝' },
      { key: 'trip', label: '赴港安排', icon: '✈️' },
      { key: 'close', label: '促成签单', icon: '🎯' },
      { key: 'service', label: '续缴/见证服务', icon: '🏦' },
      { key: 'referral', label: '转介绍', icon: '🔗' },
      { key: 'study', label: '产品学习', icon: '📚' },
      { key: 'review', label: '复盘规划', icon: '🧭' },
      { key: 'other', label: '其他', icon: '📌' }
    ],
    rhythmHints: ['港澳通行证/签注与赴港排期', '内地见证开户与缴费方式确认', '保单验真、续缴提醒与汇率跟踪']
  }
};

var INS_WS_RHYTHM = {
  domestic: [
    { key: 'start', day: 1, type: 'review', icon: '🚀', name: '月度启动',
      actions: ['复盘上月成交产品结构与保费', '拆解本月保费、件数与新增客户目标', '盘点 A/B 级客户，排定本月面谈'] },
    { key: 'warm', day: 6, type: 'visit', icon: '🌱', name: '拓客蓄客',
      actions: ['完成第一批缘故/转介绍拜访', '为重点客户做家庭保障检视', '补全客户档案中的家庭与保障状况'] },
    { key: 'plan', day: 13, type: 'plan', icon: '📝', name: '方案核保',
      actions: ['输出产品对比表与保障方案', '健康告知预审、核保前置', '处理异议并安排二次面谈'] },
    { key: 'close', day: 21, type: 'close', icon: '⚡', name: '促成回访',
      actions: ['集中促成与双录、保单送达', '请已成交客户转介绍', '复盘未成交原因，更新跟进任务'] }
  ],
  hk: [
    { key: 'start', day: 1, type: 'review', icon: '🚀', name: '月度启动',
      actions: ['复盘上月赴港签单与产品结构', '拆解本月保费、件数与高净值客户目标', '确认本月赴港排期与通行证/签注'] },
    { key: 'warm', day: 6, type: 'visit', icon: '🌱', name: '需求沟通',
      actions: ['高净值客户需求分析与分红演示讲解', '确认币种、缴费方式与汇率预期', '内地见证 / 赴港资料预收集'] },
    { key: 'trip', day: 13, type: 'trip', icon: '✈️', name: '赴港签单',
      actions: ['安排赴港行程、预约签单与体检', '完成投保文件与健康告知', '签单后保单验真与资料归档'] },
    { key: 'close', day: 21, type: 'service', icon: '⚡', name: '续缴服务',
      actions: ['确认缴费账户与续缴提醒', '已成交客户加保 / 家庭保单规划', '请已成交客户转介绍并复盘未成交原因'] }
  ]
};

var INS_WS_GOALS = [
  { key: 'annualPremium', label: '年度保费目标', unit: '元', money: true },
  { key: 'annualCases', label: '年度签单件数', unit: '件' },
  { key: 'newCustomers', label: '年度新增客户', unit: '人' },
  { key: 'annualTasks', label: '年度拓展任务', unit: '项' }
];

var INS_PRODUCT_FIELDS = [
  { key: 'name', label: '产品名称 *', ph: '如 XX 重疾险（必填）' },
  { key: 'insurer', label: '保险公司', ph: '选择或输入保险公司', list: 'ins-ws-insurer-list' },
  { key: 'category', label: '险种', type: 'select', dict: 'categories' },
  { key: 'currency', label: '币种', type: 'select', dict: 'currencies' },
  { key: 'premiumHint', label: '参考保费', ph: '如 5000元/年、1万美元/年' },
  { key: 'coverageHint', label: '参考保额', ph: '如 50万、10万美元' },
  { key: 'payPeriod', label: '缴费期间', ph: '如 20年 / 5年 / 趸交' },
  { key: 'coverPeriod', label: '保险期间', ph: '如 终身 / 至100岁' },
  { key: 'commission', label: '佣金率 / 首年佣金', ph: '如 30% / 首年 8000' },
  { key: 'status', label: '状态', type: 'select', options: ['在售', '主推', '停售'] },
  { key: 'tags', label: '标签', ph: '如 主推 / 高净值 / 少儿' },
  { key: 'notes', label: '产品亮点 / 备注', type: 'textarea' }
];
var insWsPlanDraft = []; // 产品弹窗中编辑的「常用缴费方案」草稿

// 方案展示文案：方案名，没有则用「缴费期间 · 保费」拼一个
function insWsPlanText(pl) {
  if (!pl) return '';
  return insWsStr(pl.label) || [insWsStr(pl.payPeriod), insWsStr(pl.premium)].filter(Boolean).join(' · ') || insWsStr(pl.premium) || '方案';
}
function insWsPlanDetail(pl) {
  if (!pl) return '';
  return [['保费', pl.premium], ['保额', pl.coverage], ['缴费期', pl.payPeriod], ['保险期', pl.coverPeriod]]
    .filter(function (x) { return insWsStr(x[1]); })
    .map(function (x) { return x[0] + ' ' + insWsStr(x[1]); }).join(' · ');
}

// ── 基础工具 ────────────────────────────────────────────────────────────
function insWsFreshState() {
  return { data: null, cloud: false, loaded: false, company: null, sub: 'products',
    taskView: 'pending', saving: false, queued: false, saveTimer: null };
}
var insWsStates = { domestic: insWsFreshState(), hk: insWsFreshState() };
function insWsState(line) { return insWsStates[line] || insWsFreshState() }
function insWsDict(line) { return INS_WS_LINES[line] || INS_WS_LINES.domestic }
function insEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function insWsPad2(n) { return n < 10 ? '0' + n : '' + n }
function insWsFmtDate(d) { return d.getFullYear() + '-' + insWsPad2(d.getMonth() + 1) + '-' + insWsPad2(d.getDate()) }
function insWsToday() { return insWsFmtDate(new Date()) }
function insWsNum(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0 }
function insWsMoney(n) {
  n = Number(n) || 0;
  if (n >= 10000) { var w = n / 10000; return (Math.abs(w - Math.round(w)) < 0.005 ? Math.round(w) : w.toFixed(1)) + '万' }
  return String(Math.round(n));
}
function insWsParseAmount(s) {
  var m = String(s == null ? '' : s).match(/(\d+(?:\.\d+)?)/);
  if (!m) return 0;
  var n = parseFloat(m[1]);
  if (/万|w|W/.test(String(s))) n *= 10000;
  return isFinite(n) ? n : 0;
}
function insWsNewId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }
function insWsPct(a, b) { return b > 0 ? Math.min(100, Math.round(a / b * 100)) : 0 }
function insWsMissingTable(err) {
  return /42P01|does not exist|Could not find the table|schema cache/i.test(String((err && err.message) || err || ''));
}
function insWsTaskTypes(line) { return insWsDict(line).taskTypes }
function insWsTaskType(line, key) {
  var t = insWsTaskTypes(line).filter(function (x) { return x.key === key })[0];
  return t || { key: 'other', label: '其他', icon: '📌' };
}
function insWsLocalKey(line) { return INS_WS_LOCAL_KEY + line + '_' + (currentCompanyId || '0') }

// ── 数据模型 ────────────────────────────────────────────────────────────
function insWsDefault() {
  return {
    v: 1,
    products: [],
    goals: { annualPremium: 300000, annualCases: 24, newCustomers: 50, annualTasks: 120 },
    channels: [], tasks: [], dismissedRhythm: []
  };
}
function insWsStr(v) { return v == null ? '' : String(v) }
function insWsNormalize(raw) {
  var def = insWsDefault();
  if (!raw || typeof raw !== 'object') return def;
  if (raw.goals && typeof raw.goals === 'object') {
    INS_WS_GOALS.forEach(function (f) {
      if (raw.goals[f.key] != null && raw.goals[f.key] !== '') def.goals[f.key] = insWsNum(raw.goals[f.key]);
    });
  }
  if (Array.isArray(raw.products)) {
    var seen = {};
    def.products = raw.products.filter(function (p) { return p && typeof p === 'object' }).map(function (p, i) {
      var id = insWsStr(p.id) || ('p' + Date.now().toString(36) + i);
      if (seen[id]) id = id + '_' + i;
      seen[id] = 1;
      var seenPlan = {}, plans = [];
      if (Array.isArray(p.plans)) {
        p.plans.forEach(function (pl, j) {
          if (!pl || typeof pl !== 'object') return;
          var pid = insWsStr(pl.id) || ('pl' + i + '_' + j);
          if (seenPlan[pid]) pid = pid + '_' + j;
          seenPlan[pid] = 1;
          var o = {
            id: pid, label: insWsStr(pl.label), premium: insWsStr(pl.premium), coverage: insWsStr(pl.coverage),
            payPeriod: insWsStr(pl.payPeriod), coverPeriod: insWsStr(pl.coverPeriod)
          };
          if (o.label || o.premium || o.coverage || o.payPeriod || o.coverPeriod) plans.push(o);
        });
      }
      return {
        id: id, name: insWsStr(p.name), insurer: insWsStr(p.insurer), category: insWsStr(p.category),
        currency: insWsStr(p.currency), premiumHint: insWsStr(p.premiumHint), coverageHint: insWsStr(p.coverageHint),
        payPeriod: insWsStr(p.payPeriod), coverPeriod: insWsStr(p.coverPeriod), commission: insWsStr(p.commission),
        status: ['在售', '主推', '停售'].indexOf(p.status) >= 0 ? p.status : '在售',
        tags: insWsStr(p.tags), notes: insWsStr(p.notes), plans: plans,
        createdAt: p.createdAt || new Date().toISOString(), updatedAt: p.updatedAt || p.createdAt || new Date().toISOString()
      };
    });
  }
  if (Array.isArray(raw.channels)) {
    def.channels = raw.channels.filter(function (c) { return c && typeof c === 'object' }).map(function (c, i) {
      return {
        id: insWsStr(c.id) || ('c' + Date.now().toString(36) + i),
        name: insWsStr(c.name), type: insWsStr(c.type), target: insWsNum(c.target),
        note: insWsStr(c.note), createdAt: c.createdAt || new Date().toISOString()
      };
    });
  }
  var validTypes = {};
  ['domestic', 'hk'].forEach(function (l) { insWsTaskTypes(l).forEach(function (t) { validTypes[t.key] = 1 }) });
  if (Array.isArray(raw.tasks)) {
    def.tasks = raw.tasks.filter(function (t) { return t && typeof t === 'object' }).map(function (t, i) {
      return {
        id: insWsStr(t.id) || ('t' + Date.now().toString(36) + i),
        title: insWsStr(t.title), type: validTypes[t.type] ? t.type : 'other',
        date: /^\d{4}-\d{2}-\d{2}$/.test(insWsStr(t.date)) ? t.date : insWsToday(),
        channelId: insWsStr(t.channelId), note: insWsStr(t.note),
        done: !!t.done, doneAt: t.doneAt || null, autoKey: insWsStr(t.autoKey), auto: !!t.autoKey,
        createdAt: t.createdAt || new Date().toISOString()
      };
    });
  }
  if (Array.isArray(raw.dismissedRhythm)) {
    def.dismissedRhythm = raw.dismissedRhythm.filter(function (x) { return typeof x === 'string' }).slice(-200);
  }
  return def;
}
function insWsLocalGet(line) {
  try { return JSON.parse(localStorage.getItem(insWsLocalKey(line)) || 'null') } catch (e) { return null }
}
function insWsLocalSet(line, d) {
  try { localStorage.setItem(insWsLocalKey(line), JSON.stringify(d)) } catch (e) { }
}

// ── 云端 / 本机暂存 ──────────────────────────────────────────────────────
function insWsEnter(line) {
  if (line !== 'hk') line = 'domestic';
  insWsCurrent = line;
  var st = insWsState(line);
  if (!st.loaded || st.company !== currentCompanyId) insWsLoad(line);
  else insWsRender(line);
}
async function insWsLoad(line, force) {
  var st = insWsState(line);
  if (!currentCompanyId) {
    st.data = insWsNormalize(insWsLocalGet(line)); st.cloud = false; st.loaded = true; st.company = null;
    insWsRender(line); insWsRefreshPolicyDraft(); return;
  }
  if (st.loaded && st.company === currentCompanyId && !force) { insWsRender(line); return }
  st.company = currentCompanyId; st.loaded = false;
  var raw = null, cloud = false, done = false;
  try {
    var r = await sb.from('insurance_workspaces').select('data')
      .eq('company_id', currentCompanyId).eq('line', line).limit(1);
    if (r.error) {
      if (insWsMissingTable(r.error)) { raw = insWsLocalGet(line); done = true }
    } else if (r.data && r.data.length) { cloud = true; raw = r.data[0].data; done = true }
  } catch (e) {
    if (insWsMissingTable(e)) { raw = insWsLocalGet(line); done = true }
  }
  if (!done) {
    var a = null;
    try {
      a = await callAdmin('select', 'insurance_workspaces', {
        query: 'data',
        filters: [{ col: 'company_id', op: 'eq', val: currentCompanyId }, { col: 'line', op: 'eq', val: line }]
      });
    } catch (e) { }
    if (a && !a.error) {
      cloud = true; raw = (a.data && a.data[0]) ? a.data[0].data : (insWsLocalGet(line) || null);
    } else {
      cloud = false; raw = insWsLocalGet(line);
      if (a) console.warn('[insWsLoad] fallback local:', a.error && a.error.message);
    }
  }
  st.cloud = cloud;
  st.data = insWsNormalize(raw);
  st.loaded = true;
  insWsRender(line);
  insWsRefreshPolicyDraft();
}
function insWsPersist(line, immediate) {
  var st = insWsState(line);
  if (!st.loaded || !st.data) return;
  insWsLocalSet(line, st.data);
  if (!st.cloud) return;
  if (st.saveTimer) { clearTimeout(st.saveTimer); st.saveTimer = null }
  if (immediate) insWsDoSave(line);
  else st.saveTimer = setTimeout(function () { st.saveTimer = null; insWsDoSave(line) }, 600);
}
async function insWsWriteCloud(line) {
  var st = insWsState(line);
  var payload = { company_id: currentCompanyId, line: line, data: st.data, updated_at: new Date().toISOString() };
  if (currentUser && currentUser.id) payload.updated_by = currentUser.id;
  var ok = false, msg = '';
  try {
    var r = await sb.from('insurance_workspaces').upsert(payload, { onConflict: 'company_id,line' });
    if (!r.error) ok = true; else msg = String(r.error.message || '');
  } catch (e) { msg = String(e.message || e) }
  if (!ok) {
    try {
      var a = await callAdmin('upsert', 'insurance_workspaces', { payload: payload });
      if (a && !a.error) ok = true; else msg = (a && a.error && a.error.message) || msg;
    } catch (e2) { msg = msg || String(e2.message || e2) }
  }
  return { ok: ok, msg: msg };
}
async function insWsDoSave(line) {
  var st = insWsState(line);
  if (st.saving) { st.queued = true; return }
  st.saving = true;
  var res = await insWsWriteCloud(line);
  st.saving = false;
  if (!res.ok) { showToast('工作区保存失败：' + res.msg, 'error'); console.warn('[insWsDoSave]', res.msg) }
  if (st.queued) { st.queued = false; insWsDoSave(line) }
}
async function insWsSyncCloud(line) {
  var st = insWsState(line);
  if (!st.data) return;
  var res = await insWsWriteCloud(line);
  if (res.ok) {
    st.cloud = true; showToast('工作区已同步到云端'); insWsLoad(line, true);
  } else showToast('同步失败：' + res.msg, 'error');
}
function insWsWarnHtml(line) {
  var st = insWsState(line);
  if (st.cloud) return '';
  return '<div class="toc-db-warn ins-ws-warn"><div><b>⚠️ 工作区云端表尚未创建</b>：产品与拓展计划暂存在本机浏览器（换设备不同步）。' +
    '请在 Supabase SQL Editor 执行 <code>sql/insurance_workspaces.sql</code>，然后点右侧按钮同步到云端。</div>' +
    '<button type="button" class="btn btn-primary" onclick="insWsSyncCloud(\'' + line + '\')">☁ 同步到云端</button></div>';
}
// 客户档案变更后刷新已打开的工作区面板
function insWsOnCustomersChanged() {
  ['domestic', 'hk'].forEach(function (line) {
    var p = document.getElementById('toc-panel-' + line);
    if (p && !p.classList.contains('hidden') && insWsState(line).loaded) insWsRender(line);
  });
}

// ── 产品查询与保单关联 ──────────────────────────────────────────────────
function insWsProducts(line) { var st = insWsState(line); return (st.data && st.data.products) || [] }
function insWsProductById(id) {
  if (!id) return null;
  var out = null;
  ['domestic', 'hk'].forEach(function (line) {
    if (out) return;
    insWsProducts(line).forEach(function (p) { if (p.id === id) out = Object.assign({ line: line }, p) });
  });
  return out;
}
function insWsProductName(id) {
  var p = insWsProductById(id);
  return p ? p.name : (id ? '（已删除产品）' : '');
}
// 客户表单保单明细里的「关联产品」下拉选项（两个工作区分组）
function insWsProductOptionsHtml(cur) {
  var h = '<option value="">不关联 / 手动填写</option>';
  ['domestic', 'hk'].forEach(function (line) {
    var list = insWsProducts(line);
    if (!list.length) return;
    h += '<optgroup label="' + insWsDict(line).icon + ' ' + insWsDict(line).short + '">' +
      list.map(function (p) {
        var txt = p.name + (p.insurer ? ' · ' + p.insurer : '') + (p.status === '停售' ? '（停售）' : '');
        return '<option value="' + insEsc(p.id) + '"' + (cur === p.id ? ' selected' : '') + '>' + insEsc(txt) + '</option>';
      }).join('') + '</optgroup>';
  });
  return h;
}
function insWsPlanById(p, planId) {
  if (!p || !Array.isArray(p.plans)) return null;
  return p.plans.filter(function (x) { return x.id === planId })[0] || null;
}
// 把某个常用方案的保费/保额/缴费期间/保险期间套到客户保单行（写入客户自己的保单，不改产品库）
function insWsApplyPlanFields(row, p, pl) {
  row.plan_id = pl ? pl.id : '';
  row.plan_name = pl ? insWsPlanText(pl) : '';
  if (!pl) return;
  row.premium = pl.premium || (p && p.premiumHint) || '';
  row.coverage = pl.coverage || (p && p.coverageHint) || '';
  row.pay_period = pl.payPeriod || (p && p.payPeriod) || '';
  row.cover_period = pl.coverPeriod || (p && p.coverPeriod) || '';
}
// 保单行内「常用方案」下拉选项；产品没有方案时返回空串（不显示下拉）
function insWsPlanOptionsHtml(productId, cur, curLabel) {
  var p = insWsProductById(productId);
  var list = (p && Array.isArray(p.plans)) ? p.plans : [];
  if (!list.length) return '';
  var h = '<option value="">自定义金额 / 期限</option>';
  if (cur && !list.some(function (pl) { return pl.id === cur })) {
    h += '<option value="' + insEsc(cur) + '" selected>' + insEsc(curLabel || '原方案（产品库已调整）') + '</option>';
  }
  list.forEach(function (pl) {
    var txt = insWsPlanText(pl), detail = insWsPlanDetail(pl);
    h += '<option value="' + insEsc(pl.id) + '"' + (cur === pl.id ? ' selected' : '') + '>' +
      insEsc(txt + (detail ? '（' + detail + '）' : '')) + '</option>';
  });
  return h;
}
// 由 23-toc-crm.js 的保单明细下拉 onchange 调用
function tocPolicyPickProduct(idx, id) {
  var list = (typeof tocPolicyDraft !== 'undefined') ? tocPolicyDraft : null;
  if (!list || !list[idx]) return;
  var row = list[idx], p = id ? insWsProductById(id) : null;
  row.product_id = id || '';
  row.line = p ? p.line : '';
  row.insurer = p ? (p.insurer || '') : '';
  row.plan_id = ''; row.plan_name = '';
  if (p) {
    row.ins_name = p.name || row.ins_name || '';
    row.premium = p.premiumHint || '';
    row.coverage = p.coverageHint || '';
    row.pay_period = p.payPeriod || '';
    row.cover_period = p.coverPeriod || '';
    if (p.currency) row.currency = String(p.currency).split(' ')[0];
    row.linked_at = row.linked_at || insWsToday();
    // 只设了一个常用方案时直接套用，省一步选择
    if (Array.isArray(p.plans) && p.plans.length === 1) insWsApplyPlanFields(row, p, p.plans[0]);
  }
  if (typeof tocRenderDraft === 'function') tocRenderDraft('policy');
}
// 保单行内选择「常用方案」：套用该方案的金额与期限，之后仍可手改
function tocPolicyPickPlan(idx, planId) {
  var list = (typeof tocPolicyDraft !== 'undefined') ? tocPolicyDraft : null;
  if (!list || !list[idx]) return;
  var row = list[idx], p = insWsProductById(row.product_id);
  insWsApplyPlanFields(row, p, planId ? insWsPlanById(p, planId) : null);
  if (typeof tocRenderDraft === 'function') tocRenderDraft('policy');
}
// 打开客户表单时预加载两个工作区产品；加载完成后重绘保单明细
function insWsEnsureForm() {
  ['domestic', 'hk'].forEach(function (line) {
    var st = insWsState(line);
    if (!st.loaded || st.company !== currentCompanyId) insWsLoad(line);
  });
  insWsRefreshPolicyDraft();
}
function insWsRefreshPolicyDraft() {
  var m = document.getElementById('toc-form-modal');
  var body = document.getElementById('toc-policy-body');
  if (m && body && !m.classList.contains('hidden') && typeof tocRenderDraft === 'function') tocRenderDraft('policy');
  // 详情弹窗里的「关联产品」列也需要产品名
  var dm = document.getElementById('toc-detail-modal');
  if (dm && !dm.classList.contains('hidden') && typeof tocDetailId !== 'undefined' && tocDetailId &&
    typeof tocOpenDetail === 'function') tocOpenDetail(tocDetailId);
}

// ── 成交聚合 ────────────────────────────────────────────────────────────
function insWsDeals(line) {
  var out = [], prodMap = {};
  insWsProducts(line).forEach(function (p) { prodMap[p.id] = Object.assign({ line: line }, p) });
  var rows = (typeof tocRows !== 'undefined') ? (tocRows || []) : [];
  var asArr = function (x) { return (typeof tocAsArray === 'function') ? tocAsArray(x) : (Array.isArray(x) ? x : []) };
  rows.forEach(function (r) {
    asArr(r.policies).forEach(function (po, pi) {
      if (!po || typeof po !== 'object') return;
      var p = prodMap[String(po.product_id || '')];
      var pl = po.line || (p ? p.line : '');
      if (pl !== line) return;
      out.push({
        customer: r, policy: po, policyIndex: pi, product: p || null,
        premium: insWsParseAmount(po.premium), coverage: insWsParseAmount(po.coverage)
      });
    });
  });
  return out;
}
function insWsDealStats(line) {
  var deals = insWsDeals(line), cust = {}, premium = 0, byProd = {};
  deals.forEach(function (d) {
    cust[d.customer && d.customer.id] = 1;
    premium += d.premium;
    var k = d.product ? d.product.id : '__none__';
    if (!byProd[k]) byProd[k] = { product: d.product, count: 0, premium: 0, customers: {} };
    byProd[k].count++; byProd[k].premium += d.premium;
    byProd[k].customers[d.customer && d.customer.id] = 1;
  });
  var ranking = Object.keys(byProd).map(function (k) {
    var o = byProd[k]; return { product: o.product, count: o.count, premium: o.premium, customers: Object.keys(o.customers).length };
  }).sort(function (a, b) { return b.count - a.count || b.premium - a.premium });
  return { deals: deals, count: deals.length, customers: Object.keys(cust).length, premium: premium, ranking: ranking };
}
function insWsUnlinkedCount() {
  var n = 0, rows = (typeof tocRows !== 'undefined') ? (tocRows || []) : [];
  var asArr = function (x) { return (typeof tocAsArray === 'function') ? tocAsArray(x) : (Array.isArray(x) ? x : []) };
  rows.forEach(function (r) {
    asArr(r.policies).forEach(function (po) { if (po && typeof po === 'object' && !po.product_id) n++ });
  });
  return n;
}
function insWsYearStats(line) {
  var st = insWsState(line), y = String(new Date().getFullYear());
  var newCust = 0, rows = (typeof tocRows !== 'undefined') ? (tocRows || []) : [];
  rows.forEach(function (r) { if (String(r.created_at || r.createdAt || '').slice(0, 4) === y) newCust++ });
  var tasks = (st.data && st.data.tasks) || [];
  var doneTasks = tasks.filter(function (t) { return t.done && String(t.doneAt || t.date || '').slice(0, 4) === y }).length;
  var s = insWsDealStats(line);
  var g = (st.data && st.data.goals) || {};
  return {
    premium: insWsNum(g.annualPremium), premiumDone: s.premium,
    cases: insWsNum(g.annualCases), casesDone: s.count,
    newCust: insWsNum(g.newCustomers), newCustDone: newCust,
    tasks: insWsNum(g.annualTasks), tasksDone: doneTasks
  };
}

// ── 页面渲染 ────────────────────────────────────────────────────────────
function insWsRender(line) {
  var el = document.getElementById('toc-panel-' + line); if (!el) return;
  var st = insWsState(line); if (!st.data) return;
  var body = st.sub === 'plan' ? insWsPlanHtml(line) : st.sub === 'deals' ? insWsDealsHtml(line) : insWsProductsHtml(line);
  el.innerHTML = '<div class="ins-ws-wrap">' + insWsWarnHtml(line) + insWsHeadHtml(line) + insWsSubTabsHtml(line) + body + '</div>';
}
function insWsHeadHtml(line) {
  var d = insWsDict(line), st = insWsState(line), s = insWsDealStats(line);
  var products = insWsProducts(line);
  var onSale = products.filter(function (p) { return p.status !== '停售' }).length;
  var main = products.filter(function (p) { return p.status === '主推' }).length;
  var kpis = [
    { label: '在售产品', val: onSale, sub: '共 ' + products.length + ' 个' },
    { label: '主推产品', val: main, sub: '重点经营' },
    { label: '关联成交', val: s.count, sub: s.customers + ' 位客户' },
    { label: '累计保费', val: insWsMoney(s.premium), sub: '按录入金额' },
    { label: '拓展任务', val: (st.data.tasks || []).filter(function (t) { return !t.done }).length, sub: '待办中' }
  ];
  return '<div class="ins-ws-head"><div class="ins-ws-title"><span class="ins-ws-icon">' + d.icon + '</span>' +
    '<div><h2>' + insEsc(d.name) + '</h2><p>' + insEsc(d.desc) + '</p></div></div>' +
    '<button type="button" class="btn btn-primary" onclick="insWsOpenProduct(\'' + line + '\')">＋ 录入产品</button></div>' +
    '<div class="ins-ws-kpis">' + kpis.map(function (k) {
      return '<div class="ins-ws-kpi"><span>' + insEsc(k.label) + '</span><b>' + insEsc(k.val) + '</b><small>' + insEsc(k.sub) + '</small></div>';
    }).join('') + '</div>';
}
function insWsSubTabsHtml(line) {
  var st = insWsState(line);
  var tabs = [{ key: 'products', label: '📦 产品库' }, { key: 'plan', label: '🎯 工作拓展计划' }, { key: 'deals', label: '🤝 成交关联' }];
  return '<div class="ins-ws-subtabs">' + tabs.map(function (t) {
    return '<button type="button" class="ins-ws-subtab' + (st.sub === t.key ? ' active' : '') +
      '" onclick="insWsSetSub(\'' + line + '\',\'' + t.key + '\')">' + t.label + '</button>';
  }).join('') + '</div>';
}
function insWsSetSub(line, sub) {
  var st = insWsState(line); st.sub = sub; insWsRender(line);
}
function insWsBarHtml(done, total, label) {
  var pct = insWsPct(done, total);
  return '<div class="ins-ws-bar"><div class="ins-ws-bar-top"><span>' + insEsc(label) + '</span>' +
    '<b>' + insEsc(insWsMoney(done)) + ' / ' + insEsc(insWsMoney(total)) + '</b></div>' +
    '<div class="ins-ws-bar-track"><div class="ins-ws-bar-fill" style="width:' + pct + '%"></div></div>' +
    '<small>达成 ' + pct + '%</small></div>';
}

// ── ① 产品库 ────────────────────────────────────────────────────────────
function insWsProductsHtml(line) {
  var d = insWsDict(line), st = insWsState(line), list = insWsProducts(line);
  var s = insWsDealStats(line), cntByProd = {};
  s.ranking.forEach(function (x) { if (x.product) cntByProd[x.product.id] = x.count });
  if (!list.length) {
    return '<div class="ins-ws-card ins-ws-empty"><div class="ins-ws-empty-icon">📦</div>' +
      '<b>还没有录入' + insEsc(d.short) + '产品</b><p>每个产品只需录入一次（同一产品不同客户的保费 / 期限可在客户保单里单独改，也可预设多个常用缴费方案）。' +
      '客户买了保险后，在客户档案「保障状况」里关联产品即可自动汇总到成交关联。</p>' +
      '<button type="button" class="btn btn-primary" onclick="insWsOpenProduct(\'' + line + '\')">＋ 录入第一个产品</button></div>';
  }
  var rows = list.map(function (p) {
    var cls = p.status === '主推' ? 'is-main' : p.status === '停售' ? 'is-off' : '';
    var plans = Array.isArray(p.plans) ? p.plans : [];
    var plansCell = plans.length ? '<div class="ins-ws-plan-chips">' + plans.map(function (pl) {
      var detail = insWsPlanDetail(pl);
      return '<span class="ins-ws-plan-chip" title="' + insEsc(detail) + '">' + insEsc(insWsPlanText(pl)) + '</span>';
    }).join('') + '</div>' : '<span class="ins-ws-dash">—</span>';
    return '<tr class="' + cls + '">' +
      '<td><b>' + insEsc(p.name) + '</b>' + (p.tags ? '<small class="ins-ws-tag">' + insEsc(p.tags) + '</small>' : '') + '</td>' +
      '<td>' + (insEsc(p.insurer) || '—') + '</td>' +
      '<td><span class="ins-ws-chip">' + (insEsc(p.category) || '未分类') + '</span></td>' +
      '<td>' + (insEsc(String(p.currency || '').split(' ')[0]) || '—') + '</td>' +
      '<td>' + (insEsc(p.premiumHint) || '—') + '<small>' + (insEsc(p.coverageHint) || '') + '</small></td>' +
      '<td>' + (insEsc(p.payPeriod) || '—') + '<small>' + (insEsc(p.coverPeriod) || '') + '</small></td>' +
      '<td>' + plansCell + '</td>' +
      '<td><span class="ins-ws-status ' + cls + '">' + insEsc(p.status) + '</span></td>' +
      '<td>' + (cntByProd[p.id] || 0) + ' 件</td>' +
      '<td class="ins-ws-op"><button type="button" title="编辑" onclick="insWsOpenProduct(\'' + line + '\',\'' + insEsc(p.id) + '\')">✏️</button>' +
      '<button type="button" title="删除" onclick="insWsDeleteProduct(\'' + line + '\',\'' + insEsc(p.id) + '\')">✕</button></td></tr>';
  }).join('');
  return '<div class="ins-ws-card"><div class="ins-ws-card-head"><h3>📦 产品库（' + list.length + '）</h3>' +
    '<span class="ins-ws-hint">同一产品只建一次 · 可设多个常用方案；客户档案关联产品后选用方案或直接改金额 / 期限，互不影响</span></div>' +
    '<div class="ins-ws-table-wrap"><table class="ins-ws-table"><thead><tr>' +
    ['产品名称', '保险公司', '险种', '币种', '参考保费 / 保额', '缴费 / 保险期间', '常用方案', '状态', '关联件数', ''].map(function (x) { return '<th>' + x + '</th>' }).join('') +
    '</tr></thead><tbody>' + rows + '</tbody></table></div></div>';
}

// ── ② 工作拓展计划 ──────────────────────────────────────────────────────
function insWsPlanHtml(line) {
  return '<div class="ins-ws-grid2">' +
    insWsGoalsHtml(line) + insWsRhythmHtml(line) +
    '</div>' + insWsChannelsHtml(line) + insWsTasksHtml(line) +
    '<div class="ins-ws-foot">拓展计划数据按工作区独立保存；成交达成数据来自客户档案中关联了本工作区产品的保单，未做汇率折算。</div>';
}
function insWsGoalsHtml(line) {
  var st = insWsState(line), y = insWsYearStats(line);
  var items = [
    { label: '年度保费目标', done: y.premiumDone, total: y.premium },
    { label: '年度签单件数', done: y.casesDone, total: y.cases },
    { label: '年度新增客户', done: y.newCustDone, total: y.newCust },
    { label: '年度拓展任务', done: y.tasksDone, total: y.tasks }
  ];
  return '<div class="ins-ws-card"><div class="ins-ws-card-head"><h3>🎯 拓展目标与达成</h3>' +
    '<button type="button" class="ins-ws-mini" onclick="insWsOpenGoals(\'' + line + '\')">✏️ 设置目标</button></div>' +
    items.map(function (i) { return insWsBarHtml(i.done, i.total, i.label) }).join('') +
    '<div class="ins-ws-hint">保费与件数按已关联保单累计；新增客户按建档年份；任务按完成日期统计。</div></div>';
}
function insWsRhythmHtml(line) {
  var d = insWsDict(line), st = insWsState(line), ym = insWsToday().slice(0, 7);
  var today = new Date().getDate();
  var cards = (INS_WS_RHYTHM[line] || []).map(function (x, i) {
    var from = [1, 6, 13, 21][i], to = [5, 12, 20, 31][i];
    var cur = today >= from && today <= to;
    var key = 'rhythm-' + ym + '-' + x.key;
    var added = (st.data.tasks || []).some(function (t) { return t.autoKey === key }) ||
      (st.data.dismissedRhythm || []).indexOf(key) >= 0;
    return '<div class="ins-ws-rhy' + (cur ? ' is-current' : '') + '">' +
      '<div class="ins-ws-rhy-head"><span>' + x.icon + ' ' + insEsc(x.name) + '</span><small>' + from + '-' + to + '日</small></div>' +
      '<ul>' + x.actions.map(function (a) { return '<li>' + insEsc(a) + '</li>' }).join('') + '</ul>' +
      (added ? '<span class="ins-ws-rhy-done">✓ 本月已生成</span>' : '') + '</div>';
  }).join('');
  return '<div class="ins-ws-card"><div class="ins-ws-card-head"><h3>🧭 月度拓展节奏</h3>' +
    '<button type="button" class="ins-ws-mini" onclick="insWsAddRhythm(\'' + line + '\')">＋ 生成当月任务</button></div>' +
    '<div class="ins-ws-hint">' + d.rhythmHints.map(insEsc).join(' · ') + '</div>' +
    '<div class="ins-ws-rhy-grid">' + cards + '</div></div>';
}
function insWsChannelsHtml(line) {
  var st = insWsState(line), list = st.data.channels || [], tasks = st.data.tasks || [];
  var rows = list.length ? list.map(function (c) {
    var n = tasks.filter(function (t) { return t.channelId === c.id }).length;
    return '<div class="ins-ws-row"><div class="ins-ws-row-main"><b>' + insEsc(c.name || '未命名渠道') + '</b>' +
      '<span class="ins-ws-chip">' + insEsc(c.type || '其他') + '</span>' +
      '<small>目标 ' + (c.target || 0) + ' 人 · 关联任务 ' + n + ' 项' + (c.note ? ' · ' + insEsc(c.note) : '') + '</small></div>' +
      '<div class="ins-ws-row-op"><button type="button" onclick="insWsOpenChannel(\'' + line + '\',\'' + insEsc(c.id) + '\')">✏️</button>' +
      '<button type="button" onclick="insWsDeleteChannel(\'' + line + '\',\'' + insEsc(c.id) + '\')">✕</button></div></div>';
  }).join('') : '<div class="ins-ws-empty-sm">暂无拓展渠道，点击「＋ 新增渠道」建立获客渠道清单</div>';
  return '<div class="ins-ws-card"><div class="ins-ws-card-head"><h3>🔗 拓客渠道（' + list.length + '）</h3>' +
    '<button type="button" class="ins-ws-mini" onclick="insWsOpenChannel(\'' + line + '\')">＋ 新增渠道</button></div>' + rows + '</div>';
}
function insWsTasksHtml(line) {
  var st = insWsState(line), list = st.data.tasks || [], today = insWsToday();
  var views = [{ key: 'pending', label: '待办' }, { key: 'done', label: '已完成' }, { key: 'all', label: '全部' }];
  var shown = list.filter(function (t) {
    return st.taskView === 'all' || (st.taskView === 'done' ? t.done : !t.done);
  }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)) });
  var rows = shown.length ? shown.map(function (t) {
    var ty = insWsTaskType(line, t.type);
    var ch = (st.data.channels || []).filter(function (c) { return c.id === t.channelId })[0];
    var late = !t.done && t.date < today;
    return '<div class="ins-ws-row ins-ws-task' + (t.done ? ' is-done' : '') + '">' +
      '<button type="button" class="ins-ws-check' + (t.done ? ' checked' : '') + '" onclick="insWsToggleTask(\'' + line + '\',\'' + insEsc(t.id) + '\')">' + (t.done ? '✓' : '') + '</button>' +
      '<div class="ins-ws-row-main"><b>' + insEsc(t.title || '未命名任务') + '</b>' +
      '<span class="ins-ws-chip">' + ty.icon + ' ' + insEsc(ty.label) + '</span>' +
      (t.auto ? '<span class="ins-ws-chip is-auto">节奏</span>' : '') +
      (late ? '<span class="ins-ws-badge is-late">逾期</span>' : (t.date === today && !t.done ? '<span class="ins-ws-badge is-today">今天</span>' : '')) +
      '<small>📅 ' + insEsc(t.date) + (ch ? ' · 渠道：' + insEsc(ch.name) : '') + (t.note ? ' · ' + insEsc(t.note) : '') + '</small></div>' +
      '<div class="ins-ws-row-op"><button type="button" onclick="insWsOpenTask(\'' + line + '\',\'' + insEsc(t.id) + '\')">✏️</button>' +
      '<button type="button" onclick="insWsDeleteTask(\'' + line + '\',\'' + insEsc(t.id) + '\')">✕</button></div></div>';
  }).join('') : '<div class="ins-ws-empty-sm">暂无' + (st.taskView === 'done' ? '已完成' : '') + '任务</div>';
  return '<div class="ins-ws-card"><div class="ins-ws-card-head"><h3>📌 拓展任务（' + list.filter(function (t) { return !t.done }).length + ' 项待办）</h3>' +
    '<button type="button" class="ins-ws-mini" onclick="insWsOpenTask(\'' + line + '\')">＋ 新增任务</button></div>' +
    '<div class="ins-ws-subtabs is-inner">' + views.map(function (v) {
      return '<button type="button" class="ins-ws-subtab' + (st.taskView === v.key ? ' active' : '') +
        '" onclick="insWsSetTaskView(\'' + line + '\',\'' + v.key + '\')">' + v.label + '</button>';
    }).join('') + '</div>' + rows + '</div>';
}
function insWsSetTaskView(line, v) { insWsState(line).taskView = v; insWsRender(line) }

// ── ③ 成交关联 ──────────────────────────────────────────────────────────
function insWsDealsHtml(line) {
  var d = insWsDict(line), s = insWsDealStats(line);
  var unlinked = insWsUnlinkedCount();
  var rank = s.ranking.length ? s.ranking.map(function (x) {
    var pct = s.count ? Math.round(x.count / s.count * 100) : 0;
    return '<div class="ins-ws-rank"><div><b>' + insEsc(x.product ? x.product.name : '未指定产品') + '</b>' +
      '<small>' + insEsc(x.product ? (x.product.category || '未分类') + (x.product.insurer ? ' · ' + x.product.insurer : '') : '保单已标记业务线但未选产品') + '</small></div>' +
      '<div class="ins-ws-rank-num"><b>' + x.count + ' 件</b><small>' + x.customers + ' 位客户 · ' + insWsMoney(x.premium) + ' 保费</small></div>' +
      '<div class="ins-ws-bar-track"><div class="ins-ws-bar-fill" style="width:' + pct + '%"></div></div></div>';
  }).join('') : '<div class="ins-ws-empty-sm">暂无成交关联记录</div>';
  var details = s.deals.length ? s.deals.map(function (x) {
    var po = x.policy, cid = x.customer && x.customer.id, pi = x.policyIndex;
    return '<tr><td><a href="javascript:;" onclick="insWsOpenCustomer(\'' + insEsc(cid) + '\')">' +
      insEsc((x.customer && x.customer.name) || '未命名客户') + '</a></td>' +
      '<td>' + insEsc(x.product ? x.product.name : (po.ins_name || '未指定产品')) + '</td>' +
      '<td>' + (insEsc(po.plan_name) || '—') + '</td>' +
      '<td>' + (insEsc(po.insured) || '—') + '</td><td>' + (insEsc(po.premium) || '—') + '</td>' +
      '<td>' + (insEsc(po.coverage) || '—') + '</td><td>' + (insEsc(po.pay_period) || '—') + '</td>' +
      '<td>' + (insEsc(po.linked_at) || '—') + '</td>' +
      '<td class="ins-ws-op"><button type="button" title="修改成交" onclick="insWsOpenDeal(\'' + line + '\',\'' + insEsc(cid) + '\',' + pi + ')">✏️</button>' +
      '<button type="button" title="删除成交" onclick="insWsDeleteDeal(\'' + line + '\',\'' + insEsc(cid) + '\',' + pi + ')">✕</button></td></tr>';
  }).join('') : '<tr><td colspan="9" class="ins-ws-empty-sm">暂无成交关联记录，点右上角「＋ 录入成交」记录第一单</td></tr>';
  return '<div class="ins-ws-card"><div class="ins-ws-card-head"><h3>📈 产品成交结构（' + s.count + ' 件 / ' + s.customers + ' 位客户 / ' + insWsMoney(s.premium) + '）</h3></div>' + rank + '</div>' +
    '<div class="ins-ws-card"><div class="ins-ws-card-head"><h3>🤝 成交明细（' + s.count + '）</h3>' +
    '<button type="button" class="btn btn-primary" onclick="insWsOpenDeal(\'' + line + '\')">＋ 录入成交</button></div>' +
    '<div class="ins-ws-hint" style="margin-bottom:8px">成功签单直接在这里选客户和产品录入，自动写入该客户档案「🛡 保障状况（已有保单）」并计入成交与年度达成；可修改或删除，点客户名可打开档案。</div>' +
    '<div class="ins-ws-table-wrap"><table class="ins-ws-table"><thead><tr>' +
    ['客户', '关联产品', '缴费方案', '被保险人', '保费', '保额', '缴费期', '关联日期', ''].map(function (x) { return '<th>' + x + '</th>' }).join('') +
    '</tr></thead><tbody>' + details + '</tbody></table></div></div>' +
    (unlinked ? '<div class="ins-ws-card ins-ws-tip">💡 还有 <b>' + unlinked + '</b> 张保单未关联产品。' +
      '打开客户档案 → 「保障状况（已有保单）」→ 在「关联产品」列选择对应产品，即可纳入' + insEsc(d.short) + '工作区统计。' +
      '<button type="button" class="ins-ws-mini" onclick="tocSwitchTab(\'customers\')">去客户档案</button></div>' : '');
}
function insWsOpenCustomer(id) {
  if (typeof tocOpenDetail === 'function') tocOpenDetail(id);
  else if (typeof tocSwitchTab === 'function') tocSwitchTab('customers');
}
// 个人客户卡片上的「已购保险」摘要：成交录入 / 客户档案保障状况保存后自动显示
function insWsCustomerPoliciesHtml(cust) {
  var arr = (typeof tocAsArray === 'function') ? tocAsArray(cust && cust.policies) : (Array.isArray(cust && cust.policies) ? cust.policies : []);
  var list = arr.filter(function (po) { return po && typeof po === 'object' && (po.ins_name || po.product_id || po.premium || po.coverage); });
  if (!list.length) return '';
  var items = list.map(function (po) {
    var p = po.product_id ? insWsProductById(po.product_id) : null;
    var name = po.ins_name || (p && p.name) || '未填写保险名称';
    var parts = [];
    if (po.plan_name) parts.push(po.plan_name);
    if (po.premium) parts.push(po.premium);
    if (po.coverage) parts.push('保额 ' + po.coverage);
    if (po.pay_period) parts.push(po.pay_period);
    var chip = p ? '<span class="ins-ws-chip is-mini">' + insEsc(insWsDict(p.line).short) + '</span>'
      : (po.product_id ? '<span class="ins-ws-chip is-mini is-warn">产品已删除</span>'
        : '<span class="ins-ws-chip is-mini is-warn">未关联产品</span>');
    return '<li><span class="toc-card-pol-name"><b>' + insEsc(name) + '</b>' + chip + '</span>' +
      (parts.length ? '<small>' + insEsc(parts.join(' · ')) + '</small>' : '') + '</li>';
  }).join('');
  return '<div class="toc-card-pols"><div class="toc-card-pol-head">🛡 已购保险 <b>' + list.length + '</b> 份</div><ul>' + items + '</ul></div>';
}

// ── 录入 / 修改 / 删除成交（直接写入客户档案的保单明细） ──────────────
function insWsCustomerOptionsHtml(cur) {
  var rows = (typeof tocRows !== 'undefined' ? (tocRows || []) : []).filter(function (r) { return r && r.id; });
  rows = rows.slice().sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN'); });
  var h = '<option value="">请选择客户</option>';
  rows.forEach(function (r) {
    var extra = r.phone ? '（' + r.phone + '）' : '';
    h += '<option value="' + insEsc(r.id) + '"' + (cur === r.id ? ' selected' : '') + '>' +
      insEsc((r.name || '未命名客户') + extra) + '</option>';
  });
  return h;
}
function insWsSetFieldVal(key, val) {
  var e = document.getElementById('ins-ws-f-' + key);
  if (e) e.value = val == null ? '' : val;
}
function insWsDealOnCustomer() {
  var custId = insWsField('deal-customer');
  var rows = (typeof tocRows !== 'undefined' ? (tocRows || []) : []);
  var cust = rows.filter(function (r) { return r.id === custId })[0];
  if (!cust || !cust.name) return;
  var ap = document.getElementById('ins-ws-f-deal-applicant'), ins = document.getElementById('ins-ws-f-deal-insured');
  if (ap && !ap.value.trim()) ap.value = cust.name;
  if (ins && !ins.value.trim()) ins.value = cust.name;
}
function insWsDealOnProduct() {
  var pid = insWsField('deal-product');
  var p = insWsProductById(pid);
  var plans = (p && Array.isArray(p.plans)) ? p.plans : [];
  var wrap = document.getElementById('ins-ws-deal-plan-wrap');
  var sel = document.getElementById('ins-ws-f-deal-plan');
  if (wrap) wrap.style.display = plans.length ? '' : 'none';
  if (sel) sel.innerHTML = plans.length ? insWsPlanOptionsHtml(pid, '') : '<option value="">无常用方案</option>';
  if (!p) return;
  insWsSetFieldVal('deal-premium', p.premiumHint || '');
  insWsSetFieldVal('deal-coverage', p.coverageHint || '');
  insWsSetFieldVal('deal-payPeriod', p.payPeriod || '');
  insWsSetFieldVal('deal-coverPeriod', p.coverPeriod || '');
  if (plans.length === 1 && sel) { sel.value = plans[0].id; insWsDealOnPlan(); }
}
function insWsDealOnPlan() {
  var pid = insWsField('deal-product'), p = insWsProductById(pid), planId = insWsField('deal-plan');
  var pl = planId ? insWsPlanById(p, planId) : null;
  if (!pl) return;
  insWsSetFieldVal('deal-premium', pl.premium || (p && p.premiumHint) || '');
  insWsSetFieldVal('deal-coverage', pl.coverage || (p && p.coverageHint) || '');
  insWsSetFieldVal('deal-payPeriod', pl.payPeriod || (p && p.payPeriod) || '');
  insWsSetFieldVal('deal-coverPeriod', pl.coverPeriod || (p && p.coverPeriod) || '');
}
function insWsOpenDeal(line, custId, idx) {
  try { insWsOpenDealInner(line, custId, idx) } catch (e) {
    console.error('[insWsOpenDeal]', e);
    showToast('打开录入成交失败：' + ((e && e.message) || e), 'error');
  }
}
function insWsDealGoProduct(line) {
  insWsCloseModal();
  insWsOpenProduct(line || insWsCurrent);
}
function insWsOpenDealInner(line, custId, idx) {
  line = line || insWsCurrent;
  var d = insWsDict(line), prods = insWsProducts(line);
  var editing = custId != null && idx != null && idx !== '';
  if (!prods.length && !editing) {
    // 产品库为空时不再悄悄退出：弹窗明确提示并给出一键去录入产品
    insWsModalCtx = null;
    insWsModal('＋ 录入成交 · ' + d.short,
      '<div class="ins-ws-deal-empty"><div class="ins-ws-empty-icon">📦</div>' +
      '<b>' + insEsc(d.short) + '产品库还是空的</b>' +
      '<p>录入成交前，请先在「📦 产品库」录入至少一个' + insEsc(d.short) + '产品；<br>成交会关联到该产品，并按产品汇总保费、件数与年度达成。</p>' +
      '<button type="button" class="btn btn-primary" onclick="insWsDealGoProduct(\'' + line + '\')">＋ 去录入' + insEsc(d.short) + '产品</button></div>',
      null, '关闭');
    return;
  }
  var rows = (typeof tocRows !== 'undefined') ? (tocRows || []) : [];
  var cust = editing ? rows.filter(function (r) { return r.id === custId })[0] : null;
  var po = editing && cust ? tocAsArray(cust.policies)[idx] : null;
  if (editing && !po) { showToast('未找到该成交记录'); return; }
  var state = po || {
    product_id: prods.length === 1 ? prods[0].id : '', premium: '', coverage: '', pay_period: '', cover_period: '',
    applicant: '', insured: '', beneficiary: '', plan_id: '', plan_name: '', linked_at: insWsToday(), note: ''
  };
  if (!editing && state.product_id) {
    var p0 = prods[0];
    state.premium = p0.premiumHint || ''; state.coverage = p0.coverageHint || '';
    state.pay_period = p0.payPeriod || ''; state.cover_period = p0.coverPeriod || '';
  }
  insWsModalCtx = { line: line, mode: 'deal', editIndex: editing ? idx : -1 };
  var prodOpts = '<option value="">请选择产品</option>' + prods.map(function (p) {
    return '<option value="' + insEsc(p.id) + '"' + (state.product_id === p.id ? ' selected' : '') + '>' +
      insEsc(p.name + (p.insurer ? ' · ' + p.insurer : '') + (p.status === '停售' ? '（停售）' : '')) + '</option>';
  }).join('');
  if (state.product_id && !prods.some(function (p) { return p.id === state.product_id })) {
    prodOpts += '<option value="' + insEsc(state.product_id) + '" selected>（原产品已删除）' + insEsc(po && po.ins_name || '') + '</option>';
  }
  var planOpts = insWsPlanOptionsHtml(state.product_id, state.plan_id || '', state.plan_name || '');
  var hasPlans = !!planOpts;
  function inp(label, key, val, ph, type) {
    return '<div class="ins-ws-field"><label>' + insEsc(label) + '</label><input id="ins-ws-f-' + key + '"' + (type ? ' type="' + type + '"' : '') +
      ' value="' + insEsc(val == null ? '' : val) + '" placeholder="' + insEsc(ph || '') + '"></div>';
  }
  var html = '<div class="ins-ws-form-grid">' +
    '<div class="ins-ws-field"><label>客户 *</label><select id="ins-ws-f-deal-customer" onchange="insWsDealOnCustomer()"' + (editing ? ' disabled' : '') + '>' +
      insWsCustomerOptionsHtml(editing ? custId : '') + '</select></div>' +
    '<div class="ins-ws-field"><label>保险产品 *</label><select id="ins-ws-f-deal-product" onchange="insWsDealOnProduct()">' + prodOpts + '</select></div>' +
    '<div class="ins-ws-field" id="ins-ws-deal-plan-wrap"' + (hasPlans ? '' : ' style="display:none"') + '><label>缴费方案（可选）</label>' +
      '<select id="ins-ws-f-deal-plan" onchange="insWsDealOnPlan()">' + (hasPlans ? planOpts : '<option value="">无常用方案</option>') + '</select></div>' +
    inp('成交日期', 'deal-date', state.linked_at || insWsToday(), '', 'date') +
    inp('保费', 'deal-premium', state.premium, '如 8000元/年') +
    inp('保额', 'deal-coverage', state.coverage, '如 50万') +
    inp('缴费期间', 'deal-payPeriod', state.pay_period, '如 20年') +
    inp('保险期间', 'deal-coverPeriod', state.cover_period, '如 终身') +
    inp('投保人', 'deal-applicant', state.applicant, '投保人') +
    inp('被保险人', 'deal-insured', state.insured, '被保险人') +
    inp('受益人', 'deal-beneficiary', state.beneficiary, '受益人') +
    '<div class="ins-ws-field is-wide"><label>备注</label><input id="ins-ws-f-deal-note" value="' + insEsc(state.note || '') + '" placeholder="如 已双录 / 待回执，或客户需求说明"></div>' +
    '</div>' +
    '<div class="ins-ws-hint" style="margin-top:10px">保存后直接写入该客户档案的「🛡 保障状况（已有保单）」，并计入成交关联、产品销量和年度达成；选缴费方案会自动带出金额和期限，仍可按客户实际情况手改。' +
    (editing ? '修改时不可更换客户（如需更换请删除后重新录入）。' : '还没有客户？先到「👥 个人客户」页录入客户档案。') + '</div>';
  insWsModal(editing ? '✏️ 修改成交 · ' + d.short : '＋ 录入成交 · ' + d.short, html, insWsSaveDeal, editing ? '保存修改' : '保存成交');
}
async function insWsSaveCustomerPolicies(cust, policies) {
  if (typeof tocLocalMode !== 'undefined' && tocLocalMode) {
    cust.policies = policies;
    if (typeof tocLocalSave === 'function') tocLocalSave(tocRows);
    return true;
  }
  var w = await safeWriteById('toc_customers', 'update', { policies: policies }, cust.id);
  if (!w || w.hit === 0) {
    showToast('保存失败：' + (((w && w.error) || {}).message || '未命中任何客户记录'), 'error');
    return false;
  }
  cust.policies = policies;
  return true;
}
async function insWsSaveDeal() {
  var ctx = insWsModalCtx; if (!ctx || ctx.mode !== 'deal') return;
  var line = ctx.line;
  var custId = insWsField('deal-customer'), pid = insWsField('deal-product');
  var rows = (typeof tocRows !== 'undefined') ? (tocRows || []) : [];
  var cust = rows.filter(function (r) { return r.id === custId })[0];
  if (!cust) { showToast('请选择成交客户；还没有客户请先到「个人客户」页录入', 'error'); return; }
  if (!pid) { showToast('请选择保险产品', 'error'); return; }
  var p = insWsProductById(pid);
  var policies = tocAsArray(cust.policies).map(function (x) { return Object.assign({}, x); });
  var old = (ctx.editIndex >= 0) ? policies[ctx.editIndex] : null;
  if (!p && !old) { showToast('所选产品不存在，请重新选择', 'error'); return; }
  if (p && p.line !== line) { showToast('只能关联' + insWsDict(line).short + '工作区的产品', 'error'); return; }
  var po = Object.assign({}, old || {});
  var planId = insWsField('deal-plan'), pl = p ? insWsPlanById(p, planId) : null;
  if (p) {
    po.product_id = p.id; po.line = line; po.insurer = p.insurer || '';
    po.ins_name = p.name || '';
    if (p.currency) po.currency = String(p.currency).split(' ')[0];
  }
  if (pl) { po.plan_id = pl.id; po.plan_name = insWsPlanText(pl); }
  else if (planId && old && old.plan_id === planId) { po.plan_id = old.plan_id; po.plan_name = old.plan_name || ''; }
  else if (old && old.plan_id && old.product_id === po.product_id && (!p || !(p.plans || []).length)) { po.plan_id = old.plan_id; po.plan_name = old.plan_name || ''; }
  else { po.plan_id = ''; po.plan_name = ''; }
  po.premium = insWsField('deal-premium');
  po.coverage = insWsField('deal-coverage');
  po.pay_period = insWsField('deal-payPeriod');
  po.cover_period = insWsField('deal-coverPeriod');
  po.applicant = insWsField('deal-applicant');
  po.insured = insWsField('deal-insured');
  po.beneficiary = insWsField('deal-beneficiary');
  po.linked_at = insWsField('deal-date') || insWsToday();
  var note = insWsField('deal-note');
  if (note) po.note = note; else delete po.note;
  var wasEdit = ctx.editIndex >= 0;
  if (wasEdit) policies[ctx.editIndex] = po; else policies.push(po);
  var ok = await insWsSaveCustomerPolicies(cust, policies);
  if (!ok) return;
  insWsCloseModal();
  showToast(wasEdit ? '成交已更新，并同步客户档案' : '已录入成交，并写入客户保障状况');
  if (typeof tocRender === 'function') { try { tocRender() } catch (e) { console.warn('[insWsSaveDeal]', e); insWsRender(line); } }
  else insWsRender(line);
}
async function insWsDeleteDeal(line, custId, idx) {
  var rows = (typeof tocRows !== 'undefined') ? (tocRows || []) : [];
  var cust = rows.filter(function (r) { return r.id === custId })[0];
  if (!cust) return;
  var policies = tocAsArray(cust.policies);
  if (!policies[idx]) return;
  var po = policies[idx];
  var okConfirm = await uiConfirm('确定删除这笔成交（' + (po.ins_name || '保单') + (po.premium ? ' · ' + po.premium : '') + '）吗？会同时从客户「' +
    (cust.name || '') + '」的保障状况中移除该保单。', { danger: true });
  if (!okConfirm) return;
  var next = policies.slice(); next.splice(idx, 1);
  var ok = await insWsSaveCustomerPolicies(cust, next);
  if (!ok) return;
  showToast('已删除成交，并同步移除客户保单');
  if (typeof tocRender === 'function') { try { tocRender() } catch (e) { console.warn('[insWsDeleteDeal]', e); insWsRender(line); } }
  else insWsRender(line);
}

// ── 通用弹窗 ────────────────────────────────────────────────────────────
function insWsModal(title, bodyHtml, saveFn, okText) {
  var m = document.getElementById('ins-ws-modal');
  var t = document.getElementById('ins-ws-modal-title');
  var b = document.getElementById('ins-ws-modal-body');
  var ok = document.getElementById('ins-ws-modal-save');
  if (!m || !b || !ok) return;
  if (t) t.textContent = title;
  b.innerHTML = bodyHtml;
  ok.style.display = typeof saveFn === 'function' ? '' : 'none';
  ok.textContent = okText || '保存';
  insWsModalSaveFn = typeof saveFn === 'function' ? saveFn : null;
  m.classList.remove('hidden');
  b.scrollTop = 0;
}
function insWsCloseModal() {
  var m = document.getElementById('ins-ws-modal'); if (m) m.classList.add('hidden');
  insWsModalSaveFn = null; insWsModalCtx = null;
}
function insWsModalSave() {
  if (!insWsModalSaveFn) return;
  try {
    var r = insWsModalSaveFn();
    if (r && typeof r.catch === 'function') r.catch(function (e) {
      console.error('[insWsModalSave]', e);
      showToast('保存失败：' + ((e && e.message) || e), 'error');
    });
  } catch (e) {
    console.error('[insWsModalSave]', e);
    showToast('保存失败：' + ((e && e.message) || e), 'error');
  }
}
function insWsField(key) { var e = document.getElementById('ins-ws-f-' + key); return e ? String(e.value || '').trim() : '' }
function insWsFormGrid(fieldsHtml) { return '<div class="ins-ws-form-grid">' + fieldsHtml + '</div>' }
function insWsInputField(label, id, val, ph, type) {
  if (type === 'textarea') return '<div class="ins-ws-field is-wide"><label>' + insEsc(label) + '</label><textarea id="' + id + '" rows="2" placeholder="' + insEsc(ph || '') + '">' + insEsc(val) + '</textarea></div>';
  return '<div class="ins-ws-field"><label>' + insEsc(label) + '</label><input id="' + id + '"' + (type ? ' type="' + type + '"' : '') +
    ' value="' + insEsc(val) + '" placeholder="' + insEsc(ph || '') + '"></div>';
}
function insWsSelectField(label, id, options, val, allowEmpty) {
  return '<div class="ins-ws-field"><label>' + insEsc(label) + '</label><select id="' + id + '">' +
    (allowEmpty ? '<option value="">请选择</option>' : '') +
    options.map(function (o) {
      return '<option value="' + insEsc(o) + '"' + (o === val ? ' selected' : '') + '>' + insEsc(o || '请选择') + '</option>';
    }).join('') + '</select></div>';
}

// ── 常用缴费方案（产品弹窗内的动态行） ──────────────────────────────────
function insWsPlanDraftSet(i, key, val) { if (insWsPlanDraft[i]) insWsPlanDraft[i][key] = val }
function insWsPlanRowHtml(pl, i) {
  pl = pl || {};
  function cell(key, label, ph) {
    return '<div class="ins-ws-plan-cell"><span>' + label + '</span><input value="' + insEsc(pl[key] || '') +
      '" placeholder="' + insEsc(ph) + '" oninput="insWsPlanDraftSet(' + i + ',\'' + key + '\',this.value)"></div>';
  }
  return '<div class="ins-ws-plan-row">' +
    cell('label', '方案名称', '如 5年缴') +
    cell('premium', '保费', '如 1万美元/年') +
    cell('coverage', '保额', '如 50万') +
    cell('payPeriod', '缴费期间', '如 5年') +
    cell('coverPeriod', '保险期间', '如 终身') +
    '<button type="button" class="ins-ws-plan-del" title="删除该方案" onclick="insWsRemovePlanRow(' + i + ')">✕</button></div>';
}
function insWsRenderPlanRows() {
  var box = document.getElementById('ins-ws-plan-list'); if (!box) return;
  box.innerHTML = insWsPlanDraft.length
    ? insWsPlanDraft.map(insWsPlanRowHtml).join('')
    : '<div class="ins-ws-plan-empty">暂无常用方案：点击「＋ 添加方案」预设；不添加也可以在客户保单里直接改保费和期限</div>';
}
function insWsAddPlanRow() {
  insWsPlanDraft.push({ id: '', label: '', premium: '', coverage: '', payPeriod: '', coverPeriod: '' });
  insWsRenderPlanRows();
  var box = document.getElementById('ins-ws-plan-list');
  var last = box && box.querySelector('.ins-ws-plan-row:last-child input');
  if (last) last.focus();
}
function insWsRemovePlanRow(i) { insWsPlanDraft.splice(i, 1); insWsRenderPlanRows() }
function insWsCleanPlans() {
  var out = [];
  (insWsPlanDraft || []).forEach(function (pl) {
    if (!pl) return;
    var o = {};
    ['label', 'premium', 'coverage', 'payPeriod', 'coverPeriod'].forEach(function (k) {
      o[k] = String(pl[k] == null ? '' : pl[k]).trim();
    });
    if (!o.label && !o.premium && !o.coverage && !o.payPeriod && !o.coverPeriod) return;
    o.id = String(pl.id || '').trim() || insWsNewId();
    out.push(o);
  });
  return out;
}
// ── 产品录入 ────────────────────────────────────────────────────────────
function insWsOpenProduct(line, id) {
  line = line || insWsCurrent;
  var st = insWsState(line), d = insWsDict(line);
  var p = id ? (st.data.products || []).filter(function (x) { return x.id === id })[0] : null;
  if (id && !p) { showToast('未找到该产品'); return }
  p = p || {};
  insWsPlanDraft = (Array.isArray(p.plans) ? p.plans : []).map(function (x) { return Object.assign({}, x) });
  insWsModalCtx = { line: line, id: id || '' };
  var fields = INS_PRODUCT_FIELDS.map(function (f) {
    var val = p[f.key] || '';
    if (f.key === 'currency' && !val) val = d.currencies[0];
    var idAttr = 'ins-ws-f-' + f.key;
    if (f.type === 'select') {
      var opts = f.dict ? d[f.dict] : f.options;
      return insWsSelectField(f.label, idAttr, opts, val, false);
    }
    if (f.type === 'textarea') return insWsInputField(f.label, idAttr, val, f.ph, 'textarea');
    return '<div class="ins-ws-field"><label>' + insEsc(f.label) + '</label><input id="' + idAttr + '" value="' + insEsc(val) +
      '" placeholder="' + insEsc(f.ph || '') + '"' + (f.list ? ' list="' + f.list + '"' : '') + '></div>';
  }).join('');
  var plansHtml = '<div class="ins-ws-field is-wide ins-ws-plans-sec">' +
    '<div class="ins-ws-plans-head"><label>常用缴费方案（可选 · 同一产品可设多个）</label>' +
    '<button type="button" class="ins-ws-mini" onclick="insWsAddPlanRow()">＋ 添加方案</button></div>' +
    '<div class="ins-ws-plans-hint">同一个产品只建一次。这里可预设不同客户常见的「保费 / 保额 / 缴费期间 / 保险期间」组合；' +
    '客户保单里关联产品后可套用某个方案，也可直接改该客户的金额和期限，只影响该客户，不会改动产品库。</div>' +
    '<div id="ins-ws-plan-list" class="ins-ws-plan-list"></div></div>';
  var html = insWsFormGrid(fields + plansHtml) +
    '<datalist id="ins-ws-insurer-list">' + d.insurers.map(function (x) { return '<option value="' + insEsc(x) + '">' }).join('') + '</datalist>' +
    '<div class="ins-ws-hint">带 * 为必填。上面的参考保费 / 保额 / 期限作为默认值；每个客户在保单明细里都可以单独修改金额和期限。</div>';
  insWsModal((id ? '编辑' : '录入') + d.short + '产品', html, insWsSaveProduct, '保存产品');
  insWsRenderPlanRows();
}
function insWsSaveProduct() {
  var ctx = insWsModalCtx; if (!ctx) return;
  var st = insWsState(ctx.line), d = insWsDict(ctx.line);
  var name = insWsField('name');
  if (!name) { showToast('请填写产品名称', 'error'); return }
  var obj = {};
  INS_PRODUCT_FIELDS.forEach(function (f) { obj[f.key] = insWsField(f.key) });
  obj.plans = insWsCleanPlans();
  obj.status = obj.status || '在售';
  obj.currency = obj.currency || d.currencies[0];
  var now = new Date().toISOString();
  if (ctx.id) {
    var p = (st.data.products || []).filter(function (x) { return x.id === ctx.id })[0];
    if (!p) { showToast('产品不存在', 'error'); return }
    Object.assign(p, obj, { updatedAt: now });
  } else {
    st.data.products.push(Object.assign({ id: insWsNewId(), createdAt: now, updatedAt: now }, obj));
  }
  insWsPersist(ctx.line, true);
  insWsCloseModal(); insWsRender(ctx.line); insWsRefreshPolicyDraft();
  showToast(ctx.id ? '产品已更新' : '产品已录入');
}
async function insWsDeleteProduct(line, id) {
  var st = insWsState(line);
  var p = (st.data.products || []).filter(function (x) { return x.id === id })[0];
  if (!p) return;
  var used = insWsDeals(line).filter(function (x) { return x.product && x.product.id === id }).length;
  var ok = await uiConfirm('确定删除产品「' + p.name + '」？' + (used ? '（已有 ' + used + ' 张客户保单关联此产品，删除后这些保单会显示为「已删除产品」）' : ''), { danger: true });
  if (!ok) return;
  st.data.products = st.data.products.filter(function (x) { return x.id !== id });
  insWsPersist(line, true); insWsRender(line); insWsRefreshPolicyDraft();
  showToast('产品已删除');
}

// ── 目标设置 ────────────────────────────────────────────────────────────
function insWsOpenGoals(line) {
  line = line || insWsCurrent;
  var st = insWsState(line);
  insWsModalCtx = { line: line };
  var html = insWsFormGrid(INS_WS_GOALS.map(function (g) {
    return '<div class="ins-ws-field"><label>' + insEsc(g.label) + '（' + g.unit + '）</label>' +
      '<input id="ins-ws-f-goal-' + g.key + '" type="number" min="0" value="' + insEsc(st.data.goals[g.key] || 0) + '"></div>';
  }).join('')) + '<div class="ins-ws-hint">金额按保单录入的保费文本解析（支持「万 / w」），不做汇率折算。</div>';
  insWsModal('设置拓展目标 · ' + insWsDict(line).short, html, insWsSaveGoals, '保存目标');
}
function insWsSaveGoals() {
  var ctx = insWsModalCtx; if (!ctx) return;
  var st = insWsState(ctx.line);
  INS_WS_GOALS.forEach(function (g) {
    var e = document.getElementById('ins-ws-f-goal-' + g.key);
    st.data.goals[g.key] = insWsNum(e ? e.value : 0);
  });
  insWsPersist(ctx.line, true); insWsCloseModal(); insWsRender(ctx.line);
  showToast('目标已保存');
}

// ── 拓客渠道 ────────────────────────────────────────────────────────────
function insWsOpenChannel(line, id) {
  line = line || insWsCurrent;
  var st = insWsState(line), d = insWsDict(line);
  var c = id ? (st.data.channels || []).filter(function (x) { return x.id === id })[0] : null;
  if (id && !c) return;
  c = c || {};
  insWsModalCtx = { line: line, id: id || '' };
  var html = insWsFormGrid(
    insWsInputField('渠道名称 *', 'ins-ws-f-cname', c.name || '', '如 缘故名单 / 赴港签单团') +
    insWsSelectField('渠道类型', 'ins-ws-f-ctype', d.channelTypes, c.type || d.channelTypes[0], false) +
    insWsInputField('目标人数', 'ins-ws-f-ctarget', c.target || '', '如 20') +
    insWsInputField('备注', 'ins-ws-f-cnote', c.note || '', '经营方式与跟进要点')
  );
  insWsModal((id ? '编辑' : '新增') + '拓客渠道', html, insWsSaveChannel, '保存渠道');
}
function insWsSaveChannel() {
  var ctx = insWsModalCtx; if (!ctx) return;
  var st = insWsState(ctx.line);
  var name = insWsField('cname');
  if (!name) { showToast('请填写渠道名称', 'error'); return }
  var obj = {
    name: name, type: insWsField('ctype'), target: insWsNum(insWsField('ctarget')), note: insWsField('cnote')
  };
  if (ctx.id) {
    var c = (st.data.channels || []).filter(function (x) { return x.id === ctx.id })[0];
    if (c) Object.assign(c, obj);
  } else st.data.channels.push(Object.assign({ id: insWsNewId(), createdAt: new Date().toISOString() }, obj));
  insWsPersist(ctx.line, true); insWsCloseModal(); insWsRender(ctx.line);
  showToast('渠道已保存');
}
async function insWsDeleteChannel(line, id) {
  var st = insWsState(line);
  var ok = await uiConfirm('确定删除该拓客渠道？关联任务会变为未指定渠道。', { danger: true });
  if (!ok) return;
  st.data.channels = (st.data.channels || []).filter(function (x) { return x.id !== id });
  (st.data.tasks || []).forEach(function (t) { if (t.channelId === id) t.channelId = '' });
  insWsPersist(line, true); insWsRender(line); showToast('渠道已删除');
}

// ── 拓展任务 ────────────────────────────────────────────────────────────
function insWsOpenTask(line, id) {
  line = line || insWsCurrent;
  var st = insWsState(line), d = insWsDict(line);
  var t = id ? (st.data.tasks || []).filter(function (x) { return x.id === id })[0] : null;
  if (id && !t) return;
  t = t || {};
  insWsModalCtx = { line: line, id: id || '' };
  var types = insWsTaskTypes(line);
  var typeSel = '<div class="ins-ws-field"><label>任务类型</label><select id="ins-ws-f-ttype">' +
    types.map(function (o) {
      return '<option value="' + o.key + '"' + (o.key === (t.type || types[0].key) ? ' selected' : '') + '>' + o.icon + ' ' + insEsc(o.label) + '</option>';
    }).join('') + '</select></div>';
  var chSel = '<div class="ins-ws-field"><label>关联渠道</label><select id="ins-ws-f-tchannel"><option value="">不关联</option>' +
    (st.data.channels || []).map(function (c) {
      return '<option value="' + insEsc(c.id) + '"' + (c.id === t.channelId ? ' selected' : '') + '>' + insEsc(c.name) + '</option>';
    }).join('') + '</select></div>';
  var html = insWsFormGrid(
    '<div class="ins-ws-field is-wide"><label>任务内容 *</label><input id="ins-ws-f-ttitle" value="' + insEsc(t.title || '') + '" placeholder="如 约见张先生做家庭保障检视"></div>' +
    typeSel +
    '<div class="ins-ws-field"><label>计划日期</label><input id="ins-ws-f-tdate" type="date" value="' + insEsc(t.date || insWsToday()) + '"></div>' +
    chSel +
    insWsInputField('备注', 'ins-ws-f-tnote', t.note || '', '补充说明')
  );
  insWsModal((id ? '编辑' : '新增') + '拓展任务', html, insWsSaveTask, '保存任务');
}
function insWsSaveTask() {
  var ctx = insWsModalCtx; if (!ctx) return;
  var st = insWsState(ctx.line);
  var title = insWsField('ttitle');
  if (!title) { showToast('请填写任务内容', 'error'); return }
  var obj = {
    title: title, type: insWsField('ttype'), date: insWsField('tdate') || insWsToday(),
    channelId: insWsField('tchannel'), note: insWsField('tnote')
  };
  if (ctx.id) {
    var t = (st.data.tasks || []).filter(function (x) { return x.id === ctx.id })[0];
    if (t) Object.assign(t, obj);
  } else {
    st.data.tasks.push(Object.assign({
      id: insWsNewId(), done: false, doneAt: null, autoKey: '', auto: false, createdAt: new Date().toISOString()
    }, obj));
  }
  insWsPersist(ctx.line, true); insWsCloseModal(); insWsRender(ctx.line);
  showToast('任务已保存');
}
function insWsToggleTask(line, id) {
  var st = insWsState(line);
  var t = (st.data.tasks || []).filter(function (x) { return x.id === id })[0];
  if (!t) return;
  t.done = !t.done;
  t.doneAt = t.done ? insWsToday() : null;
  insWsPersist(line, true); insWsRender(line);
}
async function insWsDeleteTask(line, id) {
  var st = insWsState(line);
  var t = (st.data.tasks || []).filter(function (x) { return x.id === id })[0];
  if (!t) return;
  var ok = await uiConfirm('确定删除任务「' + t.title + '」？', { danger: true });
  if (!ok) return;
  st.data.tasks = st.data.tasks.filter(function (x) { return x.id !== id });
  if (t.autoKey && (st.data.dismissedRhythm || []).indexOf(t.autoKey) < 0) st.data.dismissedRhythm.push(t.autoKey);
  insWsPersist(line, true); insWsRender(line); showToast('任务已删除');
}
function insWsAddRhythm(line) {
  var st = insWsState(line), ym = insWsToday().slice(0, 7);
  var y = +ym.slice(0, 4), m = +ym.slice(5, 7);
  var lastDay = new Date(y, m, 0).getDate();
  var added = 0;
  (INS_WS_RHYTHM[line] || []).forEach(function (x) {
    var key = 'rhythm-' + ym + '-' + x.key;
    if ((st.data.dismissedRhythm || []).indexOf(key) >= 0) return;
    if ((st.data.tasks || []).some(function (t) { return t.autoKey === key })) return;
    var day = Math.min(x.day, lastDay);
    st.data.tasks.push({
      id: insWsNewId(), title: '【' + x.name + '】' + x.actions[0] + '；' + x.actions[1],
      type: x.type, date: ym + '-' + insWsPad2(day), channelId: '', note: '月度拓展节奏自动生成',
      done: false, doneAt: null, autoKey: key, auto: true, createdAt: new Date().toISOString()
    });
    added++;
  });
  insWsPersist(line, true); insWsRender(line);
  showToast(added ? '已生成 ' + added + ' 条当月拓展任务' : '当月节奏任务已全部生成过');
}
