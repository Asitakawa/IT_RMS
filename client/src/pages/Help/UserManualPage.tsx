import manualUser from '@client/src/content/manual-user.md?raw';
import { ManualPage } from './ManualPage';

const UserManualPage = () => (
  <ManualPage
    title="使用手册"
    subtitle="面向全体员工：从提交需求、跟进审批到验收结束的日常操作指引"
    content={manualUser}
  />
);

export default UserManualPage;
