{-# LANGUAGE DataKinds           #-}
{-# LANGUAGE NoImplicitPrelude   #-}
{-# LANGUAGE OverloadedStrings   #-}
{-# LANGUAGE ScopedTypeVariables #-}
{-# LANGUAGE TemplateHaskell     #-}
{-# LANGUAGE ViewPatterns        #-}
-- PlutusScriptV2 must not use UPLC 1.1.0 `case` on builtin pairs/lists.
{-# OPTIONS_GHC -fplugin-opt Plinth.Plugin:target-version=1.0.0 #-}

module B1PrizePool
  ( mkValidator
  , compiledValidatorFactory
  , mkDirectUsdmV2Validator
  , compiledDirectUsdmV2ValidatorFactory
  , exactDirectUsdmEev
  , claimantNetSettlementValue
  , sourceQualifiedEnterpriseValue
  , directClaimSettlementNumerator
  ) where

import PlutusLedgerApi.V2
import PlutusLedgerApi.V2.Contexts
import PlutusTx
import PlutusTx.Prelude hiding (Semigroup (..), unless)
import qualified Economic
import qualified EconomicKernel
import qualified UniversalEconomicKernel
import qualified UniversalEconomicState
import qualified PlutusTx.AssocMap as AssocMap
import qualified PlutusLedgerApi.V1.Value as LedgerValue
import B1LegacyAdapter
  ( legacyB1ToUniversalEconomicState
  , directV2B1ToUniversalEconomicState
  , b1PoolProtectedCapital
  , b1DirectClaimMarginValid
  )
import PreRichEconomicProfile ( preRichEconomicProfileV1 )
import Types
  ( B1PrizePoolDatum (..)
  , B1PrizePoolAction (..)
  , PrizeDatum (..)
  , PrizeStatus (..)
  , BeaconStatus (..)
  , isLegacyB1PrizePoolDatum
  , isDirectUsdmV2Datum
  )

import OracleTypes
  ( OracleStateId
  )

-- Internal mode selected by the compiled validator wrapper. The direct asset
-- identity is fixed in the script parameters; it is never supplied by a
-- transaction redeemer.
data PoolAccountingProfile
  = LegacyOracleProfile
  | DirectUsdmV2Profile BuiltinByteString BuiltinByteString

-- ============================================================
-- Helpers
-- ============================================================

-- | Effective pool = totalLiquidity - pendingLiabilities
--   - unresolvedReserve - lockedJackpot.
--   All values are in USDM sub-units.
--
--   NOTE:
--   unresolvedReserve is the deterministic economic reservation
--   for the ticket price. It is NOT the full worst-case payout
--   exposure of unresolved tickets.
{-# INLINABLE effectivePool #-}
effectivePool :: B1PrizePoolDatum -> Integer
effectivePool d =
  ppTotalLiquidity d
    - ppPendingLiabilities d
    - ppUnresolvedReserve d
    - ppLockedJackpot d

-- | Worst-case payout exposure of all unresolved tickets.
--
--   The legacy B1 datum does not encode per-class composition. We therefore
--   project directly to IMMORTAL's application-neutral aggregate state rather
--   than inventing a synthetic V3 class. The aggregate unresolved reserve is
--   already the exact sum of class ticket prices, so the PRE-RICH 500x bound
--   derives the exact aggregate worst-case exposure.
{-# INLINABLE worstCaseExposure #-}
worstCaseExposure :: B1PrizePoolDatum -> Integer
worstCaseExposure d =
  case d of
    B1PrizePoolDatum{} ->
      UniversalEconomicState.uesWorstCaseExposure
        (legacyB1ToUniversalEconomicState preRichEconomicProfileV1 d)
    B1DirectUsdmV2Datum{} ->
      UniversalEconomicState.uesWorstCaseExposure
        (directV2B1ToUniversalEconomicState preRichEconomicProfileV1 d)

-- | Deterministic worst-case solvency invariant.
--
--   The legacy B1 accounting unit is passed consistently as the EEV input and
--   as the universal economic state's monetary fields.
{-# INLINABLE solvencyInvariant #-}
solvencyInvariant :: B1PrizePoolDatum -> Bool
solvencyInvariant d =
  case d of
    B1PrizePoolDatum{} ->
      UniversalEconomicKernel.solvencyInvariant
        (ppTotalLiquidity d)
        (legacyB1ToUniversalEconomicState preRichEconomicProfileV1 d)
    B1DirectUsdmV2Datum{} ->
      UniversalEconomicKernel.solvencyInvariant
        (ppTotalLiquidity d)
        (directV2B1ToUniversalEconomicState preRichEconomicProfileV1 d)

{-# INLINABLE ownInputResolved #-}
ownInputResolved :: ScriptContext -> TxOut
ownInputResolved ctx =
  case findOwnInput ctx of
    Just i  -> txInInfoResolved i
    Nothing ->
      traceError "B1PrizePool: missing own input"

{-# INLINABLE ownScriptHash #-}
ownScriptHash :: ScriptContext -> ScriptHash
ownScriptHash ctx =
  case addressCredential (txOutAddress (ownInputResolved ctx)) of
    ScriptCredential h -> h
    _ ->
      traceError "B1PrizePool: own input not script"

-- | Count how many inputs are from this script.
{-# INLINABLE countOwnInputs #-}
countOwnInputs :: ScriptContext -> Integer
countOwnInputs ctx =
  let
    sh =
      ownScriptHash ctx

    go [] =
      0

    go (i:is) =
      case addressCredential (txOutAddress (txInInfoResolved i)) of
        ScriptCredential h
          | h == sh ->
              1 + go is
        _ ->
          go is

  in
    go (txInfoInputs (scriptContextTxInfo ctx))

-- | Direct Value lookup used instead of the Ledger API valueOf helper.
--
-- This preserves the same zero-on-missing semantics while traversing the
-- underlying association maps explicitly.
{-# INLINABLE assetAmount #-}
assetAmount :: Value -> CurrencySymbol -> TokenName -> Integer
assetAmount value cs tn =
  case AssocMap.lookup cs (getValue value) of
    Nothing -> 0
    Just tokens ->
      case AssocMap.lookup tn tokens of
        Nothing -> 0
        Just amount -> amount

-- | Exact Direct-USDM V2 conversion for the configured asset only.
-- A non-negative quantity must be exactly representable in protocol sub-units.
{-# INLINABLE exactDirectUsdmEev #-}
exactDirectUsdmEev
  :: BuiltinByteString
  -> BuiltinByteString
  -> Value
  -> Integer
exactDirectUsdmEev policyBytes nameBytes val =
  let
    quantity =
      assetAmount
        val
        (CurrencySymbol policyBytes)
        (TokenName nameBytes)
  in
    if lengthOfByteString policyBytes /= 28
      then traceError "B1PrizePool: Direct-USDM policy id must be 28 bytes"
      else if lengthOfByteString nameBytes > 32
        then traceError "B1PrizePool: Direct-USDM asset name exceeds 32 bytes"
        else if quantity < 0
          then traceError "B1PrizePool: negative Direct-USDM quantity"
          else if modulo quantity 10000 /= 0
            then traceError "B1PrizePool: non-representable Direct-USDM quantity"
            else divide quantity 10000

{-# INLINABLE ownerCredentialInputsValue #-}
ownerCredentialInputsValue :: PubKeyHash -> [TxInInfo] -> Value
ownerCredentialInputsValue _ [] = mempty
ownerCredentialInputsValue owner (i:is) =
  let
    resolved = txInInfoResolved i
    matches =
      case addressCredential (txOutAddress resolved) of
        PubKeyCredential pkh -> pkh == owner
        _ -> False
  in
    if matches
      then LedgerValue.unionWith (+) (txOutValue resolved) (ownerCredentialInputsValue owner is)
      else ownerCredentialInputsValue owner is

{-# INLINABLE exactEnterpriseOutputsValue #-}
exactEnterpriseOutputsValue :: PubKeyHash -> [TxOut] -> Value
exactEnterpriseOutputsValue _ [] = mempty
exactEnterpriseOutputsValue owner (o:os) =
  case txOutAddress o of
    Address (PubKeyCredential pkh) Nothing ->
      if pkh == owner
        then LedgerValue.unionWith (+) (txOutValue o) (exactEnterpriseOutputsValue owner os)
        else exactEnterpriseOutputsValue owner os
    _ ->
      exactEnterpriseOutputsValue owner os

{-# INLINABLE positiveValueDifference #-}
positiveValueDifference :: Value -> Value -> Value
positiveValueDifference outputValue inputValue =
  go (LedgerValue.flattenValue outputValue)
  where
    go [] = mempty
    go ((cs, tn, quantity):rest) =
      let
        netQuantity = quantity - assetAmount inputValue cs tn
      in
        if netQuantity > 0
          then
            LedgerValue.unionWith (+) (LedgerValue.singleton cs tn netQuantity) (go rest)
          else
            go rest

{-# INLINABLE claimantNetSettlementValue #-}
claimantNetSettlementValue :: TxInfo -> PubKeyHash -> Value
claimantNetSettlementValue info owner =
  positiveValueDifference
    (exactEnterpriseOutputsValue owner (txInfoOutputs info))
    (ownerCredentialInputsValue owner (txInfoInputs info))


-- | Locate exactly one consumed Pool input by its immutable script hash.
-- Nothing is returned when the input is absent or ambiguous.
{-# INLINABLE uniquePoolInput #-}
uniquePoolInput :: [TxInInfo] -> ScriptHash -> Maybe TxInInfo
uniquePoolInput inputs expectedHash = go inputs Nothing
  where
    go [] found = found
    go (i:is) found =
      case addressCredential (txOutAddress (txInInfoResolved i)) of
        ScriptCredential actualHash
          | actualHash == expectedHash ->
              case found of
                Just _ -> Nothing
                Nothing -> go is (Just i)
        _ -> go is found

{-# INLINABLE inputAssetQuantityOutsidePool #-}
inputAssetQuantityOutsidePool
  :: [TxInInfo]
  -> ScriptHash
  -> CurrencySymbol
  -> TokenName
  -> Integer
inputAssetQuantityOutsidePool [] _ _ _ = 0
inputAssetQuantityOutsidePool (i:is) poolHash cs tn =
  case addressCredential (txOutAddress (txInInfoResolved i)) of
    ScriptCredential h
      | h == poolHash ->
          inputAssetQuantityOutsidePool is poolHash cs tn
    _ ->
      assetAmount (txOutValue (txInInfoResolved i)) cs tn
        + inputAssetQuantityOutsidePool is poolHash cs tn

-- | Filter the complete canonical enterprise-address Value to asset units
-- whose only ordinary spending-input source is the unique B1 Pool input.
-- ADA is excluded because its transaction sources include fee, withdrawal,
-- certificate and minimum-UTxO effects outside this first qualification profile.
-- Any competing input or non-zero net mint/burn disqualifies the whole asset
-- unit; no fractional source attribution is attempted.
{-# INLINABLE sourceQualifiedEnterpriseValue #-}
sourceQualifiedEnterpriseValue
  :: TxInfo
  -> BuiltinByteString
  -> Value
  -> Value
sourceQualifiedEnterpriseValue info poolHashBytes enterpriseValue =
  case uniquePoolInput (txInfoInputs info) (ScriptHash poolHashBytes) of
    Nothing ->
      traceError "B1PrizePool: unique Pool input required for source qualification"
    Just poolInput ->
      let
        poolHash = ScriptHash poolHashBytes
        poolValue = txOutValue (txInInfoResolved poolInput)
        mintedValue = txInfoMint info

        qualify [] = mempty
        qualify ((cs, tn, quantity):rest) =
          let
            poolQuantity = assetAmount poolValue cs tn
            otherQuantity =
              inputAssetQuantityOutsidePool
                (txInfoInputs info)
                poolHash
                cs
                tn
            mintedQuantity = assetAmount mintedValue cs tn
            isAda = cs == adaSymbol && tn == adaToken
          in
            if not isAda
              && quantity > 0
              && poolQuantity > 0
              && otherQuantity == 0
              && mintedQuantity == 0
              && quantity <= poolQuantity
              then
                LedgerValue.unionWith (+) (LedgerValue.singleton cs tn quantity) (qualify rest)
              else
                qualify rest
      in
        qualify (LedgerValue.flattenValue enterpriseValue)

-- | Exact Direct-USDM V2 Claim settlement numerator. Unlike the legacy
-- per-asset ceiling conversion, this sums quote-weighted atomic quantities
-- first and compares the single numerator to payout * precision.
{-# INLINABLE directClaimSettlementNumerator #-}
directClaimSettlementNumerator
  :: TxInfo
  -> BuiltinByteString
  -> Value
  -> OracleStateId
  -> PubKeyHash
  -> Integer
directClaimSettlementNumerator
  info
  poolHashBytes
  enterpriseValue
  oracleState
  oraclePublisher =
    go
      (LedgerValue.flattenValue
        (sourceQualifiedEnterpriseValue
          info
          poolHashBytes
          enterpriseValue))
  where
    go [] = 0
    go ((cs, tn, quantity):rest) =
      let
        price =
          Economic.oraclePriceFor
            (txInfoReferenceInputs info)
            oracleState
            oraclePublisher
            info
            (unCurrencySymbol cs)
            (unTokenName tn)
      in
        quantity * price + go rest

{-# INLINABLE protectedCapital #-}
protectedCapital :: B1PrizePoolDatum -> Integer
protectedCapital =
  b1PoolProtectedCapital preRichEconomicProfileV1

{-# INLINABLE poolProtectedCapitalDelta #-}
poolProtectedCapitalDelta :: B1PrizePoolDatum -> B1PrizePoolDatum -> Integer
poolProtectedCapitalDelta before after =
  protectedCapital after - protectedCapital before

-- | Protocol singleton token helpers.
--
-- A valid PrizePool transaction must carry exactly one unit of
-- the pool authority NFT from the unique Pool input to the unique
-- continuing Pool output.
{-# INLINABLE tokenAmountInInputs #-}
tokenAmountInInputs
  :: TxInfo
  -> CurrencySymbol
  -> TokenName
  -> Integer
tokenAmountInInputs info cs tn =
  go (txInfoInputs info)
  where
    go [] =
      0

    go (i:is) =
      assetAmount
        (txOutValue (txInInfoResolved i))
        cs
        tn
        + go is

{-# INLINABLE tokenAmountInOutputs #-}
tokenAmountInOutputs
  :: TxInfo
  -> CurrencySymbol
  -> TokenName
  -> Integer
tokenAmountInOutputs info cs tn =
  go (txInfoOutputs info)
  where
    go [] =
      0

    go (o:os) =
      assetAmount
        (txOutValue o)
        cs
        tn
        + go os

{-# INLINABLE singletonPoolTokenValid #-}
singletonPoolTokenValid
  :: ScriptContext
  -> BuiltinByteString
  -> BuiltinByteString
  -> Bool
singletonPoolTokenValid ctx poolPolicy poolName =
  let
    info =
      scriptContextTxInfo ctx

    cs =
      CurrencySymbol poolPolicy

    tn =
      TokenName poolName

    inputAmount =
      tokenAmountInInputs
        info
        cs
        tn

    outputAmount =
      tokenAmountInOutputs
        info
        cs
        tn

    ownInputAmount =
      assetAmount
        (txOutValue (ownInputResolved ctx))
        cs
        tn

    ownOutputAmount =
      assetAmount
        (ownOutputValue ctx)
        cs
        tn
  in
       inputAmount == 1
    && outputAmount == 1
    && ownInputAmount == 1
    && ownOutputAmount == 1

{-# INLINABLE findSingleContinuingDatum #-}
findSingleContinuingDatum
  :: ScriptContext
  -> Maybe B1PrizePoolDatum
findSingleContinuingDatum ctx =
  let
    info =
      scriptContextTxInfo ctx

    ownHash =
      ownScriptHash ctx

    isOwnScriptOut o =
      case addressCredential (txOutAddress o) of
        ScriptCredential h ->
          h == ownHash
        _ ->
          False

    go [] found =
      found

    go (o:os) found =
      if isOwnScriptOut o
        then
          case found of
            Just _ ->
              Nothing

            Nothing ->
              case txOutDatum o of
                OutputDatum d ->
                  case fromBuiltinData (getDatum d) of
                    Just (d' :: B1PrizePoolDatum) ->
                      go os (Just d')

                    Nothing ->
                      Nothing

                OutputDatumHash dh ->
                  case findDatum dh info of
                    Just d ->
                      case fromBuiltinData (getDatum d) of
                        Just (d' :: B1PrizePoolDatum) ->
                          go os (Just d')

                        Nothing ->
                          Nothing

                    Nothing ->
                      Nothing

                NoOutputDatum ->
                  Nothing

        else
          go os found

  in
    go (txInfoOutputs info) Nothing

-- ============================================================
-- PrizeDatum helpers
-- ============================================================

{-# INLINABLE decodePrizeDatumAt #-}
decodePrizeDatumAt
  :: TxInfo
  -> ScriptHash
  -> TxOut
  -> Maybe PrizeDatum
decodePrizeDatumAt info sh out =
  case addressCredential (txOutAddress out) of
    ScriptCredential h
      | h == sh ->
          case txOutDatum out of
            OutputDatum d ->
              fromBuiltinData (getDatum d)

            OutputDatumHash dh ->
              case findDatum dh info of
                Just d ->
                  fromBuiltinData (getDatum d)

                Nothing ->
                  Nothing

            NoOutputDatum ->
              Nothing

    _ ->
      Nothing

-- | Find a single output to the PrizeValidator
--   with a decodable PrizeDatum.
{-# INLINABLE findPrizeOutput #-}
findPrizeOutput
  :: TxInfo
  -> ScriptHash
  -> Maybe PrizeDatum
findPrizeOutput info prizeHash =
  go (txInfoOutputs info) Nothing
  where
    go [] found =
      found

    go (o:os) found =
      case decodePrizeDatumAt info prizeHash o of
        Nothing ->
          go os found

        Just pd ->
          case found of
            Nothing ->
              go os (Just pd)

            Just _ ->
              Nothing

-- | Find a single input from the PrizeValidator
--   with a decodable PrizeDatum.
{-# INLINABLE findPrizeInput #-}
findPrizeInput
  :: TxInfo
  -> ScriptHash
  -> Maybe PrizeDatum
findPrizeInput info prizeHash =
  go (txInfoInputs info) Nothing
  where
    go [] found =
      found

    go (i:is) found =
      case decodePrizeDatumAt info prizeHash (txInInfoResolved i) of
        Nothing ->
          go is found

        Just pd ->
          case found of
            Nothing ->
              go is (Just pd)

            Just _ ->
              Nothing

-- | Find owner of ticket NFT among inputs.
{-# INLINABLE ticketOwnerPkh #-}
ticketOwnerPkh
  :: BuiltinByteString
  -> BuiltinByteString
  -> [TxInInfo]
  -> Maybe PubKeyHash
ticketOwnerPkh _ _ [] =
  Nothing

ticketOwnerPkh cs bs (i:is) =
  let
    resolved =
      txInInfoResolved i

    val =
      txOutValue resolved

    cs' =
      CurrencySymbol cs

    tn' =
      TokenName bs

  in
    if assetAmount val cs' tn' == 1
      then
        case addressCredential (txOutAddress resolved) of
          PubKeyCredential pkh ->
            Just pkh

          _ ->
            Nothing

      else
        ticketOwnerPkh cs bs is

-- ============================================================
-- Oracle / payout helpers
-- ============================================================

-- | Verify the claimant's net value received at the exact enterprise
-- address. All inputs with the claimant's payment credential are debited,
-- including inputs carrying another staking credential, so claimant-funded
-- change cannot be counted as protocol settlement.
{-# INLINABLE payoutPaidUsdm #-}
payoutPaidUsdm
  :: TxInfo
  -> OracleStateId
  -> PubKeyHash
  -> PubKeyHash
  -> Integer
  -> Bool
payoutPaidUsdm info oracleState oraclePublisher owner requiredUsdm =
  Economic.totalUsdmValue
    info
    oracleState
    oraclePublisher
    (claimantNetSettlementValue info owner)
    == requiredUsdm


{-# INLINABLE payoutPaidDirectUsdmV2 #-}
payoutPaidDirectUsdmV2
  :: TxInfo
  -> ScriptHash
  -> OracleStateId
  -> PubKeyHash
  -> PubKeyHash
  -> Integer
  -> Bool
payoutPaidDirectUsdmV2 info (ScriptHash poolHashBytes) oracleState oraclePublisher owner requiredUsdm =
  directClaimSettlementNumerator
    info
    poolHashBytes
    (exactEnterpriseOutputsValue owner (txInfoOutputs info))
    oracleState
    oraclePublisher
    == requiredUsdm * Economic.usdmPrecision

-- | Claim must end at or before expiry.
{-# INLINABLE claimBeforeExpiry #-}
claimBeforeExpiry
  :: Integer
  -> TxInfo
  -> Bool
claimBeforeExpiry expiresAt info =
  case ivTo (txInfoValidRange info) of
    UpperBound (Finite t) _ ->
      getPOSIXTime t <= expiresAt

    _ ->
      False

-- | Expiry action requires the transaction to start
--   at or after expiry.
{-# INLINABLE transactionAtOrAfter #-}
transactionAtOrAfter
  :: Integer
  -> TxInfo
  -> Bool
transactionAtOrAfter expiresAt info =
  case ivFrom (txInfoValidRange info) of
    LowerBound (Finite t) _ ->
      getPOSIXTime t >= expiresAt

    _ ->
      False

-- | Compute recomputed USDM-denominated liquidity
--   of the PrizePool UTxO.
{-# INLINABLE recomputedLiquidity #-}
recomputedLiquidity
  :: TxInfo
  -> OracleStateId
  -> PubKeyHash
  -> BuiltinByteString
  -> BuiltinByteString
  -> Value
  -> Integer
recomputedLiquidity
  info
  oracleState
  publisher
  poolPolicy
  poolName
  val =
  Economic.poolUsdmValue
    info
    oracleState
    publisher
    poolPolicy
    poolName
    val

-- ============================================================
-- Own output helpers
-- ============================================================

{-# INLINABLE ownOutputValue #-}
ownOutputValue
  :: ScriptContext
  -> Value
ownOutputValue ctx =
  let
    info =
      scriptContextTxInfo ctx

    ownHash =
      ownScriptHash ctx

    go [] =
      traceError "B1PrizePool: no own output"

    go (o:os) =
      case addressCredential (txOutAddress o) of
        ScriptCredential h
          | h == ownHash ->
              txOutValue o

        _ ->
          go os

  in
    go (txInfoOutputs info)

-- | TicketIssued must be paired with the exact Ticket NFT mint
--   described by the new PrizeDatum in the same transaction.
{-# INLINABLE ticketMinted #-}
ticketMinted
  :: TxInfo
  -> BuiltinByteString
  -> BuiltinByteString
  -> Bool
ticketMinted
  info
  policyBytes
  nameBytes =
  assetAmount
    (txInfoMint info)
    (CurrencySymbol policyBytes)
    (TokenName nameBytes)
    == 1

-- ============================================================
-- Validator
-- ============================================================

{-# INLINABLE mkValidatorCore #-}
mkValidatorCore
  :: PoolAccountingProfile
  -> ScriptHash
  -> BuiltinData
  -> PubKeyHash
  -> BuiltinByteString
  -> BuiltinByteString
  -> B1PrizePoolDatum
  -> B1PrizePoolAction
  -> ScriptContext
  -> Bool
mkValidatorCore
  accountingProfile
  prizeHash
  oracleStateData
  oraclePublisher
  poolPolicy
  poolName
  datum
  action
  ctx =
  let
    info =
      scriptContextTxInfo ctx

    nextDatum =
      findSingleContinuingDatum ctx

    datumProfileAndPhysicalBinding =
      case accountingProfile of
        LegacyOracleProfile ->
          case nextDatum of
            Just n ->
                 isLegacyB1PrizePoolDatum datum
              && isLegacyB1PrizePoolDatum n
            Nothing ->
              False

        DirectUsdmV2Profile directPolicy directName ->
          case nextDatum of
            Just n ->
                 isDirectUsdmV2Datum datum
              && isDirectUsdmV2Datum n
              && exactDirectUsdmEev
                   directPolicy
                   directName
                   (txOutValue (ownInputResolved ctx))
                   == ppTotalLiquidity datum
              && exactDirectUsdmEev
                   directPolicy
                   directName
                   (ownOutputValue ctx)
                   == ppTotalLiquidity n
            Nothing ->
              False

  in
    traceIfFalse
      "B1PrizePool: solvency violated (pre)"
      (solvencyInvariant datum)

      && traceIfFalse
           "B1PrizePool: datum profile / physical EEV mismatch"
           datumProfileAndPhysicalBinding

      && traceIfFalse
           "B1PrizePool: singleton token invalid"
           (singletonPoolTokenValid
             ctx
             poolPolicy
             poolName)

      && traceIfFalse
           "B1PrizePool: exactly one Pool input"
           (countOwnInputs ctx == 1)

      && case action of

        -- ==================================================
        -- FundTreasury
        -- ==================================================

        FundTreasury ->
          let
            oracleState :: OracleStateId
            oracleState = unsafeFromBuiltinData oracleStateData

            ownOutVal =
              ownOutputValue ctx

            recalcLiq =
              case accountingProfile of
                LegacyOracleProfile ->
                  recomputedLiquidity
                    info
                    oracleState
                    oraclePublisher
                    poolPolicy
                    poolName
                    ownOutVal
                DirectUsdmV2Profile directPolicy directName ->
                  exactDirectUsdmEev directPolicy directName ownOutVal

          in
               traceIfFalse
                 "B1PrizePool: continuing output missing"
                 (isJust nextDatum)

            && case nextDatum of
                 Nothing ->
                   False

                 Just n ->
                      traceIfFalse
                        "B1PrizePool: accounting must match actual value"
                        (ppTotalLiquidity n == recalcLiq)

                   && traceIfFalse
                        "B1PrizePool: liquidity must increase"
                        (ppTotalLiquidity n > ppTotalLiquidity datum)

                   && ppPendingLiabilities n
                        == ppPendingLiabilities datum

                   && ppUnresolvedReserve n
                        == ppUnresolvedReserve datum

                   && ppUnresolvedTicketCount n
                        == ppUnresolvedTicketCount datum

                   && ppLockedJackpot n
                        == ppLockedJackpot datum

                   && ppJackpotThreshold n
                        == ppJackpotThreshold datum

                   && ppSuspendedClasses n
                        == ppSuspendedClasses datum

                   && ppPrizeHash n
                        == ppPrizeHash datum

                   && solvencyInvariant n

        -- ==================================================
        -- TicketIssued
        -- ==================================================

        -- Integer parameter = pdPriceUsdm from PrizeDatum.
        --
        -- The reserve is deterministic:
        --
        --   reserve += pdPriceUsdm
        --
        -- The redeemer cannot choose a different economic amount
        -- because it must equal the PrizeDatum value.
        TicketIssued priceUsdm ->

             traceIfFalse
               "B1PrizePool: price must be positive"
               (priceUsdm > 0)

          && traceIfFalse
               "B1PrizePool: continuing output missing"
               (isJust nextDatum)

          && case nextDatum of
               Nothing ->
                 False

               Just n ->
                 case findPrizeOutput info prizeHash of
                   Nothing ->
                     traceError
                       "B1PrizePool: exactly one decodable PrizeDatum output required"

                   Just pd ->
                     pdStatus pd == Pending

                     && pdPrizeAmount pd == 0

                     && pdTicketPolicy pd
                          /= emptyByteString

                     && pdTicketName pd
                          /= emptyByteString

                     -- C-02:
                     -- The actual Ticket NFT must be minted
                     -- in this same transaction.
                     && ticketMinted
                          info
                          (pdTicketPolicy pd)
                          (pdTicketName pd)

                     -- C-01:
                     -- Reserve amount is bound to the PrizeDatum.
                     && pdPriceUsdm pd
                          == priceUsdm

                     && ppTotalLiquidity n
                          == ppTotalLiquidity datum

                     && ppPendingLiabilities n
                          == ppPendingLiabilities datum

                     && ppLockedJackpot n
                          == ppLockedJackpot datum

                     && ppJackpotThreshold n
                          == ppJackpotThreshold datum

                     && ppSuspendedClasses n
                          == ppSuspendedClasses datum

                     && ppPrizeHash n
                          == ppPrizeHash datum

                     -- One new unresolved ticket.
                     && ppUnresolvedTicketCount n
                          == ppUnresolvedTicketCount datum + 1

                     -- Reserve increases by the exact
                     -- ticket economic price.
                     && ppUnresolvedReserve n
                           == ppUnresolvedReserve datum + EconomicKernel.reserveIssueDelta priceUsdm
                     -- G2:
                     -- The resulting state must remain solvent
                     -- even if every unresolved ticket later pays
                     -- its canonical 500x maximum.
                     && solvencyInvariant n

        -- ==================================================
        -- TicketRevealed
        -- ==================================================

        -- Integer parameter = pdPriceUsdm from consumed PrizeDatum.
        --
        -- payout:
        --   deterministic from PrizeDatum
        --
        -- reserveRelease:
        --   deterministic from pdPriceUsdm
        --
        -- Effective pool:
        --   payout <= effectivePool BEFORE reveal.
        TicketRevealed priceUsdm ->

             traceIfFalse
               "B1PrizePool: count must be positive"
               (ppUnresolvedTicketCount datum > 0)

          && traceIfFalse
               "B1PrizePool: continuing output missing"
               (isJust nextDatum)

          && case nextDatum of
               Nothing ->
                 False

               Just n ->
                 case findPrizeInput info prizeHash of
                   Nothing ->
                     traceError
                       "B1PrizePool: exactly one decodable prize input required"

                   Just inPd ->
                     case findPrizeOutput info prizeHash of
                       Nothing ->
                         traceError
                           "B1PrizePool: no prize output"

                       Just outPd ->
                         let
                           payout =
                             pdPrizeAmount outPd

                           reserveRelease =
                             priceUsdm

                         in
                              traceIfFalse
                                "B1PrizePool: reveal prize input must be Pending"
                                (pdStatus inPd == Pending)

                           && traceIfFalse
                                "B1PrizePool: reveal ticket identity changed"
                                (pdTicketPolicy inPd == pdTicketPolicy outPd
                                  && pdTicketName inPd == pdTicketName outPd)

                           && traceIfFalse
                                "B1PrizePool: reveal input price mismatch"
                                (pdPriceUsdm inPd == priceUsdm)

                           && traceIfFalse
                                "B1PrizePool: payout exceeds effective pool"
                                (payout <= effectivePool datum)

                           && traceIfFalse
                                "B1PrizePool: payout must be non-negative"
                                (payout >= 0)

                           && traceIfFalse
                                "B1PrizePool: price mismatch"
                                (pdPriceUsdm outPd == priceUsdm)

                           && traceIfFalse
                                "B1PrizePool: status must be Revealed"
                                (pdStatus outPd == Revealed)

                           && ppTotalLiquidity n
                                == ppTotalLiquidity datum

                           && ppLockedJackpot n
                                == ppLockedJackpot datum

                           && ppJackpotThreshold n
                                == ppJackpotThreshold datum

                           && ppSuspendedClasses n
                                == ppSuspendedClasses datum

                           && ppPrizeHash n
                                == ppPrizeHash datum

                           && ppUnresolvedTicketCount n
                                == ppUnresolvedTicketCount datum - 1

                           && ppUnresolvedReserve n
                                 == ppUnresolvedReserve datum
                                      + EconomicKernel.reserveRevealDelta reserveRelease
                           && ppPendingLiabilities n
                                == ppPendingLiabilities datum
                                     + EconomicKernel.liabilityRevealDelta payout
                           && solvencyInvariant n

        -- ==================================================
        -- TicketClaimed
        -- ==================================================

        TicketClaimed claimedAmount ->

             traceIfFalse
               "B1PrizePool: claimed amount must be positive"
               (claimedAmount > 0)

          && traceIfFalse
               "B1PrizePool: cannot claim more than pending"
               (claimedAmount <= ppPendingLiabilities datum)

          && traceIfFalse
               "B1PrizePool: continuing output missing"
               (isJust nextDatum)

          && case nextDatum of
               Nothing ->
                 False

               Just n ->
                 case findPrizeInput info prizeHash of
                   Nothing ->
                     traceError
                       "B1PrizePool: exactly one decodable prize input required"

                   Just inPd ->
                     case findPrizeOutput info prizeHash of
                       Nothing ->
                         traceError
                           "B1PrizePool: no prize output"

                       Just pd ->
                         let
                           oracleState :: OracleStateId
                           oracleState = unsafeFromBuiltinData oracleStateData

                           ticketCs =
                             pdTicketPolicy pd

                           ticketTn =
                             pdTicketName pd

                           maybeOwner =
                             ticketOwnerPkh
                               ticketCs
                               ticketTn
                               (txInfoInputs info)

                           ownerSigned =
                             case maybeOwner of
                               Just pkh ->
                                 txSignedBy info pkh

                               Nothing ->
                                 False

                           payoutPaid =
                             case (maybeOwner, accountingProfile) of
                               (Just pkh, LegacyOracleProfile) ->
                                 payoutPaidUsdm
                                   info
                                   oracleState
                                   oraclePublisher
                                   pkh
                                   (pdPrizeAmount pd)

                               (Just pkh, DirectUsdmV2Profile _ _) ->
                                 payoutPaidDirectUsdmV2
                                   info
                                   (ownScriptHash ctx)
                                   oracleState
                                   oraclePublisher
                                   pkh
                                   (pdPrizeAmount pd)

                               _ ->
                                 False

                           poolInputEev =
                             case accountingProfile of
                               LegacyOracleProfile ->
                                 Economic.poolUsdmValue
                                   info
                                   oracleState
                                   oraclePublisher
                                   poolPolicy
                                   poolName
                                   (txOutValue (ownInputResolved ctx))
                               DirectUsdmV2Profile directPolicy directName ->
                                 exactDirectUsdmEev
                                   directPolicy
                                   directName
                                   (txOutValue (ownInputResolved ctx))

                           poolOutputEev =
                             case accountingProfile of
                               LegacyOracleProfile ->
                                 Economic.poolUsdmValue
                                   info
                                   oracleState
                                   oraclePublisher
                                   poolPolicy
                                   poolName
                                   (ownOutputValue ctx)
                               DirectUsdmV2Profile directPolicy directName ->
                                 exactDirectUsdmEev
                                   directPolicy
                                   directName
                                   (ownOutputValue ctx)

                           poolEevDelta =
                             poolOutputEev - poolInputEev

                           protectedDelta =
                             poolProtectedCapitalDelta datum n

                           claimPoolDeltaValid =
                             case accountingProfile of
                               LegacyOracleProfile ->
                                 poolInputEev - poolOutputEev == claimedAmount
                               DirectUsdmV2Profile _ _ ->
                                 b1DirectClaimMarginValid poolEevDelta protectedDelta

                         in
                           traceIfFalse
                             "B1PrizePool: claim prize input must be Revealed"
                             (pdStatus inPd == Revealed)

                           && traceIfFalse
                                "B1PrizePool: claim ticket identity changed"
                                (pdTicketPolicy inPd == pdTicketPolicy pd
                                  && pdTicketName inPd == pdTicketName pd)

                           && traceIfFalse
                                "B1PrizePool: claim payout changed"
                                (pdPrizeAmount inPd == pdPrizeAmount pd)

                           && traceIfFalse
                                 "B1PrizePool: owner not signed"
                                 ownerSigned

                           && traceIfFalse
                                "B1PrizePool: not claimed"
                                (pdStatus pd == Claimed)

                           && traceIfFalse
                                "B1PrizePool: payout mismatch"
                                (pdPrizeAmount pd == claimedAmount)

                           && traceIfFalse
                                "B1PrizePool: payout USDM value insufficient"
                                payoutPaid

                           && traceIfFalse
                                "B1PrizePool: Direct EEV / ProtectedCapital margin violated"
                                claimPoolDeltaValid

                           && ppUnresolvedReserve n
                                == ppUnresolvedReserve datum

                           && ppUnresolvedTicketCount n
                                == ppUnresolvedTicketCount datum

                           && ppLockedJackpot n
                                == ppLockedJackpot datum

                           && ppJackpotThreshold n
                                == ppJackpotThreshold datum

                           && ppSuspendedClasses n
                                == ppSuspendedClasses datum

                           && ppPrizeHash n
                                == ppPrizeHash datum

                           && (case accountingProfile of
                                 LegacyOracleProfile ->
                                   ppTotalLiquidity n
                                     == ppTotalLiquidity datum - claimedAmount
                                 DirectUsdmV2Profile _ _ ->
                                   True)

                           && ppPendingLiabilities n
                                 == ppPendingLiabilities datum
                                      + EconomicKernel.liabilityClaimDelta claimedAmount
                           && solvencyInvariant n

        -- ==================================================
        -- TicketExpired
        -- ==================================================

        TicketExpired ->

             traceIfFalse
               "B1PrizePool: continuing output missing"
               (isJust nextDatum)

          && case nextDatum of
               Nothing ->
                 False

               Just n ->
                 case findPrizeInput info prizeHash of
                   Nothing ->
                     traceError
                       "B1PrizePool: exactly one decodable prize input required"

                   Just pd ->
                     let
                       expiresAt = pdExpiresAt pd
                       payout = pdPrizeAmount pd
                       reservePerTicket = pdPriceUsdm pd

                       pendingExpiry =
                            pdStatus pd == Pending
                         && (pdBeaconStatus pd == BeaconPending
                               || pdBeaconStatus pd == BeaconReady)
                         && payout == 0
                         && reservePerTicket > 0
                         && ppUnresolvedTicketCount datum > 0
                         && ppUnresolvedReserve datum >= reservePerTicket
                         && ppUnresolvedTicketCount n
                              == ppUnresolvedTicketCount datum - 1
                         && ppUnresolvedReserve n
                              == ppUnresolvedReserve datum
                                   + EconomicKernel.reserveExpiryDelta reservePerTicket
                         && ppPendingLiabilities n
                              == ppPendingLiabilities datum

                       revealedExpiry =
                            pdStatus pd == Revealed
                         && pdBeaconStatus pd == BeaconReady
                         && payout >= 0
                         && ppPendingLiabilities datum >= payout
                         && ppUnresolvedTicketCount n
                              == ppUnresolvedTicketCount datum
                         && ppUnresolvedReserve n
                              == ppUnresolvedReserve datum
                         && ppPendingLiabilities n
                              == ppPendingLiabilities datum
                                   + EconomicKernel.liabilityClaimDelta payout

                     in
                           traceIfFalse
                             "B1PrizePool: not expired"
                             (transactionAtOrAfter expiresAt info)

                       && traceIfFalse
                            "B1PrizePool: prize pool binding mismatch"
                            (case ownScriptHash ctx of
                               ScriptHash h ->
                                 pdPrizePoolHash pd == h)

                       && traceIfFalse
                            "B1PrizePool: price must be positive"
                            (reservePerTicket > 0)

                       && traceIfFalse
                            "B1PrizePool: unsupported expiry lifecycle"
                            (pendingExpiry || revealedExpiry)

                       && traceIfFalse
                            "B1PrizePool: physical pool value changed"
                            (txOutValue (ownInputResolved ctx)
                              == ownOutputValue ctx)

                       && ppTotalLiquidity n
                            == ppTotalLiquidity datum

                       && ppLockedJackpot n
                            == ppLockedJackpot datum

                       && ppJackpotThreshold n
                            == ppJackpotThreshold datum

                       && ppSuspendedClasses n
                            == ppSuspendedClasses datum

                       && ppPrizeHash n
                            == ppPrizeHash datum

                       && ppUnresolvedReserve n >= 0
                       && ppPendingLiabilities n >= 0
                       && solvencyInvariant n

{-# INLINABLE mkValidator #-}
mkValidator
  :: ScriptHash
  -> BuiltinData
  -> PubKeyHash
  -> BuiltinByteString
  -> BuiltinByteString
  -> B1PrizePoolDatum
  -> B1PrizePoolAction
  -> ScriptContext
  -> Bool
mkValidator =
  mkValidatorCore LegacyOracleProfile

{-# INLINABLE mkDirectUsdmV2Validator #-}
mkDirectUsdmV2Validator
  :: ScriptHash
  -> BuiltinData
  -> PubKeyHash
  -> BuiltinByteString
  -> BuiltinByteString
  -> BuiltinByteString
  -> BuiltinByteString
  -> B1PrizePoolDatum
  -> B1PrizePoolAction
  -> ScriptContext
  -> Bool
mkDirectUsdmV2Validator
  prizeHash
  oracleState
  oraclePublisher
  poolPolicy
  poolName
  directPolicy
  directName
  datum
  action
  ctx =
  mkValidatorCore
    (DirectUsdmV2Profile directPolicy directName)
    prizeHash
    oracleState
    oraclePublisher
    poolPolicy
    poolName
    datum
    action
    ctx

-- ============================================================
-- Untyped wrapper / compilation
-- ============================================================

{-# INLINABLE wrap #-}
wrap
  :: BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinUnit
wrap
  prizeHash
  oracleState
  oraclePublisher
  poolPolicy
  poolName
  d
  r
  ctx =
  check
    ( mkValidator
        (unsafeFromBuiltinData prizeHash)
        oracleState
        (unsafeFromBuiltinData oraclePublisher)
        (unsafeFromBuiltinData poolPolicy)
        (unsafeFromBuiltinData poolName)
        (unsafeFromBuiltinData d)
        (unsafeFromBuiltinData r)
        (unsafeFromBuiltinData ctx)
    )

compiledValidatorFactory
  :: CompiledCode
       ( BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinUnit
       )
compiledValidatorFactory =
  $$(compile [|| wrap ||])

{-# INLINABLE wrapDirectUsdmV2 #-}
wrapDirectUsdmV2
  :: BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinUnit
wrapDirectUsdmV2
  prizeHash
  oracleState
  oraclePublisher
  poolPolicy
  poolName
  directPolicy
  directName
  d
  r
  ctx =
  check
    (mkDirectUsdmV2Validator
      (unsafeFromBuiltinData prizeHash)
      oracleState
      (unsafeFromBuiltinData oraclePublisher)
      (unsafeFromBuiltinData poolPolicy)
      (unsafeFromBuiltinData poolName)
      (unsafeFromBuiltinData directPolicy)
      (unsafeFromBuiltinData directName)
      (unsafeFromBuiltinData d)
      (unsafeFromBuiltinData r)
      (unsafeFromBuiltinData ctx))

compiledDirectUsdmV2ValidatorFactory
  :: CompiledCode
       ( BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinData
         -> BuiltinUnit
       )
compiledDirectUsdmV2ValidatorFactory =
  $$(compile [|| wrapDirectUsdmV2 ||])