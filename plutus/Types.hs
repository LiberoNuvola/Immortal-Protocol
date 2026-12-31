{-# LANGUAGE DataKinds           #-}
{-# LANGUAGE DerivingStrategies  #-}
{-# LANGUAGE NoImplicitPrelude   #-}
{-# LANGUAGE OverloadedStrings   #-}
{-# LANGUAGE ScopedTypeVariables #-}
{-# LANGUAGE TemplateHaskell     #-}
{-# LANGUAGE ViewPatterns        #-}
{-# OPTIONS_GHC -fplugin-opt Plinth.Plugin:target-version=1.0.0 #-}

module Types
  ( PrizeStatus (..)
  , BeaconStatus (..)
  , BeaconTarget (..)
  , GameRoundCommitment (..)
  , BeaconRegistryDatum (..)
  , BeaconRegistryAction (..)
  , PrizeDatum (..)
  , PrizeAction (..)
  , B1PrizePoolDatum (..)
  , B1PrizePoolAction (..)
  , isLegacyB1PrizePoolDatum
  , isDirectUsdmV2Datum
  , TreasuryDatum (..)
  , TreasuryAction (..)
  ) where

import PlutusLedgerApi.V2
import PlutusTx
import qualified PlutusTx.Builtins as Builtins
import PlutusTx.Prelude

-- | Ticket / prize economic state (constitution state machine).
--
-- Pending   = UNREVEALED (no result fields meaningful)
-- Revealed  = result + payout crystallized (win or loss)
-- Claimed   = economic right exercised once; NFT may still exist
--
-- Loss is Revealed with pdPrizeAmount == 0 (claim rejected by amount > 0).
data PrizeStatus
  = Pending
  | Revealed
  | Claimed

instance Eq PrizeStatus where
  {-# INLINABLE (==) #-}
  Pending  == Pending  = True
  Revealed == Revealed = True
  Claimed  == Claimed  = True
  _        == _        = False

PlutusTx.unstableMakeIsData ''PrizeStatus


data BeaconStatus
  = BeaconPending
  | BeaconReady

instance Eq BeaconStatus where
  {-# INLINABLE (==) #-}
  BeaconPending == BeaconPending = True
  BeaconReady   == BeaconReady   = True
  _             == _             = False

PlutusTx.unstableMakeIsData ''BeaconStatus


data BeaconTarget = BeaconTarget
  { btNetworkId    :: Integer
  , btRound        :: Integer
  , btMainchainRef :: BuiltinByteString
  , btVersion      :: BuiltinByteString
  }

PlutusTx.unstableMakeIsData ''BeaconTarget


data GameRoundCommitment = GameRoundCommitment
  { grcGameId          :: BuiltinByteString
  , grcRound           :: Integer
  , grcConfigHash      :: BuiltinByteString
  , grcProtocolVersion :: BuiltinByteString
  , grcCommitmentHash  :: BuiltinByteString
  }

PlutusTx.unstableMakeIsData ''GameRoundCommitment


-- | B1 registry: publisher-authorized beacon. Not B3.
data BeaconRegistryDatum = BeaconRegistryDatum
  { brRound           :: Integer
  , brTarget          :: BeaconTarget
  , brStatus          :: BeaconStatus
  , brBeaconValue     :: BuiltinByteString
  , brMcHash           :: BuiltinByteString
  , brMateriosContext :: BuiltinByteString
  , brRelayerPkh      :: PubKeyHash
  }

PlutusTx.unstableMakeIsData ''BeaconRegistryDatum


data BeaconRegistryAction
  = RegistryPublish BuiltinByteString BuiltinByteString

PlutusTx.unstableMakeIsData ''BeaconRegistryAction


-- | Prize / ticket economic datum.
--
-- Pre-reveal (Pending): result/tier/amount MUST be empty or zero and MUST NOT
-- leak outcome. Post-reveal: amount and result are frozen.
--
-- pdIssuedAt / pdExpiresAt: POSIX milliseconds (Integer). Claim allowed only
-- while tx validity upper bound is <= pdExpiresAt (see PrizeValidator).
data PrizeDatum = PrizeDatum
  { pdTicketPolicy     :: BuiltinByteString
  , pdTicketName       :: BuiltinByteString
  , pdPlayerCommitment :: BuiltinByteString
  , pdPriceUsdm        :: Integer
  , pdCommitment       :: BuiltinByteString
  , pdGameVersion      :: BuiltinByteString
  , pdTicketNonce      :: Integer
  , pdPrizeAmount      :: Integer
  , pdPaymentPolicy    :: BuiltinByteString
  , pdPaymentName      :: BuiltinByteString
  , pdStatus           :: PrizeStatus
  , pdResult           :: BuiltinByteString
  , pdPrizeTier        :: Integer
  , pdBeaconTarget     :: BeaconTarget
  , pdBeaconStatus     :: BeaconStatus
  , pdBeaconValue      :: BuiltinByteString
  , pdMcHash           :: BuiltinByteString
  , pdMateriosContext  :: BuiltinByteString
  -- | ScriptHash of the B1PrizePool validator.
  --   Used to locate and validate the PrizePool UTxO in the same transaction
  --   for atomicity: PrizeValidator cross-checks pool accounting on reveal/claim.
  , pdPrizePoolHash    :: BuiltinByteString
  -- | POSIX time (ms) at mint / issuance. Immutable after create.
  , pdIssuedAt         :: Integer
  -- | POSIX time (ms). Immutable. Claim window ends here.
  , pdExpiresAt        :: Integer
  -- | Canonical Classic-6 row 1 result tier (0 = loss).
  --   Appended to preserve the existing 0..20 field numbering.
  , pdRow1Tier         :: Integer
  -- | Canonical Classic-6 row 2 result tier (0 = loss).
  , pdRow2Tier         :: Integer
  -- The legacy pdPrizeTier remains the summary max(row1,row2).
  }

PlutusTx.unstableMakeIsData ''PrizeDatum


-- | SyncBeacon: copy R from registry ref input.
--   Reveal playerSecret
--   Claim: pay once, keep NFT, status → Claimed (no mandatory burn)
--   Expire: consume a Pending or Revealed PrizeDatum at/after pdExpiresAt.
--     Pending releases unresolved reserve/count; Revealed Loss closes without
--     a pool delta; an unclaimed Revealed Win releases its pending liability.
--     No continuing PrizeDatum is produced; the ticket NFT may remain held.
--
-- Constructor indices are compatibility API: SyncBeacon=0, Reveal=1,
-- Claim=2, Expire=3.
data PrizeAction
  = SyncBeacon
  | Reveal BuiltinByteString
  | Claim
  | Expire

PlutusTx.unstableMakeIsData ''PrizeAction


-- | Versioned B1 PrizePool singleton datum.
--
-- Constructor index is part of the compatibility contract:
--   0 = legacy Oracle-valued accounting (preserved byte-for-byte)
--   1 = Direct-USDM V2 accounting (same field order, different meaning
--       for ppTotalLiquidity)
--
-- The repeated record labels deliberately provide one common accounting
-- projection while keeping the serialized constructors distinct. Consumers
-- must check the constructor before applying a profile-specific formula.
data B1PrizePoolDatum
  = B1PrizePoolDatum
      { ppTotalLiquidity     :: Integer
      , ppPendingLiabilities :: Integer
      , ppUnresolvedReserve  :: Integer
      , ppUnresolvedTicketCount :: Integer
      , ppLockedJackpot      :: Integer
      , ppJackpotThreshold   :: Integer
      , ppSuspendedClasses   :: Integer
      , ppPrizeHash          :: ScriptHash
      }
  | B1DirectUsdmV2Datum
      { ppTotalLiquidity     :: Integer
      , ppPendingLiabilities :: Integer
      , ppUnresolvedReserve  :: Integer
      , ppUnresolvedTicketCount :: Integer
      , ppLockedJackpot      :: Integer
      , ppJackpotThreshold   :: Integer
      , ppSuspendedClasses   :: Integer
      , ppPrizeHash          :: ScriptHash
      }

{-# INLINABLE isLegacyB1PrizePoolDatum #-}
isLegacyB1PrizePoolDatum :: B1PrizePoolDatum -> Bool
isLegacyB1PrizePoolDatum d =
  case d of
    B1PrizePoolDatum{} -> True
    B1DirectUsdmV2Datum{} -> False

{-# INLINABLE isDirectUsdmV2Datum #-}
isDirectUsdmV2Datum :: B1PrizePoolDatum -> Bool
isDirectUsdmV2Datum d =
  case d of
    B1PrizePoolDatum{} -> False
    B1DirectUsdmV2Datum{} -> True

{-# INLINABLE b1PrizePoolDatumFields #-}
b1PrizePoolDatumFields :: B1PrizePoolDatum -> [BuiltinData]
b1PrizePoolDatumFields d =
  [ toBuiltinData (ppTotalLiquidity d)
  , toBuiltinData (ppPendingLiabilities d)
  , toBuiltinData (ppUnresolvedReserve d)
  , toBuiltinData (ppUnresolvedTicketCount d)
  , toBuiltinData (ppLockedJackpot d)
  , toBuiltinData (ppJackpotThreshold d)
  , toBuiltinData (ppSuspendedClasses d)
  , toBuiltinData (ppPrizeHash d)
  ]

{-# INLINABLE b1PrizePoolDatumToBuiltinData #-}
b1PrizePoolDatumToBuiltinData :: B1PrizePoolDatum -> BuiltinData
b1PrizePoolDatumToBuiltinData d =
  case d of
    B1PrizePoolDatum{} ->
      Builtins.mkConstr 0 (b1PrizePoolDatumFields d)
    B1DirectUsdmV2Datum{} ->
      Builtins.mkConstr 1 (b1PrizePoolDatumFields d)

{-# INLINABLE b1PrizePoolDatumFromFields #-}
b1PrizePoolDatumFromFields
  :: Integer
  -> [BuiltinData]
  -> Maybe B1PrizePoolDatum
b1PrizePoolDatumFromFields constructor fields =
  case fields of
    [f0, f1, f2, f3, f4, f5, f6, f7] ->
      case fromBuiltinData f0 of
        Just v0 ->
          case fromBuiltinData f1 of
            Just v1 ->
              case fromBuiltinData f2 of
                Just v2 ->
                  case fromBuiltinData f3 of
                    Just v3 ->
                      case fromBuiltinData f4 of
                        Just v4 ->
                          case fromBuiltinData f5 of
                            Just v5 ->
                              case fromBuiltinData f6 of
                                Just v6 ->
                                  case fromBuiltinData f7 of
                                    Just v7 ->
                                      if constructor == 0
                                        then Just (B1PrizePoolDatum v0 v1 v2 v3 v4 v5 v6 v7)
                                        else if constructor == 1
                                          then Just (B1DirectUsdmV2Datum v0 v1 v2 v3 v4 v5 v6 v7)
                                          else Nothing
                                    Nothing -> Nothing
                                Nothing -> Nothing
                            Nothing -> Nothing
                        Nothing -> Nothing
                    Nothing -> Nothing
                Nothing -> Nothing
            Nothing -> Nothing
        Nothing -> Nothing
    _ -> Nothing

{-# INLINABLE b1PrizePoolDatumUnsafeFromFields #-}
b1PrizePoolDatumUnsafeFromFields
  :: Integer
  -> [BuiltinData]
  -> B1PrizePoolDatum
b1PrizePoolDatumUnsafeFromFields constructor fields =
  case fields of
    [f0, f1, f2, f3, f4, f5, f6, f7] ->
      if constructor == 0
        then
          B1PrizePoolDatum
            (unsafeFromBuiltinData f0)
            (unsafeFromBuiltinData f1)
            (unsafeFromBuiltinData f2)
            (unsafeFromBuiltinData f3)
            (unsafeFromBuiltinData f4)
            (unsafeFromBuiltinData f5)
            (unsafeFromBuiltinData f6)
            (unsafeFromBuiltinData f7)
        else if constructor == 1
          then
            B1DirectUsdmV2Datum
              (unsafeFromBuiltinData f0)
              (unsafeFromBuiltinData f1)
              (unsafeFromBuiltinData f2)
              (unsafeFromBuiltinData f3)
              (unsafeFromBuiltinData f4)
              (unsafeFromBuiltinData f5)
              (unsafeFromBuiltinData f6)
              (unsafeFromBuiltinData f7)
          else traceError "B1PrizePoolDatum: invalid constructor"
    _ -> traceError "B1PrizePoolDatum: invalid field count"

instance ToData B1PrizePoolDatum where
  {-# INLINABLE toBuiltinData #-}
  toBuiltinData = b1PrizePoolDatumToBuiltinData

instance FromData B1PrizePoolDatum where
  {-# INLINABLE fromBuiltinData #-}
  fromBuiltinData d =
    Builtins.matchData
      d
      (\\tag fields ->
        if tag == 0 || tag == 1
          then b1PrizePoolDatumFromFields tag fields
          else Nothing)
      (\\_ -> Nothing)
      (\\_ -> Nothing)
      (\\_ -> Nothing)
      (\\_ -> Nothing)

instance UnsafeFromData B1PrizePoolDatum where
  {-# INLINABLE unsafeFromBuiltinData #-}
  unsafeFromBuiltinData d =
    Builtins.matchData
      d
      (\\tag fields ->
        if tag == 0 || tag == 1
          then b1PrizePoolDatumUnsafeFromFields tag fields
          else traceError "B1PrizePoolDatum: invalid constructor")
      (\\_ -> traceError "B1PrizePoolDatum: expected constructor")
      (\\_ -> traceError "B1PrizePoolDatum: expected constructor")
      (\\_ -> traceError "B1PrizePoolDatum: expected constructor")
      (\\_ -> traceError "B1PrizePoolDatum: expected constructor")



-- | Actions that modify the PrizePool accounting state.
--
-- FundTreasury: NO amount parameter. The actual ADA increase is verified
-- by comparing the PrizePool UTxO input value to the output value.
-- This prevents the datum from declaring an amount that doesn't match
-- the actual transfer.
--
-- TicketIssued: redeemer provides pdPriceUsdm. B1PrizePool computes
-- the reserve deterministically from pdPriceUsdm using the protocol's
-- canonical reserve rule. The redeemer-supplied priceUsdm must match
-- the pdPriceUsdm in the PrizeDatum output.
--
-- TicketRevealed: redeemer provides pdPriceUsdm. B1PrizePool verifies
-- the payout matches the PrizeDatum's pdPrizeAmount and computes
-- reserveRelease deterministically from pdPriceUsdm.
--
-- TicketClaimed: claimedAmount must match the crystallised payout.
-- Cannot claim more than once because status transitions to Claimed.
--
-- TicketExpired: Pending releases its exact pdPriceUsdm reserve and
-- decrements unresolved count. Revealed Loss leaves pool accounting unchanged;
-- Revealed Win releases only its unpaid pdPrizeAmount liability. The PrizePool
-- physical value is preserved. No average across unresolved tickets is used.
data B1PrizePoolAction
  = FundTreasury
  -- ^ Treasury deposits funds. Actual value increase verified on-chain.
  | TicketIssued Integer
  -- ^ New ticket minted. Integer = pdPriceUsdm from the PrizeDatum.
  --   Reserve is computed deterministically: reserve = pdPriceUsdm.
  | TicketRevealed Integer
  -- ^ Ticket revealed. Integer = pdPriceUsdm from the consumed PrizeDatum.
  --   payout is verified against PrizeDatum; reserveRelease is computed
  --   deterministically from pdPriceUsdm.
  | TicketClaimed Integer
  -- ^ Ticket claimed. claimedAmount > 0, matches crystallised payout.
  | TicketExpired
  -- ^ Ticket expiry after pdExpiresAt. Pending releases its exact ticket-price
  --   reserve/count; Revealed Loss has no accounting delta; Revealed Win
  --   releases only its unpaid crystallized liability. Pool assets are preserved.

PlutusTx.unstableMakeIsData ''B1PrizePoolAction


-- | Treasury distribution datum.
--
-- B1 requirement: destinations MUST be protocol-controlled script addresses,
-- NOT personal PKH wallets. Each destination is a ScriptHash of the
-- validator that controls that protocol category.
--
-- The Treasury validator verifies that outputs go to addresses whose
-- credential is ScriptCredential matching the specified hash.
data TreasuryDatum = TreasuryDatum
  { tdThreshold       :: Integer
  , tdPrizeScriptHash :: ScriptHash
  -- ^ ScriptHash of the PrizePool validator (receives prize allocation).
  , tdStakeScriptHash :: ScriptHash
  -- ^ ScriptHash of the Stake validator (receives stake allocation).
  , tdReserveScriptHash :: ScriptHash
  -- ^ ScriptHash of the Reserve validator (receives reserve allocation).
  , tdMaintenanceScriptHash :: ScriptHash
  -- ^ ScriptHash of the Maintenance validator (receives maintenance allocation).
  , tdPrizePct   :: Integer
  , tdStakePct   :: Integer
  , tdReservePct :: Integer
  , tdMaintenancePct :: Integer
  }

PlutusTx.unstableMakeIsData ''TreasuryDatum

data TreasuryAction = Distribute

PlutusTx.unstableMakeIsData ''TreasuryAction