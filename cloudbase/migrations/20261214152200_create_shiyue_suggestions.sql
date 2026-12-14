-- 视乐（ShiYue）精简共享建议收集表
-- 仅新增独立业务表 public.shiyue_suggestions，不触碰环境内其他已有表

CREATE TABLE IF NOT EXISTS public.shiyue_suggestions (
  id bigserial PRIMARY KEY,
  category varchar(24) NOT NULL DEFAULT '功能建议'
    CHECK (category IN ('点歌许愿', '功能建议', '问题反馈')),
  content text NOT NULL
    CHECK (char_length(btrim(content)) >= 2 AND char_length(content) <= 200),
  nickname varchar(24) NOT NULL DEFAULT '匿名乐友'
    CHECK (char_length(nickname) <= 24),
  device_hint varchar(16) NOT NULL DEFAULT 'Web'
    CHECK (char_length(device_hint) <= 16),
  votes integer NOT NULL DEFAULT 1
    CHECK (votes >= 1 AND votes <= 99999),
  status varchar(16) NOT NULL DEFAULT '待查看'
    CHECK (status IN ('待查看', '已采纳', '已上线')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shiyue_suggestions_created
  ON public.shiyue_suggestions (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_shiyue_suggestions_votes_created
  ON public.shiyue_suggestions (votes DESC, created_at DESC);

-- 严格最小权限：anon / authenticated 仅可查询与受限新增，严禁直接 UPDATE / DELETE
GRANT SELECT, INSERT ON public.shiyue_suggestions TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.shiyue_suggestions_id_seq TO anon, authenticated;
GRANT ALL ON public.shiyue_suggestions TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.shiyue_suggestions_id_seq TO service_role;

ALTER TABLE public.shiyue_suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shiyue_suggestions_public_read ON public.shiyue_suggestions;
CREATE POLICY shiyue_suggestions_public_read
  ON public.shiyue_suggestions
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS shiyue_suggestions_public_insert ON public.shiyue_suggestions;
CREATE POLICY shiyue_suggestions_public_insert
  ON public.shiyue_suggestions
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    votes = 1
    AND status = '待查看'
    AND char_length(btrim(content)) >= 2
    AND char_length(content) <= 200
  );

-- 原子点赞 +1 安全 RPC（仅允许递增 votes，不可改内容或删数据）
CREATE OR REPLACE FUNCTION public.shiyue_upvote_suggestion(p_id bigint)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_votes integer;
BEGIN
  UPDATE public.shiyue_suggestions
     SET votes = LEAST(votes + 1, 99999)
   WHERE id = p_id
  RETURNING votes INTO v_votes;
  RETURN COALESCE(v_votes, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.shiyue_upvote_suggestion(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.shiyue_upvote_suggestion(bigint) TO anon, authenticated, service_role;

-- 预置 2 条首屏欢迎示例（空表时才插入，幂等安全）
INSERT INTO public.shiyue_suggestions (category, content, nickname, device_hint, votes, status)
SELECT '点歌许愿', '欢迎在这里直接点歌许愿！写下歌名或歌手，热门曲目会优先补进 10,000+ 云曲库。', '视乐作者', '置顶', 1, '已采纳'
WHERE NOT EXISTS (SELECT 1 FROM public.shiyue_suggestions);

INSERT INTO public.shiyue_suggestions (category, content, nickname, device_hint, votes, status)
SELECT '功能建议', '有什么新乐器、黑胶玩法脑洞，或手机体验建议，都可以一行填表或进 QQ 群 1140338577 聊！', '视乐作者', '置顶', 1, '已采纳'
WHERE (SELECT count(*) FROM public.shiyue_suggestions) = 1;
