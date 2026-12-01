import { el, kvList, statList, skillList, auditList, jwtBlock, jwtStamps } from "./render.js"
import { svgTimeseriesPlot } from "./plots.js"
import { setToken, fetchDashboard, fetchCohort, fetchXpHistory, fetchAuditRatioHistory, fetchAudits } from "./queries.js"

/**
 * Thrown when a JWT cannot be decoded.
 */
class InvalidTokenError extends Error {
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
const decodeBase64Url = (input) => {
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

const jwtDecode = (token, { header = false } = {}) => {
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

const encodeBase64 = (utf8_text) => {
  if (typeof utf8_text !== "string") {
    throw new TypeError("Expected string")
  }
  const bytes = new TextEncoder().encode(utf8_text)
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

const AUTH_URL = "https://platform.zone01.gr/api/auth/signin"
let jwt = null // kept in memory, lost when the page is refreshed

const form = document.querySelector("#loginForm")

const mastheadEl = document.querySelector("#masthead")
const statusEl = document.querySelector("#status")
const jwtEl = document.querySelector("#jwt")

const mainEl = document.querySelector("#main")
const logoutBtn = document.querySelector("#logoutBtn")
const basicIdentEl = document.querySelector("#basicIdent .kvList")
const auditRatioEl = document.querySelector("#auditRatio .kvList")
const xpAmountEl = document.querySelector("#xpAmount .kvList")
const userLevelEl = document.querySelector("#userLevel .kvList")
const auditsEl = document.querySelector("#audits .kvList")
const skillsEl = document.querySelector("#skills .kvList")

const chart1El = document.querySelector("#chart1")
const chart2El = document.querySelector("#chart2")

async function signIn(username_email, password) {
  const basicCredentials = encodeBase64(`${username_email}:${password}`)
  const response = await fetch(AUTH_URL, {
    method: "POST",
    headers: { "Authorization": `Basic ${basicCredentials}`},
  })
  // jwt is given as a string
  const data = await response.json().catch(()=>null)

  if (!response.ok) {
    throw new Error(`sign-in failed: ${response.status}`)
  }
  jwt = data?.trim()
  if (!jwt) {
    throw new Error("no jwt found in the sing-in response")
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault()
  jwt = null
  setToken(null)
  clearCohort()

  const formData = new FormData(form)
  const username_email = formData.get("username_email")
  const password = formData.get("password")
  try {
    await signIn(username_email, password)
    setToken(jwt)
    form.hidden = true
    mainEl.hidden = false

    const header = jwtDecode(jwt, { header: true })
    const payload = jwtDecode(jwt)

    // status bar: message + login facts + token toggle for the dropdown panel
    const toggle = document.createElement("button")
    toggle.type = "button"
    toggle.className = "statusToggle"
    toggle.textContent = "token ▾"
    toggle.setAttribute("aria-controls", "jwt")
    toggle.setAttribute("aria-expanded", "false")
    toggle.addEventListener("click", () => {
      const open = jwtEl.classList.toggle("open")
      toggle.textContent = open ? "token ▴" : "token ▾"
      toggle.setAttribute("aria-expanded", String(open))
    })

    const stamps = jwtStamps(header, payload)
    statusEl.replaceChildren(
      el("span", "statusMsg", "logged in"),
      ...(stamps.length ? [el("span", "statusStamps", stamps.join(" · "))] : []),
      toggle,
    )

    jwtEl.classList.remove("open")
    jwtEl.replaceChildren(
      jwtBlock("header", header, "lime"),
      jwtBlock("payload", payload, "pink"),
    )

    await renderDashboard()
    await loadCohort()
    await plotXP()
    await plotAuditRatio()
  } catch (error) {
    form.hidden = false
    form.reset()
    mainEl.hidden = true
    statusEl.textContent = error.message
  }
})

logoutBtn.addEventListener("click", () => {
  jwt = null
  setToken(null)
  clearCohort()
  jwtEl.classList.remove("open")
  jwtEl.replaceChildren()
  form.hidden = false
  form.reset()
  mainEl.hidden = true
  statusEl.textContent = "logged out"
})

const plotAuditRatio = async () => {
  svgTimeseriesPlot(await fetchAuditRatioHistory(), chart2El, false, "audit ratio", true)
}

const plotXP = async () => {
  svgTimeseriesPlot(await fetchXpHistory(), chart1El, true, "xp (cumulative)", false)
}

const renderDashboard = async () => {
  const { user, userId, auditRatio, xpSum, level, skills } = await fetchDashboard()
  basicIdentEl.replaceChildren(kvList(Object.entries(user ?? {})))

  // no ratio → render nothing: the empty mount makes CSS hide the card
  if (auditRatio != null) {
    auditRatioEl.replaceChildren(statList("audit ratio", Number(auditRatio).toFixed(2)))
  }

  if (xpSum != null) {
    xpAmountEl.replaceChildren(statList("total xp", Math.round(xpSum).toLocaleString("en-US")))
  }

  if (level != null) {
    userLevelEl.replaceChildren(statList("level", level))
  }

  // the mount div is the grid itself: flatten skillList's rows into it
  skillsEl.replaceChildren(...skillList(skills).children)

  if (!userId) {
    throw new Error("user_id must not be null")
  }

  // same flattening for audits: auditList's rows become the grid cells
  auditsEl.replaceChildren(...auditList(await fetchAudits(userId)).children)
}

const clearCohort = () => mastheadEl.querySelector(".mastheadMeta")?.remove()

const loadCohort = async () => {
  const { campus, labels } = await fetchCohort()
  const parts = [campus, ...labels].filter(Boolean)
  if (!parts.length) return
  mastheadEl.append(el("span", "mastheadMeta", ` ·· ${parts.join(" ·· ")}`))
}
