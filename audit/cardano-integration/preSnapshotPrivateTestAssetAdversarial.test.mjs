import test from 'node:test'
import assert from 'node:assert/strict'

import {
  inspectShelleyAddressBytes,
  validateM1BBurnDistribution
} from './preSnapshotPrivateTestAssetAdversarial.mjs'

test('decodes base key/key address credentials and keeps payment separate from stake', () => {
  const bytes = Buffer.concat([Buffer.from([0x00]), Buffer.alloc(56, 0x11)]).toString('hex')
  const result = inspectShelleyAddressBytes(bytes)
  assert.equal(result.addressType, 0)
  assert.equal(result.paymentCredentialType, 'key')
  assert.equal(result.stakeCredentialType, 'key')
  assert.equal(result.paymentCredentialHex, '11'.repeat(28))
  assert.equal(result.stakeCredentialHex, '11'.repeat(28))
})

test('recognizes script-payment base and enterprise addresses', () => {
  const scriptBase = Buffer.concat([Buffer.from([0x30]), Buffer.alloc(56, 0x22)]).toString('hex')
  const scriptEnterprise = Buffer.concat([Buffer.from([0x70]), Buffer.alloc(28, 0x33)]).toString('hex')
  assert.equal(inspectShelleyAddressBytes(scriptBase).paymentCredentialType, 'script')
  assert.equal(inspectShelleyAddressBytes(scriptBase).stakeCredentialType, 'script')
  const enterprise = inspectShelleyAddressBytes(scriptEnterprise)
  assert.equal(enterprise.addressType, 7)
  assert.equal(enterprise.paymentCredentialType, 'script')
  assert.equal(enterprise.stakeCredentialHex, null)
})

test('rejects pointer, reward, malformed and truncated addresses for this fixture profile', () => {
  for (const type of [4, 5, 8, 14, 15]) {
    const bytes = Buffer.concat([Buffer.from([type << 4]), Buffer.alloc(60, 0x44)]).toString('hex')
    assert.throws(() => inspectShelleyAddressBytes(bytes))
  }
  assert.throws(() => inspectShelleyAddressBytes('zz'))
  assert.throws(() => inspectShelleyAddressBytes(Buffer.concat([Buffer.from([0x00]), Buffer.alloc(28, 0x11)]).toString('hex')))
})

test('accepts exact post-burn distribution and total of 95', () => {
  const observed = [
    { role: 'source', totalQuantity: '20', utxoCount: 1, quantities: ['20'] },
    { role: 'holder-a', totalQuantity: '30', utxoCount: 2, quantities: ['20', '10'] },
    { role: 'holder-b', totalQuantity: '35', utxoCount: 1, quantities: ['35'] },
    { role: 'script', totalQuantity: '10', utxoCount: 1, quantities: ['10'] }
  ]
  const result = validateM1BBurnDistribution(observed)
  assert.equal(result.status, 'PASS')
  assert.equal(result.totalQuantity, '95')
  assert.equal(result.totalBurned, '5')
  assert.equal(result.utxoCount, 5)
})

test('rejects missing holders, false balances and duplicate burn roles', () => {
  const baseline = [
    { role: 'source', totalQuantity: '20', utxoCount: 1, quantities: ['20'] },
    { role: 'holder-a', totalQuantity: '30', utxoCount: 2, quantities: ['10', '20'] },
    { role: 'holder-b', totalQuantity: '35', utxoCount: 1, quantities: ['35'] },
    { role: 'script', totalQuantity: '10', utxoCount: 1, quantities: ['10'] }
  ]
  assert.throws(() => validateM1BBurnDistribution(baseline.slice(0, 3)))
  assert.throws(() => validateM1BBurnDistribution([
    ...baseline.slice(0, 3),
    { ...baseline[3], totalQuantity: '11' }
  ]))
  assert.throws(() => validateM1BBurnDistribution([
    baseline[0], baseline[1], baseline[2], baseline[2]
  ]))
})
