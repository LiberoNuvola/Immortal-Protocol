{-# LANGUAGE NumericUnderscores #-}
{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE TemplateHaskell #-}

module Main where

import Prelude

import qualified Data.ByteString as BS
import qualified PlutusTx
import qualified PlutusTx.Builtins as Builtins
import qualified PlutusTx.Lift as Lift
import PlutusCore.Version (plcVersion100)
import PlutusTx.Test (EvalResult (..), evaluateCompiledCode)
import PlutusLedgerApi.V1.Crypto (PubKeyHash (..))
import PlutusLedgerApi.V1.Value
  ( Value
  , CurrencySymbol (..)
  , TokenName (..)
  , singleton
  , adaSymbol
  , adaToken
  )
import PlutusLedgerApi.V2 (ScriptHash (..))

import qualified B1PrizePool
import qualified B1LegacyAdapter
import qualified UniversalEconomicKernel
import qualified PreRichEconomicProfile
import Types
  ( B1PrizePoolDatum (..)
  , isLegacyB1PrizePoolDatum
  , isDirectUsdmV2Datum
  , ppTotalLiquidity
  )

rawBytes :: [Integer] -> Builtins.BuiltinByteString
rawBytes bytes =
  Builtins.toBuiltin (BS.pack (map fromInteger bytes))

dummyPrizeHash :: ScriptHash
dummyPrizeHash =
  ScriptHash (rawBytes (replicate 28 7))

approvedPolicy :: Builtins.BuiltinByteString
approvedPolicy =
  rawBytes
    [ 0xe6, 0x75, 0xb4, 0x6e, 0x4d, 0x22, 0x42, 0xc9
    , 0x91, 0xa8, 0x93, 0x2a, 0x99, 0xdb, 0x30, 0x42
    , 0xe4, 0x80, 0x15, 0xae, 0x14, 0xb4, 0xc4, 0xcc
    , 0x6f, 0x3b, 0xf4, 0xc9
    ]

approvedName :: Builtins.BuiltinByteString
approvedName =
  rawBytes [0x00, 0x14, 0xdf, 0x10, 0x74, 0x55, 0x53, 0x44, 0x4d]

-- A small CEK wrapper makes conversion failure observable as evaluation failure.
{-# INLINABLE exactEevCheck #-}
exactEevCheck
  :: Builtins.BuiltinByteString
  -> Builtins.BuiltinByteString
  -> Value
  -> Integer
  -> Builtins.BuiltinUnit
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

evalAccepts compiled =
  case evalResult (evaluateCompiledCode compiled) of
    Right _ -> True
    Left _ -> False

constructorOf :: Builtins.BuiltinData -> Maybe Integer
constructorOf raw =
  Builtins.matchData
    raw
    (\tag _ -> Just tag)
    (\_ -> Nothing)
    (\_ -> Nothing)
    (\_ -> Nothing)
    (\_ -> Nothing)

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
    expectedLegacyData =
      Builtins.mkConstr 0
        [ PlutusTx.toBuiltinData (400 :: Integer)
        , PlutusTx.toBuiltinData (50 :: Integer)
        , PlutusTx.toBuiltinData (2 :: Integer)
        , PlutusTx.toBuiltinData (1 :: Integer)
        , PlutusTx.toBuiltinData (3 :: Integer)
        , PlutusTx.toBuiltinData (10 :: Integer)
        , PlutusTx.toBuiltinData (0 :: Integer)
        , PlutusTx.toBuiltinData dummyPrizeHash
        ]
    malformedArity =
      Builtins.mkConstr 1
        [ PlutusTx.toBuiltinData (400 :: Integer)
        , PlutusTx.toBuiltinData (50 :: Integer)
        , PlutusTx.toBuiltinData (2 :: Integer)
        , PlutusTx.toBuiltinData (1 :: Integer)
        , PlutusTx.toBuiltinData (3 :: Integer)
        , PlutusTx.toBuiltinData (10 :: Integer)
        , PlutusTx.toBuiltinData (0 :: Integer)
        ]
    unknownTag = Builtins.mkConstr 2 []

  assert (constructorOf legacyData == Just 0)
    "legacy B1 datum keeps constructor index 0"
  assert (constructorOf directData == Just 1)
    "Direct-USDM V2 datum uses constructor index 1"
  assert (Builtins.equalsData legacyData expectedLegacyData)
    "legacy constructor-0 eight-field encoding is byte-semantically preserved"
  assert
    (case PlutusTx.fromBuiltinData legacyData of
      Just decoded -> isLegacyB1PrizePoolDatum decoded
        && ppTotalLiquidity decoded == 400
      Nothing -> False)
    "legacy datum round-trips only through the legacy constructor"
  assert
    (case PlutusTx.fromBuiltinData directData of
      Just decoded -> isDirectUsdmV2Datum decoded
        && ppTotalLiquidity decoded == 400
      Nothing -> False)
    "Direct V2 datum round-trips with its explicit constructor"
  assert
    (case (PlutusTx.fromBuiltinData malformedArity :: Maybe B1PrizePoolDatum) of
      Nothing -> True
      Just _ -> False)
    "V2 tag with a truncated payload fails closed"
  assert
    (case (PlutusTx.fromBuiltinData unknownTag :: Maybe B1PrizePoolDatum) of
      Nothing -> True
      Just _ -> False)
    "unknown B1 datum constructor fails closed"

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
    wrongPolicy = rawBytes (replicate 28 0x44)
    wrongAsset = singleton (CurrencySymbol wrongPolicy) (TokenName approvedName) 10000

  assert (evalAccepts (applyExactEevCheck approvedPolicy approvedName q0 0))
    "zero approved tUSDM atoms map exactly to zero sub-units"
  assert (not (evalAccepts (applyExactEevCheck approvedPolicy approvedName q9999 0)))
    "9,999 atomic units fail closed as non-representable"
  assert (evalAccepts (applyExactEevCheck approvedPolicy approvedName q10000 1))
    "10,000 atomic units map exactly to one sub-unit"
  assert (not (evalAccepts (applyExactEevCheck approvedPolicy approvedName q10001 1)))
    "10,001 atomic units fail closed as non-representable"
  assert (evalAccepts (applyExactEevCheck approvedPolicy approvedName q20000 2))
    "20,000 atomic units map exactly to two sub-units"
  assert (evalAccepts (applyExactEevCheck approvedPolicy approvedName wrongAsset 0))
    "a ticker/name lookalike under another policy is not the approved tUSDM asset"

  putStrLn "ALL B1 DIRECT-USDM V2 DATUM / CONVERSION TESTS PASSED"
