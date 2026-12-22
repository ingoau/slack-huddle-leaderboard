import { readFileSync, writeFileSync } from 'node:fs'
import { home } from './home.mjs'
import { sample } from './sample.mjs'
const file = name => new URL(name, import.meta.url)
for (const board of ['time', 'streak']) {
  writeFileSync(file(board + '.json'), JSON.stringify(home(sample, { board }), null, 2) + '\n')
}
const source = readFileSync(file('home.mjs'), 'utf8').replace('export function home', 'function home')
const template = readFileSync(file('template.html'), 'utf8')
writeFileSync(file('preview.html'), template.replace('/* source */', () => source + '\nconst sample = ' + JSON.stringify(sample)))
