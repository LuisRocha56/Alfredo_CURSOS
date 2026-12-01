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

COMMIT;
