import { integerToBytes, toHex } from './beacon'

/**
 * The on-chain MintPolicy must leave room for the Counter continuation n + 1.
 * The current TypeScript Counter decoder intentionally uses safe JS integers.
 */
export const MAX_TICKET_SERIAL = Number.MAX_SAFE_INTEGER - 1

export type TicketSerialIdentity = {
  tokenNameAscii: string
  tokenNameHex: string
}

/**
 * Derive the canonical PRE-RICH ticket asset name from the Counter serial.
 * Both fields are sourced from the same decimal UTF-8/ASCII byte sequence
 * used by Plutus Beacon.integerToBytes.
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
