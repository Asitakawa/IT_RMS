import { useEffect, useRef, useState } from 'react';
import { FileText, Loader2, Paperclip, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';
import { Button } from '@/components/ui/button';
import { useSaveClosureMaterials } from '@client/src/hooks/use-demand-materials';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  ClosureMaterial,
  ClosureMaterialCategory,
  DemandDetail,
} from '@shared/api.interface';
import {
  CLOSURE_MATERIAL_CATEGORIES,
  CLOSURE_MATERIAL_CATEGORY_LABELS,
} from '@shared/api.interface';
import { DetailCard } from './DetailCard';
import { formatFileSize } from './utils';

interface ClosureMaterialsCardProps {
  demand: DemandDetail;
  currentUserId?: string;
}

const CATEGORY_HINTS: Record<ClosureMaterialCategory, string> = {
  plan: '方案、设计稿、需求确认单等',
  process: '过程记录、测试报告、验收材料等',
  supplier: '外包合同、供应商报价与交付材料',
  deliverable: '任务完成时提交的交付文件，如工具、文档、报表',
};

const resolveUploadErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'object' && error !== null && 'error_msg' in error) {
    const message = (error as { error_msg?: unknown }).error_msg;
    if (typeof message === 'string' && message.length > 0) return message;
  }
  return '材料上传失败，请重试';
};

/** 关闭沉淀材料：按方案 / 过程 / 供应商三类归置，整组提交保存 */
export const ClosureMaterialsCard = ({ demand, currentUserId }: ClosureMaterialsCardProps) => {
  /** 后端 PUT materials 允许 admin+super_admin 与任一执行人（限执行阶段 in_progress/pending_acceptance）；viewerIsAdmin 服务端下发，与详情页其他门禁一致 */
  const isDemandAssignee: boolean =
    Boolean(currentUserId) &&
    demand.executions.some(
      (execution: DemandDetail['executions'][number]) =>
        execution.assigneeId === currentUserId,
    );
  const canManage: boolean =
    (demand.viewerIsAdmin || isDemandAssignee) &&
    (demand.status === 'in_progress' || demand.status === 'pending_acceptance');

  const saveMaterials = useSaveClosureMaterials();
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCategoryRef = useRef<ClosureMaterialCategory>('plan');
  const [uploading, setUploading] = useState<boolean>(false);
  const [materials, setMaterials] = useState<ClosureMaterial[]>(demand.closureMaterials);

  useEffect(() => {
    setMaterials(demand.closureMaterials);
  }, [demand.closureMaterials]);

  const dirty: boolean =
    JSON.stringify(materials) !== JSON.stringify(demand.closureMaterials);

  const handleSelectFiles = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const files: File[] = Array.from(event.target.files ?? []);
    if (files.length === 0) return;
    const category: ClosureMaterialCategory = pendingCategoryRef.current;

    setUploading(true);
    const uploaded: ClosureMaterial[] = [];
    try {
      const dataloom = await getDataloom();
      const bucket = dataloom.storage.from(getDefaultBucketId());
      for (const file of files) {
        const { data, error } = await bucket.uploadFile(file);
        if (error) throw error;
        if (!data) throw new Error(`上传 ${file.name} 失败：未返回文件信息`);
        uploaded.push({
          category,
          name: file.name,
          url: data.download_url,
          size: file.size,
        });
      }
      setMaterials((prev: ClosureMaterial[]) => [...prev, ...uploaded]);
      toast.success(`已上传 ${uploaded.length} 个${CLOSURE_MATERIAL_CATEGORY_LABELS[category]}`);
    } catch (error) {
      logger.error('材料上传失败', error);
      if (uploaded.length > 0) {
        setMaterials((prev: ClosureMaterial[]) => [...prev, ...uploaded]);
      }
      toast.error(resolveUploadErrorMessage(error));
    } finally {
      setUploading(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const handleSave = async (): Promise<void> => {
    try {
      await saveMaterials.mutateAsync({ id: demand.id, body: { materials } });
      toast.success('材料已保存');
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '材料保存失败，请稍后重试'));
    }
  };

  const supplierCount: number = materials.filter(
    (item: ClosureMaterial) => item.category === 'supplier',
  ).length;
  const missingSupplier: boolean = demand.executionMode === 'external' && supplierCount === 0;

  return (
    <DetailCard
      title="过程材料"
      description="方案、过程与供应商材料的沉淀，需在需求关闭前补齐"
      action={
        <span className="tnum text-[12px] text-muted-foreground">
          {materials.length} 份
        </span>
      }
    >
      <div className="space-y-4">
        {!canManage ? (
          <p className="rounded-sm border border-dashed border-border bg-muted/40 px-3 py-2 text-[12px] leading-relaxed text-muted-foreground">
            材料由 IT 管理员与任务执行人维护，如需补充请联系执行人或管理员。
          </p>
        ) : null}

        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(event) => {
            void handleSelectFiles(event);
          }}
        />

        {CLOSURE_MATERIAL_CATEGORIES.map((category: ClosureMaterialCategory) => {
          const items: ClosureMaterial[] = materials.filter(
            (item: ClosureMaterial) => item.category === category,
          );
          return (
            <div key={category} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="text-[13px] font-semibold text-foreground">
                    {CLOSURE_MATERIAL_CATEGORY_LABELS[category]}
                    <span className="tnum ml-1.5 text-[12px] font-normal text-muted-foreground">
                      {items.length}
                    </span>
                  </h4>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {CATEGORY_HINTS[category]}
                  </p>
                </div>
                {canManage ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploading}
                    onClick={() => {
                      pendingCategoryRef.current = category;
                      inputRef.current?.click();
                    }}
                  >
                    {uploading ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="size-3.5" aria-hidden="true" />
                    )}
                    上传
                  </Button>
                ) : null}
              </div>

              {items.length === 0 ? (
                <p className="rounded-sm border border-dashed border-border bg-muted/40 px-3 py-3 text-[12px] text-muted-foreground">
                  暂无{CLOSURE_MATERIAL_CATEGORY_LABELS[category]}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {items.map((item: ClosureMaterial, index: number) => (
                    <li
                      key={`${item.category}-${item.url}-${index}`}
                      className="flex items-center gap-2 rounded-sm border border-border bg-card px-2.5 py-2 transition-colors hover:border-primary/40 hover:bg-muted/50"
                    >
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
                        <FileText className="size-3.5" aria-hidden="true" />
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        title={item.name}
                        aria-label={`打开附件 ${item.name}`}
                        className="h-auto min-w-0 flex-1 justify-start truncate px-0 text-[13px] font-normal text-violet underline-offset-2 hover:bg-transparent hover:text-violet hover:underline"
                        onClick={() => window.open(item.url, '_blank', 'noopener,noreferrer')}
                      >
                        {item.name}
                      </Button>
                      <span className="tnum shrink-0 text-[11px] text-muted-foreground">
                        {formatFileSize(item.size)}
                      </span>
                      {canManage ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7 shrink-0"
                          aria-label={`删除材料 ${item.name}`}
                          disabled={uploading}
                          onClick={() => {
                            setMaterials((prev: ClosureMaterial[]) =>
                              prev.filter(
                                (candidate: ClosureMaterial) => candidate !== item,
                              ),
                            );
                          }}
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}

        {missingSupplier ? (
          <div className="rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-[12px] font-medium leading-relaxed text-destructive">
            该需求为外包执行，必须上传供应商资料后才能完成任务。
          </div>
        ) : null}

        {canManage ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-border pt-3">
            <span className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <Paperclip className="size-3.5" aria-hidden="true" />
              {dirty ? '材料有改动，记得保存' : '材料已与最新记录一致'}
            </span>
            <Button
              type="button"
              disabled={!dirty || uploading || saveMaterials.isPending}
              onClick={() => {
                void handleSave();
              }}
            >
              {saveMaterials.isPending ? '保存中…' : '保存材料'}
            </Button>
          </div>
        ) : null}
      </div>
    </DetailCard>
  );
};
