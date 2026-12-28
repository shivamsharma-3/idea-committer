import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Vectors } from "./task-similarity";

function tokens(text: string, vocab: Record<string, number>) {
  const ids = [vocab["[CLS]"]!];
  for (const word of text.toLowerCase().match(/[a-z0-9]+|[^\w\s]/g) ?? []) {
    const parts: number[] = [];
    for (let i = 0; i < word.length;) {
      const start = i;
      let j = word.length;
      for (; j > i; j--) {
        const k = (i ? "##" : "") + word.slice(i, j);
        if (Object.hasOwn(vocab, k)) {
          parts.push(vocab[k]!);
          i = j;
          break;
        }
      }
      if (i === start) {
        parts.splice(0, parts.length, vocab["[UNK]"]!);
        break;
      }
    }
    ids.push(...parts);
  }
  return [...ids.slice(0, 127), vocab["[SEP]"]!];
}
async function initialize() {
  const ort = await import("onnxruntime-web");
  ort.env.wasm.numThreads = 1;
  const dir = path.join(process.cwd(), "node_modules", ".offpaper-semantic");
  const vocab = JSON.parse(
    await readFile(path.join(dir, "tokenizer.json"), "utf8"),
  ).model.vocab;
  const session = await ort.InferenceSession.create(
    new Uint8Array(await readFile(path.join(dir, "model.onnx"))),
    { executionProviders: ["wasm"] },
  );
  return { ort, vocab, session };
}
let ready: ReturnType<typeof initialize> | undefined;
export async function embedPortable(tasks: string[]): Promise<Vectors> {
  const out: Vectors = new Map();
  if (!tasks.length) return out;
  const { ort, vocab, session } = await (ready ??= initialize().catch((e) => {
    ready = undefined;
    throw e;
  }));
  for (let offset = 0; offset < tasks.length; offset += 32) {
    const rows = tasks.slice(offset, offset + 32).map((t) => tokens(t, vocab));
    const width = Math.max(...rows.map((r) => r.length));
    const ids = new BigInt64Array(width * rows.length),
      mask = new BigInt64Array(ids.length);
    rows.forEach((r, i) =>
      r.forEach((id, j) => {
        ids[i * width + j] = BigInt(id);
        mask[i * width + j] = BigInt(1);
      }),
    );
    const tensor = (v: BigInt64Array) =>
      new ort.Tensor("int64", v, [rows.length, width]);
    const result = await session.run({
      input_ids: tensor(ids),
      attention_mask: tensor(mask),
      token_type_ids: tensor(new BigInt64Array(ids.length)),
    });
    const h = result[session.outputNames[0]!]!.data as Float32Array;
    if (h.length !== ids.length * 384) throw Error("Unexpected encoder shape");
    rows.forEach((row, i) => {
      const sum = new Float64Array(384);
      for (let j = 0; j < row.length; j++)
        for (let k = 0; k < 384; k++)
          sum[k] = sum[k]! + h[(i * width + j) * 384 + k]!;
      const norm = Math.hypot(...sum);
      if (!Number.isFinite(norm) || norm <= 0) throw Error("Invalid embedding");
      out.set(
        tasks[offset + i]!,
        Array.from(sum, (n) => n / norm),
      );
    });
  }
  return out;
}
