import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { type InstallSealer } from 'eigen-sdk/official'
import { signHubRequest, verifyHubRequest } from 'eigen-sdk/official/hub-signing'
import { generateInstallKey, SEAL_PURPOSE, sealedInstallKeyStore } from './identity'

/** The host's sealer (src/lib/module-host/official-sdk.ts) in miniature: AES-256-GCM under sha256(`${purpose}:${master}`). */
const sealerFor = (master: string) => (): InstallSealer => {
  if (!master.trim()) throw new Error(`TENANT_MASTER_KEY is required to seal ${SEAL_PURPOSE}`)
  const key = createHash('sha256').update(`${SEAL_PURPOSE}:${master.trim()}`, 'utf8').digest()
  return {
    seal: (plaintext, aad) => {
      const iv = randomBytes(12)
      const c = createCipheriv('aes-256-gcm', key, iv)
      c.setAAD(Buffer.from(aad, 'utf8'))
      const data = Buffer.concat([c.update(plaintext, 'utf8'), c.final()])
      return JSON.stringify({ v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') })
    },
    open: (sealed, aad) => {
      const p = JSON.parse(sealed) as { iv: string; tag: string; data: string }
      const d = createDecipheriv('aes-256-gcm', key, Buffer.from(p.iv, 'base64'))
      d.setAAD(Buffer.from(aad, 'utf8'))
      d.setAuthTag(Buffer.from(p.tag, 'base64'))
      return Buffer.concat([d.update(Buffer.from(p.data, 'base64')), d.final()]).toString('utf8')
    },
  }
}

const dirs: string[] = []
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true })
})
const tmp = async () => {
  const d = await mkdtemp(join(tmpdir(), 'ee-contribute-key-'))
  dirs.push(d)
  return join(d, 'company-keys')
}

describe('install identity', () => {
  it('makes a random install id and an Ed25519 key the contract signs and verifies with', () => {
    const k = generateInstallKey()
    expect(k.installId).toMatch(/^[0-9a-f-]{36}$/)
    expect(generateInstallKey().installId).not.toBe(k.installId)
    const headers = signHubRequest({ method: 'PUT', path: '/x', body: '{}', installId: k.installId, privateKey: k.privateKey, now: 1000 })
    expect(verifyHubRequest({ method: 'PUT', path: '/x', body: '{}', headers, publicKey: k.publicKey, now: 1000 })).toEqual({ ok: true, installId: k.installId })
  })

  it('seals the key on disk: round trip, never in clear, wrong master key fails, a different key is refused', async () => {
    const dir = await tmp()
    const store = sealedInstallKeyStore(dir, sealerFor('master-1'))
    expect(await store.load()).toBeNull()
    const k = generateInstallKey()
    await store.save(k)
    expect(await store.load()).toEqual(k)
    const onDisk = await readFile(join(dir, 'contribute-install.sealed'), 'utf8')
    expect(onDisk).not.toContain(k.privateKey)
    expect(onDisk).not.toContain(k.installId)
    await store.save(k)
    await expect(store.save(generateInstallKey())).rejects.toThrow(/refusing to replace/)
    await expect(sealedInstallKeyStore(dir, sealerFor('master-2')).load()).rejects.toThrow()
    expect(() => sealedInstallKeyStore(dir, sealerFor(' ')).load()).rejects.toThrow(/TENANT_MASTER_KEY/)
  })
})
