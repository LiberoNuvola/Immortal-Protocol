/**
 * Validates the input classes returned by Yaci's transaction-UTxO endpoint.
 *
 * Cardano spending, reference, and collateral inputs are distinct ledger
 * roles. This guard fails closed if Yaci omits input references, duplicates a
 * reference across roles, or fails to report an expected script/reference UTxO.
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

function normalizeExpectedReference(value: string, label: string): string {
  const normalized = value.toLowerCase()
  if (!/^[0-9a-f]{64}#[0-9]+$/.test(normalized)) {
    throw new Error(label + ' contains a malformed expected UTxO reference: ' + value)
  }
  return normalized
}

export function assertYaciCollateralDisjointness(
  transactionUtxos: unknown,
  expected: ExpectedInputReferences,
  label: string,
): YaciInputSeparation {
  if (
    transactionUtxos === null ||
    typeof transactionUtxos !== 'object' ||
    !Array.isArray((transactionUtxos as { inputs?: unknown }).inputs)
  ) {
    throw new Error(label + ': Yaci transaction UTxO response has no inputs array')
  }

  const inputs = (transactionUtxos as { inputs: unknown[] }).inputs
  const spending = new Set<string>()
  const reference = new Set<string>()
  const collateral = new Set<string>()
  const seen = new Set<string>()

  for (const [index, rawInput] of inputs.entries()) {
    if (rawInput === null || typeof rawInput !== 'object') {
      throw new Error(label + ': malformed Yaci input at index ' + index)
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
      throw new Error(label + ': malformed Yaci input reference at index ' + index)
    }

    const referenceId = txHash.toLowerCase() + '#' + outputIndex
    if (seen.has(referenceId)) {
      throw new Error(label + ': duplicated UTxO reference in Yaci input classes: ' + referenceId)
    }
    seen.add(referenceId)

    const isCollateral = input.collateral === true
    const isReference = input.reference === true
    if (isCollateral && isReference) {
      throw new Error(label + ': one UTxO is marked both collateral and reference: ' + referenceId)
    }
    if (isCollateral) collateral.add(referenceId)
    else if (isReference) reference.add(referenceId)
    else spending.add(referenceId)
  }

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
    throw new Error(label + ': Yaci transaction UTxO response contains no collateral inputs for a Plutus transaction')
  }

  for (const referenceId of collateral) {
    if (spending.has(referenceId) || reference.has(referenceId)) {
      throw new Error(label + ': collateral input overlaps spending/reference input: ' + referenceId)
    }
  }

  return {
    spendingReferences: [...spending].sort(),
    referenceReferences: [...reference].sort(),
    collateralReferences: [...collateral].sort(),
  }
}
