// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";
import { expectBlockValue } from "test-utils/widget-assertions";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import Component from "./component";

const render = (widget = { type: "tuya" }) =>
  renderWithProviders(<Component service={{ widget }} />, { settings: { hideErrors: false } });

describe("widgets/tuya/component", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders a placeholder while loading", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: undefined });
    render();
    expect(screen.getByText("tuya.status")).toBeInTheDocument();
  });

  it("renders the status and each value", () => {
    useWidgetAPI.mockReturnValue({
      data: {
        online: true,
        values: [
          { code: "cur_power", label: "Power", unit: "W", value: 12.5 },
          { code: "switch_1", label: "Switch", unit: null, value: true },
        ],
      },
      error: undefined,
    });
    const { container } = render();
    expectBlockValue(container, "tuya.status", "tuya.online");
    expectBlockValue(container, "Power", "12.5 W");
    expectBlockValue(container, "Switch", "tuya.on");
  });

  it("filters values with fields", () => {
    useWidgetAPI.mockReturnValue({
      data: {
        online: false,
        values: [
          { code: "a", label: "A", value: 1 },
          { code: "b", label: "B", value: 2 },
        ],
      },
      error: undefined,
    });
    const { container } = render({ type: "tuya", fields: ["status", "tuya.b"] });
    expect(container.querySelectorAll(".service-block")).toHaveLength(2);
    expectBlockValue(container, "tuya.status", "tuya.offline");
    expectBlockValue(container, "B", "2");
  });
});
