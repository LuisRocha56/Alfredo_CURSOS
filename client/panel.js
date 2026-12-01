import { upload } from '@vercel/blob/client';
import { api, logout } from './common.js';

const element = id => document.getElementById(id);
let currentUser;
let analyticsData = null;
let analyticsRequest = 0;

function text(tag, value, className) {
    const node = document.createElement(tag);
    node.textContent = value;
    node.className = className;
    return node;
}

function progressPercentage(completed, total) {
    if (total <= 0 || completed <= 0) return 0;
    if (completed >= total) return 100;
    return Math.max(1, Math.min(99, Math.round(completed / total * 100)));
}

function populateAnalyticsSelect(courses) {
    const select = element('analytics-course-select');
    if (!select) return;
    const previous = select.value;
    select.replaceChildren();

    if (!courses.length) {
        select.add(new Option('No hay cursos creados', ''));
        select.disabled = true;
        return;
    }

    select.disabled = false;
    for (const course of courses) {
        select.add(new Option(`${course.title} (${course.total} módulos)`, course.id));
    }

    if (previous && courses.some(c => c.id === previous)) {
        select.value = previous;
    } else {
        select.value = courses[0].id;
    }
}

function renderAnalyticsRows() {
    const container = element('analytics-list');
    const message = element('analytics-message');
    if (!analyticsData) return;
    container.replaceChildren();

    if (!analyticsData.employees.length) {
        message.textContent = 'No hay empleados registrados para mostrar.';
        return;
    }

    const query = element('analytics-search').value.trim().toLowerCase();
    const statusFilter = element('analytics-status-filter').value;
    const totalModules = analyticsData.course.total || 0;

    const filtered = analyticsData.employees.filter(emp => {
        const pct = progressPercentage(emp.completed, totalModules);
        if (statusFilter === 'completed' && pct !== 100) return false;
        if (statusFilter === 'progress' && (pct === 0 || pct === 100)) return false;
        if (statusFilter === 'pending' && pct !== 0) return false;

        if (!query) return true;
        const haystack = `${emp.name || ''} ${emp.email || ''} ${emp.area || ''}`.toLowerCase();
        return haystack.includes(query);
    });

    if (!filtered.length) {
        message.textContent = 'Ningún colaborador coincide con los filtros actuales.';
        return;
    }

    message.textContent = `Mostrando ${filtered.length} de ${analyticsData.employees.length} colaboradores.`;

    for (const emp of filtered) {
        const pct = progressPercentage(emp.completed, totalModules);
        const row = document.createElement('div');
        row.className = 'p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-cardbg/60 transition-colors';

        const info = document.createElement('div');
        info.className = 'min-w-0';

        const topLine = document.createElement('div');
        topLine.className = 'flex flex-wrap items-center gap-2';
        topLine.append(
            text('span', emp.name || 'Sin nombre', 'font-medium text-sm text-gray-100 truncate'),
            text('span', emp.area || 'Sin área', 'text-[11px] font-mono px-2 py-0.5 rounded border border-bordercolor text-gray-400')
        );
        if (emp.banned) {
            topLine.append(text('span', 'Suspendido', 'text-[11px] font-mono px-2 py-0.5 rounded bg-red-900/40 text-red-300'));
        }

        const subText = emp.last_activity
            ? `${emp.email} · Última actividad: ${new Date(emp.last_activity).toLocaleDateString('es-MX')}`
            : `${emp.email} · Sin actividad registrada`;

        info.append(topLine, text('p', subText, 'text-xs font-mono text-gray-400 mt-1 truncate'));

        const progressWrap = document.createElement('div');
        progressWrap.className = 'w-full sm:w-64 shrink-0 space-y-1.5';

        const labels = document.createElement('div');
        labels.className = 'flex justify-between text-xs font-mono';
        labels.append(
            text('span', `${emp.completed} de ${totalModules} módulos`, 'text-gray-400'),
            text('span', `${pct}%`, pct === 100 ? 'text-accent font-semibold' : 'text-gray-200 font-semibold')
        );

        const track = document.createElement('div');
        track.className = 'w-full h-1.5 bg-bordercolor rounded-full overflow-hidden';

        const fill = document.createElement('div');
        fill.className = `${pct === 100 ? 'bg-accent' : pct > 0 ? 'bg-amber-400' : 'bg-bordercolor'} h-full transition-all duration-300`;
        fill.style.width = `${pct}%`;
        track.append(fill);

        progressWrap.append(labels, track);
        row.append(info, progressWrap);
        container.append(row);
    }
}

async function loadCourseAnalytics(courseId) {
    const message = element('analytics-message');
    const exportBtn = element('analytics-export');
    const requestId = ++analyticsRequest;
    analyticsData = null;
    exportBtn.disabled = true;
    element('analytics-list').replaceChildren();
    for (const id of ['kpi-avg', 'kpi-completed', 'kpi-in-progress', 'kpi-not-started']) {
        element(id).textContent = '—';
    }
    element('kpi-total-users').textContent = '0 colaboradores';
    element('bar-completed').style.width = '0%';
    element('bar-progress').style.width = '0%';
    element('bar-pending').style.width = '0%';
    if (!courseId) {
        message.textContent = 'Selecciona un curso para consultar su avance.';
        return;
    }

    message.textContent = 'Cargando métricas del curso...';

    try {
        const result = await api('course-analytics', { id: courseId });
        if (requestId !== analyticsRequest) return;
        analyticsData = result;
        const { course, employees } = analyticsData;
        const totalUsers = employees.length;
        const totalModules = course.total || 0;

        let completedCount = 0;
        let inProgressCount = 0;
        let notStartedCount = 0;
        let sumPercent = 0;

        for (const emp of employees) {
            const pct = progressPercentage(emp.completed, totalModules);
            sumPercent += pct;
            if (pct === 100) completedCount++;
            else if (pct > 0) inProgressCount++;
            else notStartedCount++;
        }

        const avg = totalUsers > 0 ? Math.round(sumPercent / totalUsers) : 0;

        element('kpi-avg').textContent = `${avg}%`;
        element('kpi-completed').textContent = completedCount;
        element('kpi-in-progress').textContent = inProgressCount;
        element('kpi-not-started').textContent = notStartedCount;
        element('kpi-total-users').textContent = `${totalUsers} colaboradores`;

        element('bar-completed').style.width = totalUsers ? `${(completedCount / totalUsers) * 100}%` : '0%';
        element('bar-progress').style.width = totalUsers ? `${(inProgressCount / totalUsers) * 100}%` : '0%';
        element('bar-pending').style.width = totalUsers ? `${(notStartedCount / totalUsers) * 100}%` : '0%';

        exportBtn.disabled = totalUsers === 0;
        renderAnalyticsRows();
    } catch (error) {
        if (requestId === analyticsRequest) message.textContent = error.message;
    }
}

async function renderCourses() {
    const courses = await api('courses');
    const container = element('courses');
    container.replaceChildren();
    let active = 0;
    let finished = 0;
    for (const course of courses) {
        const percent = progressPercentage(course.completed, course.total);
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

    if (currentUser && ['master', 'administrador'].includes(currentUser.role)) {
        populateAnalyticsSelect(courses);
        await loadCourseAnalytics(element('analytics-course-select').value);
    }
}

async function renderUsers() {
    const users = await api('users');
    const container = element('users');
    container.replaceChildren();
    if (!users.length) {
        container.append(text('p', 'No hay cuentas registradas.', 'text-sm text-gray-400'));
        return;
    }
    for (const user of users) {
        const row = document.createElement('article');
        row.className = 'border border-bordercolor rounded p-4 space-y-3';
        row.dataset.search = `${user.name} ${user.email}`.toLowerCase();
        const details = document.createElement('div');
        details.append(text('p', user.name, 'text-sm font-semibold'), text('p', user.email, 'text-xs text-gray-400 mt-1'));
        details.append(text('p', `${user.area || 'Sin área'} · ${user.verified ? 'Correo verificado' : 'Correo sin verificar'} · ${user.banned ? 'Suspendido' : 'Activo'}`, 'text-xs text-gray-400 mt-1'));
        row.append(details);
        const status = text('p', '', 'text-xs text-accent');
        status.setAttribute('role', 'status');
        if (user.role === 'master') {
            row.append(text('span', 'Master', 'text-xs text-accent'));
        } else {
            const actions = document.createElement('div');
            actions.className = 'flex flex-wrap items-center gap-3';
            const select = document.createElement('select');
            select.className = 'bg-darkbg border border-bordercolor rounded px-3 py-2 text-sm';
            select.setAttribute('aria-label', `Rol de ${user.name}`);
            for (const role of ['empleado', 'administrador']) select.add(new Option(role === 'empleado' ? 'Empleado' : 'Administrador', role));
            select.value = user.role;
            select.disabled = !user.verified || user.banned;
            select.addEventListener('change', async () => {
                select.disabled = true;
                status.textContent = 'Guardando rol...';
                try {
                    await api('role', { body: { userId: user.id, role: select.value } });
                    user.role = select.value;
                    expirationForm.classList.toggle('hidden', user.role !== 'empleado');
                    status.textContent = 'Rol actualizado.';
                    if (element('analytics-course-select').value) {
                        await loadCourseAnalytics(element('analytics-course-select').value);
                    }
                } catch (error) {
                    select.value = user.role;
                    status.textContent = error.message;
                } finally {
                    select.disabled = false;
                }
            });
            const suspend = text('button', user.banned ? 'Reactivar' : 'Suspender', 'border border-bordercolor rounded px-3 py-2 text-xs hover:border-gray-500');
            suspend.type = 'button';
            suspend.addEventListener('click', async () => {
                if (!confirm(`${user.banned ? 'Reactivar' : 'Suspender'} la cuenta de ${user.name}?`)) return;
                suspend.disabled = true;
                try {
                    await api('suspension', { body: { userId: user.id, suspended: !user.banned } });
                    await renderUsers();
                    if (element('analytics-course-select').value) {
                        await loadCourseAnalytics(element('analytics-course-select').value);
                    }
                    element('users-message').textContent = 'Estado actualizado.';
                } catch (error) {
                    status.textContent = error.message;
                    suspend.disabled = false;
                }
            });
            actions.append(select, suspend);
            row.append(actions);

            const passwordDetails = document.createElement('details');
            passwordDetails.append(text('summary', 'Cambiar contraseña', 'cursor-pointer text-xs text-accent'));
            const passwordForm = document.createElement('form');
            passwordForm.className = 'flex flex-wrap gap-2 mt-3';
            const password = document.createElement('input');
            password.type = 'password';
            password.autocomplete = 'new-password';
            password.minLength = 8;
            password.maxLength = 128;
            password.required = true;
            password.placeholder = 'Nueva contraseña';
            password.setAttribute('aria-label', `Nueva contraseña de ${user.name}`);
            password.className = 'bg-darkbg border border-bordercolor rounded px-3 py-2 text-sm';
            const savePassword = text('button', 'Cambiar contraseña', 'border border-bordercolor rounded px-3 py-2 text-xs');
            passwordForm.append(password, savePassword);
            passwordForm.addEventListener('submit', async event => {
                event.preventDefault();
                if (!confirm(`Cambiar la contraseña de ${user.name} y cerrar sus sesiones?`)) return;
                savePassword.disabled = true;
                try {
                    await api('password', { body: { userId: user.id, password: password.value } });
                    password.value = '';
                    passwordDetails.open = false;
                    status.textContent = 'Contraseña actualizada y sesiones cerradas.';
                } catch (error) {
                    password.value = '';
                    status.textContent = error.message;
                } finally {
                    savePassword.disabled = false;
                }
            });
            passwordDetails.append(passwordForm);
            row.append(passwordDetails);

            const expirationForm = document.createElement('form');
            expirationForm.className = 'flex flex-wrap items-center gap-2';
            expirationForm.classList.toggle('hidden', user.role !== 'empleado');
            const expirationLabel = text('label', 'Vigencia hasta (UTC)', 'text-xs text-gray-400');
            const expiration = document.createElement('input');
            expiration.type = 'date';
            expiration.required = true;
            expiration.value = String(user.expires_at).slice(0, 10);
            expiration.className = 'bg-darkbg border border-bordercolor rounded px-3 py-2 text-sm';
            expirationLabel.append(' ', expiration);
            const saveExpiration = text('button', 'Guardar vigencia', 'border border-bordercolor rounded px-3 py-2 text-xs');
            expirationForm.append(expirationLabel, saveExpiration);
            expirationForm.addEventListener('submit', async event => {
                event.preventDefault();
                saveExpiration.disabled = true;
                try {
                    await api('expiration', { body: { userId: user.id, date: expiration.value } });
                    status.textContent = 'Vigencia actualizada.';
                } catch (error) {
                    status.textContent = error.message;
                } finally {
                    saveExpiration.disabled = false;
                }
            });
            row.append(expirationForm);
        }
        const progressDetails = document.createElement('details');
        progressDetails.append(text('summary', 'Ver progreso', 'cursor-pointer text-xs text-accent'));
        const progress = text('div', '', 'space-y-1 mt-2 text-xs text-gray-300');
        progressDetails.append(progress);
        progressDetails.addEventListener('toggle', async () => {
            if (!progressDetails.open) return;
            progress.textContent = 'Cargando progreso...';
            try {
                const courses = await api('user-progress', { id: user.id });
                progress.replaceChildren();
                if (!courses.length) progress.textContent = 'No hay cursos disponibles.';
                for (const course of courses) progress.append(text('p', `${course.title}: ${course.completed} de ${course.total} módulos`, ''));
            } catch (error) {
                progress.textContent = error.message;
            }
        });
        row.append(progressDetails, status);
        container.append(row);
    }
    filterUsers();
}

function filterUsers() {
    const search = element('user-search').value.trim().toLowerCase();
    const rows = element('users').querySelectorAll('article');
    let visible = 0;
    for (const row of rows) {
        row.hidden = !row.dataset.search.includes(search);
        if (!row.hidden) visible++;
    }
    element('users-search-message').textContent = rows.length && !visible ? 'No se encontraron usuarios.' : '';
}

element('user-search').addEventListener('input', filterUsers);

element('analytics-course-select').addEventListener('change', event => {
    loadCourseAnalytics(event.target.value);
});

element('analytics-search').addEventListener('input', renderAnalyticsRows);
element('analytics-status-filter').addEventListener('change', renderAnalyticsRows);

element('analytics-export').addEventListener('click', () => {
    if (!analyticsData || !analyticsData.employees.length) return;
    const totalModules = analyticsData.course.total || 0;
    const headers = ['Nombre', 'Correo', 'Area', 'Modulos Completados', 'Total Modulos', 'Porcentaje', 'Ultima Actividad'];
    const rows = analyticsData.employees.map(emp => {
        const pct = progressPercentage(emp.completed, totalModules);
        const lastDate = emp.last_activity ? new Date(emp.last_activity).toISOString().slice(0, 10) : 'Sin actividad';
        return [
            emp.name || 'Sin nombre',
            emp.email || '',
            emp.area || 'Sin area',
            emp.completed,
            totalModules,
            `${pct}%`,
            lastDate
        ].map(val => {
            const value = String(val);
            const safe = /^[\t\r\n]|^[ \t\r\n]*[=+\-@]/.test(value) ? `'${value}` : value;
            return `"${safe.replaceAll('"', '""')}"`;
        }).join(',');
    });

    const csv = `\uFEFF${headers.join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `avance_${analyticsData.course.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
});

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
        if (currentUser.role === 'empleado') {
            const days = Math.ceil((new Date(currentUser.expires_at) - Date.now()) / 86400000);
            element('expiration-text').textContent = `${days} días restantes`;
            element('license-days').textContent = days;
        } else {
            element('expiration-text').textContent = 'Acceso sin vencimiento';
            element('license-days').textContent = 'Sin límite';
            element('license-label').textContent = 'Vigencia de acceso';
        }
        if (['master', 'administrador'].includes(currentUser.role)) {
            element('analytics-panel').classList.remove('hidden');
            element('admin-panel').classList.remove('hidden');
        }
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