{-# LANGUAGE DataKinds #-}
{-# LANGUAGE NoImplicitPrelude #-}
{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE ViewPatterns #-}
{-# LANGUAGE TemplateHaskell #-}

module IO6LockState
  ( IO6LockDatum (..)
  , IO6LockAction (..)
  , lockDatumValid
  , initialLockDatumValid
  , sameImmutableBindings
  , validSuccessorDatum
  , mkValidator
  , compiledValidator
  ) where

import PlutusLedgerApi.V2
import PlutusLedgerApi.V2.Contexts
import PlutusTx
import PlutusTx.Prelude

-- | Structural IO6 lock carrier only.
--
-- The profile/right/mandate/operation fields are immutable bindings. T01
-- supplies synthetic test placeholders; this datum does not adopt a concrete
-- IO6 profile, create an economic right, or authorize a release.
--
-- The current Lock State TxOutRef is deliberately NOT stored here: an output
-- cannot contain the transaction id that commits to that same output.
data IO6LockDatum = IO6LockDatum
  { io6LockId                  :: BuiltinByteString
  , io6MarkerPolicy            :: BuiltinByteString
  , io6MarkerName              :: BuiltinByteString
  , io6LockGenesisRef          :: TxOutRef
  , io6LockVersion             :: Integer
  , io6ProfileId               :: BuiltinByteString
  , io6CurrentState            :: BuiltinByteString
  , io6NetworkId               :: Integer
  , io6AssetPolicy             :: BuiltinByteString
  , io6AssetName               :: BuiltinByteString
  , io6CustodyRef              :: BuiltinByteString
  , io6RightId                 :: BuiltinByteString
  , io6MandateId               :: BuiltinByteString
  , io6MandateVersion          :: Integer
  , io6MandateHash             :: BuiltinByteString
  , io6OperationId             :: BuiltinByteString
  , io6QuantityPartitionHash   :: BuiltinByteString
  , io6EventSequence           :: Integer
  , io6EvidenceRoot            :: BuiltinByteString
  }

PlutusTx.unstableMakeIsData ''IO6LockDatum

-- | T01's only transition: a permissionless structural successor. No signer,
-- owner key, keeper identity or administrator is configured. The only state
-- change permitted by this T01 action is lockVersion := lockVersion + 1.
-- This is test mechanics, not a production lifecycle action.
data IO6LockAction
  = AdvanceStructuralVersion

PlutusTx.unstableMakeIsData ''IO6LockAction

{-# INLINABLE bytesNonEmpty #-}
bytesNonEmpty :: BuiltinByteString -> Bool
bytesNonEmpty value = lengthOfByteString value > 0

{-# INLINABLE lockDatumValid #-}
lockDatumValid :: IO6LockDatum -> Bool
lockDatumValid datum =
     lengthOfByteString (io6MarkerPolicy datum) == 28
  && lengthOfByteString (io6MarkerName datum) > 0
  && lengthOfByteString (io6MarkerName datum) <= 32
  && io6LockId datum ==
       appendByteString (io6MarkerPolicy datum) (io6MarkerName datum)
  && io6LockVersion datum >= 0
  && bytesNonEmpty (io6ProfileId datum)
  && bytesNonEmpty (io6CurrentState datum)
  && io6NetworkId datum >= 0
  && ( lengthOfByteString (io6AssetPolicy datum) == 0
       || lengthOfByteString (io6AssetPolicy datum) == 28
     )
  && lengthOfByteString (io6AssetName datum) <= 32
  && bytesNonEmpty (io6CustodyRef datum)
  && bytesNonEmpty (io6RightId datum)
  && bytesNonEmpty (io6MandateId datum)
  && io6MandateVersion datum >= 0
  && bytesNonEmpty (io6MandateHash datum)
  && bytesNonEmpty (io6OperationId datum)
  && bytesNonEmpty (io6QuantityPartitionHash datum)
  && io6EventSequence datum >= 0
  && bytesNonEmpty (io6EvidenceRoot datum)

{-# INLINABLE markerPolicyBytes #-}
markerPolicyBytes :: CurrencySymbol -> BuiltinByteString
markerPolicyBytes (CurrencySymbol policy) = policy

{-# INLINABLE markerNameBytes #-}
markerNameBytes :: TokenName -> BuiltinByteString
markerNameBytes (TokenName name) = name

{-# INLINABLE initialLockDatumValid #-}
initialLockDatumValid
  :: CurrencySymbol
  -> TokenName
  -> TxOutRef
  -> IO6LockDatum
  -> Bool
initialLockDatumValid expectedPolicy expectedName seedRef datum =
     lockDatumValid datum
  && io6MarkerPolicy datum == markerPolicyBytes expectedPolicy
  && io6MarkerName datum == markerNameBytes expectedName
  && io6LockId datum ==
       appendByteString
         (markerPolicyBytes expectedPolicy)
         (markerNameBytes expectedName)
  && io6LockGenesisRef datum == seedRef
  && io6LockVersion datum == 0

{-# INLINABLE sameImmutableBindings #-}
sameImmutableBindings :: IO6LockDatum -> IO6LockDatum -> Bool
sameImmutableBindings before after =
     io6LockId after == io6LockId before
  && io6MarkerPolicy after == io6MarkerPolicy before
  && io6MarkerName after == io6MarkerName before
  && io6LockGenesisRef after == io6LockGenesisRef before
  && io6ProfileId after == io6ProfileId before
  && io6CurrentState after == io6CurrentState before
  && io6NetworkId after == io6NetworkId before
  && io6AssetPolicy after == io6AssetPolicy before
  && io6AssetName after == io6AssetName before
  && io6CustodyRef after == io6CustodyRef before
  && io6RightId after == io6RightId before
  && io6MandateId after == io6MandateId before
  && io6MandateVersion after == io6MandateVersion before
  && io6MandateHash after == io6MandateHash before
  && io6OperationId after == io6OperationId before
  && io6QuantityPartitionHash after == io6QuantityPartitionHash before
  && io6EventSequence after == io6EventSequence before
  && io6EvidenceRoot after == io6EvidenceRoot before

{-# INLINABLE validSuccessorDatum #-}
validSuccessorDatum :: IO6LockDatum -> IO6LockDatum -> Bool
validSuccessorDatum before after =
     lockDatumValid before
  && lockDatumValid after
  && sameImmutableBindings before after
  && io6LockVersion after == io6LockVersion before + 1

{-# INLINABLE decodeLockDatum #-}
decodeLockDatum :: TxInfo -> TxOut -> Maybe IO6LockDatum
decodeLockDatum info out =
  case txOutDatum out of
    OutputDatum datum -> fromBuiltinData (getDatum datum)
    OutputDatumHash datumHash ->
      case findDatum datumHash info of
        Just datum -> fromBuiltinData (getDatum datum)
        Nothing -> Nothing
    NoOutputDatum -> Nothing

{-# INLINABLE countMarkerInputs #-}
countMarkerInputs :: CurrencySymbol -> TokenName -> [TxInInfo] -> Integer
countMarkerInputs policy name inputs =
  go inputs
  where
    go [] = 0
    go (input:rest) =
      let amount = valueOf (txOutValue (txInInfoResolved input)) policy name
      in (if amount > 0 then 1 else 0) + go rest

{-# INLINABLE totalMarkerInputs #-}
totalMarkerInputs :: CurrencySymbol -> TokenName -> [TxInInfo] -> Integer
totalMarkerInputs policy name inputs =
  go inputs
  where
    go [] = 0
    go (input:rest) =
      valueOf (txOutValue (txInInfoResolved input)) policy name
        + go rest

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

{-# INLINABLE findSingleMarkedOutput #-}
findSingleMarkedOutput
  :: Address
  -> CurrencySymbol
  -> TokenName
  -> TxInfo
  -> Maybe (TxOut, IO6LockDatum)
findSingleMarkedOutput expectedAddress policy name info =
  go (txInfoOutputs info) Nothing
  where
    go [] found = found
    go (out:rest) found =
      let amount = valueOf (txOutValue out) policy name
      in if amount <= 0
           then go rest found
           else
             case found of
               Just _ -> Nothing
               Nothing ->
                 if amount /= 1 || txOutAddress out /= expectedAddress
                   then Nothing
                   else
                     case decodeLockDatum info out of
                       Just datum -> go rest (Just (out, datum))
                       Nothing -> Nothing

{-# INLINABLE mkValidator #-}
mkValidator
  :: IO6LockDatum
  -> IO6LockAction
  -> ScriptContext
  -> Bool
mkValidator before action context =
  case findOwnInput context of
    Nothing -> False
    Just ownInput ->
      let
        inputOut = txInInfoResolved ownInput
        info = scriptContextTxInfo context
        policy = CurrencySymbol (io6MarkerPolicy before)
        name = TokenName (io6MarkerName before)
      in
        case action of
          AdvanceStructuralVersion ->
               lockDatumValid before
            && valueOf (txOutValue inputOut) policy name == 1
            && countMarkerInputs policy name (txInfoInputs info) == 1
            && totalMarkerInputs policy name (txInfoInputs info) == 1
            && countMarkerOutputs policy name (txInfoOutputs info) == 1
            && totalMarkerOutputs policy name (txInfoOutputs info) == 1
            && valueOf (txInfoMint info) policy name == 0
            && case findSingleMarkedOutput
                      (txOutAddress inputOut)
                      policy
                      name
                      info of
                 Nothing -> False
                 Just (outputOut, after) ->
                      validSuccessorDatum before after
                   && txOutValue outputOut == txOutValue inputOut

{-# INLINABLE wrap #-}
wrap
  :: BuiltinData
  -> BuiltinData
  -> BuiltinData
  -> BuiltinUnit
wrap datum action context =
  check
    (mkValidator
      (unsafeFromBuiltinData datum)
      (unsafeFromBuiltinData action)
      (unsafeFromBuiltinData context))

compiledValidator
  :: CompiledCode
       (BuiltinData -> BuiltinData -> BuiltinData -> BuiltinUnit)
compiledValidator = $$(compile [|| wrap ||])
