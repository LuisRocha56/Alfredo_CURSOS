import { neon } from '@neondatabase/serverless';
import { handleAuthRequest } from '@neon/auth/server';

export class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

export function database() {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL no está configurada.');
    return neon(process.env.DATABASE_URL);
}

export function authConfig() {
    const baseUrl = process.env.NEON_AUTH_BASE_URL;
    const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;
    if (!baseUrl || !cookieSecret || cookieSecret.length < 32) {
        throw new Error('Neon Auth no está configurado correctamente.');
    }
    return { baseUrl: baseUrl.replace(/\/$/, ''), cookieSecret };
}

export function requireSameOrigin(request) {
    const origin = request.headers.get('origin');
    if (!origin || origin !== new URL(request.url).origin) {
        throw new HttpError(403, 'Origen de la solicitud no permitido.');
    }
}

export async function currentUser(request) {
    const { baseUrl } = authConfig();
    const sessionRequest = new Request(request.url, {
        headers: { cookie: request.headers.get('cookie') || '', origin: new URL(request.url).origin }
    });
    const response = await handleAuthRequest(baseUrl, sessionRequest, 'get-session');
    if (!response.ok) throw new Error(`Neon Auth respondió con estado ${response.status}.`);
    const session = await response.json();
    if (!session?.user?.id || !session.session || session.user.emailVerified !== true || session.user.banned) {
        throw new HttpError(401, 'Inicia sesión con una cuenta verificada.');
    }
    const sql = database();
    const profiles = await sql`
        INSERT INTO public.academy_profiles (user_id, created_at, expires_at)
        SELECT id, "createdAt", "createdAt" + interval '365 days'
        FROM neon_auth."user"
        WHERE id = ${session.user.id} AND "emailVerified" = true AND COALESCE(banned, false) = false
        ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
        RETURNING user_id, area, role, expires_at
    `;
    if (!profiles.length) throw new HttpError(403, 'La cuenta no está disponible.');
    const profile = profiles[0];
    if (profile.role === 'empleado' && new Date(profile.expires_at).getTime() <= Date.now()) {
        throw new HttpError(403, 'Tu acceso ha caducado.');
    }
    return { ...profile, name: session.user.name, email: session.user.email };
}

export function requireRole(user, roles) {
    if (!roles.includes(user.role)) throw new HttpError(403, 'No tienes permiso para realizar esta acción.');
}

export function handleError(error) {
    if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
    console.error('Error de la plataforma:', error);
    return Response.json({ error: 'No se pudo completar la operación. Inténtalo más tarde.' }, { status: 500 });
}
