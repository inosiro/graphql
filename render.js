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

// named audits: one cell per audit, three left-aligned lines —
// project name, @captain, result sticker
export const auditList = (items) => {
  const list = el("div", "kvList")
  for (const { name, captain, type } of items) {
    const row = el("div", "kv audit")
    const nameEl = el("span", "k auditName", name)
    nameEl.title = name // full text: the cell clamps to two lines
    const handle = el("span", "k auditCaptain", `@${captain}`)
    handle.title = captain
    row.append(
      nameEl,
      handle,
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
