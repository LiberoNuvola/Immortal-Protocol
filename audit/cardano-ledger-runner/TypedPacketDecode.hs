{-# LANGUAGE DataKinds #-}
{-# LANGUAGE OverloadedStrings #-}

module TypedPacketDecode
  ( decodeConwayPParams
  , decodeConwayTx
  , decodeConwayUTxO
  , decodeYaciEpochInfo
  , decodeYaciSystemStart
  , evaluateConwayTx
  ) where

import Cardano.Ledger.Api (ConwayEra, PParams, Tx)
import Cardano.Ledger.Api.PParams (ppProtocolVersionL)
import Cardano.Ledger.Binary.Decoding (decodeFullAnnotator, decCBOR)
import Cardano.Ledger.Binary.Version (Version, mkVersion)
import Cardano.Ledger.Core (TopTx, pvMajor)
import Cardano.Ledger.State (UTxO)
import Cardano.Ledger.Api.Scripts.ExUnits (RedeemerReportWithLogs, evalTxExUnitsWithLogs)
import Cardano.Slotting.EpochInfo.API (EpochInfo)
import Cardano.Slotting.EpochInfo.Impl (fixedEpochInfo)
import Cardano.Slotting.Slot (EpochSize (..))
import Cardano.Slotting.Time
  ( SystemStart (..)
  , slotLengthFromMillisec
  )
import Data.Aeson
  ( Value (..)
  , eitherDecodeStrict'
  , fromJSON
  , Result (..)
  )
import qualified Data.Aeson as Aeson
import qualified Data.Aeson.Key as Key
import qualified Data.Aeson.KeyMap as KeyMap
import qualified Data.ByteString as BS
import qualified Data.ByteString.Lazy as BSL
import qualified Data.Text as Text
import qualified Data.Text.Read as TR
import Data.Time.Clock.POSIX (posixSecondsToUTCTime)
import Data.Time.Format (defaultTimeLocale, parseTimeM)
import Lens.Micro ((^.))
import YaciUTxO (decodeYaciUTxO)

decodeConwayPParams :: BS.ByteString -> Either String (PParams ConwayEra)
decodeConwayPParams = eitherDecodeStrict'

decodeConwayTx :: PParams ConwayEra -> BS.ByteString -> Either String (Tx TopTx ConwayEra)
decodeConwayTx pp bytes = do
  version <- protocolVersionToBinaryVersion pp
  case decodeFullAnnotator version "Conway Tx" decCBOR (BSL.fromStrict bytes) of
    Left err -> Left (show err)
    Right tx -> Right tx

decodeConwayUTxO :: BS.ByteString -> Either String (UTxO ConwayEra)
decodeConwayUTxO = decodeYaciUTxO

decodeYaciSystemStart :: BS.ByteString -> Either String SystemStart
decodeYaciSystemStart bytes = do
  root <- eitherDecodeStrict' bytes
  case objectField root "schema" of
    Right (String schema)
      | schema == "IMMORTAL-P2.8-OGMIOS-SYSTEM-START-v0.1" -> do
          raw <- textAt root ["startTimeRaw"]
          case parseTimeM True defaultTimeLocale "%Y-%m-%dT%H:%M:%S%QZ" (Text.unpack raw) of
            Just startTime -> Right (SystemStart startTime)
            Nothing -> Left "INVALID_OGMIOS_SYSTEM_START"
      | schema == "IMMORTAL-P2.8-YACI-SYSTEM-START-RAW-v0.3-CONWAY" -> do
          raw <- textAt root ["startTimeRaw"]
          seconds <- parseInteger "startTimeRaw" raw
          genesis <- objectAt root ["genesisResponse"]
          genesisStart <- integerValueAt genesis "system_start"
          if seconds < 0
            then Left "INVALID_SYSTEM_START"
            else if seconds /= genesisStart
              then Left "YACI_SYSTEM_START_MISMATCH"
              else Right (SystemStart (posixSecondsToUTCTime (fromInteger seconds)))
    _ -> do
      raw <- textAt root ["startTimeRaw"]
      seconds <- parseInteger "startTimeRaw" raw
      if seconds < 0
        then Left "INVALID_SYSTEM_START"
        else do
          yaciInfo <- textAt root ["rawInfo"]
          yaciStart <- parseLabeledInteger "Start Time" yaciInfo
          if yaciStart /= seconds
            then Left "YACI_SYSTEM_START_MISMATCH"
            else Right (SystemStart (posixSecondsToUTCTime (fromInteger seconds)))

decodeYaciEpochInfo :: BS.ByteString -> Either String (EpochInfo (Either Text.Text))
decodeYaciEpochInfo bytes = do
  root <- eitherDecodeStrict' bytes
  case objectField root "schema" of
    Right (String schema)
      | schema == "IMMORTAL-P2.8-OGMIOS-EPOCH-v0.1" -> do
          epochSize <- integerValueAt root "epochLength"
          slotSeconds <- decimalValueAt root "slotLengthSeconds"
          if epochSize <= 0 || epochSize > 18446744073709551615
            then Left "INVALID_EPOCH_LENGTH"
            else do
              slotMillis <- decimalMilliseconds "slotLengthSeconds" slotSeconds
              if slotMillis <= 0
                then Left "INVALID_SLOT_LENGTH"
                else
                  Right $
                    fixedEpochInfo
                      (EpochSize (fromInteger epochSize))
                      (slotLengthFromMillisec slotMillis)
      | schema == "IMMORTAL-P2.8-YACI-EPOCH-RAW-v0.3-CONWAY" -> do
          genesis <- objectAt root ["genesisResponse"]
          clusterInfo <- objectAt root ["clusterInfoResponse"]
          genesisEpochSize <- integerValueAt genesis "epoch_length"
          slotSeconds <- decimalValueAt clusterInfo "slotLength"
          if genesisEpochSize <= 0 || genesisEpochSize > 18446744073709551615
            then Left "INVALID_EPOCH_LENGTH"
            else do
              slotMillis <- decimalMilliseconds "slotLength" slotSeconds
              if slotMillis <= 0
                then Left "INVALID_SLOT_LENGTH"
                else
                  Right $
                    fixedEpochInfo
                      (EpochSize (fromInteger genesisEpochSize))
                      (slotLengthFromMillisec slotMillis)
      | schema == "IMMORTAL-P2.8-YACI-EPOCH-RAW-v0.2-CONWAY" -> do
          genesis <- objectAt root ["genesisResponse"]
          yaciInfo <- textAt root ["yaciDevkitInfo"]
          genesisEpochSize <- integerValueAt genesis "epoch_length"
          exactEpochSize <- parseLabeledInteger "Epoch Length" yaciInfo
          if genesisEpochSize <= 0 || genesisEpochSize > 18446744073709551615
            then Left "INVALID_EPOCH_LENGTH"
            else if exactEpochSize /= genesisEpochSize
              then Left "YACI_EPOCH_LENGTH_MISMATCH"
              else do
                slotSeconds <- parseLabeledDecimal "Slot Length" yaciInfo
                slotMillis <- decimalMilliseconds "Slot Length" slotSeconds
                if slotMillis <= 0
                  then Left "INVALID_SLOT_LENGTH"
                  else
                    Right $
                      fixedEpochInfo
                        (EpochSize (fromInteger genesisEpochSize))
                        (slotLengthFromMillisec slotMillis)
    _ -> do
      genesis <- objectAt root ["genesisResponse"]
      genesisEpochSize <- integerValueAt genesis "epoch_length"
      slotSeconds <- decimalValueAt genesis "slot_length"
      if genesisEpochSize <= 0 || genesisEpochSize > 18446744073709551615
        then Left "INVALID_EPOCH_LENGTH"
        else do
          slotMillis <- decimalMilliseconds "slot_length" slotSeconds
          if slotMillis <= 0
            then Left "INVALID_SLOT_LENGTH"
            else
              Right $
                fixedEpochInfo
                  (EpochSize (fromInteger genesisEpochSize))
                  (slotLengthFromMillisec slotMillis)

parseLabeledInteger :: Text.Text -> Text.Text -> Either String Integer
parseLabeledInteger label content = do
  value <- parseLabeledDecimal label content
  parseInteger (Text.unpack label) value

parseLabeledDecimal :: Text.Text -> Text.Text -> Either String Text.Text
parseLabeledDecimal label content =
  case [ extracted
       | line <- Text.lines content
       , let marker = label <> "] "
       , let (_, suffix) = Text.breakOn marker line
       , Text.isPrefixOf marker suffix
       , let afterMarker = Text.drop (Text.length marker) suffix
       , let extracted = Text.takeWhile (/= ' ') afterMarker
       ] of
    value : _ -> if Text.null value
      then Left ("MISSING_YACI_INFO:" <> Text.unpack label)
      else Right value
    [] -> Left ("MISSING_YACI_INFO:" <> Text.unpack label)

protocolVersionToBinaryVersion :: PParams BabbageEra -> Either String Version
protocolVersionToBinaryVersion pp =
  mkVersion (pvMajor (pp ^. ppProtocolVersionL))

objectAt :: Value -> [Text.Text] -> Either String Value
objectAt value [] = Right value
objectAt value (key : rest) = do
  object <- case value of
    Object o -> Right o
    _ -> Left ("EXPECTED_OBJECT:" <> Text.unpack key)
  child <- case KeyMap.lookup (Key.fromText key) object of
    Nothing -> Left ("MISSING_FIELD:" <> Text.unpack key)
    Just v -> Right v
  objectAt child rest

textAt :: Value -> [Text.Text] -> Either String Text.Text
textAt value path = do
  v <- objectAt value path
  case v of
    String t -> Right t
    _ -> Left ("FIELD_NOT_TEXT:" <> Text.unpack (last path))

integerValueAt :: Value -> Text.Text -> Either String Integer
integerValueAt value key = do
  v <- objectAt value [key]
  case v of
    Number _ ->
      case fromJSON v of
        Error err -> Left ("INVALID_INTEGER:" <> Text.unpack key <> ":" <> err)
        Success n -> Right n
    String t -> parseInteger (Text.unpack key) t
    _ -> Left ("FIELD_NOT_INTEGER:" <> Text.unpack key)

decimalValueAt :: Value -> Text.Text -> Either String Text.Text
decimalValueAt value key = do
  v <- objectAt value [key]
  case v of
    Number n -> Right (Text.pack (show n))
    String t -> Right t
    _ -> Left ("FIELD_NOT_DECIMAL:" <> Text.unpack key)

decimalMilliseconds :: String -> Text.Text -> Either String Integer
decimalMilliseconds field value =
  let clean = Text.strip value
      (wholeText, fractionWithDot) = Text.breakOn "." clean
  in do
    whole <- parseInteger field wholeText
    if whole < 0
      then Left ("INVALID_" <> field)
      else case fractionWithDot of
        "" -> Right (whole * 1000)
        "." -> Left ("INVALID_" <> field)
        frac0 -> do
          let frac = Text.drop 1 frac0
          if Text.null frac || Text.length frac > 3
            then Left ("INVALID_" <> field)
            else
              if Text.all (\c -> c >= '0' && c <= '9') frac
                then
                  let padded = frac <> Text.replicate (3 - Text.length frac) "0"
                  case TR.decimal padded of
                    Right (n, rest) | Text.null rest -> Right (whole * 1000 + n)
                    _ -> Left ("INVALID_" <> field)
                else Left ("INVALID_" <> field)

parseInteger :: String -> Text.Text -> Either String Integer
parseInteger field value =
  case TR.decimal value of
    Right (n, rest) | Text.null rest -> Right n
    _ ->
      case Text.stripPrefix "-" value of
        Just rest ->
          case TR.decimal rest of
            Right (n, trailing) | Text.null trailing -> Right (-n)
            _ -> Left ("INVALID_INTEGER:" <> field)
        Nothing -> Left ("INVALID_INTEGER:" <> field)

parseMilliseconds :: String -> Text.Text -> Either String Integer
parseMilliseconds field value =
  let clean = Text.strip value
      (wholeText, fractionWithDot) = Text.breakOn "." clean
  in do
    whole <- parseInteger field wholeText
    if whole < 0
      then Left ("INVALID_" <> field)
      else case fractionWithDot of
        "" -> Right (whole * 1000)
        "." -> Left ("INVALID_" <> field)
        frac0 -> do
          let frac = Text.drop 1 frac0
          if Text.null frac || Text.length frac > 3
            then Left ("INVALID_" <> field)
            else
              if Text.all (\c -> c >= '0' && c <= '9') frac
                then
                  let padded = frac <> Text.replicate (3 - Text.length frac) "0"
                  case TR.decimal padded of
                    Right (n, rest) | Text.null rest ->
                      Right (whole * 1000 + n)
                    _ -> Left ("INVALID_" <> field)
                else Left ("INVALID_" <> field)

evaluateConwayTx ::
  PParams ConwayEra ->
  Tx TopTx ConwayEra ->
  UTxO ConwayEra ->
  EpochInfo (Either Text.Text) ->
  SystemStart ->
  RedeemerReportWithLogs BabbageEra
evaluateConwayTx = evalTxExUnitsWithLogs
