/**
 * Thrown when a JWT cannot be decoded.
 */
export class InvalidTokenError extends Error {
  constructor(message) {
    super(message)
    this.name = "InvalidTokenError"
  }
}

/**
 * Decode a Base64URL string into UTF-8 text.
 *
 * JWT uses Base64URL encoding:
 *   "+" => "-"
 *   "/" => "_"
 *   padding "=" omitted
 */
export const decodeBase64Url = (input) => {
  if (typeof input !== "string") {
    throw new TypeError("Expected string")
  }

  // JWT segments may contain only Base64URL characters.
  if (!/^[A-Za-z0-9_-]+$/.test(input) || input.length % 4 === 1) {
    throw new Error("Invalid Base64URL characters")
  }

  // Convert Base64URL -> Base64.
  let base64 = input
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(input.length / 4) * 4, "=")

  // Decode base64 into raw bytes.
  const binary = atob(base64)
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))

  // Decode UTF-8.
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
}

export const jwtDecode = (token, { header = false } = {}) => {
  if (typeof token !== "string") {
    throw new InvalidTokenError("JWT must be a string")
  }

  const parts = token.split(".")

  if (parts.length !== 3) {
    throw new InvalidTokenError("JWT must contain exactly 3 parts")
  }

  const segment = header ? parts[0] : parts[1]
  let json

  try {
    json = decodeBase64Url(segment)
  } catch (err) {
    throw new InvalidTokenError(`Invalid JWT encoding: ${err.message}`)
  }

  try {
    return JSON.parse(json)
  } catch (err) {
    throw new InvalidTokenError(`Invalid JWT JSON: ${err.message}`)
  }
}

export const encodeBase64 = (utf8_text) => {
  if (typeof utf8_text !== "string") {
    throw new TypeError("Expected string")
  }
  const bytes = new TextEncoder().encode(utf8_text)
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

const isDateNumberMap = (map) =>
  map instanceof Map && map.size > 0 &&
  [...map].every(([date, value]) =>
    date instanceof Date &&
    !Number.isNaN(date.getTime()) &&
    typeof value === "number" &&
    Number.isFinite(value)
  )

const fmtDate = date => date.toISOString().slice(0, 10) // "2025-11-04"
const fmtValue = v =>
  v >= 1e6 ? `${(v / 1e6).toFixed(1)}M`
  : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k`
  : `${v}`

// ── key-value renderers ────────────────────────────────────────

let hatchSeq = 0 // unique svg pattern ids per plot

export const el = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

const fmtCell = value => {
  if (value == null) return null
  if (typeof value === "number") {
    // jwt iat/exp are unix seconds → show the date they stand for
    if (Math.abs(value) >= 1e9) return new Date(value * 1000).toISOString().slice(0, 10)
    return value.toLocaleString("en-US")
  }
  return `${value}`
}

// rows of "KEY ..... value"; object values (jwt claims) render row-split:
// key chip on top, pretty JSON in a dashed panel — distinct from the
// column-split scalar rows
export const kvList = (pairs) => {
  const list = el("div", "kvList")
  for (const [key, value] of pairs) {
    if (value == null) continue
    const row = el("div", "kv")
    if (typeof value === "object") {
      row.classList.add("split")
      row.append(el("span", "k", key), el("span", "v", JSON.stringify(value, null, 2)))
    } else {
      row.append(el("span", "k", key), el("span", "v", fmtCell(value)))
    }
    list.append(row)
  }
  return list
}

// one poster-size stat
export const statList = (key, value) => {
  const list = el("div", "kvList")
  const row = el("div", "kv big")
  row.append(el("span", "k", key), el("span", "v", value))
  list.append(row)
  return list
}

// named audits with a result sticker
export const auditList = (items) => {
  const list = el("div", "kvList")
  for (const { name, type } of items) {
    const row = el("div", "kv audit")
    row.append(el("span", "k", name),
      el("span", `badge ${/fail|error/i.test(type) ? "bad" : "good"}`, type))
    list.append(row)
  }
  return list
}

// skill meters
export const skillList = (items) => {
  const list = el("div", "kvList")
  for (const { type, amount } of items) {
    const percent = Math.max(0, Math.min(100, Number(amount) || 0))
    const row = el("div", "skillRow")
    row.append(el("span", "k", type.replace(/^skill_/, "")))
    const bar = el("div", "bar")
    const fill = el("div", "fill")
    fill.style.width = `${percent}%`
    bar.append(fill)
    row.append(bar, el("span", "v", fmtCell(percent)))
    list.append(row)
  }
  return list
}

// status-bar stamps: the two login facts worth showing at a glance
export const jwtStamps = (header, payload) => [
  header?.alg && `alg ${header.alg}`,
  payload?.exp != null && `exp ${fmtCell(payload.exp)}`,
].filter(Boolean)

// titled key-value block (jwt header / payload)
export const jwtBlock = (title, obj, chipClass) => {
  const block = el("div", "jwtBlock")
  block.append(el("span", `chip ${chipClass}`, title))
  block.append(kvList(Object.entries(obj ?? {})))
  return block
}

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
