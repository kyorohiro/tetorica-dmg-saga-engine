import {parseProject} from './project.mjs';
const url=new URL('./ferry.json',import.meta.url);
export const ferry=parseProject(url.protocol==='file:'
  ? await (await import('node:fs/promises')).readFile(url,'utf8')
  : await (await fetch(url)).text());
