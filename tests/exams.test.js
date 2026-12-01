import test from 'node:test';
import assert from 'node:assert/strict';
import academy from '../api/academy.js';
import { gradeExam, validateExam } from '../lib/exams.js';

const userId = 'c923a9a7-6c8c-4c79-bf09-d48c61a4cdd9';
const courseId = '22222222-2222-4222-8222-222222222222';
const moduleId = '33333333-3333-4333-8333-333333333333';
const examId = '44444444-4444-4444-8444-444444444444';
const questions = [{ question: '¿Qué opción es correcta?', options: ['A', 'B'], answer: 1 }];
process.env.NEON_AUTH_BASE_URL = 'https://auth.example.test';
process.env.NEON_AUTH_COOKIE_SECRET = 'test-secret-with-at-least-32-characters';
process.env.DATABASE_URL = 'postgresql://test:test@db.example.test/test';

let role = 'empleado';
let moduleCompleted = false;
let attempts = 0;
let passedAt = null;
let bestScore = null;
let lastSubmitQuery = '';
let hasExam = true;

function dbResponse(rows, types = {}) {
    const names = rows.length ? Object.keys(rows[0]) : [];
    return Response.json({
        fields: names.map(name => ({ name, dataTypeID: types[name] || 25 })),
        rows: rows.map(row => names.map(name => {
            const value = row[name];
            if (value === null) return null;
            if (types[name] === 16) return value ? 't' : 'f';
            if (types[name] === 3802) return JSON.stringify(value);
            return String(value);
        }))
    });
}

globalThis.fetch = async (url, options) => {
    if (String(url).startsWith('https://auth.example.test/')) {
        return Response.json({
            user: { id: userId, name: 'Persona de prueba', email: 'user@example.test', emailVerified: true },
            session: { id: 'session' }
        });
    }
    const { query, params } = JSON.parse(options.body);
    if (query.includes('RETURNING user_id, area, role, expires_at')) {
        return dbResponse([{ user_id: userId, area: null, role, expires_at: '2100-01-01T00:00:00Z' }]);
    }
    if (query.includes('SELECT id, title, description FROM public.academy_courses')) {
        return dbResponse([{ id: courseId, title: 'Curso de prueba', description: '' }]);
    }
    if (query.includes('SELECT m.id, m.title, m.content_type')) {
        return dbResponse([{
            id: moduleId, title: 'Módulo', content_type: 'text', text_content: 'Contenido',
            completed: moduleCompleted, completed_at: moduleCompleted ? '2026-01-02T10:00:00.000Z' : null
        }], { completed: 16 });
    }
    if (query.includes('SELECT e.id, e.module_id, e.passing_score')) {
        if (!hasExam) return dbResponse([]);
        return dbResponse([{
            id: examId, module_id: moduleId, passing_score: 70, attempts, best_score: bestScore, passed_at: passedAt
        }], { passing_score: 23, attempts: 23, best_score: 23 });
    }
    if (query.includes('SELECT e.id, e.passing_score, e.questions')) {
        return dbResponse([{
            id: examId, passing_score: 70, questions, attempts, passed_at: passedAt, ready: moduleCompleted
        }], { passing_score: 23, questions: 3802, attempts: 23, ready: 16 });
    }
    if (query.includes('INSERT INTO public.academy_exam_results')) {
        lastSubmitQuery = query;
        if (attempts >= 3 || passedAt) return dbResponse([]);
        const score = Number(params[2]);
        attempts++;
        bestScore = Math.max(bestScore ?? 0, score);
        if (score >= 70) passedAt = '2026-01-03T10:00:00.000Z';
        return dbResponse([{ attempts, best_score: bestScore, passed_at: passedAt }], { attempts: 23, best_score: 23 });
    }
    if (query.includes('DELETE FROM public.academy_exam_results')) {
        if (attempts !== 3 || passedAt) return dbResponse([]);
        attempts = 0;
        bestScore = null;
        return dbResponse([{ exam_id: examId }]);
    }
    throw new Error(`Unexpected database query: ${query}`);
};

function get(action, id) {
    return new Request(`https://academy.example.test/api/academy?action=${action}&id=${id}`);
}

function post(action, body) {
    return new Request(`https://academy.example.test/api/academy?action=${action}`, {
        method: 'POST',
        headers: { origin: 'https://academy.example.test', 'content-type': 'application/json' },
        body: JSON.stringify(body)
    });
}

test('validates exam definitions and calculates grades without trusting the client', () => {
    assert.deepEqual(validateExam({ passingScore: 70, questions }).questions, questions);
    assert.throws(() => validateExam({ passingScore: 101, questions }));
    assert.throws(() => validateExam({ passingScore: 70, questions: [{ ...questions[0], answer: 2 }] }));
    assert.equal(gradeExam(questions, [1]), 100);
    assert.equal(gradeExam(questions, [0]), 0);
    assert.throws(() => gradeExam(questions, [2]));
    assert.throws(() => gradeExam(questions, []));
});

test('requires completed content, hides answers, limits attempts and protects recovery', async () => {
    hasExam = true;
    moduleCompleted = false;
    attempts = 0;
    passedAt = null;
    bestScore = null;
    role = 'empleado';
    assert.equal((await academy.fetch(get('exam', examId))).status, 403);
    assert.equal((await academy.fetch(get('certificate', courseId))).status, 403);
    moduleCompleted = true;
    const response = await academy.fetch(get('exam', examId));
    assert.equal(response.status, 200);
    const exam = await response.json();
    assert.deepEqual(exam.questions, [{ question: questions[0].question, options: questions[0].options }]);
    assert.equal((await academy.fetch(post('submit-exam', { examId, answers: [9] }))).status, 400);
    assert.equal(attempts, 0);
    for (let count = 1; count <= 3; count++) {
        const result = await academy.fetch(post('submit-exam', { examId, answers: [0] }));
        assert.equal(result.status, 200);
        assert.equal((await result.json()).attempts, count);
    }
    assert.match(lastSubmitQuery, /academy_exam_results\.attempts < 3/);
    assert.match(lastSubmitQuery, /\$\d+::integer >= \$\d+::integer/);
    assert.equal((await academy.fetch(post('submit-exam', { examId, answers: [1] }))).status, 409);
    assert.equal((await academy.fetch(get('certificate', courseId))).status, 403);
    assert.equal((await academy.fetch(post('reset-exam', { userId, examId }))).status, 403);
    role = 'administrador';
    assert.equal((await academy.fetch(post('reset-exam', { userId, examId }))).status, 200);
    role = 'empleado';
    const passed = await academy.fetch(post('submit-exam', { examId, answers: [1] }));
    assert.equal((await passed.json()).score, 100);
    const certificate = await academy.fetch(get('certificate', courseId));
    assert.equal(certificate.status, 200);
    assert.deepEqual(await certificate.json(), {
        name: 'Persona de prueba', course: 'Curso de prueba', completedAt: '2026-01-03T10:00:00.000Z'
    });
});

test('existing courses without exams use the recorded module completion date', async () => {
    hasExam = false;
    moduleCompleted = true;
    const certificate = await academy.fetch(get('certificate', courseId));
    assert.equal(certificate.status, 200);
    assert.equal((await certificate.json()).completedAt, '2026-01-02T10:00:00.000Z');
    hasExam = true;
});
