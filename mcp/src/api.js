// Gọi REST API của back-end web-co-van.
// Back-end chạy trên Render Free nên có thể "ngủ": lần gọi đầu cần chờ lâu (~1 phút).

const DEFAULT_TIMEOUT_MS = Number(process.env.SUNSHINE_TIMEOUT_MS) || 60_000;

export function baseUrl() {
  const url = (process.env.SUNSHINE_API_URL || "http://localhost:3001").trim();
  return url.replace(/\/+$/, "");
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

/** Hầu hết endpoint trả `{ data: ... }`; lấy phần data. */
export function unwrap(payload) {
  if (payload && typeof payload === "object" && "data" in payload) return payload.data;
  return payload;
}
