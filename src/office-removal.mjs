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

export function clearGroupMemberOverrides(overrides, officeId, groupIds) {
  const result = {...overrides};
  for (const groupId of groupIds) delete result[groupMembershipKey(officeId, groupId)];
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
    removed: `「${item.name}」已從此辦公室移除${plan.orphans.length ? `，並移除 ${plan.orphans.length} 個無成員群組` : ''}。聊天紀錄和來源資料都會保留。`,
  };
}
