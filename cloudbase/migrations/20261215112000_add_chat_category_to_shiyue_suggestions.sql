-- 视乐（ShiYue）共享建议表：新增「乐友闲聊」分类栏目
-- 仅更新 public.shiyue_suggestions 的 category CHECK 约束，不触碰环境内其他已有表及 RLS 策略

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.shiyue_suggestions'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%category%'
  LOOP
    EXECUTE format('ALTER TABLE public.shiyue_suggestions DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END
$$;

ALTER TABLE public.shiyue_suggestions
  ADD CONSTRAINT shiyue_suggestions_category_check
  CHECK (category IN ('点歌许愿', '功能建议', '问题反馈', '乐友闲聊'));
