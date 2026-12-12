export type PaymentMethodId =
  | 'paystack'
  | 'paypal'
  | 'bank_transfer'
  | 'stripe'
  | 'coinbase_commerce'
  | 'nowpayments'
  | 'manual_crypto';

export type PaymentMethodDefinition = {
  id: PaymentMethodId;
  name: string;
  category: 'online' | 'bank' | 'crypto';
  description: string;
  requiresWebhook: boolean;
  requiresManualReview?: boolean;
};

export const PAYMENT_METHODS: PaymentMethodDefinition[] = [
  { id: 'paystack', name: 'Paystack', category: 'online', description: 'Card and supported local payment methods', requiresWebhook: true },
  { id: 'paypal', name: 'PayPal', category: 'online', description: 'PayPal checkout', requiresWebhook: true },
  { id: 'bank_transfer', name: 'Direct bank transfer', category: 'bank', description: 'Unavailable pending payer-bound settlement verification', requiresWebhook: false, requiresManualReview: true },
  { id: 'stripe', name: 'Stripe', category: 'online', description: 'Hosted checkout for supported payment methods', requiresWebhook: true },
  { id: 'coinbase_commerce', name: 'Coinbase Commerce', category: 'crypto', description: 'Hosted cryptocurrency checkout', requiresWebhook: true },
  { id: 'nowpayments', name: 'NOWPayments', category: 'crypto', description: 'Crypto payment invoice and status callbacks', requiresWebhook: true },
  { id: 'manual_crypto', name: 'Manual crypto deposit', category: 'crypto', description: 'Unavailable pending cryptographic payer ownership verification', requiresWebhook: false, requiresManualReview: true },
];

export type PaymentMethodSettings = Record<PaymentMethodId, boolean>;
export const DEFAULT_PAYMENT_METHOD_SETTINGS: PaymentMethodSettings = {
  paystack: false,
  paypal: false,
  bank_transfer: false,
  stripe: false,
  coinbase_commerce: false,
  nowpayments: false,
  manual_crypto: false,
};
