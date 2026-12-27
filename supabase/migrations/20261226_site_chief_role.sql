-- EMİ İSG DENETİM: Şantiye şefi rolü ve tüm proje/firma denetim yetkisi
-- Bu migration mevcut kayıtları silmez; profiles.role kontrolünü genişletir
-- ve inspection_records RLS politikalarını operatör rolleri için günceller.

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('admin','inspector','site_chief','viewer'));

CREATE OR REPLACE FUNCTION public.is_active_emi_user()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_inspections()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND active = TRUE
      AND role IN ('admin','inspector','site_chief')
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_active_emi_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_inspections() TO authenticated;

ALTER TABLE public.inspection_records ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE
ON public.inspection_records TO authenticated;

DROP POLICY IF EXISTS "Active users can read inspections"
ON public.inspection_records;
CREATE POLICY "Active users can read inspections"
ON public.inspection_records
FOR SELECT TO authenticated
USING (public.is_active_emi_user());

DROP POLICY IF EXISTS "Active users can insert own inspections"
ON public.inspection_records;
CREATE POLICY "Active operators can insert own inspections"
ON public.inspection_records
FOR INSERT TO authenticated
WITH CHECK (
  public.can_manage_inspections()
  AND created_by = auth.uid()
);

DROP POLICY IF EXISTS "Active operators can insert own inspections"
ON public.inspection_records;
CREATE POLICY "Active operators can insert own inspections"
ON public.inspection_records
FOR INSERT TO authenticated
WITH CHECK (
  public.can_manage_inspections()
  AND created_by = auth.uid()
);

DROP POLICY IF EXISTS "Owners and admins can update inspections"
ON public.inspection_records;
DROP POLICY IF EXISTS "Inspection operators can update inspections"
ON public.inspection_records;
CREATE POLICY "Inspection operators can update inspections"
ON public.inspection_records
FOR UPDATE TO authenticated
USING (public.can_manage_inspections())
WITH CHECK (public.can_manage_inspections());

DROP POLICY IF EXISTS "Admins can delete inspections"
ON public.inspection_records;
CREATE POLICY "Admins can delete inspections"
ON public.inspection_records
FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND active = TRUE AND role = 'admin'
  )
);
