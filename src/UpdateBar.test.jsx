import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import UpdateBar, { newerBuildExists } from "./UpdateBar.jsx";

const page = (src) => ({ ok: true, text: async () => `<html><head><script type="module" src="${src}"></script></head></html>` });

describe("update bar", () => {
  let tag;
  beforeEach(() => { tag = document.createElement("script"); tag.type = "module"; tag.setAttribute("src", "/assets/old.js"); document.head.appendChild(tag); });
  afterEach(() => { cleanup(); tag.remove(); vi.unstubAllGlobals(); });

  it("appears when the server has a different build", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(page("/assets/new.js")));
    render(<UpdateBar />);
    expect(await screen.findByText("Update")).toBeTruthy();
  });
  it("stays hidden on the current build", async () => {
    const f = vi.fn().mockResolvedValue(page("/assets/old.js"));
    vi.stubGlobal("fetch", f);
    render(<UpdateBar />);
    await waitFor(() => expect(f).toHaveBeenCalled());
    expect(screen.queryByText("Update")).toBeNull();
  });
  it("never offers an update offline or from an error page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await newerBuildExists("/assets/old.js")).toBe(false);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ...page("/assets/new.js"), ok: false }));
    expect(await newerBuildExists("/assets/old.js")).toBe(false);
  });
});
