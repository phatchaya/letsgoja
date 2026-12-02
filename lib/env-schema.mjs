export const PRODUCTION_PROJECT_REF = "nsuftclahdomrlhfkmmg";
// The owner approved this exact existing Worker origin while the custom domain
// is pending. Neighboring Workers and other account subdomains are not approved.
export const PRODUCTION_APP_ORIGINS = Object.freeze([
  "https://letsgoja.com",
  "https://letsgoja.helloworld-go-official.workers.dev",
]);
const productionAppHosts = new Set(PRODUCTION_APP_ORIGINS.map(origin => new URL(origin).hostname));

export class EnvironmentError extends Error {
  constructor(message) {
    super(message);
    this.name = "EnvironmentError";
  }
}

function required(values, name) {
  const value = values[name]?.trim();
  if (!value || /^(pending|replace[_-]|your[_-]|<)/i.test(value)) {
    throw new EnvironmentError(`${name} is required for APP_ENV=${values.APP_ENV || "unset"}; no environment fallback is allowed.`);
  }
  return value;
}

function parseUrl(value, name, protocols) {
  let url;
  try { url = new URL(value); } catch { throw new EnvironmentError(`${name} must be a valid URL.`); }
  if (!protocols.includes(url.protocol)) throw new EnvironmentError(`${name} uses an unsupported protocol.`);
  return url;
}

function isLoopback(url) {
  return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname.toLowerCase());
}

function apiProjectRef(url) {
  return url.hostname.match(/^([a-z0-9]+)\.supabase\.co$/i)?.[1]?.toLowerCase();
}

function databaseProjectRef(url) {
  const direct = url.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i)?.[1];
  if (direct) return direct.toLowerCase();
  if (/\.pooler\.supabase\.com$/i.test(url.hostname)) {
    let username;
    try { username = decodeURIComponent(url.username); } catch { throw new EnvironmentError("DATABASE_URL has an invalid username encoding."); }
    return username.match(/^postgres\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  }
  return undefined;
}

/** The only authoritative environment guard. It never includes a credential in errors. */
export function validateEnvironment(values) {
  const appEnv = required(values, "APP_ENV");
  if (!["local", "preview", "production"].includes(appEnv)) throw new EnvironmentError("APP_ENV must be local, preview, or production.");
  const appUrl = parseUrl(required(values, "NEXT_PUBLIC_APP_URL"), "NEXT_PUBLIC_APP_URL", ["http:", "https:"]);
  const supabaseUrl = parseUrl(required(values, "NEXT_PUBLIC_SUPABASE_URL"), "NEXT_PUBLIC_SUPABASE_URL", ["http:", "https:"]);
  const databaseUrl = parseUrl(required(values, "DATABASE_URL"), "DATABASE_URL", ["postgres:", "postgresql:"]);
  const supabasePublishableKey = required(values, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const sessionSecret = required(values, "SESSION_SECRET");
  const apiRef = apiProjectRef(supabaseUrl);
  const dbRef = databaseProjectRef(databaseUrl);
  const declaredRef = values.SUPABASE_PROJECT_REF?.trim().toLowerCase();
  let dbUsername;
  try { dbUsername = decodeURIComponent(databaseUrl.username).toLowerCase(); }
  catch { throw new EnvironmentError("DATABASE_URL has an invalid username encoding."); }
  const productionDatabase = databaseUrl.hostname.toLowerCase().includes(PRODUCTION_PROJECT_REF) || dbUsername.includes(PRODUCTION_PROJECT_REF);
  const productionApi = supabaseUrl.hostname.toLowerCase().includes(PRODUCTION_PROJECT_REF);
  if (appEnv !== "production" && (productionApi || productionDatabase || declaredRef === PRODUCTION_PROJECT_REF)) {
    const variables = [productionApi && "NEXT_PUBLIC_SUPABASE_URL", productionDatabase && "DATABASE_URL", declaredRef === PRODUCTION_PROJECT_REF && "SUPABASE_PROJECT_REF"].filter(Boolean).join(", ");
    throw new EnvironmentError(`Fix ${variables}: APP_ENV=${appEnv} cannot target the production Supabase project.`);
  }
  for (const [name, url] of [["NEXT_PUBLIC_APP_URL", appUrl], ["NEXT_PUBLIC_SUPABASE_URL", supabaseUrl]]) {
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      throw new EnvironmentError(`${name} must be an origin without credentials, a path, query, or fragment.`);
    }
  }
  for (const name of databaseUrl.searchParams.keys()) {
    if (!["sslmode", "channel_binding", "pgbouncer", "connection_limit", "connect_timeout", "application_name"].includes(name)) {
      throw new EnvironmentError("DATABASE_URL contains an unsupported connection override.");
    }
  }
  if (appEnv === "local") {
    if (![appUrl, supabaseUrl, databaseUrl].every(isLoopback)) throw new EnvironmentError("Fix NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_SUPABASE_URL, and DATABASE_URL: local requires loopback URLs.");
    if (appUrl.protocol !== "http:" || supabaseUrl.protocol !== "http:") throw new EnvironmentError("Fix NEXT_PUBLIC_APP_URL and NEXT_PUBLIC_SUPABASE_URL: local requires HTTP loopback URLs.");
    if (supabaseUrl.port !== "55421" || databaseUrl.port !== "55422") throw new EnvironmentError("Fix NEXT_PUBLIC_SUPABASE_URL port to 55421 and DATABASE_URL port to 55422 for this local project.");
    if (declaredRef && declaredRef !== "letsgoja") throw new EnvironmentError("Local SUPABASE_PROJECT_REF must be letsgoja or unset.");
  } else {
    if (appUrl.protocol !== "https:" || supabaseUrl.protocol !== "https:" || isLoopback(appUrl)) throw new EnvironmentError("Fix NEXT_PUBLIC_APP_URL and NEXT_PUBLIC_SUPABASE_URL: preview and production require their own HTTPS URLs.");
    if (appEnv === "production" && (apiRef !== PRODUCTION_PROJECT_REF || dbRef !== PRODUCTION_PROJECT_REF)) throw new EnvironmentError("Fix NEXT_PUBLIC_SUPABASE_URL and DATABASE_URL: production must use the designated production Supabase project.");
    if (!apiRef || !dbRef || apiRef !== dbRef || (declaredRef && declaredRef !== apiRef)) {
      throw new EnvironmentError("Supabase API, DATABASE_URL, and SUPABASE_PROJECT_REF must identify the same project.");
    }
    if (appEnv === "production" && !PRODUCTION_APP_ORIGINS.includes(appUrl.origin)) throw new EnvironmentError(`Production NEXT_PUBLIC_APP_URL must be one of the approved origins: ${PRODUCTION_APP_ORIGINS.join(", ")}.`);
    if (appEnv === "preview" && productionAppHosts.has(appUrl.hostname.toLowerCase())) throw new EnvironmentError("Fix NEXT_PUBLIC_APP_URL: preview cannot use a production app host.");
  }
  if (supabasePublishableKey.startsWith("sb_secret_")) throw new EnvironmentError("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be a publishable key, never a server secret.");
  if (supabasePublishableKey.split(".").length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(supabasePublishableKey.split(".")[1], "base64url").toString("utf8"));
      if (payload.role === "service_role") throw new EnvironmentError("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be publishable, never a service role key.");
      if (typeof payload.ref === "string" && ((appEnv !== "production" && payload.ref === PRODUCTION_PROJECT_REF) || (apiRef && payload.ref !== apiRef))) throw new EnvironmentError("Fix NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: its project ref does not match this environment's Supabase API.");
    } catch (error) { if (error instanceof EnvironmentError) throw error; }
  }
  if (sessionSecret.length < 32) throw new EnvironmentError("SESSION_SECRET must contain at least 32 characters.");
  const lineMode = values.LINE_MODE || (appEnv === "local" ? "mock" : "disabled");
  if (!["mock", "real", "disabled"].includes(lineMode)) throw new EnvironmentError("LINE_MODE must be mock, real, or disabled.");
  if (lineMode === "mock" && appEnv !== "local") throw new EnvironmentError("LINE_MODE=mock is restricted to APP_ENV=local (including local tests).");
  if (lineMode === "real" && (!values.LINE_LOGIN_CHANNEL_ID || !values.LINE_LIFF_ID || !values.LINE_PROVIDER_ID)) throw new EnvironmentError("Real LINE mode requires LINE_PROVIDER_ID, LINE_LOGIN_CHANNEL_ID and LINE_LIFF_ID from this environment.");
  const paymentsMode = values.PAYMENTS_MODE || "simulated";
  if (paymentsMode !== "simulated") throw new EnvironmentError("PAYMENTS_MODE must remain simulated for this release.");
  return Object.freeze({ appEnv, appUrl: appUrl.origin, supabaseUrl: supabaseUrl.origin, supabasePublishableKey, databaseUrl: databaseUrl.toString(), sessionSecret, lineMode, paymentsMode });
}
