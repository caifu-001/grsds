-- ============================================================
-- ToC 客户表增量字段（已执行过 sql/toc_customers.sql 的库只需执行本文件）
-- 新增：证件类型/证件号码（内地身份证、港澳台证件、护照）/年龄/职业/学历/毕业学校/邮箱/结婚纪念日
--       + 国家/省/市/区县（行政区划四级联动）
-- 在 Supabase SQL Editor 执行一次即可，幂等可重复执行。
-- ============================================================

ALTER TABLE public.toc_customers
  ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS id_card TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS id_type TEXT DEFAULT '内地身份证',
  ADD COLUMN IF NOT EXISTS age INTEGER,
  ADD COLUMN IF NOT EXISTS birthday DATE,
  ADD COLUMN IF NOT EXISTS anniversary DATE,
  ADD COLUMN IF NOT EXISTS occupation TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS education TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS school TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS country TEXT DEFAULT '中国',
  ADD COLUMN IF NOT EXISTS province TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS district TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS family_members JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS policies JSONB DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_toc_customers_id_card ON public.toc_customers(id_card);
CREATE INDEX IF NOT EXISTS idx_toc_customers_region  ON public.toc_customers(country, province, city, district);

SELECT 'toc_customers 增量字段已就绪' AS status;
