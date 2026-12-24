import { Blockfrost, Lucid } from '@lucid-evolution/lucid'
import { readFileSync, writeFileSync } from 'node:fs'

const wallet = JSON.parse(readFileSync('/tmp/immortal-yaci-test-wallet.json', 'utf8'))
const lucid = await Lucid(
  new Blockfrost('http://127.0.0.1:8080/api/v1', ''),
  'Preprod',
)
lucid.selectWallet.fromSeed(wallet.seed)

const address = await lucid.wallet().address()
const utxos = await lucid.wallet().getUtxos()
const balance = utxos.reduce((sum, u) => sum + (u.assets.lovelace ?? 0n), 0n)

if (address !== wallet.address) throw new Error('wallet address mismatch')
if (utxos.length === 0 || balance <= 0n) {
  throw new Error(`Yaci wallet is not funded: address=${address} utxos=${utxos.length} balance=${balance}`)
}

const tx = await lucid
  .newTx()
  // Keep a distinct fee-capable wallet output for the V3 unconsumed-seed negative twin.
// The probe needs an alternate input of at least 2 ADA, separate from its configured seed.
.pay.ToAddress(address, { lovelace: 3_000_000n })
  .complete()

const signed = await tx.sign.withWallet().complete()
const txCbor = signed.toCBOR()
const txHash = await signed.submit()
await lucid.awaitTx(txHash)

const txUtxoResponse = await fetch('http://127.0.0.1:8080/api/v1/txs/' + txHash + '/utxos')
if (!txUtxoResponse.ok) {
  throw new Error('Yaci smoke tx/utxos query failed: HTTP ' + txUtxoResponse.status)
}
const txUtxos = await txUtxoResponse.json()
const economicInputs = (txUtxos.inputs ?? []).filter(
  (input) => input.collateral !== true && input.reference !== true,
)
const inputRefs = economicInputs.map((input) => {
  if (
    typeof input.tx_hash !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(input.tx_hash) ||
    typeof input.output_index !== 'number' ||
    !Number.isSafeInteger(input.output_index) ||
    input.output_index < 0
  ) {
    throw new Error('Yaci smoke transaction contains a malformed consumed input reference')
  }
  return input.tx_hash.toLowerCase() + '#' + input.output_index
})
if (inputRefs.length === 0 || new Set(inputRefs).size !== inputRefs.length) {
  throw new Error('Yaci smoke transaction did not provide a unique non-empty consumed input set')
}

writeFileSync('audit/yaci-evidence/ledger-smoke.json', JSON.stringify({
  purpose: 'real-local-cardano-ledger-smoke',
  address,
  inputUtxos: utxos.length,
  inputBalance: balance.toString(),
  txHash,
  txCbor,
  inputRefs,
  txUtxos,
}, null, 2))

console.log(JSON.stringify({ address, txHash, txCbor }, null, 2))
