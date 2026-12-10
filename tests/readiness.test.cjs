const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");

const source = readFileSync(`${__dirname}/../public/readiness.js`, "utf8");

function setup() {
    const elements = {
        "#service-loading": { hidden: false, setAttribute(name, value) { this[name] = value; } },
        "#app-content": { hidden: true },
        "#readiness-status": { textContent: "Checking…" },
    };
    const timers = new Map();
    const events = {};
    const requests = [];
    let timerId = 0;
    vm.runInNewContext(source, {
        document: { querySelector: (selector) => elements[selector] },
        window: { addEventListener: (event, handler) => { events[event] = handler; } },
        AbortController,
        setTimeout: (callback, delay) => {
            timers.set(++timerId, { callback, delay });
            return timerId;
        },
        clearTimeout: (id) => timers.delete(id),
        fetch: (url, options) => new Promise((resolve, reject) => {
            requests.push({ url, options, resolve, reject });
            options.signal.addEventListener("abort", () => reject(new Error("Aborted")));
        }),
    });
    return {
        elements, timers, events, requests,
        runTimer(delay) {
            const entry = [...timers].find(([, timer]) => timer.delay === delay);
            assert.ok(entry, `Expected a ${delay}ms timer`);
            timers.delete(entry[0]);
            entry[1].callback();
        },
    };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test("checks local readiness immediately and reveals main page only on 200", async () => {
    const app = setup();
    assert.equal(app.elements["#app-content"].hidden, true);
    assert.equal(app.requests.length, 1);
    assert.equal(app.requests[0].url, "http://localhost:8000/health/ready");
    assert.equal(app.requests[0].options.cache, "no-store");
    assert.equal([...app.timers.values()].some((timer) => timer.delay === 3000), false);
    app.requests[0].resolve({ status: 200 });
    await flush();
    assert.equal(app.elements["#service-loading"].hidden, true);
    assert.equal(app.elements["#app-content"].hidden, false);
    assert.equal(app.elements["#service-loading"]["aria-busy"], "false");
    assert.equal(app.timers.size, 0);
});

test("503, 404, and other success statuses keep loading and retry until 200", async () => {
    const app = setup();
    for (const [index, status] of [503, 404, 204].entries()) {
        app.requests[index].resolve({ status });
        await flush();
        assert.equal(app.elements["#app-content"].hidden, true);
        assert.equal(app.elements["#service-loading"].hidden, false);
        assert.equal(app.timers.size, 1);
        app.runTimer(3000);
    }
    app.requests[3].resolve({ status: 200 });
    await flush();
    assert.equal(app.elements["#app-content"].hidden, false);
    assert.equal(app.timers.size, 0);
});

test("network failures and request timeouts retry automatically", async () => {
    const app = setup();
    app.requests[0].reject(new TypeError("Failed to fetch"));
    await flush();
    assert.match(app.elements["#readiness-status"].textContent, /Retrying/);
    app.runTimer(3000);
    app.runTimer(5000);
    await flush();
    assert.equal(app.requests[1].options.signal.aborted, true);
    assert.equal(app.elements["#app-content"].hidden, true);
    app.runTimer(3000);
    assert.equal(app.requests.length, 3);
});

test("leaving cancels an active request; restoring resumes polling", async () => {
    const app = setup();
    app.events.pagehide();
    await flush();
    assert.equal(app.requests[0].options.signal.aborted, true);
    assert.equal(app.timers.size, 0);
    app.events.pageshow();
    assert.equal(app.requests.length, 2);
    app.requests[1].resolve({ status: 200 });
    await flush();
    app.events.pagehide();
    app.events.pageshow();
    assert.equal(app.requests.length, 2);
});

test("leaving cancels a scheduled retry", async () => {
    const app = setup();
    app.requests[0].resolve({ status: 503 });
    await flush();
    app.events.pagehide();
    assert.equal(app.timers.size, 0);
});
