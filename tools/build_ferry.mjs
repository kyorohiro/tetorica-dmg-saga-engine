import {readFileSync} from 'node:fs';
import {parseProject} from '../docs/engine/project.mjs';
import {fixture} from './ferry_data.mjs';
const path=process.argv[2];
process.stdout.write(fixture(true,path?parseProject(readFileSync(path,'utf8')):undefined)+'\n');
