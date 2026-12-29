import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ReactECharts from 'echarts-for-react';
import dayjs from 'dayjs';
import type { EChartsOption } from 'echarts';
import type { TopLevelFormatterParams } from 'echarts/types/dist/shared';
import { Card } from '@/components/ui/card';
import {
  DEMAND_PHASES,
  DEMAND_PHASE_LABELS,
  DEMAND_STATUS_LABELS,
} from '@shared/api.interface';
import type { DemandPhase, DemandTimelineItem } from '@shared/api.interface';
import { getGanttPalette } from './gantt-colors';
import type { GanttPalette } from './gantt-colors';
import { getPhaseColor } from './phase-colors';
import { buildAdaptiveTimeAxis } from './gantt-axis';
import { useIsDesktop } from './use-is-desktop';

interface PhaseRow {
  demandId: string;
  demandNo: string;
  title: string;
  currentStatusLabel: string;
  dimmed: boolean;
}

interface SegmentDatum {
  demandId: string;
  demandNo: string;
  title: string;
  statusLabel: string;
  phase: DemandPhase;
  label: string;
  startMs: number;
  endMs: number;
  dimmed: boolean;
  archived: boolean;
  ongoing: boolean;
  terminated: boolean;
  /** 该需求存在超期未完成的任务（由调用方提供），阶段条描红边 */
  overdue: boolean;
}

interface ChartClickParams {
  dataIndex?: number;
}

interface DemandPhaseChartProps {
  items: DemandTimelineItem[];
  perspective: 'mine' | 'all';
  /** 存在超期未完成任务的 demandId 集合（需求时间线本身不含计划结束时间） */
  overdueDemandIds?: ReadonlySet<string>;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const EMPTY_DEMAND_IDS: ReadonlySet<string> = new Set<string>();

const DemandPhaseChart = ({
  items,
  perspective,
  overdueDemandIds = EMPTY_DEMAND_IDS,
}: DemandPhaseChartProps) => {
  const navigate = useNavigate();
  const [palette] = useState<GanttPalette>(() => getGanttPalette());
  const isDesktop = useIsDesktop();

  const rows = useMemo<PhaseRow[]>(() => {
    const sorted = [...items].sort((a: DemandTimelineItem, b: DemandTimelineItem) =>
      (a.segments[0]?.start ?? '').localeCompare(b.segments[0]?.start ?? ''),
    );
    return sorted.map((item: DemandTimelineItem) => ({
      demandId: item.demandId,
      demandNo: item.demandNo,
      title: item.title,
      currentStatusLabel: DEMAND_STATUS_LABELS[item.currentStatus],
      dimmed:
        item.currentStatus === 'closed' ||
        item.currentStatus === 'cancelled' ||
        (perspective === 'all' && item.archived),
    }));
  }, [items, perspective]);

  const segments = useMemo<SegmentDatum[]>(() => {
    const nowMs = dayjs().valueOf();
    const out: SegmentDatum[] = [];
    for (const item of items) {
      const dimmed =
        item.currentStatus === 'closed' ||
        item.currentStatus === 'cancelled' ||
        (perspective === 'all' && item.archived);
      for (const seg of item.segments) {
        const startMs = Date.parse(seg.start);
        const endMs = seg.end ? Date.parse(seg.end) : nowMs;
        if (endMs - startMs <= 0) continue;
        out.push({
          demandId: item.demandId,
          demandNo: item.demandNo,
          title: item.title,
          statusLabel: DEMAND_STATUS_LABELS[item.currentStatus],
          phase: seg.phase,
          label: seg.label,
          startMs,
          endMs,
          dimmed,
          archived: item.archived,
          ongoing: seg.end === null,
          terminated: false,
          overdue: overdueDemandIds.has(item.demandId),
        });
      }
      if (item.terminatedAt) {
        out.push({
          demandId: item.demandId,
          demandNo: item.demandNo,
          title: item.title,
          statusLabel: DEMAND_STATUS_LABELS[item.currentStatus],
          phase: 'rejected',
          label: '已终止',
          startMs: Date.parse(item.terminatedAt),
          endMs: Date.parse(item.terminatedAt) + ONE_DAY_MS,
          dimmed,
          archived: item.archived,
          ongoing: false,
          terminated: true,
          overdue: false,
        });
      }
    }
    return out;
  }, [items, overdueDemandIds, perspective]);

  const rowHeight = isDesktop ? 44 : 36;
  const chartHeight = Math.max(
    isDesktop ? 480 : 360,
    rows.length * rowHeight + (isDesktop ? 150 : 80),
  );

  const option = useMemo<EChartsOption>(() => {
    const todayTimestamp = dayjs().startOf('day').valueOf();
    const dataMin = segments.length
      ? Math.min(...segments.map((seg: SegmentDatum) => seg.startMs))
      : todayTimestamp;
    const dataMax = segments.length
      ? Math.max(...segments.map((seg: SegmentDatum) => seg.endMs))
      : todayTimestamp;
    const axisMin = Math.min(dataMin, todayTimestamp - ONE_DAY_MS);
    const axisMax = Math.max(dataMax, todayTimestamp + ONE_DAY_MS);
    const timeAxis = buildAdaptiveTimeAxis(axisMin, axisMax);

    // 移动端默认窗口：约 14 天，优先锚定今日，数据整体偏移时锚定数据端点
    const windowSpan = 13 * ONE_DAY_MS;
    let windowStart = todayTimestamp - 2 * ONE_DAY_MS;
    let windowEnd = todayTimestamp + 11 * ONE_DAY_MS;
    if (dataMax - dataMin <= windowSpan) {
      windowStart = dataMin;
      windowEnd = dataMax;
    } else if (dataMax < todayTimestamp) {
      windowEnd = dataMax;
      windowStart = dataMax - windowSpan;
    } else if (dataMin > todayTimestamp + 11 * ONE_DAY_MS) {
      windowStart = dataMin;
      windowEnd = dataMin + windowSpan;
    }
    windowStart = Math.max(windowStart, axisMin);
    windowEnd = Math.min(windowEnd, axisMax);

    const buildTooltip = (params: TopLevelFormatterParams): string => {
      const list = Array.isArray(params) ? params : [params];
      const dataIndex = list.length > 0 ? list[0].dataIndex : undefined;
      const datum =
        typeof dataIndex === 'number' ? segments[dataIndex] : undefined;
      if (!datum || datum.terminated) return '';
      const startText = dayjs(datum.startMs).format('YYYY-MM-DD HH:mm');
      const endText = datum.ongoing
        ? '至今'
        : dayjs(datum.endMs).format('YYYY-MM-DD HH:mm');
      const days = Math.max(
        1,
        Math.round((datum.endMs - datum.startMs) / ONE_DAY_MS),
      );
      const phaseSuffix =
        datum.label !== DEMAND_PHASE_LABELS[datum.phase]
          ? `（${DEMAND_PHASE_LABELS[datum.phase]}）`
          : '';
      return [
        `<div style="font-weight:600">${datum.demandNo} · ${datum.title}</div>`,
        `阶段：${datum.label}${phaseSuffix}`,
        `时间：${startText} 至 ${endText}（约 ${days} 天）`,
        `当前状态：${datum.statusLabel}`,
        ...(perspective === 'all' && datum.archived ? ['已归档'] : []),
      ].join('<br/>');
    };

    return {
      tooltip: {
        trigger: 'item',
        confine: true,
        formatter: buildTooltip,
      },
      grid: isDesktop
        ? { left: 8, right: 32, top: 28, bottom: 50, containLabel: true }
        : { left: 8, right: 20, top: 28, bottom: 8, containLabel: true },
      dataZoom: isDesktop
        ? [
            { type: 'inside', xAxisIndex: 0, filterMode: 'none' },
            {
              type: 'slider',
              xAxisIndex: 0,
              filterMode: 'none',
              height: 18,
              bottom: 8,
              start: 0,
              end: 100,
              borderColor: palette.grid,
              fillerColor: palette.grid,
              handleStyle: { color: palette.stroke, borderColor: palette.text },
              moveHandleStyle: { color: palette.grid },
              dataBackground: {
                lineStyle: { color: palette.grid },
                areaStyle: { color: palette.grid },
              },
              selectedDataBackground: {
                lineStyle: { color: palette.progress },
                areaStyle: { color: palette.pending },
              },
              textStyle: { color: palette.text },
            },
          ]
        : [
            {
              type: 'inside',
              xAxisIndex: 0,
              filterMode: 'none',
              startValue: windowStart,
              endValue: windowEnd,
            },
          ],
      xAxis: {
        type: 'time',
        min: axisMin,
        max: axisMax,
        minInterval: timeAxis.minInterval,
        maxInterval: timeAxis.maxInterval,
        axisLine: { lineStyle: { color: palette.grid } },
        axisTick: { show: false },
        axisLabel: {
          formatter: timeAxis.formatter,
          color: palette.text,
          fontSize: 12,
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          hideOverlap: true,
        },
        splitLine: {
          show: true,
          lineStyle: { color: palette.grid, type: 'dashed', opacity: 0.35 },
        },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rows.map((row: PhaseRow) =>
          isDesktop ? `${row.demandNo} ${row.title}` : row.demandNo,
        ),
        axisTick: { show: false },
        axisLine: { show: false },
        splitLine: { show: false },
        axisLabel: {
          width: isDesktop ? 260 : 108,
          overflow: 'break',
          lineHeight: 14,
          fontSize: 12,
          color: palette.text,
        },
      },
      series: [
        {
          type: 'custom',
          encode: { x: [1, 2], y: 0 },
          clip: true,
          data: segments.map((seg: SegmentDatum) => [
            rows.findIndex((row: PhaseRow) => row.demandId === seg.demandId),
            seg.startMs,
            seg.endMs,
          ]),
          renderItem: (params, api) => {
            const categoryIndex = Number(api.value(0));
            const start = api.coord([Number(api.value(1)), categoryIndex]);
            const end = api.coord([Number(api.value(2)), categoryIndex]);
            const bandHeight = api.size([0, 1])[1];
            const datum = segments[params.dataIndex];
            if (!datum) return { type: 'rect', shape: {} };
            if (datum.terminated) {
              return {
                type: 'rect',
                shape: {
                  x: start[0] - 1.5,
                  y: start[1] - bandHeight * 0.4,
                  width: 3,
                  height: bandHeight * 0.8,
                },
                style: { fill: palette.today },
              };
            }
            const height = Math.min(Math.max(bandHeight * 0.5, 10), 18);
            const width = Math.max(end[0] - start[0], 3);
            return {
              type: 'rect',
              shape: {
                x: start[0],
                y: start[1] - height / 2,
                width,
                height,
              },
              style: {
                fill: getPhaseColor(datum.phase),
                opacity: datum.dimmed ? 0.55 : 1,
                stroke: datum.overdue ? palette.today : palette.stroke,
                lineWidth: 1,
                radius: 2,
              },
            };
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: palette.today, type: 'dashed', width: 2 },
            label: {
              formatter: () => '今天',
              position: 'insideEndTop',
              color: palette.today,
              fontSize: 12,
            },
            data: [{ xAxis: todayTimestamp }],
          },
        },
      ],
    };
  }, [rows, segments, palette, isDesktop]);

  const onEvents = useMemo(
    () => ({
      click: (params: ChartClickParams) => {
        const datum =
          typeof params.dataIndex === 'number'
            ? segments[params.dataIndex]
            : undefined;
        if (datum) {
          navigate(
            perspective === 'all'
              ? `/manage/demands/${datum.demandId}`
              : `/demands/${datum.demandId}`,
          );
        }
      },
    }),
    [segments, navigate, perspective],
  );

  return (
    <Card className="@container min-w-0 overflow-hidden p-0">
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-3 py-3 @lg:gap-x-4 @lg:px-5"
        title="每条色带代表一个需求经历过的阶段，从左到右按时间排列；审批段按审批节点细分"
      >
        {DEMAND_PHASES.map((phase: DemandPhase) => (
          <span
            key={phase}
            className="inline-flex items-center gap-1.5 text-[12px] text-foreground"
          >
            <span
              className="size-2.5 rounded-[4px] border border-border"
              style={{ backgroundColor: getPhaseColor(phase) }}
              aria-hidden="true"
            />
            {DEMAND_PHASE_LABELS[phase]}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 text-[12px] text-foreground">
          <span
            className="h-3 w-px border-l border-dashed"
            style={{ borderColor: palette.today }}
            aria-hidden="true"
          />
          今天
        </span>
        <span className="inline-flex items-center gap-1.5 text-[12px] text-foreground">
          <span
            className="size-2.5 rounded-[4px] border"
            style={{ borderColor: palette.today }}
            aria-hidden="true"
          />
          超期未完成
        </span>
        <span className="w-full text-xs leading-5 text-muted-foreground @5xl:ml-auto @5xl:w-auto">
          审批段按节点切分，点击条形可查看需求详情
        </span>
      </div>
      <ReactECharts
        option={option}
        theme="ud"
        notMerge
        className="w-full"
        style={{ height: chartHeight }}
        onEvents={onEvents}
      />
    </Card>
  );
};

export default DemandPhaseChart;
