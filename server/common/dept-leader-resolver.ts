/**
 * 部门负责人解析（纯函数，含小部门未配置时升级到大部门的规则）
 *
 * 两级部门树：大类（parentId=null）与小类（parentId 指向大类）。
 * 解析全部按部门 id 匹配（跨大类同名小类靠 id 区分）：
 * 精确匹配当前部门（enabled）→ 当前部门未配置时升级到其大类 → 仍无则 null。
 */

export interface DepartmentRow {
  id: string;
  name: string;
  parentId: string | null;
}

export interface DeptLeaderRow {
  departmentId: string;
  leaderUserId: string;
  enabled: boolean;
}

export function resolveDeptLeader(
  departmentId: string,
  departmentRows: DepartmentRow[],
  leaderRows: DeptLeaderRow[],
): string | null {
  const matchLeader = (id: string): string | null => {
    const hit = leaderRows.find((row) => row.departmentId === id && row.enabled);
    return hit ? hit.leaderUserId : null;
  };

  const direct = matchLeader(departmentId);
  if (direct) return direct;

  const department = departmentRows.find((row) => row.id === departmentId);
  if (!department?.parentId) return null;

  return matchLeader(department.parentId);
}
