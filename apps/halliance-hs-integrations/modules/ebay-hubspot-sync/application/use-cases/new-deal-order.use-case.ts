import { type EbayExtendedContact, type EbayOrder, HubSpotClient } from '@halliance/api-clients';
import { hubspotLogger, integrationLogger } from '@config/logger';
import { EbayAccountConfig, EbayAccountRegistry } from '@shared/infrastructure/ebay/ebay-account-registry';
import type { EbayWebhookContext, EbayWebhookPayload } from './ebay-webhook.types';

type HubSpotContactIdentity = {
  id: string;
  ebayUserId: string;
};

export class NewDealOrderUseCase {
  constructor(
    private readonly ebayAccountRegistry: EbayAccountRegistry,
    private readonly hubspotClient: HubSpotClient,
  ) {}

  async execute(payload: EbayWebhookPayload, context: EbayWebhookContext = {}): Promise<void> {
    const webhookOrder = payload.notification?.data?.order;
    const orderId = webhookOrder?.orderId?.trim();

    if (!orderId) {
      throw new Error('eBay ORDER_CONFIRMATION webhook does not contain orderId');
    }

    integrationLogger.info(
      {
        topic: payload.metadata?.topic,
        schemaVersion: payload.metadata?.schemaVersion,
        notificationId: payload.notification?.notificationId,
        orderId,
        eventDate: payload.notification?.eventDate,
        publishDate: payload.notification?.publishDate,
      },
      'Starting eBay ORDER_CONFIRMATION processing',
    );

    const { account, order: ebayOrder } = await this.loadOrder(orderId, context.accountId);
    integrationLogger.info(
      {
        ebayAccountId: account.id,
        orderId: ebayOrder.orderId,
        orderLineItemsCount: ebayOrder.lineItems?.length ?? webhookOrder?.orderLineItems.length ?? 0,
        orderFulfillmentStatus: ebayOrder.orderFulfillmentStatus ?? null,
        orderPaymentStatus: ebayOrder.orderPaymentStatus ?? null,
        buyerUsername: ebayOrder.buyer?.username ?? null,
      },
      'Fetched eBay order details',
    );

    const contact = await this.getOrCreateContact(ebayOrder, account);
    const deal = await this.createDeal(ebayOrder, contact.id, account);
    integrationLogger.info(
      {
        topic: payload.metadata?.topic,
        schemaVersion: payload.metadata?.schemaVersion,
        notificationId: payload.notification?.notificationId,
        ebayAccountId: account.id,
        orderId: ebayOrder.orderId,
        orderLineItemsCount: ebayOrder.lineItems?.length ?? webhookOrder?.orderLineItems.length ?? 0,
        hubspotContactId: contact.id,
        hubspotDealId: deal.id,
      },
      'Completed eBay ORDER_CONFIRMATION processing',
    );
  }

  private async getOrCreateContact(order: EbayOrder, account: EbayAccountConfig): Promise<HubSpotContactIdentity> {
    const contactSource = this.getContactSource(order);
    const ebayUserId = this.normalizeValue(order.buyer?.username);

    if (!ebayUserId) {
      throw new Error(`eBay order ${order.orderId} does not contain buyer.username`);
    }

    integrationLogger.info(
      {
        orderId: order.orderId,
        ebayUserId,
        hasContactName: Boolean(this.normalizeValue(contactSource?.fullName)),
      },
      'Resolving HubSpot contact for eBay order',
    );

    hubspotLogger.info({ orderId: order.orderId, ebayUserId }, 'Searching HubSpot contact by ebay_user_id');
    const existingByEbayUserId = await this.hubspotClient.searchContactsByProperty('ebay_user_id', ebayUserId);
    if (!existingByEbayUserId.ok) {
      throw new Error(`Failed to search HubSpot contact by ebay_user_id ${ebayUserId}: ${existingByEbayUserId.error}`);
    }

    const matchedContact = existingByEbayUserId.data.results[0];
    if (matchedContact) {
      hubspotLogger.info(
        { orderId: order.orderId, contactId: matchedContact.id, ebayUserId },
        'Matched existing HubSpot contact by ebay_user_id',
      );
      return {
        id: matchedContact.id,
        ebayUserId,
      };
    }

    const properties = this.buildContactProperties(contactSource, ebayUserId, account);
    if (!Object.keys(properties).length) {
      throw new Error(`Unable to derive HubSpot contact properties for eBay order ${order.orderId}`);
    }

    hubspotLogger.info(
      {
        orderId: order.orderId,
        propertyKeys: Object.keys(properties),
        ebayUserId: properties.ebay_user_id ?? null,
      },
      'Creating HubSpot contact for eBay order',
    );
    const createContactResult = await this.hubspotClient.createContact({ properties });
    if (!createContactResult.ok) {
      throw new Error(`Failed to create HubSpot contact for eBay order ${order.orderId}: ${createContactResult.error}`);
    }

    hubspotLogger.info(
      {
        orderId: order.orderId,
        contactId: createContactResult.data.id,
        ebayUserId,
      },
      'Created HubSpot contact for eBay order',
    );

    return {
      id: createContactResult.data.id,
      ebayUserId,
    };
  }

  private async createDeal(order: EbayOrder, contactId: string, account: EbayAccountConfig): Promise<{ id: string }> {
    const properties = this.buildDealProperties(order, account);
    hubspotLogger.info(
      {
        orderId: order.orderId,
        contactId,
        dealName: properties.dealname ?? null,
        propertyKeys: Object.keys(properties),
      },
      'Creating HubSpot deal for eBay order',
    );
    const createDealResult = await this.hubspotClient.createDeal({
      properties,
    });
    if (!createDealResult.ok) {
      throw new Error(`Failed to create HubSpot deal for eBay order ${order.orderId}: ${createDealResult.error}`);
    }

    hubspotLogger.info(
      {
        orderId: order.orderId,
        dealId: createDealResult.data.id,
        contactId,
      },
      'Created HubSpot deal for eBay order',
    );

    const associateDealResult = await this.hubspotClient.associateObjectsDefault(
      'deals',
      createDealResult.data.id,
      'contacts',
      contactId,
    );
    if (!associateDealResult.ok) {
      throw new Error(
        `Failed to associate HubSpot deal ${createDealResult.data.id} with contact ${contactId}: ${associateDealResult.error}`,
      );
    }

    hubspotLogger.info(
      {
        orderId: order.orderId,
        dealId: createDealResult.data.id,
        contactId,
      },
      'Associated HubSpot deal with contact',
    );

    return {
      id: createDealResult.data.id,
    };
  }

  private async loadOrder(
    orderId: string,
    accountId: string | null | undefined,
  ): Promise<{ account: EbayAccountConfig; order: EbayOrder }> {
    const requestedAccount = this.ebayAccountRegistry.resolveById(accountId);
    if (!requestedAccount) {
      throw new Error(`No configured eBay account matched webhook account id ${accountId ?? '<missing>'}`);
    }

    const accountResult = await this.ebayAccountRegistry.createOrderClient(requestedAccount).getOrder(orderId);
    if (!accountResult.ok) {
      throw new Error(`Failed to fetch eBay order ${orderId} for account ${requestedAccount.id}: ${accountResult.error}`);
    }

    return {
      account: requestedAccount,
      order: accountResult.data,
    };
  }

  private getContactSource(order: EbayOrder): EbayExtendedContact | null {
    return order.buyer?.buyerRegistrationAddress ?? this.getShippingContact(order);
  }

  private getShippingContact(order: EbayOrder): EbayExtendedContact | null {
    return order.fulfillmentStartInstructions?.[0]?.shippingStep?.shipTo ?? null;
  }

  private buildContactProperties(
    contact: EbayExtendedContact | null,
    ebayUserId: string,
    account: EbayAccountConfig,
  ): Record<string, string> {
    const fullName = this.normalizeValue(contact?.fullName);
    const { firstName, lastName } = this.splitFullName(fullName);
    const address = contact?.contactAddress;

    return this.compactProperties({
      ebay_user_id: ebayUserId,
      source: this.ebayAccountRegistry.getSourceLabel(account),
      email: this.normalizeValue(contact?.email),
      firstname: firstName,
      lastname: lastName,
      phone: this.normalizeValue(contact?.primaryPhone?.phoneNumber),
      company: this.normalizeValue(contact?.companyName),
      address: this.normalizeValue(address?.addressLine1),
      city: this.normalizeValue(address?.city),
      state: this.normalizeValue(address?.stateOrProvince),
      zip: this.normalizeValue(address?.postalCode),
      country: this.normalizeValue(address?.countryCode),
    });
  }

  private buildDealProperties(order: EbayOrder, account: EbayAccountConfig): Record<string, string> {
    const contact = this.getContactSource(order);
    const shippingContact = this.getShippingContact(order);
    const address = shippingContact?.contactAddress ?? contact?.contactAddress;
    const lineItems = order.lineItems ?? [];
    const payments = order.paymentSummary?.payments ?? [];
    const amount =
      this.normalizeValue(order.pricingSummary?.total?.value) ??
      this.normalizeValue(order.paymentSummary?.totalDueSeller?.value);
    const dealName = this.buildDealName(order);
    const shippingAddress = this.buildShippingAddress(address);
    const paymentMethod = this.joinValues(payments.map((payment) => payment.paymentMethod));
    const payableInfo = this.buildPayableInfo(order);
    const contactInfo = this.buildContactInfo(order, contact);

    return this.compactProperties({
      dealname: dealName,
      amount,
      closedate: this.normalizeValue(order.creationDate) ?? new Date().toISOString(),
      externalid: this.normalizeValue(order.orderId),
      order_fulfillment: this.normalizeValue(order.orderFulfillmentStatus),
      order_payment: this.normalizeValue(order.orderPaymentStatus),
      customer_note: null,
      payment_method: paymentMethod,
      products: this.buildLineItemsSummary(lineItems),
      shipping_address: shippingAddress,
      source: this.ebayAccountRegistry.getSourceLabel(account),
      website: this.ebayAccountRegistry.getSourceLabel(account),
      billing_address: this.normalizeValue(address?.postalCode),
      izy_form_address: shippingAddress,
      izy_form_message: null,
      quiz_answers: null,
      subject: dealName,
      company_info: this.normalizeValue(contact?.companyName),
      payable_info: payableInfo,
      contact_info: contactInfo,
    });
  }

  private buildDealName(order: EbayOrder): string {
    const contact = this.getContactSource(order);
    const contactName = this.normalizeValue(contact?.fullName);
    if (contactName) {
      return `eBay | ${contactName}`;
    }

    return 'eBay';
  }
  private splitFullName(fullName: string | null): { firstName?: string; lastName?: string } {
    if (!fullName) {
      return {};
    }

    const parts = fullName.split(/\s+/).filter(Boolean);
    if (parts.length === 1) {
      return { firstName: parts[0] };
    }

    return {
      firstName: parts[0],
      lastName: parts.slice(1).join(' '),
    };
  }

  private compactProperties(properties: Record<string, string | null | undefined>): Record<string, string> {
    return Object.fromEntries(
      Object.entries(properties).filter((entry): entry is [string, string] => Boolean(entry[1])),
    );
  }

  private normalizeValue(value: string | null | undefined): string | null {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }

  private normalizeNumber(value: string | null | undefined): string | null {
    const normalized = this.normalizeValue(value);
    if (!normalized) {
      return null;
    }

    return Number.isFinite(Number(normalized)) ? normalized : null;
  }

  private joinValues(values: Array<string | null | undefined>): string | null {
    const normalizedValues = values
      .map((value) => this.normalizeValue(value))
      .filter((value): value is string => Boolean(value));

    return normalizedValues.length ? normalizedValues.join('\n') : null;
  }

  private buildLineItemsSummary(lineItems: NonNullable<EbayOrder['lineItems']>): string | null {
    const summaryLines = lineItems
      .map((lineItem, index) => {
        const sku = this.normalizeValue(lineItem.sku);
        const lineItemId = this.normalizeValue(lineItem.lineItemId);
        const listingId = this.normalizeValue(lineItem.listingId);
        const legacyItemId = this.normalizeValue(lineItem.legacyItemId);
        const totalValue = this.normalizeValue(lineItem.total?.value);
        const totalCurrency = this.normalizeValue(lineItem.total?.currency);
        const parts = [
          `#${index + 1}`,
          this.normalizeValue(lineItem.title),
          sku ? `SKU: ${sku}` : null,
          lineItemId ? `Line Item ID: ${lineItemId}` : null,
          listingId ? `Listing ID: ${listingId}` : null,
          legacyItemId ? `Legacy Item ID: ${legacyItemId}` : null,
          lineItem.quantity != null ? `Qty: ${lineItem.quantity}` : null,
          totalValue ? `Total: ${totalValue} ${totalCurrency ?? ''}`.trim() : null,
        ].filter((part): part is string => Boolean(part));

        return parts.length ? parts.join(' | ') : null;
      })
      .filter((line): line is string => Boolean(line));

    return summaryLines.length ? summaryLines.join('\n') : null;
  }

  private buildShippingAddress(address: EbayExtendedContact['contactAddress']): string | null {
    if (!address) {
      return null;
    }

    return this.joinValues([
      this.normalizeValue(address.addressLine1),
      this.normalizeValue(address.addressLine2),
      this.joinValues([
        this.normalizeValue(address.city),
        this.normalizeValue(address.stateOrProvince),
        this.normalizeValue(address.postalCode),
        this.normalizeValue(address.countryCode),
      ]),
      this.normalizeValue(address.county),
    ]);
  }

  private buildPayableInfo(order: EbayOrder): string | null {
    const payments = order.paymentSummary?.payments ?? [];
    const subtotal = this.normalizeNumber(order.pricingSummary?.priceSubtotal?.value);
    const subtotalCurrency = this.normalizeValue(order.pricingSummary?.priceSubtotal?.currency);
    const deliveryCost = this.normalizeNumber(order.pricingSummary?.deliveryCost?.value);
    const deliveryCurrency = this.normalizeValue(order.pricingSummary?.deliveryCost?.currency);
    const orderTotal = this.normalizeNumber(order.pricingSummary?.total?.value);
    const orderTotalCurrency = this.normalizeValue(order.pricingSummary?.total?.currency);
    const totalDueSeller = this.normalizeNumber(order.paymentSummary?.totalDueSeller?.value);
    const totalDueSellerCurrency = this.normalizeValue(order.paymentSummary?.totalDueSeller?.currency);
    const paymentMethods = this.joinValues(payments.map((payment) => payment.paymentMethod));
    const paymentStatuses = this.joinValues(payments.map((payment) => payment.paymentStatus));

    return this.joinValues([
      subtotal ? `Subtotal: ${subtotal} ${subtotalCurrency ?? ''}`.trim() : null,
      deliveryCost ? `Delivery: ${deliveryCost} ${deliveryCurrency ?? ''}`.trim() : null,
      orderTotal ? `Total: ${orderTotal} ${orderTotalCurrency ?? ''}`.trim() : null,
      totalDueSeller ? `Total Due Seller: ${totalDueSeller} ${totalDueSellerCurrency ?? ''}`.trim() : null,
      paymentMethods ? `Payment Method: ${paymentMethods}` : null,
      paymentStatuses ? `Payment Status: ${paymentStatuses}` : null,
    ]);
  }

  private buildContactInfo(order: EbayOrder, contact: EbayExtendedContact | null): string | null {
    return this.joinValues([
      this.normalizeValue(contact?.fullName),
      this.normalizeValue(order.buyer?.username),
      this.normalizeValue(contact?.email),
      this.normalizeValue(contact?.primaryPhone?.phoneNumber),
      this.normalizeValue(contact?.companyName),
    ]);
  }
}
