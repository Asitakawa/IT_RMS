import type { ExecutionStatus } from '@shared/api.interface';

/** 甘特图配色：全部从主题 CSS 变量读取，转成 hex 后交给 ECharts（ECharts 只接受 hex）
 * 主序列草绿（chart-1），其余系列按重要度取灰阶递减（chart-2..5），
 * 今日竖线用异常红，条带描边用白色 1px。
 */
export interface GanttPalette {
  /** 待开始：灰阶递减（chart-3） */
  pending: string;
  /** 进行中：主序列草绿（chart-1） */
  progress: string;
  /** 已完成：次级灰（chart-2） */
  done: string;
  /** 今日竖线：异常红 */
  today: string;
  /** 网格与轴线（chart-5 浅灰） */
  grid: string;
  /** 条带描边：白色 1px */
  stroke: string;
  /** 图例/坐标轴文字（前景色） */
  text: string;
}

/** --chart-1 草绿、--chart-2..5 灰阶递减、--destructive 异常红、--foreground 正文 */
const FALLBACK_PALETTE: GanttPalette = {
  pending: '#9CA3AF',
  progress: '#A0E870',
  done: '#6B7280',
  today: '#EF4444',
  grid: '#E5E7EB',
  stroke: '#FFFFFF',
  text: '#1D2025',
};

const toHexChannel = (value: number): string => {
  const hex = Math.round(value).toString(16);
  return hex.length === 1 ? `0${hex}` : hex;
};

const hslToHex = (hue: number, saturation: number, lightness: number): string => {
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number): number => {
    const k = (n + hue / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return `#${toHexChannel(channel(0) * 255)}${toHexChannel(channel(8) * 255)}${toHexChannel(
    channel(4) * 255,
  )}`;
};

const toHexColor = (raw: string): string | null => {
  const hslMatch = /hsl(a)?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/i.exec(raw);
  if (hslMatch) {
    return hslToHex(Number(hslMatch[2]), Number(hslMatch[3]), Number(hslMatch[4]));
  }
  const bareMatch = /^([\d.]+)[\s,]+([\d.]+)%[\s,]+([\d.]+)%$/.exec(raw);
  if (bareMatch) {
    return hslToHex(Number(bareMatch[1]), Number(bareMatch[2]), Number(bareMatch[3]));
  }
  if (/^#[0-9a-f]{3,8}$/i.test(raw)) {
    return raw;
  }
  return null;
};

/** 读取主题变量的实际色值，读不到或无法解析时回退到 ECharts 调色 */
export const readCssColor = (varName: string, fallback: string): string => {
  if (typeof window === 'undefined') return fallback;
  const raw = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
  if (!raw) return fallback;
  return toHexColor(raw) ?? fallback;
};

/** 一次性读取当前主题下的甘特图配色 */
export const getGanttPalette = (): GanttPalette => ({
  pending: readCssColor('--chart-3', FALLBACK_PALETTE.pending),
  progress: readCssColor('--chart-1', FALLBACK_PALETTE.progress),
  done: readCssColor('--chart-2', FALLBACK_PALETTE.done),
  today: readCssColor('--destructive', FALLBACK_PALETTE.today),
  grid: readCssColor('--chart-5', FALLBACK_PALETTE.grid),
  stroke: FALLBACK_PALETTE.stroke,
  text: readCssColor('--foreground', FALLBACK_PALETTE.text),
});

/** 同色系加深（ratio 越大越深），用于任务条带内的进度覆盖层 */
export const darkenHex = (hex: string, ratio = 0.3): string => {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return hex;
  const value = parseInt(match[1], 16);
  const channel = (shift: number): number =>
    Math.round(((value >> shift) & 0xff) * (1 - Math.min(Math.max(ratio, 0), 1)));
  return `#${channel(16).toString(16).padStart(2, '0')}${channel(8)
    .toString(16)
    .padStart(2, '0')}${channel(0).toString(16).padStart(2, '0')}`;
};

/** 执行状态 → 条形颜色（待开始走灰阶，进行中走草绿主序列，已完成走次级灰） */
export const getStatusColor = (
  palette: GanttPalette,
  status: ExecutionStatus,
): string => {
  if (status === 'done') return palette.done;
  if (status === 'in_progress') return palette.progress;
  return palette.pending;
};
