import { createHash } from "crypto";

import cache from "memory-cache";

import getServiceWidget from "utils/config/service-helpers";
import createLogger from "utils/logger";
import { httpProxy } from "utils/proxy/http";

const proxyName = "deyecloudProxyHandler";
const logger = createLogger(proxyName);

const DEFAULT_URL = "https://eu1-developer.deyecloud.com";
const DATA_CACHE_MS = 60 * 1000; // DeyeCloud enforces OpenAPI quotas, so poll at most once a minute
const TODAY_CACHE_MS = 5 * 60 * 1000; // daily totals change slowly
const DEFAULT_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function baseUrl(widget) {
  const url = (widget.url || DEFAULT_URL).replace(/\/+$/, "");
  return url.endsWith("/v1.0") ? url : `${url}/v1.0`;
}

function parse(data) {
  try {
    return JSON.parse(Buffer.from(data).toString());
  } catch {
    return null;
  }
}

async function post(url, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const [status, , data] = await httpProxy(url, { method: "POST", headers, body: JSON.stringify(body) });
  return [status, parse(data) ?? data];
}

async function login(widget, cacheKey) {
  const login = String(widget.username ?? widget.email ?? "").trim();
  const body = {
    appSecret: widget.appSecret,
    ...(login.includes("@") ? { email: login } : { username: login }),
    password: createHash("sha256")
      .update(String(widget.password ?? ""))
      .digest("hex"),
  };
  if (widget.companyId) body.companyId = String(widget.companyId);

  const url = `${baseUrl(widget)}/account/token?appId=${encodeURIComponent(widget.appId ?? "")}`;
  const [status, data] = await post(url, body);
  if (status !== 200 || !data?.success || !data?.accessToken) {
    logger.error("DeyeCloud login failed: HTTP %d %s", status, data?.msg ?? "");
    return null;
  }

  const expiresMs = Number(data.expiresIn) > 0 ? Number(data.expiresIn) * 1000 : DEFAULT_TOKEN_TTL_MS;
  cache.put(`${cacheKey}.token`, data.accessToken, Math.max(60 * 1000, Math.min(expiresMs, DEFAULT_TOKEN_TTL_MS)));
  return data.accessToken;
}

async function resolveStationId(widget, token, cacheKey) {
  if (widget.stationId) return widget.stationId;
  const cached = cache.get(`${cacheKey}.stationId`);
  if (cached) return cached;

  const [status, data] = await post(`${baseUrl(widget)}/station/list`, { page: 1, size: 20 }, token);
  if (status !== 200 || data?.success === false) return { status, data };
  const station = data?.stationList?.[0];
  if (!station) return null;
  const id = station.id ?? station.stationId;
  cache.put(`${cacheKey}.stationId`, id);
  return id;
}

async function fetchLatest(widget, token, cacheKey) {
  const stationId = await resolveStationId(widget, token, cacheKey);
  if (stationId && typeof stationId === "object") return [stationId.status, stationId.data];
  if (!stationId) return [404, { msg: "No DeyeCloud station found for this account" }];
  return post(`${baseUrl(widget)}/station/latest`, { stationId: Number(stationId) }, token);
}

function isoDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function fetchToday(widget, token, cacheKey, now = new Date()) {
  const stationId = await resolveStationId(widget, token, cacheKey);
  if (stationId && typeof stationId === "object") return [stationId.status, stationId.data];
  if (!stationId) return [404, { msg: "No DeyeCloud station found for this account" }];

  const today = isoDate(now);
  const tomorrow = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const url = `${baseUrl(widget)}/station/history`;
  const body = { stationId: Number(stationId), granularity: 2, startAt: today, endAt: tomorrow };

  let [status, data] = await post(url, body, token);
  // Some accounts only answer when start and end are the same day
  if (status === 200 && data?.success !== false && !data?.stationDataItems?.length) {
    [status, data] = await post(url, { ...body, endAt: today }, token);
  }
  return [status, data, today];
}

export function normalizeToday(data, today) {
  const items = Array.isArray(data?.stationDataItems) ? data.stationDataItems : [];
  const dateOf = (item) => {
    if (item.year && item.month && item.day) {
      return `${item.year}-${String(item.month).padStart(2, "0")}-${String(item.day).padStart(2, "0")}`;
    }
    return null;
  };
  const item = items.find((i) => dateOf(i) === today) ?? items[0] ?? {};
  const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

  return {
    generationValue: num(item.generationValue),
    consumptionValue: num(item.consumptionValue),
    purchaseValue: num(item.purchaseValue),
    gridValue: num(item.gridValue),
    chargeValue: num(item.chargeValue),
    dischargeValue: num(item.dischargeValue),
  };
}

function isAuthError(status, data) {
  return status === 401 || status === 403 || (data?.success === false && /token|auth/i.test(String(data?.msg ?? "")));
}

export function normalize(data) {
  return {
    generationPower: data.generationPower ?? null,
    consumptionPower: data.consumptionPower ?? null,
    purchasePower: data.purchasePower ?? null,
    gridPower: data.gridPower ?? null,
    wirePower: data.wirePower ?? null,
    batterySOC: data.batterySOC ?? null,
    batteryPower: data.batteryPower ?? null,
    lastUpdateTime: data.lastUpdateTime ?? null,
  };
}

export default async function deyecloudProxyHandler(req, res) {
  const { group, service, index, endpoint } = req.query;
  if (!group || !service) return res.status(400).json({ error: "Invalid proxy service type" });

  const widget = await getServiceWidget(group, service, index);
  if (!widget) return res.status(400).json({ error: "Invalid proxy service type" });

  const isToday = endpoint === "station/history";
  const fetchData = isToday ? fetchToday : fetchLatest;
  const dataKey = isToday ? "today" : "data";

  if (!widget.appId || !widget.appSecret || !(widget.username || widget.email) || !widget.password) {
    return res.status(400).json({ error: "DeyeCloud widget needs appId, appSecret, username and password" });
  }

  const cacheKey = `${proxyName}.${group}.${service}.${index ?? 0}`;
  const cachedData = cache.get(`${cacheKey}.${dataKey}`);
  if (cachedData) return res.json(cachedData);

  try {
    let token = cache.get(`${cacheKey}.token`) ?? (await login(widget, cacheKey));
    if (!token) return res.status(401).json({ error: { message: "DeyeCloud login failed, check credentials" } });

    let [status, data, today] = await fetchData(widget, token, cacheKey);
    if (isAuthError(status, data)) {
      cache.del(`${cacheKey}.token`);
      token = await login(widget, cacheKey);
      if (!token) return res.status(401).json({ error: { message: "DeyeCloud login failed, check credentials" } });
      [status, data, today] = await fetchData(widget, token, cacheKey);
    }

    if (status !== 200 || data?.success === false) {
      return res.status(status === 200 ? 500 : status).json({
        error: { message: "Error communicating with DeyeCloud API", data: data?.msg ?? data },
      });
    }

    const result = isToday ? normalizeToday(data, today) : normalize(data);
    cache.put(`${cacheKey}.${dataKey}`, result, isToday ? TODAY_CACHE_MS : DATA_CACHE_MS);
    return res.json(result);
  } catch (e) {
    logger.error(e);
    return res.status(500).json({ error: { message: `Error communicating with DeyeCloud API: ${e.toString()}` } });
  }
}
