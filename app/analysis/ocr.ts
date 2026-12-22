import {createWorker, OEM, PSM} from "tesseract.js";

async function imageCanvas(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1,2_400 / Math.max(image.naturalWidth,image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1,Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1,Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Görsel tarayıcıda açılamadı.");
    context.fillStyle = "#fff";
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readCouponImage(file: File, onProgress: (value: number) => void, signal?: AbortSignal) {
  const canvas = await imageCanvas(file);
  const aborted = () => new DOMException("Görsel okuma iptal edildi.","AbortError");
  if (signal?.aborted) throw aborted();
  let stop!: (reason: Error) => void;
  const failure = new Promise<never>((_,reject) => {stop = reject;});
  const cancel = () => stop(aborted());
  signal?.addEventListener("abort",cancel,{once:true});
  const timer = window.setTimeout(() => stop(new Error("Görsel okuma zaman aşımına uğradı.")),75_000);
  const starting = createWorker(["tur","eng"],OEM.LSTM_ONLY,{
    workerPath:"/ocr/worker.min.js",corePath:"/ocr/tesseract-core-lstm.wasm.js",langPath:"/ocr",
    workerBlobURL:false,cacheMethod:"none",
    errorHandler:() => stop(new Error("Görsel okuma motoru çalışmadı.")),
    logger:message => {
      if (message.status === "recognizing text") onProgress(Math.round(message.progress * 100));
    },
  });
  let worker: Awaited<typeof starting> | undefined;
  try {
    worker = await Promise.race([starting,failure]);
    await Promise.race([worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT,preserve_interword_spaces:"1"}),failure]);
    const result = await Promise.race([worker.recognize(canvas),failure]);
    return result.data.text.trim();
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort",cancel);
    if (worker) await worker.terminate();
    else void starting.then(late => late.terminate()).catch(() => {});
  }
}
