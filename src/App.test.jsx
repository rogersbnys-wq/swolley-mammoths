import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import App from "./App.jsx";

/* the render + logic test harness (Phase 3.5): a handful of smoke
   tests over the real component tree, on top of the exhaustive pure
   logic.test.js coverage. This is not trying to be exhaustive UI
   coverage — it exists to catch "the app doesn't mount" regressions. */

beforeEach(() => {
  localStorage.clear();
  cleanup();
});

describe("SwolleyMammoths", () => {
  it("boots to the Today tab with the seed plans visible", async () => {
    render(<App />);
    expect(await screen.findByText(/SWOLLEY/)).toBeInTheDocument();
    expect(await screen.findByText("Push Day")).toBeInTheDocument();
    expect(screen.getByText("Freestyle — no plan")).toBeInTheDocument();
  });

  it("navigates to the Coach tab and shows the empty-goals state", async () => {
    render(<App />);
    await screen.findByText(/SWOLLEY/);
    fireEvent.click(screen.getByText("Coach"));
    expect(await screen.findByText(/No goals yet/)).toBeInTheDocument();
    expect(screen.getByText("+ Add a goal")).toBeInTheDocument();
  });

  it("opens the goal creation sheet from the Coach tab", async () => {
    render(<App />);
    await screen.findByText(/SWOLLEY/);
    fireEvent.click(screen.getByText("Coach"));
    fireEvent.click(await screen.findByText("+ Add a goal"));
    expect(await screen.findByText("What are you working toward?")).toBeInTheDocument();
    expect(screen.getByText("Hyrox")).toBeInTheDocument();
  });

  it("starts a freestyle session and logs a set", async () => {
    render(<App />);
    await screen.findByText(/SWOLLEY/);
    fireEvent.click(screen.getByText("Freestyle — no plan"));
    fireEvent.click(await screen.findByText("+ Add a single exercise"));
    fireEvent.click(await screen.findByText("Back Squat"));
    // picking from "+ Add a single exercise" queues it; open it to log a set
    fireEvent.click(await screen.findByText("Back Squat"));
    expect(await screen.findByText("Log set")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Log set"));
    // first-ever set on this exercise is automatically a new best
    expect(await screen.findByText(/New best/)).toBeInTheDocument();
  });

  const saved = () => JSON.parse(localStorage.getItem("swolleymammoths:v2"));
  const logSquat = async () => {
    fireEvent.click(screen.getByText("Freestyle — no plan"));
    fireEvent.click(await screen.findByText("+ Add a single exercise"));
    fireEvent.click(await screen.findByText("Back Squat"));
    fireEvent.click(await screen.findByText("Back Squat"));
    fireEvent.click(await screen.findByText("Log set"));
  };

  it("times a live session", async () => {
    render(<App />);
    await screen.findByText(/SWOLLEY/);
    await logSquat();
    expect(document.querySelector(".resttimer")).not.toBeNull();
    expect(saved().workouts[0].sets[0].ts).toBeGreaterThan(0);
  });

  it("logs a previous session on its own date with nothing timed", async () => {
    render(<App />);
    await screen.findByText(/SWOLLEY/);
    fireEvent.click(screen.getByText("Previous session"));
    fireEvent.change(screen.getByLabelText("Which day?"), { target: { value: "2026-09-12" } });
    await logSquat();
    expect(document.querySelector(".resttimer")).toBeNull();
    expect(saved().workouts).toHaveLength(1);
    expect(saved().workouts[0].date).toBe("2026-09-12");
    expect(saved().workouts[0].sets[0].ts).toBeNull();
    fireEvent.click(screen.getByLabelText("back"));
    fireEvent.click(await screen.findByText("Finish session"));
    expect(screen.queryByText("duration")).toBeNull();
    fireEvent.click(screen.getByText("Done"));
    expect(await screen.findByText("Start today's session")).toBeInTheDocument();
  });

  it("won't take today or a future day as a previous session", async () => {
    render(<App />);
    await screen.findByText(/SWOLLEY/);
    fireEvent.click(screen.getByText("Previous session"));
    const before = screen.getByLabelText("Which day?").value;
    fireEvent.change(screen.getByLabelText("Which day?"), { target: { value: "2999-01-01" } });
    expect(await screen.findByText(/Pick a day before today/)).toBeInTheDocument();
    expect(screen.getByLabelText("Which day?").value).toBe(before);
  });

  const openPicker = async () => {
    render(<App />);
    await screen.findByText(/SWOLLEY/);
    fireEvent.click(screen.getByText("Freestyle — no plan"));
    fireEvent.click(await screen.findByText("+ Add a single exercise"));
  };

  it("filters the picker by category, and logs a Hyrox station by weight, distance and time", async () => {
    await openPicker();
    fireEvent.click(screen.getByRole("button", { name: "Calves" }));
    expect(screen.getByText("Seated Calf Raise")).toBeInTheDocument();
    expect(screen.queryByText("Back Squat")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hyrox" }));
    fireEvent.click(screen.getByText("Sled Push"));
    fireEvent.click(await screen.findByText("Sled Push"));
    fireEvent.click(await screen.findByText("Log set"));
    expect(saved().workouts[0].sets[0]).toMatchObject({ exerciseId: "x-sled-push", meters: 50, seconds: 60 });
    expect(await screen.findByText("New best — 50m · 1:00")).toBeInTheDocument();
  });

  it("creates an exercise from a search with no match", async () => {
    await openPicker();
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "Zercher hold" } });
    fireEvent.click(screen.getByText("+ Create your own"));
    fireEvent.change(screen.getByLabelText("Main muscle"), { target: { value: "Core" } });
    fireEvent.click(screen.getByText("Add exercise"));
    expect(await screen.findByText("Zercher hold")).toBeInTheDocument();
    expect(saved().exercises.find((e) => e.name === "Zercher hold")).toMatchObject({ muscle: "Core", group: "Core" });
  });
});
