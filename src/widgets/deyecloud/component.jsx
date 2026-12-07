import Block from "components/services/widget/block";
import Container from "components/services/widget/container";
import { useTranslation } from "next-i18next/pages";

import useWidgetAPI from "utils/proxy/use-widget-api";
import withWidgetFields from "utils/widget-fields";

const DEFAULT_FIELDS = ["solar", "load", "battery", "grid"];
const MAX_FIELDS = 8;
const TODAY_FIELDS = ["solar_today", "load_today", "import_today", "export_today", "charge_today", "discharge_today"];

function kilowatts(t, value) {
  if (value === null || value === undefined) return "-";
  return `${t("common.number", { value: value / 1000, maximumFractionDigits: 2 })} ${t("deyecloud.kilowatt")}`;
}

function kilowattHours(t, value) {
  if (value === null || value === undefined) return "-";
  return `${t("common.number", { value, maximumFractionDigits: 1 })} ${t("deyecloud.kilowatt_hour")}`;
}

export default function Component({ service: configuredService }) {
  const { t } = useTranslation();
  const service = withWidgetFields(configuredService, DEFAULT_FIELDS, MAX_FIELDS);
  const { widget } = service;
  const wantsToday = (Array.isArray(widget.fields) ? widget.fields : []).some((field) =>
    TODAY_FIELDS.includes(field.replace(/^deyecloud\./, "")),
  );

  const { data, error } = useWidgetAPI(widget, "latest", undefined, { refreshInterval: 60 * 1000 });
  const { data: today, error: todayError } = useWidgetAPI(widget, wantsToday ? "today" : "", undefined, {
    refreshInterval: 5 * 60 * 1000,
  });

  if (error || todayError) {
    return <Container service={service} error={error ?? todayError} />;
  }

  if (!data || (wantsToday && !today)) {
    return (
      <Container service={service}>
        <Block label="deyecloud.solar" />
        <Block label="deyecloud.load" />
        <Block label="deyecloud.battery" />
        <Block label="deyecloud.grid" />
        <Block label="deyecloud.battery_power" />
        <Block label="deyecloud.export" />
        <Block label="deyecloud.solar_today" />
        <Block label="deyecloud.load_today" />
        <Block label="deyecloud.import_today" />
        <Block label="deyecloud.export_today" />
        <Block label="deyecloud.charge_today" />
        <Block label="deyecloud.discharge_today" />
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
      <Block label="deyecloud.solar_today" value={kilowattHours(t, today?.generationValue)} />
      <Block label="deyecloud.load_today" value={kilowattHours(t, today?.consumptionValue)} />
      <Block label="deyecloud.import_today" value={kilowattHours(t, today?.purchaseValue)} />
      <Block label="deyecloud.export_today" value={kilowattHours(t, today?.gridValue)} />
      <Block label="deyecloud.charge_today" value={kilowattHours(t, today?.chargeValue)} />
      <Block label="deyecloud.discharge_today" value={kilowattHours(t, today?.dischargeValue)} />
    </Container>
  );
}
