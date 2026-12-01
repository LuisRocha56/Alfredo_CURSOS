import { upload } from '@vercel/blob/client';
import { api } from './common.js';

const element = id => document.getElementById(id);
const form = element('course-form');
const countInput = element('module-count');
const moduleList = element('module-list');
const message = element('course-message');
let currentUser;
let uploading = false;
let questionId = 0;

function addQuestion(editor) {
    const list = editor.querySelector('.question-list');
    if (list.children.length >= 20) return;
    const id = ++questionId;
    const row = document.createElement('div');
    row.className = 'question-row border border-bordercolor bg-darkbg rounded p-4 space-y-3';
    row.innerHTML = `
        <div class="flex justify-between gap-3">
            <h4 class="question-heading font-tech font-semibold text-sm"></h4>
            <button type="button" class="remove-question text-xs text-gray-400 hover:text-red-300">Quitar pregunta</button>
        </div>
        <label class="block text-xs text-gray-400">Pregunta
            <input class="question-text block w-full mt-1 bg-cardbg border border-bordercolor rounded px-3 py-2 text-sm text-gray-100" maxlength="500" required>
        </label>
        <p class="text-xs text-gray-400">Escribe las cuatro opciones y marca la respuesta correcta.</p>
        <div class="space-y-2">
            ${[1, 2, 3, 4].map(number => `
                <label class="flex items-center gap-2 text-xs text-gray-400">
                    <input type="radio" name="correct-${id}" value="${number - 1}" required aria-label="Opción ${number} correcta">
                    <span>${number}.</span>
                    <input class="question-option w-full bg-cardbg border border-bordercolor rounded px-3 py-2 text-sm text-gray-100" maxlength="255" required aria-label="Texto de la opción ${number}">
                </label>`).join('')}
        </div>`;
    row.querySelector('.remove-question').addEventListener('click', () => {
        if (list.children.length === 1) return;
        row.remove();
        updateQuestions(editor);
    });
    list.append(row);
    updateQuestions(editor);
}

function updateQuestions(editor) {
    const rows = editor.querySelectorAll('.question-row');
    rows.forEach((row, index) => {
        row.querySelector('.question-heading').textContent = `Pregunta ${index + 1}`;
        row.querySelector('.remove-question').disabled = rows.length === 1;
    });
    editor.querySelector('.add-question').disabled = rows.length >= 20;
}

function addExamEditor(host, label) {
    const editor = document.createElement('div');
    editor.className = 'exam-editor space-y-3';
    editor.innerHTML = `
        <label class="flex items-center gap-2 text-sm text-gray-200">
            <input type="checkbox" class="exam-enabled accent-cyan-400">
            <span>${label}</span>
        </label>
        <fieldset class="exam-fields hidden space-y-3" disabled>
            <label class="block text-xs text-gray-400">Calificación mínima para aprobar (%)
                <input type="number" class="passing-score block w-28 mt-1 bg-darkbg border border-bordercolor rounded px-3 py-2 text-sm text-gray-100" min="1" max="100" step="1" value="70" required>
            </label>
            <p class="text-xs text-gray-400">El examen se califica automáticamente y permite tres intentos.</p>
            <div class="question-list space-y-3"></div>
            <button type="button" class="add-question text-xs text-accent hover:underline disabled:opacity-40">+ Agregar pregunta</button>
        </fieldset>`;
    const checkbox = editor.querySelector('.exam-enabled');
    const fields = editor.querySelector('.exam-fields');
    checkbox.addEventListener('change', () => {
        fields.disabled = !checkbox.checked;
        fields.classList.toggle('hidden', !checkbox.checked);
    });
    editor.querySelector('.add-question').addEventListener('click', () => addQuestion(editor));
    host.append(editor);
    addQuestion(editor);
}

function readExam(editor) {
    if (!editor.querySelector('.exam-enabled').checked) return null;
    const questions = Array.from(editor.querySelectorAll('.question-row'), row => ({
        question: row.querySelector('.question-text').value.trim(),
        options: Array.from(row.querySelectorAll('.question-option'), input => input.value.trim()),
        answer: Number(row.querySelector('input[type="radio"]:checked').value)
    }));
    if (questions.some(question => !question.question || question.options.some(option => !option))) {
        throw new Error('Completa el texto de cada pregunta y de todas sus opciones.');
    }
    return { passingScore: Number(editor.querySelector('.passing-score').value), questions };
}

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
        </div>
        <div class="module-exam border-t border-bordercolor pt-4"></div>`;
    addExamEditor(card.querySelector('.module-exam'), 'Agregar examen después de este módulo');
    moduleList.appendChild(card);
}

function updateModules() {
    if (!countInput.checkValidity()) return false;
    const count = countInput.valueAsNumber;
    const cards = Array.from(moduleList.children);
    if (count < cards.length) {
        const removed = cards.slice(count);
        const hasContent = removed.some(card =>
            card.querySelector('.module-title').value.trim() || card.querySelector('.module-file').files.length ||
            card.querySelector('.exam-enabled').checked ||
            Array.from(card.querySelectorAll('.question-text, .question-option'), input => input.value.trim()).some(Boolean)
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
addExamEditor(element('final-exam-editor'), 'Agregar examen final');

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
    let exams;
    let finalExam;
    try {
        exams = Array.from(moduleList.children, card => readExam(card.querySelector('.exam-editor')));
        finalExam = readExam(element('final-exam-editor').querySelector('.exam-editor'));
    } catch (error) {
        message.textContent = error.message;
        return;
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
            modules.push({ key: blob.pathname, title: module.title, type: module.file.type, exam: exams[module.number - 1] });
        }
        message.textContent = 'Guardando curso...';
        creationStarted = true;
        const course = await api('create', { body: {
            title,
            description: element('course-description').value.trim(),
            modules,
            finalExam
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
