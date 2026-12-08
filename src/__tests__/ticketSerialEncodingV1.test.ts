import { describe, expect, it } from 'vitest'
import {
  TICKET_SERIAL_V1_BYTES,
  TICKET_SERIAL_V1_MAX,
  encodeTicketSerialV1,
  ticketSerialHexV1,
} from '../ticketSerialEncodingV1'

const vectors: Array<[number, string]> = [
  [0, '00000000000000'],
  [1, '00000000000001'],
  [9, '00000000000009'],
  [10, '0000000000000a'],
  [255, '000000000000ff'],
  [256, '00000000000100'],
  [257, '00000000000101'],
  [65_535, '0000000000ffff'],
  [TICKET_SERIAL_V1_MAX, '1fffffffffffff'],
]

describe('PRE-RICH ticket serial encoding v1 — candidate only', () => {
  it.each(vectors)('encodes serial %s as the exact seven-byte vector', (serial, expected) => {
    const bytes = encodeTicketSerialV1(serial)
    expect(bytes).toHaveLength(TICKET_SERIAL_V1_BYTES)
    expect(ticketSerialHexV1(serial)).toBe(expected)
    expect(Array.from(bytes).map(x => x.toString(16).padStart(2, '0')).join('')).toBe(expected)
  })

  it('does not alias serial 256 to serial 0', () => {
    expect(ticketSerialHexV1(256)).not.toBe(ticketSerialHexV1(0))
  })

  it('does not alias serial 257 to serial 1', () => {
    expect(ticketSerialHexV1(257)).not.toBe(ticketSerialHexV1(1))
  })

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid serial %s',
    serial => expect(() => encodeTicketSerialV1(serial)).toThrow(RangeError),
  )
})
