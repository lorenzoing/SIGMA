import { readFile } from 'node:fs/promises';

export const localBankRequired = 'Requiere el banco pedagógico 009 de revisión local.';

export async function readLocalPedagogicalBank() {
    try {
        const source = await readFile(new URL('../../SIGMA-BANCO-PEDAGOGICO-009.json', import.meta.url), 'utf8');
        return JSON.parse(source);
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return null;
    }
}
