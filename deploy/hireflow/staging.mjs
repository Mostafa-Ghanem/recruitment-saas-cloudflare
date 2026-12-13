/* oxlint-disable effect/noNodeBuiltinImport, effect/noGlobals, effect/noAsyncFunction, effect/noThrowStatement, effect/noNewError, no-console -- Standalone Node deployment CLI, outside the application runtime. */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import stage from './stage.json' with { type: 'json' }

const root = resolve(import.meta.dirname, '../..')
const web = join(root, 'apps/web')
const out = join(root, '.context/hireflow')
const bundle = join(out, 'worker.js')
const client = join(web, 'dist/client')
function sha(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function run(file, args, cwd = root) {
  const env = {
    ...process.env,
    VITE_HIREFLOW_PRIVATE: 'true',
    WRANGLER_SEND_METRICS: 'false'
  }
  delete env.B2B_STARTER_USE_WORKERS_SHIM
  delete env.CLOUDFLARE_API_TOKEN
  delete env.CLOUDFLARE_ACCOUNT_ID
  const result = spawnSync(process.execPath, [join(root, file), ...args], {
    env,
    cwd,
    stdio: 'inherit'
  })
  assert.equal(result.status, 0, `Failed to run ${file}`)
}

function build() {
  mkdirSync(out, { recursive: true })
  run('packages/i18n/scripts/compile.mjs', [])
  run('node_modules/vite-plus/bin/vp', ['build'], web)
  run('apps/web/scripts/assert-client-boundary.mjs', [], web)
  const config = join(out, 'wrangler.json')
  writeFileSync(
    config,
    JSON.stringify({
      name: 'hireflow-local-check',
      main: '../../deploy/hireflow/worker.mjs',
      compatibility_date: stage.compatibility_date,
      compatibility_flags: stage.compatibility_flags
    })
  )
  run('node_modules/wrangler/bin/wrangler.js', [
    'deploy',
    '--dry-run',
    '--minify',
    '--config',
    config,
    '--outfile',
    bundle
  ])
}

// Only client artifacts are public. Never upload the source tree, maps, or server output as assets.
function artifacts() {
  const bytes = readFileSync(bundle)
  const assets = new Map()
  for (const entry of readdirSync(client, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) {
      continue
    }
    assert(entry.isFile(), 'Unexpected non-file in client output')
    const file = join(entry.parentPath, entry.name)
    const key = file.slice(client.length).replaceAll('\\', '/')
    assert(
      /^\/(?:(?:assets|agent-docs|flags|images)\/[\w./-]+\.(?:css|js|json|svg|webp|png|md|woff2)|(?:robots|llms|llms-full)\.txt)$/.test(
        key
      ),
      `Unexpected client artifact ${key}`
    )
    assets.set(key, readFileSync(file))
  }
  const refs = bytes
    .toString()
    .matchAll(/(?<!\.)\/assets\/[\w.-]+\.(?:css|js|woff2|png|webp|svg)\b/g)
  for (const [key] of refs) {
    assert(assets.has(key), `Missing client artifact ${key}`)
  }
  assert(assets.size > 0 && bytes.length > 0)
  const hashes = [...assets]
    .map(([key, value]) => [key, sha(value)])
    .toSorted(([a], [b]) => a.localeCompare(b, 'en'))
  return {
    bytes,
    assets,
    summary: {
      worker: sha(bytes),
      manifest: sha(JSON.stringify(hashes)),
      count: assets.size,
      config: sha(JSON.stringify(stage))
    }
  }
}

async function publish({ bytes, assets }) {
  const token = process.env.CLOUDFLARE_API_TOKEN
  const account = process.env.CLOUDFLARE_ACCOUNT_ID
  assert(
    token && /^[a-f0-9]{32}$/.test(account ?? ''),
    'Missing Cloudflare environment configuration'
  )
  assert.equal(stage.name, 'hireflow-ats-stage')
  assert.equal(stage.origin, 'https://hireflow-ats-stage.mosstafaghanem.workers.dev')
  assert.equal(stage.plain.RECRUITMENT_PUBLIC_APPLY_ENABLED, 'false')
  assert.equal(stage.plain.ENVIRONMENT, 'staging')
  async function api(path, body) {
    const headers = { Authorization: `Bearer ${token}` }
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json'
    }
    const options = { headers, redirect: 'error' }
    if (body) {
      Object.assign(options, { method: 'PUT', body })
    }
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${account}${path}`,
      options
    )
    if (!res.ok) {
      throw new Error(`Cloudflare request failed (HTTP ${res.status})`)
    }
    const response = await res.json()
    assert(response.success, 'Cloudflare rejected request')
    return response.result
  }
  const worker = `/workers/scripts/${stage.name}`
  const domain = await api('/workers/subdomain')
  assert.equal(`https://${stage.name}.${domain.subdomain}.workers.dev`, stage.origin)
  const current = await api(`${worker}/settings`)
  assert.equal(current.compatibility_date, stage.compatibility_date)
  assert.deepEqual(
    current.compatibility_flags.toSorted(),
    stage.compatibility_flags.toSorted()
  )
  const bindings = current.bindings
  function get(name, type) {
    const binding = bindings.find((b) => b.name === name && b.type === type)
    assert(binding, `Missing or incorrect binding ${name}`)
    return binding
  }
  for (const name of stage.requiredSecrets) {
    get(name, 'secret_text')
  }
  const db = get('DB', 'd1')
  const kv = get('STATIC', 'kv_namespace')
  const bucket = get('RECRUITMENT_CV_BUCKET', 'r2_bucket')
  assert.equal(bucket.bucket_name, stage.cvBucket)
  const database = await api(`/d1/database/${db.id}`)
  assert.equal(database.name, stage.database)
  const prefix = `/storage/kv/namespaces/${kv.namespace_id}`
  const namespace = await api(prefix)
  assert.equal(namespace.title, stage.staticNamespace)
  for (const [name, value] of Object.entries(stage.plain)) {
    assert(get(name, 'plain_text').text === value, `Config drift for ${name}`)
  }
  for (const limit of stage.limits) {
    const actual = get(limit.name, 'ratelimit')
    assert.equal(String(actual.namespace_id), limit.namespace_id)
    assert.deepEqual(actual.simple, limit.simple)
  }
  assert.equal(
    bindings.length,
    3 +
      stage.requiredSecrets.length +
      Object.keys(stage.plain).length +
      stage.limits.length,
    'Review additional bindings before deploying'
  )
  const files = [...assets].map(([key, value]) => ({
    key,
    value: value.toString('base64'),
    base64: true
  }))
  assert(
    files.length <= 1000 && Buffer.byteLength(JSON.stringify(files)) < 95_000_000,
    'Split KV batch before deploying'
  )
  const saved = await api(`${prefix}/bulk`, JSON.stringify(files))
  assert.equal(saved.successful_key_count, files.length, 'Incomplete KV upload')
  const form = new FormData()
  form.append(
    'metadata',
    new Blob(
      [
        JSON.stringify({
          main_module: 'worker.js',
          compatibility_date: stage.compatibility_date,
          compatibility_flags: stage.compatibility_flags,
          keep_bindings: ['secret_text'],
          bindings: [
            { name: 'DB', type: 'd1', id: db.id },
            { name: 'STATIC', type: 'kv_namespace', namespace_id: kv.namespace_id },
            {
              name: 'RECRUITMENT_CV_BUCKET',
              type: 'r2_bucket',
              bucket_name: stage.cvBucket
            },
            ...stage.limits,
            ...Object.entries(stage.plain).map(([name, text]) => ({
              name,
              type: 'plain_text',
              text
            }))
          ]
        })
      ],
      { type: 'application/json' }
    )
  )
  form.append(
    'worker.js',
    new Blob([bytes], { type: 'application/javascript+module' }),
    'worker.js'
  )
  await api(worker, form)
  console.log(`Updated staging at ${stage.origin}`)
}

const action = process.argv[2]
assert(['build', 'verify', 'publish'].includes(action), 'Use build, verify or publish')
if (action === 'build') {
  build()
}
const result = artifacts()
const manifest = join(out, 'verified.json')
if (action === 'build') {
  writeFileSync(manifest, JSON.stringify(result.summary))
}
assert.deepEqual(
  result.summary,
  JSON.parse(readFileSync(manifest, 'utf8')),
  'Artifacts changed. Rebuild before publishing.'
)
console.log(result.summary)
if (action === 'publish') {
  await publish(result)
}
