// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";
import { expectBlockValue } from "test-utils/widget-assertions";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import Component from "./component";

const render = (widget = { type: "deyecloud" }) =>
  renderWithProviders(<Component service={{ widget }} />, { settings: { hideErrors: false } });

describe("widgets/deyecloud/component", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders the four default placeholders while loading", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: undefined });
    const { container } = render();
    expect(container.querySelectorAll(".service-block")).toHaveLength(4);
    expect(screen.getByText("deyecloud.solar")).toBeInTheDocument();
  });

  it("renders errors", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: { message: "nope" } });
    render();
    expect(screen.getByText("nope")).toBeInTheDocument();
  });

  it("renders power values in kW and battery percent", () => {
    useWidgetAPI.mockReturnValue({
      data: { generationPower: 3200, consumptionPower: 1500, batterySOC: 80, purchasePower: null },
      error: undefined,
    });
    const { container } = render();
    expectBlockValue(container, "deyecloud.solar", "3.2 deyecloud.kilowatt");
    expectBlockValue(container, "deyecloud.load", "1.5 deyecloud.kilowatt");
    expectBlockValue(container, "deyecloud.battery", "80");
    expectBlockValue(container, "deyecloud.grid", "-");
  });

  it("loads and shows today's totals when they are in fields", () => {
    useWidgetAPI.mockImplementation((widget, endpoint) =>
      endpoint === "today"
        ? { data: { generationValue: 12.34, purchaseValue: 2 }, error: undefined }
        : { data: { generationPower: 1000 }, error: undefined },
    );
    const { container } = render({ type: "deyecloud", fields: ["solar", "solar_today", "import_today"] });
    expect(container.querySelectorAll(".service-block")).toHaveLength(3);
    expectBlockValue(container, "deyecloud.solar_today", "12.34 deyecloud.kilowatt_hour");
    expectBlockValue(container, "deyecloud.import_today", "2 deyecloud.kilowatt_hour");
  });

  it("does not request today's totals by default", () => {
    useWidgetAPI.mockReturnValue({ data: { generationPower: 1000 }, error: undefined });
    render();
    expect(useWidgetAPI.mock.calls.some(([, endpoint]) => endpoint === "today")).toBe(false);
  });
});
