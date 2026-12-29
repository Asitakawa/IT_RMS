import { Link } from 'react-router-dom';
import { ArrowRight, BellRing, FileText, Map, SearchCheck } from 'lucide-react';
import type { ReactNode } from 'react';

import { Image } from '@client/src/components/ui/image';
import { Button } from '@client/src/components/ui/button';
import { StatusTag } from '@client/src/components/demand-tags';
import type { DemandStatus } from '@shared/api.interface';

import overviewImg from '@client/src/assets/intro/overview.png';
import newDemandImg from '@client/src/assets/intro/new-demand.png';
import detailImg from '@client/src/assets/intro/detail.png';
import myDemandsImg from '@client/src/assets/intro/my-demands.png';
import ganttImg from '@client/src/assets/intro/gantt.png';
import approvalsImg from '@client/src/assets/intro/approvals.png';

const HIGHLIGHTS: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <FileText className="size-4" />,
    title: '需求一处提交',
    text: '不用再发邮件、找聊天记录：填一张表单，需求编号、审批链路、执行跟进全部自动归档。',
  },
  {
    icon: <SearchCheck className="size-4" />,
    title: '进度全程可见',
    text: '审批走到哪一步、执行到百分之几、什么时候待验收，打开详情页一目了然，不用追着问。',
  },
  {
    icon: <BellRing className="size-4" />,
    title: '飞书通知直达',
    text: '审批结果、进入评估、执行进度、待验收等关键节点自动推送飞书卡片，点链接直接打开对应需求。',
  },
];

const JOURNEY: { step: string; title: string; text: string }[] = [
  { step: '1', title: '提交需求', text: '填写标题、描述、分类与部门，提交前可预览整条审批链' },
  { step: '2', title: '部门审批', text: '部门负责人逐级审批，驳回会写明原因，可修改后重新提交' },
  { step: '3', title: 'IT 评估', text: 'IT 评估工时与上线时间，给出进入执行 / 暂缓 / 不予执行的结论' },
  { step: '4', title: '执行跟进', text: '执行人更新进度，你可以在评论区随时补充信息' },
  { step: '5', title: '验收评分', text: '执行完成后验收：通过可打 1-10 分满意度，不通过自动开启新一轮执行' },
];

const PAGES: {
  num: string;
  title: string;
  path: string;
  intro: string;
  points: string[];
  shot: string;
  alt: string;
}[] = [
  {
    num: '01',
    title: '概览',
    path: '打开应用后的首页',
    intro: '进来第一眼：你的需求现在都在什么阶段，接下来要做什么，这一页全都有。',
    points: [
      '「进行中」面板按审批中、评估中、执行中、验收中分组，点击直达对应列表',
      '四张统计卡（被驳回 / 评估不通过 / 暂时挂起 / 已验收完成）汇总你提交需求的去向',
      '「我的待办」把要你处理的事项排在最前面，「最近需求」记录最新动态',
      '第一次使用时自动播放新手指引，之后可从标题区「新手指引」按钮随时重看',
    ],
    shot: overviewImg,
    alt: '概览页截图：进行中面板、统计卡、我的待办与最近需求',
  },
  {
    num: '02',
    title: '提交需求',
    path: '侧栏「提交需求」按钮',
    intro: '一切的起点。填一张表单，把需求说清楚，系统会自动匹配审批流并通知对应负责人。',
    points: [
      '分类和部门都选到大类后继续选小类，越准确流转越快',
      '审批流预览卡会提前告诉你要经过哪些节点、谁来审批',
      '期望上线日期、附件（单个不超过 50MB，最多 10 个）按需填写',
      '填写过程中自动保存草稿，中途离开不会丢',
    ],
    shot: newDemandImg,
    alt: '提交需求表单页截图：已填写示例需求，底部显示审批流预览卡',
  },
  {
    num: '03',
    title: '需求详情',
    path: '任意列表点击需求标题',
    intro: '一个需求的全貌：描述、评估结论、执行任务、操作面板与状态动态都在这里，也是你大部分操作的落点。',
    points: [
      '右侧操作面板按你的身份显示可用操作：验收、撤销、评论等',
      '「状态动态」完整记录每一步流转：谁在什么时间做了什么',
      '执行任务区展示计划起止、进度与实际工时，任务完成进入待验收',
      '评论区可以随时补充背景信息，被 @ 的同事会收到通知',
    ],
    shot: detailImg,
    alt: '需求详情页截图：左侧描述与评论区，右侧操作面板与状态动态',
  },
  {
    num: '04',
    title: '我的需求',
    path: '侧栏「我的需求」',
    intro: '你提交过的需求全在这里，支持按状态、关键词筛选，验收完成的需求也保留可查。',
    points: [
      '列表展示编号、状态、优先级、期望日期等关键信息，点击行进入详情',
      '状态筛选按阶段分组，快速找到「审批中」「执行中」的需求',
      '被驳回的需求从这里进入详情修改后重新提交',
    ],
    shot: myDemandsImg,
    alt: '我的需求列表页截图：状态筛选与需求列表',
  },
  {
    num: '05',
    title: '甘特图',
    path: '侧栏「甘特图」',
    intro: '以时间轴条带展示每个需求的阶段跨度：审批、评估、执行、验收各阶段颜色区分，进度一眼看全。',
    points: [
      '默认只显示未完结需求，打开「显示已完结」可看到全部',
      '条带按阶段分色，悬停查看节点详情',
      '超期未完成的执行任务会在条带上标红提示',
    ],
    shot: ganttImg,
    alt: '甘特图页截图：三条需求按阶段分色的横跨时间轴条带',
  },
  {
    num: '06',
    title: '我的审批',
    path: '侧栏「我的审批」',
    intro: '如果你是部门负责人：待你审批的需求集中在这里，通过、驳回、转交一站式处理。',
    points: [
      '「待我审批」只显示当前轮到你处理的节点，处理完自动流转到下一节点',
      '审批意见会记录在需求的状态动态中，驳回时填写原因帮助提交人改进',
      '「已处理」保留历史审批记录，可随时回溯',
    ],
    shot: approvalsImg,
    alt: '我的审批页截图：待我审批列表与处理按钮',
  },
];

const STATUS_ROWS: { status: DemandStatus; meaning: string; action: string }[] = [
  { status: 'new', meaning: '逐级审批流转中', action: '等待审批，完结前可撤销' },
  { status: 'rejected', meaning: '审批未通过', action: '查看原因，修改后重新提交' },
  { status: 'evaluating', meaning: 'IT 评估处理方案中', action: '等待评估结论' },
  { status: 'in_progress', meaning: '执行人推进任务中', action: '关注进度，评论区沟通' },
  { status: 'pending_acceptance', meaning: '执行任务全部完成', action: '去验收（可打分）' },
  { status: 'closed', meaning: '流程结束', action: '可补评或修改满意度评分' },
  { status: 'on_hold', meaning: '评估为暂缓执行', action: '可查看暂缓原因与联系人' },
  { status: 'declined', meaning: '评估结论为不做', action: '流程结束' },
];

const TIPS: string[] = [
  '审批结果、进入评估、执行进度、待验收等关键节点都会推送飞书卡片通知，点击链接直达需求详情。',
  '附件单个文件不超过 50MB，最多 10 个；图片、文档、压缩包都支持。',
  '满意度评分 1-10 分：验收时选填，验收完成后可补评或修改。',
  '被驳回不是终点：按审批意见修改后重新提交，会重新走审批链。',
];

const SectionHeading: React.FC<{ kicker: string; title: string; children?: ReactNode }> = ({
  kicker,
  title,
  children,
}) => (
  <div className="mt-12 first:mt-0">
    <p className="text-xs font-semibold tracking-[0.25em] text-violet">{kicker}</p>
    <h2 className="mt-2 text-3xl font-bold tracking-tight">{title}</h2>
    {children ? <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{children}</p> : null}
  </div>
);

const PageSection: React.FC<{
  num: string;
  title: string;
  path: string;
  intro: string;
  points: string[];
  shot: string;
  alt: string;
}> = ({ num, title, path, intro, points, shot, alt }) => (
  <section className="mt-10 rounded-lg border border-border bg-card p-4 shadow-sm sm:p-6 md:p-7">
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="tnum text-xs font-bold tracking-[0.2em] text-violet">{num}</span>
      <h3 className="text-lg font-semibold">{title}</h3>
      <span className="text-[13px] text-muted-foreground">· {path}</span>
    </div>
    <p className="mt-2.5 text-sm leading-relaxed">{intro}</p>
    <ul className="mt-4 space-y-1.5 text-sm">
      {points.map((point: string) => (
        <li key={point} className="relative pl-4 before:absolute before:left-0 before:top-[0.65em] before:size-[5px] before:rounded-full before:bg-primary before:content-['']">
          {point}
        </li>
      ))}
    </ul>
    <figure className="mt-5 overflow-hidden rounded-lg border border-border shadow-sm">
      <Image src={shot} alt={alt} className="w-full" loading="lazy" decoding="async" />
    </figure>
  </section>
);

const IntroPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-[960px] px-4 py-6 sm:px-6 md:py-10">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
          <div>
            <p className="text-xs font-semibold tracking-[0.25em] text-violet">产品介绍</p>
            <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight md:text-4xl">IT 需求管理系统</h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
              把公司各部门对 IT 部门的需求收进一处：从提交、审批、评估到执行、验收，
              全流程线上流转，进度随时可查，关键节点飞书直达。
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild data-ai-section-type="button">
              <Link to="/demands/new">
                提交我的第一个需求
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" data-ai-section-type="button">
              <Link to="/sop">查看使用指南</Link>
            </Button>
          </div>
        </header>

        <section className="mt-10 grid gap-4 md:grid-cols-3" data-ai-section-type="card-list">
          {HIGHLIGHTS.map((item: { icon: ReactNode; title: string; text: string }) => (
            <div key={item.title} className="rounded-lg border border-border bg-card p-5 shadow-sm">
              <span className="flex size-9 items-center justify-center rounded-md bg-primary/10 text-violet">
                {item.icon}
              </span>
              <h3 className="mt-3 text-base font-semibold">{item.title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{item.text}</p>
            </div>
          ))}
        </section>

        <SectionHeading kicker="流程" title="一次需求的完整旅程">
          五步走完从想法到上线的全过程，每一步的进度与结论都记录在需求详情里。
        </SectionHeading>
        <ol className="mt-6 grid gap-3 md:grid-cols-5">
          {JOURNEY.map((item: { step: string; title: string; text: string }) => (
            <li
              key={item.step}
              className="rounded-lg border border-border bg-card p-4 shadow-sm"
            >
              <span className="tnum inline-flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-violet">
                {item.step}
              </span>
              <h3 className="mt-2.5 text-sm font-semibold">{item.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.text}</p>
            </li>
          ))}
        </ol>

        <SectionHeading kicker="页面导览" title="你会用到的六个页面">
          按使用频率排列。前三个几乎每天都会打开，后面的按需查看。
        </SectionHeading>
        <div>
          {PAGES.map((page) => (
            <PageSection key={page.num} {...page} />
          ))}
        </div>

        <SectionHeading kicker="速查" title="需求状态与你要做的事" />
        <div className="mt-6 overflow-hidden rounded-lg border border-border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">状态</th>
                <th className="px-4 py-2.5 font-medium">含义</th>
                <th className="px-4 py-2.5 font-medium">你要做什么</th>
              </tr>
            </thead>
            <tbody>
              {STATUS_ROWS.map((row: { status: DemandStatus; meaning: string; action: string }) => (
                <tr key={row.status} className="border-b border-border last:border-b-0">
                  <td className="px-4 py-2.5">
                    <StatusTag status={row.status} />
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{row.meaning}</td>
                  <td className="px-4 py-2.5">{row.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <SectionHeading kicker="小贴士" title="开始使用前，知道这些就够了" />
        <ul className="mt-6 space-y-2">
          {TIPS.map((tip: string) => (
            <li
              key={tip}
              className="rounded-lg border border-border bg-card px-4 py-3 text-sm shadow-sm"
            >
              {tip}
            </li>
          ))}
        </ul>

        <section className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-primary/5 p-7">
          <div>
            <h2 className="text-xl font-semibold">准备好了？现在就提交你的第一个需求</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              表单不到两分钟填完，提交后马上能在「我的需求」里看到它。
            </p>
          </div>
          <Button asChild size="lg" data-ai-section-type="button">
            <Link to="/demands/new">
              开始提交
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        </section>

        <footer className="mt-10 border-t border-border/60 pt-6 text-center text-xs text-muted-foreground">
          IT 需求管理系统 · 点击右上角「查看使用指南」阅读完整操作说明
        </footer>
      </div>
    </div>
  );
};

export default IntroPage;
