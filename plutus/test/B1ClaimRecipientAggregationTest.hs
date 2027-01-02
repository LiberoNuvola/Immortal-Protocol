{-# LANGUAGE NumericUnderscores #-}
{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE TemplateHaskell #-}

{-# OPTIONS_GHC -fplugin-opt Plinth.Plugin:target-version=1.0.0 #-}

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
import qualified PlutusLedgerApi.V1.Value as LedgerValue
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

import OracleTypes (OracleStateId (..), OracleQuote (..), OracleDatum (..))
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

poolHashBytes :: Builtins.BuiltinByteString
poolHashBytes = rawBytes (replicate 28 0x33)

unrelatedPolicy :: Builtins.BuiltinByteString
unrelatedPolicy = rawBytes (replicate 28 0x38)

unrelatedName :: Builtins.BuiltinByteString
unrelatedName = rawBytes [0x55, 0x4e, 0x52, 0x45, 0x4c]

oraclePolicy :: Builtins.BuiltinByteString
oraclePolicy = rawBytes (replicate 28 0x39)

oracleName :: Builtins.BuiltinByteString
oracleName = rawBytes [0x4f, 0x52, 0x41, 0x43, 0x4c, 0x45]

oraclePublisher :: PubKeyHash
oraclePublisher = PubKeyHash (rawBytes (replicate 28 0x3a))

otherOraclePublisher :: PubKeyHash
otherOraclePublisher = PubKeyHash (rawBytes (replicate 28 0x3b))

settlementQuote :: OracleQuote
settlementQuote =
  OracleQuote settlementPolicy settlementName 1_000_000 1_500 oraclePublisher

oracleOutput :: TxOut
oracleOutput =
  TxOut
    (Address (PubKeyCredential oraclePublisher) Nothing)
    (singleton (CurrencySymbol oraclePolicy) (TokenName oracleName) 1)
    (OutputDatum
      (Datum
        (PlutusTx.toBuiltinData (OracleQuoteSet [settlementQuote]))))
    Nothing

oracleReference :: TxInInfo
oracleReference =
  TxInInfo (TxOutRef (TxId (rawBytes [5])) 0) oracleOutput

oracleReferenceWithDatum :: OracleDatum -> TxInInfo
oracleReferenceWithDatum datum =
  TxInInfo
    (TxOutRef (TxId (rawBytes [5])) 0)
    (oracleOutput
      { txOutDatum =
          OutputDatum (Datum (PlutusTx.toBuiltinData datum))
      })

oracleReferenceWithoutState :: TxInInfo
oracleReferenceWithoutState =
  TxInInfo
    (TxOutRef (TxId (rawBytes [6])) 0)
    (oracleOutput
      { txOutValue = mempty
      })

withOracleDatum :: TxInfo -> OracleDatum -> TxInfo
withOracleDatum info datum =
  info { txInfoReferenceInputs = [oracleReferenceWithDatum datum] }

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


-- Positive source-exclusive control: the claimant has a different asset B,
-- while only the unique Pool input contains settlement asset A. The Pool alone
-- can therefore fund the exact enterprise payout of 50 A.
balancedUnrelatedClaimantInfo :: TxInfo
balancedUnrelatedClaimantInfo =
  let
    ownerInputValue =
      singleton
        (CurrencySymbol unrelatedPolicy)
        (TokenName unrelatedName)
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

    prizeValue = singleton adaSymbol adaToken 2_000_000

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
        (TxOutRef (TxId (rawBytes [11])) 0)
        (scriptOut poolHash poolInputValue)
    prizeInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [12])) 0)
        (scriptOut prizeHash prizeValue)
    ownerInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [13])) 0)
        (pubkeyOut ownerStakingAddress ownerInputValue)

    poolOutput = scriptOut poolHash poolOutputValue
    prizeOutput = scriptOut prizeHash prizeValue
  in
    TxInfo
      [poolInput, prizeInput, ownerInput]
      [oracleReference]
      [poolOutput, prizeOutput, enterprisePayout, returnedOwnerChange]
      mempty
      mempty
      []
      AssocMap.empty
      (interval (POSIXTime 1_000) (POSIXTime 2_000))
      [ownerPkh]
      AssocMap.empty
      AssocMap.empty
      (TxId (rawBytes [14]))

balancedUnrelatedClaimantInfoSplit :: TxInfo
balancedUnrelatedClaimantInfoSplit =
  case txInfoOutputs balancedUnrelatedClaimantInfo of
    [poolOutput, prizeOutput, _, ownerChange] ->
      let
        partA =
          pubkeyOut enterpriseAddress
            (singleton (CurrencySymbol settlementPolicy) (TokenName settlementName) 20
              <> singleton adaSymbol adaToken 1_250_000)
        partB =
          pubkeyOut enterpriseAddress
            (singleton (CurrencySymbol settlementPolicy) (TokenName settlementName) 30
              <> singleton adaSymbol adaToken 1_250_000)
      in
        balancedUnrelatedClaimantInfo
          { txInfoOutputs = [poolOutput, prizeOutput, partA, partB, ownerChange] }
    _ -> balancedUnrelatedClaimantInfo

balancedAlternateStakePayoutInfo :: TxInfo
balancedAlternateStakePayoutInfo =
  case txInfoOutputs balancedUnrelatedClaimantInfo of
    [poolOutput, prizeOutput, payoutOutput, ownerChange] ->
      balancedUnrelatedClaimantInfo
        { txInfoOutputs =
            [ poolOutput
            , prizeOutput
            , payoutOutput { txOutAddress = ownerStakingAddress }
            , ownerChange
            ]
        }
    _ -> balancedUnrelatedClaimantInfo

balancedAdaOnlyPayoutInfo :: TxInfo
balancedAdaOnlyPayoutInfo =
  case txInfoOutputs balancedUnrelatedClaimantInfo of
    [poolOutput, prizeOutput, payoutOutput, ownerChange] ->
      balancedUnrelatedClaimantInfo
        { txInfoOutputs =
            [ poolOutput
            , prizeOutput
            , payoutOutput
                { txOutValue = singleton adaSymbol adaToken 2_500_000 }
            , ownerChange
            ]
        }
    _ -> balancedUnrelatedClaimantInfo

balancedMultiplePoolInputsInfo :: TxInfo
balancedMultiplePoolInputsInfo =
  let
    duplicatePoolInput =
      TxInInfo
        (TxOutRef (TxId (rawBytes [14])) 0)
        (scriptOut poolHash mempty)
  in
    balancedUnrelatedClaimantInfo
      { txInfoInputs =
          duplicatePoolInput : txInfoInputs balancedUnrelatedClaimantInfo
      }

balancedUnrelatedClaimantInfoMintPositive :: TxInfo
balancedUnrelatedClaimantInfoMintPositive =
  let
    info = balancedUnrelatedClaimantInfo
    outputs = txInfoOutputs info
    mintOne =
      singleton
        (CurrencySymbol settlementPolicy)
        (TokenName settlementName)
        1
  in
    case outputs of
      [poolOutput, prizeOutput, enterprisePayout, ownerChange] ->
        info
          { txInfoMint = mintOne
          , txInfoOutputs =
              [ poolOutput
              , prizeOutput
              , enterprisePayout
              , ownerChange
                  { txOutValue =
                      txOutValue ownerChange <> mintOne
                  }
              ]
          }
      _ -> info

balancedUnrelatedClaimantInfoMintNegative :: TxInfo
balancedUnrelatedClaimantInfoMintNegative =
  let
    info = balancedUnrelatedClaimantInfo
    outputs = txInfoOutputs info
    burnOne =
      singleton
        (CurrencySymbol settlementPolicy)
        (TokenName settlementName)
        (-1)
  in
    case outputs of
      [poolOutput, prizeOutput, _, ownerChange] ->
        info
          { txInfoMint = burnOne
          , txInfoOutputs =
              [ poolOutput
              , prizeOutput
              , pubkeyOut enterpriseAddress
                  (singleton
                    (CurrencySymbol settlementPolicy)
                    (TokenName settlementName)
                    49
                    <> singleton adaSymbol adaToken 2_500_000)
              , ownerChange
              ]
          }
      _ -> info

{-# INLINABLE enterpriseOutputsValue #-}
enterpriseOutputsValue :: PubKeyHash -> [TxOut] -> Value
enterpriseOutputsValue _ [] = mempty
enterpriseOutputsValue owner (out:rest) =
  case txOutAddress out of
    Address (PubKeyCredential pkh) Nothing ->
      case (pkh, owner) of
        (PubKeyHash pkhBytes, PubKeyHash ownerBytes) ->
          if Builtins.equalsByteString pkhBytes ownerBytes
            then LedgerValue.unionWith Builtins.addInteger (txOutValue out) (enterpriseOutputsValue owner rest)
            else enterpriseOutputsValue owner rest
    _ ->
      enterpriseOutputsValue owner rest

{-# INLINABLE directSettlementCheck #-}
directSettlementCheck
  :: Builtins.BuiltinData
  -> BuiltinByteString
  -> PubKeyHash
  -> BuiltinByteString
  -> BuiltinByteString
  -> PubKeyHash
  -> Integer
  -> BuiltinUnit
directSettlementCheck rawInfo poolHashB owner oraclePolicyB oracleNameB publisher expected =
  let
    info = unsafeFromBuiltinData rawInfo
    enterpriseValue = enterpriseOutputsValue owner (txInfoOutputs info)
    actual =
      B1PrizePool.directClaimSettlementNumerator
        info
        poolHashB
        enterpriseValue
        (OracleStateId oraclePolicyB oracleNameB)
        publisher
  in
    check (actual == expected)

compiledDirectSettlementCheck =
  $$(PlutusTx.compile [|| directSettlementCheck ||])

applyDirectSettlementCheck info expected =
  let
    p0 =
      PlutusTx.unsafeApplyCode compiledDirectSettlementCheck
        (Lift.liftCode plcVersion100 (PlutusTx.toBuiltinData info))
    p1 =
      PlutusTx.unsafeApplyCode p0
        (Lift.liftCode plcVersion100 poolHashBytes)
    p2 =
      PlutusTx.unsafeApplyCode p1
        (Lift.liftCode plcVersion100 ownerPkh)
    p3 =
      PlutusTx.unsafeApplyCode p2
        (Lift.liftCode plcVersion100 oraclePolicy)
    p4 =
      PlutusTx.unsafeApplyCode p3
        (Lift.liftCode plcVersion100 oracleName)
    p5 =
      PlutusTx.unsafeApplyCode p4
        (Lift.liftCode plcVersion100 oraclePublisher)
  in
    PlutusTx.unsafeApplyCode p5
      (Lift.liftCode plcVersion100 expected)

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
    wrongPublisherInfo =
      withOracleDatum
        balancedUnrelatedClaimantInfo
        (OracleQuoteSet [settlementQuote { oqPublisher = otherOraclePublisher }])
    missingQuoteInfo =
      withOracleDatum balancedUnrelatedClaimantInfo (OracleQuoteSet [])
    duplicateQuoteInfo =
      withOracleDatum
        balancedUnrelatedClaimantInfo
        (OracleQuoteSet [settlementQuote, settlementQuote])
    staleQuoteInfo =
      withOracleDatum
        balancedUnrelatedClaimantInfo
        (OracleQuoteSet [settlementQuote { oqTimestamp = -4_000_000 }])
    negativePriceInfo =
      withOracleDatum
        balancedUnrelatedClaimantInfo
        (OracleQuoteSet [settlementQuote { oqPrice = -1 }])
    missingOracleStateInfo =
      balancedUnrelatedClaimantInfo
        { txInfoReferenceInputs = [oracleReferenceWithoutState] }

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


  assert (evalAccepts (applyDirectSettlementCheck balancedClaimantChangeInfo 0))
    "source-exclusive rule excludes settlement asset A when a non-Pool claimant input also contains A"
  assert (not (evalAccepts (applyDirectSettlementCheck balancedClaimantChangeInfo 50_000_000)))
    "claimant-funded A cannot qualify toward the frozen 50-unit payout"

  assert (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfo 50_000_000))
    "Pool-only A remains qualified when claimant inputs contain only unrelated asset B"
  assert (not (evalAccepts (applyDirectSettlementCheck wrongPublisherInfo 50_000_000)))
    "Oracle quote from a non-authorized publisher is rejected"
  assert (not (evalAccepts (applyDirectSettlementCheck missingQuoteInfo 50_000_000)))
    "missing asset-specific Oracle quote is rejected"
  assert (not (evalAccepts (applyDirectSettlementCheck duplicateQuoteInfo 50_000_000)))
    "duplicate asset-specific Oracle quotes are rejected as ambiguous"
  assert (not (evalAccepts (applyDirectSettlementCheck staleQuoteInfo 50_000_000)))
    "stale Oracle quote is rejected against the transaction validity upper bound"
  assert (not (evalAccepts (applyDirectSettlementCheck negativePriceInfo 50_000_000)))
    "negative Oracle price is rejected"
  assert (not (evalAccepts (applyDirectSettlementCheck missingOracleStateInfo 50_000_000)))
    "Oracle quote without the exact singleton state NFT is rejected"
  assert (not (evalAccepts (applyDirectSettlementCheck balancedMultiplePoolInputsInfo 50_000_000)))
    "multiple Pool spending inputs are rejected as ambiguous for source attribution"
  assert (evalAccepts (applyDirectSettlementCheck balancedAdaOnlyPayoutInfo 0))
    "ADA-only enterprise output contributes zero Direct-USDM settlement value"
  assert (not (evalAccepts (applyDirectSettlementCheck balancedAdaOnlyPayoutInfo 50_000_000)))
    "ADA cannot satisfy a positive Direct-USDM payout"
  assert (not (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfo 49_000_000)))
    "exact weighted settlement rejects a one-unit underpayment"
  assert (not (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfo 51_000_000)))
    "exact weighted settlement rejects a one-unit overpayment"

  assert (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfoSplit 50_000_000))
    "split outputs at the exact enterprise address aggregate to the same exact payout"
  assert (evalAccepts (applyDirectSettlementCheck balancedAlternateStakePayoutInfo 0))
    "same payment credential with a different staking credential is excluded from canonical enterprise payout"

  assert
    ( foldr ((<>) . txOutValue . txInInfoResolved) mempty
        (txInfoInputs balancedUnrelatedClaimantInfoMintPositive)
        <> txInfoMint balancedUnrelatedClaimantInfoMintPositive
        == foldr ((<>) . txOutValue) mempty
             (txInfoOutputs balancedUnrelatedClaimantInfoMintPositive)
    )
    "positive-mint source fixture balances inputs, mint and outputs"
  assert (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfoMintPositive 0))
    "positive net mint disqualifies the settlement asset"

  assert
    ( foldr ((<>) . txOutValue . txInInfoResolved) mempty
        (txInfoInputs balancedUnrelatedClaimantInfoMintNegative)
        <> txInfoMint balancedUnrelatedClaimantInfoMintNegative
        == foldr ((<>) . txOutValue) mempty
             (txInfoOutputs balancedUnrelatedClaimantInfoMintNegative)
    )
    "negative-burn source fixture balances inputs, mint and outputs"
  assert (evalAccepts (applyDirectSettlementCheck balancedUnrelatedClaimantInfoMintNegative 0))
    "negative net burn disqualifies the settlement asset"

  putStrLn "D9 RESULT: source-exclusive asset qualification and exact aggregate Oracle settlement vectors passed"

