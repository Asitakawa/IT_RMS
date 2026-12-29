import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Lock } from 'lucide-react';
import { getViewerRole } from '@client/src/api/admin-config';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import CategoryTab from './CategoryTab';
import DemandInterveneTab from './DemandInterveneTab';
import DepartmentTab from './DepartmentTab';
import ExecutionAssigneeTab from './ExecutionAssigneeTab';
import RoleTab from './RoleTab';
import ApprovalsTab from './ApprovalsTab';
import TriggerTab from './TriggerTab';
import QueueConfigTab from './QueueConfigTab';
import DailyDigestTab from './DailyDigestTab';

/** tab 选中态：草绿浅底 + 可读绿文字 */
const TAB_TRIGGER_CLASS =
  'flex-none rounded-sm px-3 text-muted-foreground hover:bg-accent data-[state=active]:bg-primary/10 data-[state=active]:font-semibold data-[state=active]:text-violet';

/** 后台管理：管理员与超级管理员可访问，任命/干预仅超级管理员 */
const Admin = () => {
  const { data: viewerRole, isLoading } = useQuery({
    queryKey: ['admin-viewer-role'],
    queryFn: getViewerRole,
  });

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-[1300px] px-6 py-10">
        <Skeleton className="h-14 w-64" />
        <Skeleton className="mt-4 h-5 w-full max-w-md" />
        <Skeleton className="mt-8 h-64 w-full rounded-lg" />
      </div>
    );
  }

  const canManage = viewerRole?.isAdmin ?? false;
  const isSuperAdmin = viewerRole?.isSuperAdmin ?? false;

  if (!canManage) {
    return (
      <div className="mx-auto w-full max-w-[1300px] px-6 py-10 rise">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
          <div>
            <h1 className="text-5xl md:text-6xl font-bold tracking-tight">后台管理</h1>
          </div>
        </header>
        <Card className="mt-8">
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Lock className="size-6" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>无访问权限</EmptyTitle>
              <EmptyDescription>需要管理员角色，请在角色面板申请</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild variant="outline">
                <Link to="/">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  返回工作台
                </Link>
              </Button>
            </EmptyContent>
          </Empty>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1300px] px-6 py-10 rise">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <h1 className="text-5xl md:text-6xl font-bold tracking-tight">后台管理</h1>
        </div>
      </header>

      <Tabs defaultValue="departments" className="mt-8 gap-6">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 rounded-sm border border-border bg-secondary p-1 md:w-fit">
          <TabsTrigger value="departments" className={TAB_TRIGGER_CLASS}>
            部门架构
          </TabsTrigger>
          <TabsTrigger value="assignees" className={TAB_TRIGGER_CLASS}>
            执行人划分
          </TabsTrigger>
          <TabsTrigger value="categories" className={TAB_TRIGGER_CLASS}>
            需求分类
          </TabsTrigger>
          <TabsTrigger value="approvals" className={TAB_TRIGGER_CLASS}>
            审批流配置
          </TabsTrigger>
          <TabsTrigger value="evaluators" className={TAB_TRIGGER_CLASS}>评估人配置</TabsTrigger>
          <TabsTrigger value="triggers" className={TAB_TRIGGER_CLASS}>
            通知触发器
          </TabsTrigger>
          <TabsTrigger value="queue" className={TAB_TRIGGER_CLASS}>
            排队设置
          </TabsTrigger>
          <TabsTrigger value="digest" className={TAB_TRIGGER_CLASS}>
            每日待办
          </TabsTrigger>
          {isSuperAdmin ? (
            <TabsTrigger value="roles" className={TAB_TRIGGER_CLASS}>
              角色管理
            </TabsTrigger>
          ) : null}
          {isSuperAdmin ? (
            <TabsTrigger value="intervene" className={TAB_TRIGGER_CLASS}>
              需求干预
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent
          value="departments"
          className="animate-in fade-in-0 duration-200"
        >
          <DepartmentTab />
        </TabsContent>
        <TabsContent value="assignees" className="animate-in fade-in-0 duration-200">
          <ExecutionAssigneeTab />
        </TabsContent>
        <TabsContent value="categories" className="animate-in fade-in-0 duration-200">
          <CategoryTab />
        </TabsContent>
        <TabsContent value="approvals" className="animate-in fade-in-0 duration-200">
          <ApprovalsTab />
        </TabsContent>
        <TabsContent value="evaluators"><ApprovalsTab evaluationOnly /></TabsContent>
        <TabsContent value="triggers" className="animate-in fade-in-0 duration-200">
          <TriggerTab />
        </TabsContent>
        <TabsContent value="queue" className="animate-in fade-in-0 duration-200">
          <QueueConfigTab />
        </TabsContent>
        <TabsContent value="digest" className="animate-in fade-in-0 duration-200">
          <DailyDigestTab />
        </TabsContent>
        {isSuperAdmin ? (
          <TabsContent value="roles" className="animate-in fade-in-0 duration-200">
            <RoleTab />
          </TabsContent>
        ) : null}
        {isSuperAdmin ? (
          <TabsContent value="intervene" className="animate-in fade-in-0 duration-200">
            <DemandInterveneTab />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
};

export default Admin;
