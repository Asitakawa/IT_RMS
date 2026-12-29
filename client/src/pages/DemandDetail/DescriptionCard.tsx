import type { DemandDetail } from '@shared/api.interface';
import { DetailCard } from './DetailCard';

interface DescriptionCardProps {
  demand: DemandDetail;
}

export const DescriptionCard = ({ demand }: DescriptionCardProps) => {
  return (
    <DetailCard title="需求描述">
      <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-foreground break-words">
        {demand.description || '未填写需求描述'}
      </p>
    </DetailCard>
  );
};
