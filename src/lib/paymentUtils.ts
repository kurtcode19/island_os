import { toast } from 'sonner';

export const LANDBANK_DETAILS = {
  accountName: 'LGU CATARMAN',
  accountNumber: '0992100982',
  bankName: 'LANDBANK',
  email: 'dininggasanriversideinn@gmail.com',
  phone: '9458019323',
};

export async function copyToClipboard(text: string, label = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied: ${text}`);
  } catch {
    toast.error('Could not copy to clipboard');
  }
}

export function getPaymentInstructions() {
  return `Bank Transfer via LANDBANK
Account Name: ${LANDBANK_DETAILS.accountName}
Account Number: ${LANDBANK_DETAILS.accountNumber}
Email: ${LANDBANK_DETAILS.email}
Contact: ${LANDBANK_DETAILS.phone}`;
}

export const createPaymentIntent = async (..._args: any[]) => ({ clientSecret: '' });
export const getStripePublishableKey = () => '';
export const createPaymongoPayment = async (..._args: any[]): Promise<{ checkoutUrl?: string }> => ({ checkoutUrl: '' });

