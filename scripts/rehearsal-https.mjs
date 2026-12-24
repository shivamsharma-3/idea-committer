// Started only by local-journey.py with a disposable database and no service credentials.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { rehearsal, stagingIssues } from '../src/lib/staging-policy.mjs';

const e = process.env;
if (!rehearsal(e) || stagingIssues(e).length || e.IDEA_LOCAL_CAPTURE_MAIL !== '1') {
  throw new Error('Expected isolated staging rehearsal');
}
const host = '127.0.0.1';
const port = Number(new URL(e.APP_URL).port);
const original = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const target = new URL(input.url ?? input);
  if (target.hostname !== host) throw new Error('External requests disabled');
  return original(input, { ...options, redirect: 'error' });
};

// In-memory self-signed certificate. Never install a CA or write a key to disk.
const pem = execFileSync(
  'pwsh.exe',
  [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `
  $ErrorActionPreference = 'Stop'
  $rsa = [System.Security.Cryptography.RSA]::Create(2048)
  $request = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
    'CN=localhost', $rsa, [System.Security.Cryptography.HashAlgorithmName]::SHA256,
    [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
  $names = [System.Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
  $names.AddIpAddress([System.Net.IPAddress]::Loopback)
  $request.CertificateExtensions.Add($names.Build())
  $cert = $request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-1), [DateTimeOffset]::UtcNow.AddMinutes(20))
  $cert.ExportCertificatePem()
  $rsa.ExportPkcs8PrivateKeyPem()
`,
  ],
  { encoding: 'utf8', windowsHide: true },
);
const next = (await import('next')).default;
const app = next({ dev: false, hostname: host, port });
await app.prepare();
const handle = app.getRequestHandler();
createServer({ key: pem, cert: pem }, (req, res) => {
  req.headers['x-forwarded-proto'] = 'https';
  handle(req, res);
}).listen(port, host);
