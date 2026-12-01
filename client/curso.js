import { api } from './common.js';

const element = id => document.getElementById(id);
let course;
let currentIndex = 0;
let renderId = 0;

async function renderModule() {
    const render = ++renderId;
    const module = course.modules[currentIndex];
    const completed = course.modules.filter(item => item.completed).length;
    element('module-number').textContent = `Módulo ${currentIndex + 1}`;
    element('module-title').textContent = module.title;
    element('page-number').textContent = `${currentIndex + 1} de ${course.modules.length}`;
    element('course-progress').textContent = `${completed} de ${course.modules.length} completados`;
    element('progress-bar').value = Math.round(completed / course.modules.length * 100);
    element('previous').disabled = currentIndex === 0;
    element('next').textContent = currentIndex === course.modules.length - 1 ? 'Completar módulo' : 'Completar y seguir →';
    const list = element('module-list');
    list.replaceChildren();
    course.modules.forEach((item, index) => {
        const button = document.createElement('button');
        button.className = `w-full min-h-[96px] p-4 rounded-lg border text-left flex flex-col items-start justify-between gap-3 ${index === currentIndex ? 'bg-bordercolor border-accent' : 'bg-cardbg border-bordercolor hover:border-gray-500'}`;
        if (index === currentIndex) button.setAttribute('aria-current', 'step');
        const name = document.createElement('span');
        name.className = 'font-tech font-semibold text-sm text-gray-100';
        name.textContent = `${index + 1}. ${item.title}`;
        const status = document.createElement('span');
        status.className = `text-xs ${item.completed ? 'text-emerald-300' : index === currentIndex ? 'text-accent' : 'text-gray-400'}`;
        status.textContent = item.completed ? 'Completado' : index === currentIndex ? 'En curso' : 'Pendiente';
        button.append(name, status);
        button.addEventListener('click', () => {
            currentIndex = index;
            element('message').textContent = '';
            renderModule();
        });
        list.append(button);
    });
    const viewer = element('viewer');
    viewer.replaceChildren();
    if (module.content_type === 'text') {
        const content = document.createElement('p');
        content.className = 'text-gray-300 leading-relaxed';
        content.textContent = module.text_content;
        viewer.append(content);
        return;
    }
    viewer.textContent = 'Cargando archivo...';
    try {
        const { url } = await api('file', { id: module.id });
        if (render !== renderId) return;
        let content;
        if (module.content_type === 'application/pdf') {
            content = document.createElement('iframe');
            content.title = module.title;
            content.className = 'w-full h-[65vh] bg-white';
        } else if (module.content_type.startsWith('image/')) {
            content = document.createElement('img');
            content.alt = module.title;
            content.className = 'max-w-full max-h-[65vh] mx-auto';
        } else {
            content = document.createElement('video');
            content.controls = true;
            content.className = 'w-full max-h-[65vh]';
        }
        content.src = url;
        content.addEventListener('error', () => {
            element('message').textContent = 'No se pudo cargar el archivo. Selecciona de nuevo el módulo para reintentar.';
        });
        viewer.replaceChildren(content);
    } catch (error) {
        if (render === renderId) viewer.textContent = `No se pudo cargar el archivo: ${error.message}`;
    }
}

element('previous').addEventListener('click', () => {
    if (currentIndex > 0) {
        currentIndex--;
        element('message').textContent = '';
        renderModule();
    }
});

element('next').addEventListener('click', async event => {
    const button = event.currentTarget;
    const index = currentIndex;
    button.disabled = true;
    try {
        await api('complete', { body: { moduleId: course.modules[index].id } });
        course.modules[index].completed = true;
        if (index === currentIndex) {
            if (currentIndex < course.modules.length - 1) {
                currentIndex++;
                element('message').textContent = '';
            } else {
                element('message').textContent = 'Módulo completado. Puedes volver al panel.';
            }
        }
        await renderModule();
    } catch (error) {
        element('message').textContent = `No se pudo guardar el progreso: ${error.message}`;
    } finally {
        button.disabled = false;
    }
});

async function start() {
    try {
        course = await api('course', { id: new URLSearchParams(location.search).get('id') });
        if (!course.modules.length) throw new Error('Este curso todavía no tiene módulos.');
        currentIndex = course.modules.findIndex(module => !module.completed);
        if (currentIndex === -1) currentIndex = course.modules.length - 1;
        element('course-title').textContent = course.title;
        element('course-description').textContent = course.description;
        await renderModule();
    } catch (error) {
        element('course-workspace').textContent = error.message;
    }
}

start();
