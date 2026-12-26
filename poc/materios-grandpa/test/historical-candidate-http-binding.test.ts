import { describe, expect, it, vi } from "vitest";

import {
  bindHistoricalCandidateViaHttp,
  type HistoricalCandidateHttpClient,
} from "../src/historical-candidate-http-binding.js";

const CANDIDATE_HASH = "0x" + "ab".repeat(32);
const OTHER_HASH = "0x" + "cd".repeat(32);

const HEADER: {
  parentHash: string;
  number: string;
  stateRoot: string;
  extrinsicsRoot: string;
  digest: { logs: string[] };
} = {
  parentHash: "0x" + "11".repeat(32),
  number: "0x264c00",
  stateRoot: "0x" + "22".repeat(32),
  extrinsicsRoot: "0x" + "33".repeat(32),
  digest: {
    logs: ["0x066175726101"],
  },
};

const SIGNED_BLOCK = {
  block: {
    header: HEADER,
    extrinsics: [],
  },
  justifications: null,
};

function client(
  overrides: Partial<HistoricalCandidateHttpClient<typeof SIGNED_BLOCK>> = {},
): HistoricalCandidateHttpClient<typeof SIGNED_BLOCK> {
  return {
    chainGetBlockHash: vi.fn(async () => CANDIDATE_HASH),
    chainGetBlock: vi.fn(async () => SIGNED_BLOCK),
    ...overrides,
  };
}

describe("bindHistoricalCandidateViaHttp", () => {
  it("binds an exact historical height, block hash and complete HTTP header", async () => {
    const rpc = client();

    const bound = await bindHistoricalCandidateViaHttp(
      {
        number: 2_509_824,
        hash: CANDIDATE_HASH,
        header: HEADER,
      },
      rpc,
    );

    expect(bound).toEqual({
      number: 2_509_824,
      hash: CANDIDATE_HASH,
      signed: SIGNED_BLOCK,
    });
    expect(rpc.chainGetBlockHash).toHaveBeenCalledWith(2_509_824);
    expect(rpc.chainGetBlock).toHaveBeenCalledWith(CANDIDATE_HASH);
  });

  it("returns no binding when the HTTP height resolves to another hash", async () => {
    const chainGetBlock = vi.fn(async () => SIGNED_BLOCK);
    const rpc = client({
      chainGetBlockHash: vi.fn(async () => OTHER_HASH),
      chainGetBlock,
    });

    const bound = await bindHistoricalCandidateViaHttp(
      {
        number: 2_509_824,
        hash: CANDIDATE_HASH,
        header: HEADER,
      },
      rpc,
    );

    expect(bound).toBeNull();
    expect(chainGetBlock).not.toHaveBeenCalled();
  });

  it("rejects a matching height hash whose fetched header fields differ", async () => {
    const alteredBlock = {
      ...SIGNED_BLOCK,
      block: {
        ...SIGNED_BLOCK.block,
        header: {
          ...HEADER,
          stateRoot: "0x" + "44".repeat(32),
        },
      },
    };
    const rpc = client({
      chainGetBlock: vi.fn(async () => alteredBlock),
    });

    await expect(
      bindHistoricalCandidateViaHttp(
        {
          number: 2_509_824,
          hash: CANDIDATE_HASH,
          header: HEADER,
        },
        rpc,
      ),
    ).rejects.toThrow("HTTP_CANDIDATE_HEADER_FIELDS_MISMATCH");
  });

  it("rejects a fetched header whose block number differs from the candidate height", async () => {
    const alteredBlock = {
      ...SIGNED_BLOCK,
      block: {
        ...SIGNED_BLOCK.block,
        header: {
          ...HEADER,
          number: "0x264c01",
        },
      },
    };
    const rpc = client({
      chainGetBlock: vi.fn(async () => alteredBlock),
    });

    await expect(
      bindHistoricalCandidateViaHttp(
        {
          number: 2_509_824,
          hash: CANDIDATE_HASH,
          header: HEADER,
        },
        rpc,
      ),
    ).rejects.toThrow("HTTP_CANDIDATE_HEADER_NUMBER_MISMATCH");
  });

  it("rejects malformed candidate metadata before making an RPC call", async () => {
    const rpc = client();

    await expect(
      bindHistoricalCandidateViaHttp(
        {
          number: Number.MAX_SAFE_INTEGER + 1,
          hash: CANDIDATE_HASH,
          header: HEADER,
        },
        rpc,
      ),
    ).rejects.toThrow("HISTORICAL_CANDIDATE_NUMBER_INVALID");
    expect(rpc.chainGetBlockHash).not.toHaveBeenCalled();
  });
});
