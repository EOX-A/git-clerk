// Keep the real viewer and worker. Only the first page reports a rendering error.
import { EventBus as ViewerEvents } from "./pdf_viewer.js?original";
export { PDFViewer } from "./pdf_viewer.js?original";

export class EventBus extends ViewerEvents {
  // Page-width layout can cause more than one render for the same page.
  #reported = false;

  /**
   * Simulate a page failure after PDF.js has created the page containers.
   * @param {string} name - PDF.js event name.
   * @param {object} data - Original event details.
   * @returns {void} Delivers the event to the viewer and toolbar.
   */
  dispatch(name, data) {
    if (!this.#reported && name === "pagerendered" && data.pageNumber === 1) {
      this.#reported = true;
      data = { ...data, error: new Error("Fixture page failed to render") };
    }
    super.dispatch(name, data);
  }
}
