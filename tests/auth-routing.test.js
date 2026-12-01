import test from 'node:test';
import assert from 'node:assert/strict';
import auth from '../api/auth/[...path].js';

process.env.NEON_AUTH_BASE_URL = 'https://auth.example.test';
process.env.NEON_AUTH_COOKIE_SECRET = 'test-secret-with-at-least-32-characters';

test('forwards original and rewritten authentication paths', async () => {
    const calls = [];
    globalThis.fetch = async url => {
        calls.push(new URL(url).pathname);
        return Response.json({ ok: true });
    };
    for (const path of ['sign-up/email', 'sign-up--email', 'email-otp--verify-email']) {
        const request = new Request(`https://academy.example.test/api/auth/${path}`, {
            method: 'POST',
            headers: { origin: 'https://academy.example.test', 'content-type': 'application/json' },
            body: '{}'
        });
        assert.equal((await auth.fetch(request)).status, 200);
    }
    assert.deepEqual(calls, ['/sign-up/email', '/sign-up/email', '/email-otp/verify-email']);
});

test('rejects unknown rewritten authentication paths', async () => {
    const response = await auth.fetch(new Request('https://academy.example.test/api/auth/admin--set-role'));
    assert.equal(response.status, 404);
});
