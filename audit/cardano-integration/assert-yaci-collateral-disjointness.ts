/**
 * Validates the spending, reference, and collateral input classes returned by
 * Yaci Store's GET /txs/{hash} transaction-details endpoint.
 *
 * The separate GET /txs/{hash}/utxos endpoint in the pinned Yaci Store build
 * exposes only inputs and outputs; it omits collateral_inputs and
 * reference_inputs. Callers must use the transaction-details endpoint so
 * missing input roles cannot be mistaken for an empty or spending-only set.
 */
export interface YaciInputSeparation {
  spendingReferences: string[]
  referenceReferences: string[]
  collateralReferences: string[]
}

type ExpectedInputReferences = {
  spending: readonly string[]
  reference: readonly string[]
}

type TransactionDetailsShape = {
  inputs?: unknown
  collateral_inputs?: unknown
  reference_inputs?: unknown
}

function normalizeExpectedReference(value: string, label: string): string {
  const normalized = value.toLowerCase()
  if (!/^[0-9a-f]{64}#[0-9]+$/.test(normalized)) {
    throw new Error(label + ' contains a malformed expected UTxO reference: ' + value)
  }
  return normalized
}

function inputReference(rawInput: unknown, index: number, role: string, label: string): string {
  if (rawInput === null || typeof rawInput !== 'object') {
    throw new Error(label + ': malformed Yaci ' + role + ' input at index ' + index)
  }
  const input = rawInput as Record<string, unknown>
  const txHash = input.tx_hash
  const outputIndex = input.output_index
  if (
    typeof txHash !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(txHash) ||
    typeof outputIndex !== 'number' ||
    !Number.isSafeInteger(outputIndex) ||
    outputIndex < 0
  ) {
    throw new Error(label + ': malformed Yaci ' + role + ' input reference at index ' + index)
  }
  return txHash.toLowerCase() + '#' + outputIndex
}

export function assertYaciCollateralDisjointness(
  transactionDetails: unknown,
  expected: ExpectedInputReferences,
  label: string,
): YaciInputSeparation {
  if (transactionDetails === null || typeof transactionDetails !== 'object') {
    throw new Error(label + ': Yaci transaction-details response is not an object')
  }

  const details = transactionDetails as TransactionDetailsShape
  if (!Array.isArray(details.inputs)) {
    throw new Error(label + ': Yaci transaction-details response has no inputs array')
  }
  if (!Array.isArray(details.collateral_inputs)) {
    throw new Error(label + ': Yaci transaction-details response has no collateral_inputs array; use GET /txs/{hash}, not /txs/{hash}/utxos')
  }
  if (!Array.isArray(details.reference_inputs)) {
    throw new Error(label + ': Yaci transaction-details response has no reference_inputs array; use GET /txs/{hash}, not /txs/{hash}/utxos')
  }

  const spending = new Set<string>()
  const reference = new Set<string>()
  const collateral = new Set<string>()
  const seen = new Set<string>()

  const collect = (items: unknown[], target: Set<string>, role: string) => {
    for (const [index, rawInput] of items.entries()) {
      const referenceId = inputReference(rawInput, index, role, label)
      if (seen.has(referenceId)) {
        throw new Error(label + ': duplicated UTxO reference across Yaci input classes: ' + referenceId)
      }
      seen.add(referenceId)
      target.add(referenceId)
    }
  }

  collect(details.inputs, spending, 'spending')
  collect(details.reference_inputs, reference, 'reference')
  collect(details.collateral_inputs, collateral, 'collateral')

  const expectedSpending = expected.spending.map((value) =>
    normalizeExpectedReference(value, label + ' spending references'),
  )
  const expectedReference = expected.reference.map((value) =>
    normalizeExpectedReference(value, label + ' reference references'),
  )

  for (const referenceId of expectedSpending) {
    if (!spending.has(referenceId)) {
      throw new Error(label + ': expected spending input is not classified as spending: ' + referenceId)
    }
  }
  for (const referenceId of expectedReference) {
    if (!reference.has(referenceId)) {
      throw new Error(label + ': expected reference input is not classified as reference: ' + referenceId)
    }
  }

  if (collateral.size === 0) {
    throw new Error(label + ': Yaci transaction-details response contains no collateral inputs for a Plutus transaction')
  }

  return {
    spendingReferences: [...spending].sort(),
    referenceReferences: [...reference].sort(),
    collateralReferences: [...collateral].sort(),
  }
}
