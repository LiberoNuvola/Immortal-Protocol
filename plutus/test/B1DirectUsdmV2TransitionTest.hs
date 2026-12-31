{-# LANGUAGE NumericUnderscores #-}
{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE TemplateHaskell #-}
{-# LANGUAGE ScopedTypeVariables #-}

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
import PlutusLedgerApi.V1.Value
  ( Value
  , CurrencySymbol (..)
  , TokenName (..)
  , singleton
  )

import qualified B1PrizePool
import qualified B1LegacyAdapter
import qualified UniversalEconomicKernel
import qualified PreRichEconomicProfile
import Types
  ( B1PrizePoolDatum (..)
  , ppTotalLiquidity
  )

rawBytes :: [Integer] -> Builtins.BuiltinByteString
rawBytes bytes =
  Builtins.toBuiltin (BS.pack (map fromInteger bytes))

dummyPrizeHash :: ScriptHash
dummyPrizeHash =
  ScriptHash (rawBytes (replicate 28 7))

-- Synthetic 28-byte policy for conversion tests only. The Issue #37
-- Preprod policy/full-unit string is malformed in the current authority record:
-- the policy portion has 57 hex characters and cannot be a Cardano policy id.
testOnlyPolicy :: BuiltinByteString
testOnlyPolicy =
  rawBytes (replicate 28 0x44)

testOnlyName :: BuiltinByteString
testOnlyName =
  rawBytes [0x00, 0x14, 0xdf, 0x10, 0x74, 0x55, 0x53, 0x44, 0x4d]

{-# INLINABLE directClaimMarginCheck #-}
directClaimMarginCheck :: Integer -> Integer -> BuiltinUnit
directClaimMarginCheck deltaDirectEEV deltaProtectedCapital =
  check
    (B1LegacyAdapter.b1DirectClaimMarginValid
      deltaDirectEEV
      deltaProtectedCapital)

compiledDirectClaimMarginCheck =
  $(PlutusTx.compile [|| directClaimMarginCheck ||])

applyDirectClaimMarginCheck deltaDirectEEV deltaProtectedCapital =
  let
    p0 =
      PlutusTx.unsafeApplyCode compiledDirectClaimMarginCheck
        (Lift.liftCode plcVersion100 deltaDirectEEV)
  in
    PlutusTx.unsafeApplyCode p0
      (Lift.liftCode plcVersion100 deltaProtectedCapital)

{-# INLINABLE directClaimMarginCheck #-}
directClaimMarginCheck :: Integer -> Integer -> BuiltinUnit
directClaimMarginCheck deltaDirectEEV deltaProtectedCapital =
  check
    (B1LegacyAdapter.b1DirectClaimMarginValid
      deltaDirectEEV
      deltaProtectedCapital)

compiledDirectClaimMarginCheck =
  $(PlutusTx.compile [|| directClaimMarginCheck ||])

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
            B1PrizePoolDatum{} -> expectedTag == 0
            B1DirectUsdmV2Datum{} -> expectedTag == 1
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
    q0 = singleton (CurrencySymbol testOnlyPolicy) (TokenName testOnlyName) 0
    q9999 = singleton (CurrencySymbol testOnlyPolicy) (TokenName testOnlyName) 9999
    q10000 = singleton (CurrencySymbol testOnlyPolicy) (TokenName testOnlyName) 10000
    q10001 = singleton (CurrencySymbol testOnlyPolicy) (TokenName testOnlyName) 10001
    q20000 = singleton (CurrencySymbol testOnlyPolicy) (TokenName testOnlyName) 20000
    qLarge = singleton (CurrencySymbol testOnlyPolicy) (TokenName testOnlyName) 1_000_000_000
    qNegative = singleton (CurrencySymbol testOnlyPolicy) (TokenName testOnlyName) (-10000)
    wrongPolicy = rawBytes (replicate 28 0x45)
    wrongAsset = singleton (CurrencySymbol wrongPolicy) (TokenName testOnlyName) 10000
    malformedPolicy = rawBytes (replicate 27 0x44)
    malformedPolicyValue = singleton (CurrencySymbol testOnlyPolicy) (TokenName testOnlyName) 10000

  assert (evalAccepts (applyExactEevCheck testOnlyPolicy testOnlyName q0 0))
    "zero test-asset atoms map exactly to zero sub-units"
  assert (not (evalAccepts (applyExactEevCheck testOnlyPolicy testOnlyName q9999 0)))
    "9,999 atomic units fail closed as non-representable"
  assert (evalAccepts (applyExactEevCheck testOnlyPolicy testOnlyName q10000 1))
    "10,000 atomic units map exactly to one sub-unit"
  assert (not (evalAccepts (applyExactEevCheck testOnlyPolicy testOnlyName q10001 1)))
    "10,001 atomic units fail closed as non-representable"
  assert (evalAccepts (applyExactEevCheck testOnlyPolicy testOnlyName q20000 2))
    "20,000 atomic units map exactly to two sub-units"
  assert (evalAccepts (applyExactEevCheck testOnlyPolicy testOnlyName qLarge 100000))
    "large exact atomic quantities remain exactly representable"
  assert (not (evalAccepts (applyExactEevCheck testOnlyPolicy testOnlyName qNegative 0)))
    "negative Direct-USDM quantities fail closed"
  assert (evalAccepts (applyExactEevCheck testOnlyPolicy testOnlyName wrongAsset 0))
    "a ticker/name lookalike under another policy is not the configured test asset"
  assert (not (evalAccepts (applyExactEevCheck malformedPolicy testOnlyName malformedPolicyValue 1)))
    "a malformed non-28-byte policy parameter fails closed"

  putStrLn "ALL B1 DIRECT-USDM V2 DATUM / CONVERSION TESTS PASSED"
