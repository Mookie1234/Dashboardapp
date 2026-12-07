import Block from "components/services/widget/block";
import Container from "components/services/widget/container";
import { useTranslation } from "next-i18next/pages";

import useWidgetAPI from "utils/proxy/use-widget-api";
import withWidgetFields from "utils/widget-fields";

const DEFAULT_FIELDS = ["status", "indoor", "target", "outdoor"];

function temperature(t, value) {
  if (value === null || value === undefined) return "-";
  return t("common.number", { value, maximumFractionDigits: 1, style: "unit", unit: "celsius" });
}

function status(t, data) {
  if (!data.online) return t("daikinonecta.offline");
  if (data.error) return t("daikinonecta.error");
  if (data.power !== "on") return t("daikinonecta.off");
  return data.mode ? t(`daikinonecta.modes.${data.mode}`, { defaultValue: data.mode }) : t("daikinonecta.on");
}

export default function Component({ service: configuredService }) {
  const { t } = useTranslation();
  const service = withWidgetFields(configuredService, DEFAULT_FIELDS);
  const { widget } = service;
  // Data is cached on the server for at least 10 minutes because of Daikin's daily request limit
  const { data, error } = useWidgetAPI(widget, "device", undefined, { refreshInterval: 5 * 60 * 1000 });

  if (error) {
    return <Container service={service} error={error} />;
  }

  if (!data) {
    return (
      <Container service={service}>
        <Block label="daikinonecta.status" />
        <Block label="daikinonecta.indoor" />
        <Block label="daikinonecta.target" />
        <Block label="daikinonecta.outdoor" />
        <Block label="daikinonecta.leaving_water" />
        <Block label="daikinonecta.tank" />
      </Container>
    );
  }

  return (
    <Container service={service}>
      <Block label="daikinonecta.status" value={status(t, data)} />
      <Block label="daikinonecta.indoor" value={temperature(t, data.roomTemperature)} />
      <Block label="daikinonecta.target" value={temperature(t, data.targetTemperature)} />
      <Block label="daikinonecta.outdoor" value={temperature(t, data.outdoorTemperature)} />
      <Block label="daikinonecta.leaving_water" value={temperature(t, data.leavingWaterTemperature)} />
      <Block label="daikinonecta.tank" value={temperature(t, data.tankTemperature)} />
    </Container>
  );
}
