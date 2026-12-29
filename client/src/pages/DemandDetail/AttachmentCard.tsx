import { Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Attachment } from '@shared/api.interface';
import { DetailCard } from './DetailCard';
import { formatFileSize } from './utils';

interface AttachmentCardProps {
  attachments: Attachment[];
}

export const AttachmentCard = ({ attachments }: AttachmentCardProps) => {
  return (
    <DetailCard title="附件">
      <ul className="space-y-2">
        {attachments.map((attachment: Attachment, index: number) => (
          <li
            key={`${attachment.url}-${index}`}
            className="flex items-center justify-between gap-3 rounded-sm border border-border px-3 py-2 transition-colors hover:bg-muted"
          >
            {/* 附件是平台相对路径 download_url，用 window.open 原样打开；勿改成 <a>，会被自动检查替换为 UniversalLink 并把相对路径当应用内路由导致 404 */}
            <Button
              type="button"
              variant="ghost"
              aria-label={`下载附件 ${attachment.name}`}
              className="h-auto min-w-0 flex-1 justify-start gap-2 p-0 text-[13px] font-normal text-violet underline-offset-2 hover:bg-transparent hover:text-violet hover:underline"
              onClick={() => window.open(attachment.url, '_blank', 'noopener,noreferrer')}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
                <Paperclip className="size-3.5" aria-hidden="true" />
              </span>
              <span className="truncate">{attachment.name}</span>
            </Button>
            <span className="tnum shrink-0 text-[12px] text-muted-foreground">
              {formatFileSize(attachment.size)}
            </span>
          </li>
        ))}
      </ul>
    </DetailCard>
  );
};
