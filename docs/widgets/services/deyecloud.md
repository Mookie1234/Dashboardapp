---
title: DeyeCloud
description: DeyeCloud Widget Configuration
---

Learn more about [DeyeCloud](https://developer.deyecloud.com/home).

Shows live power from a Deye solar inverter station (solar production, house load, battery charge and power bought from the grid) and, if you add them to `fields`, today's energy totals.

Allowed fields: `["solar", "load", "battery", "grid", "battery_power", "export", "solar_today", "load_today", "import_today", "export_today", "charge_today", "discharge_today"]`.

Up to 8 fields can be shown. The `_today` fields are energy totals for the current day in kWh.

Default fields: `["solar", "load", "battery", "grid"]`.

```yaml
widget:
  type: deyecloud
  url: https://eu1-developer.deyecloud.com # or https://us1-developer.deyecloud.com
  appId: your-app-id
  appSecret: your-app-secret
  username: you@example.com # the email or username you use in the Deye Cloud app
  password: your-deye-cloud-password
  stationId: 123456 # optional, defaults to the first station on the account
  companyId: 1234 # optional, only for installer or business accounts
  fields: ["solar", "load", "battery", "grid", "solar_today", "import_today", "export_today", "load_today"] # optional
```

To get an app ID and secret, sign in to the [DeyeCloud developer portal](https://developer.deyecloud.com/app) with your Deye Cloud account and create an application.

DeyeCloud limits how often its API can be called, so Homepage asks for new live data at most once a minute and for daily totals at most every 5 minutes.
