import {
  blake2b
} from "@noble/hashes/blake2.js";

import {
  describe,
  expect,
  it
} from "vitest";

import {
  verifyFinality
} from "../src/verifier.js";

import type {
  GrandpaJustification
} from "../src/grandpa.js";

import type {
  TrustedAuthorityState
} from "../src/authority.js";

import type {
  Ed25519Verifier
} from "../src/crypto.js";

import {
  encodeMateriosHeader,
  MATERIOS_HEADER_ENCODING,
  type GrandpaAncestryHeader,
  type GrandpaDigest
} from "../src/ancestry.js";

function makeState(
  weights = [1n, 1n, 1n, 1n]
): TrustedAuthorityState {
  return {
    chainId: "materios",
    genesisHash:
      new Uint8Array(32).fill(0x01),
    setId: 0n,
    authorities: weights.map(
      (weight, index) => ({
        publicKey:
          new Uint8Array(32).fill(
            index + 1
          ),
        weight
      })
    )
  };
}

function makeCheckpoint() {
  return {
    chainId: "materios",
    genesisHash:
      new Uint8Array(32).fill(0x01),
    blockHash:
      new Uint8Array(32).fill(0xaa),
    blockNumber: 100n
  };
}

function makeCheckpointFromHeader(
  header: GrandpaAncestryHeader
) {
  return {
    chainId: "materios",
    genesisHash:
      new Uint8Array(32).fill(0x01),
    blockHash:
      header.hash,
    blockNumber:
      header.number
  };
}

function makeJustification(
  signers: number[]
): GrandpaJustification {
  return {
    round: 7n,
    commit: {
      targetHash:
        new Uint8Array(32).fill(0xaa),
      targetNumber: 100n,
      precommits: signers.map(
        signer => ({
          precommit: {
            targetHash:
              new Uint8Array(32).fill(
                0xbb
              ),
            targetNumber: 99n
          },
          signature:
            new Uint8Array(64).fill(0x55),
          signer:
            new Uint8Array(32).fill(
              signer
            )
        })
      )
    },
    votesAncestries: []
  };
}

const alwaysValidCrypto: Ed25519Verifier = {
  async verify() {
    return true;
  }
};

const emptyDigest: GrandpaDigest = {
  logs: []
};

function syntheticHeader(
  number: bigint,
  parentHash: Uint8Array
): GrandpaAncestryHeader {
  const decoded = {
    parentHash,
    number,
    stateRoot:
      new Uint8Array(32).fill(0x22),
    extrinsicsRoot:
      new Uint8Array(32).fill(0x33),
    digest: emptyDigest
  };

  const rawHeader =
    encodeMateriosHeader(decoded);

  return {
    ...decoded,
    rawHeader,
    hash:
      blake2b(
        rawHeader,
        { dkLen: 32 }
      ),
    encoding:
      MATERIOS_HEADER_ENCODING
  };
}

function makeValidAncestry(): GrandpaAncestryHeader[] {
  const commitTarget =
    syntheticHeader(
      100n,
      new Uint8Array(32)
    );

  const precommitTarget =
    syntheticHeader(
      101n,
      commitTarget.hash
    );

  return [
    precommitTarget
  ];
}

function makeValidJustification(): GrandpaJustification {
  const ancestry =
    makeValidAncestry();

  const commitTarget =
    syntheticHeader(
      100n,
      new Uint8Array(32)
    );

  const precommitTarget =
    ancestry[0];

  return {
    round: 7n,
    commit: {
      targetHash:
        commitTarget.hash,
      targetNumber:
        commitTarget.number,
      precommits: [
        1,
        2,
        3
      ].map(
        signer => ({
          precommit: {
            targetHash:
              precommitTarget.hash,
            targetNumber:
              precommitTarget.number
          },
          signature:
            new Uint8Array(
              64
            ).fill(0x55),
          signer:
            new Uint8Array(
              32
            ).fill(signer)
        })
      )
    },
    votesAncestries:
      ancestry
  };
}

describe("verifier", () => {
  it(
    "does not count a non-voter toward the trusted set's quorum",
    async () => {
      await expect(
        verifyFinality(
          makeCheckpoint(),
          makeJustification([99]),
          makeState(),
          alwaysValidCrypto,
          {
            verifyAncestry:
              false
          }
        )
      ).rejects.toMatchObject({
        code:
          "INSUFFICIENT_WEIGHT"
      });
    }
  );

  it(
    "counts a repeated identical precommit only once for its signer",
    async () => {
      const result = await verifyFinality(
        makeCheckpoint(),
        makeJustification([1, 1, 2, 3]),
        makeState(),
        alwaysValidCrypto,
        { verifyAncestry: false }
      );
      expect(result.signedWeight).toBe(3n);
    }
  );

  it(
    "rejects insufficient quorum",
    async () => {
      await expect(
        verifyFinality(
          makeCheckpoint(),
          makeJustification([
            1,
            2
          ]),
          makeState(),
          alwaysValidCrypto,
          {
            verifyAncestry:
              false
          }
        )
      ).rejects.toMatchObject({
        code:
          "INSUFFICIENT_WEIGHT"
      });
    }
  );

  it(
    "rejects wrong checkpoint hash",
    async () => {
      const checkpoint =
        makeCheckpoint();

      checkpoint.blockHash =
        new Uint8Array(
          32
        ).fill(0xcc);

      await expect(
        verifyFinality(
          checkpoint,
          makeJustification([
            1,
            2,
            3
          ]),
          makeState(),
          alwaysValidCrypto,
          {
            verifyAncestry:
              false
          }
        )
      ).rejects.toMatchObject({
        code:
          "TARGET_HASH_MISMATCH"
      });
    }
  );

  it(
    "rejects wrong checkpoint number",
    async () => {
      const checkpoint =
        makeCheckpoint();

      checkpoint.blockNumber =
        101n;

      await expect(
        verifyFinality(
          checkpoint,
          makeJustification([
            1,
            2,
            3
          ]),
          makeState(),
          alwaysValidCrypto,
          {
            verifyAncestry:
              false
          }
        )
      ).rejects.toMatchObject({
        code:
          "TARGET_NUMBER_MISMATCH"
      });
    }
  );

  it(
    "does not silently accept ancestry as verified",
    async () => {
      await expect(
        verifyFinality(
          makeCheckpoint(),
          makeJustification([
            1,
            2,
            3
          ]),
          makeState(),
          alwaysValidCrypto,
          {
            verifyAncestry:
              true
          }
        )
      ).rejects.toMatchObject({
        code:
          "COMMIT_TARGET_NOT_PRECOMMIT_GHOST"
      });
    }
  );

  it(
    "can verify a single trusted set without ancestry phase",
    async () => {
      const result =
        await verifyFinality(
          makeCheckpoint(),
          makeJustification([
            1,
            2,
            3
          ]),
          makeState(),
          alwaysValidCrypto,
          {
            verifyAncestry:
              false
          }
        );

      expect(
        result.verified
      ).toBe(true);

      expect(
        result.setId
      ).toBe(0n);

      expect(
        result.signedWeight
      ).toBe(3n);

      expect(
        result.totalWeight
      ).toBe(4n);
    }
  );

  it(
    "accepts a commit target that is the precommit GHOST above the round base",
    async () => {
      const base = syntheticHeader(100n, new Uint8Array(32));
      const parent = syntheticHeader(101n, base.hash);
      const commitTarget = syntheticHeader(102n, parent.hash);
      const justification: GrandpaJustification = {
        round: 7n,
        commit: {
          targetHash: commitTarget.hash,
          targetNumber: commitTarget.number,
          precommits: [
            { precommit: { targetHash: base.hash, targetNumber: base.number }, signature: new Uint8Array(64).fill(0x11), signer: new Uint8Array(32).fill(1) },
            ...[2, 3, 4].map(signer => ({
              precommit: { targetHash: commitTarget.hash, targetNumber: commitTarget.number },
              signature: new Uint8Array(64).fill(0x55),
              signer: new Uint8Array(32).fill(signer)
            }))
          ]
        },
        votesAncestries: [commitTarget, parent]
      };

      const result = await verifyFinality(
        makeCheckpointFromHeader(commitTarget),
        justification,
        makeState(),
        alwaysValidCrypto,
        { verifyAncestry: true }
      );

      expect(result.verified).toBe(true);
      expect(result.targetNumber).toBe(102n);
      expect(result.signedWeight).toBe(4n);
      expect(result.totalWeight).toBe(4n);
    }
  );

  it(
    "rejects a missing intermediate header between a precommit and the round base",
    async () => {
      const base = syntheticHeader(100n, new Uint8Array(32));
      const missingIntermediate = syntheticHeader(101n, base.hash);
      const target = syntheticHeader(102n, missingIntermediate.hash);
      const justification: GrandpaJustification = {
        round: 7n,
        commit: {
          targetHash: target.hash,
          targetNumber: target.number,
          precommits: [
            { precommit: { targetHash: base.hash, targetNumber: base.number }, signature: new Uint8Array(64).fill(0x11), signer: new Uint8Array(32).fill(1) },
            ...[2, 3, 4].map(signer => ({
              precommit: { targetHash: target.hash, targetNumber: target.number },
              signature: new Uint8Array(64).fill(0x55),
              signer: new Uint8Array(32).fill(signer)
            }))
          ]
        },
        votesAncestries: [target]
      };

      await expect(
        verifyFinality(
          makeCheckpointFromHeader(target),
          justification,
          makeState(),
          alwaysValidCrypto,
          { verifyAncestry: true }
        )
      ).rejects.toMatchObject({
        code: "PRECOMMIT_TARGET_NOT_DESCENDANT"
      });
    }
  );

  it(
    "rejects a precommit target whose claimed number disagrees with its authenticated header",
    async () => {
      const base = syntheticHeader(100n, new Uint8Array(32));
      const target = syntheticHeader(101n, base.hash);
      const justification: GrandpaJustification = {
        round: 7n,
        commit: {
          targetHash: target.hash,
          targetNumber: target.number,
          precommits: [
            { precommit: { targetHash: base.hash, targetNumber: base.number }, signature: new Uint8Array(64).fill(0x11), signer: new Uint8Array(32).fill(1) },
            ...[2, 3, 4].map(signer => ({
              precommit: { targetHash: target.hash, targetNumber: 102n },
              signature: new Uint8Array(64).fill(0x55),
              signer: new Uint8Array(32).fill(signer)
            }))
          ]
        },
        votesAncestries: [target]
      };

      await expect(
        verifyFinality(
          makeCheckpointFromHeader(target),
          justification,
          makeState(),
          alwaysValidCrypto,
          { verifyAncestry: true }
        )
      ).rejects.toMatchObject({
        code: "PRECOMMIT_TARGET_NUMBER_MISMATCH"
      });
    }
  );

  it(
    "rejects a commit target that is not the precommit GHOST on the authenticated vote graph",
    async () => {
      const base = syntheticHeader(100n, new Uint8Array(32));
      const votedTarget = syntheticHeader(101n, base.hash);
      const differentTarget = syntheticHeader(101n, base.hash);
      // Give the competing target a distinct canonical header hash.
      differentTarget.stateRoot.fill(0x44);
      const raw = encodeMateriosHeader({
        parentHash: differentTarget.parentHash,
        number: differentTarget.number,
        stateRoot: differentTarget.stateRoot,
        extrinsicsRoot: differentTarget.extrinsicsRoot,
        digest: emptyDigest
      });
      differentTarget.rawHeader = raw;
      differentTarget.hash = blake2b(raw, { dkLen: 32 });

      const justification: GrandpaJustification = {
        round: 7n,
        commit: {
          targetHash: differentTarget.hash,
          targetNumber: differentTarget.number,
          precommits: [
            { precommit: { targetHash: base.hash, targetNumber: base.number }, signature: new Uint8Array(64).fill(0x11), signer: new Uint8Array(32).fill(1) },
            ...[2, 3, 4].map(signer => ({
              precommit: { targetHash: votedTarget.hash, targetNumber: votedTarget.number },
              signature: new Uint8Array(64).fill(0x55),
              signer: new Uint8Array(32).fill(signer)
            }))
          ]
        },
        votesAncestries: [votedTarget]
      };

      await expect(
        verifyFinality(
          makeCheckpointFromHeader(differentTarget),
          justification,
          makeState(),
          alwaysValidCrypto,
          { verifyAncestry: true }
        )
      ).rejects.toMatchObject({
        code: "COMMIT_TARGET_NOT_PRECOMMIT_GHOST"
      });
    }
  );
});
});

describe("B3-A chain identity regression", () => {
  it("rejects mismatched genesis with identical authority keys", async () => {
    const checkpoint = makeCheckpoint();
    checkpoint.genesisHash = new Uint8Array(32).fill(0xfe);
    await expect(
      verifyFinality(
        checkpoint,
        makeJustification([1, 2, 3]),
        makeState(),
        alwaysValidCrypto,
        { verifyAncestry: false }
      )
    ).rejects.toMatchObject({ code: "GENESIS_HASH_MISMATCH" });
  });
});


describe("B3-A chain label regression", () => {
  it("rejects mismatched chain label even with matching authority keys", async () => {
    const checkpoint = makeCheckpoint();
    checkpoint.chainId = "foreign-chain";
    await expect(
      verifyFinality(
        checkpoint,
        makeJustification([1, 2, 3]),
        makeState(),
        alwaysValidCrypto,
        { verifyAncestry: false }
      )
    ).rejects.toMatchObject({ code: "CHAIN_ID_MISMATCH" });
  });

  it("snapshots checkpoint, authority state and justification before async signature verification", async () => {
    const checkpoint = makeCheckpoint();
    const trusted = makeState();
    const justification = makeJustification([1, 2, 3]);
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { entered = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    const crypto: Ed25519Verifier = {
      async verify() {
        entered();
        await gate;
        return true;
      }
    };

    try {
      const pending = verifyFinality(
        checkpoint,
        justification,
        trusted,
        crypto,
        { verifyAncestry: false }
      );
      await waiting;

      checkpoint.blockHash.fill(0xcc);
      checkpoint.genesisHash.fill(0xdd);
      Object.assign(trusted, { setId: 4261n });
      trusted.genesisHash.fill(0xee);
      trusted.authorities[0]!.publicKey.fill(0xff);
      justification.commit.targetHash.fill(0xab);
      justification.commit.precommits[0]!.signature.fill(0x00);
      release();

      await expect(pending).resolves.toMatchObject({
        verified: true,
        setId: 0n,
        signedWeight: 3n,
        totalWeight: 4n
      });
    } finally {
      release();
    }
  });

});
