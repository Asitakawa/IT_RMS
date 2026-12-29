import MyTodos from './pages/Dashboard/MyTodos';
import React, { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { Skeleton } from '@client/src/components/ui/skeleton';

import { UserLayout, ManageLayout, LandingRedirect } from './components/layouts';
import NotFound from './pages/NotFound/NotFound';
import Dashboard from './pages/Dashboard/Dashboard';
import Demands from './pages/Demands/Demands';
import DemandNew from './pages/DemandNew/DemandNew';
import DemandDetail from './pages/DemandDetail/DemandDetail';
import Gantt from './pages/Gantt/Gantt';
import Approvals from './pages/Approvals/Approvals';
import Admin from './pages/Admin/Admin';
import Analytics from './pages/Analytics/Analytics';
import ManageDashboard from './pages/ManageDashboard/ManageDashboard';
import RecycleBin from './pages/RecycleBin/RecycleBin';
import SopPage from './pages/Sop/SopPage';

const Assets = lazy(() => import('./pages/Assets/Assets'));
const IntroPage = lazy(() => import('./pages/Intro/IntroPage'));
const CcInbox = lazy(() => import('./pages/CcInbox/CcInbox'));

const PageFallback = () => (
  <div className="min-h-screen space-y-4 px-6 py-10">
    <Skeleton className="h-10 w-64" />
    <Skeleton className="h-40 w-full" />
  </div>
);
const page = (node: ReactNode) => <Suspense fallback={<PageFallback />}>{node}</Suspense>;

const RoutesComponent = () => {
  return (
    <Routes>
      {/* 用户区：全公司员工提交需求、跟进与审批 */}
      <Route element={<UserLayout />}>
        <Route index element={<LandingRedirect />} />
        <Route path="todos" element={<MyTodos />} />
        <Route path="demands" element={<Demands perspective="mine" />} />
        <Route path="demands/new" element={<DemandNew />} />
        <Route path="demands/:id" element={<DemandDetail />} />
        <Route path="gantt" element={<Gantt perspective="mine" />} />
        <Route path="approvals" element={<Approvals />} />
        <Route path="assets/*" element={page(<Assets />)} />
        <Route path="ccs" element={page(<CcInbox />)} />
        <Route path="help" element={<Navigate to="/" replace />} />
      </Route>
      {/* 管理区：admin+super_admin，台账/甘特全量视角 */}
      <Route path="manage" element={<ManageLayout />}>
        <Route index element={<ManageDashboard />} />
        <Route path="demands" element={<Demands perspective="all" />} />
        <Route path="demands/recycle-bin" element={<RecycleBin />} />
        <Route path="demands/:id" element={<DemandDetail />} />
        <Route path="approving" element={<Demands perspective="all" preset="approving" />} />
        <Route path="evaluating" element={<Demands perspective="all" preset="evaluating" />} />
        <Route path="executing" element={<Demands perspective="all" preset="executing" />} />
        <Route path="pending-acceptance" element={<Demands perspective="all" preset="acceptance" />} />
        <Route path="finished" element={<Demands perspective="all" preset="finished" />} />
        <Route path="archived" element={<Demands perspective="all" preset="archived" />} />
        <Route path="gantt" element={<Gantt perspective="all" />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="assets/*" element={page(<Assets manage />)} />
        <Route path="admin" element={<Admin />} />
        <Route path="help" element={<Navigate to="/manage" replace />} />
      </Route>
      {/* 员工使用指南：独立文档页，不挂侧栏 */}
      <Route path="sop" element={<SopPage />} />
      {/* 产品介绍页：面向首次使用员工，含页面截图，不挂侧栏 */}
      <Route path="intro" element={page(<IntroPage />)} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default RoutesComponent;
