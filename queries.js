// GraphQL documents sent by auth.js; one request per document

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

// audit-ratio plot data (up/down transactions, aggregated by day client-side)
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
    }
  }
}
`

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
