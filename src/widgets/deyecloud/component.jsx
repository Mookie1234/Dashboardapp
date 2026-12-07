import Block from "components/services/widget/block";
import Container from "components/services/widget/container";
import { useTranslation } from "next-i18next/pages";

import useWidgetAPI from "utils/proxy/use-widget-api";
import withWidgetFields from "utils/widget-fields";

const DEFAULT_FIELDS = ["solar", "load", "battery", "grid"];

function kilowatts(t, value) {
  if (value === null || value === undefined) return "-";
  return `${t("common.number", { value: value / 1000, maximumFractionDigits: 2 })} ${t("deyecloud.kilowatt")}`;
}

export default function Component({ service: configuredService }) {
  const { t } = useTranslation();
  const service = withWidgetFields(configuredService, DEFAULT_FIELDS);
  const { widget } = service;
  const { data, error } = useWidgetAPI(widget, "latest", undefined, { refreshInterval: 60 * 1000 });

  if (error) {
    return <Container service={service} error={error} />;
  }

  if (!data) {
    return (
      <Container service={service}>
        <Block label="deyecloud.solar" />
        <Block label="deyecloud.load" />
        <Block label="deyecloud.battery" />
        <Block label="deyecloud.grid" />
      </Container>
    );
  }

  return (
    <Container service={service}>
      <Block label="deyecloud.solar" value={kilowatts(t, data.generationPower)} />
      <Block label="deyecloud.load" value={kilowatts(t, data.consumptionPower)} />
      <Block
        label="deyecloud.battery"
        value={
          data.batterySOC === null || data.batterySOC === undefined
            ? "-"
            : t("common.percent", { value: data.batterySOC, maximumFractionDigits: 0 })
        }
        highlightValue={data.batterySOC}
      />
      <Block label="deyecloud.grid" value={kilowatts(t, data.purchasePower)} />
      <Block label="deyecloud.battery_power" value={kilowatts(t, data.batteryPower)} />
      <Block label="deyecloud.export" value={kilowatts(t, data.gridPower)} />
    </Container>
  );
}
