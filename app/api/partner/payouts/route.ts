import { requireSession } from '../../../../lib/auth';
import { failure, json } from '../../../../lib/http';
import { getPartnerPayoutSummary } from '../../../../lib/payouts';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { user } = await requireSession();
    return json(await getPartnerPayoutSummary(user));
  } catch (error) {
    return failure(error);
  }
}
