import { upload } from '@vercel/blob/client';
import { api } from './common.js';

const element = id => document.getElementById(id);
const form = element('course-form');
const countInput = element('module-count');
const moduleList = element('module-list');
const message = element('course-message');
let currentUser;
let uploading = false;

function addModule(number) {
    const card = document.createElement('div');
    card.className = 'border border-bordercolor bg-cardbg rounded-lg p-5 space-y-4';
    card.innerHTML = `
        <h3 class="font-tech font-bold">Módulo ${number}</h3>
        <div>
            <label for="module-title-${number}" class="block text-xs font-mono text-gray-400 mb-1.5">Título del módulo</label>
            <input id="module-title-${number}" required maxlength="255" class="module-title w-full bg-darkbg border border-bordercolor rounded px-3 py-2 text-sm focus:outline-none focus:border-accent" placeholder="Título del módulo ${number}">
        </div>
        <div>
            <label for="module-file-${number}" class="block text-xs font-mono text-gray-400 mb-1.5">Archivo del módulo</label>
            <input id="module-file-${number}" type="file" accept="application/pdf,image/*,video/*" required class="module-file block w-full text-sm text-gray-300">
        </div>`;
    moduleList.appendChild(card);
}

function updateModules() {
    if (!countInput.checkValidity()) return false;
    const count = countInput.valueAsNumber;
    const cards = Array.from(moduleList.children);
    if (count < cards.length) {
        const removed = cards.slice(count);
        const hasContent = removed.some(card =>
            card.querySelector('.module-title').value.trim() || card.querySelector('.module-file').files.length
        );
        if (hasContent && !confirm('Al reducir la cantidad se eliminarán los datos de los últimos módulos. ¿Deseas continuar?')) {
            countInput.value = cards.length;
            return true;
        }
        removed.forEach(card => card.remove());
    }
    for (let number = cards.length + 1; number <= count; number++) addModule(number);
    return true;
}

countInput.addEventListener('change', updateModules);
updateModules();

form.addEventListener('submit', async event => {
    event.preventDefault();
    message.textContent = '';
    if (!updateModules() || !form.reportValidity()) return;

    const title = element('course-title').value.trim();
    if (!title) {
        message.textContent = 'Ingresa un título para el curso.';
        element('course-title').focus();
        return;
    }
    const moduleInputs = Array.from(moduleList.children, (card, index) => ({
        title: card.querySelector('.module-title').value.trim(),
        titleInput: card.querySelector('.module-title'),
        file: card.querySelector('.module-file').files[0],
        fileInput: card.querySelector('.module-file'),
        number: index + 1
    }));
    for (const module of moduleInputs) {
        if (!module.title) {
            message.textContent = `Ingresa un título para el módulo ${module.number}.`;
            module.titleInput.focus();
            return;
        }
        const file = module.file;
        if (!file || (!file.type.startsWith('image/') && !file.type.startsWith('video/') && file.type !== 'application/pdf') ||
            file.size > 500 * 1024 * 1024) {
            message.textContent = `El archivo del módulo ${module.number} debe ser un PDF, imagen o video de máximo 500 MB.`;
            module.fileInput.focus();
            return;
        }
    }

    uploading = true;
    element('course-fields').disabled = true;
    element('save-course').disabled = true;
    element('cancel-course').classList.add('hidden');
    const keys = [];
    let creationStarted = false;
    try {
        const modules = [];
        for (const module of moduleInputs) {
            message.textContent = `Subiendo archivo ${module.number} de ${moduleInputs.length}...`;
            const key = `uploads/${currentUser.user_id}/${crypto.randomUUID()}`;
            keys.push(key);
            const blob = await upload(key, module.file, {
                access: 'private',
                contentType: module.file.type,
                multipart: module.file.size > 10 * 1024 * 1024,
                handleUploadUrl: '/api/upload'
            });
            modules.push({ key: blob.pathname, title: module.title, type: module.file.type });
        }
        message.textContent = 'Guardando curso...';
        creationStarted = true;
        const course = await api('create', { body: {
            title,
            description: element('course-description').value.trim(),
            modules
        } });
        element('view-course').href = `curso.html?id=${encodeURIComponent(course.id)}`;
        form.classList.add('hidden');
        element('course-success').classList.remove('hidden');
    } catch (error) {
        message.textContent = `No se pudo confirmar el curso: ${error.message}`;
        if (creationStarted) {
            message.textContent += ' Comprueba si el curso se guardó antes de reintentar; pueden quedar archivos sin usar.';
        } else if (keys.length) {
            try {
                await api('cleanup', { body: { keys } });
            } catch (cleanupError) {
                message.textContent += ` No se pudieron limpiar los archivos temporales: ${cleanupError.message}`;
            }
        }
    } finally {
        uploading = false;
        element('course-fields').disabled = false;
        element('save-course').disabled = false;
        element('cancel-course').classList.remove('hidden');
    }
});

window.addEventListener('beforeunload', event => {
    if (uploading) event.preventDefault();
});

async function start() {
    try {
        currentUser = await api('me');
        if (!['master', 'administrador'].includes(currentUser.role)) {
            element('access-message').textContent = 'Solo master y administrador pueden crear cursos.';
            return;
        }
        element('access-message').classList.add('hidden');
        form.classList.remove('hidden');
    } catch (error) {
        element('access-message').textContent = `No se pudieron comprobar tus permisos: ${error.message}`;
    }
}

start();
