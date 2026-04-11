import { Client, Connection, type ConnectionOptions } from '@temporalio/client';
import { NativeConnection } from '@temporalio/worker';

import { getRuntimeConfig } from './config.js';

export function getConnectionOptions(
  source: NodeJS.ProcessEnv = process.env
): ConnectionOptions & { apiKey?: string } {
  const config = getRuntimeConfig(source);
  const options: ConnectionOptions & { apiKey?: string } = {
    address: config.temporal.address,
  };

  if (config.temporal.apiKey) {
    options.apiKey = config.temporal.apiKey;
    options.tls = true;
  } else if (config.temporal.tls) {
    options.tls = true;
  }

  return options;
}

export async function createTemporalClient(
  source: NodeJS.ProcessEnv = process.env
): Promise<Client> {
  const config = getRuntimeConfig(source);
  const connection = await Connection.connect(getConnectionOptions(source));

  return new Client({
    connection,
    namespace: config.temporal.namespace,
  });
}

export async function createWorkerConnection(
  source: NodeJS.ProcessEnv = process.env
): Promise<NativeConnection> {
  return NativeConnection.connect(getConnectionOptions(source));
}
