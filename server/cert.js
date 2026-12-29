// Sertifikat lokal supaya HP petugas bisa memakai kamera dan memasang PWA lewat HTTPS.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import forge from 'node-forge'

const DAY = 24 * 3600_000
const { pki, md } = forge
const serial = () => '00' + randomBytes(15).toString('hex')

export const lanAddresses = () => Object.values(networkInterfaces()).flat()
  .filter((n) => n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.')).map((n) => n.address)

function build({ subject, issuer, publicKey, signKey, days, extensions }) {
  const cert = pki.createCertificate()
  cert.publicKey = publicKey
  cert.serialNumber = serial()
  cert.validity.notBefore = new Date(Date.now() - DAY)
  cert.validity.notAfter = new Date(Date.now() + days * DAY)
  cert.setSubject([{ name: 'commonName', value: subject }])
  cert.setIssuer(issuer ?? cert.subject.attributes)
  cert.setExtensions(extensions)
  cert.sign(signKey, md.sha256.create())
  return cert
}

function loadOrCreateCa(dir) {
  const certFile = join(dir, 'gsc-ca.crt')
  const keyFile = join(dir, 'gsc-ca.key')
  if (existsSync(certFile) && existsSync(keyFile)) {
    const cert = pki.certificateFromPem(readFileSync(certFile, 'utf8'))
    if (cert.validity.notAfter.getTime() > Date.now() + 7 * DAY)
      return { cert, key: pki.privateKeyFromPem(readFileSync(keyFile, 'utf8')) }
  }
  const keys = pki.rsa.generateKeyPair(2048)
  const cert = build({
    subject: 'GSC Booking Pilot Lokal', publicKey: keys.publicKey, signKey: keys.privateKey, days: 365,
    extensions: [
      { name: 'basicConstraints', cA: true, pathLenConstraint: 0, critical: true },
      { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
      { name: 'subjectKeyIdentifier' },
    ],
  })
  writeFileSync(keyFile, pki.privateKeyToPem(keys.privateKey), { mode: 0o600 })
  writeFileSync(certFile, pki.certificateToPem(cert))
  return { cert, key: keys.privateKey }
}

/**
 * Menyiapkan sertifikat server untuk alamat IP laptop saat ini. CA dipakai ulang, jadi HP yang
 * sudah memasang CA tidak perlu memasang lagi ketika IP laptop berubah.
 */
export function ensureCertificates(dir, { force = false } = {}) {
  mkdirSync(dir, { recursive: true })
  const ca = loadOrCreateCa(dir)
  const addresses = lanAddresses()
  const certFile = join(dir, 'server.crt')
  const keyFile = join(dir, 'server.key')
  let current = null
  if (!force && existsSync(certFile) && existsSync(keyFile)) {
    const cert = pki.certificateFromPem(readFileSync(certFile, 'utf8'))
    const covered = cert.getExtension('subjectAltName').altNames.map((a) => a.ip).filter(Boolean)
    const fresh = cert.validity.notAfter.getTime() > Date.now() + 7 * DAY
    if (fresh && ca.cert.verify(cert) && addresses.every((a) => covered.includes(a))) current = cert
  }
  if (!current) {
    const keys = pki.rsa.generateKeyPair(2048)
    const cert = build({
      subject: 'GSC Booking', issuer: ca.cert.subject.attributes, publicKey: keys.publicKey, signKey: ca.key, days: 90,
      extensions: [
        { name: 'basicConstraints', cA: false, critical: true },
        { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
        { name: 'extKeyUsage', serverAuth: true },
        { name: 'subjectAltName', altNames: [
          { type: 2, value: 'localhost' }, ...['127.0.0.1', ...addresses].map((ip) => ({ type: 7, ip }))] },
      ],
    })
    writeFileSync(keyFile, pki.privateKeyToPem(keys.privateKey), { mode: 0o600 })
    writeFileSync(certFile, pki.certificateToPem(cert))
  }
  return { key: readFileSync(keyFile), cert: readFileSync(certFile), caFile: join(dir, 'gsc-ca.crt'), addresses }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { addresses } = ensureCertificates(resolve('certs'), { force: true })
  console.log(`Sertifikat dibuat untuk: localhost, ${addresses.join(', ') || '(tidak ada jaringan)'}`)
}
