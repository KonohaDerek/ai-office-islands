import test from 'node:test';
import assert from 'node:assert/strict';
import {pixelAvatarAsset, readAvatarStyles, saveAvatarStyle} from '../src/avatar-style-utils.mjs';

function memoryStorage(value = null) {
  return {
    value,
    getItem(key) { assert.equal(key, 'office-avatar-styles'); return this.value; },
    setItem(key, next) { assert.equal(key, 'office-avatar-styles'); this.value = next; },
  };
}

test('built-in characters use their matching pixel artwork', () => {
  for (const name of ['engineer', 'mage', 'tactical', 'train', 'wolf']) {
    assert.equal(pixelAvatarAsset({id: 'ignored', avatar: `character-${name}.png`}), `assets/pixel-character-${name}.png`);
  }
});

test('fallback hashing is stable including unsigned overflow and missing IDs', () => {
  for (const [id, name] of [['future', 'tactical'], ['egg', 'tactical'], ['a'.repeat(100), 'mage'], ['', 'engineer']]) {
    const bot = {id, avatar: 'character-unknown.png'};
    assert.equal(pixelAvatarAsset(bot), `assets/pixel-character-${name}.png`);
    assert.equal(pixelAvatarAsset({...bot}), pixelAvatarAsset(bot));
  }
  assert.equal(pixelAvatarAsset(), 'assets/pixel-character-engineer.png');
});

test('reads only pixel preferences and tolerates malformed saved data', () => {
  const storage = memoryStorage(JSON.stringify({a: 'pixel', b: 'original', c: true}));
  assert.deepEqual(readAvatarStyles(storage), {a: 'pixel'});
  for (const value of [null, 'null', '[]', '42', '"pixel"', '{broken']) {
    assert.deepEqual(readAvatarStyles(memoryStorage(value)), {});
  }
});

test('writes only pixel overrides, removing the default without mutating prior state', () => {
  const storage = memoryStorage();
  const original = {a: 'pixel', legacy: 'original'};
  const next = saveAvatarStyle(original, 'b', 'pixel', storage);
  assert.deepEqual(next, {a: 'pixel', b: 'pixel'});
  assert.deepEqual(readAvatarStyles(storage), next);
  assert.deepEqual(original, {a: 'pixel', legacy: 'original'});
  assert.deepEqual(saveAvatarStyle(next, 'a', 'original', storage), {b: 'pixel'});
  assert.deepEqual(saveAvatarStyle({a: 'pixel'}, 'a', 'invalid', storage), {});
});

test('storage failures preserve usable in-memory preferences', () => {
  const storage = {
    getItem() { throw new Error('storage unavailable'); },
    setItem() { throw new Error('quota exceeded'); },
  };
  assert.deepEqual(readAvatarStyles(storage), {});
  assert.deepEqual(saveAvatarStyle({}, 'a', 'pixel', storage), {a: 'pixel'});
  assert.deepEqual(saveAvatarStyle({a: 'pixel'}, 'a', 'original', storage), {});
});

test('denied global localStorage access is contained', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, get() { throw new Error('access denied'); }});
  try {
    assert.deepEqual(readAvatarStyles(), {});
    assert.deepEqual(saveAvatarStyle({}, 'a', 'pixel'), {a: 'pixel'});
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
});
