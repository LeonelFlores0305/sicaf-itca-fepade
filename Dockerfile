# Imagen de producción de SICAF (Northflank o cualquier plataforma con Docker).
# Solo dependencias de producción: sin better-sqlite3 (dev), así no se compila nada nativo.
FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY src ./src
COPY public ./public

USER node
EXPOSE 3000

# Comprueba la app y la BD. Northflank tiene su propio health check: configúralo con /api/health/bd.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health/bd').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Migraciones pendientes y luego el servidor. exec: node reemplaza al shell y recibe SIGTERM
# directamente (cierre ordenado en src/server.js).
CMD ["sh", "-c", "node src/db/migrate.js && exec node src/server.js"]
