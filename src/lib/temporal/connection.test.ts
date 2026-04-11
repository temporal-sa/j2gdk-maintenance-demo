import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const clientConstructorMock = vi.fn();

  class MockTemporalClient {
    public readonly options: unknown;

    constructor(options: unknown) {
      this.options = options;
      clientConstructorMock(options);
    }
  }

  return {
    connectionConnectMock: vi.fn(),
    nativeConnectionConnectMock: vi.fn(),
    clientConstructorMock,
    MockTemporalClient,
  };
});

vi.mock('@temporalio/client', () => ({
  Client: mocks.MockTemporalClient,
  Connection: {
    connect: mocks.connectionConnectMock,
  },
}));

vi.mock('@temporalio/worker', () => ({
  NativeConnection: {
    connect: mocks.nativeConnectionConnectMock,
  },
}));

import {
  createTemporalClient,
  createWorkerConnection,
  getConnectionOptions,
} from './connection.js';

describe('getConnectionOptions', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns a local connection by default', () => {
    expect(getConnectionOptions({})).toEqual({
      address: 'localhost:7233',
    });
  });

  it('enables TLS automatically when an API key is present', () => {
    expect(
      getConnectionOptions({
        TEMPORAL_ADDRESS: 'cloud.example:7233',
        TEMPORAL_API_KEY: 'api-key',
      })
    ).toEqual({
      address: 'cloud.example:7233',
      apiKey: 'api-key',
      tls: true,
    });
  });

  it('supports explicit TLS without an API key', () => {
    expect(
      getConnectionOptions({
        TEMPORAL_ADDRESS: 'cloud.example:7233',
        TEMPORAL_TLS: 'true',
      })
    ).toEqual({
      address: 'cloud.example:7233',
      tls: true,
    });
  });

  it('creates a Temporal client with the resolved namespace and connection', async () => {
    mocks.connectionConnectMock.mockResolvedValue('client-connection');

    const client = await createTemporalClient({
      TEMPORAL_ADDRESS: 'cloud.example:7233',
      TEMPORAL_NAMESPACE: 'payments',
      TEMPORAL_TLS: 'true',
    });

    expect(mocks.connectionConnectMock).toHaveBeenCalledWith({
      address: 'cloud.example:7233',
      tls: true,
    });
    expect(mocks.clientConstructorMock).toHaveBeenCalledWith({
      connection: 'client-connection',
      namespace: 'payments',
    });
    expect(client).toBeInstanceOf(mocks.MockTemporalClient);
  });

  it('creates a worker connection with the same resolved connection options', async () => {
    mocks.nativeConnectionConnectMock.mockResolvedValue('worker-connection');

    await expect(
      createWorkerConnection({
        TEMPORAL_ADDRESS: 'cloud.example:7233',
        TEMPORAL_API_KEY: 'api-key',
      })
    ).resolves.toBe('worker-connection');

    expect(mocks.nativeConnectionConnectMock).toHaveBeenCalledWith({
      address: 'cloud.example:7233',
      apiKey: 'api-key',
      tls: true,
    });
  });
});
