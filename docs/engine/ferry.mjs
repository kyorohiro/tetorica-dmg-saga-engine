import {parseProject} from './project.mjs';
export async function readData(name){
  const url=new URL(name,import.meta.url);
  if(url.protocol==='file:') return (await import('node:fs/promises')).readFile(url,'utf8');
  const response=await fetch(url);
  if(!response.ok) throw Error(name+' '+response.status);
  return response.text();
}
export const ferry=parseProject(await readData('./ferry.json'));
