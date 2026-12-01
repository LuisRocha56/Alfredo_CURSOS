import { api } from './common.js';

const id = new URLSearchParams(location.search).get('id');
const status = document.getElementById('status');
if (id) document.getElementById('back-link').href = `curso.html?id=${encodeURIComponent(id)}`;

document.getElementById('print').addEventListener('click', () => window.print());

async function start() {
    try {
        const certificate = await api('certificate', { id });
        document.getElementById('recipient').textContent = certificate.name;
        document.getElementById('course').textContent = certificate.course;
        document.getElementById('date').textContent = new Date(certificate.completedAt).toLocaleDateString('es-MX', {
            year: 'numeric', month: 'long', day: 'numeric'
        });
        status.hidden = true;
        document.getElementById('certificate').classList.add('visible');
        document.getElementById('print').hidden = false;
    } catch (error) {
        status.textContent = `No se pudo mostrar el certificado: ${error.message}`;
    }
}

start();
