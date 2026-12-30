import { X509Certificate, createHash, createPublicKey } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { PassThrough, duplexPair } from 'node:stream';
import tls from 'node:tls';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const https = require('node:https') as typeof import('node:https');
const {
  fetchGetWithinPage,
  fetchPost,
} = require('israeli-bank-scrapers-core/lib/helpers/fetch.js');
const {
  ONE_ZERO_CLIENT_CERT,
} = require('israeli-bank-scrapers-core/lib/scrapers/one-zero-client-cert.js');
const OneZeroScraper = require('israeli-bank-scrapers-core/lib/scrapers/one-zero.js').default;
const { ScraperErrorTypes } = require('israeli-bank-scrapers-core/lib/scrapers/errors.js');

const ANDROID_CONSCRYPT_JA4 = 't13d1513h1_8daaf6152771_eca864cca44a';

function isGrease(value: number): boolean {
  return (value & 0x0f0f) === 0x0a0a && value >> 8 === (value & 0xff);
}

function hex4(value: number): string {
  return value.toString(16).padStart(4, '0');
}

function sha256Prefix12(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 12);
}

function computeJa4(clientHelloRecord: Buffer): string {
  let offset = 5 + 4 + 2 + 32;
  offset += 1 + clientHelloRecord[offset];
  const cipherSuitesLen = clientHelloRecord.readUInt16BE(offset);
  offset += 2;
  const ciphers: number[] = [];
  for (let i = 0; i < cipherSuitesLen; i += 2) {
    const cipher = clientHelloRecord.readUInt16BE(offset + i);
    if (!isGrease(cipher)) ciphers.push(cipher);
  }
  offset += cipherSuitesLen;
  offset += 1 + clientHelloRecord[offset];
  const extEnd = offset + 2 + clientHelloRecord.readUInt16BE(offset);
  offset += 2;

  const exts: number[] = [];
  const sigalgs: number[] = [];
  let alpn = '';
  let maxVersion = 0;
  let hasSni = false;
  while (offset < extEnd) {
    const type = clientHelloRecord.readUInt16BE(offset);
    const len = clientHelloRecord.readUInt16BE(offset + 2);
    const data = clientHelloRecord.subarray(offset + 4, offset + 4 + len);
    if (!isGrease(type)) exts.push(type);
    if (type === 0x0000) hasSni = true;
    if (type === 0x000d) {
      for (let i = 2; i < 2 + data.readUInt16BE(0); i += 2) {
        sigalgs.push(data.readUInt16BE(i));
      }
    }
    if (type === 0x0010) alpn = data.subarray(3, 3 + data[2]).toString();
    if (type === 0x002b) {
      for (let i = 1; i < 1 + data[0]; i += 2) {
        const version = data.readUInt16BE(i);
        if (!isGrease(version)) maxVersion = Math.max(maxVersion, version);
      }
    }
    offset += 4 + len;
  }

  const versionCode = maxVersion === 0x0304 ? '13' : maxVersion === 0x0303 ? '12' : '00';
  const a = `t${versionCode}${hasSni ? 'd' : 'i'}${String(ciphers.length).padStart(2, '0')}${String(exts.length).padStart(2, '0')}${alpn ? `${alpn[0]}${alpn.at(-1)}` : '00'}`;
  const b = sha256Prefix12(ciphers.map(hex4).sort().join(','));
  const extStr = exts
    .filter((ext) => ext !== 0x0000 && ext !== 0x0010)
    .map(hex4)
    .sort()
    .join(',');
  const c = sha256Prefix12(sigalgs.length ? `${extStr}_${sigalgs.map(hex4).join(',')}` : extStr);
  return `${a}_${b}_${c}`;
}

function captureClientHelloJa4(tlsOptions: tls.ConnectionOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const [clientSocket, serverSocket] = duplexPair();
    serverSocket.once('data', (chunk: Buffer) => {
      try {
        resolve(computeJa4(chunk));
      } catch (err) {
        reject(err);
      } finally {
        tlsSocket.destroy();
        clientSocket.destroy();
        serverSocket.destroy();
      }
    });
    const tlsSocket = tls.connect({
      ...tlsOptions,
      servername: 'identity.tfd-bank.com',
      socket: clientSocket,
    });
    tlsSocket.on('error', () => {});
  });
}

function mockHttpsJsonResponse(status: number, body: string) {
  const capturedUrls: string[] = [];
  let capturedOptions: Record<string, unknown> = {};
  const spy = vi.spyOn(https, 'request').mockImplementation(((
    url: string | URL,
    options: Record<string, unknown>,
    callback?: (res: PassThrough & { statusCode: number }) => void,
  ) => {
    capturedUrls.push(String(url));
    capturedOptions = options;
    const response = Object.assign(new PassThrough(), { statusCode: status });
    const request = Object.assign(new EventEmitter(), {
      setTimeout: () => request,
      destroy: () => request,
      end: () => {
        callback?.(response);
        response.end(body);
      },
    });
    return request as unknown as ReturnType<typeof https.request>;
  }) as unknown as typeof https.request);
  return {
    spy,
    getUrls: () => capturedUrls,
    getOptions: () => capturedOptions,
  };
}

describe('scraper patch', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('falls back to navigation when an in-page request is intercepted', async () => {
    const page = {
      evaluate: vi.fn().mockRejectedValue(new Error('fetch intercepted')),
      goto: vi.fn().mockResolvedValue({
        status: () => 200,
        text: async () => '{"ok":true}',
      }),
    };

    await expect(fetchGetWithinPage(page, 'https://example.test/data')).resolves.toEqual({
      ok: true,
    });
    expect(page.goto).toHaveBeenCalledOnce();
  });

  it('sends OneZero mTLS requests with the Android Conscrypt JA4, User-Agent, and valid client cert', async () => {
    const cert = new X509Certificate(ONE_ZERO_CLIENT_CERT.cert);
    expect(cert.subject).toContain('CN=OneZero');
    expect(createPublicKey(ONE_ZERO_CLIENT_CERT.key).export({ type: 'spki', format: 'pem' })).toBe(
      cert.publicKey.export({ type: 'spki', format: 'pem' }),
    );

    const mock = mockHttpsJsonResponse(
      200,
      '{"resultData":{"deviceToken":"tok","otpContext":"ctx"}}',
    );
    const scraper = new OneZeroScraper({ companyId: 'oneZero', startDate: new Date() });
    await expect(scraper.triggerTwoFactorAuth('+972501234567')).resolves.toEqual({ success: true });

    expect(mock.getUrls()).toEqual([
      'https://identity.tfd-bank.com/v1/devices/token',
      'https://identity.tfd-bank.com/v1/otp/prepare',
    ]);
    const options = mock.getOptions();
    expect((options.headers as Record<string, string>)['User-Agent']).toContain('ONEZEROIL/');
    expect(options.cert).toBe(ONE_ZERO_CLIENT_CERT.cert);
    expect(options.key).toBe(ONE_ZERO_CLIENT_CERT.key);

    const ja4 = await captureClientHelloJa4(options as tls.ConnectionOptions);
    expect(ja4).toBe(ANDROID_CONSCRYPT_JA4);
  });

  it('selects BoringSSL-compatible TLS options when running inside Electron', async () => {
    const originalElectron = process.versions.electron;
    Object.defineProperty(process.versions, 'electron', {
      value: '44.10.0',
      configurable: true,
    });
    try {
      const mock = mockHttpsJsonResponse(200, '{"ok":true}');
      await expect(
        fetchPost('https://identity.tfd-bank.com/v1/devices/token', {}, {}, ONE_ZERO_CLIENT_CERT),
      ).resolves.toEqual({ ok: true });

      const options = mock.getOptions();
      expect(options.ciphers).not.toContain('@SECLEVEL=0');
      expect(options.ciphers).not.toContain('TLS_AES_');
      expect(options.sigalgs).toBeUndefined();
      expect(options.secureOptions).toBeUndefined();
      expect(options.ALPNProtocols).toEqual(['http/1.1']);
      expect(options.requestOCSP).toBe(true);
    } finally {
      if (originalElectron === undefined) {
        delete (process.versions as Record<string, string | undefined>).electron;
      } else {
        Object.defineProperty(process.versions, 'electron', {
          value: originalElectron,
          configurable: true,
        });
      }
    }
  });

  it('includes status code and URL on non-JSON mTLS responses and maps OneZero auth errors', async () => {
    mockHttpsJsonResponse(403, '<!DOCTYPE html>');
    await expect(
      fetchPost('https://identity.tfd-bank.com/v1/devices/token', {}, {}, ONE_ZERO_CLIENT_CERT),
    ).rejects.toThrow(
      'status code 403 and a non-JSON body, url: https://identity.tfd-bank.com/v1/devices/token',
    );

    vi.restoreAllMocks();
    mockHttpsJsonResponse(200, '{"errorResponse":{"type":"ErrorPassLocked"}}');
    const scraper = new OneZeroScraper({ companyId: 'oneZero', startDate: new Date() });
    await expect(
      scraper.login({
        email: 'synthetic@example.test',
        password: 'synthetic-password',
        idToken: 'saved-token',
      }),
    ).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.AccountBlocked,
      errorMessage: 'ErrorPassLocked',
    });
  });
});
