import type { Worker as OcrWorker } from 'tesseract.js';

const MAX_BYTES = 12 * 1024 * 1024;
const MAX_DIMENSION = 2300;
const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];

async function prepareImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(2, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image encoding failed')), 'image/png');
    });
  } finally {
    bitmap.close();
  }
}

export async function readVoucherImage(file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<string> {
  if (!imageTypes.includes(file.type) || file.size === 0 || file.size > MAX_BYTES) {
    throw new Error('เลือกรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 12 MB');
  }
  signal.throwIfAborted();
  let image: Blob;
  try {
    image = await prepareImage(file);
  } catch {
    throw new Error('เปิดรูปนี้ไม่ได้ กรุณาลองใช้รูป JPG, PNG หรือ WebP ที่เปิดได้ตามปกติ');
  }

  const deadline = AbortSignal.any([signal, AbortSignal.timeout(90000)]);
  let worker: OcrWorker | undefined;
  let stopped = false;
  let rejectRead: (reason: unknown) => void = () => {};
  const failure = new Promise<never>((_, reject) => { rejectRead = reject; });
  const abort = () => rejectRead(deadline.reason);
  deadline.addEventListener('abort', abort, { once: true });
  try {
    const operation = (async () => {
      deadline.throwIfAborted();
      const { createWorker, OEM, PSM } = await import('tesseract.js');
      deadline.throwIfAborted();
      const assetBase = new URL('/voucher-ocr/', window.location.origin).href;
      const instance = await createWorker(['eng', 'tha'], OEM.LSTM_ONLY, {
        workerPath: assetBase + 'worker.min.js',
        corePath: assetBase,
        langPath: assetBase,
        workerBlobURL: false,
        errorHandler: rejectRead,
        logger: ({ status, progress }) => {
          if (!stopped && !deadline.aborted && status === 'recognizing text') {
            onProgress(Math.round(20 + progress * 79));
          }
        },
      });
      if (stopped) {
        await instance.terminate();
        throw new DOMException('Cancelled', 'AbortError');
      }
      worker = instance;
      onProgress(20);
      await instance.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const { data } = await instance.recognize(image);
      return data.text;
    })();
    return await Promise.race([operation, failure]);
  } catch {
    signal.throwIfAborted();
    throw new Error('อ่านรูปไม่สำเร็จ ลองใหม่ด้วยรูปที่เห็นตัวหนังสือชัด หรือกรอกข้อมูลเองได้');
  } finally {
    stopped = true;
    deadline.removeEventListener('abort', abort);
    await worker?.terminate();
  }
}
