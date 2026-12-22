import { integerToBytes, toHex } from './beacon'

/**
 * Highest PRE-RICH serial that can be issued while leaving n + 1
 * representable as a JavaScript safe integer in the Counter continuation.
 */
export const MAX_TICKET_SERIAL = Number.MAX_SAFE_INTEGER - 1

export type TicketSerialIdentity = {
  tokenNameAscii: string
  tokenNameHex: string
}

/**
 * Derive the canonical decimal-ASCII asset name shared with Plutus
 * Beacon.integerToBytes. Reject values that cannot safely advance the Counter.
 */
export function encodeTicketSerial(counter: number): TicketSerialIdentity {
  if (
    !Number.isSafeInteger(counter) ||
    counter < 0 ||
    counter > MAX_TICKET_SERIAL
  ) {
    throw new RangeError(
      `Ticket serial must be an integer between 0 and ${MAX_TICKET_SERIAL}`,
    )
  }

  const bytes = integerToBytes(counter)
  if (bytes.byteLength === 0 || bytes.byteLength > 32) {
    throw new RangeError('Ticket serial name must contain 1–32 bytes')
  }

  return {
    tokenNameAscii: new TextDecoder().decode(bytes),
    tokenNameHex: toHex(bytes),
  }
}
