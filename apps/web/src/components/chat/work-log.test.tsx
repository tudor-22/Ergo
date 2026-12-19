import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ToolRecord } from "@ergo/shared";
import { completedWork, withWorkEvents } from "./work-log";
import { ToolActions } from "./tool-cards";
import { WebPreview } from "./web-preview";
const edit: ToolRecord = {
  id: "edit",
  name: "edit_file",
  kind: "write",
  status: "done",
  textOffset: 7,
  summary: "Edit site/index.html",
  preview: "@@ -1 +1 @@\n-old\n+new",
};
afterEach(() => vi.unstubAllGlobals());
it("uses the active plan step once when a model goes straight to tools", () => {
  const plan: ToolRecord = {
    id: "plan",
    name: "plan_update",
    kind: "read",
    status: "done",
    textOffset: 0,
    summary: "Plan",
    output: JSON.stringify([
      { content: "Check the time", status: "in_progress" },
    ]),
  };
  const action = { ...edit, textOffset: 0 };
  expect(withWorkEvents("", [plan, action, { ...plan, id: "plan-2" }])).toEqual(
    [
      { kind: "prose", text: "Check the time" },
      { kind: "event", tools: [action] },
    ],
  );
  expect(withWorkEvents("Checking", [{ ...plan, textOffset: 8 }])).toEqual([
    { kind: "prose", text: "Checking" },
  ]);
});
it("places tools between streamed updates, then folds the progress above the answer", () => {
  const content = "Looking\n\nDone.";
  expect(withWorkEvents(content, [edit])).toEqual([
    { kind: "prose", text: "Looking" },
    { kind: "event", tools: [edit] },
    { kind: "prose", text: "Done." },
  ]);
  expect(completedWork(content, [edit])).toEqual({
    updates: "Looking",
    answer: "Done.",
  });
  expect(completedWork(content, [{ ...edit, textOffset: 999 }]).answer).toBe(
    content,
  );
});
it("shows changes and loads the sandbox only after Preview is clicked", async () => {
  const fetcher = vi.fn(async () =>
    Response.json({ files: [{ name: "index.html", text: "<h1>Hello</h1>" }] }),
  );
  vi.stubGlobal("fetch", fetcher);
  render(
    <ToolActions
      messageId="msg"
      tools={[edit]}
      undone={false}
      streaming={false}
      onUndone={() => {}}
    />,
  );
  expect(screen.getByText("Edited index.html")).toBeTruthy();
  expect(screen.getByText("+1")).toBeTruthy();
  expect(screen.getByText("−1")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  fireEvent.click(screen.getByText("View changes"));
  expect(screen.getByText("+new")).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Preview"));
  const output = await screen.findByTitle("Output");
  expect(output.getAttribute("sandbox")).toBe("allow-scripts");
  expect(output.getAttribute("srcdoc")).toContain("<h1>Hello</h1>");
  fireEvent.click(screen.getByLabelText("Close preview"));
  expect(screen.queryByTitle("Output")).toBeNull();
});
it("includes matching styles and scripts in the frame", () => {
  render(
    <WebPreview
      files={[
        {
          name: "index.html",
          text: '<link rel="stylesheet" href="./app.css"><script src="app.js"></script>',
        },
        { name: "app.css", text: "body{color:red}" },
        { name: "app.js", text: "console.log(42)" },
      ]}
      close={() => {}}
    />,
  );
  const source = screen.getByTitle("Output").getAttribute("srcdoc");
  expect(source).toContain("body{color:red}");
  expect(source).toContain("console.log(42)");
  expect(source).toContain("connect-src 'none'");
});
it("groups a run of browser actions but preserves the original screenshots",async()=>{
 const {WorkGroup}=await import("./tool-cards");
 const tools=[1,2].map(i=>({...edit,kind:"exec" as const,name:"browser_screenshot",id:"call-"+i,screenshotId:"shot-"+i}));
 expect(withWorkEvents("",tools)).toEqual([{kind:"event",tools}]);
 const open=vi.fn();
 render(<WorkGroup tools={tools} onOpenImage={open}/>);
 fireEvent.click(screen.getByAltText("Browser screenshot 2"));
 expect(open).toHaveBeenCalledWith([expect.objectContaining({src:"/api/attachments/shot-1"}),expect.objectContaining({src:"/api/attachments/shot-2"})],1);
});

it("shows the charge with one-time checkout approval and no persistent grant",()=>{
  render(<ToolActions messageId="demo" tools={[{...edit,name:"browser_place_order",kind:"exec",status:"awaiting-approval",summary:"Review purchase · $42.00",preview:"https://shop.test\nSample Phone\nTotal · $42.00"}]} undone={false} streaming onUndone={()=>{}}/>);
  expect(screen.getByText(/Sample Phone/)).toBeTruthy();
  expect(screen.getByRole("button",{name:"Approve and place order"})).toBeTruthy();
  expect(screen.getByRole("button",{name:"Decline"})).toBeTruthy();
  expect(screen.queryByText("Always allow this")).toBeNull();
});
