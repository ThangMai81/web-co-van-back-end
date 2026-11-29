// Gọi REST API của back-end web-co-van.
// Back-end chạy trên Render Free nên có thể "ngủ": lần gọi đầu cần chờ lâu (~1 phút).

const DEFAULT_TIMEOUT_MS = Number(process.env.SUNSHINE_TIMEOUT_MS) || 60_000;

export function baseUrl() {
  const url = (process.env.SUNSHINE_API_URL || "http://localhost:3001").trim();
  return url.replace(/\/+$/, "");
}

const DEBUG = /^(1|true|yes)$/i.test(process.env.SUNSHINE_DEBUG || "");

/** Log ra stderr khi SUNSHINE_DEBUG=true. Không bao giờ ghi body/header (có thể chứa dữ liệu khách, khoá). */
function debug(method, url, status, started, note = "") {
  if (!DEBUG) return;
  console.error(`[sunshine-center-mcp] ${method} ${url.pathname}${url.search} → ${status} (${Date.now() - started}ms)${note ? " " + note : ""}`);
}

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/**
 * @param {string} path  ví dụ "/api/programs"
 * @param {{method?: string, query?: Record<string, unknown>, body?: unknown, timeoutMs?: number}} [opts]
 */
export async function request(path, opts = {}) {
  const { method = "GET", query, body, timeoutMs = DEFAULT_TIMEOUT_MS } = opts;
  const url = new URL(baseUrl() + path);
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }

  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  // Cookie đăng nhập (JWT "token") cho các route có `protect`, nếu được cấu hình.
  if (process.env.SUNSHINE_AUTH_TOKEN) headers.Cookie = `token=${process.env.SUNSHINE_AUTH_TOKEN}`;
  // Khoá quản trị (khớp ADMIN_API_KEY ở back-end) cho các route có `requireAdmin`.
  if (process.env.SUNSHINE_ADMIN_KEY) headers.Authorization = `Bearer ${process.env.SUNSHINE_ADMIN_KEY}`;

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    debug(method, url, "ERR", started, err.name === "AbortError" ? "timeout" : err.code || err.message);
    if (err.name === "AbortError") {
      throw new ApiError(
        `Back-end không phản hồi sau ${Math.round(timeoutMs / 1000)}s (${url.origin}). Server có thể đang khởi động lại, hãy thử lại.`,
        0,
      );
    }
    throw new ApiError(`Không kết nối được back-end ${url.origin}: ${err.message}`, 0);
  } finally {
    clearTimeout(timer);
  }

  debug(method, url, res.status, started);
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg = (data && typeof data === "object" && (data.message || data.error)) || res.statusText;
    throw new ApiError(`HTTP ${res.status} ${method} ${path}: ${msg}`, res.status, data);
  }
  return data;
}

// ---------- bộ nhớ đệm + thử lại ----------
const CACHE_MS = process.env.SUNSHINE_CACHE_MS === undefined ? 30_000 : Number(process.env.SUNSHINE_CACHE_MS);
const RETRIES = process.env.SUNSHINE_RETRIES === undefined ? 2 : Number(process.env.SUNSHINE_RETRIES);
const RETRY_DELAY_MS = process.env.SUNSHINE_RETRY_DELAY_MS === undefined ? 3_000 : Number(process.env.SUNSHINE_RETRY_DELAY_MS);
const cache = new Map();

const isTransient = (err) => err instanceof ApiError && (err.status === 0 || [502, 503, 504].includes(err.status));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * GET có bộ nhớ đệm ngắn hạn và tự thử lại khi back-end đang khởi động (lỗi mạng / 502-504).
 * @param {string} path
 * @param {{query?: Record<string, unknown>, timeoutMs?: number, fresh?: boolean}} [opts]
 */
export async function get(path, opts = {}) {
  const key = path + "?" + JSON.stringify(opts.query || {});
  const hit = cache.get(key);
  if (!opts.fresh && CACHE_MS > 0 && hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  let lastErr;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const value = await request(path, { query: opts.query, timeoutMs: opts.timeoutMs });
      if (CACHE_MS > 0) cache.set(key, { value, at: Date.now() });
      return value;
    } catch (err) {
      lastErr = err;
      if (!isTransient(err) || attempt === RETRIES) break;
      await sleep(RETRY_DELAY_MS * (attempt + 1));
    }
  }
  throw lastErr;
}

/** Thao tác ghi (POST/PUT/PATCH/DELETE): không thử lại, xoá bộ nhớ đệm sau khi thành công. */
export async function write(path, method, body) {
  const value = await request(path, { method, body });
  cache.clear();
  return value;
}

export function clearCache() {
  cache.clear();
}

/** Hầu hết endpoint trả `{ data: ... }`; lấy phần data. */
export function unwrap(payload) {
  if (payload && typeof payload === "object" && "data" in payload) return payload.data;
  return payload;
}
