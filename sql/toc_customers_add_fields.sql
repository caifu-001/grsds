-- ============================================================
-- ToC 客户表增量字段（已执行过 sql/toc_customers.sql 的库只需执行本文件）
-- 新增：身份证号码、年龄（从身份证提取）、职业、学历、毕业学校、邮箱、结婚纪念日
-- 在 Supabase SQL Editor 执行一次即可，幂等可重复执行。
-- ============================================================

ALTER TABLE public.toc_customers
  ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS id_card TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS age INTEGER,
  ADD COLUMN IF NOT EXISTS anniversary DATE,
  ADD COLUMN IF NOT EXISTS occupation TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS education TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS school TEXT DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_toc_customers_id_card ON public.toc_customers(id_card);

SELECT 'toc_customers 增量字段已就绪' AS status;
