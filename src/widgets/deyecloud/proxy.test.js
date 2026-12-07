import { beforeEach, describe, expect, it, vi } from "vitest";

import createMockRes from "test-utils/create-mock-res";

const { httpProxy, getServiceWidget, cache, logger } = vi.hoisted(() => {
  const store = new Map();
  return {
    httpProxy: vi.fn(),
    getServiceWidget: vi.fn(),
    cache: {
      get: vi.fn((k) => store.get(k)),
      put: vi.fn((k, v) => store.set(k, v)),
      del: vi.fn((k) => store.delete(k)),
      _reset: () => store.clear(),
    },
    logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn() },
  };
});

vi.mock("utils/logger", () => ({ default: () => logger }));
vi.mock("utils/config/service-helpers", () => ({ default: getServiceWidget }));
vi.mock("utils/proxy/http", () => ({ httpProxy }));
vi.mock("memory-cache", () => ({ default: cache, ...cache }));

const json = (status, body, headers = {}) => [status, "application/json", Buffer.from(JSON.stringify(body)), headers];
const req = { query: { group: "g", service: "s", index: "0" } };

import deyecloudProxyHandler from "./proxy";

describe("widgets/deyecloud/proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cache._reset();
  });

  const widget = { type: "deyecloud", appId: "app", appSecret: "secret", username: "me@x.com", password: "pw" };

  it("logs in, finds the first station and returns its latest data", async () => {
    getServiceWidget.mockResolvedValue(widget);
    httpProxy
      .mockResolvedValueOnce(json(200, { success: true, accessToken: "tok", expiresIn: "5184000" }))
      .mockResolvedValueOnce(json(200, { success: true, stationList: [{ id: 42 }] }))
      .mockResolvedValueOnce(json(200, { success: true, generationPower: 3200, batterySOC: 80, purchasePower: 0 }));

    const res = createMockRes();
    await deyecloudProxyHandler(req, res);

    const [tokenUrl, tokenOpts] = httpProxy.mock.calls[0];
    expect(tokenUrl).toBe("https://eu1-developer.deyecloud.com/v1.0/account/token?appId=app");
    const tokenBody = JSON.parse(tokenOpts.body);
    expect(tokenBody.email).toBe("me@x.com");
    expect(tokenBody.password).toBe("30c952fab122c3f9759f02a6d95c3758b246b4fee239957b2d4fee46e26170c4");
    expect(JSON.parse(httpProxy.mock.calls[2][1].body)).toEqual({ stationId: 42 });
    expect(httpProxy.mock.calls[2][1].headers.Authorization).toBe("Bearer tok");
    expect(res.body).toMatchObject({ generationPower: 3200, batterySOC: 80, purchasePower: 0 });

    // second call is served from cache
    await deyecloudProxyHandler(req, createMockRes());
    expect(httpProxy).toHaveBeenCalledTimes(3);
  });

  it("logs in again when the token is rejected", async () => {
    getServiceWidget.mockResolvedValue({ ...widget, stationId: 7 });
    cache.put("deyecloudProxyHandler.g.s.0.token", "old");
    httpProxy
      .mockResolvedValueOnce(json(200, { success: false, msg: "token expired" }))
      .mockResolvedValueOnce(json(200, { success: true, accessToken: "new" }))
      .mockResolvedValueOnce(json(200, { success: true, generationPower: 1 }));

    const res = createMockRes();
    await deyecloudProxyHandler(req, res);
    expect(httpProxy.mock.calls[2][1].headers.Authorization).toBe("Bearer new");
    expect(res.body.generationPower).toBe(1);
  });

  it("returns 401 when login fails", async () => {
    getServiceWidget.mockResolvedValue(widget);
    httpProxy.mockResolvedValueOnce(json(200, { success: false, msg: "bad password" }));
    const res = createMockRes();
    await deyecloudProxyHandler(req, res);
    expect(res.statusCode).toBe(401);
  });

  it("requires credentials", async () => {
    getServiceWidget.mockResolvedValue({ type: "deyecloud" });
    const res = createMockRes();
    await deyecloudProxyHandler(req, res);
    expect(res.statusCode).toBe(400);
  });
});
