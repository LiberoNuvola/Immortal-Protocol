{-# LANGUAGE OverloadedStrings #-}

-- | Golden vectors plus direct CEK execution of the compiled production
-- MintPolicy. The issue contexts satisfy the remaining sale predicates;
-- only the serial range changes at the tested boundary.
module Main where

import Prelude

import qualified Data.ByteString.Char8 as BSC

import PlutusLedgerApi.V2
import PlutusLedgerApi.V2.Contexts
import qualified PlutusLedgerApi.V1.Interval as Interval
import PlutusLedgerApi.V1.Value (adaSymbol, adaToken, singleton)

import PlutusTx (CompiledCode, ToData, liftCodeDef, unsafeApplyCode)
import PlutusTx.Builtins (toBuiltin)
import PlutusTx.Prelude
  ( BuiltinUnit
  , consByteString
  , emptyByteString
  , toBuiltinData
  )
import qualified PlutusTx.AssocMap as AssocMap
import PlutusTx.Test.Run.Code
  ( assertEvaluatesSuccessfully
  , assertEvaluatesWithError
  )

import Beacon (encodeBeaconTarget, ticketCommitment)
import MintPolicy
  ( compiledPolicyFactory
  , ticketSerialInRange
  , tokenNameFromInteger
  )
import OracleTypes (OracleStateId (..))
import Types
  ( BeaconRegistryDatum (..)
  , BeaconStatus (..)
  , B1PrizePoolDatum (..)
  , BeaconTarget (..)
  , PrizeDatum (..)
  , PrizeStatus (..)
  )

bytes :: [Integer] -> BuiltinByteString
bytes = foldr consByteString emptyByteString

assert :: Bool -> String -> IO ()
assert condition label =
  if condition
    then putStrLn ("PASS: " ++ label)
    else error ("FAIL: " ++ label)

assertSerial :: Integer -> String -> String -> IO ()
assertSerial serial expectedAscii label =
  assert
    (tokenNameFromInteger serial == TokenName (toBuiltin (BSC.pack expectedAscii)))
    label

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

oraclePublisher :: PubKeyHash
oraclePublisher = PubKeyHash (bytes [9..36])

oracleState :: OracleStateId
oracleState = OracleStateId (bytes [37..64]) (bytes [65..92])

target :: BeaconTarget
target = BeaconTarget 0 1 (bytes [1, 2, 3]) (bytes [4, 5, 6])

poolAda :: Value
poolAda = singleton adaSymbol adaToken 4000000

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
    { ppUnresolvedReserve = 0
    , ppUnresolvedTicketCount = 1
    }

playerCommitment :: BuiltinByteString
playerCommitment = bytes [17, 18, 19, 20]

gameVersion :: BuiltinByteString
gameVersion = bytes [1]

prizeDatumFor :: TokenName -> PrizeDatum
prizeDatumFor (TokenName serialBytes) =
  PrizeDatum
    { pdTicketPolicy = ticketPolicyBytes
    , pdTicketName = serialBytes
    , pdPlayerCommitment = playerCommitment
    , pdPriceUsdm = 0
    , pdCommitment =
        ticketCommitment
          serialBytes
          playerCommitment
          gameVersion
          0
          0
          (encodeBeaconTarget target)
    , pdGameVersion = gameVersion
    , pdTicketNonce = 0
    , pdPrizeAmount = 0
    , pdPaymentPolicy = bytes [12]
    , pdPaymentName = bytes [13]
    , pdStatus = Pending
    , pdResult = emptyByteString
    , pdPrizeTier = 0
    , pdBeaconTarget = target
    , pdBeaconStatus = BeaconPending
    , pdBeaconValue = emptyByteString
    , pdMcHash = emptyByteString
    , pdMateriosContext = emptyByteString
    , pdPrizePoolHash = bytes [131..158]
    , pdIssuedAt = 0
    , pdExpiresAt = 1000000000
    , pdRow1Tier = 0
    , pdRow2Tier = 0
    }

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

inlineDatum :: ToData a => a -> OutputDatum
inlineDatum value = OutputDatum (Datum (toBuiltinData value))

outputAt :: Address -> Value -> OutputDatum -> TxOut
outputAt address value datum = TxOut address value datum Nothing

output :: ScriptHash -> Value -> OutputDatum -> TxOut
output hash value datum = outputAt (scriptAddress hash) value datum

issueTxInfo :: Integer -> TokenName -> TxInfo
issueTxInfo serial serialName =
  TxInfo
    { txInfoInputs =
        [ TxInInfo
            (TxOutRef (TxId (bytes [1..32])) 0)
            (output counterHash mempty (inlineDatum serial))
        , TxInInfo
            (TxOutRef (TxId (bytes [1..32])) 1)
            (output poolHash poolAda (inlineDatum basePoolDatum))
        ]
    , txInfoReferenceInputs =
        [ TxInInfo
            (TxOutRef (TxId (bytes [2..33])) 0)
            (output registryHash mempty (inlineDatum registryDatum))
        ]
    , txInfoOutputs =
        [ output counterHash mempty (inlineDatum (serial + 1))
        , output prizeHash mempty (inlineDatum (prizeDatumFor serialName))
        , output treasuryHash mempty (OutputDatum (Datum (toBuiltinData ())))
        , output poolHash poolAda (inlineDatum issuedPoolDatum)
        ]
    , txInfoFee = mempty
    , txInfoMint = singleton ticketPolicy serialName 1
    , txInfoDCert = []
    , txInfoWdrl = AssocMap.empty
    , txInfoValidRange = Interval.always
    , txInfoSignatories = []
    , txInfoRedeemers = AssocMap.empty
    , txInfoData = AssocMap.empty
    , txInfoId = TxId (bytes [3..34])
    }

burnTxInfo :: TxInfo
burnTxInfo =
  TxInfo
    { txInfoInputs = []
    , txInfoReferenceInputs = []
    , txInfoOutputs = []
    , txInfoFee = mempty
    , txInfoMint = singleton ticketPolicy (TokenName (bytes [48])) (-1)
    , txInfoDCert = []
    , txInfoWdrl = AssocMap.empty
    , txInfoValidRange = Interval.always
    , txInfoSignatories = []
    , txInfoRedeemers = AssocMap.empty
    , txInfoData = AssocMap.empty
    , txInfoId = TxId (bytes [4..35])
    }

applyCompiledPolicy :: ScriptContext -> CompiledCode BuiltinUnit
applyCompiledPolicy context =
  let
    p1 = unsafeApplyCode compiledPolicyFactory (liftCodeDef counterHash)
    p2 = unsafeApplyCode p1 (liftCodeDef prizeHash)
    p3 = unsafeApplyCode p2 (liftCodeDef registryHash)
    p4 = unsafeApplyCode p3 (liftCodeDef treasuryHash)
    p5 = unsafeApplyCode p4 (liftCodeDef poolHash)
    p6 = unsafeApplyCode p5 (liftCodeDef (toBuiltinData oracleState))
    p7 = unsafeApplyCode p6 (liftCodeDef (toBuiltinData oraclePublisher))
    p8 = unsafeApplyCode p7 (liftCodeDef (toBuiltinData ()))
  in
    unsafeApplyCode p8 (liftCodeDef (toBuiltinData context))

compiledIssuePolicy :: Integer -> CompiledCode BuiltinUnit
compiledIssuePolicy serial =
  let serialName = tokenNameFromInteger serial
      context = ScriptContext (issueTxInfo serial serialName) (Minting ticketPolicy)
  in applyCompiledPolicy context

compiledBurnPolicy :: CompiledCode BuiltinUnit
compiledBurnPolicy =
  applyCompiledPolicy (ScriptContext burnTxInfo (Minting ticketPolicy))

main :: IO ()
main = do
  assertSerial 0 "0" "serial 0 uses decimal ASCII"
  assertSerial 1 "1" "serial 1 uses decimal ASCII"
  assertSerial 9 "9" "serial 9 uses decimal ASCII"
  assertSerial 10 "10" "serial 10 uses decimal ASCII"
  assertSerial 99 "99" "serial 99 uses decimal ASCII"
  assertSerial 100 "100" "serial 100 uses decimal ASCII"
  assertSerial 255 "255" "serial 255 uses decimal ASCII"
  assertSerial 256 "256" "serial 256 does not wrap"
  assertSerial 257 "257" "serial 257 does not wrap"
  assertSerial 999 "999" "serial 999 uses decimal ASCII"
  assertSerial 1000 "1000" "serial 1000 uses decimal ASCII"
  assertSerial 9007199254740990 "9007199254740990" "maximum issuable serial uses decimal ASCII"

  assert (ticketSerialInRange 0) "zero is in range"
  assert (ticketSerialInRange 9007199254740990) "maximum issuable serial is in range"
  assert (not (ticketSerialInRange (-1))) "negative serial is out of range"
  assert (not (ticketSerialInRange 9007199254740991)) "terminal safe Counter value is out of range"

  assertEvaluatesSuccessfully (compiledIssuePolicy 9007199254740990)
  putStrLn "PASS: compiled MintPolicy accepts the maximum issuable serial and its safe Counter continuation"

  assertEvaluatesWithError (compiledIssuePolicy 9007199254740991)
  putStrLn "PASS: compiled MintPolicy rejects the terminal safe Counter value"

  assertEvaluatesWithError (compiledIssuePolicy (-1))
  putStrLn "PASS: compiled MintPolicy rejects a negative serial"

  assertEvaluatesSuccessfully compiledBurnPolicy
  putStrLn "PASS: compiled MintPolicy Burn path remains unchanged"

  putStrLn "ALL TICKET SERIAL ENCODING AND CEK TESTS PASSED"
