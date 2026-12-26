import { sameSubstrateHeader } from "./snapshot-binding.js";

export interface HistoricalCandidateBlockLike {
  readonly block?: {
    readonly header?: unknown;
  };
}

export interface HistoricalCandidateHttpClient<TBlock extends HistoricalCandidateBlockLike> {
  chainGetBlockHash(blockNumber: number): Promise<unknown>;
  chainGetBlock(blockHash: string): Promise<TBlock>;
}

export interface HistoricalCandidateHeader {
  readonly number: number;
  readonly hash: string;
  readonly header: unknown;
}

export interface BoundHistoricalCandidate<TBlock> {
  readonly number: number;
  readonly hash: string;
  readonly signed: TBlock;
}

function normalizeHash(value: unknown, field: string): string {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value)) {
    throw new Error(field + ": expected 32-byte hash");
  }
  return value.toLowerCase();
}

function normalizedBlockNumber(value: unknown): string | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    return String(value);
  }
  if (typeof value === "string" && /^0x[0-9a-f]+$/i.test(value)) {
    return BigInt(value).toString();
  }
  if (typeof value === "string" && /^\d+$/.test(value)) {
    return BigInt(value).toString();
  }
  return null;
}

/**
 * Bind a WebSocket-captured historical candidate to the public HTTP route.
 *
 * The candidate is accepted only when:
 * - the HTTP height lookup resolves to the exact candidate hash;
 * - the block fetched by that hash contains the same complete Substrate
 *   header (parent, number, state root, extrinsics root and digest logs);
 * - the returned header number equals the requested candidate height.
 *
 * A hash mismatch returns null so the caller may consider its separately
 * verified local-snapshot route. A malformed or mismatched HTTP block fails
 * closed. This helper does not verify the FRNK payload, finality, authority
 * provenance or historical state availability.
 */
export async function bindHistoricalCandidateViaHttp<
  TBlock extends HistoricalCandidateBlockLike,
>(
  candidate: HistoricalCandidateHeader,
  client: HistoricalCandidateHttpClient<TBlock>,
): Promise<BoundHistoricalCandidate<TBlock> | null> {
  if (!Number.isSafeInteger(candidate.number) || candidate.number <= 0) {
    throw new Error("HISTORICAL_CANDIDATE_NUMBER_INVALID");
  }

  const candidateHash = normalizeHash(candidate.hash, "candidate hash");
  const heightHash = normalizeHash(
    await client.chainGetBlockHash(candidate.number),
    "HTTP candidate height hash",
  );

  if (heightHash !== candidateHash) {
    return null;
  }

  const signed = await client.chainGetBlock(candidateHash);
  if (
    signed === null ||
    typeof signed !== "object" ||
    signed.block === null ||
    typeof signed.block !== "object" ||
    signed.block.header === undefined
  ) {
    throw new Error("HTTP_CANDIDATE_BLOCK_MALFORMED");
  }

  const header = signed.block.header;
  if (normalizedBlockNumber((header as Record<string, unknown>).number) !== String(candidate.number)) {
    throw new Error("HTTP_CANDIDATE_HEADER_NUMBER_MISMATCH");
  }
  if (!sameSubstrateHeader(candidate.header, header)) {
    throw new Error("HTTP_CANDIDATE_HEADER_FIELDS_MISMATCH");
  }

  return {
    number: candidate.number,
    hash: candidateHash,
    signed,
  };
}
