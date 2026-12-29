import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, Navigate, useLocation } from 'react-router-dom';
import {
  Archive,
  Boxes,
  BarChart3,
  LayoutDashboard,
  ClipboardList,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  Inbox,
  PackageCheck,
  PlayCircle,
  Search,
  Stamp,
  Settings2,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowLeftRight,
  ChevronDown,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { CanRole } from '@lark-apaas/client-toolkit/auth';
import { useQuery } from '@tanstack/react-query';
import { useAppInfo } from '@lark-apaas/client-toolkit/hooks/useAppInfo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Image } from '@client/src/components/ui/image';
import { getViewerRole } from '@client/src/api/admin-config';
import { usePoolCounts, useMyApprovalCount } from '@client/src/hooks/use-demands';
import Dashboard from '@/pages/Dashboard/Dashboard';
import markFlowLogo from '@/assets/mark-flow.svg';

export const ADMIN_ROLES = ['admin', 'super_admin'];

/** 已身处用户区的会话标记（进入用户区任意路由即写入）：存在时 / 不再重定向到 /manage */
const USER_ZONE_STORAGE_KEY = 'it-user-zone-entered';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end: boolean;
  /** 待办徽标：正数时渲染，undefined/0 不显示 */
  badge?: number;
  /** 子导航项：存在时渲染为可折叠分组，父项不参与路由 */
  children?: NavItem[];
}

const formatNavBadge = (value: number): string => (value > 99 ? '99+' : String(value));

/** 徽标胶囊：待办角标统一 destructive 红字浅底 */
const NAV_BADGE_PILL =
  'tnum rounded-full bg-destructive/10 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-destructive';
/** 收起态图标右上角徽标 */
const NAV_BADGE_DOT =
  'tnum absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive/10 px-1 text-[10px] font-semibold leading-none text-destructive';

interface AppShellProps {
  navItems: NavItem[];
  /** 主操作按钮（侧栏通栏 + 移动端顶栏），无则不渲染 */
  primaryAction?: { to: string; label: string };
  /** 侧栏底部角色门禁入口 */
  footerLink?: {
    to: string;
    label: string;
    icon: LucideIcon;
    roles?: string[];
    onClick?: () => void;
  };
}

const AppShell = ({ navItems, primaryAction, footerLink }: AppShellProps) => {
  const { appLogo } = useAppInfo();
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('sidebar-collapsed') === '1'
  );
  const location = useLocation();
  const mobileNav = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = mobileNav.current;
    if (!nav) return;
    const alignActive = () => {
      const active = nav.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!active || !nav.clientWidth) return;
      const left = active.offsetLeft;
      if (left < nav.scrollLeft || left + active.offsetWidth > nav.scrollLeft + nav.clientWidth) {
        nav.scrollLeft = Math.max(0, left - (nav.clientWidth - active.offsetWidth) / 2);
      }
    };
    alignActive();
    const resize = new ResizeObserver(alignActive);
    resize.observe(nav);
    return () => resize.disconnect();
  }, [location.pathname]);
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    localStorage.setItem('sidebar-collapsed', collapsed ? '1' : '0');
  }, [collapsed]);

  const renderNavLink = (item: NavItem, mobile: boolean) => {
    const badge: number = item.badge ?? 0;
    const showBadge: boolean = badge > 0;
    return (
      <NavLink
        key={item.to}
        title={!mobile && collapsed ? item.label : undefined}
        aria-label={!mobile && collapsed ? item.label : undefined}
        to={item.to}
        end={item.end}
        className={({ isActive }) =>
          cn(
            'flex items-center rounded-sm text-sm transition-colors',
            mobile
              ? 'shrink-0 gap-1.5 px-3 py-1.5 text-[13px]'
              : cn('py-2', collapsed ? 'justify-center px-2' : 'gap-3 px-3'),
            isActive
              ? 'bg-primary/10 text-violet font-semibold [&_svg]:text-violet'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )
        }
      >
        {showBadge && !mobile && collapsed ? (
          <span className="relative inline-flex shrink-0">
            <item.icon className="size-4" aria-hidden="true" />
            <span className={NAV_BADGE_DOT}>{formatNavBadge(badge)}</span>
          </span>
        ) : (
          <item.icon
            className={cn('shrink-0', mobile ? 'size-3.5' : 'size-4')}
            aria-hidden="true"
          />
        )}
        {mobile ? item.label : !collapsed && item.label}
        {showBadge && (mobile || !collapsed) ? (
          <span className={cn(NAV_BADGE_PILL, mobile ? 'ml-1' : 'ml-auto')}>
            {formatNavBadge(badge)}
          </span>
        ) : null}
      </NavLink>
    );
  };

  /** 分组导航：展开态显示可折叠父项 + 缩进子项；收起态与移动端平铺子项 */
  const renderNavGroup = (item: NavItem, mobile: boolean) => {
    const children: NavItem[] = item.children ?? [];
    if (children.length === 0 || mobile || collapsed) {
      return children.length > 0
        ? children.map((child: NavItem) => renderNavLink(child, mobile))
        : renderNavLink(item, mobile);
    }
    const open: boolean = !closedGroups[item.label];
    const childActive: boolean = children.some((child: NavItem) =>
      location.pathname.startsWith(child.to)
    );
    return (
      <div key={item.label} className="space-y-1">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setClosedGroups((prev) => ({ ...prev, [item.label]: open }))}
          className={cn(
            'flex w-full items-center gap-3 rounded-sm px-3 py-2 text-sm transition-colors',
            childActive
              ? 'text-foreground font-semibold [&_svg:first-child]:text-violet'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <item.icon className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 text-left">{item.label}</span>
          <ChevronDown
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform',
              !open && '-rotate-90'
            )}
            aria-hidden="true"
          />
        </button>
        {open && (
          <div className="ml-4 space-y-1 border-l border-border/60 pl-2">
            {children.map((child: NavItem) => renderNavLink(child, false))}
          </div>
        )}
      </div>
    );
  };

  const renderFooterLink = (mobile: boolean) => {
    if (!footerLink) return null;
    const link = (
      <NavLink
        title={!mobile && collapsed ? footerLink.label : undefined}
        aria-label={!mobile && collapsed ? footerLink.label : undefined}
        to={footerLink.to}
        onClick={footerLink.onClick}
        className={({ isActive }) =>
          cn(
            'flex items-center rounded-sm text-sm transition-colors',
            mobile
              ? 'shrink-0 gap-1.5 text-[13px]'
              : cn('py-2', collapsed ? 'justify-center px-2' : 'gap-3 px-3'),
            isActive
              ? 'bg-primary/10 text-violet font-semibold [&_svg]:text-violet'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )
        }
      >
        <footerLink.icon
          className={cn('shrink-0', mobile ? 'size-3.5' : 'size-4')}
          aria-hidden="true"
        />
        {mobile ? footerLink.label : !collapsed && footerLink.label}
      </NavLink>
    );
    const node = mobile ? (
      <div className="flex shrink-0 items-center border-l border-border bg-card py-2 pl-2 pr-3">
        {link}
      </div>
    ) : (
      link
    );
    if (!footerLink.roles) return node;
    return (
      <CanRole roles={footerLink.roles} fallback={null}>
        {node}
      </CanRole>
    );
  };

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <aside
        className={cn(
          'hidden md:flex shrink-0 flex-col bg-sidebar text-sidebar-foreground border-r border-border motion-safe:transition-[width] motion-safe:duration-200',
          collapsed ? 'w-[68px]' : 'w-48 lg:w-56'
        )}
      >
        <div
          className={cn(
            'flex items-center gap-2.5 h-16 shrink-0',
            collapsed ? 'justify-center px-2' : 'px-5'
          )}
        >
          <Image
            src={appLogo || markFlowLogo}
            alt="应用图标"
            className="size-8 rounded-lg object-cover shrink-0"
          />
          {!collapsed && (
            <span className="min-w-0 truncate pl-2 text-left text-lg font-semibold leading-tight text-foreground">
              登机口
            </span>
          )}
        </div>

        {primaryAction && (
          <div
            className={cn('pt-3 pb-4', collapsed ? 'px-3' : 'px-4')}
            data-tour="sidebar-primary"
          >
            {collapsed ? (
              <Button asChild size="icon" className="w-full" aria-label={primaryAction.label}>
                <Link to={primaryAction.to}>
                  <Plus className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Button asChild className="w-full">
                <Link to={primaryAction.to}>
                  <Plus className="size-4" aria-hidden="true" />
                  {primaryAction.label}
                </Link>
              </Button>
            )}
          </div>
        )}

        <nav
          className="min-h-0 flex-1 px-3 py-2 space-y-1 overflow-y-auto"
          data-tour="sidebar-nav"
        >
          {navItems.map((item) =>
            item.children ? renderNavGroup(item, false) : renderNavLink(item, false)
          )}
        </nav>

        {footerLink && (
          <div className="border-t border-border px-3 py-2">{renderFooterLink(false)}</div>
        )}

        <div className="border-t border-border p-3">
          <Button
            variant="ghost"
            size={collapsed ? 'icon' : 'sm'}
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? '展开侧边栏' : '收起侧边栏'}
            title={collapsed ? '展开侧边栏' : '收起侧边栏'}
            className={cn(
              'w-full text-muted-foreground',
              collapsed ? 'justify-center' : 'justify-start gap-3'
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-4" aria-hidden="true" />
            )}
            {!collapsed && '收起侧边栏'}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <Image
              src={appLogo || markFlowLogo}
              alt="应用图标"
              className="size-6 rounded-md object-cover"
            />
            <span className="truncate text-[15px] font-semibold leading-tight">登机口</span>
          </div>
          {primaryAction && (
            <Button
              asChild
              variant="outline"
              size="sm"
              data-tour="mobile-primary"
            >
              <Link to={primaryAction.to}>
                <Plus className="size-4" aria-hidden="true" />
                {primaryAction.label}
              </Link>
            </Button>
          )}
        </header>

        <div className="flex md:hidden items-stretch border-b border-border bg-card">
          <nav
            ref={mobileNav}
            aria-label="页面导航"
            data-tour="mobile-nav"
            className="relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overscroll-x-contain px-3 py-2 [scrollbar-width:thin]"
          >
            {navItems.map((item) =>
              item.children ? renderNavGroup(item, true) : renderNavLink(item, true)
            )}
          </nav>
          {renderFooterLink(true)}
        </div>

        <main className="gate-content min-h-0 min-w-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

const USER_NAV: NavItem[] = [
  { to: '/', label: '概览', icon: LayoutDashboard, end: true },
  { to: '/assets', label: '资产申请', icon: Boxes, end: false },
  { to: '/demands', label: '我的需求', icon: ClipboardList, end: false },
  { to: '/gantt', label: '甘特图', icon: CalendarRange, end: false },
  { to: '/approvals', label: '我的审批', icon: Stamp, end: false },
  { to: '/ccs', label: '抄送我', icon: Inbox, end: false },
];

export const UserLayout = () => {
  const { data: myApprovalCount } = useMyApprovalCount();
  const location = useLocation();
  useEffect(() => {
    if (location.pathname !== '/') {
      sessionStorage.setItem(USER_ZONE_STORAGE_KEY, '1');
    }
  }, [location.pathname]);
  const navItems: NavItem[] = USER_NAV.map((item) =>
    item.to === '/approvals' ? { ...item, badge: myApprovalCount } : item,
  );
  return (
    <AppShell
      navItems={navItems}
      primaryAction={{ to: '/demands/new', label: '提交需求' }}
      footerLink={{
        to: '/manage',
        label: '管理后台',
        icon: Settings2,
        roles: ADMIN_ROLES,
        onClick: () => sessionStorage.removeItem(USER_ZONE_STORAGE_KEY),
      }}
    />
  );
};

export const ManageLayout = () => {
  const { data: poolCounts } = usePoolCounts();
  const navItems: NavItem[] = [
    { to: '/manage', label: '管理概览', icon: LayoutDashboard, end: true },
    { to: '/manage/assets', label: '资产申请池', icon: Boxes, end: false },
    { to: '/manage/demands', label: '需求台账', icon: ClipboardList, end: false },
    {
      to: '/manage/pipeline',
      label: '全流程池',
      icon: Workflow,
      end: false,
      children: [
        {
          to: '/manage/approving',
          label: '审批池',
          icon: CheckCircle2,
          end: false,
          badge: poolCounts?.approving,
        },
        {
          to: '/manage/evaluating',
          label: '评估池',
          icon: Search,
          end: false,
          badge: poolCounts?.evaluating,
        },
        {
          to: '/manage/executing',
          label: '执行池',
          icon: PlayCircle,
          end: false,
          badge: poolCounts?.executing,
        },
        {
          to: '/manage/pending-acceptance',
          label: '验收池',
          icon: ClipboardCheck,
          end: false,
          badge: poolCounts?.pendingAcceptance,
        },
        {
          to: '/manage/finished',
          label: '完成池',
          icon: PackageCheck,
          end: false,
        },
        {
          to: '/manage/archived',
          label: '归档池',
          icon: Archive,
          end: false,
        },
      ],
    },
    { to: '/manage/gantt', label: '甘特图', icon: CalendarRange, end: false },
    { to: '/manage/analytics', label: '数据分析', icon: BarChart3, end: false },
    { to: '/manage/admin', label: '后台配置', icon: Settings2, end: false },
  ];
  return (
    <AppShell
      navItems={navItems}
      footerLink={{
        to: '/',
        label: '用户中心',
        icon: ArrowLeftRight,
        onClick: () => sessionStorage.setItem(USER_ZONE_STORAGE_KEY, '1'),
      }}
    />
  );
};

/** 登录落位：admin+super_admin 进后台区，普通用户停在用户区概览 */
export const LandingRedirect = () => {
  const { data: viewerRole, isLoading } = useQuery({
    queryKey: ['admin-viewer-role'],
    queryFn: getViewerRole,
  });
  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-[1300px] px-6 py-10" aria-busy="true">
        <p className="text-base text-muted-foreground">正在加载…</p>
      </div>
    );
  }
  const isManager = viewerRole?.isAdmin ?? false;
  const userZoneEntered =
    sessionStorage.getItem(USER_ZONE_STORAGE_KEY) === '1';
  if (isManager && !userZoneEntered) return <Navigate to="/manage" replace />;
  return <Dashboard />;
};
