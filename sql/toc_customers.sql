-- ============================================================
-- ToC CRM 个人客户表（与项目模式 clients 完全隔离）
-- 在 Supabase SQL Editor 执行一次即可。
--
-- 属性与评分口径全部来自《计划你的工作 工作你的计划》评分表：
--   名单来源 A~J、家庭年收入、年龄层、家庭状况、认识时间、
--   可接触程度、交往的程度、一年见面次数、行业、职业背景、
--   推荐客户的能力；前 7 项为计分项，自动合计并评 A/B/C/D 级。
-- ============================================================

CREATE TABLE IF NOT EXISTS public.toc_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id INTEGER REFERENCES public.companies(id) ON DELETE CASCADE,
  created_by UUID,

  -- 基础信息
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  wechat TEXT DEFAULT '',
  email TEXT DEFAULT '',
  gender TEXT DEFAULT '',
  country TEXT DEFAULT '中国',           -- 国家（中国按国家行政区划选择省/市/区县）
  province TEXT DEFAULT '',              -- 省 / 自治区 / 直辖市 / 特别行政区
  city TEXT DEFAULT '',                  -- 市 / 自治州 / 盟（直辖市与港澳记为该省级名称，海外可手输）
  district TEXT DEFAULT '',              -- 区县 / 市辖区 / 旗
  address TEXT DEFAULT '',
  id_card TEXT DEFAULT '',
  id_type TEXT DEFAULT '内地身份证',      -- 证件类型：内地身份证 / 港澳台证件 / 护照 等
  age INTEGER,
  birthday DATE,                         -- 生日（可由身份证自动提取，也可手动输入）
  anniversary DATE,
  occupation TEXT DEFAULT '',
  education TEXT DEFAULT '',
  school TEXT DEFAULT '',
  notes TEXT DEFAULT '',

  -- 家庭状况（家庭成员明细，多行）[{name,gender,relation,id_card,contact,occupation,annual_income}]
  family_members JSONB DEFAULT '[]'::jsonb,
  -- 保障状况（保单明细，多行）[{ins_name,applicant,insured,beneficiary,premium,coverage,pay_period,cover_period}]
  policies JSONB DEFAULT '[]'::jsonb,

  -- 名单来源（来源代号 A~J）
  source_code TEXT DEFAULT '',

  -- 计分属性（存选项文本，分值由前端按评分表统一计算）
  annual_income TEXT DEFAULT '',       -- 家庭年收入（税前）：10万及以下 / 10-30万（含） / 30-50万（含） / 50-75万（含） / 75万以上
  age_group TEXT DEFAULT '',           -- 年龄层：25岁以下 / 25-34岁 / 35-44岁 / 45岁以上
  family_status TEXT DEFAULT '',       -- 家庭状况：单身未婚 / 已婚无小孩 / 已婚有成年小孩 / 已婚有未成年小孩
  know_time TEXT DEFAULT '',           -- 认识时间：3个月以内 / 3个月-1年 / 1年以上
  reachability TEXT DEFAULT '',        -- 可接触程度：极为容易 / 颇为容易 / 一点困难 / 十分困难
  relationship_level TEXT DEFAULT '',  -- 交往的程度：密友 / 普通朋友 / 泛泛之交 / 陌生
  annual_meetups TEXT DEFAULT '',      -- 一年见面次数：5次以上 / 3-5次 / 1次 / 没有见面

  -- 非计分画像属性
  industry TEXT DEFAULT '',            -- 行业
  career_background TEXT DEFAULT '',   -- 职业背景
  referral_ability TEXT DEFAULT '',    -- 推荐客户的能力：很好 5人以上 / 好 3-5人 / 普通 1-2人 / 差 0人

  -- 评分汇总（前端写入，便于直接筛选排序）
  total_score INTEGER DEFAULT 0,
  grade TEXT DEFAULT 'D级',

  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_toc_customers_company ON public.toc_customers(company_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_toc_customers_grade   ON public.toc_customers(grade);
CREATE INDEX IF NOT EXISTS idx_toc_customers_phone   ON public.toc_customers(phone);
CREATE INDEX IF NOT EXISTS idx_toc_customers_region  ON public.toc_customers(country, province, city, district);

ALTER TABLE public.toc_customers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Company access toc_customers" ON public.toc_customers;
DO $$
BEGIN
  -- 优先复用多租户加固脚本提供的 SECURITY DEFINER 函数，避免策略递归
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'my_company_ids' AND pronamespace = 'public'::regnamespace) THEN
    EXECUTE 'CREATE POLICY "Company access toc_customers" ON public.toc_customers FOR ALL USING ('
         || 'company_id = any (public.my_company_ids()) OR EXISTS ('
         || 'SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.company_id = toc_customers.company_id))';
  ELSE
    EXECUTE 'CREATE POLICY "Company access toc_customers" ON public.toc_customers FOR ALL USING ('
         || 'EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.company_id = toc_customers.company_id))';
  END IF;
END $$;

-- 校验
SELECT 'toc_customers 表已就绪' AS status, count(*) AS columns
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'toc_customers';
