import assert from 'node:assert/strict';
import test from 'node:test';
import {planOfficeRemoval, removalConfirmCopy, groupMembershipKey, readGroupMembers, migrateGroupMemberOverrides, clearGroupMemberOverrides} from '../src/office-removal.mjs';

const bot = {id: 'a', name: '測試夥伴'};
const groups = [
  {id: 'solo', name: '單人群組', members: ['a'], hermesSessionId: 'session-1'},
  {id: 'shared', name: '協作群組', members: ['a', 'b'], hermesSessionId: 'session-2'},
  {id: 'other', name: '其他群組', members: ['b']},
  {id: 'empty', name: '既有空群組', members: []},
];

test('membership updates and removals remain scoped when offices share a group id', () => {
  const group = groups[1];
  const overrides = {[groupMembershipKey('office-a', group.id)]: ['a', 'b']};
  const plan = planOfficeRemoval('bot', bot, [{...group, members: readGroupMembers(overrides, 'office-a', group)}]);
  const updated = {...overrides, [groupMembershipKey('office-a', group.id)]: plan.memberships[0].members};
  assert.deepEqual(readGroupMembers(updated, 'office-a', group), ['b']);
  assert.deepEqual(readGroupMembers(updated, 'office-b', group), ['a', 'b']);
  updated[groupMembershipKey('office-b', group.id)] = ['a'];
  assert.deepEqual(readGroupMembers(updated, 'office-a', group), ['b']);
  updated[groupMembershipKey('office-a', group.id)] = [];
  assert.deepEqual(readGroupMembers(updated, 'office-a', group), []);
});

test('legacy memberships migrate to every owning office, preserving scoped data', () => {
  const legacy = {shared: ['b'], solo: []};
  const imported = {...groups[1], officeId: 'imported'};
  const migrated = migrateGroupMemberOverrides(legacy, [imported, {...imported, officeId: 'other'}, groups[0]], 'default');
  assert.deepEqual(readGroupMembers(migrated, 'imported', imported), ['b']);
  assert.deepEqual(readGroupMembers(migrated, 'other', imported), ['b']);
  assert.notStrictEqual(readGroupMembers(migrated, 'imported', imported), readGroupMembers(migrated, 'other', imported));
  assert.equal(Object.hasOwn(migrated, 'shared'), false);
  assert.equal(Object.hasOwn(migrated, 'solo'), false);
  assert.deepEqual(readGroupMembers(migrated, 'default', groups[0]), []);
  assert.deepEqual(legacy, {shared: ['b'], solo: []});
  assert.deepEqual(migrateGroupMemberOverrides(migrated, [imported], 'default'), migrated);
  const scoped = {...legacy, [groupMembershipKey('imported', 'shared')]: ['a']};
  const scopedMigration = migrateGroupMemberOverrides(scoped, [imported, {...imported, officeId: 'other'}], 'default');
  assert.deepEqual(readGroupMembers(scopedMigration, 'imported', imported), ['a']);
  assert.deepEqual(readGroupMembers(scopedMigration, 'other', imported), ['b']);
});

test('removing a member after legacy migration leaves the other office membership intact', () => {
  const group = groups[1];
  const officeGroups = ['office-a', 'office-b'].map(officeId => ({...group, officeId}));
  const legacy = {shared: ['a', 'b', 'c']};
  const migrated = migrateGroupMemberOverrides(legacy, officeGroups, 'default');
  for (const officeGroup of officeGroups) {
    assert.deepEqual(readGroupMembers(migrated, officeGroup.officeId, officeGroup), ['a', 'b', 'c']);
  }
  const plan = planOfficeRemoval('bot', bot, [{...officeGroups[0], members: readGroupMembers(migrated, 'office-a', group)}]);
  const updated = {...migrated, [groupMembershipKey('office-a', group.id)]: plan.memberships[0].members};
  assert.deepEqual(readGroupMembers(updated, 'office-a', group), ['b', 'c']);
  assert.deepEqual(readGroupMembers(updated, 'office-b', group), ['a', 'b', 'c']);
  assert.deepEqual(legacy, {shared: ['a', 'b', 'c']});
});

test('removing a bot plans only linked orphan groups and sessions without mutating input', () => {
  const before = structuredClone(groups);
  const plan = planOfficeRemoval('bot', bot, groups);
  assert.deepEqual(plan.bots, ['a']);
  assert.deepEqual(plan.groups, ['solo']);
  assert.deepEqual(plan.sessions, ['session-1']);
  assert.deepEqual(plan.memberships.map(group => group.members), [[], ['b']]);
  assert.deepEqual(plan.orphans.map(group => group.name), ['單人群組']);
  assert.deepEqual(groups, before);
});

test('removing a group affects only its office membership and session', () => {
  const plan = planOfficeRemoval('group', groups[1], groups);
  assert.deepEqual(plan, {bots: [], groups: ['shared'], sessions: ['session-2'], memberships: [], orphans: []});
  assert.deepEqual(planOfficeRemoval('group', groups[2], groups).sessions, []);
});

test('a bot with no groups has no orphan removals and duplicate session ids are deduplicated', () => {
  assert.deepEqual(planOfficeRemoval('bot', {id: 'absent'}, groups).groups, []);
  const plan = planOfficeRemoval('bot', bot, [...groups, {...groups[0], id: 'second'}]);
  assert.deepEqual(plan.groups, ['solo', 'second']);
  assert.deepEqual(plan.sessions, ['session-1']);
});

test('confirmation copy names the item and preserves office scope and retained data', () => {
  for (const [kind, item] of [['bot', bot], ['group', groups[0]]]) {
    const copy = removalConfirmCopy(kind, item, planOfficeRemoval(kind, item, groups));
    assert.ok(copy.title.includes(item.name));
    assert.ok(copy.scope.includes(item.name));
    assert.match(copy.scope, /只會從這個辦公室移除/);
    assert.equal(copy.keep, '聊天紀錄和來源資料都會保留。');
  }
});

test('reimporting a group drops only the active office membership override', () => {
  const solo = groups[0];
  const plan = planOfficeRemoval('bot', bot, [solo]);
  assert.deepEqual(plan.groups, ['solo']);
  const overrides = {
    ...Object.fromEntries(plan.memberships.map(group => [groupMembershipKey('office-a', group.id), group.members])),
    [groupMembershipKey('office-b', solo.id)]: ['b'],
  };
  assert.deepEqual(readGroupMembers(overrides, 'office-a', solo), []);
  const snapshot = structuredClone(overrides);
  const cleared = clearGroupMemberOverrides(overrides, 'office-a', [solo.id]);
  assert.deepEqual(readGroupMembers(cleared, 'office-a', solo), ['a']);
  assert.deepEqual(readGroupMembers(cleared, 'office-b', solo), ['b']);
  assert.deepEqual(overrides, snapshot);
});
