CREATE UNIQUE INDEX IF NOT EXISTS academy_single_master
    ON public.academy_profiles (role)
    WHERE role = 'master';
