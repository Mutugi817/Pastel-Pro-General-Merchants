
const API = (import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '');

/**
 * Checks whether a value is already a valid browser request body.
 */
function isNativeRequestBody(body) {
  if (typeof body === 'string') return true;

  if (
    typeof FormData !== 'undefined'
    && body instanceof FormData
  ) {
    return true;
  }

  if (
    typeof Blob !== 'undefined'
    && body instanceof Blob
  ) {
    return true;
  }

  if (
    typeof URLSearchParams !== 'undefined'
    && body instanceof URLSearchParams
  ) {
    return true;
  }

  if (
    typeof ArrayBuffer !== 'undefined'
    && body instanceof ArrayBuffer
  ) {
    return true;
  }

  if (
    typeof ArrayBuffer !== 'undefined'
    && ArrayBuffer.isView(body)
  ) {
    return true;
  }

  if (
    typeof ReadableStream !== 'undefined'
    && body instanceof ReadableStream
  ) {
    return true;
  }

  return false;
}

/**
 * Builds a consistent API request.
 *
 * Features:
 * - Admin Bearer token authentication.
 * - Correct Content-Type handling.
 * - Automatic JSON serialization for JavaScript objects.
 * - FormData upload support.
 * - GET and HEAD requests without bodies.
 * - Empty response handling.
 * - Useful Fastify error messages.
 */
export async function api(path, options = {}) {
  const token = localStorage.getItem('ppm_admin_token');

  const method = String(
    options.method || 'GET'
  ).toUpperCase();

  const headers = new Headers(
    options.headers || {}
  );

  // Default response format.
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  // Admin authentication.
  if (token && !headers.has('Authorization')) {
    headers.set(
      'Authorization',
      `Bearer ${token}`
    );
  }

  let body = options.body;

  const hasBody =
    body !== undefined
    && body !== null
    && body !== '';

  // GET and HEAD requests must not have a request body.
  if (method === 'GET' || method === 'HEAD') {
    if (hasBody) {
      throw new TypeError(
        `${method} requests cannot contain a request body.`
      );
    }

    body = undefined;
    headers.delete('Content-Type');
  } else if (!hasBody) {
    // Never send application/json with an empty body.
    body = undefined;
    headers.delete('Content-Type');
  } else if (
    typeof FormData !== 'undefined'
    && body instanceof FormData
  ) {
    // Let the browser generate the multipart boundary.
    headers.delete('Content-Type');
  } else if (isNativeRequestBody(body)) {
    // Existing strings are treated as JSON by default.
    if (
      typeof body === 'string'
      && !headers.has('Content-Type')
    ) {
      headers.set(
        'Content-Type',
        'application/json'
      );
    }

    // Leave other native body types unchanged.
  } else {
    // Automatically serialize ordinary JavaScript objects.
    body = JSON.stringify(body);

    if (!headers.has('Content-Type')) {
      headers.set(
        'Content-Type',
        'application/json'
      );
    }
  }

  const requestOptions = {
    ...options,
    method,
    headers
  };

  // Ensure an undefined body is completely omitted.
  if (body === undefined) {
    delete requestOptions.body;
  } else {
    requestOptions.body = body;
  }

  const response = await fetch(
    `${API}${path}`,
    requestOptions
  );

  // Handle responses that do not contain a body.
  if (
    response.status === 204
    || response.status === 205
  ) {
    if (!response.ok) {
      const error = new Error(
        `Request failed (${response.status})`
      );

      error.status = response.status;

      throw error;
    }

    return null;
  }

  // Read the response only once.
  const responseText = await response.text();

  let data = {};

  if (responseText.trim()) {
    try {
      data = JSON.parse(responseText);
    } catch {
      data = {
        message: responseText
      };
    }
  }

  // Consistent API error handling.
  if (!response.ok) {
    const message =
      typeof data === 'string'
        ? data
        : data?.error
          || data?.message
          || `Request failed (${response.status})`;

    const error = new Error(message);

    error.status = response.status;
    error.data = data;

    throw error;
  }

  return data;
}

/**
 * Generates a unique visitor/session tracking identifier.
 */
function createTrackingId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return [
    Date.now().toString(36),
    Math.random().toString(36).slice(2),
    Math.random().toString(36).slice(2)
  ].join('-');
}

/**
 * Tracks visitor activity.
 *
 * Tracking runs only after privacy consent,
 * except for the privacy_consent event itself.
 *
 * Tracking errors never interfere with normal application actions.
 */
export function track(event, extra = {}) {
  try {
    const privacyChoice = localStorage.getItem(
      'ppm_privacy_choice'
    );

    if (
      privacyChoice !== 'accepted'
      && event !== 'privacy_consent'
    ) {
      return;
    }

    // Persistent visitor identifier.
    let visitorId = localStorage.getItem(
      'ppm_visitor'
    );

    if (!visitorId) {
      visitorId = createTrackingId();

      localStorage.setItem(
        'ppm_visitor',
        visitorId
      );
    }

    // Session-specific identifier.
    let sessionId = sessionStorage.getItem(
      'ppm_session'
    );

    if (!sessionId) {
      sessionId = createTrackingId();

      sessionStorage.setItem(
        'ppm_session',
        sessionId
      );
    }

    // Safely identify the referring website.
    let source = 'direct';

    if (document.referrer) {
      try {
        source = new URL(
          document.referrer
        ).hostname;
      } catch {
        source = 'direct';
      }
    }

    const additionalData =
      extra && typeof extra === 'object'
        ? extra
        : {};

    const payload = {
      ...additionalData,
      event,
      visitorId,
      sessionId,
      pagePath: globalThis.location?.pathname || '/',
      source
    };

    const serializedPayload = JSON.stringify(payload);

    if (
      typeof serializedPayload !== 'string'
      || !serializedPayload.length
    ) {
      return;
    }

    // The tracking POST always has a valid JSON body.
    fetch(`${API}/api/events`, {
      method: 'POST',

      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },

      body: serializedPayload,

      keepalive: true
    }).catch(() => {
      // Tracking failures must never affect navigation.
    });
  } catch {
    // Tracking must never interfere with catalog navigation
    // or product actions.
  }
}
