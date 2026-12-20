{-# LANGUAGE NoImplicitPrelude #-}

module Main where

import Prelude
  ( Bool (False, True)
  , IO
  , Integer
  , String
  , error
  , fromInteger
  , negate
  , not
  , putStrLn
  , (++)
  , (==)
  )

import qualified Data.ByteString.Char8 as BSC
import PlutusLedgerApi.V2 (BuiltinByteString, TokenName (..))
import PlutusTx.Builtins (toBuiltin)
import MintPolicy
  ( ticketSerialInRange
  , tokenNameFromInteger
  )

bytes :: String -> BuiltinByteString
bytes value = toBuiltin (BSC.pack value)

assert :: Bool -> String -> IO ()
assert condition label =
  if condition
    then putStrLn ("PASS: " ++ label)
    else error ("FAIL: " ++ label)

assertSerial :: Integer -> String -> String -> IO ()
assertSerial serial expectedAscii label =
  assert
    (tokenNameFromInteger serial == TokenName (bytes expectedAscii))
    label

main :: IO ()
main = do
  assertSerial 0 "0" "serial 0 uses ASCII decimal"
  assertSerial 1 "1" "serial 1 uses ASCII decimal"
  assertSerial 9 "9" "serial 9 uses ASCII decimal"
  assertSerial 10 "10" "serial 10 uses ASCII decimal"
  assertSerial 99 "99" "serial 99 uses ASCII decimal"
  assertSerial 100 "100" "serial 100 uses ASCII decimal"
  assertSerial 255 "255" "serial 255 uses ASCII decimal"
  assertSerial 256 "256" "serial 256 does not wrap to serial 0"
  assertSerial 257 "257" "serial 257 does not wrap to serial 1"
  assertSerial 999 "999" "serial 999 uses ASCII decimal"
  assertSerial 1000 "1000" "serial 1000 uses ASCII decimal"
  assertSerial 9007199254740990 "9007199254740990" "maximum supported serial uses ASCII decimal"

  assert (ticketSerialInRange 0) "zero serial is in range"
  assert (ticketSerialInRange 9007199254740990) "maximum supported serial is in range"
  assert (not (ticketSerialInRange (-1))) "negative serial is rejected"
  assert (not (ticketSerialInRange 9007199254740991)) "terminal unsafe Counter value is rejected"
  assert
    (not (tokenNameFromInteger 0 == tokenNameFromInteger 256))
    "serial names never wrap modulo 256"

  putStrLn "ALL TICKET SERIAL ENCODING TESTS PASSED"
