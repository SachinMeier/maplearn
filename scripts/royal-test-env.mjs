import {mkdir} from 'node:fs/promises';
export const baseURL=process.env.ROYAL_BASE_URL||'http://127.0.0.1:4174/';
await mkdir(new URL('../preview-screenshots/',import.meta.url),{recursive:true});
