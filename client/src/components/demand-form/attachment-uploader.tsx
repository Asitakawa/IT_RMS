import { useRef, useState } from 'react';
import { FileText, Loader2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';
import { Button } from '@/components/ui/button';
import type { Attachment } from '@shared/api.interface';

const SERIAL_UPLOAD_GAP_MS = 200;
/** 上传前置校验：单文件大小与单需求附件总数 */
const MAX_ATTACHMENT_SIZE = 50 * 1024 * 1024;
const MAX_ATTACHMENT_COUNT = 10;

interface UploadProgress {
  done: number;
  total: number;
}

interface AttachmentUploaderProps {
  value: Attachment[];
  onChange: (next: Attachment[]) => void;
  disabled?: boolean;
  /** 上传按钮旁提示文案，默认需求表单文案 */
  hint?: string;
  onUploadingChange?: (uploading: boolean) => void;
}

const formatFileSize = (size: number): string => {
  if (!Number.isFinite(size) || size <= 0) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

const resolveUploadErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'object' && error !== null && 'error_msg' in error) {
    const message = (error as { error_msg?: unknown }).error_msg;
    if (typeof message === 'string' && message.length > 0) return message;
  }
  return '附件上传失败，请重试';
};

/** 需求附件：dataloom 上传，成功后收集 { name, url, size } */
const AttachmentUploader: React.FC<AttachmentUploaderProps> = ({
  value,
  onChange,
  disabled = false,
  hint,
  onUploadingChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<boolean>(false);
  const [progress, setProgress] = useState<UploadProgress>({ done: 0, total: 0 });

  const handleSelectFiles = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const selected: File[] = Array.from(event.target.files ?? []);
    if (selected.length === 0) return;

    const oversized: File[] = selected.filter(
      (file: File): boolean => file.size > MAX_ATTACHMENT_SIZE,
    );
    oversized.forEach((file: File) => {
      toast.error(`文件超过 50MB 上限：${file.name}`);
    });
    const files: File[] = selected.filter(
      (file: File): boolean => file.size <= MAX_ATTACHMENT_SIZE,
    );
    if (files.length === 0) {
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    if (value.length + files.length > MAX_ATTACHMENT_COUNT) {
      toast.error(`附件最多 ${MAX_ATTACHMENT_COUNT} 个`);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    setUploading(true);
    onUploadingChange?.(true);
    setProgress({ done: 0, total: files.length });
    const uploaded: Attachment[] = [];
    try {
      const dataloom = await getDataloom();
      const bucket = dataloom.storage.from(getDefaultBucketId());
      for (const file of files) {
        const { data, error } = await bucket.uploadFile(file);
        if (error) throw error;
        if (!data) throw new Error(`上传 ${file.name} 失败：未返回文件信息`);
        uploaded.push({ name: file.name, url: data.download_url, size: file.size });
        setProgress({ done: uploaded.length, total: files.length });
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, SERIAL_UPLOAD_GAP_MS);
        });
      }
      onChange([...value, ...uploaded]);
      toast.success(`已上传 ${uploaded.length} 个附件`);
    } catch (error) {
      logger.error('附件上传失败', error);
      if (uploaded.length > 0) {
        onChange([...value, ...uploaded]);
      }
      toast.error(resolveUploadErrorMessage(error));
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
      setProgress({ done: 0, total: 0 });
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          void handleSelectFiles(event);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 gap-1.5"
          disabled={uploading || disabled}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="size-3.5" aria-hidden="true" />
          )}
          {uploading
            ? `上传中 ${progress.done}/${progress.total}`
            : '选择文件上传'}
        </Button>
        <span className="text-[12px] text-muted-foreground">
          {hint ?? '可上传需求文档、截图等参考资料，支持同时选择多个文件'}
        </span>
      </div>

      {value.length > 0 ? (
        <ul className="space-y-1.5">
          {value.map((file: Attachment, index: number) => (
            <li
              key={`${file.url}-${index}`}
              className="flex items-center gap-2 rounded-sm border border-border bg-card px-2.5 py-2 transition-colors hover:border-primary/40 hover:bg-muted/50"
            >
              <FileText
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              {/* 附件是平台相对路径 download_url，用 window.open 原样打开；勿改成 <a>，会被自动检查替换为 UniversalLink 并把相对路径当应用内路由导致 404 */}
              <Button
                type="button"
                variant="ghost"
                title={file.name}
                aria-label={`下载附件 ${file.name}`}
                className="h-auto min-w-0 flex-1 justify-start truncate px-0 text-[13px] font-normal text-violet underline-offset-2 hover:bg-transparent hover:text-violet hover:underline"
                onClick={() => window.open(file.url, '_blank', 'noopener,noreferrer')}
              >
                {file.name}
              </Button>
              <span className="tnum shrink-0 text-[11px] text-muted-foreground">
                {formatFileSize(file.size)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 shrink-0"
                aria-label={`移除附件 ${file.name}`}
                disabled={uploading || disabled}
                onClick={() => {
                  onChange(value.filter((_, itemIndex: number) => itemIndex !== index));
                }}
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

export default AttachmentUploader;
