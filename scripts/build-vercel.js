import { copyFileSync, cpSync, mkdirSync } from 'node:fs';

mkdirSync('public', { recursive: true });
for (const page of ['index.html', 'login.html', 'curso.html', 'crear-curso.html', 'certificado.html']) {
    copyFileSync(page, `public/${page}`);
}
cpSync('dist', 'public/dist', { recursive: true });
