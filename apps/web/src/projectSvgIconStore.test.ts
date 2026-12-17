import { EnvironmentId } from "@t3tools/contracts";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { generateProjectSvgIcon } from "./lib/projectSvgGenerator";
import {
  projectSvgIconKey,
  readProjectSvgIcon,
  useProjectSvgIconStore,
} from "./projectSvgIconStore";

describe("projectSvgIconStore", () => {
  const envId = EnvironmentId.make("env-local");

  beforeEach(() => {
    useProjectSvgIconStore.getState().resetForTests();
  });

  it("stores, reads, and clears sanitized SVG icons across project checkouts", () => {
    const generated = generateProjectSvgIcon({
      projectName: "whitecircle",
      prompt: "white circle",
    });
    const primary = { environmentId: envId, workspaceRoot: "/work/whitecircle" };
    const checkout = { environmentId: envId, workspaceRoot: "/work/whitecircle-alt" };

    expect(
      useProjectSvgIconStore.getState().setIcons([primary, checkout], {
        svg: generated.svg,
        prompt: "white circle",
        style: "emblem",
        source: "generated",
      }),
    ).toBe(true);

    expect(readProjectSvgIcon(primary)?.svg).toBe(generated.svg);
    expect(readProjectSvgIcon(checkout)?.prompt).toBe("white circle");
    expect(projectSvgIconKey(envId, "/work/whitecircle/")).toBe(
      projectSvgIconKey(envId, "/work/whitecircle"),
    );

    useProjectSvgIconStore.getState().clearIcons([primary, checkout]);
    expect(readProjectSvgIcon(primary)).toBeNull();
    expect(readProjectSvgIcon(checkout)).toBeNull();
  });

  it("rejects invalid SVG input and supports bulk auto-generation", () => {
    const target = { environmentId: envId, workspaceRoot: "/work/alpha" };
    expect(useProjectSvgIconStore.getState().setIcons([target], { svg: "not an svg" })).toBe(false);

    const count = useProjectSvgIconStore.getState().bulkSetIcons([
      {
        targets: [target],
        entry: {
          svg: generateProjectSvgIcon({ projectName: "alpha" }).svg,
          source: "generated",
        },
      },
      {
        targets: [{ environmentId: envId, workspaceRoot: "/work/beta" }],
        entry: {
          svg: generateProjectSvgIcon({ projectName: "beta" }).svg,
          source: "generated",
        },
      },
    ]);

    expect(count).toBe(2);
    expect(readProjectSvgIcon(target)).not.toBeNull();

    useProjectSvgIconStore.getState().clearAll();
    expect(readProjectSvgIcon(target)).toBeNull();
  });
});
