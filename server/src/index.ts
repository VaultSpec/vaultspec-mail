import { buildApp } from './app.ts'
import { SmtpOutbound } from './outbound.ts'
import { HttpCloud } from './cloud.ts'
import { loadConfig } from './config.ts'
import { connect, migrate } from './db.ts'
import { Storage } from './storage.ts'
import { UsageReporter } from './usage.ts'

const config = loadConfig()
const db = connect(config.DATABASE_URL)
await migrate(db)
const storage = new Storage(config)
await storage.ensureBucket()
let app: ReturnType<typeof buildApp>
const usage = new UsageReporter(db, config, 2000, (err) => app.log.warn({ err }, 'storage report to Drive failed'))
app = buildApp({ config, db, storage, cloud: new HttpCloud(config.CLOUD_API_URL), outbound: new SmtpOutbound(config), usage })
await app.listen({ host: '0.0.0.0', port: config.PORT })
