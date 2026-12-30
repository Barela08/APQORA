import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  buildBrandedEmail,
  consumeVerificationToken,
  createVerificationToken,
  escapeHtml,
  getEffectiveSmtpConfig,
  getPublicSmtpStatus,
  isUserSmtpVerified,
  parseFromAddress,
  saveSmtpSettings,
} from './mailer';

function withTempDataDir(fn: () => void) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apqora-mailer-test-'));
  const prev = process.env.APQORA_DATA_DIR;
  process.env.APQORA_DATA_DIR = tmpDir;
  try {
    fn();
  } finally {
    if (prev === undefined) {
      delete process.env.APQORA_DATA_DIR;
    } else {
      process.env.APQORA_DATA_DIR = prev;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test('escapeHtml neutralizes HTML injection tags and quotes', () => {
  const escaped = escapeHtml(`<script>alert("xss")</script> & 'test'`);
  assert.equal(
    escaped,
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;'
  );
});

test('buildBrandedEmail escapes untrusted body text and blocks javascript: URLs', () => {
  const result = buildBrandedEmail({
    heading: 'Hello <b>User</b>',
    bodyText: '<img src=x onerror=alert(1)>\nLine 2',
    actionLabel: 'Click',
    actionUrl: 'javascript:alert(1)',
  });
  assert.ok(!result.html.includes('<img src=x'));
  assert.ok(result.html.includes('&lt;img src=x'));
  assert.ok(!result.html.includes('javascript:alert(1)'));
  assert.ok(result.html.includes('HackifyPro'));
});

test('getPublicSmtpStatus never exposes saved SMTP password and preserves it on blank update', () => {
  withTempDataDir(() => {
    const saved = saveSmtpSettings(
      {
        host: 'smtp.example.com',
        port: 465,
        secure: true,
        user: 'noreply@example.com',
        password: 'super-secret-value',
        fromEmail: 'noreply@example.com',
        fromName: 'APQORA Mail',
      },
      'admin@hackifypro.com'
    );

    assert.equal(saved.configured, true);
    assert.equal(saved.hasPassword, true);
    assert.equal(saved.source, 'admin_panel');
    assert.equal('password' in saved, false);

    // Updating host with blank password preserves existing password
    const updated = saveSmtpSettings(
      {
        host: 'smtp2.example.com',
        port: 587,
        secure: false,
        user: 'noreply@example.com',
        password: '',
        fromEmail: 'noreply@example.com',
        fromName: 'APQORA Mail',
      },
      'admin@hackifypro.com'
    );
    assert.equal(updated.host, 'smtp2.example.com');
    assert.equal(updated.hasPassword, true);
    assert.equal(updated.configured, true);

    const status = getPublicSmtpStatus();
    assert.equal('password' in status, false);
    assert.equal(status.hasPassword, true);
  });
});

test('verification tokens are single-use and mark the user as SMTP-verified', () => {
  withTempDataDir(() => {
    assert.equal(isUserSmtpVerified('user_123'), false);
    const { rawToken } = createVerificationToken('user_123', 'user@example.com');

    // First consumption succeeds
    const first = consumeVerificationToken(rawToken);
    assert.equal(first.ok, true);
    assert.equal(first.uid, 'user_123');
    assert.equal(first.email, 'user@example.com');
    assert.equal(isUserSmtpVerified('user_123'), true);

    // Second consumption fails (single-use)
    const second = consumeVerificationToken(rawToken);
    assert.equal(second.ok, false);

    // Bad format rejected
    const bad = consumeVerificationToken('short');
    assert.equal(bad.ok, false);
  });
});

test('parseFromAddress handles quoted Name <email> and plain emails', () => {
  assert.deepEqual(parseFromAddress('"HackifyPro Alert" <hackifypro@gmail.com>', 'fallback@example.com'), {
    fromEmail: 'hackifypro@gmail.com',
    fromName: 'HackifyPro Alert',
  });
  assert.deepEqual(parseFromAddress('"APQORA <hackifypro@gmail.com>"', 'fallback@example.com'), {
    fromEmail: 'hackifypro@gmail.com',
    fromName: 'APQORA',
  });
  assert.deepEqual(parseFromAddress('no-reply@hackifypro.com', 'fallback@example.com', 'APQORA'), {
    fromEmail: 'no-reply@hackifypro.com',
    fromName: 'APQORA',
  });
});

test('getEffectiveSmtpConfig parses SMTP_PASS, quoted SMTP_FROM, and fixes port 465 secure flag', () => {
  withTempDataDir(() => {
    const keys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_PASSWORD', 'SMTP_FROM'];
    const backup: Record<string, string | undefined> = {};
    for (const k of keys) backup[k] = process.env[k];
    try {
      process.env.SMTP_HOST = 'smtp.gmail.com';
      process.env.SMTP_PORT = '465';
      process.env.SMTP_SECURE = 'false';
      process.env.SMTP_USER = 'hackifypro@gmail.com';
      delete process.env.SMTP_PASSWORD;
      process.env.SMTP_PASS = 'abcd efgh ijkl mnop';
      process.env.SMTP_FROM = '"APQORA <hackifypro@gmail.com>"';

      const cfg = getEffectiveSmtpConfig();
      assert.equal(cfg.configured, true);
      assert.equal(cfg.source, 'env');
      assert.equal(cfg.port, 465);
      assert.equal(cfg.secure, true);
      assert.equal(cfg.fromName, 'APQORA');
      assert.equal(cfg.fromEmail, 'hackifypro@gmail.com');
    } finally {
      for (const k of keys) {
        if (backup[k] === undefined) delete process.env[k];
        else process.env[k] = backup[k];
      }
    }
  });
});
