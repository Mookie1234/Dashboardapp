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

import tuyaProxyHandler, { normalize, sign } from "./proxy";

describe("widgets/tuya/proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cache._reset();
  });

  const widget = { type: "tuya", clientId: "cid", clientSecret: "secret", deviceId: "dev1", region: "eu" };

  it("signs requests the way Tuya documents", () => {
    expect(
      sign({ clientId: "cid", secret: "secret", t: "1588925778000", method: "GET", path: "/v1.0/token?grant_type=1" }),
    ).toBe("1C1FF7C5438C0B64114111F2F87B5EA1FFE791324A1746812019CEE7F0EA651F");
  });

  it("gets a token, then the device, and returns normalized values", async () => {
    getServiceWidget.mockResolvedValue({
      ...widget,
      codes: [{ code: "cur_power", label: "Power", unit: "W", scale: 1 }, "switch_1", "missing"],
    });
    httpProxy
      .mockResolvedValueOnce(json(200, { success: true, result: { access_token: "tok", expire_time: 7200 } }))
      .mockResolvedValueOnce(
        json(200, {
          success: true,
          result: {
            name: "Plug",
            online: true,
            status: [
              { code: "switch_1", value: true },
              { code: "cur_power", value: 1234 },
            ],
          },
        }),
      );

    const res = createMockRes();
    await tuyaProxyHandler(req, res);

    expect(httpProxy.mock.calls[0][0]).toBe("https://openapi.tuyaeu.com/v1.0/token?grant_type=1");
    expect(httpProxy.mock.calls[1][0]).toBe("https://openapi.tuyaeu.com/v1.0/devices/dev1");
    expect(httpProxy.mock.calls[1][1].headers.access_token).toBe("tok");
    expect(res.body).toEqual({
      name: "Plug",
      online: true,
      values: [
        { code: "cur_power", label: "Power", unit: "W", value: 123.4 },
        { code: "switch_1", label: "Switch 1", unit: null, value: true },
      ],
    });
  });

  it("refreshes an expired token once", async () => {
    getServiceWidget.mockResolvedValue(widget);
    cache.put("tuyaProxyHandler.g.s.0.token", "old");
    httpProxy
      .mockResolvedValueOnce(json(200, { success: false, code: 1010, msg: "token invalid" }))
      .mockResolvedValueOnce(json(200, { success: true, result: { access_token: "new", expire_time: 7200 } }))
      .mockResolvedValueOnce(json(200, { success: true, result: { online: false, status: [] } }));

    const res = createMockRes();
    await tuyaProxyHandler(req, res);
    expect(httpProxy.mock.calls[2][1].headers.access_token).toBe("new");
    expect(res.body.online).toBe(false);
  });

  it("defaults to the first three simple values", () => {
    const result = normalize(
      {
        online: true,
        status: [
          { code: "a", value: 1 },
          { code: "obj", value: { x: 1 } },
          { code: "b", value: "x" },
          { code: "c", value: false },
          { code: "d", value: 2 },
        ],
      },
      undefined,
    );
    expect(result.values.map((v) => v.code)).toEqual(["a", "b", "c"]);
  });

  it("reports a failed login", async () => {
    getServiceWidget.mockResolvedValue(widget);
    httpProxy.mockResolvedValueOnce(json(200, { success: false, code: 1004, msg: "sign invalid" }));
    const res = createMockRes();
    await tuyaProxyHandler(req, res);
    expect(res.statusCode).toBe(401);
  });
});
