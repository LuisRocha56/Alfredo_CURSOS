import { auth } from './common.js';

const form = document.getElementById('authForm');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const nameInput = document.getElementById('nombre');
const codeInput = document.getElementById('code');
const message = document.getElementById('msg');
const submit = document.getElementById('submitBtn');
let mode = 'login';

function setMode(next) {
    mode = next;
    document.getElementById('registerFields').classList.toggle('hidden', mode !== 'register');
    document.getElementById('verifyFields').classList.toggle('hidden', mode !== 'verify');
    document.getElementById('password-field').classList.toggle('hidden', mode === 'verify');
    document.getElementById('resend-code').classList.toggle('hidden', mode !== 'verify');
    document.getElementById('verify-account').classList.toggle('hidden', mode !== 'login');
    nameInput.required = mode === 'register';
    codeInput.required = mode === 'verify';
    emailInput.readOnly = mode === 'verify';
    passwordInput.required = mode !== 'verify';
    submit.textContent = mode === 'register' ? 'Crear cuenta' : mode === 'verify' ? 'Verificar correo' : 'Iniciar sesión';
    document.getElementById('toggle-mode').textContent = mode === 'login' ? 'Crear una cuenta' : 'Volver a iniciar sesión';
    document.getElementById('form-subtitle').textContent = mode === 'verify'
        ? 'Ingresa el código enviado a tu correo.'
        : mode === 'register' ? 'Crea tu cuenta de empleado.' : 'Plataforma de Capacitación Privada';
}

function authError(result, fallback) {
    if (result.error) throw new Error(result.error.message || fallback);
}

form.addEventListener('submit', async event => {
    event.preventDefault();
    const email = emailInput.value.trim().toLowerCase();
    submit.disabled = true;
    message.textContent = 'Procesando...';
    try {
        if (mode === 'register') {
            const name = nameInput.value.trim();
            if (!name) throw new Error('Ingresa tu nombre completo.');
            const result = await auth.signUp.email({ email, password: passwordInput.value, name });
            authError(result, 'No se pudo crear la cuenta.');
            sessionStorage.setItem('academy_pending_area', JSON.stringify({ email, area: document.getElementById('area').value }));
            passwordInput.value = '';
            setMode('verify');
            message.textContent = 'Revisa tu correo e ingresa el código de verificación.';
            codeInput.focus();
        } else if (mode === 'verify') {
            const result = await auth.emailOtp.verifyEmail({ email, otp: codeInput.value.trim() });
            authError(result, 'No se pudo verificar el código.');
            setMode('login');
            message.textContent = 'Correo verificado. Inicia sesión con tu contraseña.';
            passwordInput.focus();
        } else {
            const result = await auth.signIn.email({ email, password: passwordInput.value });
            authError(result, 'No se pudo iniciar sesión.');
            location.href = 'index.html';
        }
    } catch (error) {
        message.textContent = `No se pudo completar la operación: ${error.message}`;
    } finally {
        submit.disabled = false;
    }
});

document.getElementById('toggle-mode').addEventListener('click', () => {
    setMode(mode === 'login' ? 'register' : 'login');
    message.textContent = '';
});

async function sendCode() {
    const email = emailInput.value.trim().toLowerCase();
    if (!email || !emailInput.checkValidity()) {
        message.textContent = 'Ingresa un correo válido.';
        emailInput.focus();
        return;
    }
    try {
        const result = await auth.emailOtp.sendVerificationOtp({ email, type: 'email-verification' });
        authError(result, 'No se pudo enviar el código.');
        setMode('verify');
        message.textContent = 'Si la cuenta necesita verificación, recibirás un código.';
    } catch (error) {
        message.textContent = `No se pudo enviar el código: ${error.message}`;
    }
}

document.getElementById('verify-account').addEventListener('click', sendCode);
document.getElementById('resend-code').addEventListener('click', sendCode);
