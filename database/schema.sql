BEGIN;

CREATE TABLE public.academy_profiles (
    user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
    area text,
    role text NOT NULL DEFAULT 'empleado'
        CHECK (role IN ('master', 'administrador', 'empleado')),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '365 days')
);

CREATE TABLE public.academy_courses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL CHECK (length(trim(title)) > 0),
    description text NOT NULL DEFAULT '',
    created_by uuid REFERENCES public.academy_profiles(user_id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.academy_modules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id uuid NOT NULL REFERENCES public.academy_courses(id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position >= 0),
    title text NOT NULL CHECK (length(trim(title)) > 0),
    content_type text NOT NULL,
    text_content text,
    storage_key text,
    UNIQUE (course_id, position),
    CHECK (
        (content_type = 'text' AND text_content IS NOT NULL AND storage_key IS NULL)
        OR
        ((content_type = 'application/pdf' OR content_type LIKE 'image/%' OR content_type LIKE 'video/%')
            AND text_content IS NULL AND storage_key IS NOT NULL)
    )
);

CREATE TABLE public.academy_progress (
    user_id uuid NOT NULL REFERENCES public.academy_profiles(user_id) ON DELETE CASCADE,
    module_id uuid NOT NULL REFERENCES public.academy_modules(id) ON DELETE CASCADE,
    completed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, module_id)
);

CREATE TABLE public.academy_exams (
    id uuid PRIMARY KEY,
    course_id uuid NOT NULL REFERENCES public.academy_courses(id) ON DELETE CASCADE,
    module_id uuid REFERENCES public.academy_modules(id) ON DELETE CASCADE,
    passing_score integer NOT NULL CHECK (passing_score BETWEEN 1 AND 100),
    questions jsonb NOT NULL CHECK (jsonb_typeof(questions) = 'array')
);

CREATE UNIQUE INDEX academy_exams_module_unique
    ON public.academy_exams(module_id) WHERE module_id IS NOT NULL;
CREATE UNIQUE INDEX academy_exams_final_unique
    ON public.academy_exams(course_id) WHERE module_id IS NULL;

CREATE TABLE public.academy_exam_results (
    user_id uuid NOT NULL REFERENCES public.academy_profiles(user_id) ON DELETE CASCADE,
    exam_id uuid NOT NULL REFERENCES public.academy_exams(id) ON DELETE CASCADE,
    attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 3),
    best_score integer NOT NULL CHECK (best_score BETWEEN 0 AND 100),
    passed_at timestamptz,
    last_attempt_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, exam_id)
);

COMMIT;
