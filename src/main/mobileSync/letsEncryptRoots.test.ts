import { X509Certificate } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  ISRG_ROOT_X1_PEM,
  ISRG_ROOT_X1_SHA256,
  ISRG_ROOT_X2_PEM,
  ISRG_ROOT_X2_SHA256,
  LETS_ENCRYPT_ROOTS_PEM
} from './letsEncryptRoots'

const fp = (pem: string) => new X509Certificate(pem).fingerprint256.replace(/:/g, '')

describe("bundled Let's Encrypt roots", () => {
  it('match the published SHA-256 fingerprints and are self-signed CA roots', () => {
    for (const [pem, want, cn] of [
      [ISRG_ROOT_X1_PEM, ISRG_ROOT_X1_SHA256, 'ISRG Root X1'],
      [ISRG_ROOT_X2_PEM, ISRG_ROOT_X2_SHA256, 'ISRG Root X2']
    ] as const) {
      const cert = new X509Certificate(pem)
      expect(fp(pem)).toBe(want)
      expect(cert.subject).toContain(`CN=${cn}`)
      expect(cert.subject).toBe(cert.issuer)
      expect(cert.ca).toBe(true)
    }
    expect(LETS_ENCRYPT_ROOTS_PEM.match(/BEGIN CERTIFICATE/g)).toHaveLength(2)
  })
})
