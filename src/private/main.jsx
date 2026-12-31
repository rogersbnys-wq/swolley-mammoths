/* Entry point for the private copy that runs inside Claude. */
import React from "react";
import { createRoot } from "react-dom/client";
import SwolleyMammoths from "../App.jsx";
import { makeStore } from "./store.js";
import { makeClaudeAsk } from "./claudeCoach.js";
import "../index.css";

const use = async (name) => (window.claude?.use ? window.claude.use(name) : null);
let tell = () => {};

const store = makeStore({
  onStatus: (s) => tell(s),
  async getCollection() {
    const [db, user] = await Promise.all([use("db"), use("user")]);
    const id = await user?.id();
    if (!db || !id) throw new Error("no storage in this view");
    return db.collection(`data/users/${id}`);
  },
});

const host = {
  private: true,
  load: store.load, save: store.save, refresh: store.refresh, flush: store.flush,
  onStatus: (fn) => { tell = fn; },
  ask: makeClaudeAsk(() => use("sample")),
  async exportFile(filename, text) {
    const downloads = await use("downloads");
    if (!downloads) throw new Error("unavailable");
    await downloads.save({ filename, data: text });
  },
};

createRoot(document.getElementById("root")).render(<SwolleyMammoths host={host} />);
