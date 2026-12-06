export function groupMembershipKey(officeId, groupId) {
  return `${officeId}::${groupId}`;
}

export function migrateGroupMemberOverrides(overrides, groups, defaultOfficeId) {
  const result = {...overrides};
  for (const group of groups) {
    if (!Array.isArray(overrides[group.id])) continue;
    const key = groupMembershipKey(group.officeId || defaultOfficeId, group.id);
    if (!Array.isArray(result[key])) result[key] = [...overrides[group.id]];
    delete result[group.id];
  }
  return result;
}

export function readGroupMembers(overrides, officeId, group) {
  return overrides[groupMembershipKey(officeId, group.id)] ?? group.members;
}

export function restoreReimportedGroupOverrides(overrides, officeId, groups, removedRecord = {}) {
  const result = {...overrides};
  for (const group of groups) {
    const key = groupMembershipKey(officeId, group.id);
    const restored = removedRecord.groups?.includes(group.id)
      || (group.hermesSessionId && removedRecord.sessions?.includes(group.hermesSessionId))
      || (Array.isArray(result[key]) && result[key].length === 0);
    if (restored) delete result[key];
    else if (Array.isArray(result[key])) {
      const returning = group.members.filter(id => removedRecord.bots?.includes(id) && !result[key].includes(id));
      if (returning.length) result[key] = [...result[key], ...returning];
    }
  }
  return result;
}

export function planOfficeRemoval(kind, item, groups) {
  const memberships = kind === 'bot'
    ? groups.filter(group => group.members.includes(item.id)).map(group => ({
        ...group,
        members: group.members.filter(id => id !== item.id),
      }))
    : [];
  const orphans = memberships.filter(group => group.members.length === 0);
  const removedGroups = kind === 'group' ? [item] : orphans;
  return {
    bots: kind === 'bot' ? [item.id] : [],
    groups: removedGroups.map(group => group.id),
    sessions: [...new Set(removedGroups.map(group => group.hermesSessionId).filter(Boolean))],
    memberships,
    orphans,
  };
}

export function removalConfirmCopy(kind, item, plan) {
  return {
    title: `移除${kind === 'bot' ? '夥伴' : '群組'}「${item.name}」？`,
    scope: `「${item.name}」只會從這個辦公室移除。`,
    keep: '聊天紀錄和來源資料都會保留。',
    orphanNote: kind === 'bot'
      ? (plan.orphans.length ? '移除後沒有成員的群組也會一起從這個辦公室移除。' : '移除後沒有成員的群組也會一起從這個辦公室移除；目前沒有群組會因此變成空的。')
      : undefined,
    removed: `「${item.name}」已從此辦公室移除${plan.orphans.length ? `，並移除 ${plan.orphans.length} 個無成員群組` : ''}。聊天紀錄和來源資料都會保留。`,
  };
}
