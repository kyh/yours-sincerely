import { os } from "../orpc.ts";
import { getTodaysPrompt } from "./prompt-data.ts";

export const promptRouter = {
  getRandomPrompt: os.prompt.getRandomPrompt.handler(() => {
    const todaysPrompt = getTodaysPrompt();

    return todaysPrompt?.content ?? "Write a love letter to your future self";
  }),
};
