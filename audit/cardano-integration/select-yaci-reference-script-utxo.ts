/**
 * Selects the exact Yaci-indexed UTxO containing a requested reference script.
 * A transaction may emit both the script output and a change output, so txHash
 * alone is not a sufficient selector.
 */
export interface YaciReferenceScriptOutput {
  output_index?: unknown
  reference_script_hash?: unknown
}

export interface ReferenceScriptUtxo {
  txHash: string
  outputIndex: number
}

export function selectYaciReferenceScriptUtxo<T extends ReferenceScriptUtxo>(
  transactionHash: string,
  transactionOutputs: unknown,
  addressUtxos: readonly T[],
  expectedScriptHash: string,
  label: string,
): T {
  const normalizedTxHash = transactionHash.toLowerCase()
  const normalizedScriptHash = expectedScriptHash.toLowerCase()

  if (!/^[0-9a-f]{64}$/.test(normalizedTxHash)) {
    throw new Error(label + ': malformed reference transaction hash')
  }
  if (!/^[0-9a-f]{56}$/.test(normalizedScriptHash)) {
    throw new Error(label + ': malformed expected reference script hash')
  }
  if (!Array.isArray(transactionOutputs)) {
    throw new Error(label + ': Yaci transaction details have no outputs array')
  }

  const matchingOutputs = (transactionOutputs as YaciReferenceScriptOutput[]).filter((output) =>
    output !== null &&
    typeof output === 'object' &&
    typeof output.reference_script_hash === 'string' &&
    output.reference_script_hash.toLowerCase() === normalizedScriptHash,
  )

  if (matchingOutputs.length !== 1) {
    throw new Error(
      label + ': expected exactly one output with reference_script_hash ' +
      normalizedScriptHash + ', found ' + matchingOutputs.length,
    )
  }

  const outputIndex = matchingOutputs[0].output_index
  if (
    typeof outputIndex !== 'number' ||
    !Number.isSafeInteger(outputIndex) ||
    outputIndex < 0
  ) {
    throw new Error(label + ': matching reference-script output has a malformed output_index')
  }

  const matches = addressUtxos.filter((utxo) =>
    utxo.txHash.toLowerCase() === normalizedTxHash &&
    utxo.outputIndex === outputIndex,
  )
  if (matches.length !== 1) {
    throw new Error(
      label + ': expected exactly one materialized UTxO for ' +
      normalizedTxHash + '#' + outputIndex + ', found ' + matches.length,
    )
  }

  return matches[0]
}
