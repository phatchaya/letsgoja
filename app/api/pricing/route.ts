import {pricingPreview} from '../../../lib/marketplace';
import {failure,json} from '../../../lib/http';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{return json(await pricingPreview(Object.fromEntries(new URL(request.url).searchParams)));}catch(e){return failure(e);}}
