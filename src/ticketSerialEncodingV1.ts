/**
 * Candidate v1 ticket serial encoder for design/test purposes only.
 *
 * The production mint path does not call this helper yet.
 */
export const TICKET_SERIAL_V1_BYTES = 7
export const TICKET_SERIAL_V1_MAX = Number.MAX_SAFE_INTEGER

export function encodeTicketSerialV1(serial: number): Uint8Array {
  if (!Number.isSafeInteger(serial) || serial < 0) {
    throw new RangeError('Ticket serial must be a non-negative safe integer')
  }

  let remaining = BigInt(serial)
  const bytes = new Uint8Array(TICKET_SERIAL_V1_BYTES)

  for (let index = TICKET_SERIAL_V1_BYTES - 1; index >= 0; index -= 1) {
    bytes[index] = Number(remaining & 0xffn)
    remaining >>= 8n
  }

  if (remaining !== 0n) {
    throw new RangeError('Ticket serial exceeds the v1 seven-byte range')
  }

  return bytes
}

export function ticketSerialHexV1(serial: number): string {
  return Array.from(encodeTicketSerialV1(serial))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
}
