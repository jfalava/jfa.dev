import app from "./redirects";

const port = Number(Bun.env.PORT ?? "8781");

Bun.serve({
  hostname: "0.0.0.0",
  port,
  fetch(request) {
    return app.fetch(request);
  },
});

// oxlint-disable-next-line no-console -- local dev adapter announces its listening URL on the terminal
console.warn(`[redirects] local adapter listening on http://localhost:${port}`);
