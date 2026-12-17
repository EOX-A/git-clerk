import { narrative } from "./editor.js";

export const cataloguePreset = {
  projectId: "earthcode-osc",
  profile: "chat",
  output_format: "text_and_a2ui",
  promptInstructions: "Complete linked STAC/OSC JSON files",
  fileExample: { "relative/path.json": {} },
  context: { extensions: [".json"] },
  ui: {
    heading: "What would you like to update?",
    placeholder: "Describe a product, project or metadata change…",
    followUpPlaceholder: "Describe the next catalogue change…",
    suggestions: [
      "Create a synthetic sample product",
      "Update a project description",
    ],
  },
};

export const storyPreset = {
  ...narrative,
  projectId: "generic-eox",
  promptInstructions:
    "Create or edit the interactive storytelling narrative. Preserve existing content unless asked to change it",
  ui: {
    heading: "What would you like to work on?",
    placeholder: "Describe what you’d like to create or change…",
    followUpPlaceholder: "How would you like to revise this narrative?",
    suggestions: [
      "Write a synthetic ocean observation story",
      "Draft an introduction about urban heat",
    ],
  },
};

export const models = [
  { label: "Auto", value: "", description: "Use the default model" },
  {
    label: "Detailed",
    value: "fixture-detailed-v2",
    description: "Longer answers",
  },
];
