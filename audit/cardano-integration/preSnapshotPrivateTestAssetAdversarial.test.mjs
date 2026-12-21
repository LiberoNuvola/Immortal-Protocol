import test from 'node:test'
import assert from 'node:assert/strict'

import {
  inspectShelleyAddressBytes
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
