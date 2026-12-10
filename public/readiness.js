(() => {
    // This endpoint must return 200 only when the model can serve predictions.
    const READINESS_URL = "http://localhost:8000/health/ready";
    const POLL_INTERVAL_MS = 3000;
    const REQUEST_TIMEOUT_MS = 5000;

    const loadingScreen = document.querySelector("#service-loading");
    const appContent = document.querySelector("#app-content");
    const statusText = document.querySelector("#readiness-status");
    let retryTimer;
    let activeController;
    let stopped = false;
    let ready = false;

    async function checkReadiness() {
        if (stopped || ready || activeController) return;

        const controller = new AbortController();
        activeController = controller;
        const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

        try {
            const response = await fetch(READINESS_URL, {
                method: "GET",
                cache: "no-store",
                headers: { Accept: "application/json" },
                signal: controller.signal,
            });

            if (stopped) return;

            if (response.status === 200) {
                ready = true;
                loadingScreen.setAttribute("aria-busy", "false");
                loadingScreen.hidden = true;
                appContent.hidden = false;
                return;
            }

            statusText.textContent = "The service is not ready yet. Retrying automatically…";
        } catch (error) {
            if (!stopped) {
                statusText.textContent = "Waiting for the service to respond. Retrying automatically…";
            }
        } finally {
            clearTimeout(timeout);
            activeController = undefined;

            // Schedule after completion so slow requests never overlap.
            if (!stopped && !ready) {
                retryTimer = setTimeout(checkReadiness, POLL_INTERVAL_MS);
            }
        }
    }

    window.addEventListener("pagehide", () => {
        stopped = true;
        clearTimeout(retryTimer);
        activeController?.abort();
    });

    window.addEventListener("pageshow", () => {
        if (stopped) {
            stopped = false;
            checkReadiness();
        }
    });

    checkReadiness();
})();
