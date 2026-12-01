/**
 * Role-based access helpers for report navigation and route guards.
 * Config_Role defines RoleID 1 = 'Operator' and RoleID 2 = 'Supervisor'.
 */
export function isOperatorOrSupervisor(user) {
  if (!user) return false;
  const roleName = String(user.RoleName || '').trim().toLowerCase();
  if (roleName) {
    return roleName === 'operator' || roleName === 'supervisor';
  }
  const roleId = Number(user.DepartmentRoleID);
  return roleId === 1 || roleId === 2;
}

export function canAccessPath(user, path) {
  if (path === '/trace/ticket-escalated') {
    return Boolean(user) && !isOperatorOrSupervisor(user);
  }
  return true;
}

export function getUserRoleLabel(user) {
  if (user?.RoleName) return user.RoleName;
  const roleId = Number(user?.DepartmentRoleID);
  if (roleId === 1) return 'Operator';
  if (roleId === 2) return 'Supervisor';
  return 'Administrator';
}
