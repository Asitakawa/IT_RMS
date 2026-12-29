import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@client/src/components/ui/button';
import { StatusTag } from '@client/src/components/demand-tags';
import type { DemandStatus } from '@shared/api.interface';

const FLOW_STEPS: { title: string; caption: string }[] = [
  { title: '提交需求', caption: '填写表单并提交' },
  { title: '部门审批', caption: '逐级流转' },
  { title: 'IT 评估', caption: '三种结论' },
  { title: '执行跟进', caption: '看进度、可沟通' },
  { title: '验收评分', caption: '通过或不通过' },
];

const STATUS_ROWS: { status: DemandStatus; meaning: string; action: string }[] = [
  { status: 'new', meaning: '已提交，逐级审批流转中', action: '等待；完结前可撤销' },
  { status: 'pending_assignment', meaning: '部门暂无负责人，待管理员指派审批人', action: '等待' },
  { status: 'rejected', meaning: '审批未通过', action: '修改后重新提交' },
  { status: 'evaluating', meaning: '审批通过，评估处理方案中', action: '等待评估结论' },
  { status: 'on_hold', meaning: '评估为暂缓执行', action: '可查看原因与联系人' },
  { status: 'scheduled', meaning: '评估通过，待指派执行人', action: '等待' },
  { status: 'in_progress', meaning: '执行人推进任务中', action: '关注进度，评论区沟通' },
  { status: 'pending_acceptance', meaning: '执行任务全部完成', action: '去验收（可评分）' },
  { status: 'closed', meaning: '流程结束', action: '可补评/修改评分' },
  { status: 'declined', meaning: '评估结论为不做', action: '流程结束' },
  { status: 'cancelled', meaning: '提交人撤销或管理员终止', action: '流程结束' },
];

const TIPS: { title: string; text: string }[] = [
  {
    title: '飞书通知直达',
    text: '审批结果、进入评估、执行进度、待验收等关键节点都会发送飞书卡片，点链接直接打开对应需求。',
  },
  { title: '附件限制', text: '单个文件不超过 50MB，最多 10 个。' },
  { title: '评分规则', text: '1-10 分，验收时选填，验收完成后可补评或修改。' },
  {
    title: '概览页',
    text: '统计卡与「进行中」面板可快速定位自己的需求；标题区「新手指引」可随时重看操作引导。',
  },
  { title: '部门负责人', text: '待你处理的审批会出现在「我的审批」与概览「我的待办」中。' },
  { title: '甘特图', text: '以阶段条带展示每个需求的进度，默认只看未完结的，可切换显示已完结。' },
];

interface GuideSectionProps {
  num: string;
  title: string;
  where?: string;
  children: ReactNode;
}

const GuideSection: React.FC<GuideSectionProps> = ({ num, title, where, children }) => (
  <section className="mt-6 rounded-lg border border-border bg-card p-4 shadow-sm sm:p-6 md:p-7">
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="tnum text-xs font-bold tracking-[0.2em] text-violet">{num}</span>
      <h2 className="text-lg font-semibold">{title}</h2>
    </div>
    {where ? <p className="mt-1 text-[13px] text-muted-foreground">{where}</p> : null}
    <div className="mt-3.5">{children}</div>
  </section>
);

const BulletList: React.FC<{ children: ReactNode }> = ({ children }) => (
  <ul className="space-y-1.5 text-sm">{children}</ul>
);

const Bullet: React.FC<{ children: ReactNode }> = ({ children }) => (
  <li className="relative pl-4 before:absolute before:left-0 before:top-[0.65em] before:size-[5px] before:content-[''] before:rounded-full before:bg-primary">
    {children}
  </li>
);

const Branch: React.FC<{ label: string; children: ReactNode }> = ({ label, children }) => (
  <p className="mt-2.5 rounded-md border border-dashed border-border px-3.5 py-2.5 text-sm">
    <span className="font-semibold">{label}</span>
    {children}
  </p>
);

const ResultNote: React.FC<{ label: string; children: ReactNode }> = ({ label, children }) => (
  <p className="mt-4 rounded-md bg-primary/5 px-3.5 py-2.5 text-sm">
    <span className="font-semibold text-violet">{label}</span>
    {children}
  </p>
);

const SopPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-[860px] px-4 py-6 sm:px-6 md:py-10">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
          <div>
            <p className="text-xs font-semibold tracking-[0.25em] text-violet">IT 需求管理系统</p>
            <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight md:text-4xl">员工使用指南</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              从提交需求到验收完成的完整流程。关键节点会通过飞书通知你，点击通知卡片可直接打开对应需求。
            </p>
          </div>
          <Button asChild data-ai-section-type="button">
            <Link to="/">
              进入系统
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </header>

        <section className="mt-6 rounded-lg border border-border bg-card p-4 shadow-sm sm:p-6">
          <ol className="flex flex-col gap-5 sm:grid sm:grid-cols-5 sm:gap-2">
            {FLOW_STEPS.map((step, index) => (
              <li
                key={step.title}
                className="relative flex items-center gap-3 sm:flex-col sm:gap-2 sm:text-center"
              >
                {index < FLOW_STEPS.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-[calc(50%+22px)] top-4 hidden h-px w-[calc(100%-44px)] bg-border sm:block"
                  />
                ) : null}
                <span className="tnum flex size-8 shrink-0 items-center justify-center rounded-full border border-primary bg-card text-sm font-bold text-primary">
                  {index + 1}
                </span>
                <span className="leading-snug">
                  <span className="block text-sm font-semibold">{step.title}</span>
                  <span className="block text-xs text-muted-foreground">{step.caption}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <GuideSection num="01" title="提交需求" where="入口：左侧栏顶部「提交需求」按钮">
          <BulletList>
            <Bullet>
              填写<b>标题</b>与<b>需求描述</b>，选择<b>需求分类</b>、<b>所属部门</b>
              （均需选到具体小类/小部门）、<b>优先级</b>（高/中/低）。
            </Bullet>
            <Bullet>
              <b>期望完成日期</b>不能选择过去的日期；附件选填（单个不超过 50MB，最多 10 个）。
            </Bullet>
            <Bullet>
              表单会自动<b>预览审批链</b>：系统按部门匹配一级审批人，部门暂无负责人时可手动指定。
            </Bullet>
            <Bullet>
              填写内容<b>自动保存草稿</b>，中途关闭后再次进入可继续填写。
            </Bullet>
          </BulletList>
          <ResultNote label="提交后：">
            生成需求编号（XQ-日期-序号），状态进入 <StatusTag status="new" />
            ，审批人收到飞书通知。
          </ResultNote>
        </GuideSection>

        <GuideSection num="02" title="部门审批" where="在「我的需求」或需求详情页随时查看进展">
          <BulletList>
            <Bullet>
              需求先由<b>部门负责人一级审批</b>，再按审批链逐级流转；详情页「状态动态」可看到每一步。
            </Bullet>
            <Bullet>
              审批全部通过后进入 <StatusTag status="evaluating" />。
            </Bullet>
            <Bullet>
              需求完结前，你都可以在详情页操作面板<b>撤销需求</b>（撤销即终止流程，请谨慎操作）。
            </Bullet>
          </BulletList>
          <Branch label="如果被驳回：">
            状态显示 <StatusTag status="rejected" />
            ，在详情页修改需求后点击「重新提交」，审批链将重新开始。
          </Branch>
          <Branch label="如果显示「待指派审批」：">
            所属部门暂无负责人配置，等待管理员指派审批人即可，无需重新提交。
          </Branch>
        </GuideSection>

        <GuideSection num="03" title="IT 评估" where="进入评估时你会收到飞书通知">
          <BulletList>
            <Bullet>IT 评估人会给出结论，结果分三种：</Bullet>
          </BulletList>
          <Branch label="安排执行：">
            指定执行人并进入执行，需求经 <StatusTag status="scheduled" /> 转为{' '}
            <StatusTag status="in_progress" />
            ；详情页评估结论卡可查看结论、计划上线时间与执行方式。
          </Branch>
          <Branch label="暂定：">
            状态 <StatusTag status="on_hold" />
            ，详情页可查看暂定原因与联系人，后续会重新评估。
          </Branch>
          <Branch label="不予执行：">
            流程结束，状态 <StatusTag status="declined" />。
          </Branch>
        </GuideSection>

        <GuideSection num="04" title="执行跟进" where="随时在需求详情页查看">
          <BulletList>
            <Bullet>
              执行人会持续更新<b>任务进度</b>
              ；详情页可查看执行任务、进度百分比与更新记录（按轮次分组）。
            </Bullet>
            <Bullet>
              有补充信息或疑问，在详情页<b>评论区</b>留言，相关人员会收到通知。
            </Bullet>
          </BulletList>
          <ResultNote label="全部执行任务完成后：">
            状态变为 <StatusTag status="pending_acceptance" />，你将收到待验收通知。
          </ResultNote>
        </GuideSection>

        <GuideSection
          num="05"
          title="验收与评分"
          where="入口：需求详情页操作面板（也可从概览页「进行中」面板的待验收小节进入）"
        >
          <BulletList>
            <Bullet>
              <b>验收通过</b>：确认后流程结束，状态变为 <StatusTag status="closed" />
              ；可顺手填写 1-10 分满意度评分（选填）。
            </Bullet>
            <Bullet>
              <b>验收不通过</b>：说明问题后退回执行人，需求回到 <StatusTag status="in_progress" />
              ，系统自动开启新一轮执行任务，历史轮次保留可查。
            </Bullet>
            <Bullet>
              验收完成后仍可在详情页<b>补评或修改评分</b>。
            </Bullet>
          </BulletList>
        </GuideSection>

        <GuideSection num="附" title="状态速查">
          <div className="mt-1 overflow-x-auto rounded-lg border border-border">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-secondary/60 text-left">
                  <th className="whitespace-nowrap px-3 py-2 text-xs font-medium text-muted-foreground">
                    状态
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 text-xs font-medium text-muted-foreground">
                    含义
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 text-xs font-medium text-muted-foreground">
                    你要做什么
                  </th>
                </tr>
              </thead>
              <tbody>
                {STATUS_ROWS.map((row) => (
                  <tr key={row.status} className="border-t border-border">
                    <td className="px-3 py-2.5">
                      <StatusTag status={row.status} />
                    </td>
                    <td className="px-3 py-2.5">{row.meaning}</td>
                    <td className="px-3 py-2.5">{row.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GuideSection>

        <GuideSection num="附" title="小贴士">
          <ul className="grid gap-3 sm:grid-cols-2">
            {TIPS.map((tip) => (
              <li
                key={tip.title}
                className="rounded-md border border-border px-3.5 py-2.5 text-[13px] leading-relaxed"
              >
                <span className="font-semibold text-violet">{tip.title}</span>：{tip.text}
              </li>
            ))}
          </ul>
        </GuideSection>

        <footer className="mt-10 border-t border-border pt-4 text-[13px] text-muted-foreground">
          本指南覆盖普通员工视角的完整需求流程。使用中遇到系统问题或权限异常，请联系 IT 部门。
        </footer>
      </div>
    </div>
  );
};

export default SopPage;
