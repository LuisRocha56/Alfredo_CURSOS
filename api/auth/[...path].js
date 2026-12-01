import { handleAuthProxyRequest } from '@neon/auth/server';
import { authConfig, handleError, requireSameOrigin } from '../../lib/server.js';

const paths = new Set([
    'sign-in/email',
    'sign-up/email',
    'sign-out',
    'get-session',
    'email-otp/verify-email',
    'email-otp/send-verification-otp'
]);

export default {
    async fetch(request) {
        try {
            const path = new URL(request.url).pathname.replace(/^\/api\/auth\//, '').replace('--', '/');
            if (!paths.has(path)) return Response.json({ error: 'Ruta no disponible.' }, { status: 404 });
            if (request.method !== 'GET' && request.method !== 'POST') {
                return Response.json({ error: 'Método no permitido.' }, { status: 405 });
            }
            if (request.method === 'POST') requireSameOrigin(request);
            return await handleAuthProxyRequest({
                request,
                path,
                ...authConfig(),
                sameSite: 'strict'
            });
        } catch (error) {
            return handleError(error);
        }
    }
};
