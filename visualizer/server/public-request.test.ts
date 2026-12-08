import { expect, test } from "bun:test";

import { publicRequest } from "./public-request";

const behind = (host: string | undefined, path = "/puzzles?size=5x5") =>
  publicRequest(
    new Request(`http://10.0.0.7:3000${path}`, {
      method: "POST",
      body: "{}",
      headers: host ? { "X-Forwarded-Host": host } : {},
    }),
  );

test("the forwarded host becomes the HTTPS URL the visitor asked for", async () => {
  const request = behind("www.nonobench.com");
  expect(request.url).toBe("https://www.nonobench.com/puzzles?size=5x5");
  expect(request.method).toBe("POST");
  expect(await request.text()).toBe("{}");
  expect(behind("NonoBench.com, proxy.internal").url).toBe(
    "https://nonobench.com/puzzles?size=5x5",
  );
});

test("without a usable forwarded host the request keeps its URL", () => {
  for (const host of [undefined, "", "evil.example/path", "evil.example?x", "a b"]) {
    expect(behind(host).url).toBe("http://10.0.0.7:3000/puzzles?size=5x5");
  }
});
