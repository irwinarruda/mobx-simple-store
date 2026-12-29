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

export type RatioRow = {
  label: string;
  group: string;
  ratio: number;
  low: number;
  high: number;
  isClear: boolean;
};

export function formatRatio(ratio: number) {
  const times = ratio < 1 ? 1 / ratio : ratio;
  return `${times >= 10 ? Math.round(times) : times.toFixed(1)}×`;
}

// Bars grow from "same speed" to the side of the faster library. The scale is
// logarithmic, so 2× faster and 2× slower have the same length.
export function drawRatios(title: string, rows: RatioRow[], theme: Theme) {
  const left = 430;
  const right = Width - 50;
  const rowHeight = 25;
  const top = 62;
  const min = Math.min(...rows.map((row) => row.low), 0.5);
  const max = Math.max(...rows.map((row) => row.high), 2);
  const scale = (value: number) =>
    left +
    ((Math.log(value) - Math.log(min)) / (Math.log(max) - Math.log(min))) *
      (right - left);
  const content = drawLegend(
    theme,
    14,
    "mobx-simple-store is faster",
    "mobx-state-tree is faster"
  );
  const center = scale(1);
  let y = top;
  let group = "";
  const marks: string[] = [];
  for (const row of rows) {
    if (row.group !== group) {
      group = row.group;
      y += 8;
      marks.push(
        drawText(0, y + 14, group, theme.text, { size: 13, weight: 600 })
      );
      y += rowHeight;
    }
    const end = scale(row.ratio);
    const isMss = row.ratio >= 1;
    const color = isMss ? theme.mss : theme.mst;
    marks.push(drawText(0, y + 13, row.label, theme.muted));
    if (row.isClear) {
      const edge = isMss ? scale(row.high) + 7 : scale(row.low) - 7;
      marks.push(
        drawBar(center, end, y + 2, 14, color),
        drawLine(scale(row.low), y + 9, scale(row.high), y + 9, theme.text),
        drawText(edge, y + 13, formatRatio(row.ratio), theme.text, {
          size: 12,
          weight: 600,
          anchor: isMss ? "start" : "end",
        })
      );
    } else {
      marks.push(
        drawText(center + 8, y + 13, "no clear difference", theme.muted, {
          size: 12,
        })
      );
    }
    y += rowHeight;
  }
  const ticks = [0.001, 0.01, 0.1, 1, 10, 100, 1000].filter(
    (tick) => tick >= min && tick <= max
  );
  for (const tick of ticks) {
    content.push(
      drawLine(
        scale(tick),
        top - 6,
        scale(tick),
        y,
        tick === 1 ? theme.muted : theme.line
      ),
      drawText(
        scale(tick),
        top - 14,
        tick === 1
          ? "same speed"
          : `${tick < 1 ? Math.round(1 / tick) : tick}×`,
        theme.muted,
        { size: 12, anchor: "middle" }
      )
    );
  }
  return wrap(title, y + 8, [...content, ...marks]);
}
