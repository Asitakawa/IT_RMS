import { UserDisplay } from '@client/src/components/business-ui/user-display';
import type { ResolveFirstNodePreviewNode } from '@shared/api.interface';

export default function ApproverField({flowName, nodes, resolving, warning}: {
  flowName: string | null; nodes: ResolveFirstNodePreviewNode[]; resolving: boolean; warning?: string;
}) {
  if (resolving) return <p>正在获取飞书组织关系…</p>;
  if (!flowName) return <p className="text-sm text-muted-foreground">尚未匹配流程，请核对分类、优先级和流程配置。</p>;
  return <div className="space-y-3 rounded-lg border bg-card p-4 text-sm">
    <strong>{flowName}</strong>
    {nodes.filter(n => n.nodeKind !== 'evaluation').map((node, i) => <div key={i} className="flex flex-wrap items-center gap-2">
      <span className="rounded bg-secondary px-2">{i + 1}</span>
      <span>{node.nodeName}{node.nodeKind === 'evaluation' ? (node.signMode === 'all' ? ' · 并签' : ' · 或签') : ''}</span>
      {node.approverUserId ? <UserDisplay value={[node.approverUserId]} size="small" /> : <span className="text-destructive">待管理员指派</span>}
      {node.skip && <span className="text-muted-foreground">跳过 · {node.skip}</span>}
    </div>)}
    {nodes.some(n => n.nodeKind === 'evaluation') && <div className="space-y-2 border-t pt-3">
      <p className="text-xs text-muted-foreground">审批通过后 · IT 评估（{nodes.find(n => n.nodeKind === 'evaluation')?.signMode === 'all' ? '并签' : '或签'}）</p>
      <UserDisplay value={nodes.filter(n => n.nodeKind === 'evaluation').flatMap(n => n.evaluatorIds ?? [])} size="small" />
    </div>}
    {warning && <p className="text-destructive">{warning}</p>}
  </div>;
}
