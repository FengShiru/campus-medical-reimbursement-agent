import fs from 'node:fs';
import {evaluate} from './public/engine.js';
const data=JSON.parse(fs.readFileSync(0,'utf8'));
const db=JSON.parse(fs.readFileSync(new URL('./public/rules.json',import.meta.url),'utf8'));
process.stdout.write(JSON.stringify(evaluate(data.case,data.documents,db.hospitals)));
