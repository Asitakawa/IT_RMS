/** 数据分析看板配色：全部从主题 CSS 变量读取并转成 hex（ECharts 只接受 hex）。
 * 主序列草绿（--chart-1），其余按重要度取灰阶递减（--chart-2..5），
 * 只有「驳回」「高优先级」使用异常红（--destructive），不引入第三色相。
 */
export interface AnalyticsPalette {
  /** 主序列：草绿 chart-1 */
  primary: string;
  /** 异常红：仅用于驳回 / 高优先级 */
  destructive: string;
  /** 深灰 chart-2 */
  gray1: string;
  /** 中灰 chart-3 */
  gray2: string;
  /** 浅灰 chart-4 */
  gray3: string;
  /** 卡片底色：用于灰阶再向浅处混色 */
  surface: string;
  /** 坐标轴 / 轴文字 */
  text: string;
  /** 刻度 / 图例 / tooltip 文字（muted-foreground 同级灰） */
  textMuted: string;
  /** 网格与轴线 */
  grid: string;
}

const FALLBACK_PALETTE: AnalyticsPalette = {
  primary: '#A0E870',
  destructive: '#EF4444',
  gray1: '#6B7280',
  gray2: '#9CA3AF',
  gray3: '#D1D5DB',
  surface: '#FFFFFF',
  text: '#1D2025',
  textMuted: '#6E7683',
  grid: '#E5E7EB',
};

const toHexChannel = (value: number): string => {
  const hex = Math.round(value).toString(16);
  return hex.length === 1 ? `0${hex}` : hex;
};

const hslToHex = (
  hue: number,
  saturation: number,
  lightness: number,
): string => {
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number): number => {
    const k = (n + hue / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return `#${toHexChannel(channel(0) * 255)}${toHexChannel(
    channel(8) * 255,
  )}${toHexChannel(channel(4) * 255)}`;
};

const normalizeHex = (hex: string): string | null => {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(hex);
  if (short) {
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  }
  return /^#[0-9a-f]{6}$/i.test(hex) ? hex : null;
};

const toHexColor = (raw: string): string | null => {
  const hslMatch =
    /hsl(a)?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/i.exec(raw);
  if (hslMatch) {
    return hslToHex(
      Number(hslMatch[2]),
      Number(hslMatch[3]),
      Number(hslMatch[4]),
    );
  }
  const bareMatch = /^([\d.]+)[\s,]+([\d.]+)%[\s,]+([\d.]+)%$/.exec(raw);
  if (bareMatch) {
    return hslToHex(
      Number(bareMatch[1]),
      Number(bareMatch[2]),
      Number(bareMatch[3]),
    );
  }
  return normalizeHex(raw);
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

const parseHexChannels = (hex: string): [number, number, number] => {
  const normalized = normalizeHex(hex) ?? FALLBACK_PALETTE.surface;
  return [
    Number.parseInt(normalized.slice(1, 3), 16),
    Number.parseInt(normalized.slice(3, 5), 16),
    Number.parseInt(normalized.slice(5, 7), 16),
  ];
};

/** 两个 hex 按比例混色（ratio=0 取 from，ratio=1 取 to），用于生成灰阶递阶 */
export const mixHex = (from: string, to: string, ratio: number): string => {
  const start = parseHexChannels(from);
  const end = parseHexChannels(to);
  const weight = Math.min(Math.max(ratio, 0), 1);
  const channels = start.map((value: number, index: number) =>
    toHexChannel(value + (end[index] - value) * weight),
  );
  return `#${channels.join('')}`;
};

/** 一次性读取当前主题下的看板配色 */
export const getAnalyticsPalette = (): AnalyticsPalette => ({
  primary: readCssColor('--chart-1', FALLBACK_PALETTE.primary),
  destructive: readCssColor('--destructive', FALLBACK_PALETTE.destructive),
  gray1: readCssColor('--chart-2', FALLBACK_PALETTE.gray1),
  gray2: readCssColor('--chart-3', FALLBACK_PALETTE.gray2),
  gray3: readCssColor('--chart-4', FALLBACK_PALETTE.gray3),
  surface: readCssColor('--card', FALLBACK_PALETTE.surface),
  text: readCssColor('--foreground', FALLBACK_PALETTE.text),
  textMuted: readCssColor('--muted-foreground', FALLBACK_PALETTE.textMuted),
  grid: readCssColor('--chart-5', FALLBACK_PALETTE.grid),
});

/** 按量级排名生成配色：第 1 名草绿，其余灰阶递减并继续向浅处递阶 */
export const buildRankRamp = (
  palette: AnalyticsPalette,
  count: number,
): string[] => {
  const ramp: string[] = [];
  for (let index = 0; index < count; index += 1) {
    if (index === 0) {
      ramp.push(palette.primary);
    } else if (index === 1) {
      ramp.push(palette.gray1);
    } else if (index === 2) {
      ramp.push(palette.gray2);
    } else if (index === 3) {
      ramp.push(palette.gray3);
    } else {
      const lighten = Math.min(0.2 + (index - 3) * 0.2, 0.85);
      ramp.push(mixHex(palette.gray2, palette.surface, lighten));
    }
  }
  return ramp;
};
