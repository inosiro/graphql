import * as Lib from "./lib.js";

const GRAPHQL_URL = "https://platform.zone01.gr/api/graphql-engine/v1/graphql"
const AUTH_URL = "https://platform.zone01.gr/api/auth/signin"
let jwt = null // kept in memory, lost when the page is refreshed

const form = document.querySelector("#login-form")
const loginButton = document.querySelector("#login-button");
const logoutButton = document.querySelector("#logout-button");
const statusEl = document.querySelector("#status")
const profile = document.querySelector("#profile");
const jwtEl = document.querySelector("#jwt");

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
    throw new Error(data.errors.map(e=>e.message).join("; "))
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
    statusEl.textContent = "logged in"
    form.hidden = true
    loginButton.disabled = true
    logoutButton.hidden = false
    try {
      // make sure there is no bearer or whitespaces
      jwt = jwt.trim().replace(/^Bearer\s+/i, "");
      const header = Lib.jwtDecode(jwt, { header: true })
      const payload = Lib.jwtDecode(jwt)

      jwtEl.textContent =
        "jwt Header:\n" + JSON.stringify(header, null, 2) +
        "\n\njwt Payload:\n" + JSON.stringify(payload, null, 2);
    } catch (decodeError) {
      jwtEl.textContent = `Could not decode token: ${decodeError.message}`;
    }
  } catch (error) {
    form.reset()
    statusEl.textContent = error.message
  }
})

logoutButton.addEventListener("click", () => {
  jwt = null
  jwtEl.textContent = ""
  logoutButton.hidden = true
  statusEl.textContent = "logged out"
  form.reset()
  form.hidden = false
  profile.hidden = true
  loginButton.disabled = false
})

