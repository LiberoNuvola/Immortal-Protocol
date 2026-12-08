{-# LANGUAGE NumericUnderscores #-}

module Main where

import qualified Data.ByteString.Char8 as ByteString
import Data.Monoid (mempty)

import PlutusLedgerApi.V1.Address (Address (..))
import PlutusLedgerApi.V1.Credential (Credential (..))
import PlutusLedgerApi.V1.Scripts (Datum (..))
import PlutusLedgerApi.V1.Tx (TxId (..), TxOutRef (..))
import PlutusLedgerApi.V1.Time (POSIXTime (..))
import PlutusLedgerApi.V1.Interval (interval)
import PlutusLedgerApi.V1.Value (Value, adaSymbol, adaToken, singleton)
import PlutusLedgerApi.V2 (ScriptHash (..))
import PlutusLedgerApi.V2.Contexts
  ( ScriptContext (..)
  , ScriptPurpose (Spending)
  , TxInInfo (..)
  , TxInfo (..)
  , txInfoMint
  )
import PlutusLedgerApi.V2.Tx (OutputDatum (..), TxOut (..))
import PlutusTx (toBuiltinData)
import PlutusTx.Builtins (toBuiltin)
import PlutusTx.Prelude (BuiltinByteString)
import qualified PlutusTx.AssocMap as AssocMap

import CounterValidator (mkValidator)

bytes :: String -> BuiltinByteString
bytes = toBuiltin . ByteString.pack

counterAddress :: Address
counterAddress =
  Address (ScriptCredential (ScriptHash (bytes "counter-script"))) Nothing

counterValue :: Value
counterValue = singleton adaSymbol adaToken 2_000_000

counterRef :: TxOutRef
counterRef = TxOutRef (TxId (bytes "counter-input")) 0

counterInput :: TxInInfo
counterInput =
  TxInInfo counterRef
    (TxOut counterAddress counterValue
      (OutputDatum (Datum (toBuiltinData (5 :: Integer))))
      Nothing)

counterOutput :: TxOut
counterOutput =
  TxOut counterAddress counterValue
    (OutputDatum (Datum (toBuiltinData (6 :: Integer))))
    Nothing

counterOnlyTxInfo :: TxInfo
counterOnlyTxInfo =
  TxInfo
    [counterInput]
    []
    [counterOutput]
    mempty
    mempty
    []
    AssocMap.empty
    (interval (POSIXTime 10_000) (POSIXTime 10_000))
    []
    AssocMap.empty
    AssocMap.empty
    (TxId (bytes "counter-only-transaction"))

counterOnlyContext :: ScriptContext
counterOnlyContext =
  ScriptContext counterOnlyTxInfo (Spending counterRef)

main :: IO ()
main = do
  if mkValidator 5 () counterOnlyContext
    then putStrLn "PASS: CounterValidator accepts n->n+1 with empty mint field"
    else error "FAIL: counter-only increment was rejected by the validator predicate"
  if txInfoMint counterOnlyTxInfo == mempty
    then putStrLn "PASS: fixture contains no minted assets"
    else error "FAIL: counter-only fixture unexpectedly mints assets"
  putStrLn "CLASSIFICATION: UNIT_PREDICATE_ACCEPTS_COUNTER_ONLY_INCREMENT; NOT LEDGER EVIDENCE"
