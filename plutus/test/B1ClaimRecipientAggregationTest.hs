{-# LANGUAGE NumericUnderscores #-}
{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE TemplateHaskell #-}

{-# OPTIONS_GHC -fplugin-opt Plinth.Plugin:target-version=1.0.0 #-}

module Main where

import Prelude

import qualified Data.ByteString as BS
import qualified PlutusTx
import qualified PlutusTx.Builtins as Builtins
import qualified PlutusTx.Lift as Lift
import PlutusCore.Version (plcVersion100)
import qualified PlutusTx.Prelude as PlutusPrelude
import PlutusTx.Prelude
  ( BuiltinByteString
  , BuiltinData
  , BuiltinUnit
  , check
  , unsafeFromBuiltinData
  )
import PlutusTx.Test (EvalResult (..), evaluateCompiledCode)
import PlutusLedgerApi.V1.Address (Address (..))
import PlutusLedgerApi.V1.Credential
  ( Credential (..)
  , StakingCredential (..)
  )
import PlutusLedgerApi.V1.Crypto (PubKeyHash (..))
import PlutusLedgerApi.V1.Interval (interval)
import PlutusLedgerApi.V1.Time (POSIXTime (..))
import PlutusLedgerApi.V1.Tx (TxId (..), TxOutRef (..))
import qualified PlutusLedgerApi.V1.Value as LedgerValue
import PlutusLedgerApi.V1.Value
  ( Value
  , CurrencySymbol (..)
  , TokenName (..)
  , adaSymbol
  , adaToken
  , singleton
  , valueOf
  )
import PlutusLedgerApi.V2 (ScriptHash (..))
import PlutusLedgerApi.V2.Contexts
  ( ScriptContext (..)
  , ScriptPurpose (..)
  , TxInInfo (..)
  , TxInfo (..)
  )
import PlutusLedgerApi.V1.Scripts (Datum (..))
import PlutusLedgerApi.V2.Tx (OutputDatum (..), TxOut (..))
import qualified PlutusTx.AssocMap as AssocMap

import OracleTypes (OracleStateId (..), OracleQuote (..), OracleDatum (..))
import GameRules (defaultPrizeTable)
import Types
  ( PrizeDatum (..)
  , PrizeAction (..)
  , PrizeStatus (..)
  , BeaconStatus (..)
  , BeaconTarget (..)
  , B1PrizePoolDatum (..)
  , B1PrizePoolAction (..)
  )
import qualified B1PrizePool
import qualified B1LegacyAdapter
import qualified PreRichEconomicProfile
import qualified PrizeValidator

rawBytes :: [Integer] -> Builtins.BuiltinByteString
rawBytes =
  Builtins.toBuiltin . BS.pack . map fromInteger

ownerPkh :: PubKeyHash
ownerPkh = PubKeyHash (rawBytes (replicate 28 0x31))

stakePkh :: PubKeyHash
stakePkh = PubKeyHash (rawBytes (replicate 28 0x32))

poolHash :: ScriptHash
poolHash = ScriptHash (rawBytes (replicate 28 0x33))

prizeHash :: ScriptHash
prizeHash = ScriptHash (rawBytes (replicate 28 0x36))

settlementPolicy :: Builtins.BuiltinByteString
settlementPolicy = rawBytes (replicate 28 0x34)

settlementName :: Builtins.BuiltinByteString
settlementName = rawBytes [0x53, 0x45, 0x54, 0x54, 0x4c, 0x45]

-- Exact approved Preprod tUSDM policy and asset name used by the V2 profile.
approvedDirectPolicy :: Builtins.BuiltinByteString
approvedDirectPolicy =
  rawBytes [0xe6, 0x75, 0xb4, 0x6e, 0x4d, 0x22, 0x42, 0xc9, 0x91, 0xa8, 0x93, 0x2a, 0x99, 0xdb, 0x30, 0x44, 0xe8, 0x05, 0x15, 0xae, 0x14, 0xb4, 0xc4, 0xcc, 0xf6, 0xb3, 0xf4, 0xc9]

approvedDirectName :: Builtins.BuiltinByteString
approvedDirectName =
  rawBytes [0x00, 0x14, 0xdf, 0x10, 0x74, 0x55, 0x53, 0x44, 0x4d]

ticketPolicy :: Builtins.BuiltinByteString
ticketPolicy = rawBytes (replicate 28 0x41)

ticketName :: Builtins.BuiltinByteString
ticketName = rawBytes [0x54, 0x49, 0x43, 0x4b, 0x45, 0x54, 0x2d, 0x31]

otherPkh :: PubKeyHash
otherPkh = PubKeyHash (rawBytes (replicate 28 0x42))

poolHashBytes :: Builtins.BuiltinByteString
poolHashBytes = rawBytes (replicate 28 0x33)

unrelatedPolicy :: Builtins.BuiltinByteString
unrelatedPolicy = rawBytes (replicate 28 0x38)

unrelatedName :: Builtins.BuiltinByteString
unrelatedName = rawBytes [0x55, 0x4e, 0x52, 0x45, 0x4c]

oraclePolicy :: Builtins.BuiltinByteString
oraclePolicy = rawBytes (replicate 28 0x39)

oracleName :: Builtins.BuiltinByteString
oracleName = rawBytes [0x4f, 0x52, 0x41, 0x43, 0x4c, 0x45]

oraclePublisher :: PubKeyHash
oraclePublisher = PubKeyHash (rawBytes (replicate 28 0x3a))

otherOraclePublisher :: PubKeyHash
otherOraclePublisher = PubKeyHash (rawBytes (replicate 28 0x3b))

settlementQuote :: OracleQuote
settlementQuote =
  OracleQuote settlementPolicy settlementName 1_000_000 1_500 oraclePublisher

directQuote :: OracleQuote
directQuote =
  OracleQuote approvedDirectPolicy approvedDirectName 100 1_500 oraclePublisher

oracleOutput :: TxOut
oracleOutput =
  TxOut
    (Address (PubKeyCredential oraclePublisher) Nothing)
    (singleton (CurrencySymbol oraclePolicy) (TokenName oracleName) 1)
    (OutputDatum
      (Datum
        (PlutusTx.toBuiltinData (OracleQuoteSet [settlementQuote]))))
    Nothing

oracleReference :: TxInInfo
oracleReference =
  TxInInfo (TxOutRef (TxId (rawBytes [5])) 0) oracleOutput

directOracleOutput :: TxOut
directOracleOutput =
  oracleOutput
    { txOutDatum =
        OutputDatum
          (Datum (PlutusTx.toBuiltinData (OracleQuoteSet [directQuote])))
    }

directOracleReference :: TxInInfo
directOracleReference =
  TxInInfo (TxOutRef (TxId (rawBytes [7])) 0) directOracleOutput

unrelatedQuote :: OracleQuote
unrelatedQuote =
  OracleQuote unrelatedPolicy unrelatedName 2_000_000 1_500 oraclePublisher

multiAssetOracleReference :: TxInInfo
multiAssetOracleReference =
  TxInInfo
    (TxOutRef (TxId (rawBytes [8])) 0)
    (oracleOutput
      { txOutDatum =
          OutputDatum
            (Datum
              (PlutusTx.toBuiltinData
                (OracleQuoteSet [settlementQuote, unrelatedQuote])))
      })

oracleReferenceWithDatum :: OracleDatum -> TxInInfo
oracleReferenceWithDatum datum =
  TxInInfo
    (TxOutRef (TxId (rawBytes [5])) 0)
    (oracleOutput
      { txOutDatum =
          OutputDatum (Datum (PlutusTx.toBuiltinData datum))
      })

oracleReferenceWithoutState :: TxInInfo
oracleReferenceWithoutState =
  TxInInfo
    (TxOutRef (TxId (rawBytes [6])) 0)
    (oracleOutput
      { txOutValue = mempty
      })

withOracleDatum :: TxInfo -> OracleDatum -> TxInfo
withOracleDatum info datum =
  info { txInfoReferenceInputs = [oracleReferenceWithDatum datum] }

poolPolicy :: Builtins.BuiltinByteString
poolPolicy = rawBytes (replicate 28 0x35)

poolName :: Builtins.BuiltinByteString
poolName = rawBytes [0x50, 0x4f, 0x4f, 0x4c]

enterpriseAddress :: Address
enterpriseAddress = Address (PubKeyCredential ownerPkh) Nothing

ownerStakingAddress :: Address
ownerStakingAddress =
  Address
    (PubKeyCredential ownerPkh)
    (Just (StakingHash (PubKeyCredential stakePkh)))

scriptAddress :: ScriptHash -> Address
scriptAddress hash = Address (ScriptCredential hash) Nothing

pubkeyOut :: Address -> Value -> TxOut
pubkeyOut address value =
  TxOut
    address
    value
    (OutputDatum (Datum (PlutusTx.toBuiltinData (0 :: Integer))))
    Nothing

scriptOut :: ScriptHash -> Value -> TxOut
scriptOut hash value =
  TxOut
    (scriptAddress hash)
    value
    (OutputDatum (Datum (PlutusTx.toBuiltinData (0 :: Integer))))
    Nothing

prizeClaimInputRef :: TxOutRef
prizeClaimInputRef = TxOutRef (TxId (rawBytes [21])) 0

poolClaimInputRef :: TxOutRef
poolClaimInputRef = TxOutRef (TxId (rawBytes [22])) 0

ticketInputRef :: TxOutRef
ticketInputRef = TxOutRef (TxId (rawBytes [23])) 0

prizeDatumBeforeClaim :: PrizeDatum
prizeDatumBeforeClaim =
  PrizeDatum
    { pdTicketPolicy = ticketPolicy
    , pdTicketName = ticketName
    , pdPlayerCommitment = rawBytes [1, 2, 3]
    , pdPriceUsdm = 1
    , pdCommitment = rawBytes [4, 5, 6]
    , pdGameVersion = rawBytes [7]
    , pdTicketNonce = 1
    , pdPrizeAmount = 50
    , pdPaymentPolicy = approvedDirectPolicy
    , pdPaymentName = approvedDirectName
    , pdStatus = Revealed
    , pdResult = rawBytes [9, 8, 7]
    , pdPrizeTier = 1
    , pdBeaconTarget = BeaconTarget 0 1 (rawBytes [10]) (rawBytes [11])
    , pdBeaconStatus = BeaconReady
    , pdBeaconValue = rawBytes [12, 13]
    , pdMcHash = rawBytes [14]
    , pdMateriosContext = rawBytes [15]
    , pdPrizePoolHash = poolHashBytes
    , pdIssuedAt = 100
    , pdExpiresAt = 3_000
    , pdRow1Tier = 1
    , pdRow2Tier = 1
    }

prizeDatumAfterClaim :: PrizeDatum
prizeDatumAfterClaim =
  prizeDatumBeforeClaim { pdStatus = Claimed }

multiAssetPrizeDatumBeforeClaim :: PrizeDatum
multiAssetPrizeDatumBeforeClaim =
  prizeDatumBeforeClaim
    { pdPaymentPolicy = settlementPolicy
    , pdPaymentName = settlementName
    }

multiAssetPrizeDatumAfterClaim :: PrizeDatum
multiAssetPrizeDatumAfterClaim =
  multiAssetPrizeDatumBeforeClaim { pdStatus = Claimed }

poolDatumBeforeClaim :: B1PrizePoolDatum
poolDatumBeforeClaim =
  B1DirectUsdmV2Datum 100 50 0 0 0 0 0 prizeHash

poolDatumAfterClaim :: Integer -> B1PrizePoolDatum
poolDatumAfterClaim extraAtomic =
  B1DirectUsdmV2Datum
    (50 - div extraAtomic 10_000)
    0 0 0 0 0 0 prizeHash

directAssetValue :: Integer -> Value
directAssetValue quantity =
  singleton
    (CurrencySymbol approvedDirectPolicy)
    (TokenName approvedDirectName)
    quantity

ticketNftValue :: Value
ticketNftValue =
  singleton
    (CurrencySymbol ticketPolicy)
    (TokenName ticketName)
    1

prizeDatumOut :: Value -> PrizeDatum -> TxOut
prizeDatumOut value datum =
  TxOut
    (scriptAddress prizeHash)
    value
    (OutputDatum (Datum (PlutusTx.toBuiltinData datum)))
    Nothing

poolDatumOut :: Value -> B1PrizePoolDatum -> TxOut
poolDatumOut value datum =
  TxOut
    (scriptAddress poolHash)
    value
    (OutputDatum (Datum (PlutusTx.toBuiltinData datum)))
    Nothing

-- Synthetic paired-validator CEK fixture. Spending Value is conserved, but
-- ledger minimum-ADA and Preprod UTxO admissibility are intentionally outside
-- this test's claim; no ledger-validity conclusion is inferred from this data.
-- D9 fails when the payout goes to the same payment key with a staking
-- credential. R1 fails when one additional Direct-USDM sub-unit leaves Pool.
pairedClaimInfo :: Bool -> Integer -> TxInfo
pairedClaimInfo alternate extraAtomic =
  let
    ada n = singleton adaSymbol adaToken n
    poolInputValue =
      singleton (CurrencySymbol poolPolicy) (TokenName poolName) 1
        <> directAssetValue 1_000_000
        <> ada 7_500_000
    poolOutputValue =
      singleton (CurrencySymbol poolPolicy) (TokenName poolName) 1
        <> directAssetValue (500_000 - extraAtomic)
        <> ada 5_000_000
    prizeValue = ada 2_000_000
    ticketInputValue = ticketNftValue <> ada 2_500_000
    canonicalPayoutValue = directAssetValue 500_000 <> ada 2_500_000
    alternatePayoutValue =
      directAssetValue 500_000 <> ticketNftValue
        <> ada (if extraAtomic == 0 then 5_000_000 else 4_000_000)
    ownerChangeValue =
      ticketNftValue <> ada (if extraAtomic == 0 then 2_500_000 else 1_500_000)
    extraOutput =
      if extraAtomic == 0
        then []
        else
          [ pubkeyOut
              (Address (PubKeyCredential otherPkh) Nothing)
              (directAssetValue extraAtomic <> ada 1_000_000)
          ]
    payoutOutput =
      pubkeyOut
        (if alternate then ownerStakingAddress else enterpriseAddress)
        (if alternate then alternatePayoutValue else canonicalPayoutValue)
    ownerChangeOutputs =
      if alternate then [] else [pubkeyOut ownerStakingAddress ownerChangeValue]
    poolInput =
      TxInInfo poolClaimInputRef (poolDatumOut poolInputValue poolDatumBeforeClaim)
    prizeInput =
      TxInInfo prizeClaimInputRef (prizeDatumOut prizeValue prizeDatumBeforeClaim)
    ticketInput =
      TxInInfo ticketInputRef (pubkeyOut ownerStakingAddress ticketInputValue)
    poolOutput =
      poolDatumOut poolOutputValue (poolDatumAfterClaim extraAtomic)
    prizeOutput =
      prizeDatumOut prizeValue prizeDatumAfterClaim
    outputs =
      [poolOutput, prizeOutput, payoutOutput] <> ownerChangeOutputs <> extraOutput
  in
    TxInfo
      [poolInput, prizeInput, ticketInput]
      [directOracleReference]
      outputs
      mempty
      mempty
      []
      AssocMap.empty
      (interval (POSIXTime 1_000) (POSIXTime 2_000))
      [ownerPkh]
      AssocMap.empty
      AssocMap.empty
      (TxId (rawBytes [24]))

-- Full shared-Value paired Claim fixture using two different Pool-only
-- settlement assets. A is worth 1 USDM per unit; B is worth 2 USDM per unit.
-- A20 + B15 therefore settles exactly 50 protocol USDM units while the Pool's
-- approved Direct-USDM balance remains unchanged at 100 sub-units.
multiAssetPoolDatumAfterClaim :: B1PrizePoolDatum
multiAssetPoolDatumAfterClaim =
  B1DirectUsdmV2Datum 100 0 0 0 0 0 0 prizeHash

multiAssetClaimInfo :: Integer -> TxInfo
multiAssetClaimInfo paidB =
  let
    ada n = singleton adaSymbol adaToken n
    assetA n =
      singleton (CurrencySymbol settlementPolicy) (TokenName settlementName) n
    assetB n =
      singleton (CurrencySymbol unrelatedPolicy) (TokenName unrelatedName) n

    poolInputValue =
      singleton (CurrencySymbol poolPolicy) (TokenName poolName) 1
        <> directAssetValue 1_000_000
        <> assetA 20
        <> assetB 16
        <> ada 7_500_000
    poolOutputValue =
      singleton (CurrencySymbol poolPolicy) (TokenName poolName) 1
        <> directAssetValue 1_000_000
        <> assetB (16 - paidB)
        <> ada 5_000_000
    prizeValue = ada 2_000_000
    ticketInputValue = ticketNftValue <> ada 2_500_000
    enterprisePayoutValue =
      assetA 20 <> assetB paidB <> ada 2_500_000
    ownerChangeValue = ticketNftValue <> ada 2_500_000

    poolInput =
      TxInInfo poolClaimInputRef
        (poolDatumOut poolInputValue poolDatumBeforeClaim)
    prizeInput =
      TxInInfo prizeClaimInputRef
        (prizeDatumOut prizeValue multiAssetPrizeDatumBeforeClaim)
    ticketInput =
      TxInInfo ticketInputRef
        (pubkeyOut ownerStakingAddress ticketInputValue)
    poolOutput =
      poolDatumOut poolOutputValue multiAssetPoolDatumAfterClaim
    prizeOutput =
      prizeDatumOut prizeValue multiAssetPrizeDatumAfterClaim
    enterprisePayout =
      pubkeyOut enterpriseAddress enterprisePayoutValue
    ownerChange =
      pubkeyOut ownerStakingAddress ownerChangeValue
  in
    TxInfo
      [poolInput, prizeInput, ticketInput]
      [multiAssetOracleReference]
      [poolOutput, prizeOutput, enterprisePayout, ownerChange]
      mempty
      mempty
      []
      AssocMap.empty
      (interval (POSIXTime 1_000) (POSIXTime 2_000))
      [ownerPkh]
      AssocMap.empty
      AssocMap.empty
      (TxId (rawBytes [25]))

applyPrizeClaimValidator info =
  applyPrizeClaimValidatorWithDatum info prizeDatumBeforeClaim

applyPrizeClaimValidatorWithDatum info datum =
  let
    ctx = ScriptContext info (Spending prizeClaimInputRef)
    p0 =
      PlutusTx.unsafeApplyCode PrizeValidator.compiledValidatorFactory
        (Lift.liftCode plcVersion100 poolHash)
    p1 =
      PlutusTx.unsafeApplyCode p0
        (Lift.liftCode plcVersion100 defaultPrizeTable)
    p2 =
      PlutusTx.unsafeApplyCode p1
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData (OracleStateId oraclePolicy oracleName)))
    p3 =
      PlutusTx.unsafeApplyCode p2
        (Lift.liftCode plcVersion100 oraclePublisher)
    p4 =
      PlutusTx.unsafeApplyCode p3
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData datum))
    p5 =
      PlutusTx.unsafeApplyCode p4
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData Claim))
  in
    PlutusTx.unsafeApplyCode p5
      (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData ctx))

applyPoolClaimValidator info =
  let
    ctx = ScriptContext info (Spending poolClaimInputRef)
    p0 =
      PlutusTx.unsafeApplyCode B1PrizePool.compiledDirectUsdmV2ValidatorFactory
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData prizeHash))
    p1 =
      PlutusTx.unsafeApplyCode p0
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData (OracleStateId oraclePolicy oracleName)))
    p2 =
      PlutusTx.unsafeApplyCode p1
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData oraclePublisher))
    p3 =
      PlutusTx.unsafeApplyCode p2
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData poolPolicy))
    p4 =
      PlutusTx.unsafeApplyCode p3
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData poolName))
    p5 =
      PlutusTx.unsafeApplyCode p4
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData approvedDirectPolicy))
    p6 =
      PlutusTx.unsafeApplyCode p5
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData approvedDirectName))
    p7 =
      PlutusTx.unsafeApplyCode p6
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData poolDatumBeforeClaim))
    p8 =
      PlutusTx.unsafeApplyCode p7
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData (TicketClaimed 50)))
  in
    PlutusTx.unsafeApplyCode p8
      (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData ctx))

-- A synthetic TxInfo slice with full Value conservation. The claimant spends
-- 100 units from an address with a staking credential, while the Pool supplies
-- 50 units to the exact enterprise recipient. The claimant's 100 units are
-- returned unchanged to the same staking address. Pool/Prize address outputs
-- and ADA compartments are represented for value balancing; datum payloads
-- are placeholders, so this is not a full script-valid or min-ADA fixture.
balancedClaimantChangeInfo :: TxInfo
balancedClaimantChangeInfo =
  let
    ownerInputValue =
      singleton
        (CurrencySymbol settlementPolicy)
        (TokenName settlementName)
        100
        <> singleton adaSymbol adaToken 2_500_000

    poolInputValue =
      singleton (CurrencySymbol poolPolicy) (TokenName poolName) 1
        <> singleton
          (CurrencySymbol settlementPolicy)
          (TokenName settlementName)
          50
        <> singleton adaSymbol adaToken 7_500_000

    poolOutputValue =
      singleton (CurrencySymbol poolPolicy) (TokenName poolName) 1
        <> singleton adaSymbol adaToken 5_000_000

    prizeValue =
      singleton adaSymbol adaToken 2_000_000

    enterprisePayout =
      pubkeyOut enterpriseAddress
        (singleton
          (CurrencySymbol settlementPolicy)
          (TokenName settlementName)
          50
          <> singleton adaSymbol adaToken 2_500_000)

    returnedOwnerChange =
      pubkeyOut ownerStakingAddress ownerInputValue

    poolInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [1])) 0)
        (scriptOut poolHash poolInputValue)

    prizeInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [2])) 0)
        (scriptOut prizeHash prizeValue)

    ownerInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [3])) 0)
        (pubkeyOut ownerStakingAddress ownerInputValue)

    poolOutput = scriptOut poolHash poolOutputValue
    prizeOutput = scriptOut prizeHash prizeValue

  in
    TxInfo
      [poolInput, prizeInput, ownerInput]
      []
      [poolOutput, prizeOutput, enterprisePayout, returnedOwnerChange]
      mempty
      mempty
      []
      AssocMap.empty
      (interval (POSIXTime 1_000) (POSIXTime 2_000))
      [ownerPkh]
      AssocMap.empty
      AssocMap.empty
      (TxId (rawBytes [4]))


-- Positive source-exclusive control: the claimant has a different asset B,
-- while only the unique Pool input contains settlement asset A. The Pool alone
-- can therefore fund the exact enterprise payout of 50 A.
balancedUnrelatedClaimantInfo :: TxInfo
balancedUnrelatedClaimantInfo =
  let
    ownerInputValue =
      singleton
        (CurrencySymbol unrelatedPolicy)
        (TokenName unrelatedName)
        100
        <> singleton adaSymbol adaToken 2_500_000

    poolInputValue =
      singleton (CurrencySymbol poolPolicy) (TokenName poolName) 1
        <> singleton
          (CurrencySymbol settlementPolicy)
          (TokenName settlementName)
          50
        <> singleton adaSymbol adaToken 7_500_000

    poolOutputValue =
      singleton (CurrencySymbol poolPolicy) (TokenName poolName) 1
        <> singleton adaSymbol adaToken 5_000_000

    prizeValue = singleton adaSymbol adaToken 2_000_000

    enterprisePayout =
      pubkeyOut enterpriseAddress
        (singleton
          (CurrencySymbol settlementPolicy)
          (TokenName settlementName)
          50
          <> singleton adaSymbol adaToken 2_500_000)

    returnedOwnerChange =
      pubkeyOut ownerStakingAddress ownerInputValue

    poolInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [11])) 0)
        (scriptOut poolHash poolInputValue)
    prizeInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [12])) 0)
        (scriptOut prizeHash prizeValue)
    ownerInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [13])) 0)
        (pubkeyOut ownerStakingAddress ownerInputValue)

    poolOutput = scriptOut poolHash poolOutputValue
    prizeOutput = scriptOut prizeHash prizeValue
  in
    TxInfo
      [poolInput, prizeInput, ownerInput]
      [oracleReference]
      [poolOutput, prizeOutput, enterprisePayout, returnedOwnerChange]
      mempty
      mempty
      []
      AssocMap.empty
      (interval (POSIXTime 1_000) (POSIXTime 2_000))
      [ownerPkh]
      AssocMap.empty
      AssocMap.empty
      (TxId (rawBytes [14]))

balancedUnrelatedClaimantInfoSplit :: TxInfo
balancedUnrelatedClaimantInfoSplit =
  case txInfoOutputs balancedUnrelatedClaimantInfo of
    [poolOutput, prizeOutput, _, ownerChange] ->
      let
        partA =
          pubkeyOut enterpriseAddress
            (singleton (CurrencySymbol settlementPolicy) (TokenName settlementName) 20
              <> singleton adaSymbol adaToken 1_250_000)
        partB =
          pubkeyOut enterpriseAddress
            (singleton (CurrencySymbol settlementPolicy) (TokenName settlementName) 30
              <> singleton adaSymbol adaToken 1_250_000)
      in
        balancedUnrelatedClaimantInfo
          { txInfoOutputs = [poolOutput, prizeOutput, partA, partB, ownerChange] }
    _ -> balancedUnrelatedClaimantInfo

balancedAlternateStakePayoutInfo :: TxInfo
balancedAlternateStakePayoutInfo =
  case txInfoOutputs balancedUnrelatedClaimantInfo of
    [poolOutput, prizeOutput, payoutOutput, ownerChange] ->
      balancedUnrelatedClaimantInfo
        { txInfoOutputs =
            [ poolOutput
            , prizeOutput
            , payoutOutput { txOutAddress = ownerStakingAddress }
            , ownerChange
            ]
        }
    _ -> balancedUnrelatedClaimantInfo

balancedAdaOnlyPayoutInfo :: TxInfo
balancedAdaOnlyPayoutInfo =
  case txInfoOutputs balancedUnrelatedClaimantInfo of
    [poolOutput, prizeOutput, payoutOutput, ownerChange] ->
      balancedUnrelatedClaimantInfo
        { txInfoOutputs =
            [ poolOutput
            , prizeOutput
            , payoutOutput
                { txOutValue = singleton adaSymbol adaToken 2_500_000 }
            , ownerChange
            ]
        }
    _ -> balancedUnrelatedClaimantInfo

balancedMultiplePoolInputsInfo :: TxInfo
balancedMultiplePoolInputsInfo =
  let
    duplicatePoolInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [14])) 0)
        (scriptOut poolHash mempty)
  in
    balancedUnrelatedClaimantInfo
      { txInfoInputs =
          duplicatePoolInput : txInfoInputs balancedUnrelatedClaimantInfo
      }

balancedUnrelatedClaimantInfoMintPositive :: TxInfo
balancedUnrelatedClaimantInfoMintPositive =
  let
    info = balancedUnrelatedClaimantInfo
    outputs = txInfoOutputs info
    mintOne =
      singleton
        (CurrencySymbol settlementPolicy)
        (TokenName settlementName)
        1
  in
    case outputs of
      [poolOutput, prizeOutput, enterprisePayout, ownerChange] ->
        info
          { txInfoMint = mintOne
          , txInfoOutputs =
              [ poolOutput
              , prizeOutput
              , enterprisePayout
              , ownerChange
                  { txOutValue =
                      txOutValue ownerChange <> mintOne
                  }
              ]
          }
      _ -> info

balancedUnrelatedClaimantInfoMintNegative :: TxInfo
balancedUnrelatedClaimantInfoMintNegative =
  let
    info = balancedUnrelatedClaimantInfo
    outputs = txInfoOutputs info
    burnOne =
      singleton
        (CurrencySymbol settlementPolicy)
        (TokenName settlementName)
        (-1)
  in
    case outputs of
      [poolOutput, prizeOutput, _, ownerChange] ->
        info
          { txInfoMint = burnOne
          , txInfoOutputs =
              [ poolOutput
              , prizeOutput
              , pubkeyOut enterpriseAddress
                  (singleton
                    (CurrencySymbol settlementPolicy)
                    (TokenName settlementName)
                    49
                    <> singleton adaSymbol adaToken 2_500_000)
              , ownerChange
              ]
          }
      _ -> info

{-# INLINABLE enterpriseOutputsValue #-}
enterpriseOutputsValue :: PubKeyHash -> [TxOut] -> Value
enterpriseOutputsValue _ [] = mempty
enterpriseOutputsValue owner (out:rest) =
  case txOutAddress out of
    Address (PubKeyCredential pkh) Nothing ->
      case (pkh, owner) of
        (PubKeyHash pkhBytes, PubKeyHash ownerBytes) ->
          if Builtins.equalsByteString pkhBytes ownerBytes
            then LedgerValue.unionWith Builtins.addInteger (txOutValue out) (enterpriseOutputsValue owner rest)
            else enterpriseOutputsValue owner rest
    _ ->
      enterpriseOutputsValue owner rest

{-# INLINABLE directSettlementCheck #-}
directSettlementCheck
  :: Builtins.BuiltinData
  -> BuiltinByteString
  -> PubKeyHash
  -> BuiltinByteString
  -> BuiltinByteString
  -> PubKeyHash
  -> Integer
  -> BuiltinUnit
directSettlementCheck rawInfo poolHashB owner oraclePolicyB oracleNameB publisher expected =
  let
    info = unsafeFromBuiltinData rawInfo
    enterpriseValue = enterpriseOutputsValue owner (txInfoOutputs info)
    actual =
      B1PrizePool.directClaimSettlementNumerator
        info
        poolHashB
        enterpriseValue
        (OracleStateId oraclePolicyB oracleNameB)
        publisher
  in
    check (actual == expected)

compiledDirectSettlementCheck =
  $$(PlutusTx.compile [|| directSettlementCheck ||])

applyDirectSettlementCheck info expected =
  let
    p0 =
      PlutusTx.unsafeApplyCode compiledDirectSettlementCheck
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData info))
    p1 =
      PlutusTx.unsafeApplyCode p0
        (Lift.liftCode plcVersion100 poolHashBytes)
    p2 =
      PlutusTx.unsafeApplyCode p1
        (Lift.liftCode plcVersion100 ownerPkh)
    p3 =
      PlutusTx.unsafeApplyCode p2
        (Lift.liftCode plcVersion100 oraclePolicy)
    p4 =
      PlutusTx.unsafeApplyCode p3
        (Lift.liftCode plcVersion100 oracleName)
    p5 =
      PlutusTx.unsafeApplyCode p4
        (Lift.liftCode plcVersion100 oraclePublisher)
  in
    PlutusTx.unsafeApplyCode p5
      (Lift.liftCode plcVersion100 expected)

{-# INLINABLE claimantNetValueCheck #-}
claimantNetValueCheck
  :: Builtins.BuiltinData
  -> PubKeyHash
  -> BuiltinByteString
  -> BuiltinByteString
  -> Integer
  -> BuiltinUnit
claimantNetValueCheck rawInfo owner policy name expected =
  let
    info = unsafeFromBuiltinData rawInfo
    netValue = B1PrizePool.claimantNetSettlementValue info owner
    actual =
      valueOf
        netValue
        (CurrencySymbol policy)
        (TokenName name)
  in
    check (actual == expected)

compiledClaimantNetValueCheck =
  $$(PlutusTx.compile [|| claimantNetValueCheck ||])

applyClaimantNetValueCheck expected =
  let
    p0 =
      PlutusTx.unsafeApplyCode compiledClaimantNetValueCheck
        (Lift.liftCode plcVersion100
          (PlutusTx.toBuiltinData balancedClaimantChangeInfo))
    p1 =
      PlutusTx.unsafeApplyCode p0
        (Lift.liftCode plcVersion100 ownerPkh)
    p2 =
      PlutusTx.unsafeApplyCode p1
        (Lift.liftCode plcVersion100 settlementPolicy)
    p3 =
      PlutusTx.unsafeApplyCode p2
        (Lift.liftCode plcVersion100 settlementName)
  in
    PlutusTx.unsafeApplyCode p3
      (Lift.liftCode plcVersion100 expected)

evalAccepts compiled =
  case evalResult (evaluateCompiledCode compiled) of
    Right _ -> True
    Left _ -> False

reportEvalBudget label compiled =
  let measured = evaluateCompiledCode compiled
      outcome =
        case evalResult measured of
          Right _ -> "accept"
          Left _ -> "reject"
  in
    putStrLn
      ( "CEK_BUDGET " <> label
          <> " outcome=" <> outcome
          <> " " <> show (evalResultBudget measured)
      )

{-# INLINABLE pairedClaimMarginCheck #-}
pairedClaimMarginCheck :: BuiltinData -> BuiltinData -> BuiltinUnit
pairedClaimMarginCheck beforeData afterData =
  let
    before = unsafeFromBuiltinData beforeData :: B1PrizePoolDatum
    after = unsafeFromBuiltinData afterData :: B1PrizePoolDatum
    deltaEev = ppTotalLiquidity after PlutusPrelude.- ppTotalLiquidity before
    protectedBefore =
      B1LegacyAdapter.b1PoolProtectedCapital
        PreRichEconomicProfile.preRichEconomicProfileV1
        before
    protectedAfter =
      B1LegacyAdapter.b1PoolProtectedCapital
        PreRichEconomicProfile.preRichEconomicProfileV1
        after
  in
    check
      (B1LegacyAdapter.b1DirectClaimMarginValid
        deltaEev
        (protectedAfter PlutusPrelude.- protectedBefore))

compiledPairedClaimMarginCheck =
  $$(PlutusTx.compile [|| pairedClaimMarginCheck ||])

applyPairedClaimMarginCheck extraAtomic =
  let
    p0 =
      PlutusTx.unsafeApplyCode compiledPairedClaimMarginCheck
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData poolDatumBeforeClaim))
  in
    PlutusTx.unsafeApplyCode p0
      (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData (poolDatumAfterClaim extraAtomic)))

pairedClaimInfoBalanced info =
  foldr ((<>) . txOutValue . txInInfoResolved) mempty (txInfoInputs info)
    == foldr ((<>) . txOutValue) mempty (txInfoOutputs info)

assert :: Bool -> String -> IO ()
assert condition label =
  if condition
    then putStrLn ("PASS: " ++ label)
    else error ("FAIL: " ++ label)

main :: IO ()
main = do
  let
    info = balancedClaimantChangeInfo
    totalInputs =
      foldr ((<>) . txOutValue . txInInfoResolved) mempty (txInfoInputs info)
    totalOutputs =
      foldr ((<>) . txOutValue) mempty (txInfoOutputs info)
    outputs = txInfoOutputs info
    ownerInputs =
      [ txOutValue (txInInfoResolved i)
      | i <- txInfoInputs info
      , txOutAddress (txInInfoResolved i) == ownerStakingAddress
      ]
    enterpriseOut =
      case outputs of
        [_, _, o, _] ->
          txOutAddress o == enterpriseAddress
            && valueOf (txOutValue o)
                 (CurrencySymbol settlementPolicy)
                 (TokenName settlementName) == 50
        _ -> False
    ownerChangePreserved =
      case outputs of
        [_, _, _, o] ->
          case ownerInputs of
            [inputValue] ->
              txOutAddress o == ownerStakingAddress
                && txOutValue o == inputValue
            _ -> False
        _ -> False
    wrongPublisherInfo =
      withOracleDatum
        balancedUnrelatedClaimantInfo
        (OracleQuoteSet [settlementQuote { oqPublisher = otherOraclePublisher }])
    missingQuoteInfo =
      withOracleDatum balancedUnrelatedClaimantInfo (OracleQuoteSet [])
    duplicateQuoteInfo =
      withOracleDatum
        balancedUnrelatedClaimantInfo
        (OracleQuoteSet [settlementQuote, settlementQuote])
    staleQuoteInfo =
      withOracleDatum
        balancedUnrelatedClaimantInfo
        (OracleQuoteSet [settlementQuote { oqTimestamp = -4_000_000 }])
    negativePriceInfo =
      withOracleDatum
        balancedUnrelatedClaimantInfo
        (OracleQuoteSet [settlementQuote { oqPrice = -1 }])
    missingOracleStateInfo =
      balancedUnrelatedClaimantInfo
        { txInfoReferenceInputs = [oracleReferenceWithoutState] }

  assert (totalInputs == totalOutputs)
    "synthetic Pool/Prize/claimant slice conserves the complete Value"
  assert enterpriseOut
    "the exact enterprise recipient receives the full 50-unit protocol payout"
  assert ownerChangePreserved
    "the claimant's 100-unit input is returned unchanged to its distinct staking address"

  assert (evalAccepts (applyClaimantNetValueCheck 0))
    "candidate global-input netting computes zero enterprise net receipt"
  assert (not (evalAccepts (applyClaimantNetValueCheck 50)))
    "candidate global-input netting has a false-negative for the 50-unit protocol payout plus preserved claimant change"


  assert (evalAccepts (applyDirectSettlementCheck balancedClaimantChangeInfo 0))
    "source-exclusive rule excludes settlement asset A when a non-Pool claimant input also contains A"
  assert (not (evalAccepts (applyDirectSettlementCheck balancedClaimantChangeInfo 50_000_000)))
    "claimant-funded A cannot qualify toward the frozen 50-unit payout"

  assert (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfo 50_000_000))
    "Pool-only A remains qualified when claimant inputs contain only unrelated asset B"
  assert (not (evalAccepts (applyDirectSettlementCheck wrongPublisherInfo 50_000_000)))
    "Oracle quote from a non-authorized publisher is rejected"
  assert (not (evalAccepts (applyDirectSettlementCheck missingQuoteInfo 50_000_000)))
    "missing asset-specific Oracle quote is rejected"
  assert (not (evalAccepts (applyDirectSettlementCheck duplicateQuoteInfo 50_000_000)))
    "duplicate asset-specific Oracle quotes are rejected as ambiguous"
  assert (not (evalAccepts (applyDirectSettlementCheck staleQuoteInfo 50_000_000)))
    "stale Oracle quote is rejected against the transaction validity upper bound"
  assert (not (evalAccepts (applyDirectSettlementCheck negativePriceInfo 50_000_000)))
    "negative Oracle price is rejected"
  assert (not (evalAccepts (applyDirectSettlementCheck missingOracleStateInfo 50_000_000)))
    "Oracle quote without the exact singleton state NFT is rejected"
  assert (not (evalAccepts (applyDirectSettlementCheck balancedMultiplePoolInputsInfo 50_000_000)))
    "multiple Pool spending inputs are rejected as ambiguous for source attribution"
  assert (evalAccepts (applyDirectSettlementCheck balancedAdaOnlyPayoutInfo 0))
    "ADA-only enterprise output contributes zero Direct-USDM settlement value"
  assert (not (evalAccepts (applyDirectSettlementCheck balancedAdaOnlyPayoutInfo 50_000_000)))
    "ADA cannot satisfy a positive Direct-USDM payout"
  assert (not (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfo 49_000_000)))
    "exact weighted settlement rejects a one-unit underpayment"
  assert (not (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfo 51_000_000)))
    "exact weighted settlement rejects a one-unit overpayment"

  assert (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfoSplit 50_000_000))
    "split outputs at the exact enterprise address aggregate to the same exact payout"
  assert (evalAccepts (applyDirectSettlementCheck balancedAlternateStakePayoutInfo 0))
    "same payment credential with a different staking credential is excluded from canonical enterprise payout"

  assert
    ( foldr ((<>) . txOutValue . txInInfoResolved) mempty
        (txInfoInputs balancedUnrelatedClaimantInfoMintPositive)
        <> txInfoMint balancedUnrelatedClaimantInfoMintPositive
        == foldr ((<>) . txOutValue) mempty
             (txInfoOutputs balancedUnrelatedClaimantInfoMintPositive)
    )
    "positive-mint source fixture balances inputs, mint and outputs"
  assert (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfoMintPositive 0))
    "positive net mint disqualifies the settlement asset"

  assert
    ( foldr ((<>) . txOutValue . txInInfoResolved) mempty
        (txInfoInputs balancedUnrelatedClaimantInfoMintNegative)
        <> txInfoMint balancedUnrelatedClaimantInfoMintNegative
        == foldr ((<>) . txOutValue) mempty
             (txInfoOutputs balancedUnrelatedClaimantInfoMintNegative)
    )
    "negative-burn source fixture balances inputs, mint and outputs"
  assert (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfoMintNegative 0))
    "negative net burn disqualifies the settlement asset"

  let
    d9AndR1Pass = pairedClaimInfo False 0
    d9FailR1Pass = pairedClaimInfo True 0
    d9PassR1Fail = pairedClaimInfo False 10_000
    d9AndR1Fail = pairedClaimInfo True 10_000

  assert (pairedClaimInfoBalanced d9AndR1Pass)
    "paired Claim positive fixture conserves the complete spending Value"
  assert (pairedClaimInfoBalanced d9FailR1Pass)
    "D9-only negative fixture conserves the complete spending Value"
  assert (pairedClaimInfoBalanced d9PassR1Fail)
    "R1-only negative fixture conserves the complete spending Value"
  assert (pairedClaimInfoBalanced d9AndR1Fail)
    "combined D9/R1 negative fixture conserves the complete spending Value"

  assert (evalAccepts (applyDirectSettlementCheck d9AndR1Pass 50_000_000))
    "paired Claim positive fixture satisfies source-exclusive D9 settlement"
  assert (evalAccepts (applyPairedClaimMarginCheck 0))
    "paired Claim positive fixture satisfies the shared R1 margin"
  assert (evalAccepts (applyPrizeClaimValidator d9AndR1Pass))
    "compiled PrizeValidator accepts the complete Direct-USDM V2 Claim"
  assert (evalAccepts (applyPoolClaimValidator d9AndR1Pass))
    "compiled B1PrizePool validator accepts the same complete Direct-USDM V2 Claim"

  assert (evalAccepts (applyDirectSettlementCheck d9FailR1Pass 0))
    "D9-only negative fixture excludes the staking-credential payout"
  assert (evalAccepts (applyPairedClaimMarginCheck 0))
    "D9-only negative fixture retains a valid R1 margin"
  assert (not (evalAccepts (applyPrizeClaimValidator d9FailR1Pass)))
    "compiled PrizeValidator rejects a Claim that fails D9 while R1 remains valid"
  assert (not (evalAccepts (applyPoolClaimValidator d9FailR1Pass)))
    "compiled B1PrizePool validator rejects the same D9-only failure"

  assert (evalAccepts (applyDirectSettlementCheck d9PassR1Fail 50_000_000))
    "R1-only negative fixture still satisfies the exact D9 settlement"
  assert (not (evalAccepts (applyPairedClaimMarginCheck 10_000)))
    "R1-only negative fixture erodes Direct EEV by one more sub-unit than ProtectedCapital"
  assert (not (evalAccepts (applyPrizeClaimValidator d9PassR1Fail)))
    "compiled PrizeValidator rejects a D9-valid Claim that violates R1"
  assert (not (evalAccepts (applyPoolClaimValidator d9PassR1Fail)))
    "compiled B1PrizePool validator rejects the same R1-only failure"

  assert (evalAccepts (applyDirectSettlementCheck d9AndR1Fail 0))
    "combined negative fixture fails D9 source-qualified settlement"
  assert (not (evalAccepts (applyPairedClaimMarginCheck 10_000)))
    "combined negative fixture also violates the R1 margin"
  assert (not (evalAccepts (applyPrizeClaimValidator d9AndR1Fail)))
    "compiled PrizeValidator rejects the combined D9/R1 failure"
  assert (not (evalAccepts (applyPoolClaimValidator d9AndR1Fail)))
    "compiled B1PrizePool validator rejects the combined D9/R1 failure"

  let
    multiAssetExact = multiAssetClaimInfo 15
    multiAssetUnderpaid = multiAssetClaimInfo 14
    multiAssetOverpaid = multiAssetClaimInfo 16
  assert (pairedClaimInfoBalanced multiAssetExact)
    "multi-asset exact Claim fixture conserves the complete spending Value"
  assert (pairedClaimInfoBalanced multiAssetUnderpaid)
    "multi-asset underpayment fixture conserves the complete spending Value"
  assert (pairedClaimInfoBalanced multiAssetOverpaid)
    "multi-asset overpayment fixture conserves the complete spending Value"
  assert
    (evalAccepts (applyDirectSettlementCheck multiAssetExact 50_000_000))
    "two Pool-only assets with separate Oracle quotes sum to the exact 50-unit USDM-equivalent payout"
  assert
    (not (evalAccepts (applyDirectSettlementCheck multiAssetUnderpaid 50_000_000)))
    "multi-asset source-qualified settlement rejects the weighted 48-unit underpayment"
  assert
    (not (evalAccepts (applyDirectSettlementCheck multiAssetOverpaid 50_000_000)))
    "multi-asset source-qualified settlement rejects the weighted 52-unit overpayment"
  assert
    (evalAccepts
      (applyPrizeClaimValidatorWithDatum
        multiAssetExact
        multiAssetPrizeDatumBeforeClaim))
    "compiled PrizeValidator accepts exact two-asset Pool-funded Claim settlement"
  assert
    (evalAccepts (applyPoolClaimValidator multiAssetExact))
    "compiled B1PrizePool accepts the same exact two-asset Claim settlement"
  assert
    (not
      (evalAccepts
        (applyPrizeClaimValidatorWithDatum
          multiAssetUnderpaid
          multiAssetPrizeDatumBeforeClaim)))
    "compiled PrizeValidator rejects multi-asset underpayment"
  assert
    (not (evalAccepts (applyPoolClaimValidator multiAssetUnderpaid)))
    "compiled B1PrizePool rejects the same multi-asset underpayment"
  assert
    (not
      (evalAccepts
        (applyPrizeClaimValidatorWithDatum
          multiAssetOverpaid
          multiAssetPrizeDatumBeforeClaim)))
    "compiled PrizeValidator rejects multi-asset overpayment"
  assert
    (not (evalAccepts (applyPoolClaimValidator multiAssetOverpaid)))
    "compiled B1PrizePool rejects the same multi-asset overpayment"

  reportEvalBudget
    "PrizeValidator D9+R1 positive fixture"
    (applyPrizeClaimValidator d9AndR1Pass)
  reportEvalBudget
    "B1PrizePool D9+R1 positive fixture"
    (applyPoolClaimValidator d9AndR1Pass)

  putStrLn "D9 RESULT: source-exclusive Oracle settlement plus paired Prize/Pool Claim and D9 x R1 matrix passed"
