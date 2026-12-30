import path from 'node:path';

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toRelativeFile(rawFile) {
  if (!rawFile) return '';
  const rel = path.relative(process.cwd(), rawFile).replace(/\\/g, '/');
  return rel.startsWith('.') ? rel : `./${rel}`;
}

export default async function* nodeJunitReporter(source) {
  const cases = [];
  let failures = 0;
  let skipped = 0;
  let totalTime = 0;

  for await (const event of source) {
    if (event.type !== 'test:pass' && event.type !== 'test:fail') continue;
    const data = event.data || {};
    // Skip synthetic file-level wrapper events emitted by node:test
    if (!data.file || data.details?.type === 'suite') continue;
    if (data.nesting === 0 && data.name === data.file) continue;

    const relFile = toRelativeFile(data.file);
    const durationSec = ((data.details?.duration_ms || 0) / 1000).toFixed(6);
    totalTime += Number(durationSec);
    const isSkipped = Boolean(data.skip || data.todo);
    const isFailure = event.type === 'test:fail' && !isSkipped;
    if (isSkipped) skipped += 1;
    if (isFailure) failures += 1;

    const err = data.details?.error;
    const errMsg = err?.message || err?.cause?.message || (err ? String(err) : 'Test failed');
    const errStack = err?.stack || errMsg;

    cases.push({
      file: relFile,
      classname: relFile.replace(/^\.\//, ''),
      name: data.name || 'unnamed test',
      time: durationSec,
      skipped: isSkipped,
      failure: isFailure ? { message: errMsg, body: errStack } : null,
    });
  }

  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<testsuites tests="${cases.length}" failures="${failures}" skipped="${skipped}" time="${totalTime.toFixed(6)}">`,
    `  <testsuite name="ci tests" tests="${cases.length}" failures="${failures}" skipped="${skipped}" time="${totalTime.toFixed(6)}">`,
  ];

  for (const tc of cases) {
    const attrs = `name="${escapeXml(tc.name)}" classname="${escapeXml(tc.classname)}" file="${escapeXml(tc.file)}" time="${tc.time}"`;
    if (tc.skipped) {
      lines.push(`    <testcase ${attrs}><skipped/></testcase>`);
    } else if (tc.failure) {
      lines.push(
        `    <testcase ${attrs}><failure message="${escapeXml(tc.failure.message)}">${escapeXml(tc.failure.body)}</failure></testcase>`
      );
    } else {
      lines.push(`    <testcase ${attrs}/>`);
    }
  }

  lines.push('  </testsuite>');
  lines.push('</testsuites>');
  yield `${lines.join('\n')}\n`;
}
