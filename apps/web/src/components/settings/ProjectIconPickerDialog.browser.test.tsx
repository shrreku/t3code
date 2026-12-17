import "~/index.css";
import { EnvironmentId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { useProjectSvgIconStore } from "../../projectSvgIconStore";
import { ProjectFavicon } from "../ProjectFavicon";
import { ProjectIconPickerDialog, type ProjectSvgSelection } from "./ProjectIconPickerDialog";

describe("ProjectIconPickerDialog SVG generator", () => {
  it("generates prompted and automatic SVG icons and renders saved SVGs in ProjectFavicon", async () => {
    useProjectSvgIconStore.getState().resetForTests();
    await page.viewport(1280, 900);
    const onSelect = vi.fn();
    const onSelectSvg = vi.fn<(selection: ProjectSvgSelection) => void>();
    const onOpenChange = vi.fn();

    await using _screen = await render(
      <ProjectIconPickerDialog
        current={null}
        projectName="whitecircle"
        initialMode="svg"
        open
        onOpenChange={onOpenChange}
        onSelect={onSelect}
        onSelectSvg={onSelectSvg}
      />,
    );

    await expect.element(page.getByTestId("project-svg-generator-pane")).toBeVisible();
    await expect.element(page.getByTestId("project-svg-variation").first()).toBeVisible();

    const promptInput = page.getByLabelText("Prompt or leave blank for automatic");
    await userEvent.fill(promptInput, "white circle minimal");

    await userEvent.click(page.getByRole("button", { name: "Save icon" }));

    expect(onSelectSvg).toHaveBeenCalledTimes(1);
    const saved = onSelectSvg.mock.calls[0]?.[0];
    expect(saved?.prompt).toBe("white circle minimal");
    expect(saved?.source).toBe("generated");
    expect(saved?.svg).toContain("<svg");
    expect(saved?.svg).toContain("<circle");
    expect(onOpenChange).toHaveBeenCalledWith(false);

    const project = {
      environmentId: EnvironmentId.make("env-local"),
      workspaceRoot: "/work/whitecircle",
      title: "whitecircle",
      faviconPath: null,
      projectIcon: null,
    };
    useProjectSvgIconStore.getState().setIcons([project], saved!);
    await using iconScreen = await render(<ProjectFavicon project={project} className="size-4" />);
    const img = iconScreen.container.querySelector<HTMLImageElement>(
      'img[data-slot="project-svg-icon"]',
    );
    expect(img).not.toBeNull();
    expect(img?.getAttribute("src")).toContain("data:image/svg+xml");
  });

  it("sanitizes pasted custom SVG markup and disables Save on invalid markup", async () => {
    useProjectSvgIconStore.getState().resetForTests();
    await page.viewport(1280, 900);
    const onSelect = vi.fn();
    const onSelectSvg = vi.fn<(selection: ProjectSvgSelection) => void>();

    await using _screen = await render(
      <ProjectIconPickerDialog
        current={null}
        projectName="demo-app"
        initialMode="svg"
        open
        onOpenChange={vi.fn()}
        onSelect={onSelect}
        onSelectSvg={onSelectSvg}
      />,
    );

    await userEvent.click(page.getByTestId("project-svg-toggle-code"));
    const codeArea = page.getByLabelText("Custom SVG markup");

    await userEvent.clear(codeArea);
    await userEvent.fill(codeArea, "not valid svg");
    await expect.element(page.getByRole("button", { name: "Save icon" })).toBeDisabled();

    await userEvent.clear(codeArea);
    await userEvent.fill(
      codeArea,
      '<svg viewBox="0 0 64 64"><script>alert(1)</script><rect width="64" height="64" rx="14" fill="#18181b"/><circle cx="32" cy="32" r="14" fill="#fff"/></svg>',
    );
    await expect.element(page.getByRole("button", { name: "Save icon" })).toBeEnabled();
    await userEvent.click(page.getByRole("button", { name: "Save icon" }));

    expect(onSelectSvg).toHaveBeenCalledTimes(1);
    const saved = onSelectSvg.mock.calls[0]?.[0];
    expect(saved?.source).toBe("custom");
    expect(saved?.svg).not.toContain("<script");
    expect(saved?.svg).toContain("<circle");
  });
});
