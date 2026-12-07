---
title: Tuya
description: Tuya Widget Configuration
---

Learn more about [Tuya](https://developer.tuya.com/en/docs/iot).

Shows whether a Tuya or Smart Life device is online, plus up to three of its values, such as power use, temperature or switch state.

Allowed fields: `["status"]` plus `tuya.<code>` for each value, for example `["status", "tuya.cur_power"]`.

```yaml
widget:
  type: tuya
  region: eu # cn, us, us-e, eu, eu-w or in, must match your cloud project's data center
  clientId: your-access-id
  clientSecret: your-access-secret
  deviceId: your-device-id
  codes: # optional, defaults to the first three values the device reports
    - code: cur_power
      label: Power
      unit: W
      scale: 1 # divides the value by 10^scale, cur_power is reported in 0.1 W
    - code: switch_1
      label: Switch
    - va_temperature # a plain code works too
```

### Getting the credentials

1. Create a cloud project on the [Tuya Developer Platform](https://platform.tuya.com), using the same data center as your Smart Life or Tuya Smart app account.
2. In the project, link your app account under **Devices > Link App Account** by scanning the QR code with the app.
3. The **Access ID** and **Access Secret** of the project go in `clientId` and `clientSecret`.
4. The device list of the project shows each device's ID. Its **Device Debugging** page lists the codes the device reports.
