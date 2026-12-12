import { PAYMENT_METHODS, type PaymentMethodId } from './types';

export function isIntegrationConfigured(id: PaymentMethodId): boolean {
  // Never expose sandbox/test credentials to real customers on a production deployment.
  if (process.env.NODE_ENV === 'production') {
    if (id === 'paystack' && process.env.PAYSTACK_SECRET_KEY?.startsWith('sk_test_')) return false;
    if (id === 'stripe' && process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_')) return false;
    if (id === 'paypal' && process.env.PAYPAL_ENV !== 'live') return false;
  }
  const required: Record<PaymentMethodId, string[]> = {
    paystack: ['PAYSTACK_SECRET_KEY'],
    paypal: ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_WEBHOOK_ID'],
    bank_transfer: ['BANK_TRANSFER_INSTRUCTIONS', 'BANK_TRANSFER_WEBHOOK_SECRET'],
    stripe: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
    coinbase_commerce: ['COINBASE_COMMERCE_API_KEY', 'COINBASE_COMMERCE_WEBHOOK_SECRET'],
    nowpayments: ['NOWPAYMENTS_API_KEY', 'NOWPAYMENTS_IPN_SECRET'],
    manual_crypto: ['MANUAL_CRYPTO_WALLETS', 'BLOCKCHAIN_WEBHOOK_SECRET'],
  };
  return required[id].every(name => Boolean(process.env[name]?.trim()));
}

/** Only implemented hosted checkouts or manual-review deposit workflows may be enabled. */
export function isCheckoutImplemented(id: PaymentMethodId): boolean {
  // Manual bank transfers and manual crypto are intentionally disabled until deposits are
  // cryptographically bound to the payer (unique references alone / public source addresses
  // do not prove ownership). Use hosted, provider-verified checkouts in the meantime.
  return id === 'paystack' || id === 'stripe' || id === 'paypal' || id === 'coinbase_commerce' || id === 'nowpayments';
}
