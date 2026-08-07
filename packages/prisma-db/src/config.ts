export type DatabaseConfig = {
  datasourceUrl: string;
};

export function createDatabaseConfig(): DatabaseConfig | null {
  const datasourceUrl = process.env.DATABASE_URL?.trim() || '';

  if (!datasourceUrl) {
    return null;
  }

  return {
    datasourceUrl,
  };
}

export function isDatabaseConfigured(config: DatabaseConfig | null): config is DatabaseConfig {
  return config !== null;
}
