import fs from 'fs'
import { connection as nextConnection } from 'next/server'
import snowflake from 'snowflake-sdk'

// Suppress verbose SDK logging
snowflake.configure({ logLevel: 'WARN' })

/**
 * Read the OAuth token from the file system.
 * This token is automatically rotated by Snowflake so it's always valid.
 * ONLY works on the server — fs is not available in the browser.
 */
function readToken(tokenPath: string): string {
  return fs.readFileSync(tokenPath, 'utf-8').trim()
}

/**
 * Create the base connection config that applies to all environments.
 */
function createBaseConfig(): snowflake.ConnectionOptions {
  return {
    application: 'Vercel_v0',
    authenticator: 'OAUTH',
  }
}

/**
 * Parse the account identifier from SNOWFLAKE_ACCOUNT / SNOWFLAKE_ACCOUNT_URL.
 * The SDK needs an account string (e.g., "ORG-ACCOUNT"), not the full URL.
 */
function getAccount(): string {
  if (process.env.SNOWFLAKE_ACCOUNT) return process.env.SNOWFLAKE_ACCOUNT.trim()
  const url = process.env.SNOWFLAKE_ACCOUNT_URL || ''
  const match = url.match(
    /https:\/\/([^.]+(?:\.[^.]+)*?)\.snowflakecomputing\.com/,
  )
  if (match) return match[1]
  return url.replace('https://', '').replace('.snowflakecomputing.com', '')
}

/**
 * Normalize a PEM that may arrive with literal "\n" sequences, which happens
 * when a private key is pasted into an env var through some UIs/CLIs.
 */
function normalizePem(pem: string): string {
  const trimmed = pem.trim()
  if (trimmed.includes('\\n') && !trimmed.includes('\n')) {
    return trimmed.replace(/\\n/g, '\n')
  }
  return trimmed
}

/**
 * Build connection config for development environment in v0.
 */
function devConfig(): snowflake.ConnectionOptions {
  /**
   * Parse the account identifier from the SNOWFLAKE_ACCOUNT_URL env var.
   * The SDK needs an account string (e.g., "org-account"), not the full URL.
   */
  const getAccount = () => {
    const url = process.env.SNOWFLAKE_ACCOUNT_URL || ''
    // URL format: https://<org>-<account>.snowflakecomputing.com
    const match = url.match(
      /https:\/\/([^.]+(?:\.[^.]+)*?)\.snowflakecomputing\.com/,
    )
    if (match) return match[1]
    return url.replace('https://', '').replace('.snowflakecomputing.com', '')
  }

  return {
    ...createBaseConfig(),
    token: readToken('.snowflake/session/token'),
    account: getAccount(),
    warehouse: process.env.SNOWFLAKE_WAREHOUSE || 'REPORTING',
  }
}

/**
 * Build connection config for production (Vercel) using key-pair (JWT) auth.
 *
 * Vercel has no rotating OAuth token file, so we authenticate with an RSA
 * private key stored as an environment variable. Required env vars:
 *   SNOWFLAKE_ACCOUNT (or SNOWFLAKE_ACCOUNT_URL)
 *   SNOWFLAKE_USERNAME
 *   SNOWFLAKE_PRIVATE_KEY            full PKCS#8 PEM
 *   SNOWFLAKE_PRIVATE_KEY_PASSPHRASE optional (only if the key is encrypted)
 *   SNOWFLAKE_WAREHOUSE              optional (defaults to REPORTING)
 *   SNOWFLAKE_ROLE / SNOWFLAKE_DATABASE / SNOWFLAKE_SCHEMA  optional
 */
function prodConfig(): snowflake.ConnectionOptions {
  const privateKey = process.env.SNOWFLAKE_PRIVATE_KEY
  if (!privateKey) {
    throw new Error(
      'Missing SNOWFLAKE_PRIVATE_KEY. Key-pair (JWT) auth is required to ' +
        'connect to Snowflake from Vercel.',
    )
  }

  const base: snowflake.ConnectionOptions = {
    application: 'Vercel_v0',
    authenticator: 'SNOWFLAKE_JWT',
    account: getAccount(),
    username: (process.env.SNOWFLAKE_USERNAME || '').trim(),
    privateKey: normalizePem(privateKey),
    warehouse: process.env.SNOWFLAKE_WAREHOUSE || 'REPORTING',
  }
  if (process.env.SNOWFLAKE_PRIVATE_KEY_PASSPHRASE)
    base.privateKeyPass = process.env.SNOWFLAKE_PRIVATE_KEY_PASSPHRASE
  if (process.env.SNOWFLAKE_ROLE) base.role = process.env.SNOWFLAKE_ROLE
  if (process.env.SNOWFLAKE_DATABASE)
    base.database = process.env.SNOWFLAKE_DATABASE
  if (process.env.SNOWFLAKE_SCHEMA) base.schema = process.env.SNOWFLAKE_SCHEMA
  return base
}

/**
 * Build connection config when running natively inside Snowflake (Snowpark
 * Container Services). Snowflake injects a rotating OAuth token at the absolute
 * path /snowflake/session/token plus SNOWFLAKE_ACCOUNT / SNOWFLAKE_HOST env vars.
 */
function snowflakeContainerConfig(): snowflake.ConnectionOptions {
  const base: snowflake.ConnectionOptions = {
    ...createBaseConfig(),
    token: readToken('/snowflake/session/token'),
    warehouse: process.env.SNOWFLAKE_WAREHOUSE || 'REPORTING',
  }
  if (process.env.SNOWFLAKE_ACCOUNT) base.account = process.env.SNOWFLAKE_ACCOUNT
  if (process.env.SNOWFLAKE_ACCOUNT_URL)
    base.accessUrl = process.env.SNOWFLAKE_ACCOUNT_URL
  if (!base.accessUrl && process.env.SNOWFLAKE_HOST)
    base.accessUrl = `https://${process.env.SNOWFLAKE_HOST}`
  if (process.env.SNOWFLAKE_DATABASE)
    base.database = process.env.SNOWFLAKE_DATABASE
  if (process.env.SNOWFLAKE_SCHEMA) base.schema = process.env.SNOWFLAKE_SCHEMA
  return base
}

/**
 * Choose the auth strategy:
 *   - If a private key is configured (Vercel), use key-pair JWT.
 *   - If the Snowflake-native OAuth token file exists, use it (Snowpark
 *     Container Services deployment).
 *   - Otherwise fall back to the dev OAuth token file (the v0 VM).
 */
function createConfigForEnv(): snowflake.ConnectionOptions {
  if (process.env.SNOWFLAKE_PRIVATE_KEY) return prodConfig()
  if (fs.existsSync('/snowflake/session/token')) return snowflakeContainerConfig()
  return devConfig()
}

/**
 * Create a Snowflake connection using the SDK with OAuth authentication.
 */
function createConnection(): snowflake.Connection {
  return snowflake.createConnection(createConfigForEnv())
}

/** Promisified connect */
function connectAsync(
  conn: snowflake.Connection,
): Promise<snowflake.Connection> {
  return new Promise((resolve, reject) => {
    conn.connect((err, c) => {
      if (err) reject(new Error(`Snowflake connection error: ${err.message}`))
      else resolve(c)
    })
  })
}

/** Promisified execute — returns rows as keyed objects and column metadata */
function executeAsync(
  conn: snowflake.Connection,
  sqlText: string,
): Promise<{ rows: any[]; columns: snowflake.Column[] }> {
  return new Promise((resolve, reject) => {
    conn.execute({
      sqlText,
      complete: (err, stmt, rows) => {
        if (err) reject(new Error(`Snowflake query error: ${err.message}`))
        else resolve({ rows: rows || [], columns: stmt.getColumns() || [] })
      },
    })
  })
}

/** Promisified destroy — cleanly tears down the connection */
function destroyAsync(conn: snowflake.Connection): Promise<void> {
  return new Promise((resolve, reject) => {
    conn.destroy((err) => {
      if (err) reject(err)
      else resolve()
    })
  })
}

/**
 * Execute a SQL query against Snowflake using the snowflake-sdk connector.
 *
 * Handles the full connection lifecycle: connect -> execute -> destroy.
 * Must be called from server-side code only (RSC, Server Actions, Route Handlers).
 *
 * The SDK returns rows as JavaScript objects with column names as keys,
 * so there's no need to map columns to values manually.
 *
 * @example
 * // Simple query
 * const data = await querySnowflake('SELECT * FROM MY_DB.MY_SCHEMA.MY_TABLE LIMIT 100')
 *
 * @example
 * // Typed query
 * interface Org { NAME: string; REVENUE: number }
 * const orgs = await querySnowflake<Org>('SELECT NAME, REVENUE FROM MY_DB.PUBLIC.ORGS')
 */
export async function querySnowflake<T = Record<string, unknown>>(
  sqlText: string,
): Promise<T[]> {
  // Prevent Next.js from pre-rendering this function.
  // The snowflake token is not available at build time.
  await nextConnection()

  const conn = createConnection()

  try {
    await connectAsync(conn)
    const { rows } = await executeAsync(conn, sqlText)
    return rows as T[]
  } finally {
    try {
      await destroyAsync(conn)
    } catch {
      // Silently handle destroy errors — connection may already be closed
    }
  }
}
