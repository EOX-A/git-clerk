/**
 * Validate a parsed file value against its configured JSON schema by mounting
 * an offscreen `eox-jsonform` element with the required spatial custom elements.
 *
 * @param {unknown} value - Parsed JSON or form value to validate against `meta.schema`.
 * @param {{ schema?: Object, jsonform?: { options?: Object } } | null | undefined} meta - Resolved file schema descriptor.
 * @param {Array<Object>} [interfaces] - Custom JSON Editor interfaces from runtime configuration.
 * @returns {Promise<Array<{ message: string, [key: string]: any }>>} Array of schema validation errors, or `[]` when valid or schemaless.
 */
// Use the same JSON Editor validation as the visible form, including while Source is active.
export default async function validateFileMethod(value, meta, interfaces) {
  if (!meta?.schema) return [];

  // Spatial fields need the same registered elements as the visible FileForm.
  await Promise.all([
    import("@eox/jsonform"),
    import("@eox/map"),
    import("@eox/drawtools"),
  ]);

  return new Promise((resolve) => {
    const form = document.createElement("eox-jsonform");
    form.style.display = "none";
    form.schema = meta.schema;
    form.value = value;
    form.options = meta.jsonform?.options || {};
    form.customEditorInterfaces = interfaces;

    // Always clear the timeout, destroy the underlying JSON Editor instance, and remove the hidden DOM node.
    const finish = (errors) => {
      window.clearTimeout(timer);
      form.editor?.destroy();
      form.remove();
      resolve(errors);
    };

    // Guard against hung remote `$ref` schema fetches or custom editor initialization failures after 15 seconds.
    const timer = window.setTimeout(
      () =>
        finish([
          {
            message:
              "Validation could not finish. Retry or check the configured schema.",
          },
        ]),
      15000,
    );

    // Defer validation by a microtask after the "ready" event so the internal editor finishes binding its value.
    form.addEventListener(
      "ready",
      () => queueMicrotask(() => finish(form.editor.validate(value))),
      {
        once: true,
      },
    );

    document.body.append(form);
  });
}
