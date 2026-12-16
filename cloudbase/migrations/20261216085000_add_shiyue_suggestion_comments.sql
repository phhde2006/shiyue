-- 视乐（ShiYue）共享建议表：新增评论 / 官方作者答复与状态管理能力
-- 严格环境隔离：仅新增 public.shiyue_admins、public.shiyue_suggestion_comments 与 shiyue_* 函数，
-- 并仅扩展 public.shiyue_suggestions 的 status 枚举值，绝不触碰环境内其他业务表。

-- 1. 视乐专属作者白名单表（隔离同环境下其他应用的 authenticated 用户）
CREATE TABLE IF NOT EXISTS public.shiyue_admins (
  uid varchar(64) PRIMARY KEY,
  display_name varchar(24) NOT NULL DEFAULT '视乐作者',
  created_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.shiyue_admins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.shiyue_admins TO authenticated;
GRANT ALL ON public.shiyue_admins TO service_role;

ALTER TABLE public.shiyue_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shiyue_admins_select_self ON public.shiyue_admins;
CREATE POLICY shiyue_admins_select_self
  ON public.shiyue_admins
  FOR SELECT
  TO authenticated
  USING (uid = (SELECT auth.uid()));

INSERT INTO public.shiyue_admins (uid, display_name)
VALUES ('2133122319958614018', '视乐作者')
ON CONFLICT (uid) DO NOTHING;

-- 2. 服务端作者身份判定函数（SECURITY DEFINER + (SELECT auth.uid()) 避免逐行重复求值）
CREATE OR REPLACE FUNCTION public.shiyue_is_author()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.shiyue_admins
     WHERE uid = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.shiyue_is_author() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.shiyue_is_author() TO anon, authenticated, service_role;

-- 3. 建议评论与作者官方答复表
CREATE TABLE IF NOT EXISTS public.shiyue_suggestion_comments (
  id bigserial PRIMARY KEY,
  suggestion_id bigint NOT NULL
    REFERENCES public.shiyue_suggestions(id) ON DELETE CASCADE,
  content text NOT NULL
    CHECK (char_length(btrim(content)) >= 1 AND char_length(content) <= 300),
  nickname varchar(24) NOT NULL DEFAULT '匿名乐友'
    CHECK (char_length(nickname) <= 24),
  is_author boolean NOT NULL DEFAULT false,
  author_uid varchar(64) NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 外键 + 排序复合索引：加速批量加载与 ON DELETE CASCADE，彻底避免全表扫描与 N+1
CREATE INDEX IF NOT EXISTS idx_shiyue_comments_sug_created
  ON public.shiyue_suggestion_comments (suggestion_id, created_at ASC, id ASC);

-- 服务端自动校验并打标 author_uid / 默认昵称，防止客户端伪造
CREATE OR REPLACE FUNCTION public.shiyue_comments_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.content := btrim(COALESCE(NEW.content, ''));
  NEW.nickname := left(btrim(COALESCE(NEW.nickname, '')), 24);
  IF NEW.is_author THEN
    NEW.author_uid := auth.uid();
    IF NEW.nickname = '' THEN
      NEW.nickname := '视乐作者';
    END IF;
  ELSE
    NEW.author_uid := NULL;
    IF NEW.nickname = '' THEN
      NEW.nickname := '匿名乐友';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_shiyue_comments_before_insert ON public.shiyue_suggestion_comments;
CREATE TRIGGER trg_shiyue_comments_before_insert
  BEFORE INSERT ON public.shiyue_suggestion_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.shiyue_comments_before_insert();

-- 严格最小权限：anon 仅读/插普通评论；authenticated 仅在通过 RLS 后可发官方答复或删评论
REVOKE ALL ON public.shiyue_suggestion_comments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.shiyue_suggestion_comments TO anon;
GRANT SELECT, INSERT, DELETE ON public.shiyue_suggestion_comments TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.shiyue_suggestion_comments_id_seq TO anon, authenticated;
GRANT ALL ON public.shiyue_suggestion_comments TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.shiyue_suggestion_comments_id_seq TO service_role;

ALTER TABLE public.shiyue_suggestion_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shiyue_comments_public_read ON public.shiyue_suggestion_comments;
CREATE POLICY shiyue_comments_public_read
  ON public.shiyue_suggestion_comments
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS shiyue_comments_public_insert ON public.shiyue_suggestion_comments;
CREATE POLICY shiyue_comments_public_insert
  ON public.shiyue_suggestion_comments
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    is_author = false
    AND author_uid IS NULL
    AND char_length(btrim(content)) >= 1
    AND char_length(content) <= 300
  );

DROP POLICY IF EXISTS shiyue_comments_author_insert ON public.shiyue_suggestion_comments;
CREATE POLICY shiyue_comments_author_insert
  ON public.shiyue_suggestion_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.shiyue_is_author())
    AND is_author = true
    AND author_uid = (SELECT auth.uid())
    AND char_length(btrim(content)) >= 1
    AND char_length(content) <= 300
  );

DROP POLICY IF EXISTS shiyue_comments_author_delete ON public.shiyue_suggestion_comments;
CREATE POLICY shiyue_comments_author_delete
  ON public.shiyue_suggestion_comments
  FOR DELETE
  TO authenticated
  USING ((SELECT public.shiyue_is_author()));

-- 4. 扩展 shiyue_suggestions 状态枚举增加「已回复」，并提供仅作者可调用的改状态 RPC
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.shiyue_suggestions'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.shiyue_suggestions DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END
$$;

ALTER TABLE public.shiyue_suggestions
  ADD CONSTRAINT shiyue_suggestions_status_check
  CHECK (status IN ('待查看', '已回复', '已采纳', '已上线'));

CREATE OR REPLACE FUNCTION public.shiyue_author_set_status(p_id bigint, p_status varchar)
RETURNS varchar
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status varchar(16);
BEGIN
  IF NOT public.shiyue_is_author() THEN
    RAISE EXCEPTION 'FORBIDDEN: author only' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('待查看', '已回复', '已采纳', '已上线') THEN
    RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = '22023';
  END IF;
  UPDATE public.shiyue_suggestions
     SET status = p_status
   WHERE id = p_id
  RETURNING status INTO v_status;
  RETURN COALESCE(v_status, '');
END;
$$;

REVOKE ALL ON FUNCTION public.shiyue_author_set_status(bigint, varchar) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shiyue_author_set_status(bigint, varchar) TO authenticated, service_role;
