import * as Lib from "./lib.js";

const GRAPHQL_URL = "https://platform.zone01.gr/api/graphql-engine/v1/graphql"
const AUTH_URL = "https://platform.zone01.gr/api/auth/signin"
let jwt = null // kept in memory, lost when the page is refreshed

const form = document.querySelector("#loginForm")
const loginBtn = document.querySelector("#loginBtn")

const statusEl = document.querySelector("#status")
const jwtEl = document.querySelector("#jwt")

const mainEl = document.querySelector("#main")
const logoutBtn = document.querySelector("#logoutBtn")
const basicIdentEl = document.querySelector("#basicIdent").querySelector("pre")
const auditRatioEl = document.querySelector("#auditRatio").querySelector("pre")
const xpAmountEl = document.querySelector("#xpAmount").querySelector("pre")
const userLevelEl = document.querySelector("#userLevel").querySelector("pre")
const auditsEl = document.querySelector("#audits").querySelector("pre")
const skillsEl = document.querySelector("#skills").querySelector("pre")

const chart1El = document.querySelector("#chart1")
const chart2El = document.querySelector("#chart2")

async function signIn(username_email, password) {
  const basicCredentials = Lib.encodeBase64(`${username_email}:${password}`)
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

async function graphqlRequest(query, variables = {}) {
  const response = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${jwt}`
    },
    body: JSON.stringify({ query, variables })
  })
  const result = await response.json().catch(()=>null)
  if (!response.ok) {
    const message = result?.errors?.map(error => error.message).join("; ") ||
                    result?.message ||
                    `graphql request failed: ${response.status}`;
    throw new Error(message)
  }
  if (!result) {
    throw new Error("the server returned an invalid response")
  }
  if (result.errors?.length) {
    throw new Error(result.errors.map(e=>e.message).join("; "))
  }
  return result.data
}

form.addEventListener("submit", async (event) => {
  event.preventDefault()
  jwt = null
  
  const formData = new FormData(form)
  const username_email = formData.get("username_email")
  const password = formData.get("password")
  try {
    await signIn(username_email, password)
    form.hidden = true
    mainEl.hidden = false
    statusEl.textContent = "logged in"

    const header = JSON.stringify(Lib.jwtDecode(jwt, { header: true }), null, 2)
    const payload = JSON.stringify(Lib.jwtDecode(jwt), null, 2)
    jwtEl.textContent = "jwt header:\n" + header + "\njwt payload:\n" + payload

    await getData()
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
  jwtEl.textContent = ""
  form.hidden = false
  form.reset()
  mainEl.hidden = true
  statusEl.textContent = "logged out"
})

const plotAuditRatio = async () => {
  const queryAudits = `
query getAudits {
  xps: transaction(where: {_or: [
    {type: {_eq: "down"}}
    {type: {_eq: "up"}}
  ]}) {
    createdAt
    amount
    type
  }
}`
  const result = await graphqlRequest(queryAudits)
  if (!result) {
    throw new Error('Empty data from graphql request')
  }

  // aggregate by day
  const daily = new Map()

  for (const tx of result.xps) {
    const day = tx.createdAt.slice(0, 10)

    if (!daily.has(day)) {
      daily.set(day, { up: 0, down: 0 })
    }

    const d = daily.get(day)

    if (tx.type === "up") {
      d.up += tx.amount
    } else {
      d.down += tx.amount
    }
  }

  let totalUp = 0;
  let totalDown = 0;

  const dailyRatioHistory = [...daily.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, values]) => {
      totalUp += values.up;
      totalDown += values.down;

      return {
        date: new Date(day),
        value: totalUp / totalDown,
      }
    })

  Lib.svgTimeseriesPlot(dailyRatioHistory, chart2El, false, "audit ratio", true)
}

const plotXP = async () => {
  const queryXP = `
query Data {
xps: transaction(where: {_and: [
  {type: {_eq: "xp"}}
    {_or: [
      {path: {_nlike: "%piscine%"}}
      {_and: [
        {path: {_like: "%piscine%"}}
        {object: {attrs: {_has_key: "capacity"}}}
      ]}
    ]}]},
    order_by: {createdAt: desc}
  ) {
    createdAt
    amount
  }
}`
  const result = await graphqlRequest(queryXP)
  if (!result) {
    throw new Error('Empty data from graphql request')
  }
  const data = result.xps
    .map(item => ({ date: new Date(item.createdAt), value: item.amount }))
    .sort((a, b) => a.date - b.date)

  Lib.svgTimeseriesPlot(data, chart1El, true, "xp (cumulative)")
}

const getData = async () => {
  const query = `
query Data {
  basicIdent: user {
    id
    email
    firstName
    lastName
  }
  auditRatio: user {
    auditRatio
  }
  xpAmount: transaction_aggregate(where: {type: {_eq: "xp"}}) {
    aggregate {
      sum {
        amount
      }
    }
  }
  userLevel: transaction(
    where: {type: {_eq: "level"}},
    order_by: {createdAt: desc},
    limit: 1
  ){
    type
    amount
  }
  skills: transaction(
    where: {type: {_like: "skill_%"}},
    order_by: {createdAt: desc}
  ){
    type
    amount
  }
}
`
  let user_id = null
  const data = await graphqlRequest(query)
  if (!data) {
    throw new Error('Empty data from graphql request')
  }
  basicIdentEl.textContent = JSON.stringify(data.basicIdent[0], null, 2)
  user_id = data.basicIdent[0].id
  auditRatioEl.textContent = JSON.stringify(data.auditRatio[0], null, 2)
  xpAmountEl.textContent = JSON.stringify(data.xpAmount[0], null, 2)
  userLevelEl.textContent = JSON.stringify(data.userLevel[0], null, 2)

  const seen = new Set();
  const skills = data.skills
    .filter(({ type }) => {
      if (seen.has(type)) return false;
      seen.add(type);
      return true;
    })
    .map(({ type, amount }) => ({ type, amount }))
  skillsEl.textContent = JSON.stringify(skills, null, 2)

  if (!user_id) {
    throw new Error("user_id must not be null")
  }

  const queryAudits = `
query getAudits($userid: Int!) {
  audits: audit(
    where: {
      auditorId: {_eq: $userid},
      auditedAt: {_is_null: false}
  }) {
    auditedAt
    closureType
    id
    group {
      object {
        name
      }
    }
  }
}
`
  const queryAuditsResult = await graphqlRequest(queryAudits, { "userid": user_id })
  if (!queryAuditsResult) {
    throw new Error('Empty data from graphql request')
  }
  const sortedAuditResults = queryAuditsResult.audits
    .sort((a, b) => (b.auditedAt).localeCompare(a.auditedAt))
    .map(item => ({"name": item.group.object.name, "type": item.closureType}))
  auditsEl.textContent = JSON.stringify(sortedAuditResults, null, 2)
}

