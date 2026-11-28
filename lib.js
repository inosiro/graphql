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

// data: array of obj {date, value}
export const svgTimeseriesPlot = (data, divEl, isCumulative = false, y_label = "", drawLine = false) => {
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

  const svg = `
<svg viewBox="0 0 ${width} ${height}" role="img"
     aria-label="cumulative XP over time">

  <!-- x axis + ticks, first/last date bold -->
  <line x1="${margin.left}" y1="${margin.top + plotHeight}"
        x2="${width - margin.right}" y2="${margin.top + plotHeight}" stroke="#888" />
  ${xTicks.map((t, i) => {
    const edge = i === 0 || i === xTicks.length - 1
    return `
    <line x1="${x(t)}" x2="${x(t)}"
          y1="${margin.top + plotHeight}" y2="${margin.top + plotHeight + 6}" stroke="#888" />
    <text x="${x(t)}" y="${margin.top + plotHeight + 20}"
          text-anchor="middle" font-size="8" fill="#ccc">${fmtDate(t)}</text>`
  }).join("")}
 
  <line x1="${margin.left}" y1="${margin.top}"
        x2="${margin.left}" y2="${margin.top + plotHeight}"
        stroke="#888" />

  <polyline points="${points}" fill="none" stroke="#fff" stroke-width="1" />

  <!-- draw horizontal line for y = 1 -->
  ${drawLine ? `
 <line x1="${margin.left}" y1="${y(1)}"
        x2="${width - margin.right}" y2="${y(1)}"
        stroke="red" stroke-width="1" stroke-dasharray="5,5" />
  ` : ""}

  <!-- total XP, top-left -->
  ${isCumulative ? `
  <text x="${margin.left}" y="${margin.top - 4}" font-size="8" fill="#ccc">
    total ${fmtValue(data[data.length-1].value)}
  </text>` : ""}

  <text x="12" y="${margin.top + plotHeight / 2}"
        transform="rotate(-90 22 ${margin.top + plotHeight / 2})"
        text-anchor="middle" font-size="8" fill="#ccc">${y_label}</text>
</svg>`

  divEl.innerHTML = svg
}
