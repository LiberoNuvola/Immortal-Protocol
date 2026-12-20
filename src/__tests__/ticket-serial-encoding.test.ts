import { describe, it, expect } from 'vitest'
import { encodeTicketSerial, MAX_TICKET_SERIAL } from '../ticketIdentity'

const vectors: Array<[number, string, string]> = [
  [0, '0', '30'],
  [1, '1', '31'],
  [9, '9', '39'],
  [10, '10', '3130'],
  [99, '99', '3939'],
  [100, '100', '313030'],
  [255, '255', '323535'],
  [256, '256', '323536'],
  [257, '257', '323537'],
  [999, '999', '393939'],
  [1000, '1000', '31303030'],
  [MAX_TICKET_SERIAL, '9007199254740990', '39303037313939323534373430393930'],
]

describe('PRE-RICH canonical ticket serial encoding', () => {
  for (const [counter, tokenNameAscii, tokenNameHex] of vectors) {
    it(`encodes Counter ${counter} as decimal ASCII`, () => {
      expect(encodeTicketSerial(counter)).toEqual({
        tokenNameAscii,
        tokenNameHex,
      })
    })
  }

  it('rejects negative serials', () => {
    expect(() => encodeTicketSerial(-1)).toThrow(RangeError)
  })

  it('rejects non-integer serials', () => {
    expect(() => encodeTicketSerial(1.5)).toThrow(RangeError)
  })

  it('rejects the terminal unsafe Counter value', () => {
    expect(() => encodeTicketSerial(Number.MAX_SAFE_INTEGER)).toThrow(RangeError)
    expect(() => encodeTicketSerial(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError)
  })
})
