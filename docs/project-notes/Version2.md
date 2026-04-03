

You are a senior full-stack engineer working on the **TARS application**. Implement the following three features with production-grade quality, clean architecture, and proper validation. Ask questions if you need any clarifications.

---

# 🔧 FEATURE 1: Jira Connection in Settings

## Requirements

Add a **Jira integration section** in the Settings page.

### UI

* Add a new section: **“Jira Integration”**
* Fields:

  * Jira Base URL (text input)
  * Jira API Token (password/secure input)
* Add button: **“Test Connection”**
* Add status indicator:

  * Success ✅ (green)
  * Failure ❌ (red with error message)

### Backend Logic

* On clicking **Test Connection**:

  * Make an authenticated request to Jira API:

    * Endpoint: `/rest/api/3/myself`
    * Use Basic Auth (email + API token OR token-based depending on config)
* If response is 200:

  * Return success
* Else:

  * Return error message

### Security

* Store token securely (encrypted or in backend, NOT plain text in frontend)
* Never expose token in logs or responses

### Output Behavior

* Show clear success/failure message to user
* Disable button while testing
* Handle network errors gracefully

---

# 🤖 FEATURE 2: Groq (LLM) Connection

## Requirements

Add a second integration for **Groq (G-R-O-Q)** LLM.

### UI

* Section: **“Groq LLM Integration”**
* Field:

  * API Key (secure input)
* Button:

  * **“Test LLM Connection”**
* Status indicator:

  * Success / Failure

### Backend Logic

* On test:

  * Call Groq API using model:

    * `gpt-120b` (or latest equivalent available in Groq)
  * Example test prompt:

    * `"Say 'connection successful' in one word."`
* If valid response received:

  * Mark success
* Else:

  * Show failure message

### Error Handling

* Handle:

  * Invalid API key
  * Timeout
  * Rate limits

### Security

* Store API key securely (same rules as Jira token)

---

# 🌐 FEATURE 3: Playwright Execution on Live Environment

## Requirements

Modify Playwright execution so it works in **production/live deployments**, not just locally.

### Current Problem

* Playwright runs only on localhost or dev environment

### Target Behavior

* Users should be able to run Playwright tests **against the live deployed app**

---

## Implementation Details

### 1. Environment Awareness

* Detect environment:

  * `development`
  * `production`

### 2. Base URL Configuration

* Replace hardcoded localhost with dynamic base URL:

  * Use:

    * ENV variable (e.g. `PLAYWRIGHT_BASE_URL`)
    * Or runtime config
* Example:

  * Dev → `http://localhost:3000`
  * Prod → `https://your-live-app.com`

---

### 3. Remote Execution Capability

* Ensure Playwright can:

  * Run in server/container (not browser-only)
  * Execute tests without relying on local machine

Options:

* Run Playwright in:

  * Backend service
  * Serverless job
  * Worker queue

---

### 4. API Trigger for Playwright

* Add endpoint:

  * `POST /playwright/run`
* Payload:

  * Test scenario / instructions
* Response:

  * Execution status
  * Logs
  * Screenshots (optional)

---

### 5. Browser Execution

* Use headless mode in production
* Ensure:

  * No dependency on local display
  * Works in CI/CD or cloud

---

### 6. Security Considerations

* Restrict who can trigger Playwright runs
* Prevent abuse (rate limit / auth required)

---

### 7. UI Integration

* Allow users to:

  * Trigger Playwright runs from UI
  * See:

    * Status (Running / Success / Failed)
    * Logs / output

---

# 🧱 GENERAL REQUIREMENTS

* Follow clean architecture (separate UI, API, services)
* Use reusable components
* Add loading states everywhere
* Add proper error handling
* Write modular, testable code
* Add comments where needed

---

# ✅ ACCEPTANCE CRITERIA

1. Jira connection:

   * User can input URL + token
   * Can test connection successfully
   * Errors shown clearly

2. Groq connection:

   * API key works
   * LLM test returns valid response

3. Playwright:

   * Runs against live production URL
   * No dependency on localhost
   * Triggerable via UI/API

---

# 🚀 BONUS (if time permits)

* Save connection status
* Add “Last tested at” timestamp
* Add retry mechanism for failed connections

