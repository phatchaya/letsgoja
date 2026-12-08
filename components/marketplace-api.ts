import type { AppState } from './ui';

const loadMessage = 'โหลดข้อมูลล่าสุดไม่สำเร็จ ระบบจะลองเชื่อมต่ออีกครั้ง';
const unconfirmedMessage = 'ยังยืนยันผลการทำรายการไม่ได้ กรุณาตรวจสอบสถานะล่าสุดก่อนทำซ้ำ';

class ApiError extends Error {
    constructor(message: string, readonly retryable: boolean) {
        super(message);
    }
}

async function readResponse(response: Response, fallback: string) {
    const type = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    let json;
    if (type === 'application/json') {
        try {
            json = await response.json();
        } catch {
            // A proxy or interrupted connection can end even a 200 body mid-string.
        }
    } else {
        await response.body?.cancel().catch(() => {});
    }
    if (response.ok && json && typeof json === 'object' && !Array.isArray(json)) {
        return json;
    }
    const clientError = response.status >= 400 && response.status < 500;
    const message = clientError && typeof json?.error === 'string' ? json.error : fallback;
    throw new ApiError(message, !clientError);
}

export async function loadMarketplace(signal: AbortSignal, transport: typeof fetch = fetch): Promise<AppState> {
    for (let attempt = 0; ; attempt++) {
        try {
            const response = await transport('/api/state', {
                method: 'GET', headers: { Accept: 'application/json' }, cache: 'no-store', signal,
            });
            const data = await readResponse(response, loadMessage);
            const lists = ['hotels', 'offers', 'stores', 'orders', 'favorites', 'cases', 'notifications'];
            if (!lists.every(key => Array.isArray(data[key])) || typeof data.settings?.feeBps !== 'number') {
                throw new ApiError(loadMessage, true);
            }
            return data;
        } catch (error) {
            if (error instanceof ApiError && !error.retryable) throw error;
            if (signal.aborted || attempt >= 2) throw new Error(loadMessage);
            await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
            if (signal.aborted) throw new Error(loadMessage);
        }
    }
}

export async function postMarketplace(url: string, input: Record<string, unknown>, csrf?: string | null, transport: typeof fetch = fetch) {
    let response;
    try {
        response = await transport(url, {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
            body: JSON.stringify(input),
        });
    } catch {
        throw new Error(unconfirmedMessage);
    }
    // A write may already be committed even if its response is interrupted.
    return readResponse(response, unconfirmedMessage);
}
