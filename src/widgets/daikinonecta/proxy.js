import { existsSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

import cache from "memory-cache";

import { CONF_DIR } from "utils/config/config";
import getServiceWidget from "utils/config/service-helpers";
import createLogger from "utils/logger";
import { httpProxy } from "utils/proxy/http";

const proxyName = "daikinonectaProxyHandler";
const logger = createLogger(proxyName);

const TOKEN_URL = "https://idp.onecta.daikineurope.com/v1/oidc/token";
const API_URL = "https://api.onecta.daikineurope.com/v1/gateway-devices";
// The Onecta API allows 200 requests per day per account, so never poll more than every 10 minutes
const MIN_DATA_CACHE_MS = 10 * 60 * 1000;
export const TOKEN_FILE = "daikinonecta-tokens.json";

function tokenFilePath() {
  return join(CONF_DIR, TOKEN_FILE);
}

function readTokenStore() {
  try {
    if (existsSync(tokenFilePath())) return JSON.parse(readFileSync(tokenFilePath(), "utf8"));
  } catch (e) {
    logger.error("Could not read %s: %s", TOKEN_FILE, e.message);
  }
  return {};
}

function writeTokenStore(store) {
  try {
    writeFileSync(tokenFilePath(), JSON.stringify(store, null, 2), { mode: 0o600 });
  } catch (e) {
    logger.error("Could not save the rotated Daikin refresh token to %s: %s", TOKEN_FILE, e.message);
  }
}

// Daikin rotates the refresh token on every use. Keep the newest one on disk, keyed by the token
// configured in services.yaml, so a restart keeps working and a new token in the config takes over.
function currentRefreshToken(widget, storeKey) {
  const entry = readTokenStore()[storeKey];
  if (entry && entry.seed === widget.refreshToken && entry.refreshToken) return entry.refreshToken;
  return widget.refreshToken;
}

async function refreshAccessToken(widget, cacheKey, storeKey) {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: currentRefreshToken(widget, storeKey),
    client_id: widget.clientId,
    client_secret: widget.clientSecret,
  }).toString();

  const [status, , data] = await httpProxy(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  let json;
  try {
    json = JSON.parse(Buffer.from(data).toString());
  } catch {
    json = null;
  }

  if (status !== 200 || !json?.access_token) {
    logger.error(
      "Daikin Onecta token refresh failed: HTTP %d %s",
      status,
      json?.error_description ?? json?.error ?? "",
    );
    return null;
  }

  if (json.refresh_token) {
    const store = readTokenStore();
    store[storeKey] = {
      seed: widget.refreshToken,
      refreshToken: json.refresh_token,
      updated: new Date().toISOString(),
    };
    writeTokenStore(store);
  }

  const ttl = Math.max(60, Number(json.expires_in ?? 3600) - 120) * 1000;
  cache.put(`${cacheKey}.token`, json.access_token, ttl);
  return json.access_token;
}

async function getDevices(token) {
  const [status, , data, headers] = await httpProxy(API_URL, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  let json = data;
  try {
    json = JSON.parse(Buffer.from(data).toString());
  } catch {
    // keep raw data
  }
  return [status, json, headers];
}

const value = (characteristic) => characteristic?.value ?? null;

function deviceName(device) {
  const climate = device.managementPoints?.find((mp) => mp.managementPointType === "climateControl");
  const named = device.managementPoints?.find((mp) => value(mp.name));
  return value(climate?.name) || value(named?.name) || device.deviceModel || device.id;
}

export function pickDevice(devices, deviceId) {
  if (!Array.isArray(devices) || devices.length === 0) return null;
  if (deviceId) {
    const wanted = String(deviceId).toLowerCase();
    return devices.find((d) => d.id === deviceId || String(deviceName(d)).toLowerCase() === wanted) ?? null;
  }
  return (
    devices.find((d) => d.managementPoints?.some((mp) => mp.managementPointType === "climateControl")) ?? devices[0]
  );
}

export function normalize(device) {
  const points = device.managementPoints ?? [];
  const climate = points.find((mp) => mp.managementPointType === "climateControl");
  const tank = points.find((mp) => mp.managementPointType === "domesticHotWaterTank");

  const sensors = value(climate?.sensoryData) ?? {};
  const mode = value(climate?.operationMode);
  const setpoints = value(climate?.temperatureControl)?.operationModes?.[mode]?.setpoints ?? {};
  const target = value(setpoints.roomTemperature) ?? value(setpoints.leavingWaterTemperature);

  return {
    name: deviceName(device),
    online: device.isCloudConnectionUp?.value ?? true,
    power: value(climate?.onOffMode),
    mode,
    roomTemperature: value(sensors.roomTemperature),
    outdoorTemperature: value(sensors.outdoorTemperature),
    leavingWaterTemperature: value(sensors.leavingWaterTemperature),
    targetTemperature: target,
    tankTemperature: value(value(tank?.sensoryData)?.tankTemperature),
    error: Boolean(value(climate?.isInErrorState)),
  };
}

export default async function daikinonectaProxyHandler(req, res) {
  const { group, service, index } = req.query;
  if (!group || !service) return res.status(400).json({ error: "Invalid proxy service type" });

  const widget = await getServiceWidget(group, service, index);
  if (!widget) return res.status(400).json({ error: "Invalid proxy service type" });

  if (!widget.clientId || !widget.clientSecret || !widget.refreshToken) {
    return res.status(400).json({ error: "Daikin Onecta widget needs clientId, clientSecret and refreshToken" });
  }

  const storeKey = `${group}.${service}.${index ?? 0}`;
  const cacheKey = `${proxyName}.${storeKey}`;
  const cachedData = cache.get(`${cacheKey}.data`);
  if (cachedData) return res.json(cachedData);

  try {
    let token = cache.get(`${cacheKey}.token`) ?? (await refreshAccessToken(widget, cacheKey, storeKey));
    if (!token) {
      return res.status(401).json({ error: { message: "Daikin Onecta login failed, create a new refresh token" } });
    }

    let [status, devices] = await getDevices(token);
    if (status === 401) {
      cache.del(`${cacheKey}.token`);
      token = await refreshAccessToken(widget, cacheKey, storeKey);
      if (!token) {
        return res.status(401).json({ error: { message: "Daikin Onecta login failed, create a new refresh token" } });
      }
      [status, devices] = await getDevices(token);
    }

    if (status === 429) {
      const stale = cache.get(`${cacheKey}.stale`);
      if (stale) return res.json(stale);
      return res.status(429).json({ error: { message: "Daikin Onecta daily request limit reached" } });
    }

    if (status !== 200) {
      return res
        .status(status)
        .json({ error: { message: "Error communicating with Daikin Onecta API", data: devices } });
    }

    const device = pickDevice(devices, widget.deviceId);
    if (!device) {
      return res.status(404).json({ error: { message: "No matching Daikin Onecta device found" } });
    }

    const result = normalize(device);
    const ttl = Math.max(MIN_DATA_CACHE_MS, Number(widget.refreshInterval) || 0);
    cache.put(`${cacheKey}.data`, result, ttl);
    cache.put(`${cacheKey}.stale`, result);
    return res.json(result);
  } catch (e) {
    logger.error(e);
    return res.status(500).json({ error: { message: `Error communicating with Daikin Onecta API: ${e.toString()}` } });
  }
}
