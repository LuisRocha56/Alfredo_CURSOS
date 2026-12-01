BEGIN;

CREATE TABLE IF NOT EXISTS public.academy_exams (
    id uuid PRIMARY KEY,
    course_id uuid NOT NULL REFERENCES public.academy_courses(id) ON DELETE CASCADE,
    module_id uuid REFERENCES public.academy_modules(id) ON DELETE CASCADE,
    passing_score integer NOT NULL CHECK (passing_score BETWEEN 1 AND 100),
    questions jsonb NOT NULL CHECK (jsonb_typeof(questions) = 'array')
);

CREATE UNIQUE INDEX IF NOT EXISTS academy_exams_module_unique
    ON public.academy_exams(module_id) WHERE module_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS academy_exams_final_unique
    ON public.academy_exams(course_id) WHERE module_id IS NULL;

CREATE TABLE IF NOT EXISTS public.academy_exam_results (
    user_id uuid NOT NULL REFERENCES public.academy_profiles(user_id) ON DELETE CASCADE,
    exam_id uuid NOT NULL REFERENCES public.academy_exams(id) ON DELETE CASCADE,
    attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 3),
    best_score integer NOT NULL CHECK (best_score BETWEEN 0 AND 100),
    passed_at timestamptz,
    last_attempt_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, exam_id)
);

COMMIT;
