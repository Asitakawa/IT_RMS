import manualAdmin from '@client/src/content/manual-admin.md?raw';
import { ManualPage } from './ManualPage';

const AdminManualPage = () => (
  <ManualPage
    title="使用手册"
    subtitle="面向管理员与超级管理员：管理区全部功能与操作流程"
    content={manualAdmin}
  />
);

export default AdminManualPage;
