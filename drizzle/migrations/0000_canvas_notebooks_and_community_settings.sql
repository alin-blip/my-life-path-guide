CREATE TABLE public.canvas_notebooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL DEFAULT 'Caiet nou',
  pages jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.canvas_notebooks TO authenticated;
GRANT ALL ON public.canvas_notebooks TO service_role;
ALTER TABLE public.canvas_notebooks ENABLE ROW LEVEL SECURITY;
CREATE INDEX canvas_notebooks_user_updated_idx ON public.canvas_notebooks (user_id, updated_at DESC);
CREATE POLICY "Owners select notebooks" ON public.canvas_notebooks FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Owners insert notebooks" ON public.canvas_notebooks FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Owners update notebooks" ON public.canvas_notebooks FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Owners delete notebooks" ON public.canvas_notebooks FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);
CREATE TRIGGER canvas_notebooks_updated_at BEFORE UPDATE ON public.canvas_notebooks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP POLICY IF EXISTS "Anyone can read community settings" ON public.community_settings;
CREATE POLICY "Members can read community settings" ON public.community_settings FOR SELECT TO authenticated USING (true);
REVOKE SELECT ON public.community_settings FROM anon;