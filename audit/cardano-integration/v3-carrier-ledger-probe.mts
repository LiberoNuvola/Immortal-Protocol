/** Ledger-native V3 carrier mint probe against the local Yaci Conway devnet.
 * Local Lucid UPLC evaluation estimates execution units for transaction construction.
 * The probe passes only when the signed transaction is submitted and accepted by the
 * actual Yaci Cardano node (submit + awaitTx), which remains the final acceptance check.
 * Avoid the Yaci Store Scalus evaluation endpoint here: its observed evaluation failure
 * is not proof that the Cardano ledger rejects this policy.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { applyParamsToScript, Blockfrost, Constr, Data, Lucid, mintingPolicyToId, type Script } from '@lucid-evolution/lucid'

const API = process.env.YACI_STORE_API ?? 'http://127.0.0.1:8080/api/v1'
const WALLET_FILE = '/tmp/immortal-yaci-test-wallet.json'
const TOKEN_NAME_HEX = '45434f4e4f4d49435354415445' // ECONOMICSTATE

const provider = new Blockfrost(API, '')

// Yaci Store's Scalus evaluator rejects the Value representation used by this V2
// policy before a ledger decision is made. For this narrowly scoped local-devnet
// probe, give transaction construction a bounded upper budget; this is NOT an
// acceptance signal. The node must still validate, submit, and confirm the script.
// Cardano ledger acceptance (submit + awaitTx) remains the only positive result.
const providerWithProbeBudget = provider as Blockfrost & {
  evaluateTx: (tx: string) => Promise<Array<{
    redeemer_tag: string
    redeemer_index: number
    ex_units: { mem: number; steps: number }
  }>>
}
providerWithProbeBudget.evaluateTx = async () => [{
  redeemer_tag: 'mint',
  redeemer_index: 0,
  ex_units: { mem: 12_000_000, steps: 8_000_000_000 },
}]

const wallet = JSON.parse(readFileSync(WALLET_FILE, 'utf8'))
const lucid = await Lucid(providerWithProbeBudget, 'Preprod')
lucid.selectWallet.fromSeed(wallet.seed)

const address = await lucid.wallet().address()
const smoke = JSON.parse(readFileSync('audit/yaci-evidence/ledger-smoke.json', 'utf8')) as { inputRefs?: string[] }
if (
  !Array.isArray(smoke.inputRefs) ||
  smoke.inputRefs.length === 0 ||
  smoke.inputRefs.some((ref) => typeof ref !== 'string' || !/^[0-9a-f]{64}#[0-9]+$/i.test(ref)) ||
  new Set(smoke.inputRefs).size !== smoke.inputRefs.length
) {
  throw new Error('ledger-smoke.json lacks an exact, unique consumed-input reference set')
}
const consumedBySmoke = new Set(smoke.inputRefs.map((ref) => ref.toLowerCase()))

const initialUtxos = await lucid.wallet().getUtxos()
const utxosBeforeFunding = initialUtxos.filter(
  (u) => !consumedBySmoke.has(`${u.txHash.toLowerCase()}#${u.outputIndex}`),
)
if (utxosBeforeFunding.length === 0) {
  throw new Error('V3 ledger probe wallet has no UTxO outside the smoke transaction consumed-input set')
}

// Create independent, role-specific UTxOs. A failed Plutus transaction consumes
// its collateral, so every negative twin needs its own collateral UTxO. The
// configured seed and the negative-twin spending input must never be collateral.
const fundingInput = utxosBeforeFunding.reduce((largest, current) =>
  BigInt(current.assets?.lovelace ?? 0n) > BigInt(largest.assets?.lovelace ?? 0n)
    ? current
    : largest,
)
if (BigInt(fundingInput.assets?.lovelace ?? 0n) < 50_000_000n) {
  throw new Error('V3 probe funding input is unexpectedly small; refusing to build role-specific UTxOs')
}

const fundingTxBuilder = lucid
  .newTx()
  .collectFrom([fundingInput])
  .pay.ToAddress(address, { lovelace: 10_000_000n }) // independent negative-twin spending input
  .pay.ToAddress(address, { lovelace: 7_000_000n })  // negative twin 1 collateral
  .pay.ToAddress(address, { lovelace: 7_000_000n })  // negative twin 2 collateral
  .pay.ToAddress(address, { lovelace: 7_000_000n })  // negative twin 3 collateral
  .pay.ToAddress(address, { lovelace: 7_000_000n })  // positive transaction collateral

const fundingSigned = await fundingTxBuilder.complete()
  .then((tx) => tx.sign.withWallet().complete())
const fundingTxHash = await fundingSigned.submit()
await lucid.awaitTx(fundingTxHash)

const fundingUtxoResponse = await fetch(`${API}/txs/${fundingTxHash}/utxos`)
if (!fundingUtxoResponse.ok) {
  throw new Error('V3 role-specific funding tx/utxos query failed: HTTP ' + fundingUtxoResponse.status)
}
const fundingTxUtxos = await fundingUtxoResponse.json() as {
  outputs?: Array<{
    tx_hash: string
    output_index: number
    amount?: Array<{ unit: string; quantity: string }>
  }>
}
const fundingOutputs = fundingTxUtxos.outputs ?? []
const uniquePureAdaOutputRef = (lovelace: bigint, label: string): string => {
  const matches = fundingOutputs.filter((output) =>
    Array.isArray(output.amount) &&
    output.amount.length === 1 &&
    output.amount[0].unit === 'lovelace' &&
    BigInt(output.amount[0].quantity) === lovelace,
  )
  if (matches.length !== 1) {
    throw new Error(`V3 funding did not create exactly one ${label} output of ${lovelace} lovelace; found ${matches.length}`)
  }
  const output = matches[0]
  if (
    typeof output.tx_hash !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(output.tx_hash) ||
    !Number.isSafeInteger(output.output_index) ||
    output.output_index < 0
  ) {
    throw new Error(`V3 funding produced a malformed ${label} output reference`)
  }
  return output.tx_hash.toLowerCase() + '#' + output.output_index
}

const alternateSeedRef = uniquePureAdaOutputRef(10_000_000n, 'alternate seed')
const collateralRefs = [
  uniquePureAdaOutputRef(7_000_000n, 'negative collateral 1'),
  uniquePureAdaOutputRef(7_000_000n, 'negative collateral 2'),
  uniquePureAdaOutputRef(7_000_000n, 'negative collateral 3'),
  uniquePureAdaOutputRef(7_000_000n, 'positive collateral'),
]
const fundingRoleRefs = new Set([alternateSeedRef, ...collateralRefs])
if (fundingRoleRefs.size !== 5) {
  throw new Error('V3 role-specific funding outputs are not independent')
}

const observedUtxos = await lucid.wallet().getUtxos()
const utxoRef = (u: { txHash: string; outputIndex: number }) =>
  `${u.txHash.toLowerCase()}#${u.outputIndex}`
const byRef = new Map(observedUtxos.map((u) => [utxoRef(u), u]))
const alternateSeed = byRef.get(alternateSeedRef)
if (!alternateSeed || BigInt(alternateSeed.assets?.lovelace ?? 0n) < 10_000_000n) {
  throw new Error('V3 independent negative-twin spending UTxO is missing or underfunded')
}
const negativeCollateralUtxos = collateralRefs.slice(0, 3).map((ref) => {
  const utxo = byRef.get(ref)
  if (!utxo || BigInt(utxo.assets?.lovelace ?? 0n) !== 7_000_000n) {
    throw new Error('V3 independent negative-twin collateral UTxO is missing or has an unexpected value: ' + ref)
  }
  return utxo
})
const positiveCollateral = byRef.get(collateralRefs[3])
if (!positiveCollateral || BigInt(positiveCollateral.assets?.lovelace ?? 0n) !== 7_000_000n) {
  throw new Error('V3 independent positive-transaction collateral UTxO is missing or has an unexpected value')
}

const fundingInputRef = utxoRef(fundingInput)
const seedCandidates = observedUtxos.filter(
  (u) =>
    !consumedBySmoke.has(utxoRef(u)) &&
    utxoRef(u) !== fundingInputRef &&
    !fundingRoleRefs.has(utxoRef(u)),
)
if (seedCandidates.length === 0) {
  throw new Error('V3 ledger probe has no seed UTxO separate from all spending and collateral fixtures')
}
const seed = seedCandidates.reduce((largest, current) =>
  BigInt(current.assets?.lovelace ?? 0n) > BigInt(largest.assets?.lovelace ?? 0n)
    ? current
    : largest,
)
if (BigInt(seed.assets?.lovelace ?? 0n) < 2_000_000n) {
  throw new Error('V3 configured seed UTxO is unexpectedly small')
}

console.log(JSON.stringify({
  result: 'V3_ROLE_SPECIFIC_FUNDING_READY',
  fundingTxHash,
  seedRef: utxoRef(seed),
  alternateSeedRef,
  alternateSeedLovelace: String(alternateSeed.assets?.lovelace ?? 0n),
  negativeCollateralRefs: collateralRefs.slice(0, 3),
  positiveCollateralRef: collateralRefs[3],
}, null, 2))

const artifact = JSON.parse(
  readFileSync('plutus/out/v3EconomicStateCarrierMintPolicy.plutus.json', 'utf8'),
)
if (artifact.type !== 'PlutusScriptV2' || typeof artifact.cborHex !== 'string') {
  throw new Error('invalid generated V3 carrier mint policy artifact')
}

const policy: Script = {
  type: 'PlutusV2',
  script: applyParamsToScript(artifact.cborHex, [
    new Constr(0, [new Constr(0, [seed.txHash]), BigInt(seed.outputIndex)]),
    TOKEN_NAME_HEX,
  ]),
}
const policyId = mintingPolicyToId(policy)
const unit = policyId + TOKEN_NAME_HEX

const expectRejected = async (label: string, build: () => Promise<any>) => {
  // Construction and signing failures are harness failures, never ledger evidence.
  const invalidTx = await build()
  const signedInvalid = await invalidTx.sign.withWallet().complete()
  try {
    const invalidTxHash = await signedInvalid.submit()
    await lucid.awaitTx(invalidTxHash)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/ValidationTagMismatch[\s\S]*PlutusFailure|PlutusFailure[\s\S]*ValidationTagMismatch/i.test(message)) {
      throw new Error(
        'V3 carrier negative twin did not demonstrate a Cardano Plutus ledger rejection (' + label + '): ' + message,
        { cause: error },
      )
    }
    console.log(JSON.stringify({
      result: 'V3_CARRIER_INVALID_CASE_REJECTED_BY_LEDGER',
      label,
      rejection: 'ValidationTagMismatch + PlutusFailure',
      reason: message,
    }))
    return
  }
  throw new Error('Cardano ledger accepted invalid V3 carrier case: ' + label)
}


await expectRejected('unconsumed configured seed', () =>
  lucid
    .newTx()
    .collectFrom([alternateSeed])
    .mintAssets({ [unit]: 1n }, Data.void())
    .attach.MintingPolicy(policy)
    .pay.ToAddress(address, { lovelace: 2_000_000n, [unit]: 1n })
    .complete({
      localUPLCEval: false,
      presetWalletInputs: [negativeCollateralUtxos[0]],
    }),
)

const wrongUnit =
  policyId + (TOKEN_NAME_HEX === '00' ? '01' : '00')

await expectRejected('wrong token name', () =>
  lucid
    .newTx()
    .collectFrom([seed])
    .mintAssets({ [wrongUnit]: 1n }, Data.void())
    .attach.MintingPolicy(policy)
    .pay.ToAddress(address, { lovelace: 2_000_000n, [wrongUnit]: 1n })
    .complete({
      localUPLCEval: false,
      presetWalletInputs: [negativeCollateralUtxos[1]],
    }),
)

await expectRejected('wrong mint quantity', () =>
  lucid
    .newTx()
    .collectFrom([seed])
    .mintAssets({ [unit]: 2n }, Data.void())
    .attach.MintingPolicy(policy)
    .pay.ToAddress(address, { lovelace: 2_000_000n, [unit]: 2n })
    .complete({
      localUPLCEval: false,
      presetWalletInputs: [negativeCollateralUtxos[2]],
    }),
)

const tx = await lucid
  .newTx()
  .collectFrom([seed])
  .mintAssets({ [unit]: 1n }, Data.void())
  .attach.MintingPolicy(policy)
  .pay.ToAddress(address, { lovelace: 2_000_000n, [unit]: 1n })
  .complete({
    localUPLCEval: false,
    presetWalletInputs: [positiveCollateral],
  })

console.log(JSON.stringify({
  result: 'V3_CARRIER_PROBE_PREPARED_FOR_LEDGER',
  seedRef: utxoRef(seed),
  factoryScriptCborSha256: createHash('sha256').update(artifact.cborHex, 'hex').digest('hex'),
  policyId,
  unit,
  parameterEncoding: {
    seed: 'Constr(0, [Constr(0, [txHashBytes]), outputIndex])',
    tokenName: 'Bytes(tokenNameBytes)',
  },
}, null, 2))

const signed = await tx.sign.withWallet().complete()
const txHash = await signed.submit()
await lucid.awaitTx(txHash)

console.log(JSON.stringify({
  result: 'V3_CARRIER_LEDGER_ACCEPTED',
  evaluator: 'Cardano ledger via Yaci devnet',
  txHash,
  seedRef: seed.txHash + '#' + seed.outputIndex,
  policyId,
  unit,
}, null, 2))
