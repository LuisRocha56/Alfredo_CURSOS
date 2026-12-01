import { createAuthClient } from '@neon/auth';

export const auth = createAuthClient(`${location.origin}/api/auth`);

export async function api(action, options = {}) {
    const url = new URL('/api/academy', location.origin);
    url.searchParams.set('action', action);
    if (options.id) url.searchParams.set('id', options.id);
    const response = await fetch(url, {
        method: options.body ? 'POST' : 'GET',
        headers: options.body ? { 'Content-Type': 'application/json' } : {},
        body: options.body ? JSON.stringify(options.body) : undefined
    });
    const result = await response.json();
    if (!response.ok) {
        if (response.status === 401) location.href = 'login.html';
        throw new Error(result.error || 'No se pudo completar la operación.');
    }
    return result;
}

export async function logout() {
    const { error } = await auth.signOut();
    if (error) throw new Error('No se pudo cerrar la sesión.');
    location.href = 'login.html';
}
