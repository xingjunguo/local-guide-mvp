import test from "node:test";
import assert from "node:assert/strict";

import { app } from "./index.js";

function listenOnRandomPort() {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
    server.on("error", reject);
  });
}

async function request(server, path) {
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}${path}`);
  return {
    status: response.status,
    contentType: response.headers.get("content-type") || "",
    body: await response.text()
  };
}

test("health endpoint reports the API is alive", async () => {
  const server = await listenOnRandomPort();
  try {
    const response = await request(server, "/api/health");
    assert.equal(response.status, 200);
    assert.match(response.contentType, /application\/json/);
    assert.deepEqual(JSON.parse(response.body), { ok: true, service: "local-guide-mvp" });
  } finally {
    server.close();
  }
});

test("production server serves built frontend and falls back for client routes", async () => {
  const server = await listenOnRandomPort();
  try {
    const home = await request(server, "/");
    const nestedRoute = await request(server, "/nearby/example");

    assert.equal(home.status, 200);
    assert.equal(nestedRoute.status, 200);
    assert.match(home.contentType, /text\/html/);
    assert.match(nestedRoute.contentType, /text\/html/);
    assert.match(home.body, /<div id="root"><\/div>/);
    assert.match(nestedRoute.body, /<div id="root"><\/div>/);
  } finally {
    server.close();
  }
});
