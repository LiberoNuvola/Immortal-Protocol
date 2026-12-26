{-# LANGUAGE TemplateHaskell #-}
{-# LANGUAGE ImportQualifiedPost #-}

-- | Execute the actual compiled Plutus V2 MintPolicy wrapper against
-- transaction contexts that differ only in the B1 PrizePool Value.
-- The fixture satisfies the other sale-path predicates so the expected
-- failure is specifically the atomic pool Value-preservation guard.
module Main where

import Prelude
import Control.Monad (unless)
import Data.Char (toLower)
import Data.List (isInfixOf)

import PlutusLedgerApi.V2
import PlutusLedgerApi.V2.Contexts
import qualified PlutusLedgerApi.V1.Interval as Interval
import PlutusLedgerApi.V1.Value (adaSymbol, adaToken, singleton)

import PlutusTx (ToData, liftCodeDef, unsafeApplyCode)
import PlutusCore.Annotation (SrcSpans)
import PlutusCore.Default qualified as PLC
import PlutusCore.Error (ApplyProgramError)
import PlutusTx.Code (CompiledCode, CompiledCodeIn (DeserializedCode), getCovIdx, getPlc)
import UntypedPlutusCore qualified as UPLC
import PlutusTx.Prelude
  ( BuiltinUnit
  , consByteString
  , emptyByteString
  , toBuiltinData
  )
import qualified PlutusTx.AssocMap as AssocMap
import PlutusTx.Test.Run.Code
  ( EvalResult (..)
  , assertEvaluatesSuccessfully
  , assertEvaluatesWithError
  , evaluateCompiledCode
  )

import Beacon (encodeBeaconTarget, ticketCommitment)
import qualified CounterValidator as CounterValidatorModule
import MintPolicy (compiledPolicyFactory)
import OracleTypes (OracleStateId (..))
import Types
  ( BeaconRegistryDatum (..)
  , BeaconStatus (..)
  , BeaconTarget (..)
  , B1PrizePoolDatum (..)
  , PrizeDatum (..)
  , PrizeStatus (..)
  )

bytes :: [Integer] -> BuiltinByteString
bytes = foldr consByteString emptyByteString

counterHash, prizeHash, registryHash, treasuryHash, poolHash :: ScriptHash
counterHash  = ScriptHash (bytes [11..38])
prizeHash    = ScriptHash (bytes [41..68])
registryHash = ScriptHash (bytes [71..98])
treasuryHash = ScriptHash (bytes [101..128])
poolHash     = ScriptHash (bytes [131..158])

ticketPolicyBytes :: BuiltinByteString
ticketPolicyBytes = bytes [161..188]

ticketPolicy :: CurrencySymbol
ticketPolicy = CurrencySymbol ticketPolicyBytes

ticketNameBytes :: BuiltinByteString
ticketNameBytes = bytes [48]

ticketName :: TokenName
ticketName = TokenName ticketNameBytes

poolAssetPolicy, addedAssetPolicy :: CurrencySymbol
poolAssetPolicy  = CurrencySymbol (bytes [191..218])
addedAssetPolicy = CurrencySymbol (bytes [221..248])

poolAssetName, addedAssetName :: TokenName
poolAssetName  = TokenName (bytes [80, 79, 79, 76])
addedAssetName = TokenName (bytes [65, 68, 68, 69, 68])

poolAda :: Value
poolAda = singleton adaSymbol adaToken 4000000

poolValue :: Value
poolValue = poolAda <> singleton poolAssetPolicy poolAssetName 7

poolValueWithSecondAsset :: Value
poolValueWithSecondAsset =
  poolValue <> singleton addedAssetPolicy addedAssetName 1

ticketPrice :: Integer
ticketPrice = 0

oraclePublisher :: PubKeyHash
oraclePublisher = PubKeyHash (bytes [9..36])

oracleState :: OracleStateId
oracleState = OracleStateId (bytes [37..64]) (bytes [65..92])

target :: BeaconTarget
target = BeaconTarget 0 1 (bytes [1, 2, 3]) (bytes [4, 5, 6])

basePoolDatum :: B1PrizePoolDatum
basePoolDatum =
  B1PrizePoolDatum
    100000
    0
    0
    0
    0
    0
    0
    prizeHash

issuedPoolDatum :: B1PrizePoolDatum
issuedPoolDatum =
  basePoolDatum
    { ppUnresolvedReserve = ticketPrice
    , ppUnresolvedTicketCount = 1
    }

playerCommitment :: BuiltinByteString
playerCommitment = bytes [17, 18, 19, 20]

gameVersion :: BuiltinByteString
gameVersion = bytes [1]

prizeDatum :: PrizeDatum
prizeDatum =
  PrizeDatum
    ticketPolicyBytes
    ticketNameBytes
    playerCommitment
    ticketPrice
    (ticketCommitment
      ticketNameBytes
      playerCommitment
      gameVersion
      0
      ticketPrice
      (encodeBeaconTarget target))
    gameVersion
    0
    0
    emptyByteString
    emptyByteString
    Pending
    emptyByteString
    0
    target
    BeaconPending
    emptyByteString
    emptyByteString
    emptyByteString
    (bytes [131..158])
    0
    1000000000
    0
    0

registryDatum :: BeaconRegistryDatum
registryDatum =
  BeaconRegistryDatum
    1
    target
    BeaconPending
    emptyByteString
    emptyByteString
    emptyByteString
    oraclePublisher

scriptAddress :: ScriptHash -> Address
scriptAddress hash = Address (ScriptCredential hash) Nothing

-- Same payment script hash as the canonical Counter, but a different full
-- Cardano address due to the added staking credential.
counterLookalikeAddress :: Address
counterLookalikeAddress =
  Address
    (ScriptCredential counterHash)
    (Just (StakingHash (PubKeyCredential (PubKeyHash (bytes [201..228])))))

inlineDatum :: ToData a => a -> OutputDatum
inlineDatum value = OutputDatum (Datum (toBuiltinData value))

outputAt :: Address -> Value -> OutputDatum -> TxOut
outputAt address value datum = TxOut address value datum Nothing

output :: ScriptHash -> Value -> OutputDatum -> TxOut
output hash value datum = outputAt (scriptAddress hash) value datum

mkTxInfo :: Address -> Value -> Value -> TxInfo
mkTxInfo counterAddress poolInputValue poolOutputValue =
  TxInfo
    { txInfoInputs =
        [ TxInInfo
            (TxOutRef (TxId (bytes [1..32])) 0)
            (outputAt counterAddress mempty (inlineDatum (0 :: Integer)))
        , TxInInfo
            (TxOutRef (TxId (bytes [1..32])) 1)
            (output poolHash poolInputValue (inlineDatum basePoolDatum))
        ]
    , txInfoReferenceInputs =
        [ TxInInfo
            (TxOutRef (TxId (bytes [2..33])) 0)
            (output registryHash mempty (inlineDatum registryDatum))
        ]
    , txInfoOutputs =
        [ outputAt counterAddress mempty (inlineDatum (1 :: Integer))
        , output prizeHash mempty (inlineDatum prizeDatum)
        , output treasuryHash mempty (OutputDatum (Datum (toBuiltinData ())))
        , output poolHash poolOutputValue (inlineDatum issuedPoolDatum)
        ]
    , txInfoFee = mempty
    , txInfoMint = singleton ticketPolicy ticketName 1
    , txInfoDCert = []
    , txInfoWdrl = AssocMap.empty
    , txInfoValidRange = Interval.always
    , txInfoSignatories = []
    , txInfoRedeemers = AssocMap.empty
    , txInfoData = AssocMap.empty
    , txInfoId = TxId (bytes [3..34])
    }

-- Apply the real exported script factory and its serialized arguments.
-- The returned CompiledCode is the same compiled wrapper exported by the
-- production script exporter; no predicate is reimplemented in this test.
compiledPolicyFor :: Address -> Value -> Value -> CompiledCode BuiltinUnit
compiledPolicyFor counterAddress poolInputValue poolOutputValue =
  let
    context =
      ScriptContext
        (mkTxInfo counterAddress poolInputValue poolOutputValue)
        (Minting ticketPolicy)

    p1 = unsafeApplyCode compiledPolicyFactory (liftCodeDef counterHash)
    p2 = unsafeApplyCode p1 (liftCodeDef prizeHash)
    p3 = unsafeApplyCode p2 (liftCodeDef registryHash)
    p4 = unsafeApplyCode p3 (liftCodeDef treasuryHash)
    p5 = unsafeApplyCode p4 (liftCodeDef poolHash)
    p6 = applyRawCode p5 (liftCodeDef (toBuiltinData oracleState))
    p7 = applyRawCode p6 (liftCodeDef (toBuiltinData oraclePublisher))
    p8 = applyRawCode p7 (liftCodeDef (toBuiltinData ()))
  in
    applyRawCode p8 (liftCodeDef (toBuiltinData context))


-- Apply raw UPLC programs without consulting their optional typed PIR
-- annotations. This is diagnostic-only: it deliberately permits supplying a
-- BuiltinData constant where the compiled MintPolicy factory declares ScriptHash.
applyRawCode
  :: CompiledCode a
  -> CompiledCode b
  -> CompiledCode c
applyRawCode function argument =
  let
    appliedProgram
      :: Either ApplyProgramError
        (UPLC.Program UPLC.NamedDeBruijn PLC.DefaultUni PLC.DefaultFun SrcSpans)
    appliedProgram =
      UPLC.applyProgram (getPlc function) (getPlc argument)
  in
  case appliedProgram of
    Right applied ->
      DeserializedCode
        applied
        Nothing
        (getCovIdx function <> getCovIdx argument)
    Left err ->
      error (show err)

-- Apply exactly one of the five typed ScriptHash factory arguments in the
-- same BuiltinData shape used by Lucid's Data[] applyParamsToScript boundary.
-- All other hash parameters retain their typed ScriptHash constant.
applyHashParameterAsData
  :: Bool
  -> CompiledCode (ScriptHash -> a)
  -> ScriptHash
  -> CompiledCode a
applyHashParameterAsData useData code scriptHash =
  let
    ScriptHash rawBytes = scriptHash
  in
    if useData
      then applyRawCode code (liftCodeDef (toBuiltinData rawBytes))
      else applyRawCode code (liftCodeDef scriptHash)

-- Parameter indices are 1-based and correspond to the production factory:
-- 1 CounterHash, 2 PrizeHash, 3 RegistryHash, 4 TreasuryHash, 5 B1PoolHash.
-- All non-selected parameters retain the typed Haskell application used by
-- the positive CEK control above.
compiledPolicyForDataHashAt
  :: Int
  -> Address
  -> Value
  -> Value
  -> CompiledCode BuiltinUnit
compiledPolicyForDataHashAt dataIndex counterAddress poolInputValue poolOutputValue =
  let
    context =
      ScriptContext
        (mkTxInfo counterAddress poolInputValue poolOutputValue)
        (Minting ticketPolicy)

    p1 =
      applyHashParameterAsData (dataIndex == 1) compiledPolicyFactory counterHash
    p2 =
      applyHashParameterAsData (dataIndex == 2) p1 prizeHash
    p3 =
      applyHashParameterAsData (dataIndex == 3) p2 registryHash
    p4 =
      applyHashParameterAsData (dataIndex == 4) p3 treasuryHash
    p5 =
      applyHashParameterAsData (dataIndex == 5) p4 poolHash
    p6 = applyRawCode p5 (liftCodeDef (toBuiltinData oracleState))
    p7 = applyRawCode p6 (liftCodeDef (toBuiltinData oraclePublisher))
    p8 = applyRawCode p7 (liftCodeDef (toBuiltinData ()))
  in
    applyRawCode p8 (liftCodeDef (toBuiltinData context))

-- The negative probe must fail for the exact ABI type mismatch, not just for
-- an unrelated validator predicate. Inspect the CEK error for both sides.
assertBytestringDataMismatch :: Int -> CompiledCode BuiltinUnit -> IO ()
assertBytestringDataMismatch parameterIndex code =
  case evalResult (evaluateCompiledCode code) of
    Left err -> do
      let diagnostic = map toLower (show err)
          mentionsBytestring =
            isInfixOf "bytestring" diagnostic || isInfixOf "byte string" diagnostic
          mentionsData = isInfixOf "data" diagnostic
      unless (mentionsBytestring && mentionsData) $
        fail
          ( "Parameter "
              ++ show parameterIndex
              ++ " failed for an unexpected CEK reason: "
              ++ show err
          )
      putStrLn
        ( "CONFIRMED ABI TYPE MISMATCH: hash parameter "
            ++ show parameterIndex
            ++ ": "
            ++ show err
        )
    Right _ ->
      fail
        ( "Parameter "
            ++ show parameterIndex
            ++ " unexpectedly evaluated successfully with Data(B bytes)"
        )

main :: IO ()
main = do
  assertEvaluatesSuccessfully
    (compiledPolicyFor (scriptAddress counterHash) poolValue poolValue)
  putStrLn "PASS: unchanged ADA + complete native-asset basket is accepted"

  assertEvaluatesWithError
    (compiledPolicyFor (scriptAddress counterHash) poolValue (poolValue <> singleton adaSymbol adaToken 1))
  putStrLn "PASS: changed lovelace quantity is rejected"

  assertEvaluatesWithError
    (compiledPolicyFor
      (scriptAddress counterHash)
      poolValue
      (poolAda <> singleton poolAssetPolicy poolAssetName 8))
  putStrLn "PASS: changed native-asset quantity is rejected"

  assertEvaluatesWithError
    (compiledPolicyFor (scriptAddress counterHash) poolValue poolValueWithSecondAsset)
  putStrLn "PASS: added native asset is rejected"

  assertEvaluatesWithError
    (compiledPolicyFor (scriptAddress counterHash) poolValueWithSecondAsset poolValue)
  putStrLn "PASS: removed native asset is rejected"

  -- The compiled CounterValidator accepts a continuation at the same alternate-
  -- staking address; its ownAddress equality is internally consistent.
  let
    lookalikeRef = TxOutRef (TxId (bytes [201..232])) 0
    counterValue = singleton adaSymbol adaToken 2000000
    counterTxInfo =
      TxInfo
        { txInfoInputs =
            [ TxInInfo lookalikeRef
                (outputAt counterLookalikeAddress counterValue (inlineDatum (0 :: Integer)))
            ]
        , txInfoReferenceInputs = []
        , txInfoOutputs =
            [ outputAt counterLookalikeAddress counterValue (inlineDatum (1 :: Integer)) ]
        , txInfoFee = mempty
        , txInfoMint = mempty
        , txInfoDCert = []
        , txInfoWdrl = AssocMap.empty
        , txInfoValidRange = Interval.always
        , txInfoSignatories = []
        , txInfoRedeemers = AssocMap.empty
        , txInfoData = AssocMap.empty
        , txInfoId = TxId (bytes [5..36])
        }
    counterContext = ScriptContext counterTxInfo (Spending lookalikeRef)
    counterDatumCode = unsafeApplyCode CounterValidatorModule.compiledValidator (liftCodeDef (toBuiltinData (0 :: Integer)))
    counterRedeemerCode = unsafeApplyCode counterDatumCode (liftCodeDef (toBuiltinData ()))
    counterContextCode = unsafeApplyCode counterRedeemerCode (liftCodeDef (toBuiltinData counterContext))
  assertEvaluatesSuccessfully counterContextCode
  putStrLn "PASS: compiled CounterValidator accepts alternate-stake lookalike continuation"

  assertEvaluatesSuccessfully
    (compiledPolicyFor counterLookalikeAddress poolValue poolValue)
  putStrLn "PASS: compiled MintPolicy accepts Counter payment hash at an alternate staking credential"

  -- The typed positive control above passes. Now inject a single Lucid-shaped
  -- Data(B bytes) argument at each hash position, leaving every other factory
  -- argument typed and the transaction context unchanged. Each isolated
  -- rejection identifies an ABI-incompatible parameter position.
  mapM_
    (\parameterIndex -> do
      assertBytestringDataMismatch
        parameterIndex
        (compiledPolicyForDataHashAt
          parameterIndex
          (scriptAddress counterHash)
          poolValue
          poolValue)
      putStrLn
        ( "CONFIRMED ABI MISMATCH: hash parameter "
            ++ show parameterIndex
            ++ " rejects a Data-wrapped bytestring"
        )
    )
    [1..5]

  putStrLn "ALL COMPILED MINTPOLICY B1 VALUE-PRESERVATION AND PARAMETER-ABI PROBES PASSED"
