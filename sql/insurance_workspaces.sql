-- ============================================================
-- ToC CRM · 保险业务工作区（国内险 / 港险）
-- 每公司每业务线一行：产品库 + 工作拓展计划，统一存 JSONB。
-- 在 Supabase SQL Editor 执行一次即可（幂等，可重复执行）。
--
-- data 结构示例：
-- {
--   "v": 1,
--   "products": [ { "id":"p...", "name":"XX重疾险", "insurer":"XX人寿", "category":"重疾险",
--                   "currency":"CNY", "premiumHint":"5000元/年", "coverageHint":"50万",
--                   "payPeriod":"20年", "coverPeriod":"终身", "commission":"",
--                   "status":"在售", "tags":"主推", "notes":"", "createdAt":"...", "updatedAt":"..." } ],
--   "goals": { "annualPremium":300000, "annualCases":24, "newCustomers":50, "referrals":24, "monthlyVisits":30 },
--   "channels": [ { "id":"...", "name":"缘故名单", "type":"缘故", "target":20, "note":"" } ],
--   "tasks": [ { "id":"...", "title":"...", "type":"visit", "date":"2026-12-28",
--                "channelId":"", "note":"", "done":false, "doneAt":null, "createdAt":"..." } ],
--   "dismissedRhythm": ["rhythm-2026-12-start"]
-- }
-- 客户保单（toc_customers.policies JSONB 数组元素）通过 product_id 引用 products[].id，
-- 同时冗余存 line（'domestic' | 'hk'）与 insurer，方便统计。
-- ============================================================

CREATE TABLE IF NOT EXISTS public.insurance_workspaces (
  company_id INTEGER NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  line TEXT NOT NULL CHECK (line IN ('domestic','hk')),
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (company_id, line)
);

ALTER TABLE public.insurance_workspaces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Company access insurance_workspaces" ON public.insurance_workspaces;
DO $$
BEGIN
  -- 优先复用多租户加固脚本提供的 SECURITY DEFINER 函数，避免策略递归
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'my_company_ids' AND pronamespace = 'public'::regnamespace) THEN
    EXECUTE 'CREATE POLICY "Company access insurance_workspaces" ON public.insurance_workspaces FOR ALL USING ('
         || 'company_id = any (public.my_company_ids()) OR EXISTS ('
         || 'SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.company_id = insurance_workspaces.company_id))';
  ELSE
    EXECUTE 'CREATE POLICY "Company access insurance_workspaces" ON public.insurance_workspaces FOR ALL USING ('
         || 'EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.company_id = insurance_workspaces.company_id))';
  END IF;
END $$;

SELECT 'insurance_workspaces 表已就绪' AS status;
