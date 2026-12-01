import { handleUpload } from '@vercel/blob/client';
import { currentUser, handleError, HttpError, requireRole, requireSameOrigin } from '../lib/server.js';

export default {
    async fetch(request) {
        try {
            if (request.method !== 'POST') throw new HttpError(405, 'Método no permitido.');
            const body = await request.json();
            const result = await handleUpload({
                request,
                body,
                onBeforeGenerateToken: async pathname => {
                    requireSameOrigin(request);
                    const user = await currentUser(request);
                    requireRole(user, ['master', 'administrador']);
                    if (!pathname.startsWith(`uploads/${user.user_id}/`) ||
                        !/^uploads\/[0-9a-f-]+\/[0-9a-f-]+$/i.test(pathname)) {
                        throw new HttpError(400, 'Ruta de archivo no válida.');
                    }
                    return {
                        allowedContentTypes: ['application/pdf', 'image/*', 'video/*'],
                        maximumSizeInBytes: 500 * 1024 * 1024,
                        addRandomSuffix: false
                    };
                }
            });
            return Response.json(result);
        } catch (error) {
            return handleError(error);
        }
    }
};
