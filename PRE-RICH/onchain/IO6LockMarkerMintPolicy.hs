{-# LANGUAGE DataKinds #-}
{-# LANGUAGE NoImplicitPrelude #-}
{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE TemplateHaskell #-}

module IO6LockMarkerMintPolicy
  ( mkPolicy
  , compiledPolicyFactory
  ) where

import PlutusLedgerApi.V2
import PlutusLedgerApi.V2.Contexts
import PlutusTx
import PlutusTx.Prelude
import qualified PlutusTx.AssocMap as AssocMap

import IO6LockState
  ( IO6LockDatum
  , initialLockDatumValid
  )

{-# INLINABLE ownMintEntries #-}
ownMintEntries :: CurrencySymbol -> Value -> [(TokenName, Integer)]
ownMintEntries policy value =
  case AssocMap.lookup policy (getValue value) of
    Nothing -> []
    Just tokens -> AssocMap.toList tokens

{-# INLINABLE mintedExactlyOne #-}
mintedExactlyOne
  :: CurrencySymbol
  -> TokenName
  -> Value
  -> Bool
mintedExactlyOne ownPolicy expectedName minted =
  case ownMintEntries ownPolicy minted of
    [(name, amount)] -> name == expectedName && amount == 1
    _ -> False

{-# INLINABLE oneShotInputConsumed #-}
oneShotInputConsumed :: TxOutRef -> TxInfo -> Bool
oneShotInputConsumed seedRef info =
  go (txInfoInputs info)
  where
    go [] = False
    go (input:rest) =
      txInInfoOutRef input == seedRef || go rest

{-# INLINABLE decodeInitialDatum #-}
decodeInitialDatum :: TxInfo -> TxOut -> Maybe IO6LockDatum
decodeInitialDatum info out =
  case txOutDatum out of
    OutputDatum datum -> fromBuiltinData (getDatum datum)
    OutputDatumHash datumHash ->
      case findDatum datumHash info of
        Just datum -> fromBuiltinData (getDatum datum)
        Nothing -> Nothing
    NoOutputDatum -> Nothing

{-# INLINABLE countMarkerOutputs #-}
countMarkerOutputs :: CurrencySymbol -> TokenName -> [TxOut] -> Integer
countMarkerOutputs policy name outputs =
  go outputs
  where
    go [] = 0
    go (out:rest) =
      let amount = valueOf (txOutValue out) policy name
      in (if amount > 0 then 1 else 0) + go rest

{-# INLINABLE totalMarkerOutputs #-}
totalMarkerOutputs :: CurrencySymbol -> TokenName -> [TxOut] -> Integer
totalMarkerOutputs policy name outputs =
  go outputs
  where
    go [] = 0
    go (out:rest) =
      valueOf (txOutValue out) policy name + go rest

{-# INLINABLE canonicalInitialOutput #-}
canonicalInitialOutput
  :: TxOutRef
  -> TokenName
  -> CurrencySymbol
  -> ScriptHash
  -> TxInfo
  -> Bool
canonicalInitialOutput seedRef markerName markerPolicy lockValidatorHash info =
  let
    go [] found = found
    go (out:rest) found =
      let amount = valueOf (txOutValue out) markerPolicy markerName
      in if amount <= 0
           then go rest found
           else
             case found of
               True -> False
               False ->
                 if amount /= 1
                   then False
                   else
                     case txOutAddress out of
                       Address (ScriptCredential actualHash) Nothing
                         | actualHash == lockValidatorHash ->
                             case decodeInitialDatum info out of
                               Just datum ->
                                 initialLockDatumValid
                                   markerPolicy
                                   markerName
                                   seedRef
                                   datum
                               Nothing -> False
                       _ -> False
  in
       totalMarkerOutputs markerPolicy markerName (txInfoOutputs info) == 1
    && countMarkerOutputs markerPolicy markerName (txInfoOutputs info) == 1
    && go (txInfoOutputs info) False

-- | One-shot marker policy with an atomic initialization binding.
--
-- The consumed seed authorizes only this transaction: mint exactly one marker
-- and place it in exactly one canonical v0 IO6 Lock State output at the
-- configured validator hash. It creates no continuing signer or admin key.
{-# INLINABLE mkPolicy #-}
mkPolicy
  :: TxOutRef
  -> TokenName
  -> ScriptHash
  -> ()
  -> ScriptContext
  -> Bool
mkPolicy seedRef markerName lockValidatorHash _ context =
  let
    info = scriptContextTxInfo context
    ownPolicy = ownCurrencySymbol context
  in
       oneShotInputConsumed seedRef info
    && mintedExactlyOne ownPolicy markerName (txInfoMint info)
    && canonicalInitialOutput
         seedRef
         markerName
         ownPolicy
         lockValidatorHash
         info

{-# INLINABLE wrap #-}
wrap
  :: TxOutRef
  -> TokenName
  -> ScriptHash
  -> BuiltinData
  -> BuiltinData
  -> BuiltinUnit
wrap seedRef markerName lockValidatorHash _ context =
  check
    (mkPolicy
      seedRef
      markerName
      lockValidatorHash
      ()
      (unsafeFromBuiltinData context))

compiledPolicyFactory
  :: CompiledCode
       ( TxOutRef
         -> TokenName
         -> ScriptHash
         -> BuiltinData
         -> BuiltinData
         -> BuiltinUnit
       )
compiledPolicyFactory = $$(compile [|| wrap ||])
