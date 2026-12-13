/**
 * Agent A — canonical Issue with counterfeit Counter (entry).
 * LOCAL YACI ONLY. Reassembles body parts then executes under tsx.
 */
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const body = [0, 1, 2, 3]
  .map((i) => readFileSync(join(here, `canonical-issue-counter-forgery-body-${i}.ts`), 'utf8'))
  .join('')
const tmp = '/tmp/immortal-canonical-issue-counter-forgery-yaci.ts'
writeFileSync(tmp, body)
const result = spawnSync(process.execPath, ['--import', 'tsx/esm', tmp], {
  stdio: 'inherit',
  env: process.env,
})
try { unlinkSync(tmp) } catch { /* ignore */ }
process.exit(result.status === null ? 1 : result.status)
