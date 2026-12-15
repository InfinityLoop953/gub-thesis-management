import { emitKeypressEvents, type Key } from "node:readline";

const { stdin, stdout } = process;
export class SetupError extends Error {}

export function readPassword(label: string): Promise<string> {
  emitKeypressEvents(stdin);
  const wasRaw = stdin.isRaw;
  const characters: string[] = [];
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.resume();

  return new Promise((resolve, reject) => {
    function finish(cancelled: boolean) {
      stdin.off("keypress", onKeypress);
      stdin.off("end", onEnd);
      stdin.setRawMode(wasRaw);
      stdin.pause();
      stdout.write("\n");
      if (cancelled) reject(new SetupError("Account setup cancelled."));
      else resolve(characters.join(""));
    }

    function onEnd() {
      finish(true);
    }

    function onKeypress(value: string | undefined, key: Key) {
      if (key.ctrl && (key.name === "c" || key.name === "d")) return finish(true);
      if (key.name === "return" || key.name === "enter") return finish(false);
      if (key.name === "backspace") {
        if (characters.pop() !== undefined) stdout.write("\b \b");
        return;
      }
      if (value && !key.ctrl && !key.meta && [...value].every((character) => {
        const code = character.codePointAt(0)!;
        return code >= 32 && code !== 127;
      })) {
        characters.push(...value);
        stdout.write("*".repeat([...value].length));
      }
    }

    stdin.on("keypress", onKeypress);
    stdin.once("end", onEnd);
  });
}
