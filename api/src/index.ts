import { env } from './config/env.js'
import { app } from './app.js'
import { createServer } from 'http'
import { initSocket } from './shared/infra/socket.js'
import { registerCallNamespace } from './modules/thinkzap/infra/calls/call-socket.js'
import { authenticateCallAgent } from './modules/thinkzap/main/calls/call-routes.js'
import { apiLogger } from './shared/infra/logger.js'
import { assertInstallConfig } from './config/assert-install-config.js'
import { installBitrixLimits } from './shared/infra/bitrix-limits/install-bitrix-limits.js'

// Antes de aceitar tráfego: config de instalação faltando tem que quebrar o
// deploy, não a instalação do primeiro cliente que tentar.
assertInstallConfig()

// Balde de request por portal e pausa por metodo: sem isto, estouro de limite do
// Bitrix sobe cru e a retentativa cai em cima do limite.
installBitrixLimits()

const httpServer = createServer(app)

const io = initSocket(httpServer)
apiLogger.info('[socket] initialized')
registerCallNamespace(io, authenticateCallAgent)
io.on('connection', socket => {
  apiLogger.info({ socketId: socket.id }, '[socket] connected')
  socket.on('join', (instanceId: string) => {
    apiLogger.info({ socketId: socket.id, instanceId }, '[socket] join')
    void socket.join(instanceId)
    apiLogger.info({ socketId: socket.id, instanceId }, '[socket] joined room')
  })

  socket.on('leave', (instanceId: string) => {
    apiLogger.info({ socketId: socket.id, instanceId }, '[socket] leave')
    void socket.leave(instanceId)
  })
})

httpServer.listen(env.port, () => {
  apiLogger.info(
    {
      port: env.port,
      spaProviderEffectsEnabled: env.payments.spa.providerEffectsEnabled,
    },
    'API running',
  )
})
