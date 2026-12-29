-- Ortak denetim için aktif uzman ve şantiye şefi seçim listesi.
-- Kullanıcılara yalnızca gerekli profil kolonları açılır; e-posta alanı açılmaz.
GRANT SELECT (id, full_name, role, active) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.can_view_eligible_inspection_users()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND active = TRUE
      AND role IN ('admin', 'inspector', 'site_chief')
  );
$$;
GRANT EXECUTE ON FUNCTION public.can_view_eligible_inspection_users() TO authenticated;

DROP POLICY IF EXISTS "Active operators can view eligible inspection users" ON public.profiles;
CREATE POLICY "Active operators can view eligible inspection users"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  active = TRUE
  AND role IN ('inspector', 'site_chief')
  AND public.can_view_eligible_inspection_users()
);
