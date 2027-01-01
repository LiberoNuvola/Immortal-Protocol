{-# LANGUAGE ViewPatterns #-}
{-# LANGUAGE DataKinds #-}
{-# LANGUAGE NoImplicitPrelude #-}
{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE ScopedTypeVariables #-}
{-# LANGUAGE TemplateHaskell #-}

module B1LegacyAdapter
  ( LegacyProjectionError (..)
  , legacyB1ToV3
  , legacyB1ToAggregateV3View
  , legacyB1ToUniversalEconomicState
  , directV2B1ToUniversalEconomicState
  , b1PoolProtectedCapital
  , b1DirectClaimMarginValid
  , v3ToLegacyB1
  , legacyAggregateMatchesV3
  , legacyProjectionIsLossless
  , legacySuspendedMask
  ) where

import PlutusLedgerApi.V2
import PlutusTx
import PlutusTx.Prelude

import Types (B1PrizePoolDatum (..), isLegacyB1PrizePoolDatum, isDirectUsdmV2Datum)
import EconomicStateV3
import UniversalEconomicState
import EconomicProfile (EconomicProfile, epMaxNormalPayoutMultiplier)
import qualified EconomicKernel
import qualified UniversalEconomicKernel
import PreRichEconomicProfile (preRichEconomicProfileV1)

data LegacyProjectionError
  = LegacyHasUnresolvedTickets
  | LegacyMissingClassComposition
  | LegacyMissingSafetyCapital
  | LegacyMissingReserveProtection
  | LegacyMissingMandatoryFutureCosts
  | LegacyMissingHistoricalControl
  | LegacyMissingJackpotLifecycle
  | LegacyAggregateMismatch
  | V3ContainsUnsupportedProtectedCapital
  | V3ContainsUnsupportedClassComposition
  | V3ContainsUnsupportedJackpotState
  | DirectDatumNotLegacy
  | LegacyDatumNotDirectV2
  deriving ()

PlutusTx.unstableMakeIsData ''LegacyProjectionError

{-# INLINABLE legacyB1ToV3 #-}
legacyB1ToV3 :: B1PrizePoolDatum -> Either LegacyProjectionError V3EconomicState
legacyB1ToV3 d
  | not (isLegacyB1PrizePoolDatum d) = Left DirectDatumNotLegacy
  | ppUnresolvedTicketCount d /= 0 = Left LegacyHasUnresolvedTickets
  | ppUnresolvedReserve d /= 0 = Left LegacyAggregateMismatch
  | ppLockedJackpot d /= 0 = Left LegacyMissingJackpotLifecycle
  | otherwise =
      Right
        (V3EconomicState
          (ppPendingLiabilities d) 0 0 0 0 0 []
          (EconomicControlState 0 0)
          (JackpotState 0 (ppJackpotThreshold d) JackpotInactive 0)
        )

{-# INLINABLE legacyB1ToAggregateV3View #-}
legacyB1ToAggregateV3View :: B1PrizePoolDatum -> V3EconomicState
legacyB1ToAggregateV3View d =
  if isLegacyB1PrizePoolDatum d
    then
      V3EconomicState
        (ppPendingLiabilities d)
        (ppUnresolvedReserve d)
        (ppUnresolvedTicketCount d)
        0 0 0
        [ TicketClassState
            0 0
            (ppUnresolvedReserve d)
            (ppUnresolvedReserve d)
            0 False
        ]
        (EconomicControlState 0 0)
        (JackpotState
          (ppLockedJackpot d)
          (ppJackpotThreshold d)
          (if ppLockedJackpot d > 0
             then JackpotLocked
             else JackpotInactive)
          0)
    else
      traceError "B1LegacyAdapter: Direct V2 datum is not a legacy V3 view"


-- | Direct legacy B1 -> application-neutral universal economic state.
--
-- Unlike the compatibility V3 view above, this function does not invent
-- per-class V3 records. It lifts only quantities that the legacy B1 datum
-- actually observes and derives the PRE-RICH worst-case exposure from the
-- application payout bound. The universal kernel receives EEV in the same
-- accounting unit as this datum.
{-# INLINABLE legacyB1ToUniversalEconomicState #-}
legacyB1ToUniversalEconomicState :: EconomicProfile -> B1PrizePoolDatum -> UniversalEconomicState
legacyB1ToUniversalEconomicState profile d =
  if isLegacyB1PrizePoolDatum d
    then
      UniversalEconomicState
        (ppPendingLiabilities d)
        (ppUnresolvedReserve d)
        (ppUnresolvedTicketCount d)
        (epMaxNormalPayoutMultiplier profile * ppUnresolvedReserve d)
        0
        0
        0
        (ppLockedJackpot d)
    else
      traceError "B1LegacyAdapter: Direct V2 datum passed to legacy projection"

-- | Direct-USDM V2 projection. The aggregate protected-capital fields are
-- identical to the legacy projection; only the EEV interpretation changes
-- at the validator boundary (ppTotalLiquidity is bound to exact physical
-- Preprod tUSDM before the universal kernel consumes it).
{-# INLINABLE directV2B1ToUniversalEconomicState #-}
directV2B1ToUniversalEconomicState
  :: EconomicProfile
  -> B1PrizePoolDatum
  -> UniversalEconomicState
directV2B1ToUniversalEconomicState profile d =
  if isDirectUsdmV2Datum d
    then
      UniversalEconomicState
        (ppPendingLiabilities d)
        (ppUnresolvedReserve d)
        (ppUnresolvedTicketCount d)
        (epMaxNormalPayoutMultiplier profile * ppUnresolvedReserve d)
        0
        0
        0
        (ppLockedJackpot d)
    else
      traceError "B1LegacyAdapter: legacy datum passed to Direct V2 projection"

-- | One protected-capital projection for both versioned B1 encodings.
-- V1 and V2 carry the same represented obligations; only EEV changes meaning.
{-# INLINABLE b1PoolProtectedCapital #-}
b1PoolProtectedCapital :: EconomicProfile -> B1PrizePoolDatum -> Integer
b1PoolProtectedCapital profile d =
  case d of
    B1PrizePoolDatum{} ->
      UniversalEconomicKernel.protectedCapital
        (legacyB1ToUniversalEconomicState profile d)
    B1DirectUsdmV2Datum{} ->
      UniversalEconomicKernel.protectedCapital
        (directV2B1ToUniversalEconomicState profile d)

-- | Shared B1 realization of the owner-ratified non-erosive Claim
-- candidate: Direct EEV must fall no faster than represented ProtectedCapital.
{-# INLINABLE b1DirectClaimMarginValid #-}
b1DirectClaimMarginValid :: Integer -> Integer -> Bool
b1DirectClaimMarginValid deltaDirectEEV deltaProtectedCapital =
  deltaDirectEEV >= deltaProtectedCapital

{-# INLINABLE hasClassComposition #-}
hasClassComposition :: [TicketClassState] -> Bool
hasClassComposition [] = False
hasClassComposition _ = True

{-# INLINABLE v3ToLegacyB1 #-}
v3ToLegacyB1
  :: Integer
  -> ScriptHash
  -> V3EconomicState
  -> Either LegacyProjectionError B1PrizePoolDatum
v3ToLegacyB1 totalLiquidity prizeHash s
  | hasClassComposition (v3Classes s) = Left V3ContainsUnsupportedClassComposition
  | v3SafetyCapital s /= 0 = Left V3ContainsUnsupportedProtectedCapital
  | v3ReserveProtection s /= 0 = Left V3ContainsUnsupportedProtectedCapital
  | v3MandatoryFutureCosts s /= 0 = Left V3ContainsUnsupportedProtectedCapital
  | jsLockedAmount (v3Jackpot s) /= 0 = Left V3ContainsUnsupportedJackpotState
  | ecsCurrentActiveClass (v3Control s) /= 0
      || ecsHighestClassEverActivated (v3Control s) /= 0 =
      Left LegacyMissingHistoricalControl
  | not (EconomicKernel.conservationInvariant preRichEconomicProfileV1 s) =
      Left LegacyAggregateMismatch
  | otherwise =
      Right
        (B1PrizePoolDatum
          totalLiquidity
          (v3CrystallizedLiabilities s)
          (v3UnresolvedReserve s)
          (v3UnresolvedTicketCount s)
          0
          (jsThreshold (v3Jackpot s))
          (legacySuspendedMask (v3Control s))
          prizeHash)

{-# INLINABLE legacyAggregateMatchesV3 #-}
legacyAggregateMatchesV3 :: B1PrizePoolDatum -> V3EconomicState -> Bool
legacyAggregateMatchesV3 d s =
     isLegacyB1PrizePoolDatum d
  && ppPendingLiabilities d == v3CrystallizedLiabilities s
  && ppUnresolvedReserve d == v3UnresolvedReserve s
  && ppUnresolvedTicketCount d == v3UnresolvedTicketCount s
  && ppLockedJackpot d == jsLockedAmount (v3Jackpot s)

{-# INLINABLE legacyProjectionIsLossless #-}
legacyProjectionIsLossless :: V3EconomicState -> Bool
legacyProjectionIsLossless s =
     case v3Classes s of [] -> True; _ -> False
  && v3SafetyCapital s == 0
  && v3ReserveProtection s == 0
  && v3MandatoryFutureCosts s == 0
  && jsLockedAmount (v3Jackpot s) == 0
  && ecsCurrentActiveClass (v3Control s) == 0
  && ecsHighestClassEverActivated (v3Control s) == 0
  && EconomicKernel.conservationInvariant preRichEconomicProfileV1 s

{-# INLINABLE legacySuspendedMask #-}
legacySuspendedMask :: EconomicControlState -> Integer
legacySuspendedMask c =
  maskFrom 0
  where
    active = ecsCurrentActiveClass c
    maskFrom i
      | i > 7 = 0
      | i > active = 2 * maskFrom (i + 1) + 1
      | otherwise = 2 * maskFrom (i + 1)
