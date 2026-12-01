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
let targetRole = 'empleado';
let adminCalls = [];
let adminStatus = 200;

globalThis.fetch = async (url, options) => {
    if (String(url).startsWith('https://auth.example.test/')) {
        if (String(url).includes('/admin/')) {
            adminCalls.push({ path: new URL(url).pathname, body: JSON.parse(options.body), cookie: options.headers.get('cookie') });
            return Response.json({ ok: true }, { status: adminStatus });
        }
        return Response.json({
            user: { id: userId, name: 'Usuario', email: 'user@example.test', emailVerified: verified },
            session: { id: 'session' }
        });
    }
    const body = JSON.parse(options.body);
    queries.push(body.query);
    if (body.query.includes('RETURNING user_id, area, role, expires_at')) {
        return Response.json({
            fields: ['user_id', 'area', 'role', 'expires_at'].map(name => ({ name, dataTypeID: 25 })),
            rows: [[userId, null, role, expired ? '2000-01-01T00:00:00Z' : '2100-01-01T00:00:00Z']]
        });
    }
    if (body.query.includes('SELECT u.id, COALESCE(p.role')) {
        return Response.json({
            fields: ['id', 'role'].map(name => ({ name, dataTypeID: 25 })),
            rows: [[otherId, targetRole]]
        });
    }
    if (body.query.includes('INSERT INTO public.academy_profiles')) {
        return Response.json({ fields: [{ name: 'user_id', dataTypeID: 25 }], rows: [[otherId]] });
    }
    throw new Error('Unexpected database query');
};

function request(action, body, origin = 'https://academy.example.test') {
    return new Request(`https://academy.example.test/api/academy?action=${action}`, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json', cookie: '__Secure-neon-auth.session_token=test' },
        body: JSON.stringify(body)
    });
}

test('only master may manage passwords, suspensions, expiration and progress', async () => {
        role = 'administrador';
        for (const action of ['password', 'suspension', 'expiration']) {
            assert.equal((await academy.fetch(request(action, { userId: otherId }))).status, 403);
        }
        assert.equal((await academy.fetch(new Request(`https://academy.example.test/api/academy?action=user-progress&id=${otherId}`))).status, 403);
        role = 'master';
        targetRole = 'master';
        assert.equal((await academy.fetch(request('password', { userId: otherId, password: 'strongpassword' }))).status, 403);
        targetRole = 'empleado';
        assert.equal((await academy.fetch(request('expiration', { userId: otherId, date: '2026-02-31' }))).status, 400);
        assert.equal((await academy.fetch(request('expiration', { userId: otherId, date: '2026-12-31' }))).status, 200);
        assert.equal((await academy.fetch(request('password', { userId: userId, password: 'strongpassword' }))).status, 400);
});

test('master password changes use Neon Auth and revoke existing sessions', async () => {
        role = 'master';
        targetRole = 'empleado';
        adminCalls = [];
        assert.equal((await academy.fetch(request('password', { userId: otherId, password: 'strongpassword' }))).status, 200);
        assert.deepEqual(adminCalls.map(call => call.path), ['/admin/set-user-password', '/admin/revoke-user-sessions']);
        assert.equal(adminCalls[0].body.newPassword, 'strongpassword');
        assert.match(adminCalls[0].cookie, /session_token=test/);
        adminStatus = 403;
        assert.equal((await academy.fetch(request('suspension', { userId: otherId, suspended: true }))).status, 403);
        adminStatus = 200;
});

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
    role = 'empleado';
    assert.equal((await academy.fetch(request('role', {}))).status, 403);
    expired = false;
});

test('only employee access expires', async () => {
    expired = true;
    for (const [userRole, status] of [['empleado', 403], ['administrador', 200], ['master', 200]]) {
        role = userRole;
        const response = await academy.fetch(new Request('https://academy.example.test/api/academy?action=me'));
        assert.equal(response.status, status, userRole);
    }
    expired = false;
});

test('expiration may only be changed for employees', async () => {
    role = 'master';
    targetRole = 'administrador';
    assert.equal((await academy.fetch(request('expiration', { userId: otherId, date: '2030-01-01' }))).status, 400);
    targetRole = 'empleado';
    assert.equal((await academy.fetch(request('expiration', { userId: otherId, date: '2030-01-01' }))).status, 200);
});
