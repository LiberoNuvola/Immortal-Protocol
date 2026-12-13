/**
 * Agent A — canonical Issue with a counterfeit parallel Counter.
 *
 * LOCAL YACI ONLY. This is an adversarial characterization of the CURRENT
 * unmarked Counter/MintPolicy topology, not a production implementation.
 *
 * Sequence:
 *  1. Execute one full canonical Issue through the real Plutus MintPolicy,
 *     CounterValidator and B1PrizePool validator.
 *  2. Leave its real Counter continuation (n+1) unspent.
 *  3. Create a second public-address Counter UTxO with stale datum n.
 *  4. Attempt a second otherwise-canonical Issue using only that counterfeit
 *     Counter input. The expected security finding is duplicate serial mint:
 *     the same ticket asset unit is minted again while the real Counter stays.
 *
 * Important: the current MintPolicy encodes serial n as a one-byte token name.
 * This probe does NOT claim to exercise the proposed U53BE7-V1 candidate.
 *
 * Runtime note (2026-12-13): script topology is built via lucid-evolution utils
 * facade (same path as TicketIssued/EXPIRE harnesses). Legacy lucid-cardano
 * Lucid.new() is intentionally avoided because Yaci cost-model shape triggers
 * "CostModel operation 166 out of bounds".
 */
import {
  CML,
  Constr,
  Data,
  Lucid,
  Blockfrost,
  getAddressDetails,
  scriptFromNative,
  mintingPolicyToId,
  validatorToScriptHash,
  validatorToAddress,
  type Script,
  type UTxO,
} from '@lucid-evolution/lucid'

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

import {
  buildScriptsFromLucid,
  counterValidator as rawCounterValidator,
} from '../../src/loadValidator'
import { defaultPrizeTable } from '../../src/gameRules'
import { encodeBeaconTarget, ticketCommitment, toHex } from '../../src/beacon'

throw new Error('INCOMPLETE_PUSH: full probe body must be restored from local artifact canonical-issue-counter-forgery-yaci.ts')
