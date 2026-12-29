import type { DemandPhase } from '@shared/api.interface';

export interface PhasePalette extends Record<DemandPhase, string> {}

/** 需求阶段条带配色：用户已确认阶段多色方案，仅限甘特图内使用（AGENTS.md 设计规范已声明例外）；
 * 审批中蓝、待指派橙、驳回红、评估琥珀、暂定深琥珀、待分派浅紫、排队浅紫、执行紫主色、待验收青。 */
export const PHASE_PALETTE: PhasePalette = {
  new: '#60A5FA',
  pending_assignment: '#F97316',
  rejected: '#EF4444',
  evaluating: '#F59E0B',
  on_hold: '#B45309',
  scheduled: '#A78BFA',
  queued: '#C4B5FD',
  in_progress: '#571FAD',
  pending_acceptance: '#22D3EE',
};

export const getPhaseColor = (phase: DemandPhase): string => PHASE_PALETTE[phase];
