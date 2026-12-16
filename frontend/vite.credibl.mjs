// The Credibl sample answers are not committed (see scripts/sync-credibl-samples.sh). Every sample('file') named in src/data/credibl/*.ts must be
// there, or the build and the dev server stop with a message that says what to run.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const credibleSamples = () => ({
  name: 'credibl-samples-present',
  buildStart() {
    const dir = join(dirname(fileURLToPath(import.meta.url)), 'src/data/credibl')
    if (!existsSync(dir)) return
    const wanted = new Set()
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts'))) for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/\bsample\('([^']+)'\)/g)) wanted.add(m[1])
    const missing = [...wanted].filter((n) => !existsSync(join(dir, 'samples', n + '.json')))
    if (missing.length) throw new Error(`Credibl sample files are missing (${missing.join(', ')}). Run scripts/sync-credibl-samples.sh from the repository root; it copies them from docs/Credibl-10Dec/samples.`)
  },
})
