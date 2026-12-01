import { api } from './common.js';

const element = id => document.getElementById(id);
let course;
let currentIndex = 0;
let renderId = 0;
let examRequestId = 0;

function updateCourseStatus() {
    const completedModules = course.modules.filter(item => item.completed).length;
    const completedExams = course.exams.filter(exam => exam.passed_at).length;
    const completed = completedModules + completedExams;
    const total = course.modules.length + course.exams.length;
    element('course-progress').textContent = `${completed} de ${total} actividades completadas`;
    element('progress-bar').value = Math.round(completed / total * 100);
    const actions = element('exam-actions');
    actions.replaceChildren();
    const module = course.modules[currentIndex];
    const moduleExam = course.exams.find(exam => exam.module_id === module.id);
    const finalExam = course.exams.find(exam => exam.module_id === null);
    if (!moduleExam && !finalExam) {
        actions.classList.add('hidden');
    } else {
        actions.classList.remove('hidden');
        if (moduleExam) addExamAction(actions, moduleExam, 'Examen de este módulo', module.completed);
        if (finalExam) addExamAction(actions, finalExam, 'Examen final', completedModules === course.modules.length);
    }
    const approved = completedModules === course.modules.length && completedExams === course.exams.length;
    element('certificate-panel').classList.toggle('hidden', !approved);
    if (approved) element('certificate-link').href = `certificado.html?id=${encodeURIComponent(course.id)}`;
}

function addExamAction(container, exam, label, ready) {
    const row = document.createElement('div');
    row.className = 'flex flex-wrap items-center justify-between gap-3';
    const details = document.createElement('div');
    const title = document.createElement('h3');
    title.className = 'font-tech font-semibold text-sm';
    title.textContent = label;
    const info = document.createElement('p');
    info.className = 'text-xs text-gray-400 mt-1';
    if (exam.passed_at) info.textContent = `Aprobado · Mejor calificación: ${exam.best_score}%`;
    else if (exam.unconfirmed) info.textContent = 'Resultado sin confirmar. Recarga el curso antes de intentarlo de nuevo.';
    else if (!ready) info.textContent = 'Completa el contenido correspondiente para realizarlo.';
    else if (exam.attempts >= 3) info.textContent = 'Intentos agotados. Solicita a un administrador que los reinicie.';
    else info.textContent = `Aprobación: ${exam.passing_score}% · Intentos disponibles: ${3 - exam.attempts}`;
    details.append(title, info);
    row.append(details);
    if (!exam.passed_at && !exam.unconfirmed && ready && exam.attempts < 3) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'border border-accent text-accent rounded px-4 py-2 text-xs hover:bg-bordercolor';
        button.textContent = 'Realizar examen';
        button.addEventListener('click', () => openExam(exam.id, label));
        row.append(button);
    }
    container.append(row);
}

async function openExam(examId, label) {
    const render = renderId;
    const examRequest = ++examRequestId;
    const panel = element('exam-panel');
    panel.classList.remove('hidden');
    panel.textContent = 'Cargando examen...';
    try {
        const exam = await api('exam', { id: examId });
        if (render !== renderId || examRequest !== examRequestId) return;
        panel.replaceChildren();
        const heading = document.createElement('h2');
        heading.className = 'font-tech text-xl font-bold';
        heading.textContent = label;
        const instructions = document.createElement('p');
        instructions.className = 'text-sm text-gray-400';
        instructions.textContent = `Selecciona una respuesta por pregunta. Se aprueba con ${exam.passing_score}%. Intentos disponibles: ${3 - exam.attempts}.`;
        const form = document.createElement('form');
        form.className = 'space-y-5';
        exam.questions.forEach((question, index) => {
            const group = document.createElement('fieldset');
            group.className = 'border border-bordercolor rounded p-4 space-y-3';
            const legend = document.createElement('legend');
            legend.className = 'font-semibold text-sm px-1';
            legend.textContent = `${index + 1}. ${question.question}`;
            group.append(legend);
            question.options.forEach((option, optionIndex) => {
                const labelNode = document.createElement('label');
                labelNode.className = 'flex items-start gap-2 text-sm text-gray-300';
                const input = document.createElement('input');
                input.type = 'radio';
                input.name = `question-${index}`;
                input.value = String(optionIndex);
                input.required = true;
                input.className = 'mt-1 accent-cyan-400';
                const optionText = document.createElement('span');
                optionText.textContent = option;
                labelNode.append(input, optionText);
                group.append(labelNode);
            });
            form.append(group);
        });
        const submit = document.createElement('button');
        submit.type = 'submit';
        submit.className = 'bg-accent text-black rounded px-4 py-2 text-xs font-semibold uppercase disabled:opacity-40';
        submit.textContent = 'Enviar examen';
        const status = document.createElement('p');
        status.className = 'text-sm text-accent';
        status.setAttribute('role', 'status');
        form.append(submit, status);
        form.addEventListener('submit', async event => {
            event.preventDefault();
            const answers = exam.questions.map((_, index) => Number(form.querySelector(`input[name="question-${index}"]:checked`).value));
            submit.disabled = true;
            status.textContent = 'Calificando examen...';
            try {
                const result = await api('submit-exam', { body: { examId, answers } });
                const summary = course.exams.find(item => item.id === examId);
                Object.assign(summary, result);
                updateCourseStatus();
                renderModuleList();
                if (render !== renderId || examRequest !== examRequestId) return;
                panel.replaceChildren(heading, status);
                status.textContent = result.passed_at
                    ? `Aprobaste con ${result.score}%.`
                    : `Obtuviste ${result.score}%. ${result.attempts < 3 ? `Te quedan ${3 - result.attempts} intentos.` : 'Agotaste tus intentos; solicita ayuda a un administrador.'}`;
            } catch (error) {
                course.exams.find(item => item.id === examId).unconfirmed = true;
                updateCourseStatus();
                status.textContent = `No se pudo confirmar el resultado: ${error.message}. Recarga el curso antes de volver a intentarlo.`;
            }
        });
        panel.append(heading, instructions, form);
        panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
        if (render === renderId && examRequest === examRequestId) panel.textContent = `No se pudo cargar el examen: ${error.message}`;
    }
}

function renderModuleList() {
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
        const exam = course.exams.find(candidate => candidate.module_id === item.id);
        status.textContent = `${item.completed ? 'Completado' : index === currentIndex ? 'En curso' : 'Pendiente'}${exam ? exam.passed_at ? ' · Examen aprobado' : ' · Examen pendiente' : ''}`;
        button.append(name, status);
        button.addEventListener('click', () => {
            currentIndex = index;
            element('message').textContent = '';
            renderModule();
        });
        list.append(button);
    });
}

async function renderModule() {
    const render = ++renderId;
    examRequestId++;
    const module = course.modules[currentIndex];
    element('exam-panel').classList.add('hidden');
    element('exam-panel').replaceChildren();
    element('module-number').textContent = `Módulo ${currentIndex + 1}`;
    element('module-title').textContent = module.title;
    element('page-number').textContent = `${currentIndex + 1} de ${course.modules.length}`;
    updateCourseStatus();
    element('previous').disabled = currentIndex === 0;
    element('next').textContent = module.completed
        ? currentIndex === course.modules.length - 1 ? 'Módulo completado' : 'Siguiente →'
        : currentIndex === course.modules.length - 1 ? 'Completar módulo' : 'Completar y seguir →';
    renderModuleList();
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
    const wasCompleted = course.modules[index].completed;
    button.disabled = true;
    try {
        await api('complete', { body: { moduleId: course.modules[index].id } });
        course.modules[index].completed = true;
        if (index === currentIndex) {
            const exam = course.exams.find(item => item.module_id === course.modules[index].id && !item.passed_at);
            if (!wasCompleted && exam) {
                element('message').textContent = 'Módulo completado. Ya puedes realizar su examen o presentarlo después.';
            } else if (currentIndex < course.modules.length - 1) {
                currentIndex++;
                element('message').textContent = '';
            } else {
                element('message').textContent = 'Módulo completado. Revisa las evaluaciones pendientes.';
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
