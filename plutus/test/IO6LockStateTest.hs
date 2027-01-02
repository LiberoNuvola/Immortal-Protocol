{-# LANGUAGE NoImplicitPrelude #-}
{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE NumericUnderscores #-}

-- Direct CEK tests for the isolated IO6 T01 Plutus V2 modules.
-- These are synthetic ScriptContext tests, not native-ledger/Yaci evidence.
module Main where

import Prelude

import qualified Data.ByteString as BS
import qualified PlutusTx
import qualified PlutusTx.Builtins as Builtins
import qualified PlutusTx.Lift as Lift
import PlutusCore.Version (plcVersion110)
import PlutusTx.Test (EvalResult (..), evaluateCompiledCode)
import PlutusLedgerApi.V1.Address (Address (..))
import PlutusLedgerApi.V1.Credential (Credential (..))
import PlutusLedgerApi.V1.Crypto (PubKeyHash (..))
import PlutusLedgerApi.V1.Interval (interval)
import PlutusLedgerApi.V1.Scripts (Datum (..))
import PlutusLedgerApi.V1.Time (POSIXTime (..))
import PlutusLedgerApi.V1.Tx (TxId (..), TxOutRef (..))
import PlutusLedgerApi.V1.Value
  ( CurrencySymbol (..)
  , TokenName (..)
  , Value
  , adaSymbol
  , adaToken
  , singleton
  )
import PlutusLedgerApi.V2 (ScriptHash (..))
import PlutusLedgerApi.V2.Contexts
  ( ScriptContext (..)
  , ScriptPurpose (..)
  , TxInInfo (..)
  , TxInfo (..)
  )
import PlutusLedgerApi.V2.Tx (OutputDatum (..), TxOut (..))
import qualified PlutusTx.AssocMap as AssocMap

import IO6LockState
  ( IO6LockAction (..)
  , IO6LockDatum (..)
  , initialLockDatumValid
  , lockDatumValid
  , sameImmutableBindings
  , validSuccessorDatum
  )
import qualified IO6LockState
import qualified IO6LockMarkerMintPolicy

rawBytes :: [Integer] -> Builtins.BuiltinByteString
rawBytes values = Builtins.toBuiltin (BS.pack (map fromInteger values))

markerPolicyBytes :: Builtins.BuiltinByteString
markerPolicyBytes = rawBytes (replicate28 8)
  where
    replicate28 value = go 28
      where
        go 0 = []
        go n = value : go (n - 1)

markerNameBytes :: Builtins.BuiltinByteString
markerNameBytes = rawBytes [73, 79, 54, 45, 65]

otherMarkerNameBytes :: Builtins.BuiltinByteString
otherMarkerNameBytes = rawBytes [73, 79, 54, 45, 66]

markerPolicy :: CurrencySymbol
markerPolicy = CurrencySymbol markerPolicyBytes

markerName :: TokenName
markerName = TokenName markerNameBytes

otherMarkerName :: TokenName
otherMarkerName = TokenName otherMarkerNameBytes

lockScriptHash :: ScriptHash
lockScriptHash = ScriptHash (rawBytes (replicate28 9))
  where
    replicate28 value = go 28
      where
        go 0 = []
        go n = value : go (n - 1)

walletPkh :: PubKeyHash
walletPkh = PubKeyHash (rawBytes (replicate28 10))
  where
    replicate28 value = go 28
      where
        go 0 = []
        go n = value : go (n - 1)

seedRef :: TxOutRef
seedRef = TxOutRef (TxId (rawBytes [1, 2, 3])) 0

alternateSeedRef :: TxOutRef
alternateSeedRef = TxOutRef (TxId (rawBytes [4, 5, 6])) 1

lockARef :: TxOutRef
lockARef = TxOutRef (TxId (rawBytes [11, 12, 13])) 0

lockBRef :: TxOutRef
lockBRef = TxOutRef (TxId (rawBytes [21, 22, 23])) 1

lockValue :: CurrencySymbol -> TokenName -> Value
lockValue policy name =
  singleton policy name 1
    <> singleton adaSymbol adaToken 3_000_000

datumFor
  :: CurrencySymbol
  -> TokenName
  -> TxOutRef
  -> Integer
  -> IO6LockDatum
datumFor policy name genesisRef version =
  IO6LockDatum
    { io6LockId = Builtins.appendByteString
        (policyBytesFor policy)
        (markerNameBytesFor name)
    , io6MarkerPolicy = policyBytesFor policy
    , io6MarkerName = markerNameBytesFor name
    , io6LockGenesisRef = genesisRef
    , io6LockVersion = version
    , io6ProfileId = rawBytes [80, 82, 79, 70, 73, 76, 69]
    , io6CurrentState = rawBytes [84, 48, 49, 95, 84, 69, 83, 84]
    , io6NetworkId = 0
    , io6AssetPolicy = rawBytes (replicate28 12)
    , io6AssetName = rawBytes [84, 69, 83, 84]
    , io6CustodyRef = rawBytes [67, 85, 83, 84, 79, 68, 89]
    , io6RightId = rawBytes [82, 73, 71, 72, 84]
    , io6MandateId = rawBytes [77, 65, 78, 68, 65, 84, 69]
    , io6MandateVersion = 1
    , io6MandateHash = rawBytes (replicate28 13)
    , io6OperationId = rawBytes [79, 80, 69, 82, 65, 84, 73, 79, 78]
    , io6QuantityPartitionHash = rawBytes (replicate28 14)
    , io6EventSequence = 0
    , io6EvidenceRoot = rawBytes (replicate28 15)
    }
  where
    markerNameBytesFor (TokenName value) = value
    policyBytesFor (CurrencySymbol value) = value
    replicate28 value = go 28
      where
        go 0 = []
        go n = value : go (n - 1)

datumA0 :: IO6LockDatum
datumA0 = datumFor markerPolicy markerName seedRef 0

datumA1 :: IO6LockDatum
datumA1 = datumA0 { io6LockVersion = 1 }

datumA2 :: IO6LockDatum
datumA2 = datumA0 { io6LockVersion = 2 }

datumB0 :: IO6LockDatum
datumB0 = datumFor markerPolicy otherMarkerName lockBRef 0

scriptOut :: ScriptHash -> Value -> PlutusTx.BuiltinData -> TxOut
scriptOut scriptHash value datum =
  TxOut
    (Address (ScriptCredential scriptHash) Nothing)
    value
    (OutputDatum (Datum datum))
    Nothing

walletOut :: Value -> TxOut
walletOut value =
  TxOut
    (Address (PubKeyCredential walletPkh) Nothing)
    value
    NoOutputDatum
    Nothing

mkTxInfo
  :: [TxInInfo]
  -> [TxInInfo]
  -> [TxOut]
  -> Value
  -> TxInfo
mkTxInfo inputs references outputs minted =
  TxInfo
    inputs
    references
    outputs
    mempty
    minted
    []
    AssocMap.empty
    (interval (POSIXTime 1_000) (POSIXTime 2_000))
    []
    AssocMap.empty
    AssocMap.empty
    (TxId (rawBytes [91, 92, 93]))

makeTransitionContext
  :: IO6LockDatum
  -> [TxInInfo]
  -> [TxOut]
  -> ScriptContext
makeTransitionContext before references outputs =
  let
    input =
      TxInInfo
        lockARef
        (scriptOut lockScriptHash (lockValue markerPolicy markerName)
          (PlutusTx.toBuiltinData before))
    info =
      mkTxInfo
        [input]
        references
        outputs
        mempty
  in ScriptContext info (Spending lockARef)

applyLockValidator datum action context =
  let
    configured0 =
      PlutusTx.unsafeApplyCode IO6LockState.compiledValidator
        (Lift.liftCode plcVersion110 (PlutusTx.toBuiltinData datum))
    configured1 =
      PlutusTx.unsafeApplyCode configured0
        (Lift.liftCode plcVersion110 (PlutusTx.toBuiltinData action))
  in
    PlutusTx.unsafeApplyCode configured1
      (Lift.liftCode plcVersion110 (PlutusTx.toBuiltinData context))

lockValidatorAcceptsWithOutputs
  :: IO6LockDatum
  -> [TxInInfo]
  -> [TxOut]
  -> Bool
lockValidatorAcceptsWithOutputs before references outputs =
  case evalResult
         (evaluateCompiledCode
           (applyLockValidator
             before
             AdvanceStructuralVersion
             (makeTransitionContext before references outputs))) of
    Right _ -> True
    Left _ -> False

lockValidatorAccepts
  :: IO6LockDatum
  -> IO6LockDatum
  -> [TxInInfo]
  -> Bool
lockValidatorAccepts before after references =
  lockValidatorAcceptsWithOutputs
    before
    references
    [scriptOut lockScriptHash (lockValue markerPolicy markerName)
      (PlutusTx.toBuiltinData after)]

applyMarkerPolicy configuredSeed configuredName configuredLockHash context =
  let
    configured0 =
      PlutusTx.unsafeApplyCode IO6LockMarkerMintPolicy.compiledPolicyFactory
        (Lift.liftCode plcVersion110 configuredSeed)
    configured1 =
      PlutusTx.unsafeApplyCode configured0
        (Lift.liftCode plcVersion110 configuredName)
    configured2 =
      PlutusTx.unsafeApplyCode configured1
        (Lift.liftCode plcVersion110 configuredLockHash)
    configured3 =
      PlutusTx.unsafeApplyCode configured2
        (Lift.liftCode plcVersion110
          (PlutusTx.toBuiltinData ()))
  in
    PlutusTx.unsafeApplyCode configured3
      (Lift.liftCode plcVersion110 (PlutusTx.toBuiltinData context))

markerPolicyAcceptsWithInput
  :: TxOutRef
  -> TxOutRef
  -> TokenName
  -> ScriptHash
  -> [TxOut]
  -> Value
  -> Bool
markerPolicyAcceptsWithInput consumedSeed configuredSeed configuredName configuredLockHash outputs minted =
  let
    seedInput =
      TxInInfo consumedSeed
        (walletOut (singleton adaSymbol adaToken 10_000_000))
    info = mkTxInfo [seedInput] [] outputs minted
    context = ScriptContext info (Minting markerPolicy)
    evaluated =
      evaluateCompiledCode
        (applyMarkerPolicy
          configuredSeed configuredName configuredLockHash context)
  in
    case evalResult evaluated of
      Right _ -> True
      Left _ -> False

markerPolicyAccepts
  :: TxOutRef
  -> TokenName
  -> ScriptHash
  -> [TxOut]
  -> Value
  -> Bool
markerPolicyAccepts configuredSeed configuredName configuredLockHash outputs minted =
  markerPolicyAcceptsWithInput
    configuredSeed configuredSeed configuredName configuredLockHash outputs minted

assert :: Bool -> String -> IO ()
assert condition label =
  if condition
    then putStrLn ("PASS: " ++ label)
    else error ("FAIL: " ++ label)

main :: IO ()
main = do
  let
    nextA = scriptOut lockScriptHash (lockValue markerPolicy markerName)
      (PlutusTx.toBuiltinData datumA1)
    referenceB =
      TxInInfo
        lockBRef
        (scriptOut lockScriptHash (lockValue markerPolicy otherMarkerName)
          (PlutusTx.toBuiltinData datumB0))
    markerOutput = singleton markerPolicy markerName 1

  assert
    (lockDatumValid datumA0 && initialLockDatumValid markerPolicy markerName seedRef datumA0)
    "canonical synthetic v0 datum has valid lock/marker/seed bindings"

  assert
    (validSuccessorDatum datumA0 datumA1)
    "successor increments the lock version by exactly one and preserves immutable fields"

  assert
    (not (validSuccessorDatum datumA0 datumA2))
    "skipped version is rejected"

  assert
    (not (validSuccessorDatum datumA0
      (datumA1 { io6RightId = rawBytes [88, 82, 73, 71, 72, 84] })))
    "mutation of protected-right binding is rejected"

  assert
    (not (validSuccessorDatum datumA0
      (datumA1 { io6MandateHash = rawBytes [99] })))
    "mutation of mandate hash is rejected"

  assert
    (not (validSuccessorDatum datumA0
      (datumA1 { io6CurrentState = rawBytes [88] })))
    "mutation of the T01 fixture state binding is rejected"

  assert
    (not (validSuccessorDatum datumA0
      (datumA1 { io6NetworkId = 1 })))
    "mutation of the network binding is rejected"

  assert
    (not (validSuccessorDatum datumA0
      (datumA1 { io6LockGenesisRef = alternateSeedRef })))
    "mutation of genesis seed binding is rejected"

  assert
    (lockValidatorAccepts datumA0 datumA1 [referenceB])
    "compiled validator accepts one per-lock successor while a different lock is present as a reference at the same script hash"

  assert
    (not (lockValidatorAccepts datumA0 datumA0 []))
    "unchanged version is rejected"

  assert
    (not (lockValidatorAccepts datumA0 datumA2 []))
    "skipped version is rejected by compiled validator"

  assert
    (not (lockValidatorAccepts datumA0
      (datumA1 { io6CustodyRef = rawBytes [67, 72, 65, 78, 71, 69, 68] })
      []))
    "custody binding mutation is rejected by compiled validator"

  assert
    (not (lockValidatorAcceptsWithOutputs datumA0 []
      [walletOut (lockValue markerPolicy markerName)]))
    "marker sent to a wallet is rejected as a continuation"

  assert
    (not (lockValidatorAcceptsWithOutputs datumA0 []
      [scriptOut lockScriptHash
        (singleton adaSymbol adaToken 3_000_000)
        (PlutusTx.toBuiltinData datumA1)]))
    "marker loss is rejected"

  assert
    (not (lockValidatorAcceptsWithOutputs datumA0 [] [nextA, nextA]))
    "duplicate canonical successor outputs for the same marker are rejected"

  assert
    (lockValidatorAccepts datumA0 datumA1 [])
    "valid successor output remains the sole marked output for this lock"

  assert
    (not (lockValidatorAccepts datumA0
      (datumA1 { io6EvidenceRoot = rawBytes [] }) []))
    "invalid/empty evidence binding fails closed"

  -- Marker policy: mint exactly one marker from the exact seed and create
  -- exactly one v0 output at the configured Lock State script in the same tx.
  assert
    (markerPolicyAccepts seedRef markerName lockScriptHash
      [scriptOut lockScriptHash
        (lockValue markerPolicy markerName)
        (PlutusTx.toBuiltinData datumA0)]
      markerOutput)
    "compiled one-shot mint policy binds marker mint to the canonical initial v0 Lock State output"

  assert
    (not (markerPolicyAccepts seedRef markerName lockScriptHash
      [walletOut (lockValue markerPolicy markerName)]
      markerOutput))
    "minting the marker directly to a wallet is rejected"

  assert
    (not (markerPolicyAccepts seedRef markerName lockScriptHash
      [scriptOut lockScriptHash (singleton adaSymbol adaToken 3_000_000)
        (PlutusTx.toBuiltinData datumA0)]
      markerOutput))
    "minting without a marker-bearing Lock State output is rejected"

  assert
    (not (markerPolicyAccepts seedRef markerName lockScriptHash
      [scriptOut lockScriptHash
        (lockValue markerPolicy markerName)
        (PlutusTx.toBuiltinData (datumA0 { io6LockGenesisRef = alternateSeedRef }))]
      markerOutput))
    "wrong initial genesis seed binding is rejected"

  assert
    (not (markerPolicyAcceptsWithInput seedRef alternateSeedRef markerName lockScriptHash
      [scriptOut lockScriptHash
        (lockValue markerPolicy markerName)
        (PlutusTx.toBuiltinData datumA0)]
      markerOutput))
    "unconsumed configured seed is rejected"

  assert
    (not (markerPolicyAccepts seedRef markerName lockScriptHash
      [scriptOut lockScriptHash
        (lockValue markerPolicy markerName)
        (PlutusTx.toBuiltinData datumA0)]
      (singleton markerPolicy markerName 2)))
    "wrong marker mint quantity is rejected"

  assert
    (not (markerPolicyAccepts seedRef markerName lockScriptHash
      [scriptOut lockScriptHash
        (lockValue markerPolicy markerName)
        (PlutusTx.toBuiltinData datumA0)]
      (singleton markerPolicy otherMarkerName 1)))
    "wrong marker token name is rejected"

  assert
    (not (markerPolicyAccepts seedRef markerName lockScriptHash
      [ scriptOut lockScriptHash
          (lockValue markerPolicy markerName)
          (PlutusTx.toBuiltinData datumA0)
      , scriptOut lockScriptHash
          (lockValue markerPolicy markerName)
          (PlutusTx.toBuiltinData datumA0)
      ]
      (singleton markerPolicy markerName 1)))
    "two initial outputs for the same marker are rejected"

  putStrLn "ALL IO6 T01 CEK TESTS PASSED — SYNTHETIC CONTEXT ONLY"
