# Playwright Visual Test Runner

A complete no-code web application for frontend testing with Express, Playwright, and vanilla HTML/CSS/JavaScript.

## What it does

This app lets non-technical users:

- Enter a website URL
- Build testing flows visually
- Record interactions into editable steps
- Run automated browser tests with Playwright
- Review results, errors, and screenshots in the UI

Users never need to write code, selectors, XPath, or JSON.

## Project structure

- `package.json`
- `server.js`
- `public/index.html`
- `public/app.js`
- `public/styles.css`
- `artifacts/`

## Getting started

1. Install dependencies:

```bash
npm install
```

2. Start the app:

```bash
npm start
```

3. Open:

```text
http://localhost:3000
```

## Example login flow

1. Base Website URL: `https://example.com`
2. Step: `Open login page`
   URL: `https://example.com/login`
   Action: `Visit page`
   Expected result: `Login page appears`
3. Step: `Enter email`
   Target: `Email`
   Value: `john@example.com`
   Action: `Fill field`
   Expected result: `Email field contains the email`
4. Step: `Enter password`
   Target: `Password`
   Value: `mypassword`
   Action: `Fill field`
   Expected result: `Password field contains the password`
5. Step: `Click login`
   Target: `Log in`
   Action: `Click button/link/text`
   Expected result: `Dashboard appears`

## How to add steps

- Click `+ Add Step`
- Fill in the step name
- Optionally provide a URL
- Choose an action
- Describe the target using human language like `Log in`, `Email`, or `Dashboard`
- Add a value when needed, such as form text, dropdown selection, or wait milliseconds
- Write the expected result

Each step can also be duplicated, moved up, moved down, or deleted.

## Recording mode

Recording mode creates editable flow steps from real browser interactions.

1. Enter a valid base URL
2. Click `Start Recording`
3. A Chromium window opens
4. Interact with the website manually
5. Return to the app and click `Stop Recording`
6. The captured navigation, clicks, and text entry are converted into flow steps

Recorded steps can be edited before running the final automated test.

## Test options

- `Fail on console errors`: Fails the run when browser console errors are logged
- `Fail on JavaScript errors`: Fails the run on uncaught page exceptions
- `Fail on failed requests`: Fails the run when network requests fail
- `Fail on HTTP 4xx/5xx responses`: Fails the run when the page receives error responses
- `Capture screenshot`: Saves a full-page screenshot to `artifacts/` and shows a preview in the UI

## Backend behavior

- `POST /api/run-test`
  Runs the configured flow in Playwright Chromium using `headless: true`
- `POST /api/record/start`
  Starts recording mode in a visible Chromium browser
- `POST /api/record/stop`
  Stops recording mode and returns the generated flow steps

The backend captures:

- Console errors with `page.on("console")`
- Uncaught JavaScript errors with `page.on("pageerror")`
- Failed requests with `page.on("requestfailed")`
- HTTP 4xx/5xx responses with `page.on("response")`

## Locator strategy

The app uses Playwright user-facing locators instead of CSS selectors as the primary strategy:

- `getByRole`
- `getByText`
- `getByLabel`
- `getByPlaceholder`

This makes tests more resilient and much easier for non-technical users to configure.
