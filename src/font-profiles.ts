import * as OCR from 'alt1/ocr';
import bundledData from './bundled-font-data';
export interface FontProfile {
    version: 1; id: string; name: string; lineheight: number; dy: number;
    color: [number, number, number]; font: OCR.FontDefinition;
}
// Add verified exported profiles here so every deployment ships them.
export const bundledProfiles: FontProfile[] = bundledData;
export const PROFILE_KEY = 'gbk.fontProfiles.v1';
export function validateProfile(p: any): asserts p is FontProfile {
    if (!p || p.version !== 1 || typeof p.id !== 'string' || typeof p.name !== 'string' ||
        !Number.isInteger(p.lineheight) || p.lineheight < 5 || p.lineheight > 100 ||
        !Number.isFinite(p.dy) || Math.abs(p.dy) > 100 ||
        !Array.isArray(p.color) || p.color.length !== 3 || p.color.some((v: any) => !Number.isInteger(v) || v < 0 || v > 255) ||
        !p.font || !Array.isArray(p.font.chars) || !p.font.chars.length || p.font.chars.length > 200 ||
        ![p.font.width,p.font.height,p.font.basey,p.font.spacewidth].every(Number.isFinite) ||
        p.font.width < 1 || p.font.width > 100 || p.font.height < 1 || p.font.height > 100 ||
        p.font.spacewidth < 1 || p.font.spacewidth > 100 || p.font.shadow !== false ||
        p.font.chars.some((c: any) => typeof c.chr !== 'string' || c.chr.length !== 1 || !Number.isFinite(c.width) || c.width < 1 || c.width > 100 || !Number.isFinite(c.bonus) || !Array.isArray(c.pixels) || c.pixels.length > 30000 || c.pixels.length % 3 || c.pixels.some((n: any) => !Number.isFinite(n) || n < 0 || n > 255))) throw new Error('Invalid or unsupported font profile.');
}
export function profiles(): FontProfile[] {
    let local: FontProfile[] = [];
    try { const stored = JSON.parse(localStorage.getItem(PROFILE_KEY) || '[]'); if (Array.isArray(stored)) local = stored.filter(p => {try {validateProfile(p);return true;}catch{return false;}}); } catch {}
    return [...new Map([...bundledProfiles, ...local].map(p => [p.id,p])).values()];
}
export function storeProfile(p: FontProfile) {
    validateProfile(p);
    localStorage.setItem(PROFILE_KEY, JSON.stringify([...profiles().filter(x => x.id !== p.id && !bundledProfiles.some(b => b.id === x.id)), p]));
}
