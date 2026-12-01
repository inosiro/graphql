// GraphQL data layer: one QUERY_* const per document, each followed by the
// fetch function that sends it and returns plain objects the UI can render.
// auth.js keeps the login flow and never touches a raw response.

const GRAPHQL_URL = "https://platform.zone01.gr/api/graphql-engine/v1/graphql"

let jwt = null
export const setToken = token => { jwt = token }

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

// dashboard cards: identity, ratio, xp sum, level, skills
export const QUERY_DASHBOARD = `
query Dashboard {
  basicIdent: user {
    id
    email
    firstName
    lastName
  }
  auditRatio: user {
    auditRatio
  }
  xpAmount: transaction_aggregate(where: {_and: [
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
    createdAt
  }
}
`

export const fetchDashboard = async () => {
  const data = await graphqlRequest(QUERY_DASHBOARD)
  if (!data) {
    throw new Error('Empty data from graphql request')
  }

  const user = data.basicIdent?.[0]
  // the fork returns aggregate root fields as an object, not a list like user
  const agg = data.xpAmount?.[0] ?? data.xpAmount

  // skills arrive one row per transaction: keep the first (newest) per type
  const seen = new Set()
  const skills = (data.skills ?? [])
    .filter(({ type }) => {
      if (seen.has(type)) return false
      seen.add(type)
      return true
    })
    .map(({ type, amount }) => ({ type, amount }))
    // the rendered name drops the "skill_" prefix, so sorting by type is
    // sorting by displayed name
    .sort((a, b) => a.type.localeCompare(b.type))

  return {
    user,
    userId: user?.id ?? null,
    auditRatio: data.auditRatio?.[0]?.auditRatio,
    xpSum: agg?.aggregate?.sum?.amount,
    level: data.userLevel?.[0]?.amount,
    skills,
  }
}

// audits card: audits performed by the logged-in user
export const QUERY_AUDITS = `
query UserAudits($userid: Int!) {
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
      captain {
        login
      }
    }
  }
}
`

export const fetchAudits = async (userId) => {
  const data = await graphqlRequest(QUERY_AUDITS, { "userid": userId })
  if (!data) {
    throw new Error('Empty data from graphql request')
  }
  // newest audit first
  return (data.audits ?? [])
    .sort((a, b) => (b.auditedAt).localeCompare(a.auditedAt))
    .map(item => ({
      "name": item.group.object.name,
      "captain": item.group.captain.login,
      "type": item.closureType}))
}

// masthead cohort info: campus + labels
export const QUERY_COHORT = `
query Cohort {
  cohort: user {
    campus
    labels {
      labelName
    }
  }
}
`

export const fetchCohort = async () => {
  const data = await graphqlRequest(QUERY_COHORT)
  if (!data) {
    throw new Error('Empty data from graphql request')
  }
  const { campus, labels } = data.cohort?.[0] ?? {}
  return {
    campus: campus ?? null,
    labels: (labels ?? []).map(({ labelName }) => labelName).filter(Boolean),
  }
}

// cumulative XP plot data
export const QUERY_XP = `
 query XpPlot {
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

export const fetchXpHistory = async () => {
  const data = await graphqlRequest(QUERY_XP)
  if (!data) {
    throw new Error('Empty data from graphql request')
  }
  // oldest first, ready for the timeseries plot
  return (data.xps ?? [])
    .map(item => ({ date: new Date(item.createdAt), value: item.amount }))
    .sort((a, b) => a.date - b.date)
}

// audit-ratio plot data (up/down transactions, aggregated by day)
export const QUERY_AUDIT_RATIO = `
query AuditRatioPlot {
  xps: transaction(where: {_or: [
    {type: {_eq: "down"}}
    {type: {_eq: "up"}}
  ]}) {
    createdAt
    amount
    type
  }
}`

export const fetchAuditRatioHistory = async () => {
  const data = await graphqlRequest(QUERY_AUDIT_RATIO)
  if (!data) {
    throw new Error('Empty data from graphql request')
  }

  // sum up/down amounts per day
  const daily = new Map()
  for (const tx of data.xps ?? []) {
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

  // then walk the days once, keeping a running ratio
  let totalUp = 0
  let totalDown = 0
  return [...daily.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, values]) => {
      totalUp += values.up
      totalDown += values.down
      return { date: new Date(day), value: totalUp / totalDown }
    })
    // days before the first "down" transaction have no finite ratio — drop
    // them; if none are left the plot call gets an empty array and CSS
    // hides the panel
    .filter(({ value }) => Number.isFinite(value))
}
