import {
  AnnotationMode,
  getDocument,
  GlobalWorkerOptions,
} from "./pdfjs/pdf.min.js";
import { EventBus, PDFViewer } from "./pdfjs/pdf_viewer.js";

const assets = new URL("./pdfjs/", import.meta.url).href;
GlobalWorkerOptions.workerSrc = assets + "pdf.worker.min.js";

const stylesheet = document.createElement("link");
stylesheet.rel = "stylesheet";
stylesheet.href = assets + "pdf_viewer.css";
const stylesReady = new Promise((resolve, reject) => {
  stylesheet.onload = resolve;
  stylesheet.onerror = reject;
});
document.head.append(stylesheet);

export async function renderPdf(file, host, signal) {
  const [data] = await Promise.all([file.arrayBuffer(), stylesReady]);
  if (signal.aborted) return;
  const task = getDocument({
    data,
    cMapUrl: assets + "cmaps/",
    standardFontDataUrl: assets + "standard_fonts/",
    wasmUrl: assets + "wasm/",
    iccUrl: assets + "iccs/",
  });
  let viewer;
  const release = () => {
    viewer?.setDocument(null);
    void task.destroy();
  };
  signal.addEventListener("abort", release, { once: true });
  const pdf = await task.promise;
  if (signal.aborted) return;
  const layout = document.getElementById("pdf-layout").content.cloneNode(true);
  const container = layout.querySelector(".pdf-container");
  const pageStatus = layout.querySelector("#pdf-page");
  const zoomLevel = layout.querySelector("#zoom-level");
  const zoomOut = layout.querySelector("#zoom-out");
  const zoomIn = layout.querySelector("#zoom-in");
  container.setAttribute("aria-label", file.name);
  host.replaceChildren(layout);
  const eventBus = new EventBus();
  viewer = new PDFViewer({
    container,
    eventBus,
    annotationMode: AnnotationMode.ENABLE,
    imageResourcesPath: assets + "images/",
    abortSignal: signal,
  });
  const showPage = (pageNumber) => {
    pageStatus.textContent = `Page ${pageNumber} of ${pdf.numPages}`;
  };
  zoomOut.addEventListener("click", () => viewer.decreaseScale(), { signal });
  zoomIn.addEventListener("click", () => viewer.increaseScale(), { signal });
  eventBus.on("pagechanging", ({ pageNumber }) => showPage(pageNumber));
  eventBus.on("scalechanging", ({ scale }) => {
    zoomLevel.textContent = `${Math.round(scale * 100)}%`;
    // PDF.js clamps manual zoom to 10–2500%.
    zoomOut.disabled = scale <= 0.1;
    zoomIn.disabled = scale >= 25;
  });
  eventBus.on("pagesinit", () => {
    showPage(viewer.currentPageNumber);
    viewer.currentScaleValue = "page-width";
  });
  eventBus.on("pagerendered", ({ error, pageNumber }) => {
    if (error && !signal.aborted) {
      const status = document.createElement("p");
      status.setAttribute("role", "status");
      status.textContent = "This page could not be displayed.";
      viewer.getPageView(pageNumber - 1).div.append(status);
    }
  });
  viewer.setDocument(pdf);
}
