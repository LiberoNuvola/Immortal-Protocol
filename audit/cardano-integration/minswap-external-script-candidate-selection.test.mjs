import test from 'node:test'
import assert from 'node:assert/strict'
import { selectDistinctPaymentCredentialCandidates } from './minswap-external-script-candidate-selection.mjs'

const A = 'a'.repeat(56)
const B = 'b'.repeat(56)
const C = 'c'.repeat(56)

test('selects one highest-ranked row per distinct script credential', () => {
  const bestA = { paymentCredential: A, outRef: 'a-best', tUsdmAtomic: 900n }
  const lowerA = { paymentCredential: A, outRef: 'a-lower', tUsdmAtomic: 10n }
  const bestB = { paymentCredential: B, outRef: 'b-best', tUsdmAtomic: 700n }
  const result = selectDistinctPaymentCredentialCandidates([bestA, lowerA, bestB], 25)

  assert.equal(result.distinctPaymentCredentialCount, 2)
  assert.deepEqual(result.selected, [bestA, bestB])
})

test('normalizes credentials for duplicate detection without mutating rows', () => {
  const lower = { paymentCredential: A, outRef: 'first' }
  const upper = { paymentCredential: A.toUpperCase(), outRef: 'duplicate' }
  const result = selectDistinctPaymentCredentialCandidates([lower, upper])

  assert.equal(result.distinctPaymentCredentialCount, 1)
  assert.deepEqual(result.selected, [lower])
  assert.equal(upper.paymentCredential, A.toUpperCase())
})

test('applies the independent requery cap after credential deduplication', () => {
  const rows = [
    { paymentCredential: A, outRef: 'a' },
    { paymentCredential: B, outRef: 'b' },
    { paymentCredential: C, outRef: 'c' },
  ]
  const result = selectDistinctPaymentCredentialCandidates(rows, 2)

  assert.equal(result.distinctPaymentCredentialCount, 3)
  assert.deepEqual(result.selected, rows.slice(0, 2))
})

test('handles empty rows and a zero requery limit', () => {
  assert.deepEqual(selectDistinctPaymentCredentialCandidates([]), {
    distinctPaymentCredentialCount: 0,
    selected: [],
  })
  assert.deepEqual(selectDistinctPaymentCredentialCandidates([{ paymentCredential: A }], 0), {
    distinctPaymentCredentialCount: 1,
    selected: [],
  })
})


test('covers every distinct script when the configured cap exceeds the candidate set', () => {
  const rows = Array.from({ length: 33 }, (_, index) => ({
    paymentCredential: index.toString(16).padStart(56, '0'),
    outRef: `script-${index}`,
  }))
  const result = selectDistinctPaymentCredentialCandidates(rows, 40)

  assert.equal(result.distinctPaymentCredentialCount, 33)
  assert.equal(result.selected.length, 33)
  assert.deepEqual(result.selected, rows)
})

test('rejects malformed candidate inputs and unsafe limits', () => {
  assert.throws(() => selectDistinctPaymentCredentialCandidates(null), TypeError)
  assert.throws(() => selectDistinctPaymentCredentialCandidates([{ paymentCredential: 'not-a-hash' }]), TypeError)
  assert.throws(() => selectDistinctPaymentCredentialCandidates([], -1), RangeError)
  assert.throws(() => selectDistinctPaymentCredentialCandidates([], 1.5), RangeError)
})
