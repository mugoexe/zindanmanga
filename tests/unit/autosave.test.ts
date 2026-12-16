import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosave, type SaveOutcome } from "@/components/studio/autosave";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(...outcomes: SaveOutcome[]) {
  const statuses: string[] = [];
  const save = vi.fn(async (overwrite: boolean): Promise<SaveOutcome> => {
    void overwrite;
    await new Promise((resolve) => setTimeout(resolve, 100));
    return outcomes.shift() ?? "saved";
  });
  const autosave = createAutosave({
    save,
    onStatus: (status) => statuses.push(status),
  });
  return { autosave, save, statuses };
}

describe("otomatik kayıt", () => {
  it("yazmaya ara verilince bir kez kaydeder", async () => {
    const { autosave, save, statuses } = setup();
    autosave.changed();
    await vi.advanceTimersByTimeAsync(700);
    autosave.changed();
    await vi.advanceTimersByTimeAsync(700);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe("saved");
    expect(autosave.hasUnsaved()).toBe(false);
  });

  it("hiç ara verilmese de kaydeder", async () => {
    const { autosave, save } = setup();
    for (let i = 0; i < 110; i += 1) {
      autosave.changed();
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("kayıt sürerken yazılanı sonra kaydeder, iki kayıt üst üste binmez", async () => {
    const { autosave, save } = setup();
    autosave.changed();
    await vi.advanceTimersByTimeAsync(850);
    autosave.changed();
    expect(autosave.hasUnsaved()).toBe(true);
    await vi.advanceTimersByTimeAsync(60);
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(900);
    expect(save).toHaveBeenCalledTimes(2);
    expect(autosave.hasUnsaved()).toBe(false);
  });

  it("bağlantı hatasında yeniden dener", async () => {
    const { autosave, save, statuses } = setup("failed");
    autosave.changed();
    await vi.advanceTimersByTimeAsync(1000);
    expect(statuses.at(-1)).toBe("failed");
    expect(autosave.hasUnsaved()).toBe(true);
    await vi.advanceTimersByTimeAsync(5200);
    expect(save).toHaveBeenCalledTimes(2);
    expect(statuses.at(-1)).toBe("saved");
  });

  it("çakışmada yazar seçene dek durur", async () => {
    const { autosave, save, statuses } = setup("conflict");
    autosave.changed();
    await vi.advanceTimersByTimeAsync(1000);
    autosave.changed();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe("conflict");
    expect(await autosave.flush()).toBe(false);

    const done = autosave.overwrite();
    await vi.advanceTimersByTimeAsync(200);
    expect(await done).toBe(true);
    expect(save).toHaveBeenLastCalledWith(true);
    expect(statuses.at(-1)).toBe("saved");
  });

  it("flush beklemeden, süren kaydı da sayarak kaydeder", async () => {
    const { autosave, save } = setup();
    expect(await autosave.flush()).toBe(true);
    expect(save).not.toHaveBeenCalled();
    autosave.changed();
    const first = autosave.flush();
    autosave.changed();
    await vi.advanceTimersByTimeAsync(250);
    expect(await first).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
  });
});
