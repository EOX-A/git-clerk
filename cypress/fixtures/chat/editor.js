import { added, modified, contents, savedText } from "../git/changes.js";
import { readmeText } from "../git/tree.js";

export const narrative = {
  profile: "storytelling",
  output_format: "markdown",
  outputFile: "stories/<id>.md",
  context: { extensions: [".md"], inputField: "markdown" },
};
export const localCoast = contents[added.filename] + "!";
export const localSurvey = contents[modified.filename] + "?";
export const edit = {
  message: "Added the latest reading.",
  draft: { title: "Coast", files: { [added.filename]: savedText } },
};
export const story = { markdown: readmeText + "\n\nNew section" };
export const extraFile = {
  message: "Suggested two files.",
  draft: {
    title: "Notes",
    files: {
      [modified.filename]: localSurvey + " Updated",
      "new.md": "Suggested",
    },
  },
};
