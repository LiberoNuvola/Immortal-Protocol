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

scriptAddress :: Address
scriptAddress = Address (ScriptCredential poolHash) Nothing

pubkeyOut :: Address -> Value -> TxOut
pubkeyOut address value =
  TxOut address value NoOutputDatum Nothing

scriptOut :: Value -> TxOut
scriptOut value =
  TxOut scriptAddress value NoOutputDatum Nothing

-- The owner spends 100 units from a base/staking address. The Pool supplies
-- 50 additional units. The protocol pays 50 to the exact enterprise address,
-- while the owner's original 100 units return unchanged to the original
-- staking address. Total Value is conserved: 150 settlement units in/out.
-- This is a Value-balanced source-attribution fragment, not a complete
-- Cardano Claim validation fixture. Global owner-input netting subtracts
-- the owner's 100 from the 50-unit enterprise payout and returns 0.
balancedClaimantChangeInfo :: TxInfo
balancedClaimantChangeInfo =
  let
    ownerInputValue =
      singleton
        (CurrencySymbol settlementPolicy)
        (TokenName settlementName)
        100
        <> singleton adaSymbol adaToken 5_000_000

    poolInputValue =
      singleton (CurrencySymbol poolPolicy) (TokenName poolName) 1
        <> singleton
          (CurrencySymbol settlementPolicy)
          (TokenName settlementName)
          50
        <> singleton adaSymbol adaToken 5_000_000

    enterprisePayout =
      pubkeyOut enterpriseAddress
        (singleton
          (CurrencySymbol settlementPolicy)
          (TokenName settlementName)
          50
          <> singleton adaSymbol adaToken 5_000_000)

    returnedOwnerChange =
      pubkeyOut ownerStakingAddress ownerInputValue

    poolInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [1])) 0)
        (scriptOut poolInputValue)

    ownerInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [2])) 0)
        (pubkeyOut ownerStakingAddress ownerInputValue)

  in
    TxInfo
      [poolInput, ownerInput]
      []
      [enterprisePayout, returnedOwnerChange]
      mempty
      mempty
      []
      AssocMap.empty
      (interval (POSIXTime 1_000) (POSIXTime 2_000))
      [ownerPkh]
      AssocMap.empty
      AssocMap.empty
      (TxId (rawBytes [3]))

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
    expectedPayout =
      valueOf
        (txOutValue (head (txInfoOutputs info)))
        (CurrencySymbol settlementPolicy)
        (TokenName settlementName)
    enterpriseOut =
      case txInfoOutputs info of
        [o, _] -> txOutAddress o == enterpriseAddress
          && valueOf (txOutValue o)
               (CurrencySymbol settlementPolicy)
               (TokenName settlementName) == 50
        _ -> False
    ownerChangePreserved =
      case txInfoOutputs info of
        [_, o] -> txOutAddress o == ownerStakingAddress
          && txOutValue o
               == txOutValue
                    (txInInfoResolved (last (txInfoInputs info)))
        _ -> False

  assert (totalInputs == totalOutputs)
    "claimant input/change context conserves the complete Cardano Value"
  assert enterpriseOut
    "the exact enterprise recipient receives the full 50-unit protocol payout"
  assert ownerChangePreserved
    "the claimant's 100-unit input is returned unchanged to its distinct staking address"
  assert (expectedPayout == 50)
    "the exact enterprise output contains 50 units, independent of claimant inputs"

  assert (evalAccepts (applyClaimantNetValueCheck 0))
    "candidate global-input netting computes zero enterprise net receipt"
  assert (not (evalAccepts (applyClaimantNetValueCheck 50)))
    "candidate global-input netting has a false-negative risk for protocol-funded payout plus separately returned claimant change"

  putStrLn "D9 RESULT: GLOBAL OWNER-INPUT NETTING HAS A VALID-CONTEXT FALSE NEGATIVE"
