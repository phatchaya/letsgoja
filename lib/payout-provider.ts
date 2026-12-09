export type PayoutProviderMode = 'manual' | 'automatic';

export type PayoutExecutionRequest = {
  withdrawalId: string;
  referenceNo: string;
  storeId: string;
  amountSatang: number;
  netAmountSatang: number;
  bankCode: string;
  bankName: string;
  accountName: string;
  accountNumberMasked: string;
  isLive: boolean;
};

export type PayoutExecutionResult = {
  providerName: string;
  accepted: boolean;
  requiresExternalConfirmation: boolean;
  status: 'processing' | 'paid' | 'failed';
  providerReference?: string;
  message: string;
};

export interface PayoutProvider {
  readonly name: string;
  readonly mode: PayoutProviderMode;
  initiatePayout(req: PayoutExecutionRequest): Promise<PayoutExecutionResult>;
}

export class ManualPayoutProvider implements PayoutProvider {
  readonly name = 'manual';
  readonly mode: PayoutProviderMode = 'manual';

  async initiatePayout(req: PayoutExecutionRequest): Promise<PayoutExecutionResult> {
    return {
      providerName: this.name,
      accepted: true,
      requiresExternalConfirmation: true,
      status: 'processing',
      providerReference: req.referenceNo,
      message: 'พร้อมโอนผ่านธนาคารภายนอก กรุณาแนบสลิปและเลขอ้างอิงเพื่อยืนยันการโอนสำเร็จ',
    };
  }
}

export class AutomaticPayoutProviderStub implements PayoutProvider {
  readonly name = 'automatic-stub';
  readonly mode: PayoutProviderMode = 'automatic';

  async initiatePayout(_req: PayoutExecutionRequest): Promise<PayoutExecutionResult> {
    throw Object.assign(
      new Error('Automatic Payout Provider ยังไม่ได้เชื่อมต่อในเฟสนี้ กรุณาใช้ Manual Payout Mode'),
      { status: 501 },
    );
  }
}

export function getPayoutProvider(mode: PayoutProviderMode): PayoutProvider {
  return mode === 'automatic' ? new AutomaticPayoutProviderStub() : new ManualPayoutProvider();
}

export const THAI_BANK_OPTIONS = [
  { code: 'KBANK', name: 'ธนาคารกสิกรไทย (KBANK)' },
  { code: 'CLICX', name: 'ธนาคารคลิกซ์ (CLICX Bank)' },
  { code: 'SCB', name: 'ธนาคารไทยพาณิชย์ (SCB)' },
  { code: 'BBL', name: 'ธนาคารกรุงเทพ (BBL)' },
  { code: 'KTB', name: 'ธนาคารกรุงไทย (KTB)' },
  { code: 'BAY', name: 'ธนาคารกรุงศรีอยุธยา (BAY)' },
  { code: 'TTB', name: 'ธนาคารทหารไทยธนชาต (TTB)' },
  { code: 'GSB', name: 'ธนาคารออมสิน (GSB)' },
  { code: 'KKP', name: 'ธนาคารเกียรตินาคินภัทร (KKP)' },
  { code: 'TISCO', name: 'ธนาคารทิสโก้ (TISCO)' },
  { code: 'UOBT', name: 'ธนาคารยูโอบี (UOB)' },
  { code: 'CIMBT', name: 'ธนาคารซีไอเอ็มบี ไทย (CIMB)' },
  { code: 'LHBANK', name: 'ธนาคารแลนด์ แอนด์ เฮ้าส์ (LH Bank)' },
] as const;
