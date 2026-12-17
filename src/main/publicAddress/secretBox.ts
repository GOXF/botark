import { safeStorage } from 'electron'

/** GOXF #122：加密小段密钥（ngrok authtoken、路径密钥）。系统钥匙串不可用时 available=false，调用方只放内存。 */
export interface SecretBox {
  available(): Promise<boolean>
  encrypt(plain: string): Promise<string>
  decrypt(enc: string): Promise<string | null>
}

export const safeStorageBox: SecretBox = {
  async available() {
    try {
      return await safeStorage.isAsyncEncryptionAvailable()
    } catch {
      return false
    }
  },
  async encrypt(plain) {
    return (await safeStorage.encryptStringAsync(plain)).toString('base64')
  },
  async decrypt(enc) {
    try {
      if (!(await safeStorage.isAsyncEncryptionAvailable())) return null
      return (await safeStorage.decryptStringAsync(Buffer.from(enc, 'base64'))).result
    } catch {
      return null
    }
  }
}
