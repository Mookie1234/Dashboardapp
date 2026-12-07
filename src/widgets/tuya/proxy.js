import { createHash, createHmac } from "crypto";

import cache from "memory-cache";

import getServiceWidget from "utils/config/service-helpers";
import createLogger from "utils/logger";
import { httpProxy } from "utils/proxy/http";

const proxyName = "tuyaProxyHandler";
const logger = createLogger(proxyName);

const DATA_CACHE_MS = 30 * 1000;
const MAX_VALUES = 3;

export const REGIONS = {
  cn: "https://openapi.tuyacn.com",
  us: "https://openapi.tuyaus.com",
  "us-e": "https://openapi-ueaz.tuyaus.com",
  eu: "https://openapi.tuyaeu.com",
  "eu-w": "https://openapi-weaz.tuyaeu.com",
  in: "https://openapi.tuyain.com",
};

function baseUrl(widget) {
  if (widget.url) return widget.url.replace(/\/+$/, "");
  return REGIONS[String(widget.region ?? "eu").toLowerCase()] ?? REGIONS.eu;
}

// https://developer.tuya.com/en/docs/iot/new-singnature
export function sign({ clientId, secret, accessToken = "", t, nonce = "", method, path, body = "" }) {
  const contentHash = createHash("sha256").update(body).digest("hex");
  const stringToSign = [method.toUpperCase(), contentHash, "", path].join("\n");
  return createHmac("sha256", secret)
    .update(clientId + accessToken + t + nonce + stringToSign)
    .digest("hex")
    .toUpperCase();
}

async function tuyaGet(widget, path, accessToken = "") {
  const t = Date.now().toString();
  const headers = {
    client_id: widget.clientId,
    sign: sign({ clientId: widget.clientId, secret: widget.clientSecret, accessToken, t, method: "GET", path }),
    t,
    sign_method: "HMAC-SHA256",
  };
  if (accessToken) headers.access_token = accessToken;

  const [status, , data] = await httpProxy(`${baseUrl(widget)}${path}`, { method: "GET", headers });
  let json = data;
  try {
    json = JSON.parse(Buffer.from(data).toString());
  } catch {
    // leave raw data for the error message
  }
  return [status, json];
}

async function getToken(widget, cacheKey) {
  const cached = cache.get(`${cacheKey}.token`);
  if (cached) return cached;

  const [status, data] = await tuyaGet(widget, "/v1.0/token?grant_type=1");
  if (status !== 200 || !data?.success) {
    logger.error("Tuya token request failed: HTTP %d %s", status, data?.msg ?? "");
    return { error: data?.msg ?? `HTTP ${status}` };
  }
  const { access_token: token, expire_time: expireTime = 7200 } = data.result;
  cache.put(`${cacheKey}.token`, token, Math.max(60, Number(expireTime) - 120) * 1000);
  return token;
}

function prettyCode(code) {
  return code.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function normalize(device, codes) {
  const status = Array.isArray(device.status) ? device.status : [];
  const byCode = Object.fromEntries(status.map((s) => [s.code, s.value]));

  let wanted;
  if (Array.isArray(codes) && codes.length) {
    wanted = codes.map((c) => (typeof c === "string" ? { code: c } : c)).filter((c) => c?.code in byCode);
  } else {
    wanted = status
      .filter((s) => ["boolean", "number"].includes(typeof s.value) || typeof s.value === "string")
      .slice(0, MAX_VALUES)
      .map((s) => ({ code: s.code }));
  }

  const values = wanted.map(({ code, label, unit, scale }) => {
    let value = byCode[code];
    if (typeof value === "number" && Number(scale) > 0) value /= 10 ** Number(scale);
    return { code, label: label ?? prettyCode(code), unit: unit ?? null, value };
  });

  return { name: device.name ?? null, online: Boolean(device.online), values };
}

export default async function tuyaProxyHandler(req, res) {
  const { group, service, index } = req.query;
  if (!group || !service) return res.status(400).json({ error: "Invalid proxy service type" });

  const widget = await getServiceWidget(group, service, index);
  if (!widget) return res.status(400).json({ error: "Invalid proxy service type" });

  if (!widget.clientId || !widget.clientSecret || !widget.deviceId) {
    return res.status(400).json({ error: "Tuya widget needs clientId, clientSecret and deviceId" });
  }

  const cacheKey = `${proxyName}.${group}.${service}.${index ?? 0}`;
  const cachedData = cache.get(`${cacheKey}.data`);
  if (cachedData) return res.json(cachedData);

  try {
    const path = `/v1.0/devices/${encodeURIComponent(widget.deviceId)}`;
    let token = await getToken(widget, cacheKey);
    if (token?.error) return res.status(401).json({ error: { message: `Tuya login failed: ${token.error}` } });

    let [status, data] = await tuyaGet(widget, path, token);
    // 1010 = token invalid, 1011 = token expired
    if (data?.success === false && [1010, 1011].includes(Number(data.code))) {
      cache.del(`${cacheKey}.token`);
      token = await getToken(widget, cacheKey);
      if (token?.error) return res.status(401).json({ error: { message: `Tuya login failed: ${token.error}` } });
      [status, data] = await tuyaGet(widget, path, token);
    }

    if (status !== 200 || !data?.success) {
      return res.status(status === 200 ? 500 : status).json({
        error: { message: "Error communicating with Tuya API", data: data?.msg ?? data },
      });
    }

    const result = normalize(data.result ?? {}, widget.codes);
    cache.put(`${cacheKey}.data`, result, DATA_CACHE_MS);
    return res.json(result);
  } catch (e) {
    logger.error(e);
    return res.status(500).json({ error: { message: `Error communicating with Tuya API: ${e.toString()}` } });
  }
}
