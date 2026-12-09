import { randomInt } from 'node:crypto';

/** Bỏ 0, 1, I, O để đọc mã qua điện thoại không nhầm. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_PREFIX = 'DH';
export const CODE_LENGTH = 6;

export const newCode = (prefix: string) => `${prefix}-${Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')}`;

export const newOrderCode = () => newCode(CODE_PREFIX);

/** Nội dung chuyển khoản: bỏ gạch nối vì nhiều ngân hàng lược ký tự đặc biệt. */
export const transferContent = (orderCode: string) => orderCode.replace('-', '');
