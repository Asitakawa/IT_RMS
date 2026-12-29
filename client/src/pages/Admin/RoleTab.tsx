import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, UserCog } from 'lucide-react';
import { toast } from 'sonner';
import { useCurrentUserProfile } from '@lark-apaas/client-toolkit/hooks/useCurrentUserProfile';
import { addRoleMembers, getManagedRoles, removeRoleMembers } from '@client/src/api/role-manager';
import { UserSelect } from '@/components/business-ui/user-select';
import { UserSelectTag } from '@/components/business-ui/user-select/user-select-tag';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { ManagedRole, RoleMemberUser } from '@shared/api.interface';

/** 受管角色（与后端 role-manager 保持一致） */
const SUPER_ADMIN_BIZ_ID = 'super_admin';

interface RoleMeta {
  bizID: string;
  fallbackName: string;
  fallbackDescription: string;
  icon: typeof ShieldCheck;
}

const MANAGED_ROLE_META: RoleMeta[] = [
  {
    bizID: SUPER_ADMIN_BIZ_ID,
    fallbackName: '超级管理员',
    fallbackDescription: '拥有全部后台权限，可任命管理员、配置分类与部门负责人并干预需求',
    icon: ShieldCheck,
  },
  {
    bizID: 'admin',
    fallbackName: '管理员',
    fallbackDescription: '可配置部门负责人映射、需求分类，查看数据分析',
    icon: UserCog,
  },
];

interface SaveMembersVars {
  bizID: string;
  addIds: string[];
  removeIds: string[];
}

const toMemberPayload = (ids: string[]): { members: { userList: { userID: string }[] } } => ({
  members: { userList: ids.map((id: string) => ({ userID: id })) },
});

/** 角色成员骨架：与真实卡片同构 */
const RoleCardSkeleton = () => (
  <div className="grid gap-6 md:grid-cols-2">
    {MANAGED_ROLE_META.map((meta: RoleMeta) => (
      <Card key={meta.bizID} className="p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-3 w-3/4" />
          </div>
          <Skeleton className="h-9 w-24 rounded-sm" />
        </div>
        <div className="mt-5 flex flex-wrap gap-1.5">
          <Skeleton className="h-6 w-24 rounded-md" />
          <Skeleton className="h-6 w-20 rounded-md" />
          <Skeleton className="h-6 w-28 rounded-md" />
        </div>
      </Card>
    ))}
  </div>
);

/** 角色管理：任命超级管理员与管理员（仅超级管理员可见） */
const RoleTab = () => {
  const queryClient = useQueryClient();
  const currentUser = useCurrentUserProfile();
  const currentUserId: string | undefined = currentUser?.user_id;

  const rolesQuery = useQuery<ManagedRole[]>({
    queryKey: ['managed-roles'],
    queryFn: getManagedRoles,
  });

  const [editingBizID, setEditingBizID] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmSelfRemove, setConfirmSelfRemove] = useState(false);

  const roleMap = useMemo<Map<string, ManagedRole>>(
    () =>
      new Map<string, ManagedRole>(
        (rolesQuery.data ?? []).map((role: ManagedRole): [string, ManagedRole] => [
          role.bizID,
          role,
        ]),
      ),
    [rolesQuery.data],
  );

  const editingRole: ManagedRole | null = editingBizID
    ? roleMap.get(editingBizID) ?? null
    : null;

  const saveMutation = useMutation({
    mutationFn: async (vars: SaveMembersVars): Promise<void> => {
      if (vars.addIds.length > 0) {
        await addRoleMembers(vars.bizID, toMemberPayload(vars.addIds));
      }
      if (vars.removeIds.length > 0) {
        await removeRoleMembers(vars.bizID, toMemberPayload(vars.removeIds));
      }
    },
    retry: false,
    onSuccess: () => {
      toast.success('角色成员已更新');
      setEditingBizID(null);
      setConfirmSelfRemove(false);
      void queryClient.invalidateQueries({ queryKey: ['managed-roles'] });
    },
    onError: (error: unknown) => {
      toast.error(extractApiErrorMessage(error));
      /** 部分成员可能已写入，回源刷新以对齐服务器状态 */
      void queryClient.invalidateQueries({ queryKey: ['managed-roles'] });
    },
  });

  const openEditor = (role: ManagedRole) => {
    setSelectedIds(role.users.map((user: RoleMemberUser): string => user.userID));
    setConfirmSelfRemove(false);
    setEditingBizID(role.bizID);
  };

  const closeEditor = () => {
    if (saveMutation.isPending) return;
    setEditingBizID(null);
    setConfirmSelfRemove(false);
  };

  const handleSelectionChange = (ids: string[]) => {
    setSelectedIds(ids);
    setConfirmSelfRemove(false);
  };

  const submitDiff = (addIds: string[], removeIds: string[]) => {
    if (!editingRole) return;
    saveMutation.mutate({ bizID: editingRole.bizID, addIds, removeIds });
  };

  const handleSave = () => {
    if (!editingRole) return;
    const originalIds: string[] = editingRole.users.map(
      (user: RoleMemberUser): string => user.userID,
    );
    const addIds: string[] = selectedIds.filter(
      (id: string): boolean => !originalIds.includes(id),
    );
    const removeIds: string[] = originalIds.filter(
      (id: string): boolean => !selectedIds.includes(id),
    );

    if (addIds.length === 0 && removeIds.length === 0) {
      closeEditor();
      return;
    }

    const removesSelf =
      editingRole.bizID === SUPER_ADMIN_BIZ_ID &&
      currentUserId !== undefined &&
      removeIds.includes(currentUserId);

    if (removesSelf && !confirmSelfRemove) {
      setConfirmSelfRemove(true);
      return;
    }

    submitDiff(addIds, removeIds);
  };

  /** 二次确认后执行「移除自己超管身份」的那次保存 */
  const handleConfirmSelfRemove = () => {
    if (!editingRole) return;
    const originalIds: string[] = editingRole.users.map(
      (user: RoleMemberUser): string => user.userID,
    );
    const addIds: string[] = selectedIds.filter(
      (id: string): boolean => !originalIds.includes(id),
    );
    const removeIds: string[] = originalIds.filter(
      (id: string): boolean => !selectedIds.includes(id),
    );
    submitDiff(addIds, removeIds);
  };

  if (rolesQuery.isLoading) {
    return <RoleCardSkeleton />;
  }

  if (rolesQuery.isError) {
    return (
      <Card className="p-10 text-center">
        <p className="text-[13px] text-destructive">角色成员加载失败</p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => {
            void rolesQuery.refetch();
          }}
        >
          重新加载
        </Button>
      </Card>
    );
  }

  return (
    <>
      <div className="grid gap-6 md:grid-cols-2">
        {MANAGED_ROLE_META.map((meta: RoleMeta) => {
          const role: ManagedRole = roleMap.get(meta.bizID) ?? {
            bizID: meta.bizID,
            name: meta.fallbackName,
            description: meta.fallbackDescription,
            users: [],
          };
          const users: RoleMemberUser[] = role.users;
          const Icon = meta.icon;
          return (
            <Card key={meta.bizID} className="flex flex-col p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-sm bg-primary/10 text-violet">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <h3 className="text-lg font-semibold">
                      {role.name || meta.fallbackName}
                    </h3>
                  </div>
                  <p className="mt-2 text-[12px] text-muted-foreground">
                    {role.description || meta.fallbackDescription}
                  </p>
                </div>
                <Button
                  variant="outline"
                  onClick={() => openEditor(role)}
                  aria-label={`编辑${role.name || meta.fallbackName}成员`}
                >
                  编辑成员
                </Button>
              </div>

              <div className="mt-5 border-t border-border/60 pt-4">
                <p className="text-[12px] text-muted-foreground">
                  当前成员{' '}
                  <span className="tnum font-semibold text-foreground">{users.length}</span>
                </p>
                {users.length === 0 ? (
                  <p className="mt-3 text-[12px] text-muted-foreground">暂无成员</p>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {users.map((user: RoleMemberUser) => (
                      <UserSelectTag
                        key={user.userID}
                        userValue={{
                          id: user.userID,
                          name: user.name,
                          avatar: user.avatar,
                        }}
                        onClose={() => undefined}
                        disabled
                        className="!opacity-100 !cursor-default"
                      />
                    ))}
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <Dialog
        open={editingBizID !== null}
        onOpenChange={(open: boolean) => {
          if (!open) closeEditor();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>编辑「{editingRole?.name || '角色'}」成员</DialogTitle>
            <DialogDescription>
              从人员中选择该角色的成员；保存后立即生效，新增成员下次登录即可获得对应权限。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <p className="text-[12px] font-semibold">
              成员 <span className="tnum text-muted-foreground">{selectedIds.length}</span>
            </p>
            <UserSelect
              multiple
              value={selectedIds}
              onChange={(ids: string[]) => handleSelectionChange(ids ?? [])}
              placeholder="搜索并选择成员"
            />
          </div>

          {confirmSelfRemove ? (
            <p className="rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
              你正在移除自己的超级管理员身份，移除后将无法再访问角色管理与需求干预
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeEditor}
              disabled={saveMutation.isPending}
            >
              取消
            </Button>
            {confirmSelfRemove ? (
              <Button
                type="button"
                variant="destructive"
                onClick={handleConfirmSelfRemove}
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending ? '保存中…' : '确认移除并保存'}
              </Button>
            ) : (
              <Button
                type="button"
                onClick={handleSave}
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending ? '保存中…' : '保存'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default RoleTab;
