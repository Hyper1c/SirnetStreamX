// Netlify Function: Stream proxy with playlist rewriting and CORS (JS version)
const allowOrigin = "*";

function isHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function toAbsolute(base, maybeRelative) {
  try {
    const url = new URL(maybeRelative, base);
    return url.toString();
  } catch {
    return maybeRelative;
  }
}

const handler = async (event) => {
  const urlParam = event.queryStringParameters?.url || "";
  if (!urlParam || !isHttpUrl(urlParam)) {
    return {
      statusCode: 400,
      headers: {
        "Access-Control-Allow-Origin": allowOrigin,
      },
      body: "Missing or invalid 'url' parameter",
    };
  }

  const targetUrl = urlParam;
  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        // Some CDNs require a UA or referer; set a generic UA
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
        Referer: new URL(targetUrl).origin,
      },
    });

    const contentType = upstream.headers.get("content-type") || "application/octet-stream";

    // If it's a playlist, rewrite to proxy segment and variant URLs through this function
    if (contentType.includes("application/vnd.apple.mpegurl") || targetUrl.endsWith(".m3u8")) {
      const text = await upstream.text();
      const baseUrl = targetUrl;

      const rewritten = text
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("#")) return line; // comments and tags
          const absolute = toAbsolute(baseUrl, trimmed);
          const proxied = `/.netlify/functions/stream-proxy?url=${encodeURIComponent(absolute)}`;
          return proxied;
        })
        .join("\n");

      return {
        statusCode: 200,
        headers: {
          "Content-Type": "application/vnd.apple.mpegurl",
          "Access-Control-Allow-Origin": allowOrigin,
          "Cache-Control": "no-store",
        },
        body: rewritten,
      };
    }

    // Otherwise, stream bytes (segments, keys, etc.)
    const arrayBuffer = await upstream.arrayBuffer();
    const body = Buffer.from(arrayBuffer);
    return {
      statusCode: 200,
      headers: {
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": allowOrigin,
        "Cache-Control": "no-store",
      },
      body: body.toString("base64"),
      isBase64Encoded: true,
    };
  } catch (e: any) {
    return {
      statusCode: 502,
      headers: {
        "Access-Control-Allow-Origin": allowOrigin,
      },
      body: `Upstream error: ${e?.message || "unknown"}`,
    };
  }
};

export { handler };


