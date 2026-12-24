import { describe, expect, it } from 'vitest'

import { selectYaciReferenceScriptUtxo } from './select-yaci-reference-script-utxo'

const transactionHash = '11'.repeat(32)
const scriptHash = 'aa'.repeat(28)

describe('Yaci reference-script UTxO selection', () => {
  it('selects by on-ledger script hash and exact output index, not provider ordering', () => {
    const changeOutput = { txHash: transactionHash, outputIndex: 1, lovelace: 8_000_000n }
    const scriptOutput = { txHash: transactionHash, outputIndex: 0, lovelace: 2_000_000n }

    const selected = selectYaciReferenceScriptUtxo(
      transactionHash,
      [
        { output_index: 0, reference_script_hash: scriptHash },
        { output_index: 1, reference_script_hash: null },
      ],
      [changeOutput, scriptOutput],
      scriptHash,
      'TEST',
    )

    expect(selected).toBe(scriptOutput)
    expect(selected.outputIndex).toBe(0)
  })

  it('fails closed when the expected reference script is not present on-chain', () => {
    expect(() => selectYaciReferenceScriptUtxo(
      transactionHash,
      [{ output_index: 0, reference_script_hash: 'bb'.repeat(28) }],
      [{ txHash: transactionHash, outputIndex: 0 }],
      scriptHash,
      'TEST',
    )).toThrow(/expected exactly one output with reference_script_hash/)
  })

  it('fails closed when the matching script output is not materialized at the exact index', () => {
    expect(() => selectYaciReferenceScriptUtxo(
      transactionHash,
      [{ output_index: 0, reference_script_hash: scriptHash }],
      [{ txHash: transactionHash, outputIndex: 1 }],
      scriptHash,
      'TEST',
    )).toThrow(/expected exactly one materialized UTxO/)
  })

  it('fails closed if more than one output claims the same script hash', () => {
    expect(() => selectYaciReferenceScriptUtxo(
      transactionHash,
      [
        { output_index: 0, reference_script_hash: scriptHash },
        { output_index: 1, reference_script_hash: scriptHash },
      ],
      [
        { txHash: transactionHash, outputIndex: 0 },
        { txHash: transactionHash, outputIndex: 1 },
      ],
      scriptHash,
      'TEST',
    )).toThrow(/expected exactly one output/)
  })
})
