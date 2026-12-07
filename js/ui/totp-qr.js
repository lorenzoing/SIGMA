import QRCode from '../vendor/qrcode/index.js';
import correction from '../vendor/qrcode/QRErrorCorrectLevel.js';

export function renderTotpQr(uri) {
    if (typeof uri !== 'string' || !uri.startsWith('otpauth://totp/')) throw new Error('URI TOTP inválida');
    const qr = new QRCode(-1, correction.M);
    qr.addData(String.fromCharCode(...new TextEncoder().encode(uri)));
    qr.make();
    const count = qr.getModuleCount();
    const canvas = document.createElement('canvas');
    const scale = 5;
    canvas.width = canvas.height = (count + 8) * scale;
    canvas.className = 'totp-qr';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Código QR para configurar el autenticador');
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000';
    for (let row = 0; row < count; row++) {
        for (let column = 0; column < count; column++) {
            if (qr.isDark(row, column)) context.fillRect((column + 4) * scale, (row + 4) * scale, scale, scale);
        }
    }
    return canvas;
}
