import { describe, expect, it } from 'vitest'

import { assertYaciCollateralDisjointness } from './assert-yaci-collateral-disjointness'

const spendingHash = '11'.repeat(32)
const collateralHash = '22'.repeat(32)
const referenceHash = '33'.repeat(32)

describe('Yaci collateral evidence guard', () => {
  it('classifies the separate spending, reference and collateral arrays from transaction details', () => {
    const result = assertYaciCollateralDisjointness(
      {
        hash: '44'.repeat(32),
        inputs: [{ tx_hash: spendingHash, output_index: 0 }],
        reference_inputs: [{ tx_hash: referenceHash, output_index: 2 }],
        collateral_inputs: [{ tx_hash: collateralHash, output_index: 1 }],
        outputs: [],
      },
      {
        spending: [spendingHash + '#0'],
        reference: [referenceHash + '#2'],
      },
      'TEST',
    )

    expect(result).toEqual({
      spendingReferences: [spendingHash + '#0'],
      referenceReferences: [referenceHash + '#2'],
      collateralReferences: [collateralHash + '#1'],
    })
  })

  it('fails closed for the /txs/{hash}/utxos shape, which omits reference and collateral roles', () => {
    expect(() => assertYaciCollateralDisjointness(
      {
        hash: '44'.repeat(32),
        inputs: [{ tx_hash: spendingHash, output_index: 0 }],
        outputs: [],
      },
      {
        spending: [spendingHash + '#0'],
        reference: [referenceHash + '#2'],
      },
      'TEST',
    )).toThrow(/no collateral_inputs array.*GET \/txs\/{hash}/)
  })

  it('fails closed when transaction details explicitly contain no collateral inputs', () => {
    expect(() => assertYaciCollateralDisjointness(
      {
        inputs: [{ tx_hash: spendingHash, output_index: 0 }],
        reference_inputs: [{ tx_hash: referenceHash, output_index: 2 }],
        collateral_inputs: [],
      },
      {
        spending: [spendingHash + '#0'],
        reference: [referenceHash + '#2'],
      },
      'TEST',
    )).toThrow(/contains no collateral inputs/)
  })

  it('rejects a UTxO repeated between spending and collateral input classes', () => {
    expect(() => assertYaciCollateralDisjointness(
      {
        inputs: [{ tx_hash: spendingHash, output_index: 0 }],
        reference_inputs: [{ tx_hash: referenceHash, output_index: 2 }],
        collateral_inputs: [{ tx_hash: spendingHash, output_index: 0 }],
      },
      {
        spending: [spendingHash + '#0'],
        reference: [referenceHash + '#2'],
      },
      'TEST',
    )).toThrow(/duplicated UTxO reference across Yaci input classes/)
  })

  it('rejects a UTxO repeated across spending and reference input classes', () => {
    expect(() => assertYaciCollateralDisjointness(
      {
        inputs: [{ tx_hash: spendingHash, output_index: 0 }],
        reference_inputs: [{ tx_hash: spendingHash, output_index: 0 }],
        collateral_inputs: [{ tx_hash: collateralHash, output_index: 1 }],
      },
      {
        spending: [spendingHash + '#0'],
        reference: [spendingHash + '#0'],
      },
      'TEST',
    )).toThrow(/duplicated UTxO reference across Yaci input classes/)
  })
})
