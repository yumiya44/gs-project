/** 글자 하나가 도트 하나인 그림. colors에 없는 글자는 비워 둔다. dot은 도트 하나의 크기(px) */
export function PixelIcon({ rows, colors, dot }: { rows: string[]; colors: Record<string, string>; dot: number }) {
  const w = rows[0].length
  const h = rows.length
  return (
    <svg width={w * dot} height={h * dot} viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges" aria-hidden="true">
      {rows.flatMap((row, y) =>
        [...row].map((ch, x) => colors[ch] && <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={colors[ch]} />),
      )}
    </svg>
  )
}
