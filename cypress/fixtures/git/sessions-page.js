import sessions from "./sessions.json";

// A 100-row response triggers the broker client's next-page request.
// Expand a collaborator's fixture so My sessions still has four visible rows.
const other = sessions.pull_requests.find((pr) => pr.number === 41);
const filler = Array.from(
  { length: 100 - sessions.pull_requests.length },
  (_, i) => ({
    ...other,
    number: 100 + i,
    title: "Survey " + i,
    head_branch: "session/bob/survey-" + i,
    html_url: "https://github.com/example/catalog/pull/" + (100 + i),
  }),
);

export default { pull_requests: [...sessions.pull_requests, ...filler] };
