// GitHub shows one file or the other, by the theme of the reader
export const Themes = {
  dark: {
    mss: "#4CAF50",
    mst: "#9F86F0",
    text: "#E6EAEF",
    muted: "#9BA3AD",
    line: "#30363D",
  },
  light: {
    mss: "#2E9E44",
    mst: "#8B6FD6",
    text: "#21272D",
    muted: "#59636E",
    line: "#D1D9E0",
  },
};
export type Theme = (typeof Themes)[keyof typeof Themes];

const Width = 900;
const Font = `font-family="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"`;

type TextOptions = {
  size?: number;
  weight?: number;
  anchor?: "start" | "middle" | "end";
};

function drawText(
  x: number,
  y: number,
  text: string,
  color: string,
  { size = 13, weight = 400, anchor = "start" }: TextOptions = {}
) {
  return `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${text}</text>`;
}

function drawLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string
) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}"/>`;
}

// Square where it starts, round where the value is
function drawBar(
  from: number,
  to: number,
  y: number,
  height: number,
  color: string
) {
  const direction = Math.sign(to - from) || 1;
  const radius = Math.min(4, Math.abs(to - from));
  const end = to - radius * direction;
  return `<path d="M${from} ${y}H${end}Q${to} ${y} ${to} ${y + radius}V${y + height - radius}Q${to} ${y + height} ${end} ${y + height}H${from}Z" fill="${color}"/>`;
}

function drawLegend(theme: Theme, y: number, mss: string, mst: string) {
  return [
    `<rect x="0" y="${y - 10}" width="12" height="12" rx="3" fill="${theme.mss}"/>`,
    drawText(18, y, mss, theme.text),
    `<rect x="${Width / 2 - 200}" y="${y - 10}" width="12" height="12" rx="3" fill="${theme.mst}"/>`,
    drawText(Width / 2 - 182, y, mst, theme.text),
  ];
}

function wrap(title: string, height: number, content: string[]) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Width}" height="${height}" viewBox="0 0 ${Width} ${height}" role="img" ${Font}>
<title>${title}</title>
${content.join("\n")}
</svg>
`;
}

export type Panel = {
  title: string;
  detail: string;
  mss: number;
  mst: number;
  format(value: number): string;
};

export function drawPanels(title: string, panels: Panel[], theme: Theme) {
  const gap = 60;
  const width = (Width - gap) / 2;
  const height = 132;
  const barWidth = width - 90;
  const content = drawLegend(theme, 14, "mobx-simple-store", "mobx-state-tree");
  panels.forEach(({ title, detail, mss, mst, format }, index) => {
    const x = (index % 2) * (width + gap);
    const y = 44 + Math.floor(index / 2) * height;
    const max = Math.max(mss, mst);
    content.push(
      drawText(x, y + 14, title, theme.text, { size: 15, weight: 600 }),
      drawText(x, y + 33, detail, theme.muted, { size: 12 })
    );
    [mss, mst].forEach((value, row) => {
      const end = x + (value / max) * barWidth;
      const barY = y + 45 + row * 24;
      content.push(
        drawBar(x, end, barY, 18, row === 0 ? theme.mss : theme.mst),
        drawText(end + 8, barY + 14, format(value), theme.text, { weight: 600 })
      );
    });
    content.push(drawLine(x, y + 42, x, y + 90, theme.line));
  });
  return wrap(title, 44 + Math.ceil(panels.length / 2) * height - 24, content);
}

export type TimeRow = {
  label: string;
  group: string;
  mss: number;
  mst: number;
  result: string;
};

export function formatRatio(ratio: number) {
  const times = ratio < 1 ? 1 / ratio : ratio;
  return `${times >= 10 ? Math.round(times) : times.toFixed(1)}×`;
}

const Ticks = [0.001, 0.01, 0.1, 1, 10, 100, 1000, 10_000, 100_000];

// One line for each task, with a dot for the time of each library. The scale is
// logarithmic, so the same distance is always the same number of times faster.
export function drawTimes(
  title: string,
  rows: TimeRow[],
  format: (ms: number) => string,
  theme: Theme
) {
  const left = 450;
  const right = Width - 150;
  const rowHeight = 25;
  const top = 62;
  const times = rows.flatMap(({ mss, mst }) => [mss, mst]);
  const min = Math.log(Math.min(...times));
  const max = Math.log(Math.max(...times));
  const scale = (ms: number) =>
    left + ((Math.log(ms) - min) / (max - min)) * (right - left);
  const marks: string[] = [];
  let y = top;
  let group = "";
  for (const { label, mss, mst, result, ...row } of rows) {
    if (row.group !== group) {
      group = row.group;
      y += 8;
      marks.push(drawText(0, y + 14, group, theme.text, { weight: 600 }));
      y += rowHeight;
    }
    const isMssFirst = mss <= mst;
    const small = { size: 12, weight: 600 };
    const before = { ...small, anchor: "end" } as const;
    marks.push(
      drawText(0, y + 13, label, theme.muted),
      drawGap(scale(mss), scale(mst), y + 9, theme.muted),
      drawDot(scale(mst), y + 9, theme.mst),
      drawDot(scale(mss), y + 9, theme.mss),
      drawText(
        scale(Math.min(mss, mst)) - 10,
        y + 13,
        format(isMssFirst ? mss : mst),
        theme.text,
        before
      ),
      drawText(
        scale(Math.max(mss, mst)) + 10,
        y + 13,
        format(isMssFirst ? mst : mss),
        theme.text,
        small
      ),
      drawText(Width, y + 13, result, theme.text, before)
    );
    y += rowHeight;
  }
  const axis = Ticks.filter(
    (tick) => Math.log(tick) >= min && Math.log(tick) <= max
  ).flatMap((tick) => [
    drawLine(scale(tick), top - 6, scale(tick), y, theme.line),
    drawText(
      scale(tick),
      top - 14,
      tick < 1000 ? `${tick} ms` : `${tick / 1000} s`,
      theme.muted,
      { size: 12, anchor: "middle" }
    ),
  ]);
  return wrap(title, y + 8, [
    ...drawLegend(theme, 14, "mobx-simple-store", "mobx-state-tree"),
    drawText(0, top - 14, "Time of each task, left is faster", theme.muted, {
      size: 12,
    }),
    drawText(Width, top - 14, "Faster", theme.muted, {
      size: 12,
      anchor: "end",
    }),
    ...axis,
    ...marks,
  ]);
}

function drawDot(x: number, y: number, color: string) {
  return `<circle cx="${x}" cy="${y}" r="5" fill="${color}"/>`;
}

function drawGap(from: number, to: number, y: number, color: string) {
  return `<line x1="${from}" y1="${y}" x2="${to}" y2="${y}" stroke="${color}" stroke-width="2" opacity="0.6"/>`;
}
