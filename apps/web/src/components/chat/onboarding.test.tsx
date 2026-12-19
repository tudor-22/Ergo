import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Onboarding } from "./onboarding";
import { chooseModel, fetchEngines } from "./engines-client";
import { saveAgentSettings } from "./agent-client";
import type { TourStep } from "./workspace-client";
import type { EnginesResponse } from "@ergo/shared";
vi.mock("./engines-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./engines-client")>()),
  chooseModel: vi.fn(),
  fetchEngines: vi.fn(),
}));
vi.mock("./agent-client", () => ({
  fetchAgentSettings: async () => ({ level: "auto" }),
  saveAgentSettings: vi.fn(),
}));
const snapshot = {
  engines: [
    {
      id: "inkling",
      name: "Inkling Balance",
      kind: "local",
      status: "ready",
      models: [{ name: "Demo" }],
      baseUrl: "http://127.0.0.1:8011/v1",
    },
  ],
  selected: { engine: "inkling", model: "Demo" },
} as EnginesResponse;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
  vi.mocked(fetchEngines).mockResolvedValue(snapshot);
  vi.mocked(chooseModel).mockResolvedValue(snapshot);
});
afterEach(() => vi.clearAllMocks());
function show(initial: TourStep = "model") {
  const finish = vi.fn(),
    save = vi.fn(async () => {}),
    onLevel = vi.fn();
  render(<Onboarding initial={initial} save={save} finish={finish} onLevel={onLevel} />);
  return { finish, save, onLevel };
}
async function click(name: RegExp) {
  fireEvent.click(await screen.findByRole("button", { name, hidden: true }));
}
it("connects a workspace default and persists the next step without a welcome page or strip", async () => {
  const { save } = show();
  await screen.findByText(/Current model · Demo/);
  expect(screen.queryByText(/welcome|01\s*\/\s*08/i)).toBeNull();
  expect(document.querySelectorAll("dialog img")).toHaveLength(1);
  await click(/On this computer/);
  await click(/Use model/);
  await waitFor(() => expect(save).toHaveBeenCalledWith({ onboarding: "access" }));
  expect(chooseModel).toHaveBeenCalledWith("inkling", "Demo", true);
});
it("requires confirmation before raising access and never saves it on Back", async () => {
  show("access");
  await click(/Full access/);
  await click(/Back/);
  expect(saveAgentSettings).not.toHaveBeenCalled();
  await click(/Full access/);
  await click(/Enable full access/);
  expect(saveAgentSettings).toHaveBeenCalledWith({ level: "full" });
});
it("finishes without a provider or an access change", async () => {
  vi.mocked(fetchEngines).mockResolvedValue(null);
  const { finish, save } = show();
  await click(/Skip tour/);
  await waitFor(() => expect(finish).toHaveBeenCalled());
  expect(save).toHaveBeenCalledWith({ onboarding: "done" });
  expect(saveAgentSettings).not.toHaveBeenCalled();
  expect(chooseModel).not.toHaveBeenCalled();
});
it("inserts a sample only when selected", async () => {
  const { finish } = show("start");
  await click(/Check the connection/);
  expect(finish).not.toHaveBeenCalled();
  await click(/Insert prompt/);
  await waitFor(() => expect(finish).toHaveBeenCalledWith(expect.stringContaining("Ready")));
});
