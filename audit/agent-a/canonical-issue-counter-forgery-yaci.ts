/**
 * TEMPORARY fail-closed stub.
 *
 * The full probe body (~46KB) could not be pushed intact through the MCP
 * write path in this session. Restore before any Yaci evidence claim:
 *
 *   git checkout d4992a83c109e24b42072195b5d1a948525e55fd -- \
 *     audit/agent-a/canonical-issue-counter-forgery-yaci.ts
 *
 * Then apply Evolution utils facade (drop LegacyLucid / lucid-cardano):
 * buildScriptsFromLucid({ ...lucid, utils: { validatorToScriptHash,
 *   mintingPolicyToId,
 *   validatorToAddress: (s) => validatorToAddress('Preprod', s) } } as any, ...)
 *
 * See Linear LIB-5 checkpoint 2026-12-13.
 */
throw new Error(
  'PROBE_BODY_NOT_RESTORED: checkout d4992a8 probe then apply Evolution facade (LIB-5)',
)
