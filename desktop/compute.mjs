import { parentPort } from "node:worker_threads";
import { runPro } from "../lib/server/pro.ts";

parentPort.on("message", async (input) => {
  try {
    parentPort.postMessage(await runPro(input));
  } catch (e) {
    parentPort.postMessage({
      error:
        e instanceof Error && /[가-힣]/.test(e.message)
          ? e.message
          : "학업 기록 형식과 설정을 확인해 주세요.",
    });
  }
});
