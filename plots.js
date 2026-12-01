const fmtDate = date => date.toISOString().slice(0, 10) // "2025-11-04"
const fmtValue = v =>
  v >= 1e6 ? `${(v / 1e6).toFixed(1)}M`
  : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k`
  : `${v}`

// two plots on the page → pattern ids must not collide
let hatchSeq = 0

// data: array of obj {date, value}
export const svgTimeseriesPlot = (data, divEl, isCumulative = false, y_label = "", drawLine = false) => {
  // no data (or nothing left after the ratio filter): clear any previous
  // plot and leave the panel empty — CSS hides the section; drawing would
  // crash on data[0]
  if (!data?.length) {
    divEl.replaceChildren()
    return
  }
  if (isCumulative) {
    let total = 0
    data = data.map(({date, value}) => {
      total += value
      return {date, value: total}
    })
  }

  const minTime = data[0].date.getTime()
  const maxTime = data[data.length - 1].date.getTime()

  const width = 700
  const height = 300
  const margin = { top: 20, right: 20, bottom: 45, left: 45 }
  const plotWidth = width - margin.left - margin.right
  const plotHeight = height - margin.top - margin.bottom
  const baseline = margin.top + plotHeight

  const X_TICKS = 6
  const xTicks = maxTime === minTime
    ? [data[0].date] // single point: one tick, no divide-by-zero
    : Array.from({ length: X_TICKS }, (_, i) =>
        new Date(minTime + (i * (maxTime - minTime)) / (X_TICKS - 1)))

  const x = date =>
    margin.left +
    (maxTime === minTime
      ? plotWidth / 2
      : ((date.getTime() - minTime) / (maxTime - minTime)) * plotWidth)

  const maxValue = Math.max(...data.map(d => d.value), 1)
  const y = value => margin.top + plotHeight - (value / maxValue) * plotHeight

  const points = data
    .map(d => `${x(d.date)},${y(d.value)}`)
    .join(" ")

  const area = `${x(data[0].date)},${baseline} ${points} ${x(data[data.length - 1].date)},${baseline}`
  const head = { cx: x(data[data.length - 1].date), cy: y(data[data.length - 1].value) }

  // two plots on the page → pattern ids must not collide
  const seq = ++hatchSeq
  const hatchId = `nb-hatch-${seq}`
  const gridId = `nb-grid-${seq}`

  // colors and type come from style.css (.nb-* rules, --nb-* vars), so the
  // panel can be restyled in CSS alone
  const svg = `
<svg class="nb-plot" viewBox="0 0 ${width} ${height}" role="img"
     aria-label="${y_label || "timeseries plot"}">
  <defs>
    <pattern id="${hatchId}" width="8" height="8" patternUnits="userSpaceOnUse"
             patternTransform="rotate(45)">
      <line class="nb-hatch" x1="0" y1="0" x2="0" y2="8" />
    </pattern>
    <pattern id="${gridId}" width="22" height="22" patternUnits="userSpaceOnUse">
      <path class="nb-grid-line" d="M 22 0 L 0 0 0 22" />
    </pattern>
  </defs>

  <!-- graph-paper grid (hidden unless the panel asks for it) -->
  <rect class="nb-grid-fill" x="${margin.left}" y="${margin.top}"
        width="${plotWidth}" height="${plotHeight}" fill="url(#${gridId})" />

  <!-- hatched area under the curve -->
  <polygon class="nb-area" points="${area}" fill="url(#${hatchId})" />

  <!-- axes -->
  <line class="nb-axis" x1="${margin.left}" y1="${baseline}"
        x2="${width - margin.right}" y2="${baseline}" />
  <line class="nb-axis" x1="${margin.left}" y1="${margin.top}"
        x2="${margin.left}" y2="${baseline}" />

  ${xTicks.map((t, i) => `
    <line class="nb-axis" x1="${x(t)}" x2="${x(t)}"
          y1="${baseline}" y2="${baseline + 7}" />
    <text class="nb-label" x="${x(t)}" y="${baseline + 24}"
          text-anchor="${i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}">${fmtDate(t)}</text>`
  ).join("")}

  <!-- horizontal line for y = 1 -->
  ${drawLine ? `
  <line class="nb-ref" x1="${margin.left}" y1="${y(1)}"
  x2="${width - margin.right}" y2="${y(1)}" />` : ""}

  <!-- curve: optional dark keyline under the accent stroke -->
  <polyline class="nb-curve-outline" points="${points}" />
  <polyline class="nb-curve" points="${points}" />

  <!-- total badge, top-left -->
  ${isCumulative ? (() => {
    const label = `TOTAL ${fmtValue(data[data.length - 1].value)}`
    return `
  <rect class="nb-badge" x="12" y="2" width="${label.length * 7.2 + 16}" height="16" />
  <text class="nb-badge-text" x="20" y="14">${label}</text>`
  })() : ""}

</svg>`

  divEl.innerHTML = svg
}
