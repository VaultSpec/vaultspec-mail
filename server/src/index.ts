import { buildApp } from './app.ts'
import { SmtpOutbound } from './outbound.ts'
import { HttpCloud } from './cloud.ts'
import { loadConfig } from './config.ts'
import { connect, migrate } from './db.ts'
import { Storage } from './storage.ts'

const config = loadConfig()
const db = connect(config.DATABASE_URL)
await migrate(db)
const storage = new Storage(config)
await storage.ensureBucket()
const app = buildApp({ config, db, storage, cloud: new HttpCloud(config.CLOUD_API_URL), outbound: new SmtpOutbound(config) })
await app.listen({ host: '0.0.0.0', port: config.PORT })
