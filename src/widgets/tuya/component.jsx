import Block from "components/services/widget/block";
import Container from "components/services/widget/container";
import { useTranslation } from "next-i18next/pages";

import useWidgetAPI from "utils/proxy/use-widget-api";

function formatValue(t, { value, unit }) {
  if (typeof value === "boolean") return value ? t("tuya.on") : t("tuya.off");
  if (typeof value === "number") {
    const number = t("common.number", { value, maximumFractionDigits: 2 });
    return unit ? `${number} ${unit}` : number;
  }
  if (value === null || value === undefined) return "-";
  return unit ? `${value} ${unit}` : String(value);
}

export default function Component({ service }) {
  const { t } = useTranslation();
  const { widget } = service;
  const { data, error } = useWidgetAPI(widget, "device", undefined, { refreshInterval: 30 * 1000 });

  if (error) {
    return <Container service={service} error={error} />;
  }

  if (!data) {
    return (
      <Container service={service}>
        <Block label="tuya.status" />
      </Container>
    );
  }

  // Container filters its direct children by `fields`, so pass a flat array of blocks
  const blocks = [
    <Block key="status" label="tuya.status" value={data.online ? t("tuya.online") : t("tuya.offline")} />,
    ...data.values.map((entry) => (
      <Block key={entry.code} label={entry.label} field={`tuya.${entry.code}`} value={formatValue(t, entry)} />
    )),
  ];

  return <Container service={service}>{blocks}</Container>;
}
