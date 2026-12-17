import { formatSource, SOURCE_LIMIT } from "./developer-formatting";

type Request = Parameters<typeof formatSource>;

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (!data[1].trim() || data[1].length > SOURCE_LIMIT) throw new Error("Enter up to 32,768 characters.");
    self.postMessage({ value: await formatSource(...data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Formatting failed." });
  }
};
