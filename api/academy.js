import { randomUUID } from 'node:crypto';
import { del, head, issueSignedToken, presignUrl } from '@vercel/blob';
import { handleAuthRequest } from '@neon/auth/server';
import { authConfig, currentUser, database, handleError, HttpError, requireRole, requireSameOrigin } from '../lib/server.js';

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

async function manageableUser(sql, userId, masterId) {
    if (!uuid.test(userId || '') || userId === masterId) throw new HttpError(400, 'Usuario no válido.');
    const rows = await sql`
        SELECT u.id, COALESCE(p.role, 'empleado') AS role
        FROM neon_auth."user" u LEFT JOIN public.academy_profiles p ON p.user_id = u.id
        WHERE u.id = ${userId}
    `;
    if (!rows.length) throw new HttpError(404, 'No se encontró el usuario.');
    if (rows[0].role === 'master') throw new HttpError(403, 'No puedes modificar la cuenta master.');
    return rows[0];
}

async function adminAuth(request, path, body) {
    const upstreamRequest = new Request(new URL('/api/auth/admin', request.url), {
        method: 'POST',
        headers: {
            cookie: request.headers.get('cookie') || '',
            origin: new URL(request.url).origin,
            'content-type': 'application/json'
        },
        body: JSON.stringify(body)
    });
    const response = await handleAuthRequest(authConfig().baseUrl, upstreamRequest, `admin/${path}`);
    if (response.status === 401 || response.status === 403) {
        throw new HttpError(403, 'Tu cuenta master también necesita permisos de administrador en Neon Auth.');
    }
    if (!response.ok) {
        console.error('Neon Auth rechazó una operación administrativa:', path, response.status);
        throw new HttpError(502, 'Neon Auth no pudo completar la operación. Revisa la configuración y vuelve a intentar.');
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
                    SELECT u.id, u.name, u.email, u."emailVerified" AS verified,
                        COALESCE(u.banned, false) AS banned, p.area,
                        COALESCE(p.role, 'empleado') AS role,
                        COALESCE(p.expires_at, u."createdAt" + interval '365 days') AS expires_at
                    FROM neon_auth."user" u LEFT JOIN public.academy_profiles p ON p.user_id = u.id
                    ORDER BY u.name, u.email
                `;
                return Response.json(users, { headers: { 'Cache-Control': 'no-store' } });
            }

            if (request.method === 'GET' && action === 'user-progress') {
                requireRole(user, ['master']);
                const userId = url.searchParams.get('id');
                if (!uuid.test(userId || '')) throw new HttpError(400, 'Usuario no válido.');
                const progress = await sql`
                    SELECT c.id, c.title, count(m.id)::integer AS total,
                        count(p.module_id)::integer AS completed
                    FROM public.academy_courses c
                    LEFT JOIN public.academy_modules m ON m.course_id = c.id
                    LEFT JOIN public.academy_progress p ON p.module_id = m.id AND p.user_id = ${userId}
                    GROUP BY c.id ORDER BY c.title
                `;
                return Response.json(progress, { headers: { 'Cache-Control': 'no-store' } });
            }

            if (request.method === 'GET' && action === 'course-analytics') {
                requireRole(user, ['master', 'administrador']);
                const courseId = url.searchParams.get('id');
                if (!uuid.test(courseId || '')) throw new HttpError(400, 'Curso no válido.');

                const courses = await sql`
                    SELECT c.id, c.title, count(m.id)::integer AS total
                    FROM public.academy_courses c
                    LEFT JOIN public.academy_modules m ON m.course_id = c.id
                    WHERE c.id = ${courseId}
                    GROUP BY c.id
                `;
                if (!courses.length) throw new HttpError(404, 'No se encontró el curso.');

                const employees = await sql`
                    SELECT u.id, u.name, u.email, p.area,
                        COALESCE(u.banned, false) AS banned,
                        u."emailVerified" AS verified,
                        count(pr.module_id)::integer AS completed,
                        max(pr.completed_at) AS last_activity
                    FROM neon_auth."user" u
                    LEFT JOIN public.academy_profiles p ON p.user_id = u.id
                    LEFT JOIN public.academy_modules m ON m.course_id = ${courseId}
                    LEFT JOIN public.academy_progress pr ON pr.module_id = m.id AND pr.user_id = u.id
                    WHERE COALESCE(p.role, 'empleado') = 'empleado'
                    GROUP BY u.id, u.name, u.email, p.area, u.banned, u."emailVerified"
                    ORDER BY completed DESC, u.name ASC, u.email ASC
                `;

                return Response.json({
                    course: courses[0],
                    employees
                }, { headers: { 'Cache-Control': 'no-store' } });
            }

            if (request.method === 'POST' && ['password', 'suspension', 'expiration'].includes(action)) {
                requireRole(user, ['master']);
                const body = await bodyJson(request);
                if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Solicitud no válida.');
                const target = await manageableUser(sql, body.userId, user.user_id);
                if (action === 'password') {
                    if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
                        throw new HttpError(400, 'La contraseña debe tener entre 8 y 128 caracteres.');
                    }
                    await adminAuth(request, 'set-user-password', { userId: body.userId, newPassword: body.password });
                    try {
                        await adminAuth(request, 'revoke-user-sessions', { userId: body.userId });
                    } catch (error) {
                        console.error('No se pudieron revocar las sesiones tras cambiar la contraseña:', error);
                        throw new HttpError(502, 'La contraseña cambió, pero no se pudieron cerrar las sesiones anteriores.');
                    }
                } else if (action === 'suspension') {
                    if (typeof body.suspended !== 'boolean') throw new HttpError(400, 'Estado no válido.');
                    await adminAuth(request, body.suspended ? 'ban-user' : 'unban-user', { userId: body.userId });
                } else {
                    if (target.role !== 'empleado') throw new HttpError(400, 'La vigencia solo se aplica a empleados.');
                    const date = body.date;
                    const end = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
                        ? new Date(`${date}T23:59:59.999Z`) : new Date(NaN);
                    if (!Number.isFinite(end.getTime()) || end.toISOString().slice(0, 10) !== date) {
                        throw new HttpError(400, 'Fecha de vigencia no válida.');
                    }
                    const expiresAt = end.toISOString();
                    const rows = await sql`
                        INSERT INTO public.academy_profiles (user_id, created_at, expires_at)
                        SELECT id, "createdAt", ${expiresAt}::timestamptz FROM neon_auth."user" WHERE id = ${body.userId}
                        ON CONFLICT (user_id) DO UPDATE SET expires_at = EXCLUDED.expires_at
                        WHERE academy_profiles.role = 'empleado'
                        RETURNING user_id
                    `;
                    if (!rows.length) throw new HttpError(404, 'No se pudo actualizar la vigencia del usuario.');
                }
                return Response.json({ ok: true });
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