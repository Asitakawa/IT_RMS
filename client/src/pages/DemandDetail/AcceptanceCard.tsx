import { useState } from 'react';
import { CheckCircle2, Star, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAcceptDemand, useRateDemand } from '@client/src/hooks/use-demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { AcceptRequest, DemandDetail } from '@shared/api.interface';
import { formatDate } from './utils';

interface AcceptanceCardProps {
  demand: DemandDetail;
  isSubmitter: boolean;
}

interface RatingPickerProps {
  value: number | null;
  onChange: (next: number | null) => void;
  label: string;
}

type AcceptMode = 'accepted' | 'rejected';

const RATING_VALUES: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const MODE_COPY: Record<AcceptMode, { title: string; description: string }> = {
  accepted: {
    title: '确认验收通过',
    description: '验收通过后需求将进入已结束，不再继续流转。',
  },
  rejected: {
    title: '验收退回',
    description: '退回后需求回到执行中，执行人可继续处理并重新提交完成。',
  },
};

const RatingPicker = ({ value, onChange, label }: RatingPickerProps) => (
  <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={label}>
    {RATING_VALUES.map((score: number) => {
      const selected: boolean = value === score;
      return (
        <Button
          key={score}
          type="button"
          size="sm"
          variant="outline"
          aria-label={`${label} ${score} 分`}
          aria-pressed={selected}
          onClick={() => onChange(selected ? null : score)}
          className={`tnum w-full min-w-0 px-0 ${
            selected
              ? 'border-violet bg-primary/10 text-violet hover:bg-primary/10 hover:text-violet'
              : ''
          }`}
        >
          {score}
        </Button>
      );
    })}
  </div>
);

export const AcceptanceCard = ({ demand, isSubmitter }: AcceptanceCardProps) => {
  const [mode, setMode] = useState<AcceptMode | null>(null);
  const [comment, setComment] = useState<string>('');
  const [errorText, setErrorText] = useState<string>('');
  const [acceptRating, setAcceptRating] = useState<number | null>(null);
  const [rateOpen, setRateOpen] = useState<boolean>(false);
  const [rateValue, setRateValue] = useState<number | null>(demand.rating);
  const [rateError, setRateError] = useState<string>('');
  const accept = useAcceptDemand();
  const rate = useRateDemand();

  const showAccept: boolean = demand.status === 'pending_acceptance';
  const showRating: boolean = isSubmitter && demand.status === 'closed';

  const closeDialog = () => {
    setMode(null);
    setComment('');
    setErrorText('');
    setAcceptRating(null);
  };

  const handleConfirm = async () => {
    if (!mode) return;
    const text: string = comment.trim();
    if (mode === 'rejected' && text.length < 2) {
      setErrorText('请填写退回意见，至少 2 个字');
      return;
    }
    setErrorText('');
    const body: AcceptRequest = {
      accepted: mode === 'accepted',
      comment: text ? text : undefined,
    };
    if (mode === 'accepted' && acceptRating !== null) {
      body.rating = acceptRating;
    }
    try {
      await accept.mutateAsync({ id: demand.id, body });
      toast.success(mode === 'accepted' ? '验收通过，需求已结束' : '已退回执行人，需求回到执行中');
      closeDialog();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '验收操作失败，请稍后重试'));
    }
  };

  const openRateDialog = () => {
    setRateValue(demand.rating);
    setRateError('');
    setRateOpen(true);
  };

  const handleRate = async () => {
    if (rateValue === null) {
      setRateError('请选择 1-10 的评分');
      return;
    }
    setRateError('');
    try {
      await rate.mutateAsync({ id: demand.id, body: { rating: rateValue } });
      toast.success('评分已保存');
      setRateOpen(false);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '评分失败，请稍后重试'));
    }
  };

  if (!showAccept && !showRating) return null;

  return (
    <section className="space-y-3">
      {showAccept ? (
        <>
          <div className="space-y-1">
            <h3 className="text-[14px] font-semibold">验收</h3>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              执行完成后由你确认是否达到需求目标，退回需说明原因。
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              className="flex-1"
              onClick={() => setMode('accepted')}
              disabled={accept.isPending}
            >
              <CheckCircle2 aria-hidden="true" />
              验收通过
            </Button>
            <Button
              variant="outline"
              className="flex-1 text-destructive"
              onClick={() => setMode('rejected')}
              disabled={accept.isPending}
            >
              <Undo2 aria-hidden="true" />
              验收退回
            </Button>
          </div>
        </>
      ) : null}

      {showRating ? (
        <div className="space-y-2">
          <h3 className="text-[14px] font-semibold">验收评价</h3>
          {demand.rating !== null ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[13px]">
                我的评分：
                <span className="tnum font-semibold text-violet">{demand.rating}</span>
                <span className="tnum text-muted-foreground"> / 10</span>
              </span>
              {demand.ratedAt ? (
                <span className="tnum text-[12px] text-muted-foreground">
                  {formatDate(demand.ratedAt)}
                </span>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                className="gap-1 text-violet hover:bg-primary/10 hover:text-violet"
                onClick={openRateDialog}
              >
                <Star className="size-3.5" aria-hidden="true" />
                修改评分
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="gap-1 text-violet"
              onClick={openRateDialog}
            >
              <Star className="size-3.5" aria-hidden="true" />
              补评
            </Button>
          )}
        </div>
      ) : null}

      <Dialog
        open={mode !== null}
        onOpenChange={(open: boolean) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{mode ? MODE_COPY[mode].title : ''}</DialogTitle>
            <DialogDescription>
              {mode ? MODE_COPY[mode].description : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="accept-comment">
              验收意见
              {mode === 'rejected' ? (
                <span aria-hidden="true" className="text-destructive">*</span>
              ) : null}
            </Label>
            <Textarea
              id="accept-comment"
              rows={3}
              maxLength={500}
              value={comment}
              placeholder={
                mode === 'rejected'
                  ? '说明哪里不符合预期，方便执行人继续处理'
                  : '填写验收意见（可选）'
              }
              aria-invalid={Boolean(errorText)}
              onChange={(event) => setComment(event.target.value)}
            />
            {errorText ? (
              <p className="text-[13px] text-destructive">{errorText}</p>
            ) : null}
          </div>

          {mode === 'accepted' ? (
            <div className="space-y-2">
              <Label>验收打分（选填，1-10 分）</Label>
              <RatingPicker
                value={acceptRating}
                onChange={setAcceptRating}
                label="验收打分"
              />
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeDialog}
              disabled={accept.isPending}
            >
              取消
            </Button>
            <Button
              type="button"
              variant={mode === 'rejected' ? 'destructive' : 'default'}
              onClick={handleConfirm}
              disabled={accept.isPending}
            >
              {accept.isPending
                ? '提交中…'
                : mode === 'rejected'
                  ? '确认退回'
                  : '确认通过'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={rateOpen}
        onOpenChange={(open: boolean) => {
          if (!open) setRateOpen(false);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {demand.rating !== null ? '修改验收评分' : '验收评分'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-2">
            <Label>评分（1-10 分）</Label>
            <RatingPicker value={rateValue} onChange={setRateValue} label="验收评分" />
            {rateError ? (
              <p className="text-[13px] text-destructive">{rateError}</p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRateOpen(false)}
              disabled={rate.isPending}
            >
              取消
            </Button>
            <Button
              type="button"
              onClick={() => {
                void handleRate();
              }}
              disabled={rate.isPending}
            >
              {rate.isPending ? '保存中…' : '保存评分'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
};
