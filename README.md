# Computer Vision Inference Frontend

A lightweight browser interface for an image-classification backend. The page waits for backend readiness before letting users upload an image and view predictions. The interface identifies the model as MobileNetV4 trained on ImageNet; model initialization and inference are handled by the separate backend.

## Features

- Startup loading screen with automatic readiness polling
- Local image preview, file name, and file size
- Best prediction and additional predictions with confidence bars
- Prediction request-time measurement
- Reset for the selected image and results
- Responsive dark layout and reduced-motion support for the loading spinner
- Vanilla HTML, CSS, and JavaScript with no dependency installation or build step

## Project Structure

```text
cv-inference-fe/
├── public/
│   ├── images/
│   │   └── preview.jpeg
│   ├── index.html
│   ├── readiness.js
│   └── style.css
├── tests/
│   └── readiness.test.cjs
├── Dockerfile
└── README.md
```

- `public/index.html`: page markup, image selection, prediction requests, and result rendering.
- `public/readiness.js`: readiness polling, timeouts, retries, and startup visibility.
- `public/style.css`: loading screen, application layout, and responsive styles.
- `public/images/preview.jpeg`: sample image for manual testing.
- `tests/readiness.test.cjs`: readiness tests using Node.js's built-in test runner and mocked browser APIs.
- `Dockerfile`: copies `public/` into `/srv` in a Caddy image.

## Getting Started

### Requirements

- A modern browser with JavaScript enabled
- An HTTP server for the frontend, such as Python 3's static server
- A separately running backend implementing the contracts below
- Node.js 18 or newer for automated tests (optional for serving the frontend)

### Configure backend routing

The current code uses these paths on the frontend's origin:

| Purpose | Method and path | Configuration |
| --- | --- | --- |
| Readiness | `GET /health/ready` | `READINESS_URL` in `public/readiness.js` |
| Prediction | `POST /api/predict` | `API_URL` in `public/index.html` |

If the page is opened at `http://localhost:5500`, readiness requests go to `http://localhost:5500/health/ready`. Configure your web server or reverse proxy to forward both paths to the backend and preserve readiness status codes.

A plain static server does not implement or proxy these endpoints. For local development with a backend at `http://localhost:8000`, you can instead change both constants to absolute backend URLs:

```js
// public/readiness.js
const READINESS_URL = "http://localhost:8000/health/ready";
```

```js
// public/index.html — use the prediction route exposed by your backend
const API_URL = "http://localhost:8000/api/predict";
```

If your backend uses a different prediction path, set `API_URL` accordingly or configure the proxy mapping. This repository does not define backend routes.

For direct requests to another origin, allow the frontend origin through the backend's CORS configuration, including readiness responses with non-200 statuses. For the instructions below, allow `http://localhost:5500`. Using `127.0.0.1` instead of `localhost` creates a different origin.

### Run the frontend

From the repository root:

```bash
python3 -m http.server 5500 --directory public
```

Open [http://localhost:5500](http://localhost:5500). With Python's static server, use the absolute backend URLs described above.

The loading screen appears first. Once readiness returns HTTP 200, the main page opens automatically.

## Backend Contracts

### Service readiness

```http
GET /health/ready
Accept: application/json
```

- Return **HTTP 200 only when the service can handle predictions**, including required model initialization.
- Return **HTTP 503** while initializing.
- The frontend checks the status only; it does not parse the readiness response body.
- Every status other than exactly 200 keeps the loading screen visible, including 204, 404, and 500.

For example, `{"status":"Not ready"}` with HTTP 200 still opens the main page. The HTTP status must reflect readiness.

### Prediction

```http
POST /api/predict
Content-Type: multipart/form-data; boundary=...
Accept: application/json
```

The selected image is sent using `FormData` under the field name `file`. The browser sets the multipart boundary automatically.

The frontend expects a non-empty JSON array of strings formatted as `label:confidence`, with the best prediction first:

```json
[
  "golden retriever:87.42",
  "Labrador retriever:8.31",
  "cocker spaniel:2.17"
]
```

Confidence values are interpreted directly as percentages, not fractions. For example, `87.42` becomes `87.42%`. The first entry is the main prediction; the rest appear under **Other Predictions**.

The displayed response time measures the prediction request until response headers arrive, before parsing and rendering the JSON. Prediction failures are logged to the browser console; the current UI does not display an error message for them.

## Readiness Polling Behavior

The main content is hidden in the initial HTML. The browser loads `readiness.js` with `defer` so the script can access the elements after HTML parsing.

1. Check readiness immediately on page load.
2. On HTTP 200, hide loading, reveal the main page, and stop polling.
3. On any other HTTP status, keep loading and schedule another check.
4. On a network failure, CORS failure, or timeout, keep loading and retry.

Configuration in `public/readiness.js`:

```js
const READINESS_URL = "/health/ready";
const POLL_INTERVAL_MS = 3000;
const REQUEST_TIMEOUT_MS = 5000;
```

Each retry runs **3 seconds after the previous request completes**, using `setTimeout`. Requests do not overlap. A pending request is aborted after 5 seconds with `AbortController`. Requests use `cache: "no-store"` to bypass the browser's HTTP cache.

There is no retry limit. On leaving the page (`pagehide`), the script clears pending retries and cancels the active request. If the browser restores the page (`pageshow`), polling resumes if readiness has not succeeded. Switching tabs alone does not trigger this cleanup.

After readiness succeeds, the application does not continuously monitor backend availability. Editing JavaScript also does not update code already running in an open page; reload to apply frontend code changes.

## Usage

1. Wait for the loading screen to finish automatically.
2. Click **Please Upload an Image** and choose an image.
3. Review the preview, file name, and size.
4. Click **Predict**.
5. Review the predicted classes, confidence scores, and request time.
6. Click **Reset** to clear the selected image and results.

## Testing

### Manual: 503 to 200 without refreshing

Use your existing backend and keep the frontend endpoint URL unchanged throughout the test:

1. Make the readiness endpoint return HTTP 503 and apply the backend change.
2. Open the frontend and inspect DevTools → Network, filtering by `ready`.
3. Confirm that repeated requests receive 503 while loading stays visible.
4. Change the backend readiness response to HTTP 200. Reload or restart the backend as required, keeping the frontend open.
5. Do not refresh the frontend. The next successful readiness check should reveal the main page.
6. Confirm that readiness requests stop after the 200 response.

Connection failures during backend restarts are retried automatically. If you changed frontend configuration before the test, reload once to load that configuration, then keep the page open during the backend transition.

### Automated tests

No packages need to be installed:

```bash
node --test tests/readiness.test.cjs
```

Tests cover the initial check, HTTP statuses, network failures, timeout cancellation, retries, and page lifecycle cleanup using mocked requests and timers.

**Current test mismatch:** the first test expects `http://localhost:8000/health/ready`, while the application uses `/health/ready`. With the checked-in configuration, this URL assertion fails; the other four tests pass. The expectation needs to follow endpoint configuration when the tests are maintained.

## Docker

The Dockerfile uses `caddy:2` and copies frontend assets into `/srv`. It does not include the inference backend or a project Caddyfile configuring the document root and API proxy routes.

For deployment, configure Caddy to serve `/srv` and forward `/health/ready` and `/api/predict` to the backend, or use absolute backend URLs with the appropriate CORS policy. Copying assets into the image alone does not configure those routes.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Loading shows “The service is not ready yet” | A non-200 HTTP response was received. Inspect Network for the actual status; a 404 may mean the relative URL reached the static frontend server. |
| Loading shows “Waiting for the service to respond” | The request failed or was aborted. Check backend reachability, timeout, CORS, and Console errors. The same message can appear after every failed attempt. |
| Backend returns 200 in a terminal, but the page keeps loading | Check the browser's requested URL and CORS policy. Terminal requests are not subject to browser CORS restrictions. |
| JavaScript endpoint edits do not affect an open page | Reload to load the updated script. Polling does not reload application code. |
| Predictions fail after readiness succeeds | Check `API_URL`, proxy routing, multipart field `file`, response format, and Console errors. Readiness and prediction use separate URLs. |
| Main page opens before the model is ready | Return 503 until initialization completes, then 200. A JSON body alone does not determine readiness. |
