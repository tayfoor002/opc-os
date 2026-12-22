import { readBook } from "./dm";
import { parsePages, type Token } from "./pdfRows";
export async function readRequest(file: File) {
  if (!/\.pdf$/i.test(file.name)) return readBook(file);
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const doc = await pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  }).promise;
  try {
    const pages: Token[][] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i),
        content = await page.getTextContent();
      pages.push(
        content.items.flatMap((t) =>
          "str" in t
            ? [
                {
                  text: t.str.trim(),
                  x: t.transform[4],
                  y: t.transform[5],
                  width: t.width,
                },
              ]
            : [],
        ),
      );
    }
    return parsePages(pages, file.name);
  } finally {
    await doc.destroy();
  }
}
