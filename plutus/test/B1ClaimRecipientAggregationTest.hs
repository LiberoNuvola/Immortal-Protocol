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
import PlutusTx.Prelude (BuiltinByteString, BuiltinUnit, check, unsafeFromBuiltinData)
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
import PlutusLedgerApi.V2.Contexts (TxInInfo (..), TxInfo (..))
import PlutusLedgerApi.V1.Scripts (Datum (..))
import PlutusLedgerApi.V2.Tx (OutputDatum (..), TxOut (..))
import qualified PlutusTx.AssocMap as AssocMap

import qualified B1PrizePool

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

  putStrLn "D9 RESULT: GLOBAL OWNER-INPUT NETTING HAS A VALUE-BALANCED FALSE NEGATIVE; SOURCE ATTRIBUTION RULE REMAINS OPEN"
