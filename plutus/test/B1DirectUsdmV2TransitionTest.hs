{-# LANGUAGE NumericUnderscores #-}
{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE TemplateHaskell #-}
{-# LANGUAGE ScopedTypeVariables #-}

{-# OPTIONS_GHC -fplugin-opt Plinth.Plugin:target-version=1.0.0 #-}

module Main where

import Prelude

import qualified Data.ByteString as BS
import qualified PlutusTx
import qualified PlutusTx.Builtins as Builtins
import qualified PlutusTx.Lift as Lift
import PlutusCore.Version (plcVersion100)
import PlutusTx.Prelude
  ( BuiltinByteString
  , BuiltinData
  , BuiltinUnit
  , check
  , fromBuiltinData
  , toBuiltinData
  , traceError
  )
import PlutusTx.Test (EvalResult (..), evaluateCompiledCode)
import PlutusLedgerApi.V2 (ScriptHash (..))
import PlutusLedgerApi.V1.Address (Address (..))
import PlutusLedgerApi.V1.Credential (Credential (..))
import PlutusLedgerApi.V1.Crypto (PubKeyHash (..))
import PlutusLedgerApi.V1.Interval (interval)
import PlutusLedgerApi.V1.Scripts (Datum (..))
import PlutusLedgerApi.V1.Time (POSIXTime (..))
import PlutusLedgerApi.V1.Tx (TxId (..), TxOutRef (..))
import PlutusLedgerApi.V2.Contexts
  ( ScriptContext (..)
  , ScriptPurpose (..)
  , TxInInfo (..)
  , TxInfo (..)
  )
import PlutusLedgerApi.V2.Tx (OutputDatum (..), TxOut (..))
import qualified PlutusTx.AssocMap as AssocMap
import OracleTypes (OracleStateId (..))
import PlutusLedgerApi.V1.Value
  ( Value
  , CurrencySymbol (..)
  , TokenName (..)
  , adaSymbol
  , adaToken
  , singleton
  )

import qualified B1PrizePool
import qualified B1LegacyAdapter
import qualified UniversalEconomicKernel
import qualified PreRichEconomicProfile
import Types
  ( B1PrizePoolDatum (..)
  , B1PrizePoolAction (..)
  , ppTotalLiquidity
  )

rawBytes :: [Integer] -> Builtins.BuiltinByteString
rawBytes bytes =
  Builtins.toBuiltin (BS.pack (map fromInteger bytes))

dummyPrizeHash :: ScriptHash
dummyPrizeHash =
  ScriptHash (rawBytes (replicate 28 7))

-- Exact 28-byte Cardano Preprod policy ID from Issue #37 comment #6387213299.
-- Asset name is the exact approved 9-byte name; no ticker inference is used.
approvedPolicy :: BuiltinByteString
approvedPolicy =
  rawBytes [0xe6, 0x75, 0xb4, 0x6e, 0x4d, 0x22, 0x42, 0xc9, 0x91, 0xa8, 0x93, 0x2a, 0x99, 0xdb, 0x30, 0x44, 0xe8, 0x05, 0x15, 0xae, 0x14, 0xb4, 0xc4, 0xcc, 0xf6, 0xb3, 0xf4, 0xc9]

approvedName :: BuiltinByteString
approvedName =
  rawBytes [0x00, 0x14, 0xdf, 0x10, 0x74, 0x55, 0x53, 0x44, 0x4d]

{-# INLINABLE directClaimMarginCheck #-}
directClaimMarginCheck :: Integer -> Integer -> BuiltinUnit
directClaimMarginCheck deltaDirectEEV deltaProtectedCapital =
  check
    (B1LegacyAdapter.b1DirectClaimMarginValid
      deltaDirectEEV
      deltaProtectedCapital)

compiledDirectClaimMarginCheck =
  $$(PlutusTx.compile [|| directClaimMarginCheck ||])

applyDirectClaimMarginCheck deltaDirectEEV deltaProtectedCapital =
  let
    p0 =
      PlutusTx.unsafeApplyCode compiledDirectClaimMarginCheck
        (Lift.liftCode plcVersion100 deltaDirectEEV)
  in
    PlutusTx.unsafeApplyCode p0
      (Lift.liftCode plcVersion100 deltaProtectedCapital)

{-# INLINABLE exactEevCheck #-}
exactEevCheck
  :: BuiltinByteString
  -> BuiltinByteString
  -> Value
  -> Integer
  -> BuiltinUnit
exactEevCheck policy name value expected =
  check (B1PrizePool.exactDirectUsdmEev policy name value == expected)

compiledExactEevCheck =
  $$(PlutusTx.compile [|| exactEevCheck ||])

applyExactEevCheck policy name value expected =
  let
    p0 =
      PlutusTx.unsafeApplyCode compiledExactEevCheck
        (Lift.liftCode plcVersion100 policy)
    p1 =
      PlutusTx.unsafeApplyCode p0
        (Lift.liftCode plcVersion100 name)
    p2 =
      PlutusTx.unsafeApplyCode p1
        (Lift.liftCode plcVersion100 value)
  in
    PlutusTx.unsafeApplyCode p2
      (Lift.liftCode plcVersion100 expected)

{-# INLINABLE datumRoundTripCheck #-}
datumRoundTripCheck :: BuiltinData -> Integer -> BuiltinUnit
datumRoundTripCheck raw expectedTag =
  case fromBuiltinData raw of
    Nothing ->
      traceError "B1 V2 datum round-trip: decode failed"
    Just (decoded :: B1PrizePoolDatum) ->
      let
        versionMatches =
          case decoded of
            B1PrizePoolDatum{} -> Builtins.equalsInteger expectedTag 0
            B1DirectUsdmV2Datum{} -> Builtins.equalsInteger expectedTag 1
        reencoded = toBuiltinData decoded
      in
        check
          (versionMatches && Builtins.equalsData raw reencoded)

compiledDatumRoundTripCheck =
  $$(PlutusTx.compile [|| datumRoundTripCheck ||])

applyDatumRoundTripCheck raw expectedTag =
  let
    p0 =
      PlutusTx.unsafeApplyCode compiledDatumRoundTripCheck
        (Lift.liftCode plcVersion100 raw)
  in
    PlutusTx.unsafeApplyCode p0
      (Lift.liftCode plcVersion100 expectedTag)

{-# INLINABLE malformedV2ArityRejected #-}
malformedV2ArityRejected :: BuiltinUnit
malformedV2ArityRejected =
  let
    malformed =
      Builtins.mkConstr 1
        [ toBuiltinData (400 :: Integer)
        , toBuiltinData (50 :: Integer)
        , toBuiltinData (2 :: Integer)
        , toBuiltinData (1 :: Integer)
        , toBuiltinData (3 :: Integer)
        , toBuiltinData (10 :: Integer)
        , toBuiltinData (0 :: Integer)
        ]
  in
    case (fromBuiltinData malformed :: Maybe B1PrizePoolDatum) of
      Nothing -> check True
      Just _ -> traceError "B1 V2 datum: truncated constructor accepted"

compiledMalformedV2ArityRejected =
  $$(PlutusTx.compile [|| malformedV2ArityRejected ||])

{-# INLINABLE unknownDatumTagRejected #-}
unknownDatumTagRejected :: BuiltinUnit
unknownDatumTagRejected =
  case (fromBuiltinData (Builtins.mkConstr 2 []) :: Maybe B1PrizePoolDatum) of
    Nothing -> check True
    Just _ -> traceError "B1 datum: unknown constructor accepted"

compiledUnknownDatumTagRejected =
  $$(PlutusTx.compile [|| unknownDatumTagRejected ||])

evalAccepts compiled =
  case evalResult (evaluateCompiledCode compiled) of
    Right _ -> True
    Left _ -> False

legacyDatum :: B1PrizePoolDatum
legacyDatum =
  B1PrizePoolDatum 400 50 2 1 3 10 0 dummyPrizeHash

directDatum :: B1PrizePoolDatum
directDatum =
  B1DirectUsdmV2Datum 400 50 2 1 3 10 0 dummyPrizeHash

-- Full compiled B1 V2 FundTreasury fixture. The input/output Pool singleton
-- and Direct asset are explicit; non-Direct assets are separate Value entries.
fundPoolPolicy :: Builtins.BuiltinByteString
fundPoolPolicy = rawBytes (replicate 28 0x51)

fundPoolName :: Builtins.BuiltinByteString
fundPoolName = rawBytes [0x50, 0x4f, 0x4f, 0x4c]

fundOtherPolicy :: Builtins.BuiltinByteString
fundOtherPolicy = rawBytes (replicate 28 0x52)

fundOtherName :: Builtins.BuiltinByteString
fundOtherName = rawBytes [0x4f, 0x54, 0x48, 0x45, 0x52]

fundSourcePkh :: PubKeyHash
fundSourcePkh = PubKeyHash (rawBytes (replicate 28 0x53))

fundOracleState :: OracleStateId
fundOracleState = OracleStateId (rawBytes (replicate 28 0x54)) (rawBytes [0x4f, 0x52, 0x41, 0x43, 0x4c, 0x45])

fundOraclePublisher :: PubKeyHash
fundOraclePublisher = PubKeyHash (rawBytes (replicate 28 0x55))

fundPoolRef :: TxOutRef
fundPoolRef = TxOutRef (TxId (rawBytes [41])) 0

fundSourceRef :: TxOutRef
fundSourceRef = TxOutRef (TxId (rawBytes [42])) 0

fundDatumBefore :: B1PrizePoolDatum
fundDatumBefore =
  B1DirectUsdmV2Datum 100 0 0 0 0 10 0 dummyPrizeHash

fundDirectValue :: Integer -> Value
fundDirectValue quantity =
  singleton (CurrencySymbol approvedPolicy) (TokenName approvedName) quantity

fundOtherValue :: Integer -> Value
fundOtherValue quantity =
  singleton (CurrencySymbol fundOtherPolicy) (TokenName fundOtherName) quantity

fundAdaValue :: Integer -> Value
fundAdaValue quantity = singleton adaSymbol adaToken quantity

fundPoolValue :: Integer -> Integer -> Integer -> Value
fundPoolValue directQuantity otherQuantity adaQuantity =
  singleton
    (CurrencySymbol fundPoolPolicy)
    (TokenName fundPoolName)
    1
    <> fundDirectValue directQuantity
    <> fundOtherValue otherQuantity
    <> fundAdaValue adaQuantity

fundScriptOutput :: Value -> B1PrizePoolDatum -> TxOut
fundScriptOutput value datum =
  TxOut
    (Address (ScriptCredential dummyPoolScriptHash) Nothing)
    value
    (OutputDatum (Datum (PlutusTx.toBuiltinData datum)))
    Nothing

dummyPoolScriptHash :: ScriptHash
dummyPoolScriptHash = ScriptHash (rawBytes (replicate 28 0x56))

fundPubKeyOutput :: Value -> TxOut
fundPubKeyOutput value =
  TxOut
    (Address (PubKeyCredential fundSourcePkh) Nothing)
    value
    NoOutputDatum
    Nothing

makeFundTreasuryContext
  :: Integer
  -> Integer
  -> Integer
  -> Integer
  -> Integer
  -> Integer
  -> Value
  -> Value
  -> Integer
  -> Integer
  -> ScriptContext
makeFundTreasuryContext
  inputDirect
  outputDirect
  inputAda
  outputAda
  inputOther
  outputOther
  sourceInputValue
  sourceOutputValue
  outputLiquidity
  txByte =
    let
      inputPool =
        TxInInfo fundPoolRef
          (fundScriptOutput
            (fundPoolValue inputDirect inputOther inputAda)
            fundDatumBefore)
      sourceInput =
        TxInInfo fundSourceRef (fundPubKeyOutput sourceInputValue)
      outputDatum =
        B1DirectUsdmV2Datum outputLiquidity 0 0 0 0 10 0 dummyPrizeHash
      outputPool =
        fundScriptOutput
          (fundPoolValue outputDirect outputOther outputAda)
          outputDatum
      sourceOutput = fundPubKeyOutput sourceOutputValue
      info =
        TxInfo
          [inputPool, sourceInput]
          []
          [outputPool, sourceOutput]
          mempty
          mempty
          []
          AssocMap.empty
          (interval (POSIXTime 1_000) (POSIXTime 2_000))
          []
          AssocMap.empty
          AssocMap.empty
          (TxId (rawBytes [txByte]))
    in
      ScriptContext info (Spending fundPoolRef)

fundPositiveContext :: ScriptContext
fundPositiveContext =
  makeFundTreasuryContext
    1_000_000 1_100_000
    5_000_000 5_000_000
    25 25
    (fundDirectValue 100_000)
    mempty
    110
    43

fundAdaSubstitutionContext :: ScriptContext
fundAdaSubstitutionContext =
  makeFundTreasuryContext
    1_000_000 900_000
    1_600_000 2_700_000
    0 0
    (fundAdaValue 1_100_000)
    (fundDirectValue 100_000)
    90
    44

fundForeignAssetSubstitutionContext :: ScriptContext
fundForeignAssetSubstitutionContext =
  makeFundTreasuryContext
    1_000_000 900_000
    5_000_000 5_000_000
    0 100
    (fundOtherValue 100)
    (fundDirectValue 100_000)
    90
    45

fundNonRepresentableContext :: ScriptContext
fundNonRepresentableContext =
  makeFundTreasuryContext
    1_000_000 1_100_001
    5_000_000 5_000_000
    25 25
    (fundDirectValue 100_001)
    mempty
    110
    46

fundDatumMismatchContext :: ScriptContext
fundDatumMismatchContext =
  makeFundTreasuryContext
    1_000_000 1_100_000
    5_000_000 5_000_000
    25 25
    (fundDirectValue 100_000)
    mempty
    109
    47

fundContextInfo :: ScriptContext -> TxInfo
fundContextInfo (ScriptContext info _) = info

fundContextBalanced :: ScriptContext -> Bool
fundContextBalanced ctx =
  let info = fundContextInfo ctx
      inputValue =
        foldr ((<>) . txOutValue . txInInfoResolved) mempty (txInfoInputs info)
      outputValue =
        foldr ((<>) . txOutValue) mempty (txInfoOutputs info)
  in
    inputValue == outputValue

applyFundTreasuryValidator context =
  let
    p0 =
      PlutusTx.unsafeApplyCode B1PrizePool.compiledDirectUsdmV2ValidatorFactory
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData dummyPrizeHash))
    p1 =
      PlutusTx.unsafeApplyCode p0
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData fundOracleState))
    p2 =
      PlutusTx.unsafeApplyCode p1
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData fundOraclePublisher))
    p3 =
      PlutusTx.unsafeApplyCode p2
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData fundPoolPolicy))
    p4 =
      PlutusTx.unsafeApplyCode p3
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData fundPoolName))
    p5 =
      PlutusTx.unsafeApplyCode p4
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData approvedPolicy))
    p6 =
      PlutusTx.unsafeApplyCode p5
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData approvedName))
    p7 =
      PlutusTx.unsafeApplyCode p6
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData fundDatumBefore))
    p8 =
      PlutusTx.unsafeApplyCode p7
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData FundTreasury))
  in
    PlutusTx.unsafeApplyCode p8
      (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData context))

assert :: Bool -> String -> IO ()
assert condition label =
  if condition
    then putStrLn ("PASS: " ++ label)
    else error ("FAIL: " ++ label)

main :: IO ()
main = do
  let
    legacyData = PlutusTx.toBuiltinData legacyDatum
    directData = PlutusTx.toBuiltinData directDatum
    legacyRoundTrip =
      evalAccepts (applyDatumRoundTripCheck legacyData 0)
    directRoundTrip =
      evalAccepts (applyDatumRoundTripCheck directData 1)

  assert legacyRoundTrip
    "legacy eight-field constructor-0 datum preserves its exact Data encoding"
  assert directRoundTrip
    "Direct-USDM V2 eight-field constructor-1 datum round-trips without downgrade"
  assert (evalAccepts compiledMalformedV2ArityRejected)
    "V2 constructor with a truncated payload fails closed"
  assert (evalAccepts compiledUnknownDatumTagRejected)
    "unknown B1 datum constructor fails closed"

  assert (evalAccepts (applyDirectClaimMarginCheck 0 (-50)))
    "Claim margin accepts zero Direct EEV loss when ProtectedCapital falls by 50"
  assert (evalAccepts (applyDirectClaimMarginCheck (-50) (-50)))
    "Claim margin accepts the exact non-erosive boundary"
  assert (not (evalAccepts (applyDirectClaimMarginCheck (-51) (-50))))
    "Claim margin rejects a one-subunit erosion"
  assert (not (evalAccepts (applyDirectClaimMarginCheck (-100) (-50))))
    "Claim margin rejects a materially erosive transition"

  assert (evalAccepts (applyDirectClaimMarginCheck 0 (-50)))
    "Direct Claim margin accepts zero EEV delta with -50 ProtectedCapital delta"
  assert (evalAccepts (applyDirectClaimMarginCheck (-50) (-50)))
    "Direct Claim margin accepts the exact non-erosive boundary"
  assert (not (evalAccepts (applyDirectClaimMarginCheck (-51) (-50))))
    "Direct Claim margin rejects one-subunit erosion"
  assert (not (evalAccepts (applyDirectClaimMarginCheck (-100) (-50))))
    "Direct Claim margin rejects materially erosive EEV loss"

  let
    profile = PreRichEconomicProfile.preRichEconomicProfileV1
    legacyState =
      B1LegacyAdapter.legacyB1ToUniversalEconomicState profile legacyDatum
    directState =
      B1LegacyAdapter.directV2B1ToUniversalEconomicState profile directDatum
  assert
    (UniversalEconomicKernel.protectedCapital legacyState
      == UniversalEconomicKernel.protectedCapital directState)
    "legacy and V2 encodings preserve the same represented protected-capital obligations"

  let
    q0 = singleton (CurrencySymbol approvedPolicy) (TokenName approvedName) 0
    q9999 = singleton (CurrencySymbol approvedPolicy) (TokenName approvedName) 9999
    q10000 = singleton (CurrencySymbol approvedPolicy) (TokenName approvedName) 10000
    q10001 = singleton (CurrencySymbol approvedPolicy) (TokenName approvedName) 10001
    q20000 = singleton (CurrencySymbol approvedPolicy) (TokenName approvedName) 20000
    qLarge = singleton (CurrencySymbol approvedPolicy) (TokenName approvedName) 1_000_000_000
    qNegative = singleton (CurrencySymbol approvedPolicy) (TokenName approvedName) (-10000)
    wrongPolicy = rawBytes (replicate 28 0x45)
    wrongAsset = singleton (CurrencySymbol wrongPolicy) (TokenName approvedName) 10000
    malformedPolicy = rawBytes (replicate 27 0x44)
    malformedPolicyValue = singleton (CurrencySymbol approvedPolicy) (TokenName approvedName) 10000

  assert (evalAccepts (applyExactEevCheck approvedPolicy approvedName q0 0))
    "zero approved Preprod tUSDM atoms map exactly to zero sub-units"
  assert (not (evalAccepts (applyExactEevCheck approvedPolicy approvedName q9999 0)))
    "9,999 atomic units fail closed as non-representable"
  assert (evalAccepts (applyExactEevCheck approvedPolicy approvedName q10000 1))
    "10,000 atomic units map exactly to one sub-unit"
  assert (not (evalAccepts (applyExactEevCheck approvedPolicy approvedName q10001 1)))
    "10,001 atomic units fail closed as non-representable"
  assert (evalAccepts (applyExactEevCheck approvedPolicy approvedName q20000 2))
    "20,000 atomic units map exactly to two sub-units"
  assert (evalAccepts (applyExactEevCheck approvedPolicy approvedName qLarge 100000))
    "large exact atomic quantities remain exactly representable"
  assert (not (evalAccepts (applyExactEevCheck approvedPolicy approvedName qNegative 0)))
    "negative Direct-USDM quantities fail closed"
  assert (evalAccepts (applyExactEevCheck approvedPolicy approvedName wrongAsset 0))
    "a ticker/name lookalike under another policy is not the approved Preprod tUSDM asset"
  assert (not (evalAccepts (applyExactEevCheck malformedPolicy approvedName malformedPolicyValue 1)))
    "a malformed non-28-byte policy parameter fails closed"

  assert (fundContextBalanced fundPositiveContext)
    "compiled FundTreasury positive fixture conserves the complete Value"
  assert (fundContextBalanced fundAdaSubstitutionContext)
    "ADA substitution negative fixture conserves the complete Value"
  assert (fundContextBalanced fundForeignAssetSubstitutionContext)
    "foreign-asset substitution negative fixture conserves the complete Value"
  assert (fundContextBalanced fundNonRepresentableContext)
    "non-representable Direct-USDM negative fixture conserves the complete Value"
  assert (fundContextBalanced fundDatumMismatchContext)
    "mismatched Direct-EEV datum negative fixture conserves the complete Value"

  assert (evalAccepts (applyFundTreasuryValidator fundPositiveContext))
    "compiled B1 Direct-USDM V2 accepts FundTreasury when physical approved tUSDM increases exactly"
  assert (not (evalAccepts (applyFundTreasuryValidator fundAdaSubstitutionContext)))
    "compiled B1 Direct-USDM V2 rejects ADA gain substituted for a physical tUSDM loss"
  assert (not (evalAccepts (applyFundTreasuryValidator fundForeignAssetSubstitutionContext)))
    "compiled B1 Direct-USDM V2 rejects a foreign asset gain substituted for a physical tUSDM loss"
  assert (not (evalAccepts (applyFundTreasuryValidator fundNonRepresentableContext)))
    "compiled B1 Direct-USDM V2 fails closed when the continuing Pool has a non-representable tUSDM quantity"
  assert (not (evalAccepts (applyFundTreasuryValidator fundDatumMismatchContext)))
    "compiled B1 Direct-USDM V2 rejects a continuing datum that understates the physical Direct EEV"

  putStrLn "ALL B1 DIRECT-USDM V2 DATUM / CONVERSION / FUND-TREASURY TESTS PASSED"
