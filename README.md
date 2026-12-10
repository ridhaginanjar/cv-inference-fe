# Computer Vision Inference Frontend

A lightweight web interface for testing an image-classification API. Upload an image, send it to a MobileNetV4 model trained on ImageNet, and view the highest-confidence result alongside the remaining top predictions and request time.

## Features

- Local image selection and preview
- File name and size display
- Top prediction with confidence score
- Additional predictions with confidence bars
- API response-time measurement
- Responsive layout for desktop and mobile
- Loading screen with backend readiness polling before showing the main page
- No frontend framework or build step required

## Tech Stack

- HTML5
- CSS3
- Vanilla JavaScript
- Fetch API

## Getting Started

### Prerequisites

- A modern web browser
- An HTTP server for serving the frontend
- The inference backend running at `http://localhost:8000`

### Installation

Clone the repository:

```bash
git clone https://github.com/ridhaginanjar/cv-inference-fe.git
cd cv-inference-fe
```

Start a local static server. For example, with Python:

```bash
python3 -m http.server 5500 --directory public
```

Then open [http://localhost:5500](http://localhost:5500) in your browser.

## Backend API

### Service readiness

Before showing the main page, the frontend checks:

```http
GET http://localhost:8000/health/ready
```

The backend must return **HTTP 200 only when it is ready to serve predictions**
(including model initialization). Return a non-200 status such as **503** while
initializing. The response body is not used.

The first check runs immediately. Until HTTP 200 is received, the loading screen
stays visible and another check runs 3 seconds after the previous request completes.
Each request times out after 5 seconds; network failures and timeouts also retry
automatically. Requests bypass the browser cache and never overlap. Polling stops
once the service is ready or the user leaves the page.

Configure `READINESS_URL`, `POLL_INTERVAL_MS`, and `REQUEST_TIMEOUT_MS` in
`public/readiness.js`. For local development, allow the frontend origin
(`http://localhost:5500`) in the backend's CORS configuration, including readiness
responses with error statuses. A static frontend server alone does not supply this
backend endpoint.

### Predictions

The frontend sends the selected image to:

```http
POST http://localhost:8000/upload-image
Content-Type: multipart/form-data
```

The uploaded file is submitted in a form field named `file`. The response is expected to be a JSON array of strings, with each string formatted as `label:confidence`:

```json
[
  "golden retriever:87.42",
  "Labrador retriever:8.31",
  "cocker spaniel:2.17"
]
```

Confidence values are displayed as percentages. Ensure the backend allows cross-origin requests from the frontend's local origin, such as `http://localhost:5500`.

To use a different backend address, update `API_URL` in `index.html`:

```js
const API_URL = "http://localhost:8000/upload-image";
```

## Usage

1. Click **Please Upload an Image** and select an image.
2. Review the image preview and file information.
3. Click **Predict** to send the image to the inference API.
4. Review the predicted class, confidence scores, and response time.
5. Click **Reset** to clear the current image and results.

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
└── README.md
```

- `index.html` contains the page markup and inference request logic.
- `style.css` contains the responsive layout and component styles.
- `readiness.js` manages the startup loading screen and readiness polling.
- `images/preview.jpeg` is a sample image that can be used to test the interface.

## Readiness Tests

### Browser demo: 503 to 200 without refreshing

```bash
node scripts/readiness-demo.cjs
```

Open `http://localhost:5501` once. The demo backend at
`http://localhost:8001/health/ready` responds with 503 for 15 seconds starting
from its first readiness request, then responds with 200. The loading screen
should disappear automatically on the next successful poll, without refreshing.
The terminal logs each readiness request and status.

To inspect this yourself, open browser DevTools → Network and filter by `ready`.
Expect several 503 responses followed by a 200; after the 200 there should be no
more readiness requests. Keep the page open without reloading during the test.

This script serves the existing frontend and changes the readiness URL only in
the JavaScript response served for the demo. It does not edit `public/readiness.js`
or use your backend on port 8000. CORS is enabled for the demo frontend. Prediction
is not implemented by this test backend. Stop with Ctrl+C and restart the script
to repeat the scenario.

### Automated tests

Run with Node.js 18 or newer, without installing dependencies:

```bash
node --test tests/readiness.test.cjs
```

## Troubleshooting

- **No prediction appears:** Confirm that the backend is running on port `8000` and that its response matches the expected format.
- **The browser reports a CORS error:** Allow the frontend origin in the backend's CORS configuration.
- **The request fails with a network error:** Verify the `API_URL` value and check that the frontend and backend URLs are reachable.

