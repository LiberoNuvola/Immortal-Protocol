import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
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
      assert.deepEqual(encodeTicketSerial(counter), {
        tokenNameAscii,
        tokenNameHex,
      })
    })
  }

  it('rejects negative serials', () => {
    assert.throws(() => encodeTicketSerial(-1), RangeError)
  })

  it('rejects fractional serials', () => {
    assert.throws(() => encodeTicketSerial(1.5), RangeError)
  })

  it('rejects the terminal safe Counter value because it cannot advance safely', () => {
    assert.throws(() => encodeTicketSerial(Number.MAX_SAFE_INTEGER), RangeError)
  })

  it('rejects values beyond the JavaScript safe integer range', () => {
    assert.throws(() => encodeTicketSerial(Number.MAX_SAFE_INTEGER + 1), RangeError)
    assert.throws(() => encodeTicketSerial(Number.POSITIVE_INFINITY), RangeError)
    assert.throws(() => encodeTicketSerial(Number.NaN), RangeError)
  })
})
