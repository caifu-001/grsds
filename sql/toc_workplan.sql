-- ============================================================
-- ToC CRM · 保险业务工作计划表
-- 每个公司一行，目标 / 每日活动量 / 跟进待办统一存 JSONB。
-- 在 Supabase SQL Editor 执行一次即可（幂等，可重复执行）。
--
-- data 结构示例：
-- {
--   "v": 1,
--   "goals": { "annualPremium":300000, "annualCases":24, "newCustomers":50, "referrals":24,
--              "dailyCalls":5, "dailyVisits":2, "dailyWechat":3, "dailyProposals":1, "dailyReferrals":1 },
--   "daily": { "2026-12-26": { "calls":5, "visits":2, "wechat":3, "proposals":1, "referrals":1, "cases":0, "premium":0 } },
--   "tasks": [ { "id":"...", "customerId":"...", "customerName":"张三", "type":"visit",
--                "title":"家庭保障检视", "date":"2026-12-28", "note":"", "done":false, "doneAt":null,
--                "autoKey":"", "createdAt":"..." } ],
--   "dismissedAuto": ["gap-xxx-2026-Q4"]
-- }
-- ============================================================

CREATE TABLE IF NOT EXISTS public.toc_workplan (
  company_id INTEGER PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.toc_workplan ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Company access toc_workplan" ON public.toc_workplan;
DO $$
BEGIN
  -- 优先复用多租户加固脚本提供的 SECURITY DEFINER 函数，避免策略递归
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'my_company_ids' AND pronamespace = 'public'::regnamespace) THEN
    EXECUTE 'CREATE POLICY "Company access toc_workplan" ON public.toc_workplan FOR ALL USING ('
         || 'company_id = any (public.my_company_ids()) OR EXISTS ('
         || 'SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.company_id = toc_workplan.company_id))';
  ELSE
    EXECUTE 'CREATE POLICY "Company access toc_workplan" ON public.toc_workplan FOR ALL USING ('
         || 'EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.company_id = toc_workplan.company_id))';
  END IF;
END $$;

SELECT 'toc_workplan 表已就绪' AS status;
