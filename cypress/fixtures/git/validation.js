import { StringEditor } from "@json-editor/json-editor/src/editors/string.js";

export const record = {
  path: "surveys/stations.json",
  text: JSON.stringify({ name: "Harbour" }, null, 2),
};
export const corrected = {
  path: record.path,
  text: JSON.stringify({ name: "Estuary" }, null, 2),
};

export const schema = {
  title: "Survey station",
  type: "object",
  required: ["name"],
  properties: { name: { type: "string", minLength: 3 } },
};
export const path = "/surveys/<id>.json";
export const schemaMap = [{ path, schema }];
export const schemaUrl = "/schemas/survey-station.json";
export const stationList = {
  path: "config/stations.json",
  text: JSON.stringify(["North pier", "South pier"]),
};
export const survey = {
  path: record.path,
  text: JSON.stringify({ name: "Harbour", station: "North pier" }, null, 2),
};
export const surveyMap = [
  {
    path,
    schema: {
      ...schema,
      properties: {
        name: { ...schema.properties.name, format: "station-name" },
        station: { type: "string" },
      },
    },
  },
];

/** Mark the configured field so the test can distinguish it from a default string input. */
class StationName extends StringEditor {
  /**
   * Give the custom text field a distinct accessible label.
   * @returns {void} Builds the standard editor with the deployment's field label.
   */
  build() {
    super.build();
    this.input.setAttribute("aria-label", "Survey station name");
  }
}

/**
 * Provide the same runtime hooks as a deployment with a custom editor and dynamic enum.
 * @param {Window} win - Application window before the session is loaded.
 * @returns {void} Installs the field and populates its options from a related file.
 */
export function configureSurvey(win) {
  win.customEditorInterfaces = {
    stationName: { type: "string", format: "station-name", func: StationName },
  };
  win.generateEnums = async (meta, session, _cache, { getFileDetails }) => {
    const stations = await getFileDetails(session, stationList.path);
    meta.schema.properties.station.enum = JSON.parse(stations.text);
    return meta;
  };
}
