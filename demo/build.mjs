import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {plan} from '../roster.mjs'
const template=readFileSync(new URL('./index.html',import.meta.url),'utf8')
mkdirSync('release',{recursive:true})
writeFileSync('release/shift-roster-demo.html',template.replace('/* planner */',()=>plan.toString()))
