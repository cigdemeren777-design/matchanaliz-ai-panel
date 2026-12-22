import {copyFile, mkdir} from "node:fs/promises";
import {createRequire} from "node:module";
import {dirname, join} from "node:path";

const require = createRequire(import.meta.url);
const output = new URL("../public/ocr/",import.meta.url);
await mkdir(output,{recursive:true});
const assets = [
  ["tesseract.js","dist/worker.min.js","worker.min.js"],
  ["tesseract.js-core","tesseract-core-lstm.wasm.js","tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core","LICENSE","LICENSE.txt"],
  ["@tesseract.js-data/tur","4.0.0_best_int/tur.traineddata.gz","tur.traineddata.gz"],
  ["@tesseract.js-data/eng","4.0.0_best_int/eng.traineddata.gz","eng.traineddata.gz"],
];
await Promise.all(assets.map(([pkg,file,name]) =>
  copyFile(join(dirname(require.resolve(pkg+"/package.json")),file),new URL(name,output))));
