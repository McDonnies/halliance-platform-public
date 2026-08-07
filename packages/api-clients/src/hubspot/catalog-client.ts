import { Client } from '@hubspot/api-client';

export class HubspotCatalogClient {
  private readonly client: Client;

  constructor(accessToken = process.env.HUBSPOT_ACCESS_TOKEN ?? process.env.HUBSPOT_API_KEY ?? '') {
    this.client = new Client({
      accessToken,
      numberOfApiCallRetries: 3,
    });
  }

  get filesApi() {
    return this.client.files.filesApi;
  }

  get productsBasicApi() {
    return this.client.crm.products.basicApi;
  }

  get productsSearchApi() {
    return this.client.crm.products.searchApi;
  }

  async createProduct(properties: Record<string, any>): Promise<any> {
    try {
      return await this.productsBasicApi.create({ properties });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown HubSpot error';
      throw new Error(`HubSpot createProduct failed: ${message}`);
    }
  }

  async getProductById(id: string, properties: string[] = []): Promise<any> {
    try {
      return await this.productsBasicApi.getById(id, properties);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown HubSpot error';
      throw new Error(`HubSpot getProductById failed: ${message}`);
    }
  }

  async updateProduct(id: string, properties: Record<string, any>): Promise<any> {
    try {
      return await this.productsBasicApi.update(id, { properties });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown HubSpot error';
      throw new Error(`HubSpot updateProduct failed: ${message}`);
    }
  }

  async searchProducts(searchRequest: Record<string, any>): Promise<any> {
    try {
      return await this.productsSearchApi.doSearch(searchRequest);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown HubSpot error';
      throw new Error(`HubSpot searchProducts failed: ${message}`);
    }
  }

  async uploadImage(fileName: string, fileBuffer: Buffer, folderId: string): Promise<string> {
    try {
      const file = {
        data: fileBuffer,
        name: fileName,
      };

      const response = await this.client.files.filesApi.upload(
        file,
        folderId,
        undefined,
        fileName,
        undefined,
        JSON.stringify({ access: 'PUBLIC_INDEXABLE' }),
      );

      return response.defaultHostingUrl;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown HubSpot error';
      throw new Error(`HubSpot uploadImage failed: ${message}`);
    }
  }
}
