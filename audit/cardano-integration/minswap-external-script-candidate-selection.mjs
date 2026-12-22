/**
 * Select one independently rechecked UTxO candidate per distinct payment
 * credential. Input order is the observer's deterministic ranking; the first
 * row for each script is therefore retained. This is discovery evidence only,
 * never a protocol or DEX classification.
 */
export function selectDistinctPaymentCredentialCandidates(rows, limit = 25) {
  if (!Array.isArray(rows)) {
    throw new TypeError('CANDIDATE_ROWS_MUST_BE_AN_ARRAY')
  }
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new RangeError('CANDIDATE_LIMIT_MUST_BE_A_NON_NEGATIVE_SAFE_INTEGER')
  }

  const byCredential = new Map()
  for (const row of rows) {
    const credential = row?.paymentCredential
    if (typeof credential !== 'string' || !/^[0-9a-f]{56}$/i.test(credential)) {
      throw new TypeError('CANDIDATE_PAYMENT_CREDENTIAL_MUST_BE_28_BYTE_HASH')
    }
    const key = credential.toLowerCase()
    if (!byCredential.has(key)) byCredential.set(key, row)
  }

  return {
    distinctPaymentCredentialCount: byCredential.size,
    selected: [...byCredential.values()].slice(0, limit),
  }
}
