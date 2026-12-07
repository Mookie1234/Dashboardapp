// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";
import { expectBlockValue } from "test-utils/widget-assertions";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import Component from "./component";

const render = (widget = { type: "daikinonecta" }) =>
  renderWithProviders(<Component service={{ widget }} />, { settings: { hideErrors: false } });

const data = {
  online: true,
  error: false,
  power: "on",
  mode: "heating",
  roomTemperature: 21.5,
  targetTemperature: 22,
  outdoorTemperature: 4,
  leavingWaterTemperature: 35,
  tankTemperature: 48,
};

describe("widgets/daikinonecta/component", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders four default placeholders while loading", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: undefined });
    const { container } = render();
    expect(container.querySelectorAll(".service-block")).toHaveLength(4);
  });

  it("renders the mode and temperatures", () => {
    useWidgetAPI.mockReturnValue({ data, error: undefined });
    const { container } = render();
    expectBlockValue(container, "daikinonecta.status", "daikinonecta.modes.heating");
    expectBlockValue(container, "daikinonecta.indoor", "21.5");
    expectBlockValue(container, "daikinonecta.target", "22");
    expectBlockValue(container, "daikinonecta.outdoor", "4");
  });

  it("shows off and offline states", () => {
    useWidgetAPI.mockReturnValue({ data: { ...data, power: "off" }, error: undefined });
    const { container, unmount } = render();
    expectBlockValue(container, "daikinonecta.status", "daikinonecta.off");
    unmount();

    useWidgetAPI.mockReturnValue({ data: { ...data, online: false }, error: undefined });
    const second = render();
    expectBlockValue(second.container, "daikinonecta.status", "daikinonecta.offline");
  });

  it("can show the hot water tank via fields", () => {
    useWidgetAPI.mockReturnValue({ data, error: undefined });
    const { container } = render({ type: "daikinonecta", fields: ["status", "tank"] });
    expect(container.querySelectorAll(".service-block")).toHaveLength(2);
    expectBlockValue(container, "daikinonecta.tank", "48");
  });
});
