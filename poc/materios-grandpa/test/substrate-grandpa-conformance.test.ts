import { blake2b } from "@noble/hashes/blake2.js";
import { describe, expect, it } from "vitest";

import { verifyFinality } from "../src/verifier.js";
import type { TrustedAuthorityState } from "../src/authority.js";
import type { Ed25519Verifier } from "../src/crypto.js";
import { encodeMateriosHeader, MATERIOS_HEADER_ENCODING, type GrandpaAncestryHeader, type GrandpaDigest } from "../src/ancestry.js";
import type { GrandpaJustification } from "../src/grandpa.js";

const cryptoAcceptingRecordedVector: Ed25519Verifier = {
  async verify() {
    // These tests isolate Substrate commit/round semantics. Cryptographic
    // signature vectors remain covered independently by verifier-b3-03c.test.ts.
    return true;
  },
};

const digest: GrandpaDigest = { logs: [] };
const zeroHash = new Uint8Array(32);

function state(): TrustedAuthorityState {
  return {
    chainId: "materios",
    genesisHash: new Uint8Array(32).fill(0x01),
    setId: 4343n,
    authorities: [1, 2, 3, 4].map((id) => ({
      publicKey: new Uint8Array(32).fill(id),
      weight: 1n,
    })),
  };
}

function header(number: bigint, parentHash: Uint8Array, salt: number): GrandpaAncestryHeader {
  const decoded = {
    parentHash,
    number,
    stateRoot: new Uint8Array(32).fill(salt),
    extrinsicsRoot: new Uint8Array(32).fill(0x33),
    digest,
  };
  const rawHeader = encodeMateriosHeader(decoded);
  return {
    ...decoded,
    rawHeader,
    hash: blake2b(rawHeader, { dkLen: 32 }),
    encoding: MATERIOS_HEADER_ENCODING,
  };
}

function signed(signer: number, target: GrandpaAncestryHeader, signatureByte = 0x55) {
  return {
    precommit: {
      targetHash: target.hash,
      targetNumber: target.number,
    },
    signer: new Uint8Array(32).fill(signer),
    signature: new Uint8Array(64).fill(signatureByte),
  };
}

function justification(
  commitTarget: GrandpaAncestryHeader,
  precommits: ReturnType<typeof signed>[],
  votesAncestries: GrandpaAncestryHeader[],
): GrandpaJustification {
  return {
    round: 17n,
    commit: {
      targetHash: commitTarget.hash,
      targetNumber: commitTarget.number,
      precommits,
    },
    votesAncestries,
  };
}

async function verify(j: GrandpaJustification) {
  return verifyFinality(
    {
      chainId: "materios",
      genesisHash: new Uint8Array(32).fill(0x01),
      blockHash: j.commit.targetHash,
      blockNumber: j.commit.targetNumber,
    },
    j,
    state(),
    cryptoAcceptingRecordedVector,
    { verifyAncestry: true },
  );
}

describe("Substrate finality-grandpa 0.16.2 commit conformance", () => {
  it("uses the lowest precommit as the round base and accepts the actual precommit GHOST", async () => {
    const base = header(100n, zeroHash, 0x20);
    const child = header(101n, base.hash, 0x21);
    const target = header(102n, child.hash, 0x22);

    const result = await verify(justification(
      target,
      [
        signed(1, base),
        signed(2, target),
        signed(3, target),
        signed(4, target),
      ],
      [target, child],
    ));

    expect(result).toMatchObject({
      verified: true,
      targetNumber: 102n,
      signedWeight: 4n,
      totalWeight: 4n,
    });
  });

  it("rejects a claimed target above the GHOST when only two of four voters precommit on that branch", async () => {
    const base = header(100n, zeroHash, 0x30);
    const child = header(101n, base.hash, 0x31);
    const target = header(102n, child.hash, 0x32);

    await expect(verify(justification(
      target,
      [
        signed(1, base),
        signed(2, base),
        signed(3, target),
        signed(4, target),
      ],
      [target, child],
    ))).rejects.toMatchObject({
      code: "COMMIT_TARGET_NOT_PRECOMMIT_GHOST",
    });
  });

  it("ignores exact duplicate precommits for weight, while accepting repeated ancestry headers", async () => {
    const base = header(100n, zeroHash, 0x40);
    const target = header(101n, base.hash, 0x41);

    const result = await verify(justification(
      target,
      [
        signed(1, target, 0x11),
        signed(1, target, 0x11),
        signed(2, target, 0x22),
        signed(3, target, 0x33),
        signed(4, base, 0x44),
      ],
      [target, target],
    ));

    expect(result.signedWeight).toBe(4n);
    expect(result.totalWeight).toBe(4n);
  });

  it("does not multiply one voter's weight when the same precommit is repeated", async () => {
    const base = header(100n, zeroHash, 0x50);

    await expect(verify(justification(
      base,
      [
        signed(1, base, 0x11),
        signed(1, base, 0x11),
        signed(1, base, 0x11),
      ],
      [],
    ))).rejects.toMatchObject({
      code: "INSUFFICIENT_WEIGHT",
    });
  });

  it("counts one equivocating authority's weight globally for the round", async () => {
    const base = header(100n, zeroHash, 0x60);
    const otherFork = header(101n, base.hash, 0x61);
    const targetParent = header(101n, base.hash, 0x62);
    const target = header(102n, targetParent.hash, 0x63);

    const result = await verify(justification(
      target,
      [
        signed(1, otherFork, 0x11),
        signed(1, target, 0x12),
        signed(2, target, 0x21),
        signed(3, target, 0x31),
        signed(4, base, 0x41),
      ],
      [otherFork, target, targetParent],
    ));

    expect(result).toMatchObject({
      verified: true,
      targetNumber: 102n,
      signedWeight: 4n,
      totalWeight: 4n,
    });
  });

  it("recognizes two signatures over the same precommit as an equivocation in the round tracker", async () => {
    const base = header(100n, zeroHash, 0x70);
    const target = header(101n, base.hash, 0x71);

    const result = await verify(justification(
      target,
      [
        signed(1, target, 0x11),
        signed(1, target, 0x12),
        signed(2, target, 0x21),
        signed(3, target, 0x31),
        signed(4, base, 0x41),
      ],
      [target],
    ));

    expect(result.signedWeight).toBe(4n);
  });

  it("ignores further distinct precommits after recording one equivocation, but still validates their ancestry", async () => {
    const base = header(100n, zeroHash, 0x80);
    const firstFork = header(101n, base.hash, 0x81);
    const secondFork = header(101n, base.hash, 0x82);
    const targetParent = header(101n, base.hash, 0x83);
    const target = header(102n, targetParent.hash, 0x84);

    const result = await verify(justification(
      target,
      [
        signed(1, firstFork, 0x11),
        signed(1, target, 0x12),
        signed(1, secondFork, 0x13),
        signed(2, target, 0x21),
        signed(3, target, 0x31),
        signed(4, base, 0x41),
      ],
      [firstFork, secondFork, target, targetParent],
    ));

    expect(result.signedWeight).toBe(4n);
    expect(result.targetNumber).toBe(102n);
  });

  it("ignores valid signatures from non-voters when calculating the voter-set weight", async () => {
    const base = header(100n, zeroHash, 0x90);
    const target = header(101n, base.hash, 0x91);

    const result = await verify(justification(
      target,
      [
        signed(1, target, 0x11),
        signed(2, target, 0x22),
        signed(3, target, 0x33),
        signed(99, target, 0x44),
      ],
      [],
    ));

    expect(result.signedWeight).toBe(3n);
    expect(result.totalWeight).toBe(4n);
  });

  it("uses the trusted-voter base for GHOST but the all-precommit base for Substrate's outer ancestry proof", async () => {
    const ancestryBase = header(100n, zeroHash, 0xb0);
    const parent = header(101n, ancestryBase.hash, 0xb1);
    const target = header(102n, parent.hash, 0xb2);

    const result = await verify(justification(
      target,
      [
        signed(1, target, 0x11),
        signed(2, target, 0x22),
        signed(3, target, 0x33),
        // Non-voter supplies the lower outer ancestry base. It contributes no
        // weight to the round graph, but Substrate still checks its signature
        // and requires its header route in the wrapper's ancestry pass.
        {
          precommit: { targetHash: ancestryBase.hash, targetNumber: ancestryBase.number },
          signer: new Uint8Array(32).fill(99),
          signature: new Uint8Array(64).fill(0x44),
        },
      ],
      [target, parent],
    ));

    expect(result.signedWeight).toBe(3n);
    expect(result.totalWeight).toBe(4n);
  });

  it("rejects a trusted voter's fork that is below the all-commit base but not below the round's trusted-voter base", async () => {
    const outerBase = header(100n, zeroHash, 0xb5);
    const roundBase = header(101n, outerBase.hash, 0xb6);
    const competingFork = header(101n, outerBase.hash, 0xb7);
    const child = header(102n, roundBase.hash, 0xb8);

    await expect(verify(justification(
      child,
      [
        signed(1, roundBase, 0x11),
        signed(2, competingFork, 0x22),
        signed(3, child, 0x33),
        signed(4, child, 0x44),
        {
          precommit: { targetHash: outerBase.hash, targetNumber: outerBase.number },
          signer: new Uint8Array(32).fill(99),
          signature: new Uint8Array(64).fill(0x55),
        },
      ],
      [roundBase, competingFork, child],
    ))).rejects.toMatchObject({
      code: "PRECOMMIT_TARGET_NOT_DESCENDANT",
    });
  });

  it("rejects ancestry headers not used by any precommit route", async () => {
    const base = header(100n, zeroHash, 0xa0);
    const target = header(101n, base.hash, 0xa1);
    const unrelated = header(101n, base.hash, 0xa2);

    await expect(verify(justification(
      target,
      [
        signed(1, target),
        signed(2, target),
        signed(3, target),
      ],
      [target, unrelated],
    ))).rejects.toMatchObject({
      code: "REDUNDANT_ANCESTRY_HEADER",
    });
  });
});
