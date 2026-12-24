import { describe, expect, it } from 'vitest'

import { assertYaciCollateralDisjointness } from './assert-yaci-collateral-disjointness'

const spendingHash = '11'.repeat(32)
const collateralHash = '22'.repeat(32)
const referenceHash = '33'.repeat(32)

describe('Yaci collateral evidence guard', () => {
  it('classifies spending, reference and collateral inputs independently', () => {
    const result = assertYaciCollateralDisjointness(
      {
        inputs: [
          { tx_hash: spendingHash, output_index: 0 },
          { tx_hash: collateralHash, output_index: 1, collateral: true },
          { tx_hash: referenceHash, output_index: 2, reference: true },
        ],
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

  it('fails closed when Yaci omits collateral inputs for a Plutus transaction', () => {
    expect(() => assertYaciCollateralDisjointness(
      {
        inputs: [
          { tx_hash: spendingHash, output_index: 0 },
          { tx_hash: referenceHash, output_index: 2, reference: true },
        ],
      },
      {
        spending: [spendingHash + '#0'],
        reference: [referenceHash + '#2'],
      },
      'TEST',
    )).toThrow(/contains no collateral inputs/)
  })
})
