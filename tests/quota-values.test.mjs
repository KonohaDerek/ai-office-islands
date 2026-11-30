import assert from 'node:assert/strict';
import test from 'node:test';
import {clampQuotaPercent, finiteQuotaNumber, quotaStatus} from '../server/quota-values.mjs';

test('missing quota numbers remain unknown instead of becoming zero', () => {
  for (const value of [null, undefined, '']) assert.equal(finiteQuotaNumber(value), null);
  assert.equal(clampQuotaPercent(null), null);
  assert.equal(finiteQuotaNumber('0'), 0);
});

test('quota percentages are finite and clamped', () => {
  assert.equal(clampQuotaPercent(-3), 0);
  assert.equal(clampQuotaPercent(140), 100);
  assert.equal(clampQuotaPercent('bad'), null);
});

test('quota status distinguishes unsupported, failed, unknown, and exhausted', () => {
  assert.equal(quotaStatus({supported: false}), 'unsupported');
  assert.equal(quotaStatus({supported: true, quota: {available: false}}), 'failed');
  assert.equal(quotaStatus({supported: true, quota: {available: true, windows: []}}), 'unknown');
  assert.equal(quotaStatus({supported: true, quota: {available: true, windows: [{remainingPercent: null}]}}), 'unknown');
  assert.equal(quotaStatus({supported: true, quota: {available: true, windows: [{remainingPercent: 0}]}}), 'exhausted');
  assert.equal(quotaStatus({supported: true, quota: {available: true, windows: [{remainingPercent: 0}, {remainingPercent: 4}]}}), 'available');
});

test('quota source signatures change when connected or logged-in sources change', async () => {
  const {quotaSourceSignature} = await import('../src/quota-utils.mjs');
  assert.equal(quotaSourceSignature({}, {}), '');
  assert.notEqual(quotaSourceSignature({}, {}), quotaSourceSignature({Grok: {connected: true}}, {}));
  assert.notEqual(quotaSourceSignature({}, {}), quotaSourceSignature({}, {CodexOAuth: {loggedIn: true}}));
});

test('roles never default to the read-only Codex CLI archive runtime', async () => {
  const {initialRoleRuntimeSource, resolveRoleRuntimeSource} = await import('../src/quota-utils.mjs');
  assert.equal(initialRoleRuntimeSource('CodexCLI', {CodexCLI: {connected: true}}), '');
  assert.equal(initialRoleRuntimeSource('Hermes', {Hermes: {connected: true}}), 'Hermes');
  assert.equal(initialRoleRuntimeSource('Hermes', {Hermes: {connected: false}}), '');
  assert.equal(resolveRoleRuntimeSource('CodexCLI', 'Grok'), 'Grok');
});

test('missing reset dates stay unknown instead of becoming the Unix epoch', async () => {
  const {formatQuotaDate} = await import('../src/quota-utils.mjs');
  assert.equal(formatQuotaDate(null), '供應商未提供');
  assert.equal(formatQuotaDate(undefined), '供應商未提供');
  assert.equal(formatQuotaDate(''), '供應商未提供');
  assert.equal(formatQuotaDate('not-a-date'), '供應商未提供');
});

test('quota collapsed preference stores only a strict boolean under its own key', async (t) => {
  const {QUOTA_COLLAPSED_KEY, readQuotaCollapsed, writeQuotaCollapsed} = await import('../src/quota-utils.mjs');
  assert.equal(QUOTA_COLLAPSED_KEY, 'office-quota-collapsed');
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };

  await t.test('missing preference defaults to expanded', () => {
    assert.equal(readQuotaCollapsed(storage), false);
  });

  await t.test('true and false round trip', () => {
    for (const collapsed of [true, false]) {
      writeQuotaCollapsed(storage, collapsed);
      assert.equal(values.get(QUOTA_COLLAPSED_KEY), String(collapsed));
      assert.equal(readQuotaCollapsed(storage), collapsed);
    }
  });

  await t.test('objects and strings store false and no extra keys', () => {
    for (const value of [{quota: 75, token: 'fake'}, 'true', 'false']) {
      writeQuotaCollapsed(storage, value);
      assert.deepEqual([...values], [[QUOTA_COLLAPSED_KEY, 'false']]);
    }
  });

  await t.test('malformed JSON and non-boolean values default to expanded', () => {
    for (const value of ['{bad', '"true"', '1', 'null', '{}', '[]']) {
      storage.setItem(QUOTA_COLLAPSED_KEY, value);
      assert.equal(readQuotaCollapsed(storage), false);
    }
  });

  await t.test('storage exceptions never escape', () => {
    const unavailable = {
      getItem() { throw new Error('storage unavailable'); },
      setItem() { throw new Error('storage unavailable'); },
    };
    assert.equal(readQuotaCollapsed(unavailable), false);
    assert.doesNotThrow(() => writeQuotaCollapsed(unavailable, true));
  });
});
