import { HttpError } from './server.js';

export function validateExam(exam) {
    if (!exam || typeof exam !== 'object' ||
        !Number.isInteger(exam.passingScore) || exam.passingScore < 1 || exam.passingScore > 100 ||
        !Array.isArray(exam.questions) || !exam.questions.length || exam.questions.length > 20) {
        throw new HttpError(400, 'Revisa la calificación aprobatoria y las preguntas del examen.');
    }
    return {
        passingScore: exam.passingScore,
        questions: exam.questions.map(question => {
            if (!question || typeof question.question !== 'string' || !question.question.trim() || question.question.length > 500 ||
                !Array.isArray(question.options) || question.options.length < 2 || question.options.length > 4 ||
                question.options.some(option => typeof option !== 'string' || !option.trim() || option.length > 255) ||
                !Number.isInteger(question.answer) || question.answer < 0 || question.answer >= question.options.length) {
                throw new HttpError(400, 'Cada pregunta debe tener texto, de 2 a 4 opciones y una respuesta correcta.');
            }
            return { question: question.question.trim(), options: question.options.map(option => option.trim()), answer: question.answer };
        })
    };
}

export function gradeExam(questions, answers) {
    if (!Array.isArray(answers) || answers.length !== questions.length ||
        answers.some((answer, index) => !Number.isInteger(answer) || answer < 0 || answer >= questions[index].options.length)) {
        throw new HttpError(400, 'Responde todas las preguntas antes de enviar el examen.');
    }
    const correct = questions.reduce((sum, question, index) => sum + Number(question.answer === answers[index]), 0);
    return Math.round(correct / questions.length * 100);
}
