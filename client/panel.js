import { upload } from '@vercel/blob/client';
import { api, logout } from './common.js';

const element = id => document.getElementById(id);
let currentUser;

function text(tag, value, className) {
    const node = document.createElement(tag);
    node.textContent = value;
    node.className = className;
    return node;
}

async function renderCourses() {
    const courses = await api('courses');
    const container = element('courses');
    container.replaceChildren();
    let active = 0;
    let finished = 0;
    for (const course of courses) {
        const percent = course.total ? Math.round(course.completed / course.total * 100) : 0;
        const done = course.total > 0 && course.completed === course.total;
        if (done) finished++;
        else if (course.completed) active++;
        const row = document.createElement('tr');
        row.className = 'bg-darkbg';
        const courseCell = document.createElement('td');
        courseCell.className = 'px-5 py-4';
        courseCell.append(text('h3', course.title, 'font-tech font-semibold text-gray-100'),
            text('p', course.description, 'text-xs text-gray-400 mt-1'));
        const modulesCell = text('td', `${course.completed} de ${course.total}`, 'px-5 py-4 text-gray-300 whitespace-nowrap');
        const progressCell = document.createElement('td');
        progressCell.className = 'px-5 py-4 min-w-[140px]';
        const bar = document.createElement('progress');
        bar.max = 100;
        bar.value = percent;
        bar.className = 'block w-full h-1.5 mt-2 accent-cyan-400';
        bar.setAttribute('aria-label', `Progreso de ${course.title}`);
        progressCell.append(text('span', `${percent}%`, 'text-xs text-gray-300'), bar);
        const statusCell = document.createElement('td');
        statusCell.className = 'px-5 py-4 whitespace-nowrap';
        statusCell.append(text('span', done ? 'Completado' : course.completed ? 'En progreso' : 'Pendiente',
            `inline-block rounded px-2 py-1 text-xs ${done ? 'bg-emerald-900/40 text-emerald-300' : course.completed ? 'bg-cyan-900/40 text-cyan-300' : 'bg-bordercolor text-gray-300'}`));
        const actionCell = document.createElement('td');
        actionCell.className = 'px-5 py-4 whitespace-nowrap';
        const link = text('a', done ? 'Repasar curso →' : course.completed ? 'Continuar →' : 'Iniciar →', 'text-xs font-semibold text-accent hover:underline');
        link.href = `curso.html?id=${encodeURIComponent(course.id)}`;
        link.setAttribute('aria-label', `${link.textContent.replace(' →', '')}: ${course.title}`);
        actionCell.append(link);
        row.append(courseCell, modulesCell, progressCell, statusCell, actionCell);
        container.append(row);
    }
    element('total-courses').textContent = courses.length;
    element('in-progress-courses').textContent = active;
    element('completed-courses').textContent = finished;
    element('courses-message').textContent = courses.length ? 'En pantallas pequeñas, desliza la tabla para ver más.' : 'Todavía no hay cursos disponibles.';
}

async function renderUsers() {
    const users = await api('users');
    const container = element('users');
    container.replaceChildren();
    for (const user of users) {
        const row = document.createElement('div');
        row.className = 'flex flex-wrap items-center justify-between gap-3 border-t border-bordercolor pt-3';
        const details = document.createElement('div');
        details.append(text('p', user.name, 'text-sm font-semibold'), text('p', user.email, 'text-xs text-gray-400 mt-1'));
        row.append(details);
        if (user.role === 'master') {
            row.append(text('span', 'Master', 'text-xs text-accent'));
        } else {
            const select = document.createElement('select');
            select.className = 'bg-darkbg border border-bordercolor rounded px-3 py-2 text-sm';
            select.setAttribute('aria-label', `Rol de ${user.name}`);
            for (const role of ['empleado', 'administrador']) select.add(new Option(role === 'empleado' ? 'Empleado' : 'Administrador', role));
            select.value = user.role;
            select.addEventListener('change', async () => {
                select.disabled = true;
                element('users-message').textContent = 'Guardando rol...';
                try {
                    await api('role', { body: { userId: user.id, role: select.value } });
                    user.role = select.value;
                    element('users-message').textContent = 'Rol actualizado.';
                } catch (error) {
                    select.value = user.role;
                    element('users-message').textContent = error.message;
                } finally {
                    select.disabled = false;
                }
            });
            row.append(select);
        }
        container.append(row);
    }
}

element('course-form').addEventListener('submit', async event => {
    event.preventDefault();
    const files = Array.from(element('course-files').files);
    const message = element('course-message');
    const title = element('course-title').value.trim();
    if (!title) {
        message.textContent = 'Ingresa un título para el curso.';
        return;
    }
    if (!files.length || files.length > 30 || files.some(file =>
        (!file.type.startsWith('image/') && !file.type.startsWith('video/') && file.type !== 'application/pdf') ||
        file.size > 500 * 1024 * 1024 || file.name.length > 255)) {
        message.textContent = 'Selecciona hasta 30 archivos PDF, imágenes o videos de máximo 500 MB cada uno.';
        return;
    }
    const button = event.currentTarget.querySelector('button');
    button.disabled = true;
    const keys = [];
    let creationStarted = false;
    let courseSaved = false;
    try {
        const modules = [];
        for (const [index, file] of files.entries()) {
            message.textContent = `Subiendo archivo ${index + 1} de ${files.length}...`;
            const key = `uploads/${currentUser.user_id}/${crypto.randomUUID()}`;
            keys.push(key);
            const blob = await upload(key, file, {
                access: 'private',
                contentType: file.type,
                multipart: file.size > 10 * 1024 * 1024,
                handleUploadUrl: '/api/upload'
            });
            modules.push({ key: blob.pathname, title: file.name, type: file.type });
        }
        creationStarted = true;
        await api('create', { body: {
            title,
            description: element('course-description').value.trim(),
            modules
        } });
        courseSaved = true;
        event.target.reset();
        message.textContent = 'Curso guardado.';
        await renderCourses();
    } catch (error) {
        message.textContent = courseSaved
            ? `Curso guardado, pero no se pudo actualizar la lista: ${error.message}`
            : `No se pudo confirmar el curso: ${error.message}`;
        if (creationStarted && !courseSaved) {
            message.textContent += ' Comprueba si el curso se guardó antes de reintentar; pueden quedar archivos sin usar.';
        } else if (!creationStarted && keys.length) {
            try {
                await api('cleanup', { body: { keys } });
            } catch (cleanupError) {
                message.textContent += ` No se pudieron limpiar los archivos temporales: ${cleanupError.message}`;
            }
        }
    } finally {
        button.disabled = false;
    }
});

element('logout').addEventListener('click', async () => {
    try { await logout(); } catch (error) { element('page-error').textContent = error.message; }
});

async function start() {
    try {
        currentUser = await api('me');
        const pending = sessionStorage.getItem('academy_pending_area');
        if (pending) {
            const data = JSON.parse(pending);
            if (data.email === currentUser.email.toLowerCase() && !currentUser.area) {
                await api('area', { body: { area: data.area } });
                currentUser.area = data.area;
            }
            sessionStorage.removeItem('academy_pending_area');
        }
        element('welcome-title').textContent = `Hola, ${currentUser.name}`;
        element('role-badge').textContent = `${currentUser.role === 'master' ? 'Master' : currentUser.role === 'administrador' ? 'Administrador' : 'Empleado'}${currentUser.area ? ` · ${currentUser.area}` : ''}`;
        element('user-avatar').textContent = currentUser.name.trim().split(/\s+/).map(part => part[0]).join('').substring(0, 2).toUpperCase();
        const days = Math.ceil((new Date(currentUser.expires_at) - Date.now()) / 86400000);
        element('expiration-text').textContent = `${days} días restantes`;
        element('license-days').textContent = days;
        if (['master', 'administrador'].includes(currentUser.role)) element('admin-panel').classList.remove('hidden');
        await renderCourses();
        if (currentUser.role === 'master') {
            element('users-panel').classList.remove('hidden');
            await renderUsers();
        }
    } catch (error) {
        element('page-error').textContent = error.message;
    }
}

start();
