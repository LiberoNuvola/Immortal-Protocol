{-# LANGUAGE NoImplicitPrelude #-}
{-# LANGUAGE TemplateHaskell #-}

module TicketSerialEncodingCandidate
  ( ticketSerialV1Max
  , encodeTicketSerialV1
  ) where

import PlutusTx.Prelude (BuiltinByteString, Maybe (..), consByteString, divide, emptyByteString, remainder)

-- Candidate-only helper. It is not wired into MintPolicy or any validator.
-- The accepted domain deliberately matches the current TS safe-integer range.
{-# INLINABLE ticketSerialV1Max #-}
ticketSerialV1Max :: Integer
ticketSerialV1Max = 9007199254740991

{-# INLINABLE encodeSevenBytes #-}
encodeSevenBytes
  :: Integer
  -> Integer
  -> BuiltinByteString
  -> BuiltinByteString
encodeSevenBytes remaining value acc =
  if remaining <= 0
    then acc
    else
      let quotient = divide value 256
          octet = remainder value 256
      in encodeSevenBytes
           (remaining - 1)
           quotient
           (consByteString octet acc)

-- Fixed-width 7-byte unsigned big-endian encoding.
-- Every consByteString input is constrained by remainder to 0..255,
-- avoiding Plutus V2's modulo-256 behavior on arbitrary input integers.
{-# INLINABLE encodeTicketSerialV1 #-}
encodeTicketSerialV1 :: Integer -> Maybe BuiltinByteString
encodeTicketSerialV1 serial =
  if serial < 0 || serial > ticketSerialV1Max
    then Nothing
    else Just (encodeSevenBytes 7 serial emptyByteString)
