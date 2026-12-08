module Main where

import qualified Data.ByteString as ByteString
import Data.Word (Word8)
import PlutusTx.Builtins (toBuiltin)
import PlutusTx.Prelude (BuiltinByteString)
import TicketSerialEncodingCandidate
  ( encodeTicketSerialV1
  , ticketSerialV1Max
  )

assert :: Bool -> String -> IO ()
assert condition label =
  if condition
    then putStrLn ("PASS: " ++ label)
    else error ("FAIL: " ++ label)

bytes :: [Word8] -> BuiltinByteString
bytes = toBuiltin . ByteString.pack

vectors :: [(Integer, [Word8], String)]
vectors =
  [ (0, [0,0,0,0,0,0,0], "serial 0")
  , (1, [0,0,0,0,0,0,1], "serial 1")
  , (9, [0,0,0,0,0,0,9], "serial 9")
  , (10, [0,0,0,0,0,0,10], "serial 10")
  , (255, [0,0,0,0,0,0,255], "serial 255")
  , (256, [0,0,0,0,0,1,0], "serial 256")
  , (257, [0,0,0,0,0,1,1], "serial 257")
  , (65535, [0,0,0,0,0,255,255], "serial 65535")
  , (9007199254740991, [31,255,255,255,255,255,255], "maximum safe serial")
  ]

main :: IO ()
main = do
  mapM_
    (\(serial, expected, label) ->
      assert (encodeTicketSerialV1 serial == Just (bytes expected)) label)
    vectors
  assert (encodeTicketSerialV1 (-1) == Nothing) "reject negative serial"
  assert (encodeTicketSerialV1 (ticketSerialV1Max + 1) == Nothing) "reject serial above max"
  assert (encodeTicketSerialV1 0 /= encodeTicketSerialV1 256) "serial 256 does not alias serial 0"
  assert (encodeTicketSerialV1 1 /= encodeTicketSerialV1 257) "serial 257 does not alias serial 1"
  putStrLn "ALL TICKET SERIAL V1 CANDIDATE TESTS PASSED"
