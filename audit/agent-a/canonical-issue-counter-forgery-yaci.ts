/**
 * Agent A — canonical Issue with counterfeit Counter.
 * LOCAL YACI ONLY.
 *
 * Bootstrap: fetch known-good probe from d4992a8, apply Evolution facade
 * transform in-memory, execute under tsx. Avoids shipping 46KB body via MCP.
 */
import { writeFileSync, unlinkSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SOURCE =
  'https://raw.githubusercontent.com/LiberoNuvola/Immortal-Protocol/' +
  'd4992a83c109e24b42072195b5d1a948525e55fd/' +
  'audit/agent-a/canonical-issue-counter-forgery-yaci.ts'

const res = await fetch(SOURCE)
if (!res.ok) {
  throw new Error('Failed to fetch probe source HTTP ' + res.status)
}
let src = await res.text()

// 1) Drop lucid-cardano / LegacyLucid import
src = src.replace(
  /\nimport \{\n  Lucid as LegacyLucid,\n  Blockfrost as LegacyBlockfrost,\n\} from 'lucid-cardano'\n/,
  '\n',
)

// 2) Replace Legacy Lucid init + buildScriptsFromLucid(legacyLucid, ...) block
const startMarker =
  '  // src/loadValidator.ts and ScriptSerialization.ts use lucid-cardano.'
const endMarker = '  if (\n    !scripts.counterAddress ||'
const start = src.indexOf(startMarker)
const end = src.indexOf(endMarker)
if (start < 0 || end < 0 || end <= start) {
  throw new Error('Probe source markers not found for Evolution transform')
}

const replacement = `  // Build parameterized scripts through the Evolution-compatible utils facade.
  // The TicketIssued/EXPIRE harnesses already use this path successfully.
  // Legacy lucid-cardano Lucid.new() fails on Yaci cost-model shape
  // (CostModel operation 166 out of bounds); avoid that init entirely.
  const protocolParameterPreflight = await captureYaciProtocolParameters()
  writeFileSync(
    OUT + '/yaci-protocol-parameters-preflight-summary.json',
    JSON.stringify({
      note: 'Legacy Lucid init skipped; Evolution facade used for script topology',
      endpoints: (protocolParameterPreflight as any).endpoints?.map((attempt: any) => ({
        path: attempt.path,
        status: attempt.status ?? null,
        ok: attempt.ok ?? false,
        protocolMajorVersion: attempt.protocolMajorVersion ?? null,
        costModelKeys: attempt.costModelKeys ?? [],
        costModelParameterCounts: attempt.costModelParameterCounts ?? {},
      })) ?? [],
    }, null, 2),
  )
  console.log(JSON.stringify({ event: 'BEFORE_BUILD_PARAMETERIZED_SCRIPTS', runtime: 'lucid-evolution-utils-facade' }))
  const scripts = buildScriptsFromLucid(
    {
      ...lucid,
      utils: {
        validatorToScriptHash,
        mintingPolicyToId,
        validatorToAddress: (script: Script) => validatorToAddress('Preprod', script),
      },
    } as any,
    defaultPrizeTable,
    keyHash,
    fixturePolicyId,
    ORACLE_TOKEN_NAME_HEX,
    fixturePolicyId,
    POOL_TOKEN_NAME_HEX,
  )
  console.log(JSON.stringify({ event: 'PARAMETERIZED_SCRIPTS_BUILT' }))

  const evolutionPoolHash = validatorToScriptHash(scripts.b1PrizePool as Script)
  const evolutionCounterHash = validatorToScriptHash(rawCounterValidator as Script)
  if (
    scripts.b1PrizePoolHash.toLowerCase() !== evolutionPoolHash.toLowerCase() ||
    scripts.counterHash.toLowerCase() !== evolutionCounterHash.toLowerCase()
  ) {
    throw new Error('Evolution script identity mismatch: ' + JSON.stringify({
      scriptBuilderB1PoolHash: scripts.b1PrizePoolHash,
      evolutionPoolHash,
      scriptBuilderCounterHash: scripts.counterHash,
      evolutionCounterHash,
    }))
  }
  console.log(JSON.stringify({
    event: 'SCRIPT_FACTORY_IDENTITIES_QUALIFIED',
    counterHash: scripts.counterHash,
    b1PrizePoolHash: scripts.b1PrizePoolHash,
    ticketPolicyId: scripts.ticketPolicyId,
    runtime: 'lucid-evolution-utils-facade',
  }))

`

src = src.slice(0, start) + replacement + src.slice(end)

if (src.includes('LegacyLucid') || src.includes("from 'lucid-cardano'")) {
  throw new Error('Evolution transform left residual Legacy Lucid references')
}

// Write next to this bootstrap so ../../src and node_modules resolve like the original probe.
const here = dirname(fileURLToPath(import.meta.url))
const tmp = join(here, '_runtime-canonical-issue-counter-forgery-yaci.ts')
writeFileSync(tmp, src)
console.log(JSON.stringify({
  event: 'PROBE_BOOTSTRAP_APPLIED',
  source: SOURCE,
  transformedBytes: src.length,
  runtimePath: tmp,
  runtime: 'lucid-evolution-utils-facade',
}))
const result = spawnSync(process.execPath, ['--import', 'tsx/esm', tmp], {
  stdio: 'inherit',
  env: process.env,
  cwd: process.cwd(),
})
try { unlinkSync(tmp) } catch { /* ignore */ }
process.exit(result.status === null ? 1 : result.status)
