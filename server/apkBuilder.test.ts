import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { validateApkBuffer } from './apkBuilder';

async function buildArchive(entries: Record<string, Buffer | string>, trailingMarker?: Buffer): Promise<Buffer> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(entries)) {
    zip.file(name, content);
  }
  const base = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
  return trailingMarker ? Buffer.concat([base, trailingMarker]) : base;
}

test('validateApkBuffer rejects undersized and non-ZIP buffers', async () => {
  const tiny = await validateApkBuffer(Buffer.from('not an apk'));
  assert.equal(tiny.valid, false);
  assert.match(tiny.reason || '', /too small/i);

  const nonZip = await validateApkBuffer(Buffer.alloc(2048, 0x41));
  assert.equal(nonZip.valid, false);
  assert.match(nonZip.reason || '', /archive headers/i);
});

test('validateApkBuffer rejects source ZIP renamed to .apk (missing AndroidManifest.xml)', async () => {
  const sourceZip = await buildArchive({
    'app/src/main/AndroidManifest.xml': Buffer.alloc(1200, 0x20),
    'build.gradle.kts': 'plugins {}',
  });
  const result = await validateApkBuffer(sourceZip);
  assert.equal(result.valid, false);
  assert.equal(result.hasManifest, false);
  assert.match(result.reason || '', /AndroidManifest\.xml/i);
});

test('validateApkBuffer rejects archive missing compiled classes.dex', async () => {
  const noDex = await buildArchive({
    'AndroidManifest.xml': Buffer.alloc(1200, 0x01),
    'META-INF/CERT.RSA': Buffer.alloc(128, 0x02),
  });
  const result = await validateApkBuffer(noDex);
  assert.equal(result.valid, false);
  assert.equal(result.hasManifest, true);
  assert.equal(result.hasDex, false);
  assert.match(result.reason || '', /classes\.dex/i);
});

test('validateApkBuffer rejects unsigned APK lacking v1 META-INF or v2/v3 signing block', async () => {
  const unsigned = await buildArchive({
    'AndroidManifest.xml': Buffer.alloc(800, 0x01),
    'classes.dex': Buffer.alloc(800, 0x03),
  });
  const result = await validateApkBuffer(unsigned);
  assert.equal(result.valid, false);
  assert.equal(result.hasManifest, true);
  assert.equal(result.hasDex, true);
  assert.equal(result.hasSignatureBlock, false);
  assert.match(result.reason || '', /unsigned/i);
});

test('validateApkBuffer accepts structurally valid v1-signed and v2-signed APK buffers', async () => {
  const v1 = await buildArchive({
    'AndroidManifest.xml': Buffer.alloc(800, 0x01),
    'classes.dex': Buffer.alloc(800, 0x03),
    'META-INF/CERT.RSA': Buffer.alloc(128, 0x04),
  });
  const resV1 = await validateApkBuffer(v1);
  assert.equal(resV1.valid, true);
  assert.equal(resV1.hasSignatureBlock, true);
  assert.equal(resV1.sha256Checksum.length, 64);

  const v2 = await buildArchive(
    {
      'AndroidManifest.xml': Buffer.alloc(800, 0x01),
      'classes.dex': Buffer.alloc(800, 0x03),
    },
    Buffer.from('APK Sig Block 42', 'ascii')
  );
  const resV2 = await validateApkBuffer(v2);
  assert.equal(resV2.valid, true);
  assert.equal(resV2.hasSignatureBlock, true);
});
