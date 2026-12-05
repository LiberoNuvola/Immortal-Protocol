import {
  findAuthority,
  totalAuthorityWeight,
  validateAuthorityState,
  type TrustedAuthorityState
} from "./authority.js";

import {
  verifyEd25519,
  type Ed25519Verifier
} from "./crypto.js";

import {
  encodeLocalizedPrecommitPayload,
  hasGrandpaQuorum,
  type GrandpaJustification
} from "./grandpa.js";

import {
  bytesToHex,
  equalBytes
} from "./scale.js";

import {
  verifyHeaderEvidence,
  type GrandpaAncestryHeader,
  type VerifiedHeader
} from "./ancestry.js";

export interface CanonicalCheckpoint {
  chainId: string;
  genesisHash: Uint8Array;
  blockHash: Uint8Array;
  blockNumber: bigint;
}

export type VerificationErrorCode =
  | "INVALID_AUTHORITY_STATE"
  | "CHAIN_ID_MISMATCH"
  | "GENESIS_HASH_MISMATCH"
  | "SET_ID_MISMATCH"
  | "TARGET_HASH_MISMATCH"
  | "TARGET_NUMBER_MISMATCH"
  | "INVALID_SIGNER"
  | "UNKNOWN_AUTHORITY"
  | "DUPLICATE_SIGNER"
  | "COMMIT_TARGET_NOT_PRECOMMIT_GHOST"
  | "AMBIGUOUS_PRECOMMIT_GHOST"
  | "INVALID_SIGNATURE"
  | "INSUFFICIENT_WEIGHT"
  | "INVALID_ANCESTRY"
  | "ANCESTRY_NOT_VERIFIED"
  | "DUPLICATE_ANCESTRY_HEADER"
  | "REDUNDANT_ANCESTRY_HEADER"
  | "PRECOMMIT_TARGET_MISSING"
  | "PRECOMMIT_TARGET_NUMBER_MISMATCH"
  | "PRECOMMIT_TARGET_NOT_DESCENDANT";

export class VerificationError extends Error {
  readonly code: VerificationErrorCode;

  constructor(
    code: VerificationErrorCode,
    message = code
  ) {
    super(message);
    this.name = "VerificationError";
    this.code = code;
  }
}

export interface VerificationResult {
  verified: true;
  chainId: string;
  genesisHash: Uint8Array;
  targetHash: Uint8Array;
  targetNumber: bigint;
  round: bigint;
  setId: bigint;
  signedWeight: bigint;
  totalWeight: bigint;
}

export interface VerificationOptions {
  verifyAncestry: boolean;
}

/**
 * Verify that every GRANDPA precommit target is structurally connected to the
 * commit target through the supplied vote ancestry headers.
 *
 * This is deliberately exported for FinalityProof verification; it does not
 * alter the existing verifier's authority-set trust boundary.
 */
/**
 * Verify a Substrate GRANDPA justification using the round base and GHOST
 * rules implemented by finality-grandpa 0.16.2.
 *
 * The round base is the lowest precommit target from a trusted voter. All
 * precommit targets (including duplicates, equivocations and non-voters)
 * must have a complete ancestry route to that base. Exact repeated headers
 * collapse in Substrate's AncestryChain HashMap and are therefore accepted.
 *
 * VoteTracker counts one weight per voter: an exact repeated (precommit,
 * signature) is ignored; the first distinct second vote marks an equivocation;
 * later distinct votes are ignored. An equivocator's weight is then included
 * at every node in the round's vote graph. The commit target must be the
 * resulting precommit-GHOST, not the ancestry base.
 */
export function verifyJustificationAncestry(
  justification: GrandpaJustification,
  trusted: TrustedAuthorityState
): void {
  const precommits = justification.commit.precommits;
  if (precommits.length === 0) {
    throw new VerificationError("INSUFFICIENT_WEIGHT");
  }

  const trustedKeys = new Set(
    trusted.authorities.map(authority => bytesToHex(authority.publicKey))
  );
  const trustedPrecommits = precommits.filter(
    signed => trustedKeys.has(bytesToHex(signed.signer))
  );

  if (trustedPrecommits.length === 0) {
    throw new VerificationError("INSUFFICIENT_WEIGHT");
  }

  const lowestByNumber = (
    votes: typeof precommits
  ): typeof precommits[number]["precommit"] => {
    let base = votes[0]!.precommit;
    for (const signed of votes.slice(1)) {
      if (signed.precommit.targetNumber < base.targetNumber) {
        base = signed.precommit;
      }
    }
    return base;
  };

  // validate_commit uses only voters from the trusted set to construct the
  // round graph and determine its base.
  const roundBase = lowestByNumber(trustedPrecommits);

  // The Substrate wrapper's subsequent ancestry check deliberately chooses
  // the lowest precommit across the entire commit, including non-voters.
  const ancestryBase = lowestByNumber(precommits);

  const verified = new Map<string, VerifiedHeader>();
  for (const evidence of justification.votesAncestries ?? []) {
    let checked: VerifiedHeader;
    try {
      checked = verifyHeaderEvidence(evidence);
    } catch {
      throw new VerificationError("INVALID_ANCESTRY");
    }

    const key = bytesToHex(checked.hash);
    const previous = verified.get(key);
    if (previous) {
      // Substrate's AncestryChain collects into a HashMap: exact repeated
      // headers collapse; conflicting bytes under one hash are impossible
      // for valid hash evidence and are rejected here.
      if (!equalBytes(previous.rawHeader, checked.rawHeader)) {
        throw new VerificationError("DUPLICATE_ANCESTRY_HEADER");
      }
      continue;
    }
    verified.set(key, checked);
  }

  const routeFor = (
    targetHash: Uint8Array,
    targetNumber: bigint,
    baseHash: Uint8Array,
    baseNumber: bigint
  ): string[] => {
    if (targetHash.length !== 32) {
      throw new VerificationError("PRECOMMIT_TARGET_MISSING");
    }
    if (targetNumber < 0n || targetNumber > 0xffffffffn) {
      throw new VerificationError("PRECOMMIT_TARGET_NUMBER_MISMATCH");
    }
    if (baseHash.length !== 32) {
      throw new VerificationError("PRECOMMIT_TARGET_MISSING");
    }

    const baseKey = bytesToHex(baseHash);
    const targetKey = bytesToHex(targetHash);
    if (targetKey === baseKey) {
      if (targetNumber !== baseNumber) {
        throw new VerificationError("PRECOMMIT_TARGET_NUMBER_MISMATCH");
      }
      return [baseKey];
    }

    if (targetNumber <= baseNumber) {
      throw new VerificationError("PRECOMMIT_TARGET_NOT_DESCENDANT");
    }

    let currentHash = targetHash;
    let currentNumber = targetNumber;
    const route: string[] = [];
    const seen = new Set<string>();

    while (!equalBytes(currentHash, baseHash)) {
      const currentKey = bytesToHex(currentHash);
      if (seen.has(currentKey)) {
        throw new VerificationError("INVALID_ANCESTRY");
      }
      seen.add(currentKey);

      const header = verified.get(currentKey);
      if (!header) {
        throw new VerificationError("PRECOMMIT_TARGET_NOT_DESCENDANT");
      }
      if (header.number !== currentNumber) {
        throw new VerificationError("PRECOMMIT_TARGET_NUMBER_MISMATCH");
      }

      route.push(currentKey);
      currentHash = header.parentHash;
      currentNumber -= 1n;

      if (currentNumber < baseNumber) {
        throw new VerificationError("PRECOMMIT_TARGET_NOT_DESCENDANT");
      }
    }

    if (currentNumber !== baseNumber) {
      throw new VerificationError("PRECOMMIT_TARGET_NUMBER_MISMATCH");
    }

    route.push(baseKey);
    return route;
  };

  // Match the Substrate wrapper's outer check: every signed precommit,
  // including non-voters, must be a descendant/equal of ancestryBase, and
  // every supplied header must be used by at least one such route.
  const ancestryRoutes = precommits.map(signed =>
    routeFor(
      signed.precommit.targetHash,
      signed.precommit.targetNumber,
      ancestryBase.targetHash,
      ancestryBase.targetNumber
    )
  );
  const usedHeaders = new Set<string>();
  for (const route of ancestryRoutes) {
    for (const key of route) {
      if (key !== bytesToHex(ancestryBase.targetHash)) usedHeaders.add(key);
    }
  }

  for (const key of verified.keys()) {
    if (!usedHeaders.has(key)) {
      throw new VerificationError("REDUNDANT_ANCESTRY_HEADER");
    }
  }

  // validate_commit separately requires every trusted-voter precommit,
  // including repeats and both sides of equivocations, to descend from the
  // trusted-voter round base. The wrapper's all-precommit ancestry base above
  // does not replace this check: it can be lower because of non-voter votes.
  for (const signed of trustedPrecommits) {
    routeFor(
      signed.precommit.targetHash,
      signed.precommit.targetNumber,
      roundBase.targetHash,
      roundBase.targetNumber
    );
  }

  // Build the round's VoteGraph from the trusted voter set only. The first
  // unique vote from each voter determines its graph route. Equivocations
  // contribute the voter's weight to every node, exactly as Context::weight
  // does in finality-grandpa 0.16.2.
  const groups = new Map<string, {
    authority: TrustedAuthorityState["authorities"][number];
    seenVotes: Set<string>;
    votes: typeof precommits[number][];
  }>();

  for (const signed of precommits) {
    const signerKey = bytesToHex(signed.signer);
    const authority = trusted.authorities.find(candidate =>
      equalBytes(candidate.publicKey, signed.signer)
    );
    if (!authority) continue;

    let group = groups.get(signerKey);
    if (!group) {
      group = { authority, seenVotes: new Set<string>(), votes: [] };
      groups.set(signerKey, group);
    }

    const voteKey = [
      bytesToHex(signed.precommit.targetHash),
      signed.precommit.targetNumber.toString(),
      bytesToHex(signed.signature)
    ].join(":");

    if (group.seenVotes.has(voteKey)) continue;
    group.seenVotes.add(voteKey);

    // VoteTracker stores only a single vote or the first two distinct votes.
    if (group.votes.length < 2) group.votes.push(signed);
  }

  const voteGroups = [...groups.values()];
  const participatingWeight = voteGroups.reduce(
    (sum, group) => sum + group.authority.weight,
    0n
  );
  const totalWeight = totalAuthorityWeight(trusted);

  if (!hasGrandpaQuorum(participatingWeight, totalWeight)) {
    throw new VerificationError("INSUFFICIENT_WEIGHT");
  }

  const equivocationWeight = voteGroups.reduce(
    (sum, group) => group.votes.length > 1
      ? sum + group.authority.weight
      : sum,
    0n
  );

  const normalRoutes: Array<{ weight: bigint; route: string[] }> = [];
  const candidateHeaders = new Map<string, VerifiedHeader>();

  for (const group of voteGroups) {
    const first = group.votes[0];
    if (!first) continue;

    const route = routeFor(
      first.precommit.targetHash,
      first.precommit.targetNumber,
      roundBase.targetHash,
      roundBase.targetNumber
    );

    for (const key of route) {
      if (key === bytesToHex(roundBase.targetHash)) continue;
      const header = verified.get(key);
      if (header) candidateHeaders.set(key, header);
    }

    if (group.votes.length === 1) {
      normalRoutes.push({ weight: group.authority.weight, route });
    }
  }

  let ghostHash = new Uint8Array(roundBase.targetHash);
  let ghostNumber = roundBase.targetNumber;

  while (true) {
    const children = [...candidateHeaders.entries()].filter(([, header]) =>
      header.number === ghostNumber + 1n &&
      equalBytes(header.parentHash, ghostHash)
    );

    const qualifying = children.filter(([key]) => {
      const normalWeight = normalRoutes.reduce(
        (sum, vote) => vote.route.includes(key) ? sum + vote.weight : sum,
        0n
      );
      return hasGrandpaQuorum(
        equivocationWeight + normalWeight,
        totalWeight
      );
    });

    if (qualifying.length === 0) break;
    if (qualifying.length > 1) {
      throw new VerificationError("AMBIGUOUS_PRECOMMIT_GHOST");
    }

    const [nextKey, nextHeader] = qualifying[0]!;
    if (bytesToHex(nextHeader.hash) !== nextKey) {
      throw new VerificationError("INVALID_ANCESTRY");
    }
    ghostHash = new Uint8Array(nextHeader.hash);
    ghostNumber = nextHeader.number;
  }

  if (!equalBytes(ghostHash, justification.commit.targetHash)) {
    throw new VerificationError("COMMIT_TARGET_NOT_PRECOMMIT_GHOST");
  }
  if (ghostNumber !== justification.commit.targetNumber) {
    throw new VerificationError("TARGET_NUMBER_MISMATCH");
  }
}

function snapshotCheckpoint(input: CanonicalCheckpoint): CanonicalCheckpoint {
  return {
    chainId: input.chainId,
    genesisHash: new Uint8Array(input.genesisHash),
    blockHash: new Uint8Array(input.blockHash),
    blockNumber: input.blockNumber
  };
}

function snapshotTrustedAuthorityState(input: TrustedAuthorityState): TrustedAuthorityState {
  return {
    chainId: input.chainId,
    genesisHash: new Uint8Array(input.genesisHash),
    setId: input.setId,
    authorities: input.authorities.map(authority => ({
      publicKey: new Uint8Array(authority.publicKey),
      weight: authority.weight
    }))
  };
}

function snapshotJustification(input: GrandpaJustification): GrandpaJustification {
  return {
    round: input.round,
    commit: {
      targetHash: new Uint8Array(input.commit.targetHash),
      targetNumber: input.commit.targetNumber,
      precommits: input.commit.precommits.map(signed => ({
        precommit: {
          targetHash: new Uint8Array(signed.precommit.targetHash),
          targetNumber: signed.precommit.targetNumber
        },
        signer: new Uint8Array(signed.signer),
        signature: new Uint8Array(signed.signature)
      }))
    },
    votesAncestries: (input.votesAncestries ?? []).map(header => ({
      hash: new Uint8Array(header.hash),
      parentHash: new Uint8Array(header.parentHash),
      number: header.number,
      stateRoot: new Uint8Array(header.stateRoot),
      extrinsicsRoot: new Uint8Array(header.extrinsicsRoot),
      digest: {
        logs: header.digest.logs.map(log => {
          if (log.kind === "RuntimeEnvironmentUpdated") return { kind: log.kind };
          if (log.kind === "Other") return { kind: log.kind, data: new Uint8Array(log.data) };
          return { kind: log.kind, engineId: new Uint8Array(log.engineId), data: new Uint8Array(log.data) };
        })
      },
      rawHeader: new Uint8Array(header.rawHeader),
      encoding: header.encoding
    }))
  };
}

export async function verifyFinality(
  checkpointInput: CanonicalCheckpoint,
  justificationInput: GrandpaJustification,
  trustedInput: TrustedAuthorityState,
  crypto: Ed25519Verifier,
  optionsInput: VerificationOptions
): Promise<VerificationResult> {
  // Snapshot every input before the first asynchronous signature check yields.
  const checkpoint = snapshotCheckpoint(checkpointInput);
  const justification = snapshotJustification(justificationInput);
  const trusted = snapshotTrustedAuthorityState(trustedInput);
  const options = { verifyAncestry: optionsInput.verifyAncestry };

  try {
    validateAuthorityState(trusted);
  } catch {
    throw new VerificationError("INVALID_AUTHORITY_STATE");
  }

  if (checkpoint.chainId !== trusted.chainId) {
    throw new VerificationError("CHAIN_ID_MISMATCH");
  }
  if (!equalBytes(checkpoint.genesisHash, trusted.genesisHash)) {
    throw new VerificationError("GENESIS_HASH_MISMATCH");
  }

  // The set id comes only from the caller's already-authenticated authority state.
  const setId = trusted.setId;

  if (
    checkpoint.blockHash.length !== 32 ||
    justification.commit.targetHash.length !== 32
  ) {
    throw new VerificationError("TARGET_HASH_MISMATCH");
  }
  if (!equalBytes(justification.commit.targetHash, checkpoint.blockHash)) {
    throw new VerificationError("TARGET_HASH_MISMATCH");
  }
  if (justification.commit.targetNumber !== checkpoint.blockNumber) {
    throw new VerificationError("TARGET_NUMBER_MISMATCH");
  }

  const totalWeight = totalAuthorityWeight(trusted);
  const countedSigners = new Set<string>();

  // Substrate verifies every signature in the commit, even if a vote is an
  // exact duplicate, a later equivocation, or from an identity outside VoterSet.
  // Non-voters are excluded from weight by finality-grandpa::validate_commit.
  for (const signed of justification.commit.precommits) {
    if (signed.signer.length !== 32) {
      throw new VerificationError("INVALID_SIGNER");
    }
    if (signed.signature.length !== 64) {
      throw new VerificationError("INVALID_SIGNATURE");
    }

    const authority = findAuthority(trusted, signed.signer);
    const payload = encodeLocalizedPrecommitPayload(
      signed.precommit,
      justification.round,
      setId
    );
    const valid = await verifyEd25519(
      crypto,
      signed.signer,
      signed.signature,
      payload
    );
    if (!valid) {
      throw new VerificationError("INVALID_SIGNATURE");
    }

    if (authority) {
      countedSigners.add(bytesToHex(signed.signer));
    }
  }

  const signedWeight = [...countedSigners].reduce((sum, signerKey) => {
    const authority = trusted.authorities.find(
      candidate => bytesToHex(candidate.publicKey) === signerKey
    );
    return sum + (authority?.weight ?? 0n);
  }, 0n);

  if (!hasGrandpaQuorum(signedWeight, totalWeight)) {
    throw new VerificationError("INSUFFICIENT_WEIGHT");
  }

  if (options.verifyAncestry) {
    verifyJustificationAncestry(justification, trusted);
  }

  return {
    verified: true,
    chainId: trusted.chainId,
    genesisHash: trusted.genesisHash,
    targetHash: checkpoint.blockHash,
    targetNumber: checkpoint.blockNumber,
    round: justification.round,
    setId,
    signedWeight,
    totalWeight
  };
}
