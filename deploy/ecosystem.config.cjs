module.exports = {
  apps: [
    {
      name: 'halliance-gateway',
      cwd: '..',
      script: 'npm',
      args: 'run start',
      env: {
        PORT: 8080,
        HALLIANCE_HUBSPOT_TARGET: 'http://127.0.0.1:3004',
        CIN7_HUBSPOT_TARGET: 'http://127.0.0.1:3003',
        SALES_HELPER_TARGET: 'http://127.0.0.1:3002',
        AIRCALL_CALL_ROUTING_TARGET: 'http://127.0.0.1:3005',
        SKU_GENERATOR_TARGET: 'http://127.0.0.1:3000',
        ZOHO_SALESIQ_TARGET: 'http://127.0.0.1:3006',
      },
    },
    {
      name: 'halliance-hs-integrations',
      cwd: '../apps/halliance-hs-integrations',
      script: 'npm',
      args: 'run start',
      env: {
        PORT: 3004,
      },
    },
    {
      name: 'cin7-hubspot',
      cwd: '../apps/cin7-hubspot',
      script: 'npm',
      args: 'run start',
      env: {
        PORT: 3003,
      },
    },
    {
      name: 'hs-openai-sales-helper',
      cwd: '../apps/hs-openai-sales-helper',
      script: 'npm',
      args: 'run start',
      env: {
        PORT: 3002,
      },
    },
    {
      name: 'aircall-call-routing',
      cwd: '../apps/aircall-call-routing',
      script: 'npm',
      args: 'run start',
      env: {
        PORT: 3005,
      },
    },
    {
      name: 'sku-generator',
      cwd: '../apps/sku-generator',
      script: 'npm',
      args: 'run start',
      env: {
        SKU_GENERATOR_PORT: 3000,
        SKU_GENERATOR_BASE_PATH: '/sku-generator',
        SKU_GENERATOR_DATABASE_URL: 'postgresql://postgres@127.0.0.1:5432/sku_generator',
        SKU_GENERATOR_MODEL_IMAGE_DIR: '/var/lib/sku-generator/model_db/images',
      },
    },
  ],
};
