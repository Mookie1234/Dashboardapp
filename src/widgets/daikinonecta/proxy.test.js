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

const { files } = vi.hoisted(() => ({ files: new Map() }));
vi.mock("fs", () => {
  const fs = {
    existsSync: vi.fn((p) => files.has(p)),
    readFileSync: vi.fn((p) => files.get(p)),
    writeFileSync: vi.fn((p, data) => files.set(p, data)),
  };
  return { default: fs, ...fs };
});
vi.mock("utils/config/config", () => ({ CONF_DIR: "/conf" }));

import daikinonectaProxyHandler, { normalize, pickDevice } from "./proxy";

const fixture = {
  id: "gw-1",
  deviceModel: "Altherma",
  isCloudConnectionUp: { value: true },
  managementPoints: [
    { managementPointType: "gateway", name: { value: "Gateway" } },
    {
      managementPointType: "climateControl",
      name: { value: "Altherma" },
      onOffMode: { value: "off" },
      operationMode: { value: "cooling" },
      isInErrorState: { value: false },
      sensoryData: {
        value: {
          roomTemperature: { value: 21 },
          outdoorTemperature: { value: 17 },
          leavingWaterTemperature: { value: 27 },
        },
      },
      temperatureControl: {
        value: { operationModes: { cooling: { setpoints: { roomTemperature: { value: 24 } } } } },
      },
    },
    {
      managementPointType: "domesticHotWaterTank",
      sensoryData: { value: { tankTemperature: { value: 48 } } },
    },
  ],
};

const tokenFile = "/conf/daikinonecta-tokens.json";

describe("widgets/daikinonecta/proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cache._reset();
    files.clear();
  });

  const widget = { type: "daikinonecta", clientId: "cid", clientSecret: "secret", refreshToken: "seed" };

  it("refreshes the token, saves the rotated one and returns the unit", async () => {
    getServiceWidget.mockResolvedValue(widget);
    httpProxy
      .mockResolvedValueOnce(json(200, { access_token: "acc", refresh_token: "rot1", expires_in: 3600 }))
      .mockResolvedValueOnce(json(200, [fixture]));

    const res = createMockRes();
    await daikinonectaProxyHandler(req, res);

    expect(httpProxy.mock.calls[0][1].body).toContain("refresh_token=seed");
    expect(JSON.parse(files.get(tokenFile))["g.s.0"]).toMatchObject({ seed: "seed", refreshToken: "rot1" });
    expect(httpProxy.mock.calls[1][1].headers.Authorization).toBe("Bearer acc");
    expect(res.body).toMatchObject({
      name: "Altherma",
      online: true,
      power: "off",
      mode: "cooling",
      roomTemperature: 21,
      outdoorTemperature: 17,
      tankTemperature: 48,
    });

    // cached for at least 10 minutes
    await daikinonectaProxyHandler(req, createMockRes());
    expect(httpProxy).toHaveBeenCalledTimes(2);
  });

  it("uses the saved rotated token when the configured one is unchanged", async () => {
    files.set(tokenFile, JSON.stringify({ "g.s.0": { seed: "seed", refreshToken: "rot1" } }));
    getServiceWidget.mockResolvedValue(widget);
    httpProxy
      .mockResolvedValueOnce(json(200, { access_token: "acc", refresh_token: "rot2" }))
      .mockResolvedValueOnce(json(200, [fixture]));

    await daikinonectaProxyHandler(req, createMockRes());
    expect(httpProxy.mock.calls[0][1].body).toContain("refresh_token=rot1");
    expect(JSON.parse(files.get(tokenFile))["g.s.0"].refreshToken).toBe("rot2");
  });

  it("prefers a new token from the config over the saved one", async () => {
    files.set(tokenFile, JSON.stringify({ "g.s.0": { seed: "old-seed", refreshToken: "rot1" } }));
    getServiceWidget.mockResolvedValue(widget);
    httpProxy.mockResolvedValueOnce(json(400, { error: "invalid_grant" }));

    const res = createMockRes();
    await daikinonectaProxyHandler(req, res);
    expect(httpProxy.mock.calls[0][1].body).toContain("refresh_token=seed");
    expect(res.statusCode).toBe(401);
  });

  it("serves the last data when the daily limit is hit", async () => {
    getServiceWidget.mockResolvedValue(widget);
    cache.put("daikinonectaProxyHandler.g.s.0.token", "acc");
    cache.put("daikinonectaProxyHandler.g.s.0.stale", { name: "old" });
    httpProxy.mockResolvedValueOnce(json(429, { message: "limit" }));

    const res = createMockRes();
    await daikinonectaProxyHandler(req, res);
    expect(res.body).toEqual({ name: "old" });
  });

  it("picks a device by id or name", () => {
    const devices = [fixture, { id: "other", managementPoints: [] }];
    expect(pickDevice(devices, "other").id).toBe("other");
    expect(pickDevice(devices, "altherma")).toBe(fixture);
    expect(pickDevice(devices)).toBe(fixture);
    expect(normalize(fixture).targetTemperature).toBe(24);
  });
});
