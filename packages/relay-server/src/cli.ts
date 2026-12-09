#!/usr/bin/env node
import { createRelayServer } from './index.js';

const host = process.env.RELAY_HOST || '0.0.0.0';
const port = Number(process.env.RELAY_PORT || process.env.PORT || 8787);

void createRelayServer({ host, port }).then((handle) => {
  console.log(`[phasor-relay] Zero-knowledge E2EE relay listening on ${handle.wsUrl}`);
  const shutdown = () => {
    void handle.close().finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
});
