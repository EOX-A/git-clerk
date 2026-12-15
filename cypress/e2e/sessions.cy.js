import {
  showSessionList,
  showEmptySessionList,
  retrySessionList,
  switchSessionScope,
  filterByStatus,
  sortSessions,
  preserveFilters,
  retryNextPage,
  createDuringPagination,
} from "./cases/sessions/index.js";

describe("Sessions", () => {
  describe("Listing and filtering", () => {
    it("shows loading, then the session title, number, creator and status", () =>
      showSessionList());
    it("shows the empty state when the repository has no sessions", () =>
      showEmptySessionList());
    it("recovers from a failed first page", () => retrySessionList());
    it("recognises broker-created branches and switches between My and All sessions", () =>
      switchSessionScope());
    it("combines status filters and updates counts by scope and page", () =>
      filterByStatus());
    it("sorts by activity, number, title and status and clears filters", () =>
      sortSessions());
    it("keeps scope, status and sort across navigation and sidebar collapse", () =>
      preserveFilters());
    it("retains the first page on error and retries only the missing page without duplicates", () =>
      retryNextPage());
    it("keeps a newly created session when an older page arrives late", () =>
      createDuringPagination());
  });
});
