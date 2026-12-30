import type { ApprovalTaskItem, DemandStatus, EvaluationSignMode } from '@shared/api.interface';

export const SIGN_MODE_NAME: Record<EvaluationSignMode, string> = {
  any: '或签',
  all: '会签',
};

export const SIGN_MODE_RULE: Record<EvaluationSignMode, string> = {
  any: '首个有效提交的结论和方案直接生效，其余评估任务自动跳过。',
  all: '全员提交后，结论按「不予执行 > 暂定挂起 > 进入执行」确定。多人给出最终结论时，采用其中排名最前者的整套方案，包括执行人、工时和排期。',
};

/** 服务端按本轮冻结的顺序返回，即使当前用户无权查看方案，也不要按提交时间重排。 */
export function currentEvaluations(tasks: ApprovalTaskItem[]): ApprovalTaskItem[] {
  const evaluations = tasks.filter(task => task.approverType === 'evaluation');
  const last = evaluations.reduce((max, task) => Math.max(max, task.nodeOrder), 0);
  return evaluations.filter(task => task.nodeOrder === last);
}

/** 以服务端返回的实际流转状态提示，个人提交的结论可能与会签结果不同。 */
export function evaluationReceipt(status: DemandStatus): string {
  switch (status) {
    case 'evaluating': return '你的评估已提交，等待其余评估人提交后定案';
    case 'in_progress': return '评估完成，需求已进入执行';
    case 'scheduled': return '评估完成，等待分派执行任务';
    case 'on_hold': return '评估完成，需求暂定挂起';
    case 'declined': return '评估完成，最终结论为不予执行';
    default: return '评估已提交，最新进展请查看需求详情';
  }
}
