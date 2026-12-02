import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);

export function copyVoucherOcrAssets(root) {
  const target = join(root, 'public', 'voucher-ocr');
  mkdirSync(target, { recursive: true });

  const tesseract = dirname(require.resolve('tesseract.js/package.json'));
  const core = dirname(require.resolve('tesseract.js-core/package.json'));
  copyFileSync(join(tesseract, 'dist', 'worker.min.js'), join(target, 'worker.min.js'));
  copyFileSync(join(tesseract, 'LICENSE.md'), join(target, 'tesseract-LICENSE.md'));
  copyFileSync(join(core, 'LICENSE'), join(target, 'tesseract-core-LICENSE.txt'));
  for (const variant of ['lstm', 'simd-lstm', 'relaxedsimd-lstm']) {
    const file = `tesseract-core-${variant}.wasm.js`;
    copyFileSync(join(core, file), join(target, file));
  }
  for (const code of ['eng', 'tha']) {
    const language = dirname(require.resolve(`@tesseract.js-data/${code}/package.json`));
    const model = `${code}.traineddata.gz`;
    copyFileSync(join(language, '4.0.0_best_int', model), join(target, model));
  }
}
