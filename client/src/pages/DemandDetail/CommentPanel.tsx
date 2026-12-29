import { useState } from 'react';
import type { FormEvent } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { toast } from 'sonner';
import { UserDisplay } from '@/components/business-ui/user-display';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAddDemandComment } from '@client/src/hooks/use-demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { AddCommentResponse, CommentItem } from '@shared/api.interface';
import { DetailCard } from './DetailCard';
import { showNotificationWarning } from './notify-feedback';
import { formatDateTime } from './utils';

interface CommentPanelProps {
  demandId: string;
  comments: CommentItem[];
}

export const CommentPanel = ({ demandId, comments }: CommentPanelProps) => {
  const [content, setContent] = useState<string>('');
  const [errorText, setErrorText] = useState<string>('');
  const addComment = useAddDemandComment();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text: string = content.trim();
    if (text.length === 0) {
      setErrorText('请输入评论内容');
      return;
    }
    if (text.length > 2000) {
      setErrorText('评论内容不超过 2000 字');
      return;
    }
    setErrorText('');
    try {
      const result: AddCommentResponse = await addComment.mutateAsync({
        id: demandId,
        body: { content: text },
      });
      setContent('');
      toast.success('评论已发布');
      showNotificationWarning(result);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '评论发布失败，请稍后重试'));
    }
  };

  return (
    <DetailCard
      title="评论"
      action={
        <span className="tnum text-[12px] text-muted-foreground">{comments.length} 条</span>
      }
    >
      <div className="space-y-4">
        {comments.length === 0 ? (
          <div className="flex items-center gap-2 rounded-sm border border-dashed border-border bg-muted/40 px-3 py-6 text-[13px] text-muted-foreground">
            <MessageSquare className="size-4" aria-hidden="true" />
            暂无评论，补充信息会让处理更顺畅
          </div>
        ) : (
          <ul className="space-y-3">
            {comments.map((comment: CommentItem) => (
              <li
                key={comment.id}
                className="space-y-1.5 rounded-sm border border-border bg-card p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <UserDisplay value={[comment.authorId]} size="small" />
                  <span className="tnum text-[12px] text-muted-foreground">
                    {formatDateTime(comment.createdAt)}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed break-words">
                  {comment.content}
                </p>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleSubmit} className="space-y-2 border-t border-dashed border-border pt-3">
          <Label htmlFor="demand-comment">发表评论</Label>
          <Textarea
            id="demand-comment"
            rows={3}
            maxLength={2000}
            value={content}
            placeholder="补充需求细节、说明进度或反馈问题"
            aria-invalid={Boolean(errorText)}
            onChange={(event) => setContent(event.target.value)}
          />
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <span className="text-[12px] text-muted-foreground">
              {errorText ? (
                <span className="font-medium text-destructive">{errorText}</span>
              ) : (
                <span className="tnum">{content.length} / 2000</span>
              )}
            </span>
            <Button type="submit" size="sm" disabled={addComment.isPending}>
              <Send aria-hidden="true" />
              {addComment.isPending ? '发送中…' : '发送评论'}
            </Button>
          </div>
        </form>
      </div>
    </DetailCard>
  );
};
