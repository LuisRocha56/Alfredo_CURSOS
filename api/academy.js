import { randomUUID } from 'node:crypto';
import { del, head, issueSignedToken, presignUrl } from '@vercel/blob';
import { currentUser, database, handleError, HttpError, requireRole, requireSameOrigin } from '../lib/server.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedType = type => type === 'application/pdf' || type.startsWith('image/') || type.startsWith('video/');

function validKey(key, userId) {
    return typeof key === 'string' && key.startsWith(`uploads/${userId}/`) && uuid.test(key.slice(`uploads/${userId}/`.length));
}

async function bodyJson(request) {
    try {
        return await request.json();
    } catch (error) {
        if (error instanceof SyntaxError) throw new HttpError(400, 'La solicitud no es válida.');
        throw error;
    }
}

export default {
    async fetch(request) {
        try {
            const url = new URL(request.url);
            const action = url.searchParams.get('action');
            if (request.method !== 'GET' && request.method !== 'POST') throw new HttpError(405, 'Método no permitido.');
            if (request.method === 'POST') requireSameOrigin(request);
            const user = await currentUser(request);
            const sql = database();

            if (request.method === 'GET' && action === 'me') return Response.json(user, { headers: { 'Cache-Control': 'no-store' } });

            if (request.method === 'POST' && action === 'area') {
                const { area } = await bodyJson(request);
                if (typeof area !== 'string' || !area.trim() || area.length > 100) throw new HttpError(400, 'Ingresa un área válida.');
                await sql`UPDATE public.academy_profiles SET area = ${area.trim()} WHERE user_id = ${user.user_id}`;
                return Response.json({ ok: true });
            }

            if (request.method === 'GET' && action === 'users') {
                requireRole(user, ['master']);
                const users = await sql`
                    SELECT u.id, u.name, u.email, COALESCE(p.role, 'empleado') AS role
                    FROM neon_auth."user" u LEFT JOIN public.academy_profiles p ON p.user_id = u.id
                    WHERE u."emailVerified" = true AND COALESCE(u.banned, false) = false
                    ORDER BY u.name, u.email
                `;
                return Response.json(users, { headers: { 'Cache-Control': 'no-store' } });
            }

            if (request.method === 'POST' && action === 'role') {
                requireRole(user, ['master']);
                const { userId, role } = await bodyJson(request);
                if (!uuid.test(userId || '') || !['empleado', 'administrador'].includes(role) || userId === user.user_id) {
                    throw new HttpError(400, 'La asignación de rol no es válida.');
                }
                const rows = await sql`
                    INSERT INTO public.academy_profiles (user_id, role, created_at, expires_at)
                    SELECT id, ${role}, "createdAt", "createdAt" + interval '365 days'
                    FROM neon_auth."user"
                    WHERE id = ${userId} AND "emailVerified" = true AND COALESCE(banned, false) = false
                    ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role
                    WHERE academy_profiles.role <> 'master'
                    RETURNING user_id
                `;
                if (!rows.length) throw new HttpError(404, 'No se encontró una cuenta verificada que pueda modificarse.');
                return Response.json({ ok: true });
            }

            if (request.method === 'GET' && action === 'courses') {
                const courses = await sql`
                    SELECT c.id, c.title, c.description, count(m.id)::integer AS total,
                        count(p.module_id)::integer AS completed
                    FROM public.academy_courses c
                    LEFT JOIN public.academy_modules m ON m.course_id = c.id
                    LEFT JOIN public.academy_progress p ON p.module_id = m.id AND p.user_id = ${user.user_id}
                    GROUP BY c.id ORDER BY c.created_at DESC
                `;
                return Response.json(courses, { headers: { 'Cache-Control': 'no-store' } });
            }

            if (request.method === 'GET' && action === 'course') {
                const id = url.searchParams.get('id');
                if (!uuid.test(id || '')) throw new HttpError(400, 'Curso no válido.');
                const courses = await sql`SELECT id, title, description FROM public.academy_courses WHERE id = ${id}`;
                if (!courses.length) throw new HttpError(404, 'No se encontró el curso.');
                const modules = await sql`
                    SELECT m.id, m.title, m.content_type, m.text_content,
                        (p.module_id IS NOT NULL) AS completed
                    FROM public.academy_modules m
                    LEFT JOIN public.academy_progress p ON p.module_id = m.id AND p.user_id = ${user.user_id}
                    WHERE m.course_id = ${id} ORDER BY m.position
                `;
                return Response.json({ ...courses[0], modules }, { headers: { 'Cache-Control': 'no-store' } });
            }

            if (request.method === 'POST' && action === 'complete') {
                const { moduleId } = await bodyJson(request);
                if (!uuid.test(moduleId || '')) throw new HttpError(400, 'Módulo no válido.');
                const result = await sql`
                    INSERT INTO public.academy_progress (user_id, module_id)
                    SELECT ${user.user_id}, id FROM public.academy_modules WHERE id = ${moduleId}
                    ON CONFLICT (user_id, module_id) DO UPDATE SET module_id = EXCLUDED.module_id
                    RETURNING module_id
                `;
                if (!result.length) throw new HttpError(404, 'No se encontró el módulo.');
                return Response.json({ ok: true });
            }

            if (request.method === 'GET' && action === 'file') {
                const id = url.searchParams.get('id');
                if (!uuid.test(id || '')) throw new HttpError(400, 'Módulo no válido.');
                const modules = await sql`SELECT storage_key FROM public.academy_modules WHERE id = ${id}`;
                if (!modules.length || !modules[0].storage_key) throw new HttpError(404, 'No se encontró el archivo.');
                const pathname = modules[0].storage_key;
                const validUntil = Date.now() + 60 * 60 * 1000;
                const token = await issueSignedToken({ pathname, operations: ['get'], validUntil });
                const { presignedUrl } = await presignUrl(token, { pathname, operation: 'get', access: 'private', validUntil });
                return Response.json({ url: presignedUrl }, { headers: { 'Cache-Control': 'no-store' } });
            }

            if (request.method === 'POST' && action === 'create') {
                requireRole(user, ['master', 'administrador']);
                const { title, description, modules } = await bodyJson(request);
                if (typeof title !== 'string' || !title.trim() || title.length > 120 ||
                    typeof description !== 'string' || description.length > 240 ||
                    !Array.isArray(modules) || !modules.length || modules.length > 30) {
                    throw new HttpError(400, 'Revisa el título, descripción y archivos del curso.');
                }
                const keys = new Set();
                for (const module of modules) {
                    if (!module || typeof module.title !== 'string' || !module.title.trim() || module.title.length > 255 ||
                        typeof module.type !== 'string' || !allowedType(module.type) ||
                        !validKey(module.key, user.user_id) || keys.has(module.key)) {
                        throw new HttpError(400, 'Uno de los archivos no es válido.');
                    }
                    keys.add(module.key);
                    const metadata = await head(module.key);
                    if (metadata.contentType !== module.type) throw new HttpError(400, 'El tipo de archivo no coincide.');
                }
                const courseId = randomUUID();
                await sql.transaction([
                    sql`INSERT INTO public.academy_courses (id, title, description, created_by)
                        VALUES (${courseId}, ${title.trim()}, ${description.trim()}, ${user.user_id})`,
                    ...modules.map((module, index) => sql`
                        INSERT INTO public.academy_modules (course_id, position, title, content_type, storage_key)
                        VALUES (${courseId}, ${index}, ${module.title.trim()}, ${module.type}, ${module.key})
                    `)
                ]);
                return Response.json({ id: courseId }, { status: 201 });
            }

            if (request.method === 'POST' && action === 'cleanup') {
                requireRole(user, ['master', 'administrador']);
                const { keys } = await bodyJson(request);
                if (!Array.isArray(keys) || keys.length > 30 || keys.some(key => !validKey(key, user.user_id))) {
                    throw new HttpError(400, 'Archivos no válidos.');
                }
                for (const key of keys) {
                    const used = await sql`SELECT 1 FROM public.academy_modules WHERE storage_key = ${key}`;
                    if (!used.length) await del(key);
                }
                return Response.json({ ok: true });
            }
            throw new HttpError(404, 'Operación no disponible.');
        } catch (error) {
            return handleError(error);
        }
    }
};
