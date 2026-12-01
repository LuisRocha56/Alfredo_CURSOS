import test from 'node:test';
import assert from 'node:assert/strict';
import academy from '../api/academy.js';

const userId = 'c923a9a7-6c8c-4c79-bf09-d48c61a4cdd9';
const otherId = '092a4e97-7837-44d1-ae8d-4c0853a99aa6';
process.env.NEON_AUTH_BASE_URL = 'https://auth.example.test';
process.env.NEON_AUTH_COOKIE_SECRET = 'test-secret-with-at-least-32-characters';
process.env.DATABASE_URL = 'postgresql://test:test@db.example.test/test';

let role = 'empleado';
let verified = true;
let expired = false;
let queries = [];

globalThis.fetch = async (url, options) => {
    if (String(url).startsWith('https://auth.example.test/')) {
        return Response.json({
            user: { id: userId, name: 'Usuario', email: 'user@example.test', emailVerified: verified },
            session: { id: 'session' }
        });
    }
    const body = JSON.parse(options.body);
    queries.push(body.query);
    if (body.query.includes('INSERT INTO public.academy_profiles')) {
        return Response.json({
            fields: ['user_id', 'area', 'role', 'expires_at'].map(name => ({ name, dataTypeID: 25 })),
            rows: [[userId, null, role, expired ? '2000-01-01T00:00:00Z' : '2100-01-01T00:00:00Z']]
        });
    }
    throw new Error('Unexpected database query');
};

function request(action, body, origin = 'https://academy.example.test') {
    return new Request(`https://academy.example.test/api/academy?action=${action}`, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify(body)
    });
}

test('only master can change roles and employees cannot create courses', async () => {
    role = 'empleado';
    queries = [];
    assert.equal((await academy.fetch(request('role', { userId: otherId, role: 'administrador' }))).status, 403);
    assert.equal((await academy.fetch(request('create', { title: 'Curso', description: '', modules: [] }))).status, 403);
    assert.equal(queries.length, 2);
    role = 'administrador';
    assert.equal((await academy.fetch(request('role', { userId: otherId, role: 'administrador' }))).status, 403);
    role = 'master';
    assert.equal((await academy.fetch(request('role', { userId: otherId, role: 'master' }))).status, 400);
    assert.equal((await academy.fetch(request('role', { userId, role: 'empleado' }))).status, 400);
});

test('rejects cross-origin requests, unverified users and expired access', async () => {
    assert.equal((await academy.fetch(request('role', {}, 'https://other.example.test'))).status, 403);
    verified = false;
    assert.equal((await academy.fetch(request('role', {}))).status, 401);
    verified = true;
    expired = true;
    assert.equal((await academy.fetch(request('role', {}))).status, 403);
    expired = false;
});
